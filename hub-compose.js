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
      if (Array.isArray(list)) list.forEach(function (row) { out.push({ row: row, today: k === "today" }); });
    });
    if (kid.hottest && typeof kid.hottest === "object") out.push({ row: kid.hottest, today: false });
    return out;
  }

  /* KIDNEXT1 · the face law scrubs a row's when down to its clock ("Sat · 1:05" arrives as "1:05"), so a clock-only
     row is today's only when it sits in the feed's own today list and the feed is dated today in Chicago. */
  function feedIsToday() {
    var d = data();
    var as = String((d && (d.asOfIso || d.asOf)) || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(as)) return false;
    try {
      return as === new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(nowMs()));
    } catch (e) { return false; }
  }

  /* CUSTWIDE1 (Alfred PR24 #1, Dec 5): KIDNEXT1 lifts today-list rows onto the wall, so every string the row carries
     (any field, nested) runs through HouseFaceLaw.isCustody first. No law loaded = no row (fail closed). */
  function custodyRow(row) {
    var L = global.HouseFaceLaw;
    if (!L || typeof L.isCustody !== "function") return true;
    var parts = [], seen = 0;
    (function walk(v, depth) {
      if (seen++ > 400 || depth > 6 || v == null) return;
      if (typeof v === "string") { parts.push(v); return; }
      if (typeof v !== "object") return;
      if (Array.isArray(v)) { v.forEach(function (x) { walk(x, depth + 1); }); return; }
      Object.keys(v).forEach(function (k) { walk(v[k], depth + 1); });
    })(row, 0);
    for (var i = 0; i < parts.length; i++) if (L.isCustody(parts[i])) return true;
    return L.isCustody(parts.join(" \u00b7 "));
  }
  function viewOf(row, audience) {
    var D = global.HouseEventDisplay;
    if (!D || (row && row.dadOnly)) return null;
    return D.summarize(row, audience);
  }

  function whenMs(row, inToday) {
    var direct = Date.parse((row && (row.startIso || row.start)) || "");
    if (isFinite(direct)) return direct;
    var when = String((row && row.when) || "");
    /* KIDNEXT1 (Dec 5): the kids feed writes "SAT · 1:05" / "Sat 5 · 1:05" with no am/pm and no startIso, so every
       kid tile read "Nothing next". A weekday (and date) naming today in Chicago counts as today; with no am/pm,
       7-11 is morning and 12 or 1-6 is afternoon (kid schedules have no 1-6 AM events). */
    var t = when.match(/(\d{1,2}):(\d{2})\s*(am|pm|a|p)?\b/i);
    if (!t || /\ball day\b/i.test(when)) return NaN;
    var now = new Date(nowMs());
    var wd = when.match(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?(?:\s+(\d{1,2}))?(?=\s|$|\u00b7|,)/i);
    if (wd && !/today/i.test(when)) {
      try {
        var todayWd = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "short" }).format(now).slice(0, 3).toLowerCase();
        var todayDom = +new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", day: "numeric" }).format(now);
        if (wd[1].toLowerCase() !== todayWd) return NaN;
        if (wd[2] && +wd[2] !== todayDom) return NaN;
      } catch (e) { return NaN; }
    } else if (!/today/i.test(when) && !(inToday && feedIsToday())) return NaN;
    var hh = +t[1];
    if (hh > 23) return NaN;
    var h = hh % 12;
    if (t[3]) { if (/^p/i.test(t[3])) h += 12; }
    else if (hh >= 13) h = hh;
    else if (hh === 12 || hh <= 6) h += 12;
    var day = "";
    var off = "-06:00";
    try {
      day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
      var tz = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", timeZoneName: "shortOffset" }).format(now);
      var m = tz.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
      if (m) off = m[1] + (m[2].length === 1 ? "0" : "") + m[2] + ":" + (m[3] || "00");
    } catch (e) { return NaN; }
    var ms = Date.parse(day + "T" + (h < 10 ? "0" : "") + h + ":" + t[2] + ":00" + off);
    /* KIDNEXT1 PM (Alfred PR24 #4, Atlas ruling Dec 5): a 7-11 time with no am/pm takes the PM reading once the AM one
       has passed, so an evening "Sat · 7:30" practice still counts as next at 4 PM. */
    if (!t[3] && hh >= 7 && hh <= 11 && isFinite(ms) && ms < now.getTime() - 10 * 60000) ms += 12 * 3600000;
    return ms;
  }
  function soonest(kid, audience, leaveOnly) {
    var best = null;
    var now = nowMs();
    rowsOf(kid).forEach(function (it) {
      var row = it.row;
      if (custodyRow(row)) return;   /* CUSTWIDE1 · every row passes the face law (isCustody via custodyRow) before it can become next */
      var view = viewOf(row, audience);
      if (!view || !view.title) return;
      if (/nothing next|nothing else/i.test(view.title)) return;
      if (leaveOnly && !LEAVE[view.title]) return;
      var ms = whenMs(row, it.today);
      if (!isFinite(ms) || ms < now - 10 * 60000) return;
      if (!view.time) {
        var clock = String((row && row.when) || "").match(/(\d{1,2}:\d{2}\s*(?:am|pm))/i);
        if (clock) view = { title: view.title, time: clock[1] };
      }
      if (!best || ms < best.ms) best = { ms: ms, view: view };
    });
    return best ? best.view : null;
  }

  /* KIDNEXT1 · on a kid's own tile the kid's name is implied: "Hayes basketball · Ninjas @ Pyle (away)" reads
     "Basketball · Pyle". Anything that does not match the game shape keeps its full title. */
  function tileTitle(title, name) {
    var t = String(title || "");
    var lead = new RegExp("^" + name + "(?:'s)?\\s+", "i");
    if (lead.test(t)) { t = t.replace(lead, ""); t = t.charAt(0).toUpperCase() + t.slice(1); }
    var g = t.match(/^(.+?)\s+\u00b7\s+.*?\s(?:@|vs\.?|at)\s+(.+?)(?:\s*\((?:away|home)\))?$/i);
    if (g) t = g[1] + " \u00b7 " + g[2];
    return t;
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
    if (view && view.title && id !== "dan") view = { title: tileTitle(view.title, spec[0]), time: view.time };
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
    time.textContent = view && view.time ? String(view.time).replace(/\b([ap])m\b/i, function (_, ap) { return ap.toUpperCase() + "M"; }) : "";
    var title = document.createElement("span");
    title.className = "roster-title";
    if (view && view.title) {
      title.textContent = view.title;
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
    if (view && view.title) label += " " + (view.time ? view.time + " " : "") + view.title;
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
        rowsOf(kid).forEach(function (it) {
          var row = it.row;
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

  /* KIDNEXT1 · read-only hooks for scripts/qa/kidnext1.test.mjs and custwide1.test.mjs (node vm; no DOM needed) */
  global.HubComposeKidNext = { whenMs: whenMs, custodyRow: custodyRow, soonest: soonest };

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})(typeof window !== "undefined" ? window : globalThis);
