/* PACKLIST1 · "Pack for Mom's" card on the three kid boards. Private feed kids-pack.json, same hub route and token header as the
 * other private feeds (/api/private/kids-pack.json). Shown from 17:00 Central the evening before dropoff until dropoff; hidden
 * when the feed is missing or invalid, outside that window, or the kid has no items. Items come only from the feed.
 * The fetch is its own on purpose: a missing pack list (most days) must never flip the calendar's offline state.
 * Checks stay on this screen (localStorage, keyed by kid + dropoff); no tap keys, nothing synced. No storage of the feed. */
(function (g) {
  "use strict";
  var KIDS = { ainsley: 1, hayes: 1, harris: 1 };
  var MAX_ITEMS = 8, MAX_LEN = 40;
  var STORE = "wardos-packlist:v1:";
  var VINYL_UNTIL = Date.parse("2026-12-24T20:00:00-06:00"); /* Ainsley Christmas guardrail */
  var VINYL = /vinyl|record|victrola|turn[\s-]*table/i;
  var ISO = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

  function ctParts(ms) {
    var o = {};
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(ms)).forEach(function (p) { o[p.type] = +p.value; });
    return o;
  }
  /* epoch of h:00 Central on a calendar day */
  function ctEpoch(y, m, d, h) {
    var want = Date.UTC(y, m - 1, d, h), t = want;
    for (var i = 0; i < 2; i++) { var p = ctParts(t); t += want - Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute); }
    return t;
  }
  function windowFor(dropoff) {
    if (typeof dropoff !== "string" || !ISO.test(dropoff)) return null;
    var end = Date.parse(dropoff);
    if (!Number.isFinite(end)) return null;
    var p = ctParts(end);
    return { start: ctEpoch(p.year, p.month, p.day - 1, 17), end: end };
  }
  /* -> the items to show for this kid right now; [] = card hidden */
  function itemsFor(feed, kid, nowMs) {
    if (!KIDS[kid] || !feed || typeof feed !== "object" || !feed.kids) return [];
    var w = windowFor(feed.dropoff);
    if (!w || nowMs < w.start || nowMs >= w.end) return [];
    var list = feed.kids[kid];
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (s) {
      if (typeof s !== "string") return;
      var t = s.trim();
      if (!t || t.length > MAX_LEN || t.indexOf("$") >= 0 || out.indexOf(t) >= 0) return;
      if (kid === "ainsley" && nowMs < VINYL_UNTIL && VINYL.test(t)) return;
      out.push(t);
    });
    return out.slice(0, MAX_ITEMS);
  }

  var api = { windowFor: windowFor, itemsFor: itemsFor };
  g.KidsPack = api;
  var doc = g.document;
  if (!doc) return;

  var feed = null, card = null, sig = "", kid = "";
  function now() {
    try { var h = g.HouseTapSync && g.HouseTapSync.hubNow && g.HouseTapSync.hubNow(); if (typeof h === "number" && h > 0) return h; } catch (e) { /* */ }
    return Date.now();
  }
  function lsGet(k) { try { return g.localStorage.getItem(k); } catch (e) { return null; } }
  function checks(key) { try { var v = JSON.parse(lsGet(key) || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } }
  var mem = {};
  function save(key, v) { mem[key] = v; try { g.localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* kept in memory */ } }
  function state(key) { return mem[key] || (mem[key] = checks(key)); }

  function el(tag, cls, text) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function box(sel) {
    var n = doc.querySelector(sel);
    if (!n) return null;
    var r = n.getBoundingClientRect(), s = g.getComputedStyle(n);
    return r.width > 0 && r.height > 0 && s.display !== "none" && s.visibility !== "hidden" ? r : null;
  }
  /* Wall (wide screen): the card sits in the free right column, under the money / Bank of Dad and above the room light tile.
     Narrow screens: it sits in the page flow above the board. */
  function place() {
    if (!card || card.hidden) return;
    var wide = g.innerWidth >= 1600 && g.innerHeight >= 900;
    if (!wide) {
      var body = doc.querySelector(".panel .body");
      card.classList.remove("pk-wall", "pk-two");
      card.style.cssText = "";
      if (body && card.nextSibling !== body) body.parentNode.insertBefore(card, body);
      else if (!body && card.parentNode !== doc.body) doc.body.appendChild(card);
      return;
    }
    if (card.parentNode !== doc.body) doc.body.appendChild(card);
    card.classList.add("pk-wall");
    card.classList.remove("pk-two");
    var width = 448, right = 40, top = 160, bottom = g.innerHeight - 24;
    var colLeft = g.innerWidth - right - width;
    [".kc-money", ".bod-jars", ".kb3-bod", "#sec-jar .kb-bal", ".bank-of-dad"].forEach(function (sel) {
      var r = box(sel);
      if (r && r.right > colLeft && r.top < g.innerHeight / 2) top = Math.max(top, r.bottom + 24);
    });
    var light = box(".kw-light");
    if (light && light.right > colLeft && light.top > top) bottom = light.top - 16;
    card.style.top = Math.round(top) + "px";
    card.style.right = right + "px";
    card.style.width = width + "px";
    card.style.maxHeight = Math.max(0, Math.round(bottom - top)) + "px";
    var list = card.querySelector(".pk-list");
    if (list && card.scrollHeight > card.clientHeight + 1) card.classList.add("pk-two");
  }

  function render() {
    var items = itemsFor(feed, kid, now());
    if (!items.length) { if (card) { card.hidden = true; } sig = ""; return; }
    var key = STORE + kid + ":" + feed.dropoff, st = state(key);
    var done = items.filter(function (t) { return st[t] === true; }).length;
    var next = JSON.stringify([key, items, items.map(function (t) { return st[t] === true; })]);
    if (card && !card.hidden && next === sig) { place(); return; }
    sig = next;
    if (!card) {
      card = el("section", "pk-card");
      card.id = "wg-pack";
      card.setAttribute("aria-label", "Pack for Mom's");
      card.setAttribute("data-kid", kid);
      doc.body.appendChild(card);
    }
    var all = done === items.length;
    var focus = doc.activeElement && doc.activeElement.getAttribute && doc.activeElement.getAttribute("data-pk-item");
    while (card.firstChild) card.removeChild(card.firstChild);
    var hdr = el("div", "pk-hdr");
    hdr.appendChild(el("div", "pk-title", "Pack for Mom's"));
    hdr.appendChild(el("div", "pk-count", all ? "All packed!" : done + " of " + items.length));
    card.appendChild(hdr);
    var ul = el("div", "pk-list");
    items.forEach(function (t) {
      var on = st[t] === true;
      var b = el("button", "pk-item" + (on ? " is-on" : ""));
      b.type = "button";
      b.setAttribute("role", "checkbox");
      b.setAttribute("aria-checked", on ? "true" : "false");
      b.setAttribute("data-pk-item", t);
      var mark = el("span", "pk-box", on ? "\u2713" : "");
      mark.setAttribute("aria-hidden", "true");
      b.appendChild(mark);
      b.appendChild(el("span", "pk-lbl", t));
      b.addEventListener("click", function () {
        var s = state(key);
        s[t] = s[t] !== true;
        var complete = items.every(function (x) { return s[x] === true; });
        var party = complete && s["*party"] !== true; /* once per kid per dropoff */
        if (party) s["*party"] = true;
        save(key, s);
        render();
        if (party) { try { if (g.HouseSfx && g.HouseSfx.celebrateClear) g.HouseSfx.celebrateClear(); } catch (e) { /* */ } }
      });
      ul.appendChild(b);
    });
    card.appendChild(ul);
    card.classList.toggle("is-all", all);
    card.hidden = false;
    place();
    if (focus) { var f = card.querySelectorAll(".pk-item"); for (var i = 0; i < f.length; i++) if (f[i].getAttribute("data-pk-item") === focus) f[i].focus(); }
  }

  function load() {
    var P = g.PrivateFeed;
    var tok = lsGet("wardos-private-feed-token") || lsGet("wardos-lights-proxy-token");
    if (!P || !P._hubBase || !tok || /[?&]pfOffline=1/.test(String(g.location.search))) { feed = null; render(); return; }
    P._hubBase().then(function (base) {
      if (!base) return null;
      return g.fetch(base + "/api/private/kids-pack.json", { cache: "no-store", headers: { "X-Private-Feed-Token": tok }, credentials: "omit", referrerPolicy: "no-referrer" })
        .then(function (r) {
          if (r.ok) return r.json().then(function (d) { feed = d; });
          if (r.status < 500) feed = null; /* gone or refused: hide; a 5xx keeps this page's last copy */
          return null;
        });
    }).catch(function () { /* network blip or bad JSON: keep this page's last copy */ }).then(render);
  }

  function boot() {
    kid = (doc.body && doc.body.getAttribute("data-kid")) || "";
    if (!KIDS[kid]) return;
    load();
    g.setInterval(load, 60000);
    g.setInterval(render, 5000);
    g.addEventListener("resize", place);
    doc.addEventListener("visibilitychange", function () { if (!doc.hidden) load(); });
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})(typeof window !== "undefined" ? window : globalThis);
