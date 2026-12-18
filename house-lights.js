/* House Face · Lights control (Kasa LIVE only)
   Read: poll data/lights-live.json (Atlas fetcher → Pages).
   Write: POST Atlas lights-write-proxy (creds on box only).
   LIGHTS6: when localStorage empty, auto-use writeProxy + writeProxyToken
   from lights-live.json (public CF URL). No ?lightsProxy= seed required.
   HARD LAW: nothing ever DEMO. No fake taps. If proxy/token missing →
   controls disabled + honest NEED TOKEN / PROXY OFF / OFFLINE.
   See LIGHTS-LIVE.md
   Keys: wardos-lights-proxy · wardos-lights-proxy-token */
(function (global) {
  "use strict";

  var STATE_KEY = "house-lights-state"; /* legacy — unused for write */
  var LIVE_URL = "data/lights-live.json";
  /* FOREVER: age must never disable wall writes. Cron refreshes ~15m.
     Soft display window kept long only as last-resort honesty if cron dies. */
  var LIVE_FRESH_MS = 24 * 60 * 60 * 1000;
  var LIVE_POLL_MS = 60 * 1000;
  var DOCS = "LIGHTS-LIVE.md";
  var PROXY_LS_KEY = "wardos-lights-proxy";
  var PROXY_TOKEN_LS_KEY = "wardos-lights-proxy-token";
  var DEFAULT_PROXY = "http://127.0.0.1:8788";

  var STARTER = [
    { id: "dining-room", name: "Dining Room", where: "Dining Room", kind: "dimmer", on: true, brightness: 52 },
    { id: "harris-room", name: "Harris's Room", where: "Harris's Room", kind: "dimmer", on: true, brightness: 100 },
    { id: "kitchen", name: "Kitchen", where: "Kitchen", kind: "dimmer", on: true, brightness: 1 }
  ];


  var _liveCache = null;
  var _listeners = [];
  var _optimistic = {}; /* id -> {on,brightness,pending} — LIVE only, rolled back on fail */
  var _proxyReachable = null; /* null unknown · true/false after probe */
  var _proxyProbeAt = 0;
  var _writeInFlight = 0;
  var _dimDrag = null; /* {id, bright, writing} · preserve fill mid-drag */

  function parseUpdatedAt(iso) {
    if (!iso) return 0;
    var t = Date.parse(iso);
    return Number.isFinite(t) ? t : 0;
  }

  /* STALE1 (IL-049) · a cache stamp more than 5 min in the future is clock skew or a bad hub stamp: it reads stale (age Infinity),
     never fresh forever. Up to 5 min ahead is normal clock jitter and still reads as age 0 or near it. */
  var STALE_SKEW_MS = 5 * 60 * 1000;
  function ageMs(data) {
    if (!data) return Infinity;
    var t = parseUpdatedAt(data.fetchedAt || data.updatedAt);
    if (!t) return Infinity;
    var age = Date.now() - t;
    return age < -STALE_SKEW_MS ? Infinity : age;   /* STALE1 */
  }

  function qs(name) {
    try {
      var u = new URL(location.href);
      return u.searchParams.get(name);
    } catch (e) {
      return null;
    }
  }

  function isPagesHost() {
    try {
      return /\.github\.io$/i.test(location.hostname || "");
    } catch (e) {
      return false;
    }
  }

  function isLoopbackProxy(url) {
    return /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(String(url || ""));
  }

  /** Optional override: seed proxy URL/token from ?lightsProxy= into localStorage. */
  /** HUBPIN1 · a link can no longer set the hub (?lightsProxy= / ?proxy= are ignored). Only a legacy key seed is kept:
      16+ chars like the server, stripped from the address bar at once. */
  /* SEEDGUARD1 · a legacy ?lightsProxyToken= / ?nestProxyToken= seed is saved ONLY when this screen holds no device key yet, so a crafted link can never replace (unpair) a paired screen's key. The param is still stripped. */
  function noDeviceKey() { var ks = ["wardos-lights-proxy-token", "wardosNestProxyToken", "wardos-private-feed-token"]; try { for (var i = 0; i < ks.length; i++) { if (localStorage.getItem(ks[i])) return false; } return true; } catch (e) { return false; } }
  function ingestProxyFromQuery() {
    try {
      var t = qs("lightsProxyToken") || qs("proxyToken");
      if (t && /^[A-Za-z0-9_-]{16,}$/.test(t) && noDeviceKey()) localStorage.setItem(PROXY_TOKEN_LS_KEY, String(t));
      if (t) { try { var _u = new URL(location.href); ["lightsProxyToken", "proxyToken"].forEach(function (k) { _u.searchParams.delete(k); }); history.replaceState(history.state, "", _u.pathname + _u.search + _u.hash); } catch (e) { /* */ } }
    } catch (e) { /* */ }
  }

  /**
   * LIGHTS6: after live JSON loads, if LS empty and JSON has a public writeProxy
   * (+ token), persist once so later polls keep working even if JSON briefly
   * drops the fields. Never persist loopback on Pages.
   */
  /** HUBPIN1 · the hub address in live data is only saved when it is on the built-in allow-list (HouseHub). */
  function ingestProxyFromLive(data) {
    if (!data || !data.writeProxy) return;
    try { var H = window.HouseHub; if (H && !H.lights()) H.saveLights(String(data.writeProxy)); } catch (e) { /* */ }
  }

  /** HUBPIN1 · built-in hub only (HouseHub allow-list); box previews on 127.0.0.1 may use the local proxy. */
  function proxyBase() {
    ingestProxyFromQuery();
    var H = window.HouseHub;
    if (!H) return "";
    var b = H.lights();
    if (!b && H.okForKey(DEFAULT_PROXY)) b = String(DEFAULT_PROXY).replace(/\/$/, "");
    return b;
  }

  function proxyToken() {
    /* PRIVFEED3 · the key lives in local storage only (a seed link is stored once, then stripped) */
    try {
      var ls = localStorage.getItem(PROXY_TOKEN_LS_KEY);
      if (ls) return ls;
    } catch (e) { /* */ }
    var data = (_liveCache && _liveCache.data) || null;
    if (data && data.writeProxyToken) return String(data.writeProxyToken);
    return "";
  }

  function proxyHeaders() {
    var h = { "Content-Type": "application/json", Accept: "application/json" };
    var t = proxyToken(), H = window.HouseHub;
    if (t && H && H.okForKey(proxyBase())) { /* HUBPIN1 · never send the key off the allow-list */
      h["X-Lights-Proxy-Token"] = t;
      h["Authorization"] = "Bearer " + t;
    }
    return h;
  }

  /* AUDIT1 · no key saved on this screen → no lights requests at all (no probe, no write) */
  /* NOKEY1 · on the live House Face the hub trusts this page by origin — no key, ever. */
  function hasKey() { return !!proxyToken(); } /* PRIVFEED3 · the house origin is not a key any more (server checks the header only) */
  /* HUBPAIR1 · halloween1 said "Ready" for a screen that cannot reach the house. On a Dad screen that is not paired
     (no key, or a key with no valid hub) say Needs pairing; kid boards keep the plain word. */
  function pairNeeded() { try { var P = window.PrivateFeed; return !!(P && typeof P.needsPairing === "function" && P.needsPairing()); } catch (e) { return false; } }
  /* PAIRUI1 · DETAIL LAW: readyWord only runs for a screen that cannot reach the lights (no key, no hub, or the hub refused
     the key), so it never says Ready. Dad screens say Needs pairing; kid boards and forced-offline previews say Not connected. */
  function readyWord(up) { var n = pairNeeded(); return up ? (n ? "NEEDS PAIRING" : "NOT CONNECTED") : (n ? "Needs pairing" : "Not connected"); }
  function noKey(g) { g = g || gate(); return !!(g.live && g.writeSupported && !hasKey()); }
  /* Cloud preview has no Kasa key. The wall and phone still follow the main write path. */
  function previewHost() {
    try {
      var h = String(location.hostname || "");
      return h === "localhost" || h === "127.0.0.1" || h === "0.0.0.0" || h === "[::1]";
    } catch (e) { return false; }
  }

  function canWrite() {
    if (!hasKey()) return false;
    var g = gate();
    var data = g.data;
    /* Forever: status=live + writeSupported + proxy — JSON age must NOT kill taps. */
    var statusLive = !!(data && data.status === "live");
    var ws = !!(g.writeSupported || (data && data.writeSupported));
    return !!(statusLive && ws && _proxyReachable && proxyBase());
  }

  function probeProxy(cb) {
    var base = proxyBase();
    if (!base || !hasKey()) {
      _proxyReachable = false;
      _proxyProbeAt = Date.now();
      if (cb) cb(false);
      notify();
      return;
    }
    // Skip loopback probe on Pages (that IP is the phone/Elo, not Atlas).
    if (isPagesHost() && isLoopbackProxy(base)) {
      _proxyReachable = false;
      _proxyProbeAt = Date.now();
      if (cb) cb(false);
      notify();
      return;
    }
    var url = base + "/health?t=" + Date.now();
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { try { if (ctrl) ctrl.abort(); } catch (e) {} }, 4000);
    fetch(url, {
      cache: "no-store",
      signal: ctrl ? ctrl.signal : undefined,
      headers: proxyHeaders()
    }).then(function (r) {
      return r.json().then(function (j) {
        return { ok: r.ok, j: j };
      }).catch(function () { return { ok: r.ok, j: null }; });
    }).then(function (res) {
      clearTimeout(timer);
      var j = res.j || {};
      _proxyReachable = !!(res.ok && j.ok && (
        j.writeSupported === true ||
        j.lightsWrite === true ||
        j.service === "lights-write-proxy"
      ));
      _proxyProbeAt = Date.now();
      if (cb) cb(_proxyReachable);
      notify();
    }).catch(function () {
      clearTimeout(timer);
      _proxyReachable = false;
      _proxyProbeAt = Date.now();
      if (cb) cb(false);
      notify();
    });
  }

  function clampBright(n) {
    n = Math.round(Number(n) || 0);
    if (n < 0) n = 0;
    if (n > 100) n = 100;
    return n;
  }

  /**
   * Gate for UI labels.
   * LIVE only when status==="live" + fresh-ish roster.
   * NEED TOKEN when status need_token|stage.
   * Never invent LIVE. No DEMO overlays.
   */
  function gate(data) {
    data = data || (_liveCache && _liveCache.data) || null;
    var age = ageMs(data);
    var st = data && data.status;
    if (!data) {
      return {
        kind: "offline",
        live: false,
        needToken: !hasKey() || pairNeeded(), /* HUBPAIR1 · or a key with no hub. HUBPIN1 · a keyed screen whose feeds are down says OFFLINE, never NEED TOKEN */
        label: "OFFLINE",
        writeSupported: false,
        data: null,
        ageMs: Infinity
      };
    }
    if (st === "need_token" || st === "need_creds" || st === "stage") {
      return {
        kind: "need_token",
        live: false,
        needToken: true,
        label: readyWord(false),
        writeSupported: false,
        data: data,
        ageMs: age
      };
    }
    if (st === "live") {
      var ws = !!data.writeSupported;
      var label = "LIVE";
      if (ws && !hasKey()) label = previewHost() ? "LIVE" : "Needs key";
      else if (ws && _proxyReachable === false) label = "LIVE · PROXY OFF";
      else if (ws && _proxyReachable === null) label = "LIVE";
      else if (!ws) label = "LIVE · READ ONLY";
      /* FOREVER FIX: never STALE-disable writes when JSON ages.
         Soft label only if snapshot older than LIVE_FRESH_MS (24h) AND proxy down. */
      if (age > LIVE_FRESH_MS && ws && hasKey() && _proxyReachable === false) {
        label = "STALE · PROXY OFF";
      } else if (age > LIVE_FRESH_MS && !ws) {
        label = "STALE · READ ONLY";
      }
      return {
        kind: "live",
        live: true,
        needToken: false,
        label: label,
        writeSupported: ws,
        data: data,
        ageMs: age
      };
    }
    return {
      kind: "error",
      live: false,
      needToken: false,
      label: (st === "error" ? "ERROR" : "OFFLINE"),
      writeSupported: false,
      data: data,
      ageMs: age
    };
  }

  function rosterFromLive(data) {
    var out = [];
    var list = (data && data.lights) || [];
    if (list.length) {
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].id) out.push(list[i]);
      }
    } else {
      for (var j = 0; j < STARTER.length; j++) {
        out.push({
          id: STARTER[j].id,
          name: STARTER[j].name,
          where: STARTER[j].where,
          kind: STARTER[j].kind,
          on: null,
          brightness: null,
          online: null
        });
      }
    }
    return out;
  }

  function reservedFromLive(data) {
    var r = (data && data.reserved) || [];
    return r.length ? r : [];
  }

  /* Legacy localStorage readers kept as no-ops for API compat — NEVER used as truth. */
  function loadDemo() { return {}; }
  function saveDemo(map) { /* killed · HARD LAW no DEMO */ }

  /**
   * Effective per-light state for UI — LIVE reads only.
   * Optimistic overlay while a write is in flight; never DEMO localStorage.
   */
  function effectiveLights() {
    var g = gate();
    var data = g.data || (_liveCache && _liveCache.data) || null;
    var roster = rosterFromLive(data);
    var reserved = reservedFromLive(data);
    var items = [];
    var liveOk = !!g.live;
    for (var i = 0; i < roster.length; i++) {
      var L = roster[i];
      var id = L.id;
      var opt = _optimistic[id];
      var on = null;
      var brightness = null;
      if (opt && typeof opt.on === "boolean") on = opt.on;
      else if (typeof L.on === "boolean") on = L.on;
      if (opt && typeof opt.brightness === "number") brightness = opt.brightness;
      else if (typeof L.brightness === "number") brightness = L.brightness;
      items.push({
        id: id,
        name: L.name || id,
        where: L.where || "",
        kind: L.kind || "bulb",
        on: on,
        brightness: brightness != null ? clampBright(brightness) : null,
        online: liveOk ? (L.online !== false) : null,
        source: liveOk ? "live" : "offline",
        pending: !!(opt && opt.pending),
        disabled: !canWrite()
      });
    }
    return {
      gate: g,
      lights: items,
      reserved: reserved,
      writeSupported: !!(g.writeSupported),
      proxyReachable: _proxyReachable,
      canWrite: canWrite(),
      source: liveOk ? "live" : (g.needToken ? "need_token" : "offline")
    };
  }

  function applyOptimistic(id, patch) {
    var cur = _optimistic[id] || {};
    var next = {
      on: typeof patch.on === "boolean" ? patch.on : cur.on,
      brightness: typeof patch.brightness === "number" ? clampBright(patch.brightness) : cur.brightness,
      pending: true,
      prev: cur.prev || null
    };
    if (!cur.prev) {
      var eff = effectiveLights();
      for (var i = 0; i < eff.lights.length; i++) {
        if (eff.lights[i].id === id) {
          next.prev = { on: eff.lights[i].on, brightness: eff.lights[i].brightness };
          break;
        }
      }
    }
    _optimistic[id] = next;
  }

  function clearOptimistic(id) {
    if (id) delete _optimistic[id];
    else _optimistic = {};
  }

  function rollbackOptimistic(id) {
    var o = _optimistic[id];
    if (o && o.prev) {
      _optimistic[id] = { on: o.prev.on, brightness: o.prev.brightness, pending: false, prev: null };
      setTimeout(function () { clearOptimistic(id); notify(); }, 50);
    } else {
      clearOptimistic(id);
    }
  }

  function postWrite(body) {
    var base = proxyBase();
    if (!base) {
      return Promise.reject(new Error("PROXY OFF · no lights write proxy URL"));
    }
    var url = base + "/api/lights/set";
    _writeInFlight++;
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () { try { if (ctrl) ctrl.abort(); } catch (e) {} }, 15000);
    return fetch(url, {
      method: "POST",
      cache: "no-store",
      headers: proxyHeaders(),
      body: JSON.stringify(body),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      clearTimeout(timer);
      return r.json().then(function (j) {
        if (!r.ok || !j || !j.ok) {
          var err = new Error((j && j.error) || ("write HTTP " + r.status));
          err.payload = j;
          throw err;
        }
        return j;
      });
    }).finally(function () {
      _writeInFlight = Math.max(0, _writeInFlight - 1);
    });
  }

  function mergeWriteIntoCache(writePayload) {
    if (!writePayload || !writePayload.live) return;
    applyLivePayload(writePayload.live);
  }

  function setLight(id, patch) {
    if (!hasKey()) { notify(); return null; }
    var g = gate();
    if (!(g.live && g.writeSupported)) {
      notify();
      return null;
    }
    if (!canWrite()) {
      probeProxy();
      notify();
      return null;
    }
    applyOptimistic(id, patch || {});
    notify();
    var body = { id: id };
    if (patch && typeof patch.on === "boolean") body.on = patch.on;
    if (patch && typeof patch.brightness === "number") body.brightness = clampBright(patch.brightness);
    postWrite(body).then(function (j) {
      clearOptimistic(id);
      if (j.live) mergeWriteIntoCache(j);
      else fetchLive();
      notify();
    }).catch(function (err) {
      rollbackOptimistic(id);
      notify();
      try { console.warn("[HouseLights] write fail", err && err.message); } catch (e) {}
    });
    return _optimistic[id] || null;
  }

  function setAll(on) {
    if (!hasKey()) { notify(); return; }
    var g = gate();
    if (!(g.live && g.writeSupported) || !canWrite()) {
      probeProxy();
      notify();
      return;
    }
    var eff = effectiveLights();
    for (var i = 0; i < eff.lights.length; i++) {
      applyOptimistic(eff.lights[i].id, { on: !!on });
    }
    notify();
    postWrite(on ? { allOn: true } : { allOff: true }).then(function (j) {
      clearOptimistic();
      if (j.live) mergeWriteIntoCache(j);
      else fetchLive();
      notify();
    }).catch(function () {
      for (var i = 0; i < eff.lights.length; i++) rollbackOptimistic(eff.lights[i].id);
      notify();
    });
  }

  function notify() {
    for (var i = 0; i < _listeners.length; i++) {
      try { _listeners[i](effectiveLights()); } catch (e) { /* */ }
    }
  }

  function onChange(fn) {
    if (typeof fn === "function") _listeners.push(fn);
  }

  function applyLivePayload(data) {
    _liveCache = { at: Date.now(), data: data };
    ingestProxyFromLive(data);
    var g = gate(data);
    /* Clear optimistic once live snapshot catches up (no DEMO seed — HARD LAW). */
    if (g.live && data && Array.isArray(data.lights)) {
      for (var i = 0; i < data.lights.length; i++) {
        var L = data.lights[i];
        if (!L || !L.id || !_optimistic[L.id]) continue;
        var o = _optimistic[L.id];
        if (o.pending) continue;
        var matchOn = (typeof o.on !== "boolean") || o.on === L.on;
        var matchBr = (typeof o.brightness !== "number") || o.brightness === L.brightness;
        if (matchOn && matchBr) clearOptimistic(L.id);
      }
    }
    notify();
    return g;
  }

  /* LIGHTSFAST1: when the write proxy is reachable + keyed, read live state from
   * its warm Kasa session (seconds old) instead of the Pages JSON (minutes old),
   * so polls never snap a just-tapped switch back. Falls back to Pages JSON. */
  function fetchLive(cb) {
    var base = proxyBase();
    if (base && proxyToken() && _proxyReachable && !(isPagesHost() && isLoopbackProxy(base))) {
      var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      var timer = setTimeout(function () { try { if (ctrl) ctrl.abort(); } catch (e) {} }, 4000);
      fetch(base + "/api/lights?t=" + Date.now(), {
        cache: "no-store",
        headers: proxyHeaders(),
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (r) {
        clearTimeout(timer);
        if (!r.ok) throw new Error("proxy lights " + r.status);
        return r.json();
      }).then(function (j) {
        if (!j || j.status !== "live" || !Array.isArray(j.lights) || !j.lights.length) throw new Error("proxy not live");
        if (_writeInFlight > 0) { if (cb) cb(null, gate(), j); return; }
        var g = applyLivePayload(j);
        if (cb) cb(null, g, j);
      }).catch(function () {
        clearTimeout(timer);
        fetchLivePages(cb);
      });
      return;
    }
    fetchLivePages(cb);
  }

  function fetchLivePages(cb) {
    var url = LIVE_URL + (LIVE_URL.indexOf("?") >= 0 ? "&" : "?") + "t=" + Date.now();
    fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("live json " + r.status);
      return r.json();
    }).then(function (j) {
      var g = applyLivePayload(j);
      if (cb) cb(null, g, j);
    }).catch(function (err) {
      if (!_liveCache) {
        applyLivePayload({
          status: "need_token",
          fetchedAt: null,
          source: "kasa-pending",
          writeSupported: false,
          lights: STARTER.map(function (s) {
            return {
              id: s.id, name: s.name, where: s.where, kind: s.kind,
              on: null, brightness: null, online: null
            };
          }),
          reserved: [],
          error: "Offline"
        });
      }
      if (cb) cb(err || new Error("live fetch fail"), gate(), null);
    });
  }

  var _pollTimer = null;
  function startPolling() {
    ingestProxyFromQuery();
    fetchLive(function () { probeProxy(); });
    probeProxy();
    if (_pollTimer) return;
    _pollTimer = setInterval(function () {
      fetchLive();
      if (!_proxyProbeAt || Date.now() - _proxyProbeAt > 30000) probeProxy();
    }, LIVE_POLL_MS);
  }

  function countOn(items) {
    var n = 0;
    for (var i = 0; i < items.length; i++) if (items[i].on) n++;
    return n;
  }

  function paintChip(el) {
    if (!el) return;
    var eff = effectiveLights();
    var g = eff.gate;
    var n = eff.lights.length;
    var onN = countOn(eff.lights);
    var hdr = el.classList.contains("lights-hdr") || el.classList.contains("sensi-hdr") || el.classList.contains("nest-hdr");
    el.classList.add("lights-chip");
    el.classList.toggle("is-live", !!g.live);
    el.classList.toggle("is-need", g.kind === "need_token" || !!g.needToken);
    el.setAttribute("href", el.getAttribute("href") || "sheet-lights.html");
    var status = g.label;
    if (hdr) {
      var ico = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.7c.6.5 1 1.2 1.1 2H14.4c.1-.8.5-1.5 1.1-2A6 6 0 0 0 12 3z"/></svg>';
      var big = n ? String(n) : "";
      var unit = n ? "pads" : "";
      var quiet = g.needToken ? "Kasa" : (onN ? (onN + " on") : "all off");
      el.innerHTML =
        '<div class="lights-hdr-ico nest-hdr-ico" aria-hidden="true">' + ico + "</div>"
        + '<div class="lights-hdr-text nest-hdr-text">'
        + '<div class="lights-hdr-kicker nest-hdr-kicker">Lights</div>'
        + '<div class="lights-hdr-line nest-hdr-line">'
        + '<span class="lights-hdr-main nest-hdr-main">' + big + "</span>"
        + '<span class="sensi-hdr-set">' + unit + "</span>"
        + '<span class="lights-hdr-mode nest-hdr-mode">' + quiet + "</span>"
        + "</div>"
        + '<div class="lights-hdr-sub nest-hdr-sub"><i class="hdr-live-dot" aria-hidden="true"></i>' + status + "</div>"
        + "</div>";
      return;
    }
    el.innerHTML =
      '<div class="lights-chip-ico" aria-hidden="true">💡</div>'
      + '<div class="lights-chip-text">'
      + '<div class="lights-chip-kicker">Lights · house</div>'
      + '<div class="lights-chip-line">'
      + '<span class="lights-chip-temp">' + n + "</span>"
      + '<span class="lights-chip-set">' + (onN ? onN + " on" : "off") + "</span>"
      + "</div>"
      + '<div class="lights-chip-sub">' + status + "</div>"
      + "</div>";
  }

  function mountChip(selector) {
    var el = typeof selector === "string" ? document.querySelector(selector) : selector;
    if (!el) return;
    paintChip(el);
    onChange(function () { paintChip(el); });
    startPolling();
  }


  var DOOR_GARAGE_STUBS = [
    { id: "garage-door", name: "Garage", where: "Door open / close" },
    { id: "door-pads", name: "Door pads", where: "Lock / unlock · codes" }
  ];

  function paintNeedConnectStubs(doc) {
    doc = doc || document;
    var grid = doc.getElementById("lights-stub-grid");
    if (!grid) return;
    var eff = effectiveLights();
    var names = [];
    var extra = 0;
    for (var i = 0; i < DOOR_GARAGE_STUBS.length; i++) {
      var stubName = String(DOOR_GARAGE_STUBS[i].name || "").trim();
      if (stubName) names.push(stubName);
      else extra++;
    }
    var reserved = (eff && eff.reserved) || [];
    for (var r = 0; r < reserved.length; r++) {
      var reservedName = String(reserved[r].name || "").trim();
      if (!reservedName || /not connected/i.test(reservedName)) extra++;
      else names.push(reservedName);
    }
    if (!names.length && !extra) {
      grid.innerHTML = "";
      return;
    }
    var shown = names.slice(0, 3);
    var more = extra + Math.max(0, names.length - shown.length);
    var text = "Not connected yet";
    if (shown.length) text += ": " + shown.join(", ");
    if (more) text += (shown.length ? ", +" + more : ": +" + more);
    grid.innerHTML =
      '<article class="light-pad cmd-panel is-pending is-need-connect" data-unconnected-summary="1">'
      + '<div class="light-pad-src">' + escapeHtml(text) + "</div>"
      + "</article>";
  }

  /** Paint Google Home secondary Lights tile + optional pad row. */
  function paintPads(doc) {
    doc = doc || document;
    var eff = effectiveLights();
    var g = eff.gate;
    var meta = doc.getElementById("lights-zone-meta") || doc.querySelector(".sec-zone .zone-meta");
    if (meta && meta.closest && meta.closest(".sec-zone")) {
      meta.textContent = canWrite()
        ? ("Lights LIVE · " + eff.lights.length + " pads · write armed")
        : (g.live
          ? ("Lights LIVE · " + eff.lights.length + " pads · " + (noKey(g) ? "NEEDS PAIRING" : g.writeSupported ? "PROXY OFF" : "READ ONLY"))
          : (g.needToken
            ? ("Lights · needs pairing · controls dark")
            : ("Lights · " + g.label + " · controls dark")));
    }
    var sub = doc.getElementById("lights-ctrl-sub");
    if (sub) {
      var names = eff.lights.map(function (L) { return L.name; }).join(" · ");
      sub.textContent = names || "Dining Room · Harris's Room · Kitchen";
    }
    var pill = doc.getElementById("lights-ctrl-pill");
    if (pill) {
      var needsKey = noKey(g);
      pill.textContent = (previewHost() && g.live) ? "LIVE" : (needsKey ? "Needs key" : g.label);
      pill.classList.toggle("on", !!g.live && !needsKey);
      pill.classList.add("cmd-pill");
      pill.classList.toggle("cmd-pill--live", !!g.live && !needsKey);
      pill.classList.toggle("cmd-pill--need", !!(needsKey || g.needToken || g.kind === "need_token"));
      pill.classList.toggle("cmd-pill--off", !g.live && !needsKey && !(g.needToken || g.kind === "need_token"));
    }
    var allOn = doc.getElementById("lights-all-on");
    var allOff = doc.getElementById("lights-all-off");
    var armed = canWrite();
    var offline = doc.body && doc.body.classList.contains("lights-offline");
    function armBtn(btn) {
      if (!btn) return;
      btn.disabled = offline ? false : !armed;
      btn.style.setProperty("pointer-events", "auto", "important");
      btn.style.opacity = "1";
      btn.style.cursor = "pointer";
    }
    armBtn(allOn);
    armBtn(allOff);
    var grid = doc.getElementById("lights-pad-grid");
    if (grid) {
      var html = "";
      for (var i = 0; i < eff.lights.length; i++) {
        var L = eff.lights[i];
        var onCls = L.on ? " is-on" : "";
        var dim = L.kind === "dimmer";
        var rockerCls = L.on ? " is-on" : " is-off";
        var armedPad = canWrite();
        var rockerDis = armedPad ? "" : " is-disabled";
        html +=
          '<article class="light-pad cmd-panel' + onCls + '" data-light-id="' + L.id + '">'
          + '<div class="light-pad-top">'
          + '<div class="light-pad-ico" aria-hidden="true"><svg viewBox="0 0 32 32" width="64" height="64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 6a7 7 0 0 1 4 12c-1 1-1.5 2-1.5 4h-5c0-2-.5-3-1.5-4A7 7 0 0 1 16 6z"/><path d="M13 26h6"/></svg></div>'
          + '<div><div class="light-pad-name">' + escapeHtml(L.name) + "</div>"
          + (function () {
              var whereTxt = String(L.where || "").replace(/\s+/g, " ").trim();
              var nameTxt = String(L.name || "").replace(/\s+/g, " ").trim();
              if (!whereTxt || whereTxt.toLowerCase() === nameTxt.toLowerCase()) return "";
              return '<div class="light-pad-where">' + escapeHtml(whereTxt) + "</div>";
            })()
          + "</div>"
          + '<div class="light-pad-state">' + (L.on ? "ON" : "OFF") + "</div>"
          + "</div>"
          + '<div class="light-pad-actions">'
          + '<button type="button" class="cmd-rocker' + rockerCls + rockerDis + '" data-act="toggle" data-id="' + L.id + '"'
          + (armedPad ? "" : " disabled")
          + ' aria-label="' + escapeHtml(L.name) + ' ' + (L.on ? "on" : "off") + '">'
          + '<span class="cmd-rocker-knob" aria-hidden="true"></span></button>'
          + (dim
            ? '<input class="light-bright" type="range" min="1" max="100" value="' + clampBright(L.brightness || 100) + '" data-id="' + L.id + '" aria-label="Brightness"' + (armedPad ? "" : " disabled") + ' />'
            : "")
          + "</div>"
          + '<div class="light-pad-src">' + ((previewHost() && g.live) ? "LIVE" : (noKey(g) ? "Needs key" : hubSrcLabel(eff, g))) + "</div>"
          + "</article>";
      }
      grid.innerHTML = html;
      bindPadHandlers(grid);
    }
    paintNeedConnectStubs(doc);
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function bindPadHandlers(grid) {
    if (!grid || grid.getAttribute("data-lights-bound") === "1") {
      /* re-bind each paint — clear flag first */
    }
    grid.setAttribute("data-lights-bound", "1");
    grid.onclick = function (ev) {
      var t = ev.target;
      if (!t) return;
      if (t.classList && t.classList.contains("cmd-rocker-knob") && t.parentElement) t = t.parentElement;
      if (!t.getAttribute) return;
      var act = t.getAttribute("data-act");
      var id = t.getAttribute("data-id");
      if (!act || !id) return;
      try { if (global.HouseSfx && HouseSfx.tap) HouseSfx.tap(); } catch (e) {}
      if (act === "on") setLight(id, { on: true });
      else if (act === "off") setLight(id, { on: false });
      else if (act === "toggle") {
        var wasOn = t.classList && t.classList.contains("is-on");
        setLight(id, { on: !wasOn });
      }
      var d0 = grid.ownerDocument || document;
      paintPads(d0); paintHubPanel(d0);
    };
    grid.onchange = function (ev) {
      var t = ev.target;
      if (!t || !t.classList || !t.classList.contains("light-bright")) return;
      var id = t.getAttribute("data-id");
      if (!id) return;
      setLight(id, { on: true, brightness: clampBright(t.value) });
      var d1 = grid.ownerDocument || document;
      paintPads(d1); paintHubPanel(d1);
    };
  }

  function wireAllButtons(doc) {
    doc = doc || document;
    function tap() {
      try { if (global.HouseSfx && HouseSfx.tap) HouseSfx.tap(); } catch (e) {}
    }
    var onB = doc.getElementById("lights-all-on");
    var offB = doc.getElementById("lights-all-off");
    function offlineTap(ev) {
      if (!doc.body || !doc.body.classList.contains("lights-offline")) return false;
      if (ev) { ev.preventDefault(); ev.stopPropagation(); }
      var say = doc.getElementById("lights-offline-say");
      if (say) {
        say.textContent = "Lights are offline";
        say.classList.add("is-on");
        say.hidden = false;
      }
      return true;
    }
    if (onB && !onB._lightsWired) {
      onB._lightsWired = true;
      onB.addEventListener("click", function (ev) {
        if (offlineTap(ev)) return;
        tap(); setAll(true); paintPads(doc); paintHubPanel(doc); paintChip(doc.getElementById("index-lights-chip"));
      });
    }
    if (offB && !offB._lightsWired) {
      offB._lightsWired = true;
      offB.addEventListener("click", function (ev) {
        if (offlineTap(ev)) return;
        tap(); setAll(false); paintPads(doc); paintHubPanel(doc); paintChip(doc.getElementById("index-lights-chip"));
      });
    }
  }



  function hubSrcLabel(eff, g) {
    g = g || (eff && eff.gate) || gate();
    if (canWrite()) return "LIVE";
    if (noKey(g)) return "Needs key";
    if (g.live && g.writeSupported && _proxyReachable === false) return "LIVE · PROXY OFF";
    if (g.live && g.writeSupported) return "LIVE · PROXY";
    if (g.live) return "LIVE · READ ONLY";
    if (g.needToken) return readyWord(false);
    return g.label || "OFFLINE";
  }

  function hubHonesty(g) {
    g = g || gate();
    if (canWrite()) return "LIVE";
    if (noKey(g)) return readyWord(true);
    if (g.live && g.writeSupported && _proxyReachable === false) return "PROXY OFF";
    if (g.live && g.writeSupported) return "LIVE";
    if (g.live) return "READ ONLY";
    if (g.needToken) return readyWord(false);
    return g.label || "OFFLINE";
  }

  /** Hub command-deck roster · 3 LIVE (LIGHTS6 write) + 6 OFF · wait stubs (honest · never DEMO). */
  var HUB_DECK = [
    { id: "dining-room", short: "Dining", name: "Dining Room", live: true },
    { id: "harris-room", short: "Harris", name: "Harris's Room", live: true },
    { id: "kitchen", short: "Kitchen", name: "Kitchen", live: true },
    { id: "dads-room", short: "Dad", name: "Dad's Room", live: false },
    { id: "ainsley-room", short: "Ainsley", name: "Ainsley's Room", live: false },
    { id: "hayes-room", short: "Hayes", name: "Hayes' Room", live: false },
    { id: "living-room", short: "Living", name: "Living Room", live: false },
    { id: "family-room", short: "Family", name: "Family Room", live: false },
    { id: "basement", short: "Basement", name: "Basement", live: false }
  ];

  var HUB_SHORT_NAMES = {
    "dining-room": "Dining",
    "harris-room": "Harris",
    "kitchen": "Kitchen",
    "dads-room": "Dad",
    "ainsley-room": "Ainsley",
    "hayes-room": "Hayes",
    "living-room": "Living",
    "family-room": "Family",
    "basement": "Basement"
  };

  function shortHubName(L) {
    if (!L) return "";
    if (HUB_SHORT_NAMES[L.id]) return HUB_SHORT_NAMES[L.id];
    var n = String(L.name || L.id || "");
    n = n.replace(/\u2019s Room$/i, "").replace(/'s Room$/i, "").replace(/ Room$/i, "");
    return n || L.id;
  }

  /** Hub-only deck: LIVE Kasa rows + honest OFF · wait stubs (not in write path). */
  function hubDeckLights() {
    var eff = effectiveLights();
    var byId = {};
    for (var i = 0; i < eff.lights.length; i++) byId[eff.lights[i].id] = eff.lights[i];
    var out = [];
    for (var j = 0; j < HUB_DECK.length; j++) {
      var slot = HUB_DECK[j];
      if (slot.live && byId[slot.id]) {
        var L = byId[slot.id];
        out.push({
          id: L.id,
          name: L.name || slot.name,
          short: slot.short,
          kind: L.kind || "dimmer",
          on: L.on,
          brightness: L.brightness,
          live: true,
          needConnect: false,
          disabled: !canWrite()
        });
      } else if (slot.live) {
        out.push({
          id: slot.id,
          name: slot.name,
          short: slot.short,
          kind: "dimmer",
          on: null,
          brightness: null,
          live: true,
          needConnect: false,
          disabled: true,
          offline: true
        });
      } else {
        out.push({
          id: slot.id,
          name: slot.name,
          short: slot.short,
          kind: "stub",
          on: null,
          brightness: null,
          live: false,
          needConnect: true,
          disabled: true
        });
      }
    }
    return { gate: eff.gate, lights: out, canWrite: canWrite() };
  }

  function hubPairStyle(doc) {
    if (doc.getElementById("pairui1-lights")) return;
    var st = doc.createElement("style");
    st.id = "pairui1-lights";
    st.textContent =
      "#hub-lights-panel[data-pair-need] .hub-lights-bulk,#hub-lights-panel[data-pair-need] .hub-lights-more,#hub-lights-panel[data-pair-need] .hub-lights-sub{display:none!important}" +
      "#hub-lights-panel[data-pair-need] .hub-lights-grid{display:flex!important;align-items:center;justify-content:flex-start;min-height:0}" +
      /* PAIRUI1b · the pill is the accepted camera rest pill (tokens-hub-cams.css .hub-cam-rest-pill): same fill, border,
         glow and word; phone uses the cam row's tight size, desk the full size */
      ".hub-lights-pairword{display:inline-flex;align-items:center;gap:8px;padding:8px 18px;border-radius:999px;white-space:nowrap;" +
      "background:rgba(28,18,8,.82)!important;border:1.5px solid #e8a33d;box-shadow:0 0 14px rgba(232,163,61,.45),inset 0 0 8px rgba(232,163,61,.18)!important;" +
      "font-weight:400!important;font-size:16px;animation:pairui1Fade .6s ease-out both}" +
      /* CAMREST4 · same build as the cam rest pill: the pill box is weight 400 (as .hub-cam-rest-pill), the word inside
         is the rest word (.hub-cam-rest-word: Inter Display 500, 16px, warm) */
      ".hub-lights-pairword .hub-lights-pairword-word{font-family:'Inter Display','Inter',system-ui,sans-serif;font-weight:500;font-size:16px;letter-spacing:.02em;line-height:1.2;color:#ffe2b0}" +
      ".hub-lights-pairword i{flex:none;width:6px;height:6px;border-radius:50%;background:#e8a33d;display:inline-block;animation:pairui1Pulse 2.4s ease-in-out infinite}" +
      "@keyframes pairui1Fade{from{opacity:0}to{opacity:1}}" +
      "@keyframes pairui1Pulse{0%,100%{opacity:.5}50%{opacity:1}}" +
      "@media (max-width:600px){.hub-lights-pairword{padding:5px 10px;gap:5px;font-size:14px}.hub-lights-pairword .hub-lights-pairword-word{font-size:14px;letter-spacing:.01em}}" +
      /* PAIRUI1b · desk: the unpaired panel collapses to one compact LIGHTS row sized to the pill, no empty dark box */
      "@media (min-width:601px){" +
      "html body .panel.panel.panel.panel #hub-lights-panel[data-pair-need]{height:auto!important;min-height:0!important;max-height:none!important;aspect-ratio:auto!important;" +
      "flex:none!important;flex-direction:row!important;flex-wrap:nowrap!important;align-items:center!important;align-self:flex-start!important;justify-content:flex-start!important;gap:12px!important;width:auto!important;max-width:100%!important;padding:10px 14px!important}" +
      "html body .panel.panel.panel.panel #hub-lights-panel[data-pair-need] .hub-lights-head{margin:0!important;flex:none!important}" +
      "html body .panel.panel.panel.panel #hub-lights-panel[data-pair-need] .hub-lights-grid{height:auto!important;min-height:0!important;flex:none!important;margin:0!important;padding:0!important;width:auto!important}}" +
      "@media (prefers-reduced-motion: reduce){.hub-lights-pairword{animation:none}.hub-lights-pairword i{animation:none;opacity:1}}";
    (doc.head || doc.documentElement).appendChild(st);
  }
  function hubPairHideBits(panel, on) {
    /* inline !important: the hub fit layer pins these with !important rules of its own */
    var bits = panel.querySelectorAll(".hub-lights-bulk,.hub-lights-more,.hub-lights-sub");
    for (var i = 0; i < bits.length; i++) {
      if (on) bits[i].style.setProperty("display", "none", "important");
      else bits[i].style.removeProperty("display");
    }
  }
  function hubPairStrip(doc, panel, grid) {
    var onHub = /sheet-index\.html$/.test(((doc.defaultView || window).location.pathname) || "");
    if (onHub) {
      panel.removeAttribute("data-pair-need");
      return false;
    }
    var need = pairNeeded() && !canWrite();
    if (!need) {
      if (panel.hasAttribute("data-pair-need")) { panel.removeAttribute("data-pair-need"); hubPairHideBits(panel, false); }
      return false;
    }
    hubPairStyle(doc);
    panel.setAttribute("data-pair-need", "");
    hubPairHideBits(panel, true);
    if (!grid.querySelector(".hub-lights-pairword")) {
      grid.innerHTML = '<span class="hub-lights-pairword" role="status" data-pair-word=""><i aria-hidden="true"></i><span class="hub-lights-pairword-word">Needs pairing</span></span>';
    }
    return true;
  }

  function paintHubPanel(doc) {
    doc = doc || document;
    var panel = doc.getElementById("hub-lights-panel");
    if (!panel) return;
    /* The wall does not paint the lights bar. The Lights launch button opens the sheet. */
    var paired = false;
    try { paired = !!(window.PrivateFeed && PrivateFeed.pairState && PrivateFeed.pairState() === "paired"); } catch (ePair) {}
    if (/sheet-index\.html$/.test((doc.defaultView || window).location.pathname || "")) {
      panel.hidden = true;
      return;
    }
    void paired;
    panel.hidden = false;
    if (_dimDrag) return; /* don't wipe mid-drag fill */
    var deck = hubDeckLights();
    var g = deck.gate;
    panel.classList.toggle("is-live", !!g.live);
    panel.classList.toggle("is-need", !!(g.needToken || g.kind === "need_token"));
    panel.classList.toggle("is-demo-write", false);
    panel.classList.toggle("is-proxy-off", !!(g.live && g.writeSupported && !canWrite()));
    panel.classList.toggle("is-disabled", !canWrite());
    panel.classList.add("hub-lights--deck9");

    var pill = doc.getElementById("hub-lights-pill");
    if (pill) {
      pill.textContent = hubHonesty(g);
      pill.classList.toggle("on", !!g.live);
      pill.classList.toggle("off", !g.live);
    }
    var sub = doc.getElementById("hub-lights-sub");
    if (sub) {
      sub.textContent = canWrite()
        ? "3 LIVE · 6 OFF · wait"
        : (noKey(g)
          ? readyWord(true)
          : g.live && g.writeSupported
          ? "PROXY OFF · write proxy unreachable (check tunnel)"
          : (g.live
            ? "LIVE read · write not armed"
            : (g.needToken ? readyWord(false) : ((g.label || "OFFLINE") + " · controls dark"))));
    }

    var grid = doc.getElementById("hub-lights-grid");
    if (!grid) return;
    grid.classList.add("hub-lights-grid--deck9");
    /* PAIRUI1 · an unpaired Dad screen shows one plain "Needs pairing" word in the strip: no ghosted switches, no
       ALL OFF button that cannot work. Kid boards and paired screens keep the normal strip. */
    if (hubPairStrip(doc, panel, grid)) return;
    var html = "";
    for (var i = 0; i < deck.lights.length; i++) {
      var L = deck.lights[i];
      var hubName = L.short || shortHubName(L);
      if (L.needConnect) {
        html +=
          '<article class="hub-sw is-stub is-need-connect is-off hub-sw--stub" data-light-id="' + L.id + '" data-need-connect="1">'
          + '<div class="hub-sw-main">'
          + '<div class="hub-sw-text">'
          + '<div class="hub-sw-name">' + escapeHtml(hubName) + "</div>"
          + '<div class="hub-sw-meta">OFF · wait</div>'
          + "</div>"
          + '<span class="hub-sw-stub-pill" title="Not connected yet">OFF · wait</span>'
          + "</div>"
          + "</article>";
        continue;
      }
      var onCls = L.on ? " is-on" : " is-off";
      if (L.on == null) onCls = " is-off is-unknown";
      var dim = (L.kind === "dimmer" || L.kind === "switch/dimmer");
      var bright = L.brightness != null ? clampBright(L.brightness) : (L.on ? 100 : 0);
      /* Mid-drag: keep the fill the user is holding, not a stale poll. */
      if (_dimDrag && _dimDrag.id === L.id && typeof _dimDrag.bright === "number") {
        bright = clampBright(_dimDrag.bright);
      }
      var meta = L.on == null ? "" : (L.on ? "ON" : "OFF");
      var writable = canWrite() && !L.disabled;
      var dimCls = dim ? " hub-sw--dim" : " hub-sw--toggle";
      html +=
        '<article class="hub-sw hub-sw--live' + dimCls + onCls + '" data-light-id="' + L.id + '">'
        + '<div class="hub-sw-main">'
        + '<div class="hub-sw-text">'
        + '<div class="hub-sw-name">' + escapeHtml(hubName) + "</div>"
        + '<div class="hub-sw-meta">' + meta + "</div>"
        + "</div>";
      if (dim) {
        /* Premium fill · tap rocker = on/off · drag track = brightness. Stubs never get this. */
        var fillPct = L.on ? bright : 0;
        var showPct = (L.on == null) ? "" : (bright + "%") /* PRIVFEED3 · unknown state shows nothing, not a dash */;
        html +=
          '<div class="hub-sw-dim' + (writable ? "" : " is-disabled") + '" data-id="' + L.id + '">'
          + '<div class="hub-sw-track" role="slider" tabindex="' + (writable ? "0" : "-1") + '"'
          + ' aria-valuemin="1" aria-valuemax="100" aria-valuenow="' + bright + '"'
          + ' aria-label="' + escapeHtml(L.name) + ' brightness"'
          + ' data-id="' + L.id + '"' + (writable ? "" : " aria-disabled=\"true\"") + '>'
          + '<div class="hub-sw-fill" style="width:' + fillPct + '%" aria-hidden="true"></div>'
          + '<div class="hub-sw-thumb" style="left:' + fillPct + '%" aria-hidden="true"></div>'
          + "</div>"
          + '<span class="hub-sw-pct" data-pct-for="' + L.id + '">' + showPct + "</span>"
          + "</div>";
      }
      html +=
        '<button type="button" class="hub-sw-rocker' + onCls + (writable ? "" : " is-disabled") + '" data-act="toggle" data-id="'
        + L.id + '" aria-pressed="' + (L.on ? "true" : "false") + '" aria-label="'
        + escapeHtml(L.name) + ' power"' + (writable ? "" : " disabled") + '>'
        + '<span class="hub-sw-rocker-on">ON</span>'
        + '<span class="hub-sw-rocker-knob" aria-hidden="true"></span>'
        + '<span class="hub-sw-rocker-off">OFF</span>'
        + "</button>"
        + "</div>"
        + "</article>";
    }
    grid.innerHTML = html;
    bindHubHandlers(panel);
  }

  function brightFromPointer(track, clientX) {
    if (!track) return 50;
    var rect = track.getBoundingClientRect();
    var w = rect.width || 1;
    var x = clientX - rect.left;
    var pct = Math.round((x / w) * 100);
    return clampBright(Math.max(1, pct)); /* HS220 native 1–100 */
  }

  function paintDimVisual(panel, id, bright, on) {
    if (!panel || !id) return;
    bright = clampBright(bright);
    var fillPct = on === false ? 0 : bright;
    var track = panel.querySelector('.hub-sw-track[data-id="' + id + '"]');
    if (track) {
      track.setAttribute("aria-valuenow", String(bright));
      var fill = track.querySelector(".hub-sw-fill");
      var thumb = track.querySelector(".hub-sw-thumb");
      if (fill) fill.style.width = fillPct + "%";
      if (thumb) thumb.style.left = fillPct + "%";
    }
    var pct = panel.querySelector('[data-pct-for="' + id + '"]');
    if (pct) pct.textContent = bright + "%";
    var art = panel.querySelector('.hub-sw[data-light-id="' + id + '"]');
    if (art && on !== undefined && on !== null) {
      art.classList.toggle("is-on", !!on);
      art.classList.toggle("is-off", !on);
    }
  }

  function commitDim(id, bright, panel) {
    bright = clampBright(Math.max(1, bright));
    _dimDrag = null;
    setLight(id, { on: true, brightness: bright });
    paintHubPanel(panel.ownerDocument || document);
    paintPads(panel.ownerDocument || document);
    paintChip((panel.ownerDocument || document).getElementById("index-lights-chip"));
  }

  function bindHubHandlers(panel) {
    if (!panel) return;
    panel.setAttribute("data-hub-lights-bound", "1");
    panel.onclick = function (ev) {
      var t = ev.target;
      if (!t) return;
      /* Ignore clicks that originated on the dim track (pointer handlers own those). */
      if (t.closest && t.closest(".hub-sw-track, .hub-sw-dim")) return;
      var btn = t.closest ? t.closest("[data-act]") : null;
      if (!btn) {
        while (t && t !== panel && !(t.getAttribute && t.getAttribute("data-act"))) t = t.parentNode;
        btn = (t && t.getAttribute && t.getAttribute("data-act")) ? t : null;
      }
      if (!btn) return;
      var act = btn.getAttribute("data-act");
      var id = btn.getAttribute("data-id");
      if (!act || !id) return;
      if (btn.classList && (btn.classList.contains("is-stub") || btn.getAttribute("data-need-connect"))) return;
      if (btn.closest && btn.closest("[data-need-connect]")) return;
      if (!canWrite()) { probeProxy(); return; }
      ev.preventDefault();
      try { if (global.HouseSfx && HouseSfx.tap) HouseSfx.tap(); } catch (e) {}
      if (act === "toggle") {
        var eff = effectiveLights();
        var cur = false;
        for (var i = 0; i < eff.lights.length; i++) {
          if (eff.lights[i].id === id) { cur = !!eff.lights[i].on; break; }
        }
        setLight(id, { on: !cur });
      } else if (act === "on") {
        setLight(id, { on: true });
      } else if (act === "off") {
        setLight(id, { on: false });
      }
      paintHubPanel(panel.ownerDocument || document);
      paintPads(panel.ownerDocument || document);
      paintChip((panel.ownerDocument || document).getElementById("index-lights-chip"));
    };

    /* LIGHTDIM1 · premium fill drag (pointer) · write on release · optimistic mid-drag */
    panel.onpointerdown = function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      var track = t.closest(".hub-sw-track");
      if (!track || track.getAttribute("aria-disabled") === "true") return;
      var id = track.getAttribute("data-id");
      if (!id) return;
      if (!canWrite()) { probeProxy(); return; }
      ev.preventDefault();
      ev.stopPropagation();
      try { track.setPointerCapture(ev.pointerId); } catch (e) {}
      var bright = brightFromPointer(track, ev.clientX);
      _dimDrag = { id: id, bright: bright, pointerId: ev.pointerId };
      paintDimVisual(panel, id, bright, true);
      applyOptimistic(id, { on: true, brightness: bright });
    };
    panel.onpointermove = function (ev) {
      if (!_dimDrag || _dimDrag.pointerId !== ev.pointerId) return;
      var track = panel.querySelector('.hub-sw-track[data-id="' + _dimDrag.id + '"]');
      if (!track) return;
      ev.preventDefault();
      var bright = brightFromPointer(track, ev.clientX);
      _dimDrag.bright = bright;
      paintDimVisual(panel, _dimDrag.id, bright, true);
      applyOptimistic(_dimDrag.id, { on: true, brightness: bright });
    };
    function endDimPointer(ev) {
      if (!_dimDrag || (ev && _dimDrag.pointerId !== ev.pointerId)) return;
      var id = _dimDrag.id;
      var bright = _dimDrag.bright;
      try { if (global.HouseSfx && HouseSfx.tap) HouseSfx.tap(); } catch (e) {}
      commitDim(id, bright, panel);
    }
    panel.onpointerup = endDimPointer;
    panel.onpointercancel = function (ev) {
      if (!_dimDrag || _dimDrag.pointerId !== ev.pointerId) return;
      var id = _dimDrag.id;
      _dimDrag = null;
      rollbackOptimistic(id);
      paintHubPanel(panel.ownerDocument || document);
    };

    /* Keyboard on focused track · arrows nudge 5% */
    panel.onkeydown = function (ev) {
      var t = ev.target;
      if (!t || !t.classList || !t.classList.contains("hub-sw-track")) return;
      var id = t.getAttribute("data-id");
      if (!id || !canWrite()) return;
      var cur = Number(t.getAttribute("aria-valuenow") || 50);
      var next = cur;
      if (ev.key === "ArrowRight" || ev.key === "ArrowUp") next = cur + 5;
      else if (ev.key === "ArrowLeft" || ev.key === "ArrowDown") next = cur - 5;
      else if (ev.key === "Home") next = 1;
      else if (ev.key === "End") next = 100;
      else return;
      ev.preventDefault();
      next = clampBright(Math.max(1, next));
      paintDimVisual(panel, id, next, true);
      commitDim(id, next, panel);
    };

    /* Legacy range fallback (sheet-lights / older markup) */
    panel.oninput = function (ev) {
      var t = ev.target;
      if (!t || !t.classList || !t.classList.contains("hub-sw-bright")) return;
      var id = t.getAttribute("data-id");
      if (!id) return;
      var v = clampBright(t.value);
      var pct = panel.querySelector('[data-pct-for="' + id + '"]');
      if (pct) pct.textContent = v + "%";
    };
    panel.onchange = function (ev) {
      var t = ev.target;
      if (!t || !t.classList || !t.classList.contains("hub-sw-bright")) return;
      var id = t.getAttribute("data-id");
      if (!id) return;
      if (!canWrite()) { probeProxy(); return; }
      try { if (global.HouseSfx && HouseSfx.tap) HouseSfx.tap(); } catch (e) {}
      setLight(id, { on: true, brightness: clampBright(t.value) });
      paintHubPanel(panel.ownerDocument || document);
      paintPads(panel.ownerDocument || document);
      paintChip((panel.ownerDocument || document).getElementById("index-lights-chip"));
    };
  }

  function mountHubPanel(selector) {
    var doc = document;
    var panel = typeof selector === "string" ? doc.querySelector(selector) : selector;
    if (!panel) panel = doc.getElementById("hub-lights-panel");
    if (!panel) return null;
    wireAllButtons(doc);
    onChange(function () { paintHubPanel(doc); });
    startPolling();
    paintHubPanel(doc);
    return panel;
  }

  /** Kid-board room pad only (hub = full roster). One LIVE badge max · no shortcut fluff. */
  function paintKidPad(host, lightId, doc) {
    doc = doc || document;
    host = typeof host === "string" ? doc.querySelector(host) : host;
    if (!host || !lightId) return;
    var eff = effectiveLights();
    var g = eff.gate;
    var L = null;
    for (var i = 0; i < eff.lights.length; i++) {
      if (eff.lights[i].id === lightId) { L = eff.lights[i]; break; }
    }
    if (!g.live || !L) {
      host.hidden = true;
      host.innerHTML = "";
      return;
    }
    host.hidden = false;
    var onCls = L.on ? " is-on" : "";
    var dim = (L.kind === "dimmer" || L.kind === "switch/dimmer");
    var rockerCls = L.on ? " is-on" : " is-off";
    var armedPad = canWrite();
    var rockerDis = armedPad ? "" : " is-disabled";
    /* One honesty pill only — green LIVE when live, else NEED/OFF. Never double LIVE. */
    var pillCls = "light-pad-state cmd-pill";
    var pillTxt = "OFFLINE";
    if (g.live) { pillCls += " cmd-pill--live"; pillTxt = "LIVE"; }
    else if (g.needToken || g.kind === "need_token") { pillCls += " cmd-pill--need"; pillTxt = "Not connected"; } /* PAIRUI1b · kid boards never ask for pairing; the hub keeps its pairing word */
    else { pillCls += " cmd-pill--off"; pillTxt = hubHonesty(g) || "OFF"; }
    host.innerHTML =
      '<article class="light-pad cmd-panel kid-light-pad' + onCls + '" data-light-id="' + L.id + '">'
      + '<div class="light-pad-top">'
      + '<div class="light-pad-ico" aria-hidden="true">💡</div>'
      + '<div class="light-pad-name">' + escapeHtml(L.name) + "</div>"
      + '<div class="' + pillCls + '">' + escapeHtml(pillTxt) + "</div>"
      + "</div>"
      + '<div class="light-pad-actions">'
      + '<button type="button" class="cmd-rocker' + rockerCls + rockerDis + '" data-act="toggle" data-id="' + L.id + '"'
      + (armedPad ? "" : " disabled")
      + ' aria-label="' + escapeHtml(L.name) + ' ' + (L.on ? "on" : "off") + '">'
      + '<span class="cmd-rocker-knob" aria-hidden="true"></span></button>'
      + (dim
        ? '<input class="light-bright" type="range" min="1" max="100" value="' + clampBright(L.brightness || 100) + '" data-id="' + L.id + '" aria-label="Brightness"' + (armedPad ? "" : " disabled") + ' />'
        : "")
      + "</div>"
      + "</article>";
    host.onclick = function (ev) {
      var el = ev.target;
      if (!el) return;
      if (el.classList && el.classList.contains("cmd-rocker-knob") && el.parentElement) el = el.parentElement;
      if (!el.getAttribute) return;
      var act = el.getAttribute("data-act");
      var id = el.getAttribute("data-id");
      if (!act || !id) return;
      try { if (global.HouseSfx && HouseSfx.tap) HouseSfx.tap(); } catch (e) {}
      if (act === "on") setLight(id, { on: true });
      else if (act === "off") setLight(id, { on: false });
      else if (act === "toggle") {
        var wasOn = el.classList && el.classList.contains("is-on");
        setLight(id, { on: !wasOn });
      }
      paintKidPad(host, lightId, doc);
    };
    host.onchange = function (ev) {
      var el = ev.target;
      if (!el || !el.classList || !el.classList.contains("light-bright")) return;
      var id = el.getAttribute("data-id");
      if (!id) return;
      setLight(id, { on: true, brightness: clampBright(el.value) });
      paintKidPad(host, lightId, doc);
    };
  }

  /* CAMREST4 · kid-world hides the legacy panel (opacity 0, clipped) and paints its canvas over the page, so a pad left
     there is never seen and its taps land on the canvas. Once the world has booted, the SAME host node moves onto the
     world stage (.kw-light): paintKidPad keeps painting it and its taps stay on setLight, the desk boards' write path.
     A revoked or missing key says Not connected in plain words (wg-glass hides need pills elsewhere). */
  var KID_LIGHT_CSS = ".kw-light { position:absolute; left:12px; bottom:74px; z-index:5; pointer-events:auto; width:min(304px, calc(100vw - 136px)); } .kw-light, .kw-light * { pointer-events:auto; } .kw-light .light-pad { display:flex; align-items:center; gap:10px; padding:8px 10px; border-radius:16px; background:rgba(18, 34, 64, 0.94); border:1px solid rgba(255, 214, 102, 0.7); color:#fff8e6; box-shadow:0 2px 10px rgba(0,0,0,0.45); } .kw-light .light-pad.is-on { border-color:#ffd666; box-shadow:0 0 16px rgba(255, 214, 102, 0.55); } .kw-light .light-pad-top { display:flex; align-items:center; gap:8px; flex:1; min-width:0; } .kw-light .light-pad-top > div { min-width:0; overflow:hidden; } .kw-light .light-pad-ico { font-size:20px; line-height:1; flex:none; } .kw-light .light-pad-name { font:700 15px/1.2 system-ui, sans-serif; color:#fff8e6; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; } .kw-light .light-pad-where, .kw-light .light-pad-src, .kw-light .kid-light-link { display:none !important; } .kw-light .light-pad-actions { display:flex; align-items:center; gap:8px; flex:none; } .kw-light .light-bright { display:none; } .kw-light .kid-light-miss { font:600 14px/1.2 system-ui, sans-serif; color:#fff8e6; background:rgba(18,34,64,0.94); border-radius:16px; padding:8px 12px; } html body .kid-light-host .light-pad-state.cmd-pill--need { display:inline-flex !important; visibility:visible !important; opacity:1 !important; } html body .kw-light .light-pad-state.cmd-pill { display:inline-flex !important; white-space:nowrap; flex:none; font-size:14px; letter-spacing:0.02em; padding-left:6px; padding-right:6px; } html body .kw-light .light-pad-state.cmd-pill--need { background:rgba(255, 244, 220, 0.95) !important; color:#3a2306 !important; border:1px solid #e8a33d !important; } html body.kw-on .panel.cmd-kid a.hotbar { visibility:hidden !important; }";
  function kidLightStyle(doc) {
    if (doc.getElementById("camrest4-kid-light")) return;
    var st = doc.createElement("style");
    st.id = "camrest4-kid-light";
    st.textContent = KID_LIGHT_CSS;
    (doc.head || doc.documentElement).appendChild(st);
  }
  function kidLightLift(host, doc) {
    var stage = doc.querySelector(".kw-stage");
    if (!stage || !doc.body || !doc.body.classList.contains("kw-on")) return false;
    var p = host.parentNode;
    if (p && p.classList && p.classList.contains("kw-light")) return true;
    var wrap = doc.createElement("div");
    wrap.className = "kw-light";
    wrap.setAttribute("aria-label", "Light");
    wrap.appendChild(host);
    stage.appendChild(wrap);
    return true;
  }
  function mountKidLight(selector, lightId) {
    var doc = document;
    var host = typeof selector === "string" ? doc.querySelector(selector) : selector;
    if (!host || !lightId) return;
    function repaint() { paintKidPad(host, lightId, doc); }
    kidLightStyle(doc);
    onChange(repaint);
    startPolling();
    repaint();
    var tries = 0;
    function lift() { if (!kidLightLift(host, doc) && ++tries < 40) setTimeout(lift, 250); }
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", function () { setTimeout(lift, 0); });
    else setTimeout(lift, 0);
  }

  global.HouseLights = {
    STATE_KEY: STATE_KEY,
    LIVE_URL: LIVE_URL,
    DOCS: DOCS,
    STARTER: STARTER,
    gate: gate,
    effectiveLights: effectiveLights,
    loadDemo: loadDemo,
    saveDemo: saveDemo,
    setLight: setLight,
    setAll: setAll,
    canWrite: canWrite,
    probeProxy: probeProxy,
    proxyBase: proxyBase,
    fetchLive: fetchLive,
    startPolling: startPolling,
    onChange: onChange,
    paintChip: paintChip,
    mountChip: mountChip,
    paintPads: paintPads,
    paintNeedConnectStubs: paintNeedConnectStubs,
    wireAllButtons: wireAllButtons,
    paintHubPanel: paintHubPanel,
    mountHubPanel: mountHubPanel,
    paintKidPad: paintKidPad,
    mountKidLight: mountKidLight,
    clampBright: clampBright,
    hubHonesty: hubHonesty,
    _ageMs: ageMs   /* STALE1 · read-only, for tests */
  };
  try {
    document.addEventListener("wardos:feed", function (ev) {
      var d = ev.detail || {};
      if (d.name !== "lights-live" || !d.data) return;
      applyLivePayload(d.data);
      paintHubPanel(document);
    });
  } catch (e) {}
})(typeof window !== "undefined" ? window : globalThis);
