/* EMERG1 (Dan Dec 23 2026) · never-blank fillers from the calendar this page already reads. Draws only rows that are on the
   feed (no invented data), through the same face laws the tiles use. Four jobs: a kid's real next item, the kid board's centre
   panel, the hub agenda's "Coming up" rows, and the kid-only gate on the Trips link. Plus the last good temperature. */
(function (g) {
  "use strict";
  var TZ = "America/Chicago";
  var NOSCHOOL = /\bno[ -]?school\b/i, DADROW = /^\s*(dan|dad)\b\s*(\u00b7|:|-|$)/i, TRAVEL = /\b(flights?|hotel|trip|resort|airport|rental car|refund|vacation|cruise|airbnb|cabin|to book|booking|choosing it|free cancellation|cancel by)\b/i, ANYKID = /\b(ainsley|hayes|harris|boys|kids)\b/i;
  var NAME = { ainsley: /\b(ainsley|kids)\b/i, hayes: /\b(hayes|boys|kids)\b/i, harris: /\b(harris|boys|kids)\b/i };
  function ctDay(ms) { return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(ms)); }
  function fmt(ms, o) { o.timeZone = TZ; return new Intl.DateTimeFormat("en-US", o).format(new Date(ms)); }
  function startMs(e) { var s = String((e && (e.startIso || e.start)) || ""); return Date.parse(s.length === 10 ? s + "T12:00:00Z" : s); }
  function endMs(e) { var en = Date.parse((e && (e.endIso || e.end)) || ""); return isFinite(en) ? en : startMs(e) + (e.allDay ? 86400000 : 3600000); }
  function upcoming(cal, now) {
    var l = (cal && (cal.upcomingLeaves || cal.events)) || [], seen = {};
    return l.filter(function (e) {
      if (!e || !e.summary || !isFinite(startMs(e)) || !(endMs(e) > now)) return false;
      if (NOSCHOOL.test(e.summary) || /\$/.test(e.summary)) return false;
      var k = String(e.summary).toLowerCase() + "|" + startMs(e); if (seen[k]) return false; seen[k] = 1; return true;
    }).sort(function (a, b) { return startMs(a) - startMs(b); });
  }
  function kidRows(cal, kid, now) {
    var re = NAME[kid];
    return !re ? [] : upcoming(cal, now).filter(function (e) { return re.test(e.summary) && !DADROW.test(e.summary) && !TRAVEL.test(e.summary); });
  }
  function houseRows(cal, afterDay, now) {
    return upcoming(cal, now).filter(function (e) { return ctDay(startMs(e)) > afterDay && ANYKID.test(e.summary) && !DADROW.test(e.summary) && !TRAVEL.test(e.summary); });
  }
  function whenText(e, now) {
    var day = ctDay(startMs(e)), d = day <= ctDay(now) ? "Today" : fmt(startMs(e), { weekday: "short" });
    return d + " \u00b7 " + (e.allDay ? "All day" : fmt(startMs(e), { hour: "numeric", minute: "2-digit" }));
  }
  /* a title through the law painters; "" = not shown */
  function title(e, audience) {
    var t = String(e.summary || ""), D = g.HouseEventDisplay, F = g.HouseFaceLaw, v;
    if (D && D.summarize) { v = D.summarize(e, audience); t = v && v.title ? v.title : ""; }
    if (t && F && F.servicesCut) t = F.servicesCut(t) || "";
    return String(t).trim();
  }
  function kidTrip(label) { var s = String(label || ""); return /\b(ainsley|hayes|harris|boys|kids)\b/i.test(s) && !/\b(dan|daniel|dad)\b/i.test(s); }
  /* a midnight stamp or a same-start-and-end range is an all-day row: it reads "All day", never "12:00 AM" or "10:00 - 10:00" */
  var CLOCK = "\\d{1,2}:\\d{2}\\s*[AaPp]\\.?[Mm]\\.?";
  function clockText(s) {
    return String(s || "")
      .replace(new RegExp("\\b(" + CLOCK + ")\\s*(?:-|\\u2013|\\u2014|to)\\s*\\1(?![\\w:])", "gi"), "All day")
      .replace(/(^|[^\d:])12:00\s*A\.?M\.?(?!\w)/gi, "$1All day");
  }
  var api = { kidRows: kidRows, houseRows: houseRows, whenText: whenText, kidTrip: kidTrip, upcoming: upcoming, clockText: clockText };
  g.Emerg1Next = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  var doc = g.document;
  if (!doc) return;

  function get(u) { return fetch(u + "?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
  function el(tag, cls, text) { var n = doc.createElement(tag); n.className = cls; if (text) n.textContent = text; return n; }
  function away() { var A = g.AwayFilter; try { return !!(A && A.hasMonths && A.hasMonths() && A.awayUntil(A.now()) > 0); } catch (e) { return false; } }
  var CAL = null, busy = false;
  function fixClocks() {
    [].forEach.call(doc.querySelectorAll(".consume-hero-when, .consume-ahead-row, .roster-time"), function (n) {
      var w = doc.createTreeWalker(n, 4), t;
      while ((t = w.nextNode())) { var v = clockText(t.nodeValue); if (v !== t.nodeValue) t.nodeValue = v; }
    });
  }
  function rowEl(e, text, now) { var r = el("div", "e1-row"); r.appendChild(el("span", "e1-when", whenText(e, now))); r.appendChild(el("span", "e1-what", text)); return r; }

  /* kid board centre panel: never a blank box */
  function fillKid(kid) {
    var sec = doc.getElementById("sec-days");
    if (!sec) return;
    var old = sec.querySelector(".e1-next"), now = Date.now();
    var hero = sec.querySelector(".consume-hero:not(.empty) .consume-hero-title");
    var own = [].filter.call(sec.querySelectorAll(".consume-ahead-row"), function (r) { return r.getClientRects().length; }).length;
    var rows = CAL && !away() ? kidRows(CAL, kid, now) : [];
    if (hero && NOSCHOOL.test(hero.textContent || "")) hero = null;
    var box = el("div", "e1-next"), n = 0, i, t;
    if (!own) {
      box.appendChild(el("div", "e1-head", "Coming up"));
      for (i = 0; i < rows.length && n < 4; i++) { t = title(rows[i], kid); if (t) { box.appendChild(rowEl(rows[i], t, now)); n++; } }
    }
    if (!n) {
      box = null;
      if (!(hero && hero.getClientRects().length) && !own) { box = el("div", "e1-next e1-quiet"); box.appendChild(el("div", "e1-head", CAL ? "Nothing new on the calendar" : "Calendar updating")); }
    }
    var sig = box ? box.textContent : "";
    if ((old ? old.textContent : "") === sig) return;
    if (old) old.remove();
    if (box) sec.appendChild(box);
  }

  /* hub left panel: the rows after tomorrow, only as many as fit whole */
  function fillHub() {
    var host = doc.querySelector(".leaveby.leaveby--hot"), canvas = doc.querySelector("[data-live='leaveby-layouts']");
    var day = canvas && canvas.querySelector(".lb-layout.lb-day");
    if (!host || !day || !CAL) return;
    var now = Date.now(), rows = houseRows(CAL, ctDay(now + 86400000), now);
    var old = day.querySelector(".e1-up");
    var box = el("div", "e1-up"); box.appendChild(el("div", "e1-head", "Coming up"));
    rows.forEach(function (e) { var t = title(e, "shared"); if (t) box.appendChild(rowEl(e, t, now)); });
    var sig = box.textContent + "|" + Math.round(host.getBoundingClientRect().height);
    if (old && old.getAttribute("data-sig") === sig) return;
    if (old) old.remove();
    if (box.children.length < 2) return;
    box.setAttribute("data-sig", sig);
    day.appendChild(box);
    var cue = host.querySelector(".leaveby-asof, [data-pf-asof]");
    var limit = Math.min(host.getBoundingClientRect().bottom, cue ? cue.getBoundingClientRect().top || 1e9 : 1e9) - 34;
    while (box.children.length > 1 && box.getBoundingClientRect().bottom > limit) box.removeChild(box.lastChild);
    if (box.children.length < 2) box.remove();
  }

  /* Trips link: shown only when an upcoming trip is the kids' own */
  /* EMERG1 Part B · reading cal-months through the page's fetch went through private-feed.js, and a 404 there (no months
     file on the hub) is a 4xx, which revokes every calendar feed and fires privatefeed:drop. The drop reloaded this file,
     which read cal-months again: a loop of hundreds of cal-live fetches that left the hub on "Calendar is taking a break"
     with no Day columns. The months file is read with XMLHttpRequest, which private-feed.js does not wrap, so a missing
     file only means no kid trip. The drop listener also reloads once per drop burst, never in a tight loop. */
  function getMonths(cb) {
    var tok = "";
    try { tok = localStorage.getItem("wardos-private-feed-token") || localStorage.getItem("wardos-lights-proxy-token") || ""; } catch (e) { /* */ }
    var b = "";
    try { b = new URLSearchParams(g.location.search).get("pfBase") || ""; } catch (e2) { /* */ }
    if (!b) { try { b = (g.HouseHub && g.HouseHub.lights()) || ""; } catch (e3) { b = ""; } }
    if (!tok || !b) { cb(null); return; }
    try {
      var x = new XMLHttpRequest();
      x.open("GET", b.replace(/\/$/, "") + "/api/private/cal-months.json?t=" + Date.now(), true);
      x.setRequestHeader("X-Private-Feed-Token", tok);
      x.timeout = 6000;
      x.onload = function () { var m = null; if (x.status === 200) { try { m = JSON.parse(x.responseText); } catch (e4) { m = null; } } cb(m); };
      x.onerror = x.ontimeout = function () { cb(null); };
      x.send();
    } catch (e5) { cb(null); }
  }
  function gateTrips() {
    getMonths(function (m) {
      var days = (m && m.days) || {}, t = ctDay(Date.now()), ok = false;
      Object.keys(days).forEach(function (d) { if (d >= t) (days[d].items || []).forEach(function (it) { if (it && it.c === "flight" && kidTrip(it.l)) ok = true; }); });
      doc.documentElement.toggleAttribute("data-kid-trips", ok);
    });
  }

  /* last good temperature: a tile that lost its reading shows the last one (under 6 h), marked "earlier" */
  function holdTemps() {
    [].forEach.call(doc.querySelectorAll(".status-temp"), function (t) {
      var box = t.parentElement, k = box && box.querySelector(".status-kicker"), note = box && box.querySelector(".status-note");
      if (!k) return;
      var key = "e1-temp-" + (k.textContent || "").trim().toLowerCase(), v = (t.textContent || "").trim();
      try {
        if (/\d/.test(v)) { if (!t.hasAttribute("data-e1")) localStorage.setItem(key, JSON.stringify({ v: v, at: Date.now() })); return; }
        var s = JSON.parse(localStorage.getItem(key) || "null");
        if (s && Date.now() - s.at < 6 * 3600000) { t.textContent = s.v; t.setAttribute("data-e1", "held"); if (note) note.textContent = "earlier"; }
      } catch (e) { /* storage off: the tile keeps its own words */ }
    });
  }

  function paint() {
    if (busy) return;
    busy = true;
    try {
      var kid = doc.body.getAttribute("data-kid");
      if (kid) fillKid(kid); else { fillHub(); holdTemps(); }
      fixClocks();
    } finally { busy = false; }
  }
  function load() {
    get("data/cal-live.json").then(function (c) { CAL = c; paint(); });
    if (doc.querySelector('a[href^="sheet-win.html"]')) gateTrips();
  }
  function boot() {
    load();
    setInterval(load, 5 * 60000);
    setInterval(paint, 3000);
    /* the painters redraw on their own clock: correct an all-day stamp as soon as it lands */
    if (g.MutationObserver) new g.MutationObserver(fixClocks).observe(doc.body, { childList: true, subtree: true, characterData: true });
    g.addEventListener("privatefeed:view", load);
    var dropT = 0;
    g.addEventListener("privatefeed:drop", function () { CAL = null; if (dropT) return; dropT = setTimeout(function () { dropT = 0; load(); }, 1000); });
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot, { once: true }); else boot();
})(typeof window !== "undefined" ? window : globalThis);
