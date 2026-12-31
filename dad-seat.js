/* DADSEAT1 · Dad seat page: big Up next + countdown, rolling timeline (never empty),
   7-day card grid (top 3 + kid dots, tap to expand), one-line rules footer.
   Data: data/cal-live.json via HouseBoardStrip (dmward23 only, placeholders already dropped). */
(function () {
  "use strict";
  var H = window.HouseBoardStrip && window.HouseBoardStrip._h;
  if (!H) return;
  var AWARE = /\bawareness\b|\bcleaners?\b|\bHOA\b/i;
  var DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function ctIso(ms) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
  }
  function dayName(iso, todayIso) {
    if (iso === todayIso) return "Today";
    if (iso === H.addDaysIso(todayIso, 1)) return "Tomorrow";
    var p = iso.split("-"); var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], 12));
    return DOW[d.getUTCDay()] + " " + (+p[2]);
  }
  function dayShort(iso) {
    var p = iso.split("-"); var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], 12));
    return { dow: DOW[d.getUTCDay()], num: +p[2] };
  }
  function dots(ev) {
    return H.whoNames(ev).map(function (w) { return '<i class="ds-dot" data-who="' + esc(w) + '" title="' + esc(w) + '"></i>'; }).join("");
  }
  function tags(ev) {
    return H.whoNames(ev).map(function (w) { return '<span class="ds-tag" data-who="' + esc(w) + '">' + esc(w) + "</span>"; }).join("");
  }
  function fmtCountdown(ms) {
    var m = Math.max(0, Math.round(ms / 60000));
    if (m < 1) return "now";
    var h = Math.floor(m / 60), mm = m % 60;
    if (h >= 24) { var d = Math.floor(h / 24); return "in " + d + (d === 1 ? " day " : " days ") + (h % 24) + " hr"; }
    return "in " + (h ? h + " hr " : "") + mm + " min";
  }
  function bigTime(ev) {
    var t = H.shortTime(ev.start);
    return t.replace(/\s*([ap])m?$/i, function (_, ap) { return " " + ap.toUpperCase() + "M"; });
  }

  /* AUDIT1 · same start + same title for different kids → one row ("Hayes + Harris — school PE") */
  function mergeSame(list) {
    var out = [], by = {};
    list.forEach(function (e) {
      var key = (e.allDay ? "d" + H.eventDayIso(e) : H.eventStartMs(e)) + "|" + H.dayTitle(e).toLowerCase();
      var hit = by[key];
      if (!hit) { by[key] = e; out.push(e); return; }
      var names = H.whoNames(hit).concat(H.whoNames(e)).filter(function (n, i, a) { return n !== "Dan" && a.indexOf(n) === i; });
      if (!names.length) return;
      var merged = {};
      for (var k in hit) if (Object.prototype.hasOwnProperty.call(hit, k)) merged[k] = hit[k];
      merged.summary = names.join(" + ") + " — " + H.dayTitle(hit);
      out[out.indexOf(hit)] = merged;
      by[key] = merged;
    });
    return out;
  }

  var _cal = null, _kw = null, _open = {};
  /* AWAYLAW1 · a kid item on another day names its day with the time ('SAT 9:00 AM'), never a bare '3:00p' */
  var KIDRX = /\b(Ainsley|Hayes|Harris|Boys|Kids)\b|\bschool\b|\b(No School|Early Release|Half Day|1\/2 Day)\b/i;   /* TEXTLAW3: same words as AwayFilter KID_RE */   /* privacy-scan:allow calendar_string */
  function isKid(e) { var t = (e && e.summary) || ""; return window.AwayFilter ? window.AwayFilter.isKidText(t) : KIDRX.test(t); }
  function isSpec(e) { var FL = window.HouseFaceLaw; return !!(FL && FL.isSpecialText && FL.isSpecialText((e && e.summary) || "")); }
  function longTime(e) { return String(H.shortTime(e.start) || "").replace(/\s*([ap])m?$/i, function (_, x) { return " " + x.toUpperCase() + "M"; }); }
  /* TIMESCASE1 (IL-016) · the day leads in sentence case ("Thu 8:10 AM"), one clock label rule across Dad and hub */
  function kidDayTime(e, iso, todayIso) { var d = String(dayShort(iso).dow || ""); return d.charAt(0).toUpperCase() + d.slice(1, 3).toLowerCase() + " " + longTime(e); }

  /* HOTFIX1 (a) (Atlas 4:13 PM Dec 8) · the Dad seat read only cal-live, so household rows that live only in kids-week
     (kids.dan.week: "Wed 9 · 7:00", "Tue 8 · All day"; no ISO) never reached Up next, Next 24 hours or the week grid.
     Each week row becomes an event on its own Chicago day; a clock without am/pm takes the cal-live clock it matches,
     else 1-6 and 12 read PM, and a row earlier than the row before it on the same day moves to PM. Rows that cal-live
     already has (same start, or same all-day date, and a shared word) are dropped; the rest go through the same
     listEvents law as cal-live. */
  var MON3 = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
  function ctOffsetMin(iso) {
    try {
      var d = new Date(iso + "T12:00:00Z");
      var p = {}; new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
        .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
      var loc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
      return Math.round((loc - d.getTime()) / 60000);
    } catch (e) { return -360; }
  }
  function isoAt(iso, mins) {
    var off = ctOffsetMin(iso), sign = off < 0 ? "-" : "+", a = Math.abs(off);
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    return iso + "T" + pad(Math.floor(mins / 60)) + ":" + pad(mins % 60) + ":00" + sign + pad(Math.floor(a / 60)) + ":" + pad(a % 60);
  }
  function words(t) { return String(t || "").toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return w.length >= 4; }); }
  function shareWord(a, b) { var wb = words(b); return words(a).some(function (w) { return wb.indexOf(w) >= 0; }); }
  function normTitle(t) {
    return String(t || "").split(/\s·\s/).filter(function (x) { return !/^\s*\d{1,2}(:\d{2})?\s*([ap]\.?m?\.?)?\s*$/i.test(x); })
      .join(" ").toLowerCase().replace(/[^a-z0-9]+/g, "");
  }
  function weekEvents(kw, calAll, todayIso) {
    var rows = (kw && kw.kids && kw.kids.dan && Array.isArray(kw.kids.dan.week)) ? kw.kids.dan.week : [];
    var out = [], lastByDay = {};
    var y = +todayIso.slice(0, 4), m = +todayIso.slice(5, 7), d0 = +todayIso.slice(8, 10);
    var cursor = todayIso;
    rows.forEach(function (r) {
      var w = String((r && r.when) || ""), what = String((r && (r.what || r.title)) || "");
      /* the raw feed says "Wed 9 · 7:00"; the face law rebuilds a row as { dow: "Wed", when: "7:00" } (TILECUE1 r3) */
      var mm = /^\s*(?:(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?\s+(\d{1,2})\s*·\s*)?(all\s*day|(\d{1,2}):(\d{2})\s*([ap])?\.?m?\.?)\s*$/i.exec(w);
      if (!mm || !what) return;
      var dow = String(mm[1] || (r && r.dow) || "").slice(0, 3).toLowerCase();
      if (!(dow in MON3)) return;
      var iso = "";
      if (mm[2]) {
        var dn = +mm[2], yy = y, mo = m;
        if (dn < d0 - 14) { mo += 1; if (mo > 12) { mo = 1; yy += 1; } }
        iso = yy + "-" + (mo < 10 ? "0" : "") + mo + "-" + (dn < 10 ? "0" : "") + dn;
      } else {
        /* rows come in day order: the first day on or after the last row's day with this weekday */
        for (var k = 0; k < 7; k++) { var c = H.addDaysIso(cursor, k); if (new Date(c + "T12:00:00Z").getUTCDay() === MON3[dow]) { iso = c; break; } }
      }
      if (!iso) return;
      var dt = new Date(iso + "T12:00:00Z");
      if (dt.getUTCDay() !== MON3[dow]) return;   /* day word and date must agree */
      cursor = iso;
      /* HOTFIX1 (d) · a 7:00 school specials row is a day line, never a 7:00 timed stop (Atlas Dec 7 8:30 AM: "Show them as a
         specials line, not as a 7:00 timed item"); both boys' rows fold into one line per day */
      var FL = window.HouseFaceLaw;
      if (FL && FL.isSpecialText && FL.isSpecialText(what)) {
        if (out.some(function (o) { return o.allDay && o.start === iso && FL.isSpecialText(o.summary); })) return;
        out.push({ summary: what, start: iso, end: iso, allDay: true, _hf1: 1 });
        return;
      }
      if (/all/i.test(mm[3])) {
        if (calAll.some(function (e) { return e.allDay && H.eventDayIso(e) === iso && shareWord(H.dayTitle(e), what); })) return;
        out.push({ summary: what, start: iso, end: iso, allDay: true, _hf1: 1 });
        return;
      }
      var h = +mm[4], mi = +mm[5], ap = (mm[6] || "").toLowerCase(), mins;
      if (ap) mins = (h % 12 + (ap === "p" ? 12 : 0)) * 60 + mi;
      else {
        var am = (h % 12) * 60 + mi, pm = am + 720;
        var calHit = calAll.filter(function (e) { return !e.allDay && H.eventDayIso(e) === iso; }).map(function (e) {
          var p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour12: false, hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(H.eventStartMs(e)));
          var hh = 0, mn = 0; p.forEach(function (x) { if (x.type === "hour") hh = +x.value % 24; if (x.type === "minute") mn = +x.value; });
          return hh * 60 + mn;
        });
        if (calHit.indexOf(pm) >= 0 && calHit.indexOf(am) < 0) mins = pm;
        else if (calHit.indexOf(am) >= 0) mins = am;
        else mins = (h === 12 || (h >= 1 && h <= 6)) ? pm : am;
        if (lastByDay[iso] != null && mins < lastByDay[iso] && mins + 720 < 1440) mins += 720;
      }
      lastByDay[iso] = mins;
      var start = isoAt(iso, mins), st = Date.parse(start);
      /* HOTFIX1 r4 (Alfred r3 risk) · a cal-live row with the same title on the same day (any clock: "Tree farm trip · 8:28" vs the
         week's 10:00) or a shared word within 15 min is the same stop, so it prints once */
      if (calAll.some(function (e) {
        if (e.allDay || H.eventDayIso(e) !== iso) return false;
        var nt = normTitle(H.dayTitle(e)), ns = normTitle(e.summary), nw = normTitle(what);
        if (nw && (nt === nw || ns === nw)) return true;
        return Math.abs(H.eventStartMs(e) - st) <= 15 * 60000 && (shareWord(H.dayTitle(e), what) || shareWord(e.summary, what));
      })) return;
      out.push({ summary: what, start: start, end: new Date(st + 30 * 60000).toISOString(), allDay: false, wardosShow: !!(r && r.wardosShow === true), _hf1: 1 });
    });
    return H.listEvents({ upcomingLeaves: out });
  }
  function paint() {
    var root = document.querySelector("[data-dad-seat]");
    if (!root || !_cal) return;
    root.classList.remove("ds-wait");
    var now = Date.now(), todayIso = ctIso(now);
    var calAll = H.listEvents(_cal);
    var all = calAll.concat(weekEvents(_kw, calAll, todayIso)).filter(function (e) {
      var st = H.eventStartMs(e), en = Date.parse(e.end || "") || st;
      return e.allDay ? H.eventDayIso(e) >= todayIso : en > now;
    });
    all.sort(function (a, b) { return H.eventStartMs(a) - H.eventStartMs(b); });
    all = mergeSame(all);
    var timed = all.filter(function (e) { return !e.allDay && !AWARE.test(e.summary || "") && !H.isPrep(e); });

    /* Up next */
    var next = timed.filter(function (e) { return H.eventStartMs(e) > now; })[0];
    var nx = root.querySelector("[data-ds-next]");
    if (next) {
      var nIso = H.eventDayIso(next);
      nx.innerHTML =
        '<div class="ds-kick">Up next · ' + esc(dayName(nIso, todayIso)) + "</div>" +
        '<div class="ds-big"><span class="ds-time">' + esc(bigTime(next)) + '</span><span class="ds-cd" data-ds-cd="' + H.eventStartMs(next) + '">' + esc(fmtCountdown(H.eventStartMs(next) - now)) + "</span></div>" +
        '<div class="ds-what">' + esc(H.dayTitle(next)) + "</div>" +
        '<div class="ds-tags">' + tags(next) + "</div>";
      var restToday = timed.filter(function (e) { return e !== next && H.eventDayIso(e) === todayIso; });
      var line = restToday.length
        ? ("Also today: " + restToday.slice(0, 2).map(function (e) { return H.shortTime(e.start) + " " + H.dayTitle(e); }).join(" · ") + (restToday.length > 2 ? " +" + (restToday.length - 2) : ""))
        : (nIso === todayIso ? "Nothing else today" : "Nothing else tonight");
      root.querySelector("[data-ds-line]").textContent = line;
    } else {
      nx.innerHTML = '<div class="ds-kick">Up next</div><div class="ds-big"><span class="ds-time">Clear</span></div><div class="ds-what">Nothing on the calendar</div>';
      root.querySelector("[data-ds-line]").textContent = "";
    }

    /* Timeline · next 24 hours after Up next (min 4 stops) */
    var after = timed.filter(function (e) { return e !== next && H.eventStartMs(e) > now; });
    var tl = after.filter(function (e) { return H.eventStartMs(e) - now < 24 * 3600 * 1000; });
    if (tl.length < 4) tl = after.slice(0, 4);
    tl = tl.slice(0, 6);
    var tlh = tl.map(function (e) {
      var iso = H.eventDayIso(e);
      var kd = iso !== todayIso && isKid(e);
      return '<div class="ds-stop"><span class="ds-st">' + esc(kd ? kidDayTime(e, iso, todayIso) : H.shortTime(e.start)) +
        (iso !== todayIso && !kd ? '<em>' + esc(dayShort(iso).dow) + "</em>" : "") + "</span>" +
        '<span class="ds-sw">' + esc(H.dayTitle(e)) + "</span><span class=\"ds-sd\">" + dots(e) + "</span></div>";
    }).join("");
    root.querySelector("[data-ds-tl]").innerHTML = tlh || '<div class="ds-none">Nothing else in the next day</div>';
    var allToday = tl.length && tl.every(function (e) { return H.eventDayIso(e) === todayIso; });
    root.querySelector("[data-ds-tl-hd]").textContent = allToday ? "Rest of today" : "Next 24 hours";

    /* Week grid · 7 days from today (today only if anything is left) */
    var start = timed.some(function (e) { return H.eventDayIso(e) === todayIso; }) ? todayIso : H.addDaysIso(todayIso, 1);
    var gh = "";
    for (var i = 0; i < 7; i++) {
      var iso = H.addDaysIso(start, i);
      var evs = all.filter(function (e) { return H.eventDayIso(e) === iso && !(!e.allDay && H.isPrep(e)); });
      evs.sort(function (a, b) {
        return H.eventStartMs(a) - H.eventStartMs(b);
      });
      var main = evs.filter(function (e) { return !AWARE.test(e.summary || ""); });
      var aware = evs.filter(function (e) { return AWARE.test(e.summary || ""); });
      var ds = dayShort(iso), isOpen = !!_open[iso];
      /* HOTFIX1 (a) · every row of the day shows (the wall cannot tap, so a "+N more · tap" cut hid most of tomorrow) */
      var shown = main.concat(aware);
      var more = 0;
      gh += '<button type="button" class="ds-day' + (isOpen ? " is-open" : "") + (i === 0 ? " is-first" : "") + '" data-ds-day="' + iso + '" data-ds-n="' + Math.min(evs.length, 9) + '">' +
        '<div class="ds-dh"><span class="ds-dn">' + esc(i === 0 ? dayName(iso, todayIso) : ds.dow) + '</span><span class="ds-dd">' + ds.num + "</span>" +
        '<span class="ds-dc">' + (evs.length ? evs.length : "") + "</span></div>";
      if (!evs.length) gh += '<div class="ds-none">Open day</div>';
      shown.forEach(function (e) {
        gh += '<div class="ds-row' + (AWARE.test(e.summary || "") ? " is-aware" : "") + '"><span class="ds-rt">' + esc(e.allDay ? (isSpec(e) ? "Specials" : "All day") : (iso !== todayIso && isKid(e) ? kidDayTime(e, iso, todayIso) : H.shortTime(e.start))) +
          '</span><span class="ds-rw">' + esc(H.dayTitle(e)) + '</span><span class="ds-rd">' + dots(e) + "</span></div>";
      });
      if (more > 0) gh += '<div class="ds-more">+' + more + " more · tap</div>";
      gh += "</button>";
    }
    root.querySelector("[data-ds-week]").innerHTML = gh;
    /* HOTFIX1 r4 · these two blocks fit their own type (fitWeek); the stage type lift leaves them alone */
    root.querySelector("[data-ds-week]").setAttribute("data-type-fit", "");
    var tlBox = root.querySelector("[data-ds-tl]");
    if (tlBox) tlBox.setAttribute("data-type-fit", "");
    fitWeek(root);
    if (window.requestAnimationFrame) requestAnimationFrame(function () { fitWeek(root); });
    setTimeout(function () { fitWeek(root); }, 600);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { fitWeek(root); });

    /* Footer · rules + pick in one line */
    var dan = (_kw && _kw.kids && _kw.kids.dan) || {};
    var bits = [];
    (Array.isArray(dan.leaveBys) ? dan.leaveBys : []).forEach(function (r) { bits.push(r.what); });
    var pick = (dan.picks || [])[0];
    if (pick) bits.push(pick.when + ": " + pick.what);
    var foot = root.querySelector("[data-ds-foot]");
    foot.textContent = bits.join("  ·  ");
    if (bits.length) foot.removeAttribute("hidden"); else foot.setAttribute("hidden", "");
    foot.setAttribute("data-type-fit", "");   /* HOTFIX1 r7 · fitWeek steps the footer type; the stage lift leaves it alone */
    fitWeek(root);   /* HOTFIX1 r7 · fit once more with the footer text in its row */
  }
  /* HOTFIX1 (a) · a wall day card that holds more rows than its height steps its layout and row type (below), never under
     the 16 px wall floor (Atlas 11:34 AM Dec 8); a card that still does not fit says so (data-bug="overflow", or
     "long-word" when one word is wider than its line) instead of hiding rows. Phones and the 1080 fit pass keep their own type. */
  function fitWeek(root) {
    /* HOLD1 T1e · below 1920 the stage scales the 1920x1080 wall (wardos-stage.js C2, data-wallmedia) and its wall-only rules
       apply, so the fit pass runs there too; judged on the real viewport alone it skipped, and the nowrap leave-by line ran
       past the seat with nothing to step it down or wrap it */
    var wall = (window.matchMedia && window.matchMedia("(min-width: 1400px) and (orientation: landscape)").matches) ||
      document.documentElement.getAttribute("data-wallmedia") === "1";
    if (!wall || document.documentElement.id === "dadfit1080") return;
    /* HOTFIX1 r4 (Alfred r3 #1/#2, Ruling A) · steps, in order, until the card fits: at each size from 24 down to 16 px, time
       beside title, then time over a full-width title; then two columns, then two columns stacked, 24 down to 16 px. A step fits when no row runs past the card, no title word is
       wider than its line (a word is never split), and no title takes more than 3 lines. A card that grows to two columns takes
       width from the others, so every card is checked again (a card never steps back down in one pass). */
    /* HOTFIX1 r7 (Alfred LIVE audit 7:08 AM Dec 9, defect 3) · the panel's own markup keeps height auto (inline), and the clock
       header sits above the seat inside it, so the 904 px seat ran 98 px past the 904 px panel band and the leave-by footer
       painted at y 1087, under the 1080 edge. The seat takes only what is left of the band under the header, so the footer row
       is inside the fit budget and the week row (minmax(0, 1fr)) gives the room; the day cards below fit to that height. */
    var seat = root.matches && root.matches("[data-dad-seat]") ? root : root.querySelector("[data-dad-seat]");
    if (seat && seat.offsetParent) {
      var band = 904 - seat.offsetTop;
      if (band > 0 && band < 904) seat.style.setProperty("height", band + "px", "important");
      else seat.style.removeProperty("height");
      /* the leave-by line is never cut at the right edge either: when one line does not hold it, it wraps at its spaces */
      var footEl = seat.querySelector("[data-ds-foot]");
      if (footEl) {
        footEl.style.removeProperty("white-space");
        footEl.style.removeProperty("font-size");
        /* HOTFIX1 r7 (live replay 5:10 PM Dec 9) · a wrapped footer takes a line from the week cards above it, so the line steps
           down 2 px to the 16 px floor first and wraps only if it still does not hold */
        var fpx = parseFloat(getComputedStyle(footEl).fontSize) || 16;
        while (footEl.scrollWidth > footEl.clientWidth + 1 && fpx > 16) {
          fpx = Math.max(16, fpx - 2);
          footEl.style.setProperty("font-size", fpx + "px", "important");
        }
        if (footEl.scrollWidth > footEl.clientWidth + 1) footEl.style.setProperty("white-space", "normal", "important");
      }
    }
    var STEPS = [[], ["is-stack"], ["is-2col"], ["is-2col", "is-stack"]];
    var days = [].slice.call(root.querySelectorAll(".ds-day"));
    var lvl = days.map(function () { return 0; });
    var setStep = function (day, k) {
      day.classList.remove("is-stack", "is-2col");
      STEPS[k].forEach(function (c) { day.classList.add(c); });
      var rows = [].slice.call(day.children).filter(function (c) { return !c.classList.contains("ds-dh"); });
      var half = Math.ceil(rows.length / 2);
      rows.forEach(function (r, n) {
        if (day.classList.contains("is-2col")) {
          r.style.setProperty("grid-column", String(n < half ? 1 : 2), "important");
          r.style.setProperty("grid-row", String((n % half) + 2), "important");
        } else { r.style.removeProperty("grid-column"); r.style.removeProperty("grid-row"); }
      });
    };
    var setPx = function (day, px) {
      day.querySelectorAll(".ds-rt, .ds-rw").forEach(function (c) {
        if (px) c.style.setProperty("font-size", px + "px", "important"); else c.style.removeProperty("font-size");
      });
    };
    var why = function (day, px) {
      var bad = "";
      day.querySelectorAll(".ds-rw").forEach(function (w) {
        if (bad) return;
        if (w.scrollWidth > w.clientWidth + 1) bad = "long-word";
        else if (w.getBoundingClientRect().height > 3 * px * 1.15 + 2) bad = "overflow";
      });
      if (bad) return bad;
      return (day.scrollHeight > day.clientHeight + 1 || day.scrollWidth > day.clientWidth + 1) ? "overflow" : "";
    };
    var fitDay = function (day, from) {
      /* one column first: at each size the stacked row is tried before the type steps down, so a narrow card keeps 24 px
         by layout (DADTYPE24) and only then shrinks; two columns only when one column does not fit at 16 px */
      var tries = [];
      for (var px = 24; px >= 16; px -= 2) [0, 1].forEach(function (k) { tries.push([k, px]); });
      [2, 3].forEach(function (k) { for (var q = 24; q >= 16; q -= 2) tries.push([k, q]); });
      for (var t = 0; t < tries.length; t++) {
        if (tries[t][0] < from) continue;
        setStep(day, tries[t][0]);
        setPx(day, tries[t][1]);
        if (!why(day, tries[t][1])) return { k: tries[t][0], bug: "" };
      }
      return { k: STEPS.length - 1, bug: why(day, 16) };
    };
    days.forEach(function (day) { day.removeAttribute("data-bug"); setPx(day, 0); setStep(day, 0); });
    days = [].filter.call(days, function (day) { return !day.classList.contains("is-open"); });   /* EMERG1 · an opened day is not squeezed */
    for (var pass = 0; pass < 3; pass++) {
      var grew = false;
      days.forEach(function (day, d) {
        var r = fitDay(day, lvl[d]);
        if (r.k > lvl[d] && STEPS[r.k].indexOf("is-2col") >= 0 && STEPS[lvl[d]].indexOf("is-2col") < 0) grew = true;
        lvl[d] = r.k;
        if (r.bug) day.setAttribute("data-bug", r.bug); else day.removeAttribute("data-bug");
      });
      if (!grew) break;
    }
    /* HOTFIX1 (a) · a Next 24 hours title is never cut to "..." on the wall: the whole title shows, and when the stops outgrow
       their card the stop type steps down 2 px to the 16 px floor (data-bug="overflow" if still too tall) */
    var tl = root.querySelector("[data-ds-tl]"), card = tl && tl.parentElement;
    if (!tl || !card) return;
    var tcells = tl.querySelectorAll(".ds-st, .ds-sw");
    tl.removeAttribute("data-bug");
    tl.querySelectorAll(".ds-sw").forEach(function (c) {
      ["display", "overflow", "-webkit-line-clamp", "overflow-wrap", "text-overflow"].forEach(function (k) { c.style.removeProperty(k); });
      c.style.setProperty("display", "block", "important");
      c.style.setProperty("overflow", "visible", "important");
      c.style.setProperty("-webkit-line-clamp", "unset", "important");
      c.style.setProperty("overflow-wrap", "normal", "important");
    });
    tcells.forEach(function (c) { c.style.removeProperty("font-size"); });
    var tall = function () { return card.scrollHeight > card.clientHeight + 1; };
    for (var tp = 26; tall() && tp > 16; ) {
      tp -= 2;
      tcells.forEach(function (c) { c.style.setProperty("font-size", tp + "px", "important"); });
    }
    if (tall()) tl.setAttribute("data-bug", "overflow");
  }
  function tick() {
    document.querySelectorAll("[data-ds-cd]").forEach(function (el) {
      el.textContent = fmtCountdown(+el.getAttribute("data-ds-cd") - Date.now());
    });
  }
  /* HOLD1 B7 (spec v8) · a refused key, or a held copy aged out, empties the seat at once; an answer that lands while either
     holds is never stored. Dad reads cal-live and kids-week only, so a cal-months drop leaves the seat alone. */
  function pfGone(feed) {
    var P = window.PrivateFeed;
    try { return !!(P && ((P.revoked && P.revoked()) || (P.dropped && P.dropped(feed)))); } catch (e) { return false; }
  }
  function blankSeat() {
    var root = document.querySelector("[data-dad-seat]");
    if (!root) return;
    var nx = root.querySelector("[data-ds-next]");
    if (nx) nx.innerHTML = '<div class="ds-kick">Up next</div><div class="ds-big"><span class="ds-time">Today</span></div><div class="ds-what">Reading your calendar</div>'; root.classList.add("ds-wait");
    ["[data-ds-line]", "[data-ds-tl]", "[data-ds-week]"].forEach(function (q) { var el = root.querySelector(q); if (el) el.innerHTML = ""; });
    var foot = root.querySelector("[data-ds-foot]");
    if (foot) { foot.textContent = ""; foot.setAttribute("hidden", ""); }
    fitWeek(root);
  }
  window.addEventListener("privatefeed:drop", function (ev) {
    var dt = (ev && ev.detail) || {};
    if (dt.why !== "revoked" && dt.feed !== "cal-live" && dt.feed !== "kids-week") return;
    /* HOLD1 E1 · kids-week alone dropping (held across midnight, no dated rows) keeps today's held cal-live rows */
    if (dt.why !== "revoked" && dt.feed === "kids-week" && _cal && !pfGone("cal-live")) { _kw = null; paint(); return; }
    _cal = null; _kw = null;
    clearNeverCue();
    blankSeat();
  });
  window.addEventListener("privatefeed:view", function (ev) { var dt = (ev && ev.detail) || {}; if (dt.feed === "cal-live" || dt.feed === "kids-week") { _cal = null; _kw = null; load(); } });
  /* HOLD1 B4 · the as-of cue takes the right end of the wall foot row; the foot steps its type again in what is left */
  window.addEventListener("privatefeed:asof", function () { var r = document.querySelector("[data-dad-seat]"); if (r) fitWeek(r); });
  function load() {
    H.loadCal(function (err, cal) { if (!err && cal && !pfGone("cal-live")) { _cal = cal; clearNeverCue(); paint(); } });
    fetch("kids-week.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (w) { if (w && !pfGone("kids-week")) { _kw = w; paint(); } }).catch(function () {});
  }
  /* EMERG1 Part B · a tap on the opened day near its corner pressed the day (pointerdown landed on it) but the click
     that followed was delivered to the seat (main.ds), so the close never ran: a real mouse or touch tap at the corner
     left the day open. While a day is open, a click anywhere inside the opened day's box closes it, whatever the
     click's target. Capture phase, so it runs before the toggle below and stops it from reopening the day. */
  document.addEventListener("click", function (ev) {
    var root = document.querySelector("[data-dad-seat]");
    var open = root && root.querySelector(".ds-day.is-open");
    if (!open || typeof ev.clientX !== "number") return;
    var r = open.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;
    ev.stopPropagation();
    _open = {};
    paint();
  }, true);
  document.addEventListener("click", function (ev) {
    var b = ev.target && ev.target.closest && ev.target.closest("[data-ds-day]");
    if (!b) return;
    var iso = b.getAttribute("data-ds-day");
    var was = !!_open[iso];
    _open = {}; if (!was) _open[iso] = true;   /* EMERG1 · one opened day at a time */
    paint();
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load); else load();
  setInterval(tick, 30000);
  /* EMERG1 · no calendar after 8 s: a compact line, never a huge dead board */
  /* SMALLFIX1 · EMERG1B r5 Alfred DA follow-up: a Dad seat whose calendar never arrives gets an as-of cue outside
     [data-ds-next]. The next-boot text stays "Reading your calendar" (HOLD1 nextBoot). No stamp exists, so the cue
     uses the shared no-stamp wording "Hub offline". */
  /* HOLD1 wins (ruling, 10:56 PM CT Dec 30 2026): a hub outage fails closed with a blank screen, so this cue never
     shows while the hub is down or unreachable. The hub counts as reachable only when a calendar feed answered live
     (cal-live, kids-week or cal-months status "live") and nothing is dropped or revoked. Hub down, a 5xx/530, a
     timeout, or no hub all leave those feeds offline or held, so the cue stays away. */
  function hubReachable() {
    var P = window.PrivateFeed, de = document.documentElement;
    try {
      if (!P || typeof P.state !== "function") return false;
      if (de.hasAttribute("data-pf-dropped") || de.hasAttribute("data-pf-revoked")) return false;
      if (pfGone("cal-live") || pfGone("kids-week")) return false;
      var f = P.state().feeds || {}, names = ["cal-live", "kids-week", "cal-months"];
      for (var i = 0; i < names.length; i++) if (f[names[i]] && f[names[i]].status === "live") return true;
      return false;
    } catch (e) { return false; }
  }
  function neverArrivedCue() {
    var root = document.querySelector("[data-dad-seat]");
    if (!root || _cal) return;
    if (!hubReachable()) { clearNeverCue(); return; }
    if (root.querySelector("[data-pf-asof]:not([hidden])")) return;   /* the shared cue already says it */
    var cue = root.querySelector("[data-ds-asof-never]");
    if (!cue) {
      cue = document.createElement("p");
      cue.setAttribute("data-ds-asof-never", "");
      cue.style.cssText = "display:block;margin:0;padding:0;font-size:16px;line-height:1.3;font-weight:600;letter-spacing:.02em";
      var foot = root.querySelector("[data-ds-foot]");
      if (foot && foot.parentNode === root) root.insertBefore(cue, foot.nextSibling);
      else root.appendChild(cue);
    }
    cue.textContent = "Hub offline";
    cue.hidden = false;
  }
  function clearNeverCue() { var c = document.querySelector("[data-dad-seat] [data-ds-asof-never]"); if (c && c.parentNode) c.parentNode.removeChild(c); }
  setTimeout(function () { var root = document.querySelector("[data-dad-seat]"); if (!root || _cal) return; root.classList.add("ds-wait"); neverArrivedCue(); /* r5: keep "Reading your calendar" so HOLD1 nextBoot stays true; the compact look is ds-wait CSS only */ }, 8000);
  setInterval(function () { var root = document.querySelector("[data-dad-seat]"); if (!root) return; if (_cal || !hubReachable()) { clearNeverCue(); return; } if (root.classList.contains("ds-wait")) neverArrivedCue(); }, 2000);
  setInterval(load, 5 * 60000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) load(); });
})();
