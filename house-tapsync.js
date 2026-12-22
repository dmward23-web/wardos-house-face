/* TAPSYNC1 · kids chore taps shared across every device via the house hub (same key + tunnel as lights).
   Load BEFORE kids-data.js. Local taps still work offline; they push when the hub answers.
   ?audit=1 installs house-audit.js first, which refuses every non-GET. */
if (typeof document !== "undefined" && typeof document.write === "function" && !window.HouseAudit && document.readyState === "loading") {
  document.write('<script src="house-audit.js?v=AUDIT1"><\/script>');
}
(function () {
  "use strict";
  var PREFIX = "house-checkoffs:";
  var KEY_RE = /^house-checkoffs:(hayes|harris|ainsley):(week:)?\d{4}-\d{2}-\d{2}$/;
  var META = "house-tapsync:meta", SEEDED = "house-tapsync:seeded", QUEUE = "house-tapsync:queue";
  var HUBST = "house-tapsync:hubst:v1"; /* KIDCHORE1 r2 · raw hub s.t store (§0n N-2/N-3) */
  var PROXY_LS = "wardos-lights-proxy", TOKEN_LS = "wardos-lights-proxy-token";
  var ls = window.localStorage, rawSet = ls.setItem.bind(ls);
  var lastTap = 0, pushTimer = null, applying = false, offset = 0, known = false, lastPullHub = null, hubstBroken = false, lastHubstRaw = null; /* TAPSTICK1 · hub clock − device clock; KIDCHORE1 r2 · known/hubst */
  /* HUBHEAL1 · a slow or dead hub can never hang the page or strand taps:
     every request times out, a failed hub lookup is retried (not cached),
     failures retry fast with backoff, and we resync on online / visible / pageshow. */
  var TIMEOUT_MS = 6000, POLL_MS = 10000, inflight = null, retryTimer = null, fails = 0;
  function tfetch(url, opts) {
    opts = opts || {};
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { try { if (ctrl) ctrl.abort(); } catch (e) { /* */ } }, TIMEOUT_MS);
    if (ctrl) opts.signal = ctrl.signal;
    return fetch(url, opts).then(function (r) { clearTimeout(timer); return r; }, function (e) { clearTimeout(timer); throw e; });
  }

  /* SHA256-BEGIN */
  function sha256hex(str) { /* HUBFW1 · pure-JS sha256 (crypto.subtle is absent on the wall's http pages); idh = first 8 hex */
    function rr(v, n) { return (v >>> n) | (v << (32 - n)); }
    var msg = unescape(encodeURIComponent(String(str))), W2 = 4294967296, H = [], K = [], seen = {}, c, i, j;
    for (c = 2; K.length < 64; c++) {
      if (seen[c]) continue;
      for (i = c * c; i < 313; i += c) seen[i] = 1;
      if (H.length < 8) H.push((Math.pow(c, 0.5) * W2) | 0);
      K.push((Math.pow(c, 1 / 3) * W2) | 0);
    }
    var L = msg.length * 8, w = [];
    msg += "\x80";
    while (msg.length % 64 !== 56) msg += "\x00";
    for (i = 0; i < msg.length; i++) w[i >> 2] |= msg.charCodeAt(i) << ((3 - (i % 4)) * 8);
    w.push((L / W2) | 0, L | 0);
    for (j = 0; j < w.length; j += 16) {
      var W = w.slice(j, j + 16), a = H.slice(0, 8);
      for (i = 0; i < 64; i++) {
        if (i >= 16) {
          var x = W[i - 15], y = W[i - 2];
          W[i] = (W[i - 16] + (rr(x, 7) ^ rr(x, 18) ^ (x >>> 3)) + W[i - 7] + (rr(y, 17) ^ rr(y, 19) ^ (y >>> 10))) | 0;
        }
        var e = a[4], b = a[0];
        var t1 = a[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & a[5]) ^ (~e & a[6])) + K[i] + W[i];
        var t2 = (rr(b, 2) ^ rr(b, 13) ^ rr(b, 22)) + ((b & a[1]) ^ (b & a[2]) ^ (a[1] & a[2]));
        a = [(t1 + t2) | 0].concat(a);
        a[4] = (a[4] + t1) | 0;
        a.length = 8;
      }
      for (i = 0; i < 8; i++) H[i] = (H[i] + a[i]) | 0;
    }
    var out = "";
    for (i = 0; i < 8; i++) out += ("00000000" + (H[i] >>> 0).toString(16)).slice(-8);
    return out;
  }
  /* SHA256-END */

  function jget(k, d) { try { return JSON.parse(ls.getItem(k) || "") || d; } catch (e) { return d; } }
  function jset(k, v) { try { rawSet(k, JSON.stringify(v)); } catch (e) { /* */ } }
  /* HUBFW1 · fw ids land once on the hub (first write wins). Copies of the proxy's three fw regexes (hubfw1 T7b checks them). */
  var D8S = "20\\d\\d(0[1-9]|1[0-2])(0[1-9]|[12]\\d|3[01])", FWDEAD = "house-tapsync:fwdead:v1", DAY = 86400000, SKEW = 300000;
  var FW = [
    ["kcfz", /^kcfz-/, /^kcfz-(?:[0-9a-f]{13}|[0-9a-f]{14}|[0-9a-f]{17})-[0-9a-f]{4}-(0|[1-9]\d{0,2})-(0|[1-9]\d{0,2})$/],
    ["kcpay", /^kcpay-/, new RegExp("^kcpay-" + D8S + "-(0|[1-9]\\d{0,5})-(0|[1-9]\\d{0,5})-(?:[0-9a-f]{13}|[0-9a-f]{14}|[0-9a-f]{17})-[0-9a-f]{4}-(0|[1-9]\\d{0,2})-(0|[1-9]\\d{0,2})$")],
    ["kcfzx", /^kcfzx-/, new RegExp("^kcfzx-" + D8S + "$")]
  ];
  function fwPrefix(id) { for (var i = 0; i < FW.length; i++) if (FW[i][1].test(String(id))) return FW[i]; return null; }
  function fwOk(id) { var f = fwPrefix(id); return !!(f && f[2].test(String(id))); }
  function fwDead(form, id, r) { /* one flag + one warn per idh per browser storage; never the id itself */
    var h = sha256hex(String(id)).slice(0, 8), m = jget(FWDEAD, {});
    if (m[h]) return;
    m[h] = { r: r, at: Date.now() }; jset(FWDEAD, m);
    try { console.warn("KC-HALT-LOCAL " + form + " idh=" + h); } catch (e) { /* */ }
  }
  function fwGate(c) { /* VALIDATE BEFORE QUEUE (law 05:52): false = never queued, flagged once */
    var f = fwPrefix(c.id);
    if (!f) return true;
    if (!f[2].test(String(c.id))) { fwDead(f[0], c.id, "form"); return false; }
    var t = c.t;
    if (typeof t !== "number" || !isFinite(t) || t <= 0 || t > Date.now() + SKEW) { fwDead(f[0], c.id, "stamp"); return false; }
    return true;
  }
  function qs(n) { var m = location.search.match(new RegExp("[?&]" + n + "=([^&]+)")); return m ? decodeURIComponent(m[1]) : ""; }

  /* SEEDGUARD1 · a legacy ?lightsProxyToken= / ?nestProxyToken= seed is saved ONLY when this screen holds no device key yet, so a crafted link can never replace (unpair) a paired screen's key. The param is still stripped. */
  function noDeviceKey() { var ks = ["wardos-lights-proxy-token", "wardosNestProxyToken", "wardos-private-feed-token"]; try { for (var i = 0; i < ks.length; i++) { if (localStorage.getItem(ks[i])) return false; } return true; } catch (e) { return false; } }
  var tok = qs("lightsProxyToken") || qs("proxyToken");
  if (tok && /^[A-Za-z0-9_-]{16,}$/.test(tok) && noDeviceKey()) rawSet(TOKEN_LS, tok); /* PRIVFEED3 · 16+ like the server */
  if (tok) { try { var _u = new URL(location.href); ["lightsProxyToken", "proxyToken"].forEach(function (k) { _u.searchParams.delete(k); }); history.replaceState(history.state, "", _u.pathname + _u.search + _u.hash); } catch (e) { /* */ } }

  function token() { return ls.getItem(TOKEN_LS) || ""; }
  var proxyP = null;
  function proxy() { /* HUBPIN1 · built-in hub only, never from data or a link */
    var H = window.HouseHub;
    return Promise.resolve(H ? H.lights() : "");
  }
  function call(method, body) {
    return proxy().then(function (base) {
      if (!base || !token()) throw new Error("nokey"); /* HUBPIN1 · the hub checks the key only; no key, no request */
      return tfetch(base + "/api/taps", {
        method: method, cache: "no-store",
        headers: token() && window.HouseHub && HouseHub.okForKey(base) ? { "Content-Type": "application/json", "X-Lights-Proxy-Token": token() } : { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined
      }).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); });
    });
  }

  /* capture every tap write, whoever writes it */
  ls.setItem = function (k, v) {
    var before = null;
    if (!applying && KEY_RE.test(k)) before = jget(k, {});
    rawSet(k, v);
    if (before === null) return;
    var after = jget(k, {}), now = Date.now(), meta = jget(META, {}), q = jget(QUEUE, []), changed = false;
    Object.keys(Object.assign({}, before, after)).forEach(function (id) {
      if (!!before[id] === !!after[id]) return;
      var c = { key: k, id: id, v: !!after[id], t: now };
      if (!fwGate(c)) return;
      meta[k + "|" + id] = now;
      q.push(c);
      changed = true;
    });
    if (!changed) return;
    lastTap = now; jset(META, meta); jset(QUEUE, q.slice(-2000));
    clearTimeout(pushTimer); pushTimer = setTimeout(function () { if (inflight) inflight.then(sync); else sync(); }, 600);
  };

  function seedChanges() {
    var out = [];
    for (var i = 0; i < ls.length; i++) {
      var k = ls.key(i);
      if (!KEY_RE.test(k)) continue;
      var st = jget(k, {});
      Object.keys(st).forEach(function (id) { var c = { key: k, id: id, v: true, t: 0 }; if (st[id] === true && fwGate(c)) out.push(c); });
    }
    return out;
  }

  function saveHubst(map) {
    var toSave = map;
    try {
      if (known && window.KidChoreLaw && typeof window.KidChoreLaw.pruneHubst === "function") {
        toSave = window.KidChoreLaw.pruneHubst(map, Date.now() + offset).map;
      }
    } catch (e) { /* keep unpruned map on error */ }
    var raw = JSON.stringify(toSave);
    var prev = lastHubstRaw;
    if (prev === null) { try { prev = ls.getItem(HUBST); } catch (e) { prev = null; } }
    if (raw === prev) { lastHubstRaw = raw; return; } /* §0n N-3 · write only on change */
    try {
      rawSet(HUBST, raw);
      if (ls.getItem(HUBST) !== raw) { hubstBroken = true; return; } /* §0n N-2 · read-back verify */
      lastHubstRaw = raw;
    } catch (e) {
      hubstBroken = true;
    }
  }

  function applyServer(taps) {
    var meta = jget(META, {}), hubst = jget(HUBST, {}), changed = false;
    var pending = {};
    jget(QUEUE, []).forEach(function (c) { if (!c.n) pending[c.key + "|" + c.id] = 1; }); /* never overwrite an unsent tap; HUBFW1 · a kept fw entry (n) never blocks the hub value */
    applying = true;
    try {
      Object.keys(taps || {}).forEach(function (k) {
        if (!KEY_RE.test(k)) return;
        var st = jget(k, {}), dirty = false;
        Object.keys(taps[k]).forEach(function (id) {
          var s = taps[k][id], mt = meta[k + "|" + id] || 0;
          if (s && typeof s.t === "number" && isFinite(s.t)) hubst[k + "|" + id] = s.t; /* §0n N-2 · raw s.t, 0 and negatives included */
          if (pending[k + "|" + id]) return;
          var st0 = s.t ? s.t - offset : 0; /* hub time → this device's clock */
          if (st0 < mt && !fwOk(id)) return; /* HUBFW1 · an fw id's hub record is its first write: it stands over a later local tap */
          if (!!st[id] !== !!s.v) { st[id] = !!s.v; dirty = true; }
          meta[k + "|" + id] = st0;
        });
        if (dirty) { rawSet(k, JSON.stringify(st)); changed = true; }
      });
    } finally { applying = false; }
    jset(META, meta);
    saveHubst(hubst);
    return changed;
  }

  function setBadge(ok) {
    document.documentElement.setAttribute("data-tapsync", ok ? "on" : "local");
    var b = document.getElementById("tapsync-badge");
    /* The home map is a scene, not a debug screen. Phone and wall both. */
    /* LAW8C1 · glass never shows sync chrome: the state lives on <html data-tapsync> for the health checks only */
    if (b) b.remove(); return;
    if (!document.body) return;
    if (!b) {
      b = document.createElement("div"); b.id = "tapsync-badge";
      /* P1FIX Prism P1 · a page with a [data-tapsync-slot] (Dad) carries the tag in its footer, in flow, so it never sits over a list */
      var slot = document.querySelector("[data-tapsync-slot]");
      b.style.cssText = slot
        ? "display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(0,0,0,.6);color:#fff;font:600 13px/1.4 system-ui;opacity:.85;pointer-events:none"
        : "position:fixed;left:8px;bottom:8px;z-index:99;padding:4px 10px;border-radius:999px;background:rgba(0,0,0,.6);color:#fff;font:600 11px/1.4 system-ui;opacity:.7;pointer-events:none";
      b.textContent = "taps: this device only";
      (slot || document.body).appendChild(b);
    }
  }

  function afterPull(res, sentAt) {
    if (res && typeof res.now === "number" && isFinite(res.now)) {
      offset = res.now - (sentAt ? (sentAt + Date.now()) / 2 : Date.now());
      known = true;
    }
    setBadge(true);
    rawSet(SEEDED, "1"); /* SEED2 · once the hub answered, never re-send what we downloaded */
    var ch = applyServer(res.taps);
    if (known) lastPullHub = Date.now() + offset;
    try { if (typeof CustomEvent === "function") window.dispatchEvent(new CustomEvent("tapsync:pull", { detail: { hubNow: known ? Date.now() + offset : null, changed: ch } })); } catch (e) { /* */ }
    if (ch && Date.now() - lastTap > 30000 && !jget(QUEUE, []).filter(function (c) { return !c.n; }).length) {
      var n = +(sessionStorage.getItem("tapsync-reloads") || 0);
      if (n < 3) { sessionStorage.setItem("tapsync-reloads", String(n + 1)); location.reload(); return; }
    }
    sessionStorage.setItem("tapsync-reloads", "0");
  }

  function ok() { fails = 0; clearTimeout(retryTimer); retryTimer = null; }
  function failed() {
    setBadge(false);
    proxyP = null; /* re-read writeProxy next time (address may have moved) */
    fails++;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(sync, Math.min(POLL_MS, 1000 * Math.pow(2, Math.min(fails, 4)))); /* 2s,4s,8s,10s… */
  }
  function sync() {
    if (inflight) return inflight;
    inflight = push().then(function () { inflight = null; }, function () { inflight = null; });
    return inflight;
  }
  function push() {
    var all = jget(QUEUE, []), q = all.filter(fwGate);
    if (q.length !== all.length) jset(QUEUE, q); /* HUBFW1 · a dead fw entry an older client queued leaves before any send */
    if (!ls.getItem(SEEDED)) q = seedChanges().concat(q);
    var sentAt = Date.now();
    q = q.filter(function (c) { return !c.due || c.due <= sentAt; }); /* NOT DUE: a kept fw entry waits for its own due; nothing due = pull */
    if (!q.length) return pull();
    var sent = q.map(function (c) { return { key: c.key, id: c.id, v: c.v, t: c.t, age: c.t ? Math.max(0, sentAt - c.t) : undefined }; });
    return call("POST", { changes: sent }).then(function (res) {
      rawSet(SEEDED, "1");
      /* drop only what we sent; taps made while in flight stay queued.
         HUBFW1 (law 10:06) · an fw id absent from res.taps[key] was refused: kept with n, first and due (30 s doubling, 5 min cap);
         after 24 h from its first send it leaves with an fwdead flag. Every other id is dropped once sent, as before. */
      var tk = res && res.taps, sentKeys = {}, kept = {}, dead = [];
      q.forEach(function (c) {
        var sk = c.key + "|" + c.id + "|" + c.t;
        sentKeys[sk] = 1;
        if (!fwOk(c.id)) return;
        var row = tk && typeof tk[c.key] === "object" && tk[c.key] ? tk[c.key] : null;
        if (row && Object.prototype.hasOwnProperty.call(row, c.id)) return; /* landed now, or an earlier first write stands */
        var first = c.first || sentAt, n = (c.n || 0) + 1;
        if (sentAt - first > DAY) { dead.push(c); return; }
        kept[sk] = { key: c.key, id: c.id, v: c.v, t: c.t, n: n, first: first, due: sentAt + Math.min(SKEW, 30000 * Math.pow(2, n - 1)) };
      });
      var nq = [];
      jget(QUEUE, []).forEach(function (c) {
        var sk = c.key + "|" + c.id + "|" + c.t;
        if (kept[sk]) { nq.push(kept[sk]); delete kept[sk]; } else if (!sentKeys[sk]) nq.push(c);
      });
      Object.keys(kept).forEach(function (sk) { nq.push(kept[sk]); });
      jset(QUEUE, nq);
      dead.forEach(function (c) { fwDead(fwPrefix(c.id)[0], c.id, "24h"); });
      ok();
      afterPull(res, sentAt);
    }).catch(failed);
  }
  function pull() {
    var sentAt = Date.now();
    return call("GET").then(function (res) { ok(); afterPull(res, sentAt); }).catch(failed);
  }

  function tick() { if (document.visibilityState !== "hidden") sync(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", tick); else tick();
  setInterval(tick, POLL_MS);
  document.addEventListener("visibilitychange", tick);
  window.addEventListener("online", tick);
  window.addEventListener("focus", tick);
  window.addEventListener("pageshow", tick);
  window.HouseTapSync = {
    push: sync,
    pull: pull,
    hubNow: function () { return known ? Date.now() + offset : null; },
    lastPullHub: function () { return lastPullHub; },
    hubstBroken: function () { return hubstBroken; },
    state: function () { return { fails: fails, queued: jget(QUEUE, []).length, known: known, hubstBroken: hubstBroken }; }
  };
})();
