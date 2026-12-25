/* House Face · live leave-by / Schedule strip (HUBSCROLL1 · kid-first schedule).
   Date labels ALWAYS from HouseClock (America/Chicago).
   Authority: data/cal-live.json (dmward23 → cal-from-events.mjs).
   Panel paints today's remaining + tomorrow peek (dense list, hub-scale type).
   Never paint a past boardStrip.time/place. Never silent day-lagged kids-week.
   Glass law NOCUSTODY1 (scripts/qa/nocustody.test.mjs).
   CAL_FRESH_MS = 6 hours — past that, or asOfIso ≠ clock day → fail-closed CAL STALE. */
(function (global) {
  "use strict";
  /* SCHOOLNAMES1 · the school code / name never live in git: "§" = role "school" tokens, "¶" = full names, from school-names.js
     (private runtime source; none known = the school part of the pattern matches nothing). */
  var SCHRX = function (src, flags) {
    var S = (typeof globalThis !== "undefined" ? globalThis : window).SchoolNames;
    return S ? S.rx(src, flags) : new RegExp(String(src).split("§").join("(?!)").split("¶").join("(?!)"), flags || "");
  };

  var CAL_FRESH_MS = 6 * 60 * 60 * 1000;
  var MAX_TODAY = 12;
  var MAX_TOMORROW = 12;

  /** Kid / school / sports glass — never drop these for errands. */
  function isKidActivity(ev) {
    var s = String((ev && (ev.summary || ev.place || "")) || "");
    /* TMRSORT1 · a kid item is named for a kid or comes off a kid school calendar; a bare word like "game" is not a kid
       (Dan's "ALCS Game 4" is his). TEXTLAW3/SCHOOLWORD1: school days read "No School", the school code reads "school" */
    if (/\b(Ainsley|Hayes|Harris|Boys|Kids)\b/i.test(s)) return true;
    if (SCHRX(String.raw`\b(§|LKMS|school)\b`, "i").test(s)) return true;   /* SCHOOLNAMES1 · school code via the private names route */
    if (/\b(No School|Early Release|Half Day|1\/2 Day)\b/i.test(s)) return true;   /* privacy-scan:allow calendar_string */
    return false;
  }

  function isNoiseEvent(ev) {
    var s = String((ev && (ev.summary || ev.place || "")) || "");
    if (isKidActivity(ev)) return false;
    if (/^Free\b/i.test(s)) return true;
    if (/\b(Amazon|Hank|HD #\d+|lever return|vanity|scooter)\b/i.test(s)) return true;
    if (/^Dan\b/i.test(s) && !/\b(Hayes|Harris|Ainsley|Boys)\b/i.test(s)) return true;
    if (/^Leave\s*·/i.test(s) && !SCHRX(String.raw`\b(Hayes|Harris|Ainsley|Boys|§|swim|flag|baseball)\b`, "i").test(s)) return true;
    return false;
  }

  function sortByStart(a, b) {
    return eventStartMs(a) - eventStartMs(b);
  }

  /** TMRSORT1 · the Tomorrow list reads in clock order: all-day first, then timed rows by start. Over the cap,
      the latest non-kid rows go first; kid rows are never sliced off; order never changes. */
  function byClock(a, b) {
    if (!!a.allDay !== !!b.allDay) return a.allDay ? -1 : 1;
    return eventStartMs(a) - eventStartMs(b);
  }
  function capByClock(items, softCap) {
    var list = (items || []).slice().sort(byClock);
    softCap = softCap || MAX_TOMORROW;
    while (list.length > softCap) {
      var drop = -1;
      for (var i = list.length - 1; i >= 0; i--) { if (!isKidActivity(list[i]) || isNoiseEvent(list[i])) { drop = i; break; } }
      if (drop < 0) break;
      list.splice(drop, 1);
    }
    return list;
  }

  /** Prefer kid activities; never slice them off for noise. */
  function preferKidItems(items, softCap) {
    softCap = softCap || MAX_TOMORROW;
    var list = (items || []).slice();
    var kid = [];
    var rest = [];
    for (var i = 0; i < list.length; i++) {
      if (isKidActivity(list[i]) && !isNoiseEvent(list[i])) kid.push(list[i]);
      else rest.push(list[i]);
    }
    var out = kid.concat(rest);
    var floor = kid.length;
    var cap = Math.max(softCap, floor);
    return out.slice(0, Math.min(out.length, cap));
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* NODATA3 · no em dashes or arrows on the face: " — " reads " · ", "MOVED →" reads "moved to", "3:30p→CLE" reads "3:30p to CLE" */
  function faceDash(s) {
    return String(s == null ? "" : s)
      .replace(/\bMOVED\s*[\u2192\u21d2\u27a1]\s*/g, "moved to ").replace(/\bmoved\s*[\u2192\u21d2\u27a1]\s*/gi, "moved to ")
      .replace(/\s*[\u2192\u21d2\u27a1]\s*/g, " to ")
      .replace(/\s*\u2014\s*/g, " \u00b7 ")
      .replace(/(\s*\u00b7\s*){2,}/g, " \u00b7 ").replace(/^\s*\u00b7\s*|\s*\u00b7\s*$/g, "");
  }
  /** Kids-safe glass law NOCUSTODY1. */
  function kidsSafe(s) {
    var t = String(s == null ? "" : s);
    t = t.replace(/\s*\bcustody\b\s*/gi, " ").replace(/\s{2,}/g, " ").trim(); /* NOCUSTODY1 · the word is removed, nothing put in its place */ /* custody-law:allow */
    if (typeof window !== "undefined" && window.AwayFilter) t = window.AwayFilter.glass(t); /* AWAYLAW1 */
    return faceDash(t);
  }

  function parseMs(iso) {
    if (!iso) return 0;
    var t = Date.parse(iso);
    return Number.isFinite(t) ? t : 0;
  }

  /* STALE1 (IL-049) · a cache stamp more than 5 min in the future is clock skew or a bad hub stamp: it reads stale (age Infinity),
     never fresh forever. Up to 5 min ahead is normal clock jitter and still reads as age 0 or near it. */
  var STALE_SKEW_MS = 5 * 60 * 1000;
  function ageMs(data) {
    if (!data) return Infinity;
    var t = parseMs(data.fetchedAt || data.updatedAt);
    if (!t) return Infinity;
    var age = Date.now() - t;
    return age < -STALE_SKEW_MS ? Infinity : age;   /* STALE1 */
  }

  /** Clean CT wall time · "8:10 AM" (HUBFMT1 · never bare H:MM / never 24h ISO). */
  function clockTimeFromIso(iso) {
    if (!iso) return "";
    try {
      if (global.HouseClock && HouseClock.timeLabel) {
        return HouseClock.timeLabel(new Date(iso));
      }
      var p = {};
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Chicago",
        hour: "numeric",
        minute: "2-digit",
        hour12: true
      }).formatToParts(new Date(iso)).forEach(function (x) {
        if (x.type !== "literal") p[x.type] = x.value;
      });
      var ap = p.dayPeriod ? (" " + p.dayPeriod) : "";
      return (p.hour || "") + ":" + (p.minute || "") + ap;
    } catch (e) {
      return "";
    }
  }

  function shortPlace(ev, cap) {
    var summary = typeof ev === "string" ? ev : String((ev && (ev.summary || ev.place || ev.what)) || "");
    var D = global.HouseEventDisplay;
    if (D && typeof D.summarize === "function") {
      /* The page sets WardosAudience (sheet-dan.html sets "adult"). The strip does not read the URL. */
      var who = global.WardosAudience || "shared";
      var event = typeof ev === "string" ? { summary: ev, title: ev, what: ev } : ev;
      if (event && !event.summary && summary) { event.summary = summary; event.title = event.title || summary; event.what = event.what || summary; }
      var view = D.summarize(event, who);
      return view && view.title ? view.title : "";
    }
    var s = kidsSafe(String(summary || "").trim());
    s = s.replace(/^Leave\s*[·•\-–—]\s*/i, "");
    s = s.replace(/\(\s*Mom[^)]*\)/gi, "");
    s = s.replace(/\bMom\b[^·]*/gi, "");
    /* CODESTRIP1 · booking/confirmation codes and flight numbers are noise on the face (codes, flight numbers, airport legs) */
    s = s.replace(/#[A-Z0-9]{5,8}(\/#[A-Z0-9]{5,8})*/g, "").replace(/\(\s*[A-Z]{2}\s?\d{2,4}\s*\)/g, "").replace(/\b(WN|AA|DL|UA|AS|B6|F9|NK)\s?\d{2,4}\b/g, "");
    /* LAW8C1 · tickets read as the game, never the seats: "A @ B (Sec N Row X n-n), Game 4" -> "A vs B, Game 4" */
    s = s.replace(/\s*\(\s*(?:Sec(?:tion)?|Row|Seats?)\b[^)]*\)/gi, "").replace(/\s+@\s+/g, " vs ");
    s = s.replace(/\s{2,}/g, " ").replace(/\s·\s*$/g, "").trim();
    /* GATE3WRAP1 · let the line wrap; never cut mid-word or add an ellipsis glyph */
    cap = cap || 64;
    if (s.length > cap) {
      s = s.slice(0, cap).replace(/\s+\S*$/, "").replace(/[\s·:—–\-(]+$/, "");
    }
    return s;
  }

  function eventStartMs(ev) {
    if (!ev) return 0;
    if (ev.startMs && Number.isFinite(ev.startMs)) return ev.startMs;
    return parseMs(ev.start || ev.startDateTime || ev.dateTime);
  }

  /* WALLFIX1 #1 · a timed row stays on until it ends; no usable end = start + the 10-minute grace layoutDay always gave */
  function eventEndMs(ev) {
    var st = eventStartMs(ev);
    var en = ev ? (ev.endMs && Number.isFinite(ev.endMs) ? ev.endMs : parseMs(ev.end || ev.endIso || ev.endDateTime)) : NaN;
    return Number.isFinite(en) && en > st ? en : st + 10 * 60000;
  }
  /* WALLFIX1 #4 · all-day is honoured whatever the row shape: allDay true, a date-only start, or a span from Chicago midnight
     to a later Chicago midnight (24 h or more). An all-day row never prints a clock. */
  function ctMidnight(ms) {
    try {
      var t = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Chicago", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms));
      return t === "00:00";
    } catch (e) { return false; }
  }
  function isAllDayEv(ev) {
    if (!ev) return false;
    if (ev.allDay === true || ev.allDay === "true") return true;
    var s = String(ev.start || ev.startIso || ev.startDateTime || "");
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return true;
    var st = parseMs(s), en = parseMs(ev.end || ev.endIso || "");
    return !!(Number.isFinite(st) && Number.isFinite(en) && en - st >= 23 * 3600000 && ctMidnight(st) && ctMidnight(en));
  }
  function withAllDay(ev) {
    if (!ev || ev.allDay === true || !isAllDayEv(ev)) return ev;
    var o = {}; for (var k in ev) if (Object.prototype.hasOwnProperty.call(ev, k)) o[k] = ev[k];
    o.allDay = true;
    return o;
  }
  function timeLabel(ev, allText) { return isAllDayEv(ev) ? allText : shortTime(ev.start || ev.startIso); }

  /** Chicago calendar day for timed events; date-only for all-day (Z midnight = that UTC date). */
  function eventDayIso(ev) {
    if (!ev) return "";
    var start = ev.start || ev.startDateTime || ev.dateTime || "";
    if (ev.allDay) {
      var m = String(start).match(/^(\d{4}-\d{2}-\d{2})/);
      return m ? m[1] : "";
    }
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Chicago",
        year: "numeric", month: "2-digit", day: "2-digit"
      }).format(new Date(eventStartMs(ev)));
    } catch (e) {
      var m2 = String(start).match(/^(\d{4}-\d{2}-\d{2})/);
      return m2 ? m2[1] : "";
    }
  }

  function addDaysIso(iso, days) {
    var parts = String(iso || "").split("-");
    if (parts.length !== 3) return "";
    var d = new Date(Date.UTC(+parts[0], +parts[1] - 1, +parts[2]));
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function dowShortFromIso(iso) {
    try {
      var parts = String(iso).split("-");
      var d = new Date(Date.UTC(+parts[0], +parts[1] - 1, +parts[2], 12, 0, 0));
      return new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Chicago", weekday: "short"
      }).format(d);
    } catch (e) {
      return "";
    }
  }

  /* SOFTGONE1 · placeholders never get the big card or a countdown */
  var SOFT_TITLE = /(^\s*[\[(]?\s*(cancel+ed|cxl|done|backup|tentative)\b)|\btbd\b|\bcancel if\b/i;
  /* AWAYONE1 · one dress-up law (HouseFaceLaw.keepEvent, house-face-law.js) and one away source (AwayFilter on
     cal-months withDan, away-filter.js); cal-live already arrives away-filtered through its fetch, this is the same law
     for a payload handed in directly. Both callers are defensive (old cached page = no filter, never a throw). */
  function lawOk(e) {
    if (global.HouseFaceLaw && !HouseFaceLaw.keepEvent(e)) return false;
    var AF = global.AwayFilter;
    if (AF && AF.hasMonths && AF.hasMonths() && !AF.keepItem(e, AF.now())) return false;
    return true;
  }
  function wallMs() {
    try { if (global.HouseScene && HouseScene.now) return HouseScene.now().getTime(); } catch (e) { /* real clock */ }
    return Date.now();
  }
  function listEvents(cal) {
    var l = (cal && (cal.upcomingLeaves || cal.events)) || [];
    return l.map(withAllDay).filter(function (e) {
      if (!e || SOFT_TITLE.test(String(e.summary || e.title || ""))) return false;
      /* EMERG1 · Dad's trip planning never paints on shared glass (the Dad sheet, audience "adult", keeps it) */
      var said = String(e.summary || e.title || "");
      if ((global.WardosAudience || "shared") !== "adult" && /\b(to book|booking|choosing it|free cancellation|cancel by)\b/i.test(said) && !/\b(ainsley|hayes|harris|boys|kids)\b/i.test(said)) return false;
      if (!lawOk(e)) return false;
      var D = global.HouseEventDisplay;
      if (D && D.isDenied && D.isDenied(e)) return false;
      if (D && typeof D.summarize === "function" && !shortPlace(e)) return false;
      return true;
    }); /* LAW8C1 + LIVELAW1 + AWAYLAW1 · AWAYONE1 · ACERFIX clinical rows never reach glass */
  }

  /** First future event by start (> now). */
  function pickNextFuture(cal, nowMs) {
    nowMs = nowMs || Date.now();
    var list = listEvents(cal);
    var future = [];
    for (var i = 0; i < list.length; i++) {
      var ev = list[i];
      if (ev.allDay) continue; /* next hero prefers timed leave */
      var ms = eventStartMs(ev);
      if (ms > nowMs) future.push(ev);
    }
    future.sort(function (a, b) { return eventStartMs(a) - eventStartMs(b); });
    if (!future.length) {
      /* fall back: any future including all-day tomorrow */
      for (var j = 0; j < list.length; j++) {
        var ms2 = eventStartMs(list[j]);
        if (ms2 > nowMs) future.push(list[j]);
      }
      future.sort(function (a, b) { return eventStartMs(a) - eventStartMs(b); });
    }
    if (!future.length) return null;
    var first = future[0];
    var firstMs = eventStartMs(first);
    for (var k = 0; k < future.length; k++) {
      if (eventStartMs(future[k]) !== firstMs) break;
      if (future[k].busy) return future[k];
    }
    return first;
  }

  function remainingToday(cal, clock, nowMs) {
    nowMs = nowMs || Date.now();
    var today = clock.iso;
    var out = [];
    var list = listEvents(cal);
    for (var i = 0; i < list.length; i++) {
      var ev = list[i];
      if (eventDayIso(ev) !== today) continue;
      if (ev.allDay) {
        /* all-day today: show while day is current */
        out.push(ev);
        continue;
      }
      if (eventEndMs(ev) > nowMs) out.push(ev);   /* WALLFIX1 #1 · in progress stays on */
    }
    out.sort(function (a, b) {
      var ka = isKidActivity(a) ? 0 : (isNoiseEvent(a) ? 2 : 1);
      var kb = isKidActivity(b) ? 0 : (isNoiseEvent(b) ? 2 : 1);
      if (ka !== kb) return ka - kb;
      if (a.allDay && !b.allDay) return -1;
      if (!a.allDay && b.allDay) return 1;
      return eventStartMs(a) - eventStartMs(b);
    });
    return preferKidItems(out, MAX_TODAY);
  }

  function tomorrowPeek(cal, clock) {
    var tmr = addDaysIso(clock.iso, 1);
    var list = listEvents(cal);
    var kid = [];
    var busy = [];
    var allday = [];
    var other = [];
    var noise = [];
    for (var i = 0; i < list.length; i++) {
      var ev = list[i];
      if (eventDayIso(ev) !== tmr) continue;
      if (ev.allDay) {
        if (isKidActivity(ev)) kid.push(ev);
        else allday.push(ev);
      } else if (isNoiseEvent(ev)) {
        noise.push(ev);
      } else if (isKidActivity(ev)) {
        kid.push(ev);
      } else if (ev.busy) {
        busy.push(ev);
      } else {
        other.push(ev);
      }
    }
    /* TMRSORT1 · clock order (all-day first, then by start); noise rows are the first to go over the cap */
    var merged = kid.concat(allday).concat(busy).concat(other);
    var items = capByClock(merged, MAX_TOMORROW);
    if (items.length < MAX_TOMORROW) items = capByClock(items.concat(noise.slice(0, MAX_TOMORROW - items.length)), MAX_TOMORROW);
    return { day: tmr, dow: dowShortFromIso(tmr), items: items };
  }

  function stripFromEvent(ev, clock) {
    if (!ev) {
      return {
        label: "Schedule · today",
        time: "",
        place: "Clear · no future on glass",
        detailHtml: "Calendar window empty · America/Chicago",
        badge: clock.dow
      };
    }
    var startMs = eventStartMs(ev);
    var startIsoDay = eventDayIso(ev) || clock.iso;
    var isToday = startIsoDay === clock.iso;
    var dow = clock.dow;
    try {
      dow = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Chicago", weekday: "short"
      }).format(new Date(startMs));
    } catch (e2) { /* keep */ }
    var place = shortPlace(ev, ev._merged ? 120 : 64);
    var time = ev.allDay ? "All day" : (clockTimeFromIso(ev.start) || "");
    if (!place) place = "Calendar item";
    return {
      label: isToday ? "Schedule · today" : ("Schedule · " + dow),
      _dayIso: startIsoDay,
      _dow: dow,
      time: time === "All day" ? "" : time,
      place: place,
      detailHtml: "<strong>" + esc(time) + "</strong> " + esc(place),
      badge: isToday ? clock.dow : dow
    };
  }

  /* HUBPAIR1 · a Dad screen that cannot pair says so instead of "All clear" (kid boards keep the plain word) */
  function clearWord() { try { var P = window.PrivateFeed; return P && typeof P.needsPairing === "function" && P.needsPairing() ? "Needs pairing" : "All clear"; } catch (e) { return "All clear"; } }
  function staleStrip(clock, reason) {
    return {
      label: "Schedule · today",
      time: "",
      place: clearWord(), /* HUBPIN1 · plain empty state; the reason stays internal (_reason). HUBPAIR1 · or Needs pairing */
      detailHtml: "",
      badge: clock.dow,
      _stale: true,
      _reason: reason || "calendar offline",
      today: [],
      tomorrow: { day: "", dow: "", items: [] }
    };
  }

  function calIsFresh(cal, clock) {
    if (!cal) return { ok: false, reason: "calendar offline" };
    if (cal.status === "error") {
      return { ok: false, reason: "cal error: " + (cal.error || "unknown") };
    }
    if (cal.status === "stale") {
      return { ok: false, reason: "cal-live status stale" };
    }
    if (cal.status !== "live") {
      return { ok: false, reason: "cal-live status " + (cal.status || "unknown") };
    }
    /* HOLD1 E2 (Atlas ruling on Alfred E1 D5, Dec 10) · no age fold at all: a LIVE payload over 6 h old keeps painting with
       the "As of" cue (private-feed.js), exactly like a held copy. The only fold is a different CT day (below; for held
       copies private-feed.js heldView re-cuts to today first). CAL_FRESH_MS stays exported for readers, it gates nothing. */
    if (cal.asOfIso && clock && cal.asOfIso !== clock.iso) {
      return {
        ok: false,
        reason: "facts as-of " + cal.asOfIso + " · clock " + clock.iso
      };
    }
    return { ok: true, reason: null };
  }

  function futureLeaves(cal, nowMs, limit) {
    nowMs = nowMs || Date.now();
    limit = limit || 10;
    var list = listEvents(cal);
    var future = [];
    for (var i = 0; i < list.length; i++) {
      var ev = list[i];
      if (ev.allDay) continue;
      var ms = eventStartMs(ev);
      if (ms > nowMs) future.push(ev);
    }
    future.sort(function (a, b) { return eventStartMs(a) - eventStartMs(b); });
    return future.slice(0, limit);
  }

  /* BOTHKIDS1 · same-start events share the hero (both boys always shown) */
  function mergeSameStart(cal, next) {
    if (!next || next.allDay) return next;
    var ms = eventStartMs(next);
    var same = listEvents(cal).filter(function (e) { return !e.allDay && eventStartMs(e) === ms; });
    if (same.length < 2) return next;
    var rx = /^\s*([A-Z][a-z]+)\s*[—–-]\s*([^:]+):\s*(.+)$/;
    var parts = same.map(function (e) { return String(e.summary || "").match(rx); });
    var summary;
    if (parts.every(function (m) { return m && m[2].trim() === parts[0][2].trim(); })) {
      summary = parts.map(function (m) { return m[1]; }).join(" + ") + " · " + parts[0][2].trim() + ": " +
        parts.map(function (m) { return m[1] + " " + m[3].trim(); }).join(" · ");
    } else {
      summary = same.map(function (e) { return String(e.summary || ""); }).join(" · ");
    }
    var out = {};
    for (var k in next) out[k] = next[k];
    out.summary = summary;
    out._merged = same.length;
    return out;
  }

  function pickStripFromCal(cal, clock) {
    var next = mergeSameStart(cal, pickNextFuture(cal, wallMs()));
    var strip = next
      ? stripFromEvent(next, clock)
      : {
          label: "Schedule · today",
          time: "",
          place: "Clear · no future on glass",
          detailHtml: "No upcoming events in cal-live window",
          badge: clock.dow
        };
    strip.today = remainingToday(cal, clock, wallMs());
    strip.tomorrow = tomorrowPeek(cal, clock);
    strip.future = futureLeaves(cal, wallMs(), 10);
    return strip;
  }

  var LAYOUT_KEY = "wardos.leaveby.layout.v2"; /* SCHEDDAY1 · fresh key so Day is default */
  var LAYOUTS = ["day", "rail", "who", "peek", "radar", "list"];
  var LAYOUT_LABELS = {
    day: "Day",
    rail: "Rail",
    who: "Who",
    peek: "Peek",
    radar: "Radar",
    list: "List"
  };
  var _lastStrip = null;
  var _lastClock = null;
  var _layoutBound = false;

  function getLayout() {
    try {
      var v = localStorage.getItem(LAYOUT_KEY) || "day";
      if (LAYOUTS.indexOf(v) >= 0) return v;
    } catch (e) { /* private mode */ }
    return "day";
  }

  function syncChipUI(id) {
    var root = document.querySelector(".leaveby");
    if (root) root.setAttribute("data-layout", id);
    var canvas = document.querySelector("[data-live='leaveby-layouts']");
    if (canvas) canvas.setAttribute("data-layout", id);
    document.querySelectorAll("[data-live='leaveby-switch'] [data-layout]").forEach(function (btn) {
      var on = btn.getAttribute("data-layout") === id;
      btn.setAttribute("aria-selected", on ? "true" : "false");
      btn.classList.toggle("is-on", on);
    });
    var modeEl = document.querySelector("[data-live='leaveby-mode']");
    if (modeEl) modeEl.textContent = LAYOUT_LABELS[id] || id;
  }

  function setLayout(id) {
    if (LAYOUTS.indexOf(id) < 0) id = "day";
    try { localStorage.setItem(LAYOUT_KEY, id); } catch (e2) { /* ignore */ }
    syncChipUI(id);
    if (_lastStrip && _lastClock) paintLayouts(_lastStrip, _lastClock, id);
  }

  function cycleLayout(dir) {
    var cur = getLayout();
    var i = LAYOUTS.indexOf(cur);
    if (i < 0) i = LAYOUTS.indexOf("list");
    if (i < 0) i = 0;
    var next = LAYOUTS[(i + dir + LAYOUTS.length) % LAYOUTS.length];
    setLayout(next);
  }

  function bindSwipeCycle(root) {
    if (!root || root.getAttribute("data-swipe-bound") === "1") return;
    root.setAttribute("data-swipe-bound", "1");
    var startX = 0;
    var startY = 0;
    var startT = 0;
    var tracking = false;
    var pid = null;

    function onDown(ev) {
      /* chips handle their own picks · don't steal */
      if (ev.target && ev.target.closest && ev.target.closest(".leaveby-chip")) return;
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      tracking = true;
      pid = ev.pointerId;
      startX = ev.clientX;
      startY = ev.clientY;
      startT = Date.now();
      try { root.setPointerCapture && root.setPointerCapture(ev.pointerId); } catch (eCap) { /* ok */ }
    }
    function onUp(ev) {
      if (!tracking) return;
      if (pid != null && ev.pointerId !== pid) return;
      tracking = false;
      var dx = ev.clientX - startX;
      var dy = ev.clientY - startY;
      var dt = Date.now() - startT;
      pid = null;
      if (dt > 900) return;
      if (Math.abs(dx) < 48) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.15) return; /* vertical scroll wins */
      try {
        if (global.HouseSfx && HouseSfx.unlockAudio) HouseSfx.unlockAudio();
        if (global.HouseSfx && HouseSfx.tap) HouseSfx.tap();
      } catch (e3) { /* ok */ }
      /* swipe · CTRLPANEL1 SFX */
      cycleLayout(dx < 0 ? 1 : -1);
    }
    function onCancel() {
      tracking = false;
      pid = null;
    }
    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointerup", onUp);
    root.addEventListener("pointercancel", onCancel);
  }

  function bindLayoutSwitcher() {
    if (_layoutBound) return;
    var bar = document.querySelector("[data-live='leaveby-switch']");
    if (!bar) return;
    _layoutBound = true;
    var lastPickAt = 0;
    function onPick(ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest("[data-layout]") : null;
      if (!btn || !bar.contains(btn)) return;
      var id = btn.getAttribute("data-layout");
      if (!id) return;
      var now = Date.now();
      if (now - lastPickAt < 350) return; /* pointerdown+click debounce */
      lastPickAt = now;
      try { if (ev.cancelable) ev.preventDefault(); } catch (ePrev) { /* ok */ }
      try { if (global.HouseSfx && HouseSfx.tap) HouseSfx.tap(); } catch (e3) { /* ok */ }
      setLayout(id);
    }
    /* pointerdown first on Elo/touch · click as fallback */
    bar.addEventListener("pointerdown", onPick);
    bar.addEventListener("click", onPick);

    /* one swipe surface only · nested binds would triple-cycle on bubble */
    var leaveby = document.querySelector(".leaveby.leaveby--hot, .leaveby.leaveby--cmd, .leaveby");
    var canvas = document.querySelector("[data-live='leaveby-layouts']");
    bindSwipeCycle(leaveby || canvas);

    setLayout(getLayout());
  }

  function whoNames(ev) {
    var s = String((ev && (ev.summary || ev.place)) || "");
    var out = [];
    if (/\bAinsley\b/i.test(s)) out.push("Ainsley");
    if (/\bHayes\b/i.test(s)) out.push("Hayes");
    if (/\bHarris\b/i.test(s)) out.push("Harris");
    if (/\bBoys\b/i.test(s) || /\bboth\s+boys\b/i.test(s)) {
      if (out.indexOf("Hayes") < 0) out.push("Hayes");
      if (out.indexOf("Harris") < 0) out.push("Harris");
    }
    if (/\b(?:Dan|Dad|Hank)\b/i.test(s)) out.push("Dan");
    if (!out.length) out.push("Dan");
    return out;
  }

  function upcomingFlat(strip, limit) {
    limit = limit || 12;
    var out = [];
    var today = (strip && strip.today) || [];
    var tmr = (strip && strip.tomorrow && strip.tomorrow.items) || [];
    var future = (strip && strip.future) || [];
    var i;
    for (i = 0; i < today.length; i++) out.push({ ev: today[i], when: "today" });
    for (i = 0; i < tmr.length; i++) out.push({ ev: tmr[i], when: "tmr" });
    /* Evening / empty today+tmr window: still paint real next leaves from cal-live */
    if (!out.length && future.length) {
      for (i = 0; i < future.length; i++) out.push({ ev: future[i], when: "soon" });
    } else if (today.length < 2 && future.length) {
      /* thin today: append near-term future not already listed */
      var seen = {};
      for (i = 0; i < out.length; i++) {
        seen[(out[i].ev.start || "") + "|" + (out[i].ev.summary || "")] = 1;
      }
      for (i = 0; i < future.length && out.length < limit; i++) {
        var key = (future[i].start || "") + "|" + (future[i].summary || "");
        if (seen[key]) continue;
        out.push({ ev: future[i], when: "soon" });
      }
    }
    var evs = out.map(function (x) { return x.ev; });
    var preferred = preferKidItems(evs, limit);
    var preferSet = {};
    for (var p = 0; p < preferred.length; p++) {
      preferSet[(preferred[p].start || "") + "|" + (preferred[p].summary || "")] = 1;
    }
    var filtered = [];
    for (var f = 0; f < out.length; f++) {
      var fk = (out[f].ev.start || "") + "|" + (out[f].ev.summary || "");
      if (preferSet[fk]) filtered.push(out[f]);
    }
    /* keep original order among preferred */
    return filtered.slice(0, Math.max(limit, preferred.length));
  }

  function minsUntil(ev) {
    if (!ev || ev.allDay) return null;
    var ms = eventStartMs(ev) - Date.now();
    if (!Number.isFinite(ms)) return null;
    return Math.max(0, Math.round(ms / 60000));
  }

  function fmtMins(m) {
    if (m == null) return "";
    if (m < 60) return m + "m";
    var h = Math.floor(m / 60);
    var r = m % 60;
    return r ? (h + "h " + r + "m") : (h + "h");
  }

  function rowHtml(ev, isNext) {
    var title = shortPlace(ev);
    var timeLab = ev.allDay ? "All day" : (clockTimeFromIso(ev.start) || "");
    var cls = "leaveby-row" + (isNext ? " is-next" : "") + (ev.allDay ? " is-allday" : "");
    return '<li class="' + cls + '">' +
      '<span class="leaveby-row-time">' + esc(timeLab) + "</span>" +
      '<span class="leaveby-row-title">' + esc(title) + "</span>" +
      "</li>";
  }

  /* TODAYFIT1 · the Today header stays off the kid chips, and only whole rows that sit
     inside the panel and above Musts/Jar/Days stay up. The rest are one "+N more" line. */
  function scheduleTodayFit() {
    fitTodayPanel();
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(function () { fitTodayPanel(); requestAnimationFrame(fitTodayPanel); });
    }
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) document.fonts.ready.then(fitTodayPanel);
  }
  function fitTodayPanel() {
    var todayEl = document.querySelector("[data-live='leaveby-today']");
    if (!todayEl || !/sheet-today\.html$/i.test(String(location.pathname || ""))) return;
    var panel = todayEl.closest("section.today-day") || todayEl.closest("section");
    if (!panel) return;
    var rows = [].slice.call(todayEl.querySelectorAll("li.leaveby-row"));
    var total = rows.length;
    var stale = todayEl.querySelector(".leaveby-more");
    if (stale && stale.parentNode) stale.parentNode.removeChild(stale);
    for (var i = 0; i < rows.length; i++) rows[i].hidden = false;
    panel.style.marginTop = "0px";
    var chips = document.querySelectorAll("a.kchip");
    var hdr = panel.querySelector(".sec-hdr");
    function rect(el) { return el.getBoundingClientRect(); }
    function over(a, b) {
      return a.width > 0 && b.width > 0 && a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
    }
    if (hdr && chips.length) {
      var push = 0;
      var hr = rect(hdr);
      for (var c = 0; c < chips.length; c++) {
        var cr = rect(chips[c]);
        if (over(hr, cr)) push = Math.max(push, cr.bottom - hr.top + 8);
      }
      if (push) panel.style.marginTop = push + "px";
    }
    var rail = document.querySelector("nav[aria-label='Musts Jar Days']");
    function setMore(n) {
      var more = todayEl.querySelector(".leaveby-more");
      if (!n) { if (more && more.parentNode) more.parentNode.removeChild(more); return; }
      if (!more) {
        more = document.createElement("li");
        more.className = "leaveby-more";
        todayEl.appendChild(more);
      }
      more.textContent = "+" + n + " more";
    }
    function rowOut(el) {
      if (!el || el.hidden) return false;
      var r = rect(el);
      if (r.height < 1) return false;
      var list = rect(todayEl);
      var pb = rect(panel);
      var railTop = rail ? rect(rail).top : 1e9;
      if (r.top < list.top - 0.5 || r.bottom > list.bottom + 0.5) return true;
      if (r.top < pb.top - 0.5 || r.bottom > pb.bottom + 0.5) return true;
      if (r.bottom > railTop + 0.5) return true;
      return false;
    }
    function crosses() {
      /* The list box is already the clipped viewport. A row past that edge, or
         scrollHeight past clientHeight, is the overflow. The list rect is not. */
      if (todayEl.scrollHeight > todayEl.clientHeight + 1) return true;
      var nodes = todayEl.querySelectorAll("li.leaveby-row:not([hidden]), li.leaveby-more");
      for (var n = 0; n < nodes.length; n++) if (rowOut(nodes[n])) return true;
      var h2 = panel.querySelector(".sec-hdr");
      if (h2) {
        var hr2 = rect(h2);
        for (var k = 0; k < chips.length; k++) if (over(hr2, rect(chips[k]))) return true;
      }
      if (rail) {
        var pb2 = rect(panel);
        if (pb2.bottom > rect(rail).top + 0.5) return true;
      }
      return false;
    }
    var hidden = 0;
    var guard = 0;
    setMore(0);
    while (crosses() && hidden < total && guard < 30) {
      guard++;
      hidden++;
      rows[total - hidden].hidden = true;
      setMore(hidden);
    }
    todayEl.setAttribute("data-today-total", String(total));
    todayEl.setAttribute("data-today-more", String(hidden));
  }
  if (!fitTodayPanel.bound && window.addEventListener) {
    fitTodayPanel.bound = true;
    window.addEventListener("resize", scheduleTodayFit);
  }
  function paintLists(strip) {
    var todayEl = document.querySelector("[data-live='leaveby-today']");
    var tmrEl = document.querySelector("[data-live='leaveby-tomorrow']");
    var tmrLab = document.querySelector("[data-live='leaveby-tmr-label']");

    var today = (strip && strip.today) || [];
    var tmr = (strip && strip.tomorrow) || { items: [], dow: "" };

    if (todayEl) {
      /* BOOTCLEAR1 (Dec 2): the boot paint has no calendar yet, so it claims nothing ("Clear" before the feed is a false empty).
         data-today-ready marks the first paint that came from the feed or the stale gate. */
      if (strip && strip._boot) todayEl.removeAttribute("data-today-ready");
      else todayEl.setAttribute("data-today-ready", strip && strip._stale ? "stale" : "feed");
      if (strip && (strip._stale || strip._boot)) {
        todayEl.innerHTML = "";   /* CLEAR1: the hero says All clear once */
      } else if (!today.length) {
        todayEl.innerHTML = '<li class="leaveby-empty">Clear · nothing left today</li>';
      } else {
        var html = "";
        for (var i = 0; i < today.length; i++) {
          html += rowHtml(today[i], i === 0 && !today[i].allDay);
        }
        todayEl.innerHTML = html;
      }
      scheduleTodayFit();
    }

    if (tmrLab) {
      tmrLab.textContent = tmr.dow
        ? ("Tomorrow · " + tmr.dow)
        : "Tomorrow";
    }
    if (tmrEl) {
      if (strip && strip._boot) {
        tmrEl.innerHTML = "";   /* BOOTCLEAR1 */
      } else if (strip && strip._stale) {
        tmrEl.innerHTML = '<li class="leaveby-empty">Nothing yet</li>';
      } else if (!tmr.items || !tmr.items.length) {
        tmrEl.innerHTML = '<li class="leaveby-empty">Clear on glass</li>';
      } else {
        var th = "";
        for (var j = 0; j < tmr.items.length; j++) {
          th += rowHtml(tmr.items[j], false);
        }
        tmrEl.innerHTML = th;
      }
    }
  }

  function layoutRail(strip) {
    var items = upcomingFlat(strip, 7);
    if (strip && strip._stale) {
      return '<div class="lb-layout lb-rail"><div class="lb-empty"></div></div>';
    }
    if (!items.length) {
      return '<div class="lb-layout lb-rail"><div class="lb-empty">Clear on glass</div></div>';
    }
    var html = '<div class="lb-layout lb-rail" aria-label="Timeline rail"><div class="lb-rail-spine">';
    for (var i = 0; i < items.length; i++) {
      var ev = items[i].ev;
      var timeLab = ev.allDay ? "All day" : (clockTimeFromIso(ev.start) || "");
      var title = shortPlace(ev);
      var cls = "lb-rail-item" + (i === 0 ? " is-next" : "") +
        (items[i].when === "tmr" ? " is-tmr" : "");
      html += '<div class="' + cls + '">' +
        '<span class="lb-rail-dot" aria-hidden="true"></span>' +
        '<span class="lb-rail-time">' + esc(timeLab) + "</span>" +
        '<span class="lb-rail-pill">' + esc(title) + "</span>" +
        "</div>";
    }
    html += "</div></div>";
    return html;
  }

  function layoutWho(strip) {
    var order = ["Hayes", "Ainsley", "Harris", "Dan"];
    var buckets = { Hayes: [], Ainsley: [], Harris: [], Dan: [] };
    var items = upcomingFlat(strip, 12);
    if (strip && strip._stale) {
      return '<div class="lb-layout lb-who"><div class="lb-empty"></div></div>';
    }
    for (var i = 0; i < items.length; i++) {
      var names = whoNames(items[i].ev);
      for (var n = 0; n < names.length; n++) {
        if (buckets[names[n]] && buckets[names[n]].length < 3) {
          buckets[names[n]].push(items[i]);
        }
      }
    }
    var html = '<div class="lb-layout lb-who" aria-label="Who is next">';
    var any = false;
    for (var o = 0; o < order.length; o++) {
      var person = order[o];
      var list = buckets[person];
      if (!list.length) continue;
      any = true;
      html += '<div class="lb-who-group" data-who="' + esc(person) + '">' +
        '<div class="lb-who-name">' + esc(person) + "</div>" +
        '<div class="lb-who-rows">';
      for (var j = 0; j < list.length; j++) {
        var ev2 = list[j].ev;
        var t2 = ev2.allDay ? "All day" : (clockTimeFromIso(ev2.start) || "");
        var title2 = shortPlace(ev2);
        html += '<div class="lb-who-row' + (j === 0 ? " is-next" : "") + '">' +
          '<span class="lb-who-time">' + esc(t2) + "</span>" +
          '<span class="lb-who-title">' + esc(title2) + "</span>" +
          "</div>";
      }
      html += "</div></div>";
    }
    if (!any) html += '<div class="lb-empty">Clear on glass</div>';
    html += "</div>";
    return html;
  }

  function layoutPeek(strip) {
    var items = upcomingFlat(strip, 3);
    if (strip && strip._stale) {
      return '<div class="lb-layout lb-peek"><div class="lb-empty"></div></div>';
    }
    if (!items.length) {
      return '<div class="lb-layout lb-peek"><div class="lb-empty">Clear on glass</div></div>';
    }
    var first = items[0].ev;
    var t0 = first.allDay ? "All day" : (clockTimeFromIso(first.start) || "");
    var html = '<div class="lb-layout lb-peek" aria-label="Next plus peek">' +
      '<div class="lb-peek-hero">' +
      '<span class="lb-peek-kicker">Next</span>' +
      '<span class="lb-peek-time">' + esc(t0) + "</span>" +
      '<span class="lb-peek-title">' + esc(shortPlace(first)) + "</span>" +
      "</div>";
    if (items.length > 1) {
      html += '<div class="lb-peek-quiet">';
      for (var i = 1; i < items.length; i++) {
        var ev = items[i].ev;
        var t = ev.allDay ? "All day" : (clockTimeFromIso(ev.start) || "");
        html += '<div class="lb-peek-row">' +
          '<span class="lb-peek-row-time">' + esc(t) + "</span>" +
          '<span class="lb-peek-row-title">' + esc(shortPlace(ev)) + "</span>" +
          "</div>";
      }
      html += "</div>";
    }
    html += "</div>";
    return html;
  }

  function layoutRadar(strip) {
    if (strip && strip._stale) {
      return '<div class="lb-layout lb-radar"><div class="lb-empty"></div></div>';
    }
    var items = upcomingFlat(strip, 1);
    if (!items.length) {
      return '<div class="lb-layout lb-radar"><div class="lb-empty">Clear on glass</div></div>';
    }
    var ev = items[0].ev;
    var mins = minsUntil(ev);
    var title = shortPlace(ev);
    var timeLab = ev.allDay ? "All day" : (clockTimeFromIso(ev.start) || "");
    var windowM = 180;
    var pct = mins == null ? 0 : Math.max(0, Math.min(1, 1 - (mins / windowM)));
    var r = 42;
    var c = 2 * Math.PI * r;
    var dash = (pct * c).toFixed(1);
    var gap = (c - pct * c).toFixed(1);
    var html = '<div class="lb-layout lb-radar" aria-label="Countdown radar">' +
      '<div class="lb-radar-ring" aria-hidden="true">' +
      '<svg viewBox="0 0 100 100" width="96" height="96">' +
      '<circle class="lb-radar-track" cx="50" cy="50" r="' + r + '" fill="none" stroke-width="8"/>' +
      '<circle class="lb-radar-prog" cx="50" cy="50" r="' + r + '" fill="none" stroke-width="8" ' +
      'stroke-dasharray="' + dash + " " + gap + '" transform="rotate(-90 50 50)"/>' +
      '<text class="lb-radar-mins" x="50" y="54" text-anchor="middle">' + esc(fmtMins(mins)) + "</text>" +
      "</svg></div>" +
      '<div class="lb-radar-line">' +
      '<span class="lb-radar-time">' + esc(timeLab) + "</span>" +
      '<span class="lb-radar-title">' + esc(title) + "</span>" +
      "</div></div>";
    return html;
  }

  function layoutList(strip) {
    /* REFINE CURRENT · tighter remaining + tomorrow peek */
    var today = (strip && strip.today) || [];
    var tmr = (strip && strip.tomorrow) || { items: [], dow: "" };
    if (strip && strip._stale) {
      return '<div class="lb-layout lb-list"><div class="lb-empty"></div></div>';
    }
    var html = '<div class="lb-layout lb-list" aria-label="Schedule list">';
    html += '<div class="lb-list-sec"><div class="lb-list-hdr">Remaining</div><ul class="lb-list-ul">';
    if (!today.length) {
      html += '<li class="lb-empty">Clear · nothing left today</li>';
    } else {
      for (var i = 0; i < today.length; i++) {
        var ev = today[i];
        var t = ev.allDay ? "All day" : (clockTimeFromIso(ev.start) || "");
        html += '<li class="lb-list-row' + (i === 0 && !ev.allDay ? " is-next" : "") + '">' +
          '<span class="lb-list-time">' + esc(t) + "</span>" +
          '<span class="lb-list-title">' + esc(shortPlace(ev)) + "</span>" +
          "</li>";
      }
    }
    html += "</ul></div>";
    html += '<div class="lb-list-sec lb-list-sec--tmr"><div class="lb-list-hdr">' +
      esc(tmr.dow ? ("Tmr · " + tmr.dow) : "Tomorrow") +
      '</div><ul class="lb-list-ul">';
    if (!tmr.items || !tmr.items.length) {
      html += '<li class="lb-empty">Clear on glass</li>';
    } else {
      /* Show every kid/school/sports row · soft-cap only after those */
      var showTmr = capByClock(tmr.items, Math.max(8, tmr.items.length)); /* TMRSORT1 */
      for (var j = 0; j < showTmr.length; j++) {
        var ev2 = showTmr[j];
        var t2 = ev2.allDay ? "All day" : (clockTimeFromIso(ev2.start) || "");
        html += '<li class="lb-list-row">' +
          '<span class="lb-list-time">' + esc(t2) + "</span>" +
          '<span class="lb-list-title">' + esc(shortPlace(ev2)) + "</span>" +
          "</li>";
      }
    }
    html += "</ul></div></div>";
    return html;
  }

  /* SCHEDDAY1 · glance layout: Morning / Afternoon / Evening columns,
     big time per stop, kid color tags, prep folded into the next leave */
  var DAY_CSS = [
    ".lb-day{display:flex;flex-direction:column;gap:8px}",
    ".lb-day-cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}",
    ".lb-day-cols.lb-day-cols4{grid-template-columns:repeat(4,minmax(0,1fr))}",
    ".lb-day-col{background:rgba(255,255,255,.04);border:1px solid rgba(255,224,128,.14);border-radius:12px;padding:6px 7px;min-width:0}",
    ".lb-day-col.is-past{opacity:.35}",
    ".lb-day-col.is-now{border-color:rgba(255,224,128,.55);box-shadow:0 0 18px rgba(255,180,30,.18)}",
    ".lb-day-part{font-size:10px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#ffe080;margin:0 0 4px}",
    ".lb-day-stop{display:flex;flex-direction:column;padding:4px 0 5px;border-top:1px solid rgba(255,255,255,.07)}",
    ".lb-day-stop:first-of-type{border-top:0}",
    ".lb-day-t{font-size:20px;font-weight:900;letter-spacing:-.04em;line-height:1;color:#f2eee6}",
    ".lb-day-stop.is-next .lb-day-t{color:#ffe080;text-shadow:0 0 16px rgba(255,180,30,.5)}",
    ".lb-day-what{font-size:24px;font-weight:700;color:#e8e2d6;line-height:1.2;margin-top:2px;overflow:hidden;display:block}",
    ".lb-day-tags{display:flex;flex-wrap:wrap;gap:3px;margin-top:3px}",
    ".lb-day-tag{font-size:9px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;padding:1px 5px;border-radius:6px;background:rgba(255,255,255,.1);color:#f2eee6}",
    ".lb-day-tag[data-who=Ainsley]{background:rgba(236,72,153,.28);color:#ffd1e8}",
    ".lb-day-tag[data-who=Hayes]{background:rgba(56,152,255,.28);color:#cfe6ff}",
    ".lb-day-tag[data-who=Harris]{background:rgba(52,199,120,.28);color:#c9f5dc}",
    ".lb-day-tag[data-who=Dan]{background:rgba(255,224,128,.18);color:#ffe9a8}",
    ".lb-day-prep{font-size:10px;color:#bdb6a8;margin-top:2px}",
    ".lb-day-none{font-size:11px;color:#8d877c;padding:4px 0}",
    ".lb-day-tmr{display:flex;flex-direction:column;flex-wrap:nowrap;align-items:stretch;gap:8px;font-size:24px;color:#d8d2c6}",
    ".lb-day-tmr b{font-size:24px;letter-spacing:.12em;text-transform:uppercase;color:#ffe080;margin-right:2px}",
    ".lb-day-tchip{display:block;background:rgba(255,255,255,.06);border-radius:8px;padding:2px 7px;font-size:24px;line-height:1.2}",
    ".lb-day-tchip strong{color:#f2eee6;margin-right:4px}"
  ].join("\n");

  function ensureDayCss() {
    if (document.getElementById("sched-day1")) return;
    var st = document.createElement("style");
    st.id = "sched-day1";
    st.textContent = DAY_CSS;
    document.head.appendChild(st);
  }

  var PREP_RE = /^\s*(?:[A-Za-z+ ]+[—-]\s*)?(?:pack|snacks?|get|buy|bring|remind)\b/i;
  function isPrep(ev) {
    var s = String((ev && ev.summary) || "");
    return PREP_RE.test(s.replace(/^(?:Hayes|Harris|Ainsley|Boys|Dan)(?:\s*\+\s*\w+)?\s*[—-]\s*/i, ""));
  }

  function ctHour(iso) {
    var t = clockTimeFromIso(iso) || "";
    var m = /^(\d{1,2}):(\d{2})\s*([AP])M/i.exec(t);
    if (!m) return null;
    var h = parseInt(m[1], 10) % 12;
    if (/p/i.test(m[3])) h += 12;
    return h + parseInt(m[2], 10) / 60;
  }

  function nowCtHour() {
    var d = new Date();
    try {
      if (global.HouseScene && typeof HouseScene.now === "function") d = HouseScene.now();
      else if (global.LHClock && typeof LHClock.now === "function") d = LHClock.now();
      else if (global.HouseClock && typeof HouseClock.iso === "function") {
        var q = new URLSearchParams(global.location.search || "");
        if (q.get("now")) d = new Date(q.get("now"));
      }
    } catch (e) { /* live hour */ }
    if (!d || isNaN(+d)) d = new Date();
    return ctHour(d.toISOString());
  }

  function dayTitle(ev) {
    var s = shortPlace(ev);
    /* drop leading kid names — the tags carry who */
    var out = s.replace(/^(?:(?:Hayes|Harris|Ainsley|Boys|Dan)\s*(?:\+\s*)?)+\s*[—-]\s*/i, "") || s;
    /* time is already big on the left · drop echoed "leave 5:40 · 6:00" / "· 8:25" tails and Free/HOLD chrome */
    out = out.replace(/\s*·\s*leave\s+\d{1,2}:\d{2}.*$/i, "")
      .replace(/^Free\s*[·—-]\s*/i, "")
      .replace(/\s*·\s*HOLD\b.*$/i, "")
      /* DAYTIME1 (Prism, Dec 2): the big time already shows, so drop an echoed "· 8:28" clock tail */
      .replace(/\s*·\s*\d{1,2}:\d{2}\s*(?:[ap]\.?m\.?)?\s*$/i, "");
    return out || s;
  }

  /* TIMESCASE1 (IL-016) · one clock label rule across Dad and hub: "8:10 AM" (never "8:10a"), the same label the tiles read */
  function shortTime(iso) {
    return clockTimeFromIso(iso) || "";
  }

  function stopHtml(ev, isNext, prepList, noTime, alsoEvs) {
    var who = whoNames(ev);
    /* HOTFIX1 r7 · a merged all-day line keeps every kid's tag */
    (alsoEvs || []).forEach(function (o) { whoNames(o).forEach(function (n) { if (who.indexOf(n) < 0) who.push(n); }); });
    var tags = "";
    for (var i = 0; i < who.length; i++) {
      tags += '<span class="lb-day-tag" data-who="' + esc(who[i]) + '">' + esc(who[i]) + "</span>";
    }
    var prep = "";
    if (prepList && prepList.length) {
      prep = '<div class="lb-day-prep">Before: ' + esc(prepList.map(dayTitle).join(" · ")) + "</div>";
    }
    return '<div class="lb-day-stop' + (isNext ? " is-next" : "") + '">' +
      (noTime ? "" : '<span class="lb-day-t">' + esc(timeLabel(ev, "All day")) + "</span>") +   /* TILECUE1 r2 (Alfred 17:01 #2) · the All day part label already says it */
      '<span class="lb-day-what">' + esc(dayTitle(ev)) + "</span>" +
      '<div class="lb-day-tags">' + tags + "</div>" + prep + "</div>";
  }

  function layoutDay(strip) {
    ensureDayCss();
    if (strip && strip._stale) {
      return '<div class="lb-layout lb-day"><div class="lb-empty"></div></div>';
    }
    var today = ((strip && strip.today) || []).slice();
    var parts = [
      { key: "allday", label: "All day", from: -1, to: 0, items: [] },   /* TILECUE1 P3 (Alfred 16:22) · all-day rows are not Morning */
      { key: "am", label: "Morning", from: 0, to: 12, items: [] },
      { key: "pm", label: "Afternoon", from: 12, to: 17, items: [] },
      { key: "eve", label: "Evening", from: 17, to: 24, items: [] }
    ];
    /* fold prep rows into the next real stop */
    var pending = [];
    var stops = [];
    for (var i = 0; i < today.length; i++) {
      var ev = today[i];
      if (!ev.allDay && isPrep(ev)) { pending.push(ev); continue; }
      stops.push({ ev: ev, prep: pending });
      pending = [];
    }
    if (pending.length) {
      for (var k = 0; k < pending.length; k++) stops.push({ ev: pending[k], prep: [] });
    }
    /* HOTFIX1 r7 (Alfred LIVE audit 7:08 AM Dec 9) · after the face law both boys' school specials read the same day line, so the
       All day column listed "School specials" twice (tile law 8). One all-day line per title; the merged line keeps both tags. */
    var seenAll = {};
    stops = stops.filter(function (s) {
      if (!s.ev || !s.ev.allDay) return true;
      var key = String(dayTitle(s.ev) || "").toLowerCase().replace(/\s+/g, " ").trim();
      if (!key) return true;
      if (seenAll[key]) { seenAll[key].also.push(s.ev); return false; }
      s.also = [];
      seenAll[key] = s;
      return true;
    });
    var nowMs = Date.now();
    try { if (global.HouseScene && HouseScene.now) nowMs = HouseScene.now().getTime(); } catch (eNow) { /* live */ }
    stops = stops.filter(function (s) {
      if (!s.ev || s.ev.allDay) return true;
      var ms = eventStartMs(s.ev);
      return !ms || eventEndMs(s.ev) > nowMs;   /* WALLFIX1 #1 · until it ends (no end: start + 10 min, as before) */
    });
    var nextSet = false;
    for (var j = 0; j < stops.length; j++) {
      var h = stops[j].ev.allDay ? -1 : ctHour(stops[j].ev.start);   /* TILECUE1 P3 */
      if (h == null) h = 0;
      for (var p = 0; p < parts.length; p++) {
        if (h >= parts[p].from && h < parts[p].to) { parts[p].items.push(stops[j]); break; }
      }
    }
    for (var ps = 0; ps < parts.length; ps++) {
      parts[ps].items.sort(function (a, b) {
        if (a.ev.allDay !== b.ev.allDay) return a.ev.allDay ? -1 : 1;
        return eventStartMs(a.ev) - eventStartMs(b.ev);
      });
    }
    var nowH = nowCtHour();
    var drawn = parts.filter(function (pt) { return pt.items.length; }).length;   /* TILECUE1 P3 · 4 parts drawn = 4 columns, never a wrap */
    var html = '<div class="lb-layout lb-day" aria-label="Today at a glance"><div class="lb-day-cols' + (drawn > 3 ? " lb-day-cols4" : "") + '">';
    for (var q = 0; q < parts.length; q++) {
      var part = parts[q];
      if (!part.items.length) continue;
      var cls = "lb-day-col";
      if (nowH != null && nowH >= part.to && !part.items.length) cls += " is-past";
      if (nowH != null && nowH >= part.from && nowH < part.to) cls += " is-now";
      html += '<div class="' + cls + '"><div class="lb-day-part">' + part.label + "</div>";
      /* LAW8C1 · an empty part is simply not drawn (no hollow "Done" / "Open" slots) */
      for (var r = 0; r < part.items.length; r++) {
        var isNext = !nextSet && !part.items[r].ev.allDay;
        if (isNext) nextSet = true;
        html += stopHtml(part.items[r].ev, isNext, part.items[r].prep, part.key === "allday", part.items[r].also);
      }
      html += "</div>";
    }
    html += "</div>";
    if (!stops.length) {
      /* DAYEMPTY1 (Atlas fix 6, Dec 2): the Day card's empty state reads "Nothing next", never blank and never "Clear Clear tonight". */
      html += '<div class="lb-day-stop is-next lb-day-empty"><span class="lb-day-what">Nothing next</span></div>';
    }
    var tmr = (strip && strip.tomorrow) || { items: [], dow: "" };
    var tLabel = tmr.dow ? ("Tmr " + tmr.dow) : "Tomorrow";
    var tItems = (tmr.items || []).filter(function (e) { return e.allDay || !isPrep(e); });
    /* HOTFIX1 r7 (Atlas 7:18 AM Dec 9, IL-019) · a daily all-day line that today's All day column already lists ("School specials")
       is not repeated in the Tomorrow chips: the hub says it once */
    tItems = tItems.filter(function (e) {
      if (!e.allDay) return true;
      return !seenAll[String(dayTitle(e) || "").toLowerCase().replace(/\s+/g, " ").trim()];
    });
    /* EMERG1 · an empty tomorrow draws nothing: a "Clear" placeholder is never an agenda row */
    if (tItems.length) {
      html += '<div class="lb-day-tmr"><b data-tmr-label="' + esc(tLabel) + '">' + esc(tLabel) + "</b>";
      /* TIMESCASE1 (IL-018) · hub Tomorrow cap: every Tomorrow row is built in clock order (TMRSORT1) and the hub fit below caps the
         list to the whole rows that fit, so the "+N more" count on the Tomorrow line is every row not shown (no row dropped here
         unseen) and no chip is left cut at the card edge */
      var showT = tItems.slice().sort(byClock);
      /* HOTFIX1 (d) · both boys' specials read the same day line after the law; one line, not two */
      var seenT = {};
      showT = showT.filter(function (e) { var key = (e.allDay ? "d" : timeLabel(e, "Day")) + "|" + dayTitle(e); if (seenT[key]) return false; seenT[key] = 1; return true; });
      for (var t = 0; t < showT.length; t++) {
        var e2 = showT[t];
        html += '<span class="lb-day-tchip"' + (isKidActivity(e2) && !isNoiseEvent(e2) ? ' data-tmr-kid="1"' : "") + '><strong>' + esc(timeLabel(e2, "Day")) + "</strong>" +   /* TIMESCASE1 (IL-018) */
          esc(dayTitle(e2)) + "</span>";
      }
      html += "</div>";
    }
    html += "</div>";
    _todayAllDay = Object.keys(seenAll);
    return html;
  }
  /* HOTFIX1 r7 (Atlas 7:18 AM Dec 9, IL-019) · today's all-day lines as the Day layout last drew them; the hub kid tiles read this
     so a tile does not repeat a line the All day column already shows */
  var _todayAllDay = [];

  function paintLayouts(strip, clock, mode) {
    var el = document.querySelector("[data-live='leaveby-layouts']");
    if (!el) {
      paintLists(strip);
      return;
    }
    mode = mode || getLayout();
    var html;
    if (mode === "day") html = layoutDay(strip);
    else if (mode === "rail") html = layoutRail(strip);
    else if (mode === "who") html = layoutWho(strip);
    else if (mode === "peek") html = layoutPeek(strip);
    else if (mode === "radar") html = layoutRadar(strip);
    else html = layoutList(strip);
    el.innerHTML = html; /* LAW8C1 · no "Layout · Day" debug banner on glass */
    el.setAttribute("data-layout", mode);
    if (mode === "day") {
      try { document.dispatchEvent(new CustomEvent("house:day-painted", { detail: { allDay: _todayAllDay.slice() } })); } catch (eDp) { /* old engine */ }
    }
    syncChipUI(mode);
    paintLists(strip); /* keep legacy nodes in sync if present */
    fitStripRows();
    setTimeout(fitStripRows, 60);
    /* HOTFIX1 (c) · the hub refits once the late hub type and fonts land, so a row never stays cut below the card */
    setTimeout(fitStripRows, 700);
    try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitStripRows); } catch (eF) { /* old engine */ }
  }

  /* Rows that would paint under Music are replaced by a visible count. */
  function fitStripRows() {
    var host = document.querySelector(".leaveby.leaveby--hot");
    var canvas = document.querySelector("[data-live='leaveby-layouts']");
    if (!host || !canvas) return;
    host.style.setProperty("pointer-events", "auto", "important");
    host.style.setProperty("z-index", "40", "important");
    /* HOTFIX1 (c) · on the hub the upper card owns this list's place; pinning it fixed here fought the hub layout every frame
       (fixed at 436 px wide while fitting, back in flow at 388 px after), so rows were fitted at one width and painted at another */
    if (!(host.closest && host.closest(".hub-upper"))) host.style.setProperty("position", "fixed", "important");
    var label = host.querySelector(".leaveby-mode-label");
    if (label) label.style.setProperty("font-size", "24px", "important");
    [].forEach.call(host.querySelectorAll(".leaveby-chip"), function (chip) {
      chip.style.setProperty("font-size", "24px", "important");
      chip.style.setProperty("min-width", "64px", "important");
      chip.style.setProperty("min-height", "64px", "important");
      chip.style.setProperty("height", "64px", "important");
    });
    /* WALLDECK1 · the cue is appended to the canvas's parent, so a stale "+N more" from an earlier fit must be cleared there too. */
    [].forEach.call((canvas.parentElement || host).querySelectorAll(".lb-more"), function (c) { c.remove(); });
    var rows = [].slice.call(canvas.querySelectorAll(".lb-day-stop, .lb-list-row, .lb-day-tchip, .lb-day-part, .lb-day-tmr"));
    rows.forEach(function (row) { row.style.removeProperty("display"); });
    /* COVER1 · the +N cue sits in the bottom band. Rows stop above it so the cue
       never lands on a chip or a stop. The cue's own box is judged against the
       card edge, not this band, or the fitter would hide every row. */
    /* WALLMEDIA1 · rects are screen px; the band is canvas px. Below 1x (phone, Acer 1536) scale the band so a
       scaled stage hides exactly the rows the 1920 wall hides. 1x and up keep the old screen-px band. */
    var k = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--wardos-s")) || 1;
    if (!(k > 0 && k < 1)) k = 1;
    var edge = host.getBoundingClientRect().bottom - 4 * k;
    var limit = edge - 32 * k;
    function past(el) {
      var r = el.getBoundingClientRect();
      return r.height > k && r.bottom > limit + 0.5 * k;
    }
    function hung(el) {
      var r = el.getBoundingClientRect();
      return r.height > k && r.bottom > edge + 0.5 * k;
    }
    /* HOTFIX1 (c) (Atlas 4:13 PM Dec 8) · on the hub a "+1 more" hid Hayes's 6:50 PM row. The hub list never hides a row: its
       type steps down 2 px at a time to the 16 px wall floor, and a list still too long at the floor says so (data-bug="overflow"). */
    if (host.closest && host.closest(".hub-upper")) {
      /* the panel that clips is the hub's upper card, which can end above this host */
      /* later hub restyles can grow the list after this fit, so the hub refits whenever the list box changes size */
      if (typeof ResizeObserver === "function") {
        if (!host._hf1Obs) {
          var queued = false;
          host._hf1Obs = new ResizeObserver(function () {
            if (queued || host._hf1Fitting) return;
            queued = true;
            requestAnimationFrame(function () { queued = false; fitStripRows(); });
          });
        }
        host._hf1Obs.disconnect();
        host._hf1Obs.observe(canvas);
        rows.forEach(function (r) { host._hf1Obs.observe(r); });
      }
      var clipBox = host.closest(".hub-upper").getBoundingClientRect();
      if (clipBox.height > 0 && clipBox.bottom - 4 * k < edge) {
        edge = clipBox.bottom - 4 * k;
        hung = function (el) { var r = el.getBoundingClientRect(); return r.height > k && r.bottom > edge + 0.5 * k; };
      }
      var txt = [].slice.call(canvas.querySelectorAll(".lb-day-what, .lb-day-t, .lb-day-part, .lb-day-tchip, .lb-list-row"));
      txt.forEach(function (t) { t.style.removeProperty("font-size"); });
      host.removeAttribute("data-bug");
      /* HOTFIX1 r7 (Alfred r6 gate #4, IL-027) · reset the Tomorrow fold below before measuring again */
      var tHead = canvas.querySelector(".lb-day-tmr > b[data-tmr-label]");
      if (tHead) tHead.textContent = tHead.getAttribute("data-tmr-label");
      var tChips = [].slice.call(canvas.querySelectorAll(".lb-day-tmr > .lb-day-tchip"));
      tChips.forEach(function (c) { c.style.removeProperty("display"); });
      var anyPast = function () { return rows.some(function (r) { return r.style.display !== "none" && hung(r); }); };
      for (var px = 24; anyPast() && px > 16; ) {
        px -= 2;
        txt.forEach(function (t) { t.style.setProperty("font-size", px + "px", "important"); });
      }
      /* HOTFIX1 r7 (IL-027) · a live day (four parts, both boys) at the 16 px floor still ran the Tomorrow block past the card.
         Today's rows never hide (HOTFIX1 (c)), so Tomorrow's chips fold into a count on the Tomorrow line ("Tmr Thu · +3 more"),
         never silently. Only a list still past the card after that says so (data-bug="overflow"). */
      /* TIMESCASE1 (IL-018) · hub Tomorrow cap: the fold also runs while any shown Tomorrow chip is cut at the card edge, folds the
         latest non-kid rows first and kid rows only after them (TMRSORT1: kid rows never go for noise), and the count is every
         row folded, which is now every Tomorrow row not shown */
      var chipCut = function () { return tChips.some(function (c) { return c.style.display !== "none" && hung(c); }); };
      var foldOrder = tChips.filter(function (c) { return !c.hasAttribute("data-tmr-kid"); }).reverse()
        .concat(tChips.filter(function (c) { return c.hasAttribute("data-tmr-kid"); }).reverse());
      var folded = 0;
      for (var tf = 0; tf < foldOrder.length && (anyPast() || chipCut()); tf++) {
        foldOrder[tf].style.setProperty("display", "none", "important");
        folded += 1;
        if (tHead) tHead.textContent = tHead.getAttribute("data-tmr-label") + " \u00b7 +" + folded + " more";
      }
      if (anyPast()) host.setAttribute("data-bug", "overflow");
      return;
    }
    var hidden = 0;
    var guard = 0;
    while (guard < 60) {
      guard += 1;
      var bad = null;
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].style.display === "none") continue;
        if (rows[i].classList && rows[i].classList.contains("is-next")) continue;
        if (past(rows[i])) bad = rows[i];
      }
      if (!bad) break;
      bad.style.setProperty("display", "none", "important");
      hidden += 1;
    }
    var anyWhat = false;
    for (var w = 0; w < rows.length; w++) {
      if (rows[w].style.display === "none") continue;
      if (rows[w].querySelector && rows[w].querySelector(".lb-day-what")) anyWhat = true;
    }
    if (!anyWhat) {
      var nextStop = canvas.querySelector(".lb-day-stop.is-next") || canvas.querySelector(".lb-day-stop");
      if (nextStop) nextStop.style.removeProperty("display");
    }
    if (!hidden) return;
    var cueParent = canvas.parentElement || host;
    var cue = cueParent.querySelector(".lb-more");
    if (!cue) {
      cue = document.createElement("div");
      cue.className = "lb-more";
      cueParent.appendChild(cue);
    }
    cue.textContent = "+" + hidden + " more";
    cue.style.setProperty("position", "absolute", "important");
    cue.style.setProperty("right", "8px", "important");
    cue.style.setProperty("left", "auto", "important");
    cue.style.setProperty("width", "auto", "important");
    cue.style.setProperty("bottom", "4px", "important");
    cue.style.setProperty("top", "auto", "important");
    cue.style.setProperty("height", "24px", "important");
    cue.style.setProperty("line-height", "24px", "important");
    cue.style.setProperty("display", "block", "important");
    cue.style.setProperty("z-index", "8", "important");
    cue.style.setProperty("pointer-events", "auto", "important");
    cue.style.setProperty("background", "#101820", "important");
    cue.style.setProperty("text-align", "right", "important");
    guard = 0;
    while (hung(cue) && guard < 30) {
      guard += 1;
      var last = null;
      for (var j = rows.length - 1; j >= 0; j--) {
        if (rows[j].style.display !== "none") { last = rows[j]; break; }
      }
      if (!last) break;
      last.style.setProperty("display", "none", "important");
      hidden += 1;
      cue.textContent = "+" + hidden + " more";
    }
  }

  function applyStrip(strip, clock) {
    var main = document.querySelector("[data-live='leaveby-main']");
    var detail = document.querySelector("[data-live='leaveby-detail']");
    var badge = document.querySelector("[data-live='leaveby-badge']");
    var label = document.querySelector("[data-live='leaveby-label']");
    var todaySub = document.querySelector("[data-live='today-sub']");
    var dateNodes = document.querySelectorAll("[data-live='date-short']");
    var longNodes = document.querySelectorAll("[data-live='date-long']");
    var dowNodes = document.querySelectorAll("[data-live='dow']");
    var warn = document.querySelector("[data-live='asof-warn']");

    dateNodes.forEach(function (n) { n.textContent = clock.short; });
    /* HUBFMT1 · date-long under big DOW = "Sep 28, 2026" (no weekday echo) */
    longNodes.forEach(function (n) {
      n.textContent = clock.dateLine || (global.HouseClock && HouseClock.dateLine
        ? HouseClock.dateLine()
        : clock.long);
    });
    dowNodes.forEach(function (n) { n.textContent = clock.dow; });
    var timeNodes = document.querySelectorAll("[data-live='time'], [data-live-clock], [data-live='clock-time']");
    timeNodes.forEach(function (n) {
      var time = clock.time || (global.HouseClock && HouseClock.timeLabel ? HouseClock.timeLabel() : "");
      var dow = String((clock && clock.dow) || "").replace(/\./g, "");
      if (dow) dow = dow.charAt(0).toUpperCase() + dow.slice(1, 3).toLowerCase();
      n.textContent = dow && time ? dow + " \u00b7 " + time : time;
    });

    /* AUDIT1 · hero names its day when the next item is not today ("Next up · Wed" / "Wed") */
    var notToday = !strip._stale && strip._dayIso && clock && strip._dayIso !== clock.iso;
    var isTodayEv = !strip._stale && strip._dayIso && clock && strip._dayIso === clock.iso;
    /* WALLDECK1 r2 · DAYBLANK1 on the wall deck: the Day card keeps a stop (the time) instead of the word Today, so a today item reads "Next up" with no day badge. */
    var wdDeck = document.documentElement.classList.contains("wd1");
    if (label) label.textContent = notToday ? ("Next up · " + strip._dow) : (isTodayEv ? (wdDeck ? "Next up" : "Next up · Today") : "");
    if (badge) badge.textContent = notToday ? strip._dow : (isTodayEv && !wdDeck ? "Today" : "");
    if (todaySub) todaySub.textContent = clock.short + " · " + clock.daypart;

    var hotEv = document.querySelector("[data-live='hot-pill-event']");
    if (hotEv) {
      if (strip._stale) hotEv.textContent = "";   /* CLEAR1 */
      else if (strip.time && strip.place) hotEv.textContent = strip.time + " · " + strip.place;
      else if (strip.place) hotEv.textContent = strip.place;
      else hotEv.textContent = "";
    }

    if (main && !strip._boot) {
      /* HUBCMD2 · pass-by hero = huge time + destination only · no Next/label chrome */
      if (strip._stale) {
        main.innerHTML = '<span class="leaveby-dest">' + clearWord() + '</span>'; /* HUBPAIR1 */
      } else if (strip.time && strip.place) {
        /* AUDIT1 · label row hidden on this page (hub) → carry the day as a small kicker in the hero */
        var labHidden = !label || label.offsetParent === null;
        main.innerHTML =
          (notToday && labHidden ? '<span class="leaveby-when">Next up · ' + esc(strip._dow) + "</span>" : "") +
          '<span class="time">' + esc(strip.time) + "</span>" +
          '<span class="leaveby-dest">' + esc(strip.place) + "</span>";
      } else if (strip.place) {
        main.innerHTML = '<span class="leaveby-dest">' + esc(strip.place) + "</span>";
      } else {
        main.innerHTML = '<span class="leaveby-dest">House day</span>';
      }
    }
    if (detail && strip.detailHtml) {
      detail.innerHTML = strip.detailHtml;
    } else if (detail && strip._stale) {
      detail.innerHTML = "";
    }
    staleChip(!!strip._stale);
    pairHide(!!strip._stale && pairNeededHere());

    _lastStrip = strip;
    _lastClock = clock;
    bindLayoutSwitcher();
    paintLayouts(strip, clock, getLayout());

    /* HOLD1 B4 · the strip no longer paints its own cue; the shared emitter in private-feed.js re-places it after paintLayouts */
    try { if (global.PrivateFeed && typeof global.PrivateFeed.asOfPaint === "function") global.PrivateFeed.asOfPaint(); } catch (eAo) { /* */ }

    if (warn) {
      if (strip._stale) {
        warn.hidden = false;
        warn.textContent = ""; /* HUBPIN1 · no internal reason on glass */
      } else {
        warn.hidden = true;
        warn.textContent = "";
      }
    }
  }

  /* PAIRUI1 · an unpaired Dad screen cannot load the calendar, so the schedule card had nothing to say but a second
     "Needs pairing" over an empty body. The page's one pairing notice (private-feed.js) already says it: the empty
     card steps aside until the screen is paired and real schedule data arrives. Paired screens and kid boards keep it. */
  function pairNeededHere() { try { var P = window.PrivateFeed; return !!(P && typeof P.needsPairing === "function" && P.needsPairing()); } catch (e) { return false; } }
  function pairHide(on) {
    try {
      var els = document.querySelectorAll(".leaveby");
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        /* inline !important: the page layers pin the card's display with !important rules of their own */
        if (on) { el.setAttribute("data-pair-hidden", ""); el.setAttribute("aria-hidden", "true"); el.style.setProperty("display", "none", "important"); }
        else if (el.hasAttribute("data-pair-hidden")) { el.removeAttribute("data-pair-hidden"); el.removeAttribute("aria-hidden"); el.style.removeProperty("display"); }
      }
    } catch (e) { /* old browser: the card stays as it was */ }
  }

  /* P1FIX B33 · a stale calendar collapses the full-width leave-by banner to one small, untappable chip, so the
     freed height goes back to the scene (Month, Today, Us, hub). Style is injected once; no page CSS edits needed. */
  function staleChip(on) {
    try {
      if (!document.getElementById("p1fix-stale-chip")) {
        var st = document.createElement("style");
        st.id = "p1fix-stale-chip";
        st.textContent =
          "html body a.leaveby.is-stale{display:inline-flex!important;align-items:center;width:auto!important;max-width:max-content;min-height:32px!important;height:auto!important;max-height:none!important;overflow:visible!important;padding:6px 14px!important;box-sizing:border-box!important;margin:8px 16px!important;border-radius:16px!important;pointer-events:none;box-shadow:none!important}" +
          "html body a.leaveby.is-stale .leaveby-label,html body a.leaveby.is-stale .leaveby-detail,html body a.leaveby.is-stale .leaveby-badge,html body a.leaveby.is-stale .leaveby-accent{display:none!important}" +
          "html body a.leaveby.is-stale .leaveby-body{padding:0!important;min-height:0!important;height:auto!important;overflow:visible!important}" +
          "html body a.leaveby.is-stale .leaveby-main,html body a.leaveby.is-stale .leaveby-dest{font-size:14px!important;line-height:20px!important;white-space:normal!important;overflow:visible!important;text-overflow:clip!important;font-weight:700!important;letter-spacing:.02em!important;color:rgba(242,230,204,.85)!important;margin:0!important}";
        (document.head || document.documentElement).appendChild(st);
      }
      var els = document.querySelectorAll("a.leaveby");
      for (var i = 0; i < els.length; i++) {
        els[i].classList.toggle("is-stale", on);
        if (on) els[i].setAttribute("aria-disabled", "true"); else els[i].removeAttribute("aria-disabled");
      }
    } catch (e) { /* old browser: banner stays as it was */ }
  }

  function fetchJson(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("http " + r.status);
      return r.json();
    });
  }

  function testCal() {
    try {
      if (!/[?&]wardos-test=1(?:&|$)/.test(String(global.location && global.location.search || ""))) return null;
      return global.__wardosFixture || null;
    } catch (e) { return null; }
  }
  var LAST_CAL = null;   /* WALLFIX1 #2 · the hub roster reads am/pm for a clock-only kid row from Dad's same-day rows */
  function loadCal(cb0) {
    var cb = function (e, d) { if (!e && d && typeof d === "object") LAST_CAL = d; cb0(e, d); };
    var fx = testCal();
    if (fx) { cb(null, fx.cal || fx); return; }
    var urls = [
      "data/cal-live.json?v=" + Date.now(),
      "data/cal-live.json"
    ];
    var i = 0;
    function next() {
      if (i >= urls.length) { cb(new Error("calendar offline"), null); return; }
      var u = urls[i++];
      fetchJson(u).then(function (d) { cb(null, d); })
        .catch(function () { next(); });
    }
    if (typeof fetch !== "function") { cb(new Error("no fetch"), null); return; }
    next();
  }

  function loadWeek(cb) {
    var urls = ["kids-week.json?v=" + Date.now(), "data/kids-week.json", "kids-week.json"];
    var i = 0;
    function next() {
      if (i >= urls.length) { cb(new Error("no week"), null); return; }
      var u = urls[i++];
      fetchJson(u).then(function (d) { cb(null, d); })
        .catch(function () { next(); });
    }
    if (typeof fetch !== "function") { cb(new Error("no fetch"), null); return; }
    next();
  }

  function boot() {
    if (!global.HouseClock) return;
    var clock = HouseClock.now();
    applyStrip({
      label: "Schedule · today",
      time: "",
      place: "",
      _boot: true,
      detailHtml: "America/Chicago · live clock",
      badge: clock.dow,
      today: [],
      tomorrow: { day: "", dow: "", items: [] }
    }, clock);

    loadCal(function (err, cal) {
      var gate = calIsFresh(cal, clock);
      if (!err && gate.ok) {
        applyStrip(pickStripFromCal(cal, clock), clock);
        return;
      }
      var reason = gate.reason || (err && err.message) || "calendar offline";
      applyStrip(staleStrip(clock, reason), clock);
      loadWeek(function () { /* no-op for strip */ });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }

  /* Re-advance Next Up ~ every 60s so past items drop without full reload */
  setInterval(function () {
    if (!global.HouseClock) return;
    loadCal(function (err, cal) {
      var clock = HouseClock.now();
      var gate = calIsFresh(cal, clock);
      if (!err && gate.ok) applyStrip(pickStripFromCal(cal, clock), clock);
    });
  }, 60 * 1000);

  /* HOLD1 B7 (spec v8) · a refused key, or a held cal-live copy aged out, takes the painted rows down at once (fail closed):
     the strip paints its offline state and forgets the roster's copy. The next live answer paints rows again. */
  if (typeof global.addEventListener === "function") global.addEventListener("privatefeed:drop", function (ev) {
    var dt = (ev && ev.detail) || {};
    if (dt.why !== "revoked" && dt.feed !== "cal-live") return;
    LAST_CAL = null;
    if (!global.HouseClock) return;
    var clock = HouseClock.now();
    applyStrip(staleStrip(clock, "calendar offline"), clock);
  });

  /* HOLD1 E1 · at CT midnight a held cal-live copy narrows to today's rows: repaint now, not on the next 60 s tick */
  if (typeof global.addEventListener === "function") global.addEventListener("privatefeed:view", function (ev) {
    var dt = (ev && ev.detail) || {};
    if (dt.feed !== "cal-live" || !global.HouseClock) return;
    loadCal(function (err, cal) {
      var clock = HouseClock.now();
      var gate = calIsFresh(cal, clock);
      if (!err && gate.ok) applyStrip(pickStripFromCal(cal, clock), clock);
      else applyStrip(staleStrip(clock, "calendar offline"), clock);
    });
  });

  /* SCHEDDAY2 · Dad page (sheet-dan): Day layout for Today + This week */
  var DAN_CSS = [
    ".lb-day.dan-stack .lb-day-cols{grid-template-columns:1fr}",
    ".lb-day.dan-stack .lb-day-col.is-past{display:none}",
    ".lb-wk{display:flex;flex-direction:column;gap:8px}",
    ".lb-wk-day{background:rgba(255,255,255,.04);border:1px solid rgba(255,224,128,.14);border-radius:12px;padding:6px 8px}",
    ".lb-wk-day.is-tmr{border-color:rgba(255,224,128,.4)}",
    ".lb-wk-hd{font-size:10px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#ffe080;margin:0 0 3px}",
    ".lb-wk-row{display:grid;grid-template-columns:52px 1fr;gap:6px;align-items:baseline;padding:3px 0;border-top:1px solid rgba(255,255,255,.07)}",
    ".lb-wk-row:first-of-type{border-top:0}",
    ".lb-wk-t{font-size:15px;font-weight:900;letter-spacing:-.03em;color:#f2eee6;white-space:nowrap}",
    ".lb-wk-what{font-size:12px;font-weight:700;color:#e8e2d6;line-height:1.2}",
    ".lb-wk-what .lb-day-tags{display:inline-flex;margin:0 0 0 4px;vertical-align:middle}"
  ].join("\n");
  function ensureDanCss() {
    ensureDayCss();
    if (document.getElementById("sched-day2")) return;
    var st = document.createElement("style");
    st.id = "sched-day2";
    st.textContent = DAN_CSS;
    document.head.appendChild(st);
  }
  var DOW3 = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function dayLabel(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    if (!m) return iso || "";
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12));
    return DOW3[d.getUTCDay()] + " " + (+m[3]);
  }
  function layoutWeekDays(cal, clock) {
    ensureDanCss();
    var list = listEvents(cal);
    var by = {}, days = [];
    for (var i = 0; i < list.length; i++) {
      var ev = list[i];
      var d = eventDayIso(ev);
      if (!d || d <= clock.iso) continue;
      if (!ev.allDay && isPrep(ev)) continue;
      if (!by[d]) { by[d] = []; days.push(d); }
      by[d].push(ev);
    }
    days.sort();
    days = days.slice(0, 6);
    if (!days.length) return '<div class="lb-wk"><div class="lb-day-none">Week is clear</div></div>';
    var html = '<div class="lb-wk" aria-label="This week by day">';
    for (var k = 0; k < days.length; k++) {
      var evs = by[days[k]].slice().sort(function (a, b) {
        if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
        return eventStartMs(a) - eventStartMs(b);
      });
      html += '<div class="lb-wk-day' + (k === 0 ? " is-tmr" : "") + '"><div class="lb-wk-hd">' +
        esc((k === 0 ? "Tomorrow · " : "") + dayLabel(days[k])) + "</div>";
      for (var j = 0; j < evs.length; j++) {
        var e = evs[j], who = whoNames(e), tags = "";
        for (var w = 0; w < who.length; w++) {
          tags += '<span class="lb-day-tag" data-who="' + esc(who[w]) + '">' + esc(who[w]) + "</span>";
        }
        html += '<div class="lb-wk-row"><span class="lb-wk-t">' + esc(timeLabel(e, "All day")) +
          '</span><span class="lb-wk-what">' + esc(dayTitle(e)) + '<span class="lb-day-tags">' + tags + "</span></span></div>";
      }
      html += "</div>";
    }
    return html + "</div>";
  }
  function paintDan() {
    if (document.querySelector("[data-dad-seat]")) return; /* DADSEAT1 page paints itself */
    var tEl = document.querySelector("[data-mount-dan-today]");
    var wEl = document.querySelector("[data-mount-dan-week]");
    if ((!tEl && !wEl) || !global.HouseClock) return;
    loadCal(function (err, cal) {
      var clock = HouseClock.now();
      var gate = calIsFresh(cal, clock);
      if (err || !gate.ok) return; /* leave kids-data fallback cards */
      var strip = pickStripFromCal(cal, clock);
      if (tEl) {
        var h = layoutDay(strip).replace('class="lb-layout lb-day"', 'class="lb-layout lb-day dan-stack"');
        h = h.replace(/<div class="lb-day-tmr">[\s\S]*<\/div><\/div>$/, "</div>");
        ensureDanCss();
        tEl.innerHTML = h;
        tEl.setAttribute("data-sched", "day2");
      }
      if (wEl) {
        wEl.innerHTML = layoutWeekDays(cal, clock);
        wEl.setAttribute("data-sched", "day2");
      }
    });
  }
  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("house:kids-data-ready", function () { setTimeout(paintDan, 0); });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", paintDan);
    else paintDan();
    setInterval(paintDan, 60 * 1000);
  }

  global.HouseBoardStrip = {
    boot: boot,
    pickNextFuture: pickNextFuture,
    pickStripFromCal: pickStripFromCal,
    remainingToday: remainingToday,
    tomorrowPeek: tomorrowPeek,
    calIsFresh: calIsFresh,
    staleStrip: staleStrip,
    stripFromEvent: stripFromEvent,
    applyStrip: applyStrip,
    getLayout: getLayout,
    setLayout: setLayout,
    cycleLayout: cycleLayout,
    LAYOUTS: LAYOUTS,
    layoutWeekDays: layoutWeekDays,
    paintDan: paintDan,
    CAL_FRESH_MS: CAL_FRESH_MS,
    /* DADSEAT1 · read-only helpers for the Dad seat page */
    _h: { lastCal: function () { return LAST_CAL; }, eventEndMs: eventEndMs, isAllDayEv: isAllDayEv, loadCal: loadCal, listEvents: listEvents, eventStartMs: eventStartMs, eventDayIso: eventDayIso,
      whoNames: whoNames, dayTitle: dayTitle, shortTime: shortTime, isPrep: isPrep, addDaysIso: addDaysIso, ageMs: ageMs, capByClock: capByClock }
  };
})(typeof window !== "undefined" ? window : globalThis);
