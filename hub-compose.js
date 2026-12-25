/* ACERFIX · shared hub roster, next leave, and the lights row.
   Plates are text nodes from HouseEventDisplay. No flip dots, no raw descriptions. */
(function (global) {
  "use strict";
  var NAMES = {
    ainsley: ["Ainsley", "AIN", "kid-ainsley.html"],
    hayes: ["Hayes", "HAY", "kid-hayes.html"],
    harris: ["Harris", "HAR", "kid-harris.html"],
    dan: ["Dad", "DAD", "sheet-today.html"]
  };
  var LEAVE = {
    "School pickup": 1,
    "School drop": 1,
    "Leave for swim": 1,
    "Leave for soccer": 1,
    "Leave for baseball": 1,
    "Leave for flag": 1
  };

  function nowMs() {
    try {
      if (global.HouseScene && HouseScene.now) return HouseScene.now().getTime();
    } catch (e) { /* wall clock */ }
    return Date.now();
  }

  function data() {
    var W = global.WardKids;
    return (W && W._data) || null;
  }

  function rowsOf(kid) {
    if (!kid) return [];
    var out = [];
    ["today", "upcoming", "school", "sports", "week", "appointments"].forEach(function (k) {
      var list = kid[k];
      if (Array.isArray(list)) list.forEach(function (r) { out.push(k === "today" && r && typeof r === "object" ? { row: r, today: true } : r); });
    });
    if (kid.hottest && typeof kid.hottest === "object") out.push(kid.hottest);
    return out;
  }

  function viewOf(row, audience) {
    var D = global.HouseEventDisplay;
    if (!D || (row && row.dadOnly)) return null;
    return D.summarize(row, audience);
  }

  /* WALLFIX1 #2 (Alfred 12:22) · a kid row counts from its ISO start and stays on until its ISO end (the refresh stamps startIso /
     endIso on every kids-week row). The glass law reads `when` down to the clock ('Sun · 12:05' arrives as '12:05'), so a row with no
     ISO is read only from the kid's own `today` list: today's Chicago date, am/pm from Dad's calendar rows at that clock (cal-live,
     same day), else 12 and 1-6 read pm, 7-11 read am. With no end known it stays on for an hour after its start. */
  var HOLD_NO_END = 60 * 60000, GRACE_NO_END = 10 * 60000;
  function chicagoParts(ms) {
    var day = "", off = "-06:00";
    var d = new Date(ms);
    day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
    var tz = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", timeZoneName: "shortOffset" }).format(d);
    var m = tz.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
    if (m) off = m[1] + (m[2].length === 1 ? "0" : "") + m[2] + ":" + (m[3] || "00");
    return { day: day, off: off };
  }
  function calRowsOn(day) {
    var H = global.HouseBoardStrip && HouseBoardStrip._h;
    var cal = H && typeof H.lastCal === "function" ? H.lastCal() : null;
    var list = (cal && (cal.upcomingLeaves || cal.events)) || [];
    return list.filter(function (e) {
      if (!e || e.allDay) return false;
      var st = Date.parse(e.startIso || e.start || "");
      if (!isFinite(st)) return false;
      try { return chicagoParts(st).day === day; } catch (x) { return false; }
    });
  }
  function clockOf(ms) {
    try {
      var t = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(ms));
      return t.replace(/\s*[AP]M$/i, "");
    } catch (e) { return ""; }
  }
  function span(item) {
    var row = item && item.row ? item.row : item;
    if (!row) return null;
    var st = Date.parse(row.startIso || row.start || "");
    if (isFinite(st)) {
      var en = Date.parse(row.endIso || row.end || "");
      return { start: st, end: isFinite(en) && en > st ? en : st + GRACE_NO_END, row: row };
    }
    if (!item.row || !item.today) return null;
    var when = String(row.when || row.time || "");
    if (/\ball day\b/i.test(when)) return null;
    var t = when.match(/(\d{1,2}):(\d{2})\s*([ap])?\.?m?\.?/i);
    if (!t) return null;
    var p;
    try { p = chicagoParts(nowMs()); } catch (e) { return null; }
    var h12 = (+t[1]) % 12, hit = null;
    if (!t[3]) {
      var clock = (+t[1]) + ":" + t[2];
      calRowsOn(p.day).forEach(function (e) {
        var es = Date.parse(e.startIso || e.start);
        if (!hit && clockOf(es) === clock) {
          var ee = Date.parse(e.endIso || e.end || "");
          hit = { start: es, end: isFinite(ee) && ee > es ? ee : es + HOLD_NO_END };
        }
      });
      if (hit) return { start: hit.start, end: hit.end, row: row };
    }
    var pm = t[3] ? /p/i.test(t[3]) : (h12 === 0 || h12 <= 6);
    var hh = h12 + (pm ? 12 : 0);
    var ms = Date.parse(p.day + "T" + (hh < 10 ? "0" : "") + hh + ":" + t[2] + ":00" + p.off);
    return isFinite(ms) ? { start: ms, end: ms + HOLD_NO_END, row: row } : null;
  }
  function whenMs(row) { var s = span(row); return s ? s.start : NaN; }
  /* SVCHUB1 (Alfred WALLLOOK1 r4 P0 hotfix) · every string field of the row, nested ones included, through the same services test
     the law uses (its own row test, rowServices, is not exported) */
  function rowAnyServices(row) {
    var FL = global.HouseFaceLaw, bag = [];
    (function walk(v, depth) {
      if (depth > 6 || v == null) return;
      if (typeof v === "string") { bag.push(v); return; }
      if (typeof v !== "object") return;
      for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k) && !/iso$|^(start|end)$/i.test(k)) walk(v[k], depth + 1);
    })(row, 0);
    return bag.some(function (x) { return FL.isServices(x) && FL.servicesCut(x) == null; });
  }
  /* HOTFIX1 (f) (Atlas 4:13 PM Dec 8) · the Dad tile does not repeat an all-day row a kid tile already shows (same start, same
     title once kid names are set aside); it moves on to the next row instead. Timed rows always count (DADSWIM1). */
  function tileKey(title) { return String(title || "").toLowerCase().replace(/\b(ainsley|hayes|harris|boys|kids)\b/g, "").replace(/[^a-z0-9]+/g, ""); }
  function shownOnKid(skip, ms, title) {
    var k = tileKey(title);
    return !!k && (skip || []).some(function (s) { return s.ms === ms && !!s.key && (s.key === k || k.indexOf(s.key) >= 0 || s.key.indexOf(k) >= 0); });
  }
  /* EMERG1 (Dan Dec 23 2026) · a row that names a kid and not Dad is that kid's, even on Dad's calendar ("Ainsley swim" was
     painted as Dad's 4:25 PM Swim). The Dad tile never takes it. */
  function rowKidOnly(row) {
    var s = [row && row.summary, row && row.title, row && row.what, row && row.label].filter(Boolean).join(" ");
    return /\b(ainsley|hayes|harris|boys|kids)\b/i.test(s) && !/\b(dan|daniel|dad)\b/i.test(s);
  }
  function calNextForDad(skip) {
    var H = global.HouseBoardStrip && HouseBoardStrip._h;
    var cal = H && typeof H.lastCal === "function" ? H.lastCal() : null;
    if (!cal || typeof H.listEvents !== "function") return null;
    var now = nowMs(), wrapped = [];
    H.listEvents(cal).forEach(function (e) {
      if (!e || e.allDay) return;
      var st = Date.parse(e.startIso || e.start || "");
      if (!isFinite(st) || !(st > now)) return;
      wrapped.push(e);
    });
    wrapped.sort(function (a, b) { return Date.parse(a.startIso || a.start) - Date.parse(b.startIso || b.start); });
    for (var i = 0; i < wrapped.length; i++) {
      var v = soonest({ upcoming: [wrapped[i]] }, "shared", false, skip);
      if (v) return v;
    }
    return null;
  }
  function calNextForKid(id, audience) {
    var H = global.HouseBoardStrip && HouseBoardStrip._h, E = global.Emerg1Next;
    var cal = H && typeof H.lastCal === "function" ? H.lastCal() : null;
    if (!cal || !E) return null;
    var rows = E.kidRows(cal, id, nowMs());
    for (var i = 0; i < rows.length; i++) { var v = soonest({ upcoming: [rows[i]] }, audience, false, null); if (v) return v; }
    return null;
  }
  function soonest(kid, audience, leaveOnly, skip) {
    var best = null;
    var now = nowMs();
    rowsOf(kid).forEach(function (item) {
      var sp = span(item);
      var row = item && item.row ? item.row : item;
      if (skip && rowKidOnly(row)) return;   /* skip is passed only for the Dad tile */
      var view = viewOf(row, audience);
      if (!view || !view.title) return;
      /* SVCHUB1 (Alfred WALLLOOK1 r4 P0 hotfix) · the strip re-runs the shared-surface services law: a row whose fields carry a
         services word the cut cannot clean drops, a title the cut cannot clean drops, and a cleanable title paints cut. Law
         missing: fail closed (no row). */
      var FL = global.HouseFaceLaw;
      if (!FL || typeof FL.isServices !== "function" || typeof FL.servicesCut !== "function") return;
      if (rowAnyServices(row)) return;
      var cut = FL.servicesCut(view.title);
      if (cut == null || !String(cut).trim()) return;
      if (cut !== view.title) { var v2 = {}; for (var kv in view) if (Object.prototype.hasOwnProperty.call(view, kv)) v2[kv] = view[kv]; v2.title = String(cut).trim(); view = v2; }
      if (/nothing next|nothing else/i.test(view.title)) return;
      if (leaveOnly && !LEAVE[view.title]) return;
      if (!sp || !(sp.end > now)) return;   /* WALLFIX1 #2 · on until it ends, not until it starts */
      var ms = sp.start;
      /* DADSWIM1 (Dan photo, Tue Dec 22 2026) · only an all-day row is set aside as a repeat. A timed row is Dad's own next drive:
         setting today's 4:25 swim aside because Ainsley's tile shows it moved Dad to Wednesday's. */
      var allDayRow = view.allDay || /all day/i.test(String(view.time || (row && row.when) || ""));
      if (allDayRow && shownOnKid(skip, ms, view.title)) return;
      /* HOTFIX1 r7 (Atlas 7:18 AM Dec 9, IL-019) · a kid tile skips a today row whose line the Day panel already lists under All day
         ("School specials" painted on Harris's tile at 7:00 AM as well as in the column) and shows that kid's next row instead */
      if (_dayAll.length && sameChicagoDay(ms, now) && _dayAll.indexOf(tileKey(view.title)) >= 0) return;
      if (!view.time) {
        var clock = String((row && row.when) || "").match(/(\d{1,2}:\d{2}\s*(?:am|pm))/i);
        if (clock) view = { title: view.title, time: clock[1] };
      }
      /* TIMESCASE1 (IL-001) · the hero's next-timed-row rule (kids-data.js consumePickNext): a timed row that is on now or starts
         later today wins over today's all-day row; the all-day row holds the tile only when nothing timed is left today, and
         a later day's rows read in start order after it */
      var timedToday = !view.allDay && !/^all day$/i.test(String(view.time || "")) && (ms <= now || sameChicagoDay(ms, now));
      var rank = timedToday ? 0 : 1;
      if (!best || rank < best.rank || (rank === best.rank && ms < best.ms)) best = { ms: ms, view: view, rank: rank };
    });
    if (!best) return null;
    var out = {};
    for (var k in best.view) if (Object.prototype.hasOwnProperty.call(best.view, k)) out[k] = best.view[k];
    out.startMs = best.ms;   /* TILECUE1 · the tile reads the day from the row's own start */
    return out;
  }

  /* TILECUE1 (Alfred 16:22 P1) · a tile row that starts on a later Chicago day leads with its weekday ("MON 8:10 AM", "WED All day"),
     the same day rule as house-hub-tiles-bind.js mtFor (today: time only; any other day: day badge + time). A row already running
     (started before now, e.g. an all-day row or one that began yesterday) reads as now and gets no day. */
  function dayCue(view) {
    if (!view || !isFinite(view.startMs)) return "";
    var now = nowMs();
    if (!(view.startMs > now)) return "";
    try {
      if (chicagoParts(view.startMs).day === chicagoParts(now).day) return "";
      return sentenceDay(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short" }).format(new Date(view.startMs)));   /* TIMESCASE1 (IL-016) */
    } catch (e) { return ""; }
  }
  /* TIMESCASE1 (IL-016) · a weekday in a clock label reads in sentence case ("Mon", never "MON") */
  function sentenceDay(d) { d = String(d || ""); return d.charAt(0).toUpperCase() + d.slice(1).toLowerCase(); }
  function tileTime(view) {
    if (!view) return "";
    var t = view.time ? String(view.time).replace(/\b([ap])m\b/i, function (_, ap) { return ap.toUpperCase() + "M"; }) : "";
    var d = dayCue(view);
    if (!d) return t;
    return d + " " + (t || "All day");
  }

  function setText(parent, cls, text) {
    var el = parent.querySelector("." + cls);
    if (el) el.textContent = text || "";
    return el;
  }

  function paintCard(anchor, id) {
    var spec = NAMES[id];
    if (!anchor || !spec) return;
    var kid = data() && data().kids ? data().kids[id] || data().kids[id === "dan" ? "dad" : id] : null;
    var audience = id === "ainsley" || id === "dan" ? "shared" : id;
    var view = soonest(kid, audience, false, id === "dan" ? _kidShown : null);
    /* HOTFIX1 (f) · once the Dad tile sets aside what the kid tiles show, an empty Dad slot reads the house's next timed stop
       from the same calendar the left list paints (already law-cleaned and away-filtered), never a false "Nothing next" */
    if (id === "dan" && !view) view = calNextForDad(_kidShown);
    /* EMERG1 · a kid tile with nothing, or only the all-day no-school line, shows that kid's real next calendar item */
    if (id !== "dan" && (!view || /no[ -]?school/i.test(view.title))) view = calNextForKid(id, audience) || view;
    if (id !== "dan" && view && view.title) _kidShown.push({ ms: view.startMs, key: tileKey(view.title) });
    while (anchor.firstChild) anchor.removeChild(anchor.firstChild);
    var name = document.createElement("span");
    name.className = "roster-name";
    var full = document.createElement("span");
    full.className = "tile-label roster-full";
    full.textContent = spec[0];
    var abbr = document.createElement("span");
    abbr.className = "roster-abbr";
    abbr.textContent = spec[1];
    name.appendChild(full);
    name.appendChild(abbr);
    var plate = document.createElement("span");
    plate.className = "roster-plate";
    if (id === "dan") plate.setAttribute("data-dad-stage", "");
    var time = document.createElement("span");
    time.className = "roster-time";
    time.textContent = tileTime(view);   /* TILECUE1 */
    var title = document.createElement("span");
    title.className = "roster-title";
    if (view && view.title) {
      /* TILECUE1 r2 · Ainsley's own tile may say plain Appointment; the neutral label is for shared surfaces */
      var ED = global.HouseEventDisplay;
      title.textContent = (id === "ainsley" && ED && ED.isNeutralLabel && ED.isNeutralLabel(view.title)) ? "Appointment" : view.title;
      plate.classList.remove("roster-empty");
    } else if (data()) {
      title.textContent = "Nothing next";
      plate.classList.add("roster-empty");
    } else if (hubDown) {
      title.textContent = "";
      plate.classList.add("roster-empty");
    } else {
      title.textContent = "";
      plate.classList.remove("roster-empty");
    }
    plate.appendChild(time);
    plate.appendChild(title);
    anchor.appendChild(name);
    anchor.appendChild(plate);
    if (id !== "dan") {
      var keep = document.createElement("span");
      keep.className = "kf-stage";
      keep.hidden = true;
      anchor.appendChild(keep);
    }
    if (id !== "dan") anchor.classList.add("kid-flip");
    var dest = spec[2];
    if (global.HouseAudit && HouseAudit.href) dest = HouseAudit.href(dest);
    anchor.setAttribute("href", dest);
    var label = spec[0] + " " + spec[1];
    if (view && view.title) label += " " + (tileTime(view) ? tileTime(view) + " " : "") + view.title;   /* TILECUE1 */
    anchor.setAttribute("aria-label", label);
  }

  /* HOTFIX1 (c) (Atlas 4:13 PM Dec 8) · a rail title longer than its two-line box no longer ends in a clamp "…" ("iReady 10:00-…"):
     the clamp lifts and the type steps down 2 px at a time to the 16 px wall floor until the whole title fits the same box;
     a title still too long at the floor says so (data-bug="overflow") */
  function fitRoster() {
    [].forEach.call(document.querySelectorAll("a.tile .roster-plate:not(.roster-empty) .roster-title"), function (t) {
      t.style.removeProperty("font-size");
      t.style.removeProperty("-webkit-line-clamp");
      t.style.removeProperty("max-height");
      t.removeAttribute("data-bug");
      var box = t.clientHeight;
      if (!(box > 0) || t.scrollHeight <= box + 1) return;
      t.style.setProperty("-webkit-line-clamp", "unset", "important");
      t.style.setProperty("max-height", box + "px", "important");
      var px = parseFloat(getComputedStyle(t).fontSize) || 30;
      while (t.scrollHeight > box + 1 && px > 16) {
        px = Math.max(16, px - 2);
        t.style.setProperty("font-size", px + "px", "important");
      }
      if (t.scrollHeight > box + 1) t.setAttribute("data-bug", "overflow");
    });
  }
  var _kidShown = [];
  var _dayAll = [];
  function sameChicagoDay(a, b) {
    try { return chicagoParts(a).day === chicagoParts(b).day; } catch (e) { return false; }
  }
  function paintRoster() {
    _kidShown = [];
    ["ainsley", "hayes", "harris", "dan"].forEach(function (id) {
      paintCard(document.querySelector("a.tile." + id), id);
    });
    fitRoster();
    if (global.requestAnimationFrame) global.requestAnimationFrame(fitRoster);
    setTimeout(fitRoster, 400);
  }

  function paintNext() {
    var card = document.getElementById("hub-next-leave");
    if (!card) return;
    var week = data();
    var best = null;
    var now = nowMs();
    if (week && week.kids) {
      Object.keys(NAMES).forEach(function (id) {
        var kid = week.kids[id];
        rowsOf(kid).forEach(function (item) {
          var row = item && item.row ? item.row : item;
          var view = viewOf(row, "shared");
          if (!view || !LEAVE[view.title]) return;
          var ms = Date.parse(row.startIso || row.start || "");
          if (!isFinite(ms) || ms < now - 60 * 1000) return;
          if (!best || ms < best.ms) best = view;
        });
      });
    }
    var time = card.querySelector(".hub-next-time");
    var title = card.querySelector(".hub-next-title");
    if (!week) {
      card.hidden = !!hubDown;
      if (time) time.textContent = "";
      if (title) title.textContent = "";
      return;
    }
    var shown = false;
    if (best) {
      Object.keys(NAMES).forEach(function (id) {
        var kid = week.kids[id] || week.kids[id === "dan" ? "dad" : id];
        var view = soonest(kid, id === "ainsley" || id === "dan" ? "shared" : id, false);
        if (view && view.title === best.title) shown = true;
      });
    }
    if (!best || shown) {
      card.hidden = true;
      if (time) time.textContent = "";
      if (title) title.textContent = "";
      return;
    }
    card.hidden = false;
    if (time) time.textContent = best.time || "All day";
    if (title) title.textContent = best.title;
  }

  function trimLights() {
    var grid = document.getElementById("hub-lights-grid");
    if (!grid) return;
    var items = grid.querySelectorAll(".hub-sw");
    var extra = 0;
    for (var i = 0; i < items.length; i++) {
      if (i < 3) items[i].removeAttribute("hidden");
      else { items[i].setAttribute("hidden", ""); extra += 1; }
    }
    var note = document.getElementById("hub-lights-more-count");
    if (note) note.textContent = extra ? extra + " more on the full board" : "";
  }

  var hubDown = false;
  var retryTimer = 0;
  var OFFLINE_LINE = "Calendar is taking a break";
  function offlineNode() {
    var line = document.getElementById("hub-offline-line");
    if (line || !document.body) return line;
    line = document.createElement("p");
    line.id = "hub-offline-line";
    line.setAttribute("role", "status");
    line.hidden = true;
    var panel = document.querySelector(".panel");
    if (panel) panel.appendChild(line);
    return line;
  }
  function offlineText(line) {
    var text = line.querySelector("[data-offline-text]");
    if (text) return text;
    line.textContent = "";
    text = document.createElement("span");
    text.setAttribute("data-offline-text", "");
    line.appendChild(text);
    return text;
  }
  function paintOffline() {
    var line = offlineNode();
    if (!line) return;
    var unpaired = document.documentElement.getAttribute("data-pair-banner") === "1";
    var show = hubDown && !unpaired;
    line.hidden = !show;
    offlineText(line).textContent = show ? OFFLINE_LINE : "";
  }
  function retryFeeds() {
    if (retryTimer) return;
    var w = global.WardKids;
    if (!w || typeof w.loadJSON !== "function") return;
    retryTimer = setInterval(function () {
      w.loadJSON(function (err, d) {
        if (err || !d) return;
        try { w._data = d; } catch (e) { /* */ }
        clearInterval(retryTimer);
        retryTimer = 0;
        hubDown = false;
        paintOffline();
        paintRoster();
        paintNext();
        try { document.dispatchEvent(new CustomEvent("house:kids-data-ready", { detail: { data: d } })); } catch (e2) { /* */ }
      });
    }, 8000);
  }
  function boot() {
    if (!data()) { hubDown = true; retryFeeds(); }
    paintOffline();
    paintRoster();
    paintNext();
    trimLights();
    document.addEventListener("house:kids-data-ready", function () {
      hubDown = false;
      if (retryTimer) { clearInterval(retryTimer); retryTimer = 0; }
      paintOffline();
      paintRoster();
      paintNext();
    });
    /* HOTFIX1 r7 (IL-019) · the Day panel paints after the tiles; the tiles repaint when its All day list changes,
       and always once on the first house:day-painted after cal-live loads so Dad's calNextForDad() fallback never stays empty */
    var _calPainted = false;
    document.addEventListener("house:day-painted", function (ev) {
      var keys = ((ev && ev.detail && ev.detail.allDay) || []).map(tileKey).filter(Boolean).sort();
      var same = keys.join("|") === _dayAll.join("|");
      _dayAll = keys;
      if (same && _calPainted) return;
      _calPainted = true;
      paintRoster();
    });
    document.addEventListener("house:kids-data-missing", function () {
      hubDown = true;
      paintOffline();
      paintRoster();
      paintNext();
      retryFeeds();
    });
    var grid = document.getElementById("hub-lights-grid");
    if (grid && global.MutationObserver) {
      new MutationObserver(trimLights).observe(grid, { childList: true });
    }
    if (global.MutationObserver) {
      new MutationObserver(paintOffline).observe(document.documentElement, { attributes: true, attributeFilter: ["data-pair-banner"] });
    }
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})(typeof window !== "undefined" ? window : globalThis);
