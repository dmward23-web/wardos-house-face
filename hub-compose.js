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
  function soonest(kid, audience, leaveOnly) {
    var best = null;
    var now = nowMs();
    rowsOf(kid).forEach(function (item) {
      var sp = span(item);
      var row = item && item.row ? item.row : item;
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
      if (!view.time) {
        var clock = String((row && row.when) || "").match(/(\d{1,2}:\d{2}\s*(?:am|pm))/i);
        if (clock) view = { title: view.title, time: clock[1] };
      }
      if (!best || ms < best.ms) best = { ms: ms, view: view };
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
      return new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short" }).format(new Date(view.startMs)).toUpperCase();
    } catch (e) { return ""; }
  }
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
    var view = soonest(kid, audience, false);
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

  function paintRoster() {
    Object.keys(NAMES).forEach(function (id) {
      paintCard(document.querySelector("a.tile." + id), id);
    });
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
