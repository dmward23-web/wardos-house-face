/* PRIVFEED1+2 · private runtime feed client. Load FIRST on every page (before any script that fetches data).
 *
 * The public site carries no calendar, kids-week, camera or house-device files. This shim answers the old same-origin URLs
 *   data/cal-live.json · data/cal-months.json · kids-week.json · data/kids-week.json · data/nest-snaps/<cam>.jpg
 *   data/lights-live.json · data/sensi-live.json · data/nest-live.json (PRIVFEED2)
 * from the house hub's token-only routes (/api/private/...), keeps a device-local cache, and when neither is
 * available answers 503 {"status":"offline"} so boards render EMPTY with an "offline" flag (never demo data).
 *
 * Token: localStorage "wardos-private-feed-token" or the hub device token "wardos-lights-proxy-token"
 *        (seed once with ?lightsProxyToken=… like the lights/taps hub). Never in git.
 * Hub:   localStorage "wardos-lights-proxy" (https only; already saved on every device that ran the lights tile),
 *        HUBPIN1: the hub is built in (house-hub.js, SHA-256 pinned origins); links cannot set it. Pair via QR.
 *        ?pfBase=http://127.0.0.1:<port> is honoured ONLY for a loopback http base (local tests / box preview).
 * ?pfOffline=1 forces the offline path (QA screenshots).
 * SCHOOLNAMES1 · also fetches /api/private/private-names.json (role "school" only) into window.WARDOS_PRIVATE_NAMES for school-names.js. */
(function (g) {
  "use strict";
  if (g.PrivateFeed) return;
  var ls; try { ls = g.localStorage; } catch (e) { ls = null; }
  var lsGet = function (k) { try { return ls ? ls.getItem(k) : null; } catch (e) { return null; } };
  var lsSet = function (k, v) { try { if (ls) ls.setItem(k, v); } catch (e) { /* quota */ } };
  var TOKEN_KEYS = ["wardos-private-feed-token", "wardos-lights-proxy-token"];
  var CACHE = "wardos-private:";
  var DEVICE = { "lights-live": 1, "sensi-live": 1, "nest-live": 1 }; /* house device state: own tile flags, short cache */
  var DEVICE_MAX_AGE = 15 * 60 * 1000;
  var MAX_AGE = 24 * 3600 * 1000, STALE_SHOW = 2 * 3600 * 1000, TIMEOUT = 6000;
  var origFetch = g.fetch ? g.fetch.bind(g) : null;
  function qs(n) { var m = String(g.location && g.location.search || "").match(new RegExp("[?&]" + n + "=([^&]+)")); return m ? decodeURIComponent(m[1]) : ""; }

  /* PFCACHE1 v3 · NO path-based caching. The money-bearing feeds (kids-week, cal-live, cal-months: the raw hub payload
     carries money fields) are NEVER written to storage and NEVER read back, on EVERY page (adult boards included:
     no hub = offline/empty state, never a cached copy). Every page purges at boot, at DOMContentLoaded and after each
     live fetch: those raw keys plus any other wardos-private:* value holding '$' or a money key. Protected and never
     touched: token keys (not under wardos-private:), device feeds (lights/sensi/nest, still cached) and private-names.
     kid scope (kid-<name> / mercury-run path, legacy kid-*.html, or body[data-kid-world]) is used for pairing ONLY. */
  var KID_PAGE_RE = /\/(?:kid-[a-z]+|mercury-run)(?:\.html|\/)?$/i, KID_LEGACY_RE = /(^|\/)kid-[^/]*\.html$/;
  var MONEY_FEEDS = { "kids-week": 1, "cal-live": 1, "cal-months": 1 };
  var MONEY_RE = /\$|"(?:bankGoal|reward|weeklyAllowance|need|currency)"\s*:/;
  var PROTECTED = { "private-names": 1 };
  function kidPath() { try { var p = String(g.location.pathname || ""); return KID_PAGE_RE.test(p) || KID_LEGACY_RE.test(p); } catch (e) { return false; } }
  function kidBoard() {
    if (kidPath()) return true;
    try { return !!(document.body && document.body.hasAttribute && document.body.hasAttribute("data-kid-world")); } catch (e) { return false; }
  }
  function noCache(name) { return !!MONEY_FEEDS[name]; }
  function purgeMoneyCache() {
    if (!ls) return 0;
    var keys = [], n = 0;
    try { for (var i = 0; i < ls.length; i++) { var k = ls.key(i); if (k && k.indexOf(CACHE) === 0) keys.push(k); } } catch (e) { return 0; }
    keys.forEach(function (k) {
      var name = k.slice(CACHE.length);
      if (DEVICE[name] || PROTECTED[name]) return;
      if (MONEY_FEEDS[name] || MONEY_RE.test(lsGet(k) || "")) { try { ls.removeItem(k); n++; } catch (e) { /* */ } }
    });
    return n;
  }
  purgeMoneyCache();
  try { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", purgeMoneyCache, { once: true }); } catch (e) { /* */ }

  /* PRIVFEED3 · a pairing seed is stored once (16+ chars, same rule as the server), then stripped from the address bar */
  /* SEEDGUARD1 · a legacy ?lightsProxyToken= / ?nestProxyToken= seed is saved ONLY when this screen holds no device key yet, so a crafted link can never replace (unpair) a paired screen's key. The param is still stripped. */
  function noDeviceKey() { var ks = ["wardos-lights-proxy-token", "wardosNestProxyToken", "wardos-private-feed-token"]; for (var i = 0; i < ks.length; i++) { if (lsGet(ks[i])) return false; } return true; }
  var seed = qs("lightsProxyToken") || qs("proxyToken");
  if (seed && /^[A-Za-z0-9_-]{16,}$/.test(seed) && noDeviceKey()) lsSet("wardos-lights-proxy-token", seed);
  if (seed) stripParams(["lightsProxyToken", "proxyToken"]);
  function stripParams(keys) {
    try {
      var u = new URL(g.location.href), hit = false;
      keys.forEach(function (k) { if (u.searchParams.has(k)) { u.searchParams.delete(k); hit = true; } });
      if (hit && g.history && g.history.replaceState) g.history.replaceState(g.history.state, "", u.pathname + u.search + u.hash);
    } catch (e) { /* old browser: leave the URL */ }
  }
  function token() { for (var i = 0; i < TOKEN_KEYS.length; i++) { var t = lsGet(TOKEN_KEYS[i]); if (t) return t; } return ""; }
  var forceOffline = qs("pfOffline") === "1";

  var baseP = null;
  /* HUBPIN1 · the hub is built in (HouseHub allow-list); no ?lightsProxy= / ?proxy= link can set it.
     ?pfBase= (loopback http) is honoured only when this page itself is served from 127.0.0.1 / localhost. */
  function hubBase() {
    if (baseP) return baseP;
    var H = g.HouseHub, o = qs("pfBase");
    if (o && H && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(o) && H.okForKey(o)) return (baseP = Promise.resolve(o.replace(/\/$/, "")));
    var b = H ? H.lights() : "";
    if (!b) return Promise.resolve(""); /* never cache "no hub" */
    return (baseP = Promise.resolve(b));
  }

  function tfetch(url, opts) {
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var t = setTimeout(function () { try { if (ctrl) ctrl.abort(); } catch (e) { /* */ } }, TIMEOUT);
    if (ctrl) opts.signal = ctrl.signal;
    return origFetch(url, opts).then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
  }

  var state = { status: "idle", lastOk: 0, stale: false, feeds: {} };
  function note(name, st, at, why) {
    state.feeds[name] = { status: st, at: at || 0, why: why ? String(why).slice(0, 40) : "" }; /* CAMREST2 · why: "HTTP 401" lets a tile say "needs pairing" */
    /* HOLD1 B2 · each calendar feed carries its own status (live, held, stale, offline). The page is "offline" only when every
       feed that has been asked is offline with no data (boot with nothing at all, same meaning as before for pf-offline);
       "stale" when any feed is held or stale; else "live". A mount hides only when its own feed has no data (pf-off-<feed>). */
    var calAsked = false, anyOffline = false, allOff = true, anyStale = false, newest = 0, k, f;
    for (k in state.feeds) if (CAL_FEEDS && CAL_FEEDS[k]) calAsked = true;
    for (k in state.feeds) {
      f = state.feeds[k];
      if (k.indexOf("nest/") === 0 || DEVICE[k]) continue; /* a missing cam still hides only its <img>, never the calendar */
      if (calAsked && !CAL_FEEDS[k]) continue;   /* a page that asks for no calendar feed keeps the old any-offline rule */
      if (f.status === "offline") anyOffline = true; else allOff = false;
      if (f.status === "stale" || f.status === "held") anyStale = true;
      if (f.status !== "offline" && f.at > newest) newest = f.at;
    }
    state.status = (calAsked ? allOff : anyOffline) ? "offline" : anyStale ? "stale" : "live";
    state.lastOk = newest;
    ageRule();
    paintFlag();
    paintAsOf();
  }

  /* name: cal-live | cal-months | kids-week → Promise<{data, status:"live"|"stale"|"offline", at}> */
  /* PRIVFEED3 · face law (house-face-law.js, loaded right after this file) on every calendar payload, live or cached */
  var LAW_FEEDS = { "cal-live": 1, "cal-months": 1, "kids-week": 1 };
  function law(name, d) {
    try {
      if (LAW_FEEDS[name]) {
        if (!(g.HouseFaceLaw && typeof g.HouseFaceLaw.cleanFeed === "function")) return null;
        return g.HouseFaceLaw.cleanFeed(name, d);
      }
    } catch (e) { return LAW_FEEDS[name] ? null : d; }
    return d;
  }
  function getJSON(name) {
    /* PRIVFEED3 · a #pair= link is redeemed first (house-pair.js), so the first fetch already carries the new key */
    var wait = (g.HousePairing && g.HousePairing.ready) || Promise.resolve();
    return wait.then(function () { return getRaw(name); }, function () { return getRaw(name); }).then(function (res) { if (res && res.data) res.data = law(name, res.data); return res; });
  }
  /* SCHOOLNAMES1 · calendar payloads are handed out only after the school names are in (or known missing);
     both requests run side by side, after the pairing wait (so a fresh #pair= key is used for both) */
  function getRaw(name) {
    return LAW_FEEDS[name] ? Promise.all([getFeed(name), loadNames()]).then(function (r) { return r[0]; }) : getFeed(name);
  }

  /* SCHOOLNAMES1 · school names (role "school" only) for school-names.js. The school code and name never live in git:
     the hub serves them with the device token (GET /api/private/private-names.json -> {"school":[...]}), kept
     device-local like the feeds. No token / no hub / offline with no cache = no names (school patterns match nothing). */
  var namesP = null, NAMES_KEY = CACHE + "private-names";
  function applyNames(d) {
    var list = d && Object.prototype.toString.call(d.school) === "[object Array]" ? d.school.filter(function (t) { return typeof t === "string"; }) : [];
    if (!list.length) return;
    g.WARDOS_PRIVATE_NAMES = { school: list };
    if (g.SchoolNames) g.SchoolNames.setSchools(null);
  }
  function cachedNames() { try { var c = JSON.parse(lsGet(NAMES_KEY) || "null"); if (c && c.data && Date.now() - c.at < MAX_AGE) applyNames(c.data); } catch (e) { /* bad cache = none */ } }
  function loadNames() {
    if (namesP) return namesP;
    if (forceOffline || !origFetch || !token()) { cachedNames(); return (namesP = Promise.resolve()); }
    namesP = hubBase().then(function (b) {
      if (!b) { cachedNames(); return; }
      return tfetch(b + "/api/private/private-names.json", { cache: "no-store", headers: { "X-Private-Feed-Token": token() }, credentials: "omit", referrerPolicy: "no-referrer" })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        /* SCHOOLKEY2 · an empty list is never cached and never replaces a good cache; a 404 / error keeps the cache too */
        .then(function (d) {
          var list = d && Object.prototype.toString.call(d.school) === "[object Array]" ? d.school.filter(function (t) { return typeof t === "string" && t; }) : [];
          if (!list.length) { cachedNames(); return; }
          applyNames({ school: list }); lsSet(NAMES_KEY, JSON.stringify({ at: Date.now(), data: { school: list } }));
        })
        .catch(function () { cachedNames(); });
    });
    return namesP;
  }
  /* R53AR · calendar, lights, and thermostat retry a failed or 5xx/530 read.
     15s, 30s, 60s, 120s, then 5 min, with a little jitter. A 401 is the pairing
     state: show it once, do not loop, and do not touch the saved key. */
  var RETRY_FEEDS = { "cal-live": 1, "lights-live": 1, "sensi-live": 1 };
  var RETRY_STEPS = [15000, 30000, 60000, 120000, 300000];
  var retryN = {}, retryT = {};
  function retryWait(step) {
    var base = RETRY_STEPS[Math.min(step, RETRY_STEPS.length - 1)];
    var jitter = Math.round((Math.random() - 0.5) * 0.2 * base);
    return Math.max(1000, base + jitter);
  }
  function deliverFeed(name, data) {
    retryN[name] = 0;
    if (retryT[name]) { clearTimeout(retryT[name]); retryT[name] = 0; }
    try {
      if (document.querySelector) {
        var el = document.querySelector('[data-feed="' + name + '"]');
        var slot = el && el.querySelector ? el.querySelector("[data-feed-value]") : null;
        var text = data && typeof data.label === "string" ? data.label : "";
        if (slot && text) slot.textContent = text;
      }
    } catch (e) {}
    try {
      if (typeof CustomEvent === "function") g.dispatchEvent(new CustomEvent("wardos:feed", { detail: { name: name, data: data } }));
    } catch (e2) {}
  }
  function armFeedRetry(name, err) {
    if (!RETRY_FEEDS[name]) return;
    var code = err && err.status ? err.status : 0;
    if (code === 401) return;
    if (code && code < 500) return;
    var step = retryN[name] || 0;
    retryN[name] = step + 1;
    if (retryT[name]) clearTimeout(retryT[name]);
    retryT[name] = setTimeout(function () {
      retryT[name] = 0;
      getFeed(name);
    }, retryWait(step));
    if (retryT[name] && retryT[name].unref) retryT[name].unref();
  }
  /* HOLD1 (IL-043, IL-022, IL-045, IL-059 · spec v8 cc898d72) · the last good copy of each calendar feed this page fetched, held
     in memory only for the life of the page. Never written to any storage, so PFCACHE1 v3 holds. When the hub stops answering
     (network error, the 6 s timeout, 5xx or 530) the page keeps its rows as "held" with one quiet "As of h:mm" cue instead of
     folding the schedule. A refused key (401, 403, any 4xx) drops every calendar copy at once and fails closed. A page that
     never had data still fails closed. HOLD1 E1 (Atlas 09:45 Dec 10): no age limit inside the Chicago day; across midnight
     only rows dated today are painted (heldView), and a feed with none for today is dropped. */
  var CAL_FEEDS = { "cal-live": 1, "kids-week": 1, "cal-months": 1 };
  var ASOF_LIVE_MS = 150 * 60 * 1000;   /* Atlas 4:36 PM Dec 9: 2 h daytime refresh + 30 min slack */
  var memLast = {}, droppedF = {}, revokedF = false, ep = {}, aging = 0;
  /* the payload's own stamp: fetchedAt, then updatedAt (the order of ageMs, house-board-strip.js:110), then refreshedAt (the
     stamp kids-week.json carries, fixture_clock.STAMP_KEYS) */
  function stampMs(d) { var v = d && (d.fetchedAt || d.updatedAt || d.refreshedAt); if (!v) return 0; var t = Date.parse(v); return Number.isFinite(t) ? t : 0; }
  function ctDay(t) { try { return new Date(t).toLocaleDateString("en-CA", { timeZone: "America/Chicago" }); } catch (e) { return ""; } }
  function ctClock(t) {
    try { return String(new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" })).replace(/[\u00a0\u202f\s]+/g, " ").trim(); }
    catch (e) { return ""; }
  }
  function rootFlag(n, on) { try { var r = document.documentElement; if (!r) return; if (on) { if (!r.hasAttribute(n)) r.setAttribute(n, ""); } else if (r.hasAttribute(n)) r.removeAttribute(n); } catch (e) { /* */ } }
  function anyDropped() { for (var k in droppedF) if (droppedF[k]) return true; return false; }
  /* HOLD1 E1 · a held feed's view changed day: readers that paint it refetch now (they get the view from hold()) */
  function fireView(feed) { try { if (typeof CustomEvent === "function") g.dispatchEvent(new CustomEvent("privatefeed:view", { detail: { feed: feed } })); } catch (e) { /* */ } }
  function fireDrop(why, feed) { try { if (typeof CustomEvent === "function") g.dispatchEvent(new CustomEvent("privatefeed:drop", { detail: { why: why, feed: feed } })); } catch (e) { /* */ } }
  /* HOLD1 E1 · what a held copy may paint now. The day runs on the payload's own stamp (no stamp: the fetch time, never shown).
     Same Chicago day: the copy as it came. Another day: a view with only the rows dated today; null = nothing for today (drop).
     Only cal-live and cal-months rows carry an ISO start; kids-week rows are pre-rendered for their day, so it has none. */
  /* HOLD1 E1.2 (Atlas 09:45 Dec 10; Alfred E1 pre-review D2/D3) · across CT midnight a held payload is re-cut to TODAY:
     a dated row stays when its CT span covers today (start day <= today <= end day; a timed end steps back 1 s so a
     midnight end stays on its own day; a date-only end is all-day exclusive; date-only values compare as calendar dates,
     never through Date.parse). Later days and earlier days leave. A day map (cal-months days) keeps only today's key.
     Pre-rendered schedule text that carries no machine date (kids-week today/week/fun/picks/leaveBys/hottest, the
     boardStrip labels, leaveBys/homeWeek strings) cannot be re-dated, so it is blanked, never painted from yesterday.
     Lists with neither (quests) stay. Rows kept for today are counted; none = the feed drops (honest fold). */
  var VIEW_FEEDS = { "cal-live": 1, "cal-months": 1, "kids-week": 1 };
  var DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/, DAY_KEY = /^\d{4}-\d{2}-\d{2}/;
  function dayAdd(d, n) { var p = d.split("-"); var x = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)); return x.toISOString().slice(0, 10); }
  function vDay(v, isEnd) {
    if (typeof v !== "string" || !v) return "";
    if (DATE_ONLY.test(v)) return isEnd ? dayAdd(v, -1) : v;
    var t = Date.parse(v); if (!Number.isFinite(t)) return "";
    return ctDay(isEnd ? t - 1000 : t);
  }
  /* HOLD1 midnight re-cut, restored by EMERG1 Part B (Atlas ruling (b), Dec 24 2026 6:44 AM, reword approved 6:46 AM) · a re-cut
     keeps the new day's rows only: a row stays when its span covers today. Later days leave the held copy and come back when the
     hub returns (T7d). */
  function spanCovers(sv, ev, today) {
    var sd = vDay(sv, false); if (!sd) return false;
    var ed = ev ? vDay(ev, true) : ""; if (!ed || ed < sd) ed = sd;
    return sd <= today && today <= ed;
  }
  /* EMERG1 · a kids-week row with no machine date is dated from its own "when" text against the payload's day:
     "Thu 24 · 8:00" (weekday + day number), or "Wed · 4:25" (weekday only: nearest day within 3 either side, the only span a bare
     weekday names without doubt). Anything else ("Today", a bare clock) cannot be dated and leaves, as before. A kept row gets
     startIso/endIso so the same painters and face laws read it as any dated row. */
  var DOWS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function dowOf(d) { var p = d.split("-"); return DOWS[new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()]; }
  function ctIso(day, hh, mm) {
    var two = function (n) { return (n < 10 ? "0" : "") + n; }, offs = ["-06:00", "-05:00"], i, t;
    for (i = 0; i < offs.length; i++) {
      t = Date.parse(day + "T" + two(hh) + ":" + two(mm) + ":00" + offs[i]);
      var h = +new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "numeric", hourCycle: "h23" }).format(new Date(t));
      if (h % 24 === hh) break;
    }
    return new Date(t).toISOString();
  }
  function dateRow(r, base) {
    var w = String((r && r.when) || ""), m = w.match(/^\s*(Sun|Mon|Tue|Wed|Thu|Fri|Sat)(?:\s+(\d{1,2}))?(?=\s|·|$)/i);
    if (!m || !base) return null;
    var dow = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase(), day = "", i, d;
    var lo = m[2] ? -7 : -3, hi = m[2] ? 27 : 3;
    for (i = lo; i <= hi; i++) { d = dayAdd(base, i); if (dowOf(d) === dow && (!m[2] || +d.slice(8) === +m[2])) { day = d; break; } }
    if (!day) return null;
    var out = {}, k; for (k in r) if (Object.prototype.hasOwnProperty.call(r, k)) out[k] = r[k];
    var c = w.match(/(\d{1,2}):(\d{2})\s*([ap])?/i);
    if (c && !/all day/i.test(w)) {
      var h12 = (+c[1]) % 12, pm = c[3] ? /p/i.test(c[3]) : (h12 === 0 || h12 <= 6);
      out.startIso = ctIso(day, h12 + (pm ? 12 : 0), +c[2]);
      out.endIso = new Date(Date.parse(out.startIso) + 3600000).toISOString();
    } else {
      out.startIso = ctIso(day, 0, 0); out.endIso = ctIso(dayAdd(day, 1), 0, 0); out.allDay = true;
    }
    return out;
  }
  function isRow(r) { return !!(r && typeof r === "object" && !Array.isArray(r) && (r.start || r.startIso)); }
  function rowCovers(r, today) { return spanCovers(r.start || r.startIso, r.end || r.endIso, today); }
  function isSpan(r) { return Array.isArray(r) && r.length === 2 && typeof r[0] === "string" && DAY_KEY.test(r[0]); }
  function preRendered(r) { return !!(r && typeof r === "object" && !Array.isArray(r) && ("when" in r) && !isRow(r)); }
  function cutDay(x, today, cnt, key, base) {
    if (Array.isArray(x)) {
      if (x.some(isRow)) { var kr = x.filter(function (r) { return isRow(r) && rowCovers(r, today); }); cnt.n += kr.length; return kr; }
      if (x.some(isSpan)) { var ks = x.filter(function (r) { return isSpan(r) && spanCovers(r[0], r[1], today); }); cnt.n += ks.length; return ks; }
      if (x.some(preRendered)) return [];   /* HOLD1: pre-rendered text with no machine date is blanked at the re-cut, never re-dated */
      return x.slice();
    }
    if (x === null || typeof x !== "object") return x;
    if (preRendered(x)) return null;
    var label = key === "boardStrip" || key === "leaveBys" || key === "homeWeek";
    /* HOLD1 E2 · a label container (boardStrip carries its own startIso/endIso next-up window) is never taken as one row:
       its strings blank and its lists (the dated queue) are cut and counted below */
    if (!label && isRow(x)) return rowCovers(x, today) ? x : null;    /* nextLeave: kept only if it covers today; counted through its list */
    var ks2 = Object.keys(x), out = {}, i, k;
    if (ks2.length && ks2.every(function (q) { return DAY_KEY.test(q); })) {   /* a day map: only today's entry */
      ks2.forEach(function (q) { if (q.slice(0, 10) === today) { out[q] = x[q]; var it = x[q] && x[q].items; cnt.n += Array.isArray(it) ? it.length : 0; } });
      return out;
    }
    for (i = 0; i < ks2.length; i++) {
      k = ks2[i];
      if (label && typeof x[k] === "string") { out[k] = ""; continue; }    /* pre-rendered next-up / leave-by text */
      out[k] = cutDay(x[k], today, cnt, k, base);
    }
    return out;
  }
  function heldView(name, m, now) {
    var t = stampMs(m.data) || m.at, today = ctDay(now);
    if (ctDay(t) === today) return { data: m.data, day: "" };
    if (!VIEW_FEEDS[name] || !m.data || typeof m.data !== "object") return null;
    var cnt = { n: 0 }, v = cutDay(m.data, today, cnt, "", ctDay(t));
    if (!cnt.n) return null;
    v.pfHeldFrom = m.data.asOfIso || ""; v.asOfIso = today;
    return { data: v, day: today };
  }
  /* AWAYFIX · a live kids-week stamped on an earlier CT day, with no row covering today, is dropped as aged.
     While the kids are away that empty day is the away state, not a load failure. Keep the re-cut copy
     (yesterday's rows already removed) with its real payload timestamp intact — NEVER restamp it to now.
     Only the live 200 path uses this; hold() on outage, midnight ageRule(), revoke, and in-flight drop all fail closed. */
  function awayStill(d, now) {
    var hw = d && d.homeWeek;
    if (!hw || hw.with !== "away") return false;
    if (!hw.endIso) return true;
    var end = Date.parse(hw.endIso);
    return !Number.isFinite(end) || now < end;
  }
  function awayEmptyView(name, m, now) {
    if (name !== "kids-week" || !m || !m.data || typeof m.data !== "object") return null;
    if (!awayStill(m.data, now)) return null;
    var t = stampMs(m.data) || m.at, today = ctDay(now);
    if (ctDay(t) === today) return null;
    var cnt = { n: 0 }, v = cutDay(m.data, today, cnt, "", ctDay(t));
    if (cnt.n || !v || typeof v !== "object") return null;
    v.pfHeldFrom = m.data.asOfIso || "";
    v.asOfIso = today;
    var end = m.data.homeWeek && m.data.homeWeek.endIso ? Date.parse(m.data.homeWeek.endIso) : NaN;
    return { data: v, day: today, awayEmpty: true, awayEnd: Number.isFinite(end) ? end : 0 };
  }
  function dropFeed(name, why) {
    delete memLast[name];
    ep[name] = (ep[name] || 0) + 1;   /* a load already in flight for this feed stores nothing */
    if (why === "aged") { droppedF[name] = 1; rootFlag("data-pf-dropped", true); }
    note(name, "offline", 0, why);
    fireDrop(why, name);
  }
  function revokeAll(why) {
    revokedF = true;
    rootFlag("data-pf-revoked", true);
    for (var n in CAL_FEEDS) { delete memLast[n]; ep[n] = (ep[n] || 0) + 1; if (state.feeds[n] && state.feeds[n].status !== "offline") note(n, "offline", 0, why); }
    fireDrop("revoked", null);
  }
  /* B5 · one age rule: note(), getFeed, visibilitychange and the 60 s timer below */
  function ageRule() {
    if (aging) return;
    aging = 1;
    try {
      var now = Date.now();
      for (var n in memLast) {
        /* HOLD1 E2 (Atlas law 8ac1030a) · a LIVE copy gets the same midnight re-cut as a held one */
        var f = state.feeds[n], m = memLast[n]; if (!f || (f.status !== "held" && f.status !== "live")) continue;
        var hv = heldView(n, m, now);
        if (!hv && f.status === "live" && m.awayEmpty && m.viewDay === ctDay(now) && (!m.awayEnd || now < m.awayEnd)) continue;
        if (!hv) dropFeed(n, "aged");
        else if (hv.day && m.viewDay !== hv.day) { m.viewDay = hv.day; fireView(n); }   /* midnight: yesterday's rows leave on this tick */
      }
    } finally { aging = 0; }
  }
  var reqN = {}, okN = {};   /* HOLD1 · per-feed request order: a newer live answer outranks an older failure */
  function getFeed(name) {
    var cacheKey = CACHE + name;
    function fromCache(why) {
      var c = null; if (!noCache(name)) { try { c = JSON.parse(lsGet(cacheKey) || "null"); } catch (e) { c = null; } } /* PFCACHE1 v3 · money feeds are never read from storage, any page */
      if (c && c.data && Date.now() - c.at < (DEVICE[name] ? DEVICE_MAX_AGE : MAX_AGE)) { note(name, "stale", c.at, why); return { data: c.data, status: "stale", at: c.at, why: why }; }
      note(name, "offline", 0, why);
      return { data: null, status: "offline", at: 0, why: why };
    }
    function hold(why) {
      var m = memLast[name], hv = m && m.data ? heldView(name, m, Date.now()) : null;
      if (m && !hv) { dropFeed(name, "aged"); m = null; }
      if (m && hv) { if (hv.day) m.viewDay = hv.day; note(name, "held", m.at, why); return { data: hv.data, status: "stale", at: m.at, why: why, held: true }; }
      return fromCache(why);
    }
    ageRule();
    if (forceOffline || !origFetch) return Promise.resolve(fromCache("forced"));
    var tok = token();
    if (!tok) return Promise.resolve(fromCache("no device token"));
    var e0 = ep[name] || 0, q = (reqN[name] = (reqN[name] || 0) + 1);
    return hubBase().then(function (b) {
      if (!b) return fromCache("no hub"); /* no hub configured (unpaired) never holds */
      return tfetch(b + "/api/private/" + name + ".json", { cache: "no-store", headers: { "X-Private-Feed-Token": tok }, credentials: "omit", referrerPolicy: "no-referrer" })
        .then(function (r) {
          if (!r.ok) { var err = new Error("HTTP " + r.status); err.status = r.status; throw err; }
          return r.json();
        })
        .then(function (d) {
          var at = Date.now();
          /* IL-198 · a stale pre-epoch request finishing AFTER a newer request already answered live in the current epoch must
             never clobber the live feed back to offline (pf-off-kids-week). Real outages / revokes / drops still fail closed. */
          if (CAL_FEEDS[name] && (ep[name] || 0) !== e0) {
            var ms = memLast[name];
            if ((okN[name] || 0) > q && ms && ms.data && !revokedF && !droppedF[name] && state.feeds[name] && state.feeds[name].status === "live") {
              var lv0 = heldView(name, ms, at);
              if (!lv0 && ms.awayEmpty && ms.viewDay === ctDay(at) && (!ms.awayEnd || at < ms.awayEnd)) lv0 = { data: ms.data, day: ms.viewDay };
              if (!lv0) { dropFeed(name, "aged"); return { data: null, status: "offline", at: 0, why: "aged" }; }
              return { data: lv0.data, status: "live", at: ms.at, why: "superseded" };
            }
            note(name, "offline", 0, "dropped in flight");
            return { data: null, status: "offline", at: 0, why: "dropped in flight" };
          }
          if (!noCache(name)) lsSet(cacheKey, JSON.stringify({ at: at, data: d })); /* PFCACHE1 v3 · money feeds never stored */
          purgeMoneyCache();
          if (CAL_FEEDS[name]) {
            if (q > (okN[name] || 0)) okN[name] = q;
            memLast[name] = { at: at, data: d }; /* memory only */
            if (droppedF[name]) { delete droppedF[name]; if (!anyDropped()) rootFlag("data-pf-dropped", false); }
            if (revokedF) { revokedF = false; rootFlag("data-pf-revoked", false); }
          }
          /* HOLD1 E2 (Atlas law 8ac1030a, 09:53) · a LIVE 200 stamped on an earlier CT day gets the held re-cut: only rows that
             cover today are handed out (asOfIso = today); none for today = the one honest fold. Same day: unchanged. */
          var out = d;
          if (CAL_FEEDS[name] && memLast[name]) {
            var lv = heldView(name, memLast[name], at);
            if (!lv) {
              lv = awayEmptyView(name, memLast[name], at);
              if (!lv) { dropFeed(name, "aged"); return { data: null, status: "offline", at: 0, why: "aged" }; }
              memLast[name] = { at: at, data: lv.data, viewDay: lv.day, awayEmpty: true, awayEnd: lv.awayEnd || 0 };
            }
            if (lv.day) { memLast[name].viewDay = lv.day; out = lv.data; }
          }
          note(name, "live", at);
          deliverFeed(name, out);
          return { data: out, status: "live", at: at };
        })
        .catch(function (e) {
          var why = String(e && e.message || e);
          var code = e && e.status ? e.status : 0;
          /* HOLD1 · a slow request that fails AFTER a newer one already answered live (a hung fetch hitting its 6 s abort) is
             old news: it never turns a live feed back to held. 401/403/any 4xx still revokes (fail closed). */
          var m0 = memLast[name];
          if (CAL_FEEDS[name] && (!code || code >= 500) && (okN[name] || 0) > q && m0 && m0.data && state.feeds[name] && state.feeds[name].status === "live") {
            var sv = heldView(name, m0, Date.now());
            if (!sv && m0.awayEmpty && m0.viewDay === ctDay(Date.now()) && (!m0.awayEnd || Date.now() < m0.awayEnd)) sv = { data: m0.data, day: m0.viewDay };
            if (!sv) { dropFeed(name, "aged"); return { data: null, status: "offline", at: 0, why: "aged" }; }
            return { data: sv.data, status: "live", at: m0.at, why: "superseded" };
          }
          armFeedRetry(name, e);
          if (!CAL_FEEDS[name]) return fromCache(why);
          if (!code || code >= 500) return hold(why);   /* network error, 6 s timeout, 5xx, 530 */
          revokeAll(why);                               /* 401, 403, any 4xx: fail closed, every calendar copy */
          return fromCache(why);
        });
    });
  }
  /* B4 · one shared as-of cue. at = the OLDEST payload stamp across calendar feeds that are held, or live with a payload
     150 min old or more. The fetch time is never shown: a held payload with no stamp reads "Hub offline". */
  function asOf() {
    var now = Date.now(), at = 0, show = false, none = false;
    for (var n in CAL_FEEDS) {
      var f = state.feeds[n], m = memLast[n];
      if (!f || !m) continue;
      var t = stampMs(m.data);
      if (f.status === "held") { show = true; if (!t) none = true; else if (!at || t < at) at = t; }
      else if (f.status === "live" && t && now - t >= ASOF_LIVE_MS) {   /* HOLD1 E2 (law 8ac1030a): a live payload never folds on age and is re-cut to today across midnight, so its "As of" always shows past 150 min */
        show = true; if (!at || t < at) at = t; }
    }
    if (!show) return { show: false, label: "", at: 0, src: "" };
    if (none) return { show: true, label: "Hub offline", at: 0, src: "none" };
    /* HOLD1 · LIVEFIX3 Ainsley law: no digit or time in her schedule section, so her cue is a fixed no-digit line (copy: Atlas ruling pending) */
    if (ainsleyBoard()) return { show: true, label: AINSLEY_ASOF, at: at, src: "payload" };
    return { show: true, label: "As of " + ctClock(at), at: at, src: "payload" };
  }
  var AINSLEY_ASOF = "Schedule may be out of date";
  function ainsleyBoard() { try { var b = document.body; return !!b && b.getAttribute("data-kid") === "ainsley"; } catch (e) { return false; } }
  /* the cue is a SIBLING right after its anchor, never inside a painted mount. Hub and phone: [data-live=leaveby-layouts];
     Dad: [data-ds-foot]; kid boards and wall: the first visible of the consume-next / today-events mounts. */
  var ANCHORS = ["[data-live='leaveby-layouts']", "[data-ds-foot]"], KID_ANCHORS = ["[data-mount-consume-next]", "[data-mount-today-events]"];
  var cueEl = null, cueObs = null, cueParent = null;
  function shown(el) { try { return !!(el && el.getClientRects && el.getClientRects().length); } catch (e) { return false; } }
  function cueAnchor() {
    if (!document.querySelector) return null;
    for (var i = 0; i < ANCHORS.length; i++) { var a = document.querySelector(ANCHORS[i]); if (a) return a; }
    for (var j = 0; j < KID_ANCHORS.length; j++) { var b = document.querySelector(KID_ANCHORS[j]); if (b && shown(b)) return b; }
    return null;
  }
  function placeCue() {
    var a = cueAnchor();
    if (!a || !a.parentNode) { if (cueEl && cueEl.parentNode) cueEl.parentNode.removeChild(cueEl); return null; }
    if (!cueEl) {
      cueEl = document.createElement("p");
      cueEl.setAttribute("data-pf-asof", "");
      cueEl.setAttribute("data-type-fit", "");
      cueEl.hidden = true;
    }
    if (a.nextSibling !== cueEl) a.parentNode.insertBefore(cueEl, a.nextSibling);   /* writes only when missing or out of place */
    var all = document.querySelectorAll("[data-pf-asof]");
    for (var k = 0; k < all.length; k++) if (all[k] !== cueEl && all[k].parentNode) all[k].parentNode.removeChild(all[k]);
    if (cueParent !== a.parentNode && typeof MutationObserver === "function") {
      if (cueObs) cueObs.disconnect();
      cueParent = a.parentNode;
      cueObs = new MutationObserver(function () { if (cueEl && !cueEl.hidden) placeCue(); });
      cueObs.observe(cueParent, { childList: true });
    }
    return cueEl;
  }
  function fireAsOf(on) { try { if (typeof CustomEvent === "function") g.dispatchEvent(new CustomEvent("privatefeed:asof", { detail: { show: on } })); } catch (e) { /* */ } }
  function cueOff() {
    if (cueEl) { if (!cueEl.hidden) cueEl.hidden = true; if (cueEl.textContent) cueEl.textContent = ""; if (cueEl.hasAttribute("data-asof-src")) cueEl.removeAttribute("data-asof-src"); }
    var r = document.documentElement;
    if (r && r.hasAttribute("data-pf-asof-on")) { r.removeAttribute("data-pf-asof-on"); r.style.removeProperty("--pf-asof-w"); fireAsOf(false); }
  }
  function paintAsOf() {
    try {
      if (!document.body) return;
      var a = asOf();
      if (!a.show) { cueOff(); return; }
      var c = placeCue();
      if (!c) { cueOff(); return; }
      var r = document.documentElement, changed = c.hidden || c.textContent !== a.label;
      if (c.textContent !== a.label) { c.textContent = a.label; c.setAttribute("aria-label", a.label); }
      if (c.getAttribute("data-asof-src") !== a.src) c.setAttribute("data-asof-src", a.src);
      if (c.hidden) c.hidden = false;
      /* the Dad wall foot shrinks by this width (sheet-dan.html); measured in the same step, before the flag is set */
      var w = c.offsetWidth + "px";
      if (r.style.getPropertyValue("--pf-asof-w") !== w) r.style.setProperty("--pf-asof-w", w);
      if (!r.hasAttribute("data-pf-asof-on")) { r.setAttribute("data-pf-asof-on", ""); changed = true; }
      if (changed) fireAsOf(true);
    } catch (e) { /* never break a feed answer over the cue */ }
  }
  /* B5 · its own 60 s age timer, once per document: it only checks memLast and repaints the cue, it never fetches */
  if (typeof setInterval === "function") setInterval(function () { ageRule(); paintAsOf(); }, 60000);
  try { document.addEventListener("visibilitychange", function () { if (!document.hidden) { ageRule(); paintAsOf(); } }); } catch (e) { /* */ }
  try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { paintAsOf(); }); } catch (e) { /* */ }

  var camUrls = {};
  function getCam(cam) {
    if (camUrls[cam]) return camUrls[cam];
    camUrls[cam] = (forceOffline || !origFetch || !token()) ? Promise.resolve("") : hubBase().then(function (b) {
      if (!b) return "";
      return tfetch(b + "/api/private/nest/" + cam + ".jpg", { cache: "no-store", headers: { "X-Private-Feed-Token": token() }, credentials: "omit", referrerPolicy: "no-referrer" })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.blob(); })
        .then(function (bl) { return URL.createObjectURL(bl); })
        .catch(function () { delete camUrls[cam]; return ""; });
    });
    return camUrls[cam];
  }

  var JSON_RE = /(?:^|\/)(?:data\/)?(cal-live|cal-months|kids-week|lights-live|sensi-live|nest-live)\.json(?:[?#].*)?$/;
  var CAM_RE = /(?:^|\/)data\/nest-snaps\/([a-z0-9]+(?:-[a-z0-9]+){0,5})\.jpg(?:[?#].*)?$/; /* FOLLOWUP2 · any camera slug; no names in git */
  function sameOriginPath(u) {
    try { var x = new URL(u, g.location.href); return x.origin === g.location.origin ? x.pathname + x.search : null; } catch (e) { return null; }
  }
  function feedName(u) {
    var p = sameOriginPath(u); if (!p) return null;
    var m = JSON_RE.exec(p); if (!m) return null;
    if (m[1] !== "kids-week" && !/data\/(cal-live|cal-months|lights-live|sensi-live|nest-live)\.json/.test(p)) return null;
    return m[1];
  }

  if (origFetch) {
    g.fetch = function (input, init) {
      var url = typeof input === "string" ? input : (input && input.url) || "";
      var name = feedName(url);
      if (!name) {
        var p = sameOriginPath(url), cm = p && CAM_RE.exec(p);
        if (cm) return getCam(cm[1]).then(function (blobUrl) {
          return blobUrl ? origFetch(blobUrl) : new Response("", { status: 503, statusText: "private feed offline" });
        });
        return origFetch(input, init);
      }
      return getJSON(name).then(function (res) {
        if (res.data) return new Response(JSON.stringify(res.data), { status: 200, headers: { "Content-Type": "application/json", "X-Private-Feed": res.status } });
        return new Response(JSON.stringify({ status: "offline", offline: true, privateFeed: "offline" }), { status: 503, headers: { "Content-Type": "application/json", "X-Private-Feed": "offline" } });
      });
    };
  }

  /* camera stills in markup: <img src="data/nest-snaps/<cam>.jpg"> */
  var BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
  function fixImg(img) {
    var src = img.getAttribute("data-pf-snap") || img.getAttribute("src") || "";  /* data-pf-snap: markup that never hits the static path */
    var p = sameOriginPath(src), m = p && CAM_RE.exec(p);
    if (!m || img.getAttribute("data-pf-cam") === m[1] + "|" + src) return;
    img.removeAttribute("data-pf-snap");
    img.setAttribute("data-pf-cam", m[1] + "|" + src);
    img.setAttribute("src", BLANK);
    getCam(m[1]).then(function (u) {
      if (u) { img.setAttribute("data-pf-cam", m[1] + "|" + u); img.setAttribute("src", u); img.removeAttribute("data-pf-offline"); }
      else { img.setAttribute("data-pf-offline", "1"); note("nest/" + m[1], "offline", 0); }
    });
  }
  function scanImgs(root) { var list = (root || document).querySelectorAll ? (root || document).querySelectorAll("img[src*='nest-snaps/'],img[data-pf-snap]") : []; for (var i = 0; i < list.length; i++) fixImg(list[i]); }
  if (typeof MutationObserver !== "undefined") {
    new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i];
        if (m.type === "attributes" && m.target.tagName === "IMG") fixImg(m.target);
        else for (var j = 0; j < m.addedNodes.length; j++) { var n = m.addedNodes[j]; if (n.nodeType === 1) { if (n.tagName === "IMG") fixImg(n); else scanImgs(n); } }
      }
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["src", "data-pf-snap"] });
  }

  /* offline / stale flag: one calm chip, never demo data */
  function hm(t) { var d = new Date(t); var h = d.getHours() % 12 || 12; return h + ":" + String(d.getMinutes()).padStart(2, "0") + (d.getHours() < 12 ? " AM" : " PM"); }
  var chip = null;
  /* HUBPAIR1 · a screen is paired only with BOTH a device key and a valid hub. Kid boards stay plain (no notice). */
  /* PFCACHE1 · kidBoard() lives at the top (pairing only) */
  function hubNow() { var H = g.HouseHub, o = qs("pfBase"); if (!H) return ""; if (o && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(o) && H.okForKey(o)) return o; return H.lights() || ""; }
  function pairState() { var k = !!token(), h = !!hubNow(); return k && h ? "paired" : (k ? "key-no-hub" : (h ? "hub-no-key" : "none")); }
  function needsPairing() { return !forceOffline && pairState() !== "paired" && !kidBoard(); }
  var pairChip = null, pairWhy = null;
  /* PFCHIP1 (0010, Atlas F4): on a staged board (the single 1920x1080 canvas, scaled to the device) the pairing chip lives
     inside the stage and is sized and placed in canvas px, so a phone or iPad shows exactly the wall's chip, scaled. Before,
     it sat on <body> in device px (92vw, innerWidth): at 430 wide it covered most of a scaled wall. */
  function pfStage() {
    var de = document.documentElement;
    if (!de || de.getAttribute("data-wardos-stage") !== "1") return null;
    return document.querySelector(".wardos-stage");
  }
  function pfCanvas() {
    return pfStage() ? { w: 1920, h: 1080 } : { w: g.innerWidth || 0, h: g.innerHeight || 0 };
  }
  function paintPairing() {
    var root = document.documentElement, ps = pairState();
    try { root.setAttribute("data-pair-state", ps); } catch (_) {}
    try {
      var denied = false;
      for (var fk in state.feeds) if (/401/.test((state.feeds[fk] && state.feeds[fk].why) || "")) denied = true;
      root.setAttribute("data-pair-banner", (!kidBoard() && (needsPairing() || denied)) ? "1" : "0");
    } catch (eB) {}
    var on = needsPairing();
    if (!on) { if (pairChip) { pairChip.style.display = "none"; padForChip(false); } return; }
    if (!pairChip) {
      pairChip = document.createElement("div");
      pairChip.className = "pf-flag pf-flag--pair";
      pairChip.setAttribute("role", "status");
      pairChip.setAttribute("data-pair-needed", "");
      pairChip.style.cssText = "position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483000;padding:10px 18px;border-radius:999px;" +
        "font:700 15px/1.25 Inter,system-ui,sans-serif;letter-spacing:.01em;color:#fff6e4;text-align:center;width:max-content;max-width:min(92vw,560px);box-sizing:border-box;" +
        "background:rgba(120,62,20,.88);border:1px solid rgba(255,214,150,.5);backdrop-filter:blur(8px);pointer-events:none";
      var a = document.createElement("div"); a.textContent = "Needs pairing";
      var b = pairWhy = document.createElement("div"); b.setAttribute("data-pair-why", ""); b.style.cssText = "font-weight:500;font-size:14px;opacity:.85;margin-top:2px";
      pairChip.appendChild(a); pairChip.appendChild(b);
      document.body.appendChild(pairChip);
    }
    pairWhy.textContent = ps === "key-no-hub" ? "This screen has its key but lost the house address. Open a new pairing link here."
      : "Open a pairing link from Dad on this screen, then tap Pair.";
    pairChip.style.display = "block";
    var host = pfStage();
    if (host && pairChip.parentNode !== host) { try { host.appendChild(pairChip); } catch (_) {} }
    padForChip(true);
  }
  /* HUBPAIR1b · the chip never sits over page text. Normal-flow pages: the chip rides in the flow at the top of the page
     (it pushes content down, so nothing is under it at any scroll). Fixed full-screen pages (wall, scenes): the chip stays
     fixed and takes the first band (bottom, top, then scanning down) that covers no text (no page padding there: it would only add scroll room under a fixed scene). */
  var placeT = 0, CTRL = "button,a[href],[role=button],[role=link],input,select,textarea,summary,[onclick],[tabindex]:not([tabindex=\"-1\"])", GAP = 8; /* HUBPAIR1d · [onclick] and focusable [tabindex] boxes (the sheet-today header) are tap targets too */
  /* HUBPAIR1c · Alfred D1/D2: visible controls are occupied space too (the mute button and the W logo drew over or touched
     the chip). floatOnly: only controls that are fixed/absolute themselves or inside a fixed/absolute box (they do not move
     with the page flow). Each one is grown by GAP px so the chip keeps an 8 px gap. Returns { n, bottom } of the hits. */
  function floating(el) {
    /* HUBPAIR1d D2 · position:sticky counts as floating on purpose: a stuck header or bar does not move with the flow either */
    for (var e = el; e && e !== document.body && e.nodeType === 1; e = e.parentElement) {
      var p = g.getComputedStyle(e).position; if (p === "fixed" || p === "absolute" || p === "sticky") return true;
    }
    return false;
  }
  function ctrlUnder(r, floatOnly) {
    var out = { n: 0, bottom: 0 }, all = document.body.querySelectorAll(CTRL);
    for (var i = 0; i < all.length; i++) {
      var el = all[i]; if (el === pairChip || pairChip.contains(el)) continue;
      var cs = g.getComputedStyle(el); if (cs.visibility === "hidden" || cs.display === "none" || +cs.opacity === 0) continue;
      if (el.type === "hidden") continue;
      var q = el.getBoundingClientRect(); if (!q.width || !q.height) continue;
      if (Math.min(q.right + GAP, r.right) > Math.max(q.left - GAP, r.left) && Math.min(q.bottom + GAP, r.bottom) > Math.max(q.top - GAP, r.top)) {
        if (floatOnly && !floating(el)) continue;
        out.n++; if (q.bottom > out.bottom) out.bottom = q.bottom;
      }
    }
    return out;
  }
  function textUnder(r) {
    var n = 0, all = document.body.getElementsByTagName("*");
    for (var i = 0; i < all.length; i++) {
      var el = all[i]; if (el === pairChip || pairChip.contains(el)) continue;
      var own = false; for (var c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 && /\S/.test(c.textContent)) { own = true; break; }
      if (!own) { var dn = el.getAttribute && el.getAttribute("data-n"); if (!dn) continue; }
      var cs = g.getComputedStyle(el); if (cs.visibility === "hidden" || cs.display === "none" || +cs.opacity === 0) continue;
      var q = el.getBoundingClientRect();
      if (q.width && q.height && Math.min(q.right, r.right) > Math.max(q.left, r.left) && Math.min(q.bottom, r.bottom) > Math.max(q.top, r.top)) n++;
    }
    return n;
  }
  /* HUBPAIR1e · images are occupied space too (the WardOS mark sat under the chip on wall.html at 1080x1920): any shown <img>
     under the chip's box (with the same 8 px margin) counts like text, so the chip takes the next free band. */
  /* HUBPAIR1f (0014, Alfred 95fbe44d P1) · a backdrop is not occupied space: an <img> that covers half the screen or more (the
     full-bleed classic plate, 1920x1080) sits under every band, so counting it scored every spot as taken and the chip fell back
     to the bottom, over Family and Kids, once the plate had loaded (and stayed top on a cold load). Only content images count. */
  function imgUnder(r) {
    var n = 0, all = document.body.getElementsByTagName("img"), va = Math.max(1, (g.innerWidth || 0) * (g.innerHeight || 0));
    for (var i = 0; i < all.length; i++) {
      var el = all[i]; if (pairChip.contains(el)) continue;
      var cs = g.getComputedStyle(el); if (cs.visibility === "hidden" || cs.display === "none" || +cs.opacity === 0) continue;
      var q = el.getBoundingClientRect();
      if (q.width * q.height >= va * 0.5) continue;
      if (q.width && q.height && Math.min(q.right, r.right) > Math.max(q.left, r.left) && Math.min(q.bottom, r.bottom) > Math.max(q.top, r.top)) n++;
    }
    return n;
  }
  function placeChip(on) {
    var b = document.body; if (!b || !b.style || !pairChip) return;
    if (!on) return;
    var st = pairChip.style, cs = null;
    try { cs = g.getComputedStyle(b); } catch (_) {}
    /* HUBPAIR1d D1 · wide screens (92vw of 640 px or more): the sub-line stays on one line (chip about 62 px tall, not 79) so it
       fits the bottom band; if the one-line text would still overflow, it wraps as before. Phones keep the 560 px two-line chip. */
    try {
      var cv = pfCanvas(), staged = !!pfStage();
      var wide = cv.w * 0.92 >= 640;
      st.maxWidth = staged ? (wide ? "720px" : "560px") : (wide ? "min(92vw,720px)" : "min(92vw,560px)");
      if (pairWhy) { pairWhy.style.whiteSpace = wide ? "nowrap" : "normal"; if (wide && pairChip.scrollWidth > pairChip.clientWidth + 1) pairWhy.style.whiteSpace = "normal"; }
    } catch (_) {}
    var fixedPage = !!pfStage() || !cs || cs.overflow === "hidden" || cs.overflowY === "hidden" || (cs.display !== "block");
    if (!fixedPage) {
      st.position = "relative"; st.left = st.right = st.bottom = st.top = "auto"; st.transform = "none"; st.margin = "12px auto"; st.display = "block";
      try { if (b.firstChild !== pairChip) b.insertBefore(pairChip, b.firstChild); } catch (_) {}
      /* HUBPAIR1c · a fixed/absolute control over the in-flow chip: drop the chip below it (plus GAP); the page flows down with it */
      try {
        var mt = 12;
        for (var k = 0; k < 4; k++) {
          var cr = pairChip.getBoundingClientRect(), hit = ctrlUnder(cr, true);
          if (!hit.n) break;
          mt += Math.ceil(hit.bottom + GAP - cr.top); st.marginTop = mt + "px";
        }
      } catch (_) {}
      return;
    }
    st.position = "fixed"; st.margin = "0";
    var best = null, wideMW = st.maxWidth, wideWS = pairWhy ? pairWhy.style.whiteSpace : "";
    /* HUBPAIR1d D1 · a spot is [edge, px, side, narrow]. Centered bands first (bottom, top, then scanning down). Wide screens
       whose middle column runs the full height (sheet-today, sheet-chores at 1920) then try the four corners, first at full
       width, then as a 400 px two-line chip that fits the side margin beside the page column. */
    function put(spot) {
      st.top = st.bottom = st.left = st.right = "auto";
      if (spot[2] === "c") { st.left = "50%"; st.transform = "translateX(-50%)"; } else { st.transform = "none"; st[spot[2] === "r" ? "right" : "left"] = "18px"; }
      st.maxWidth = spot[3] ? "400px" : wideMW;
      if (pairWhy) pairWhy.style.whiteSpace = spot[3] ? "normal" : wideWS;
      st[spot[0]] = spot[1];
    }
    try {
      var spots = [["bottom", "18px", "c"], ["top", "12px", "c"]], pc = pfCanvas(), vh = pc.h, sc = pfStage() ? (pairChip.getBoundingClientRect().width / Math.max(1, pairChip.offsetWidth) || 1) : 1;
      put(spots[0]); var ch = (pairChip.getBoundingClientRect().height || 0) / sc;
      for (var y = 36; y + ch + 18 < vh; y += 24) spots.push(["top", y + "px", "c"]); /* first free band, scanning down */
      if (pc.w * 0.92 >= 640) [0, 1].forEach(function (nw) { ["r", "l"].forEach(function (sd) { spots.push(["bottom", "18px", sd, nw]); spots.push(["top", "12px", sd, nw]); }); });
      spots.some(function (spot) {
        put(spot);
        var cr = pairChip.getBoundingClientRect(), gr = { left: cr.left - GAP, right: cr.right + GAP, top: cr.top - GAP, bottom: cr.bottom + GAP };
        var n = (textUnder(gr) + imgUnder(gr)) * 1000 + ctrlUnder(cr, false).n; /* text first (with the same 8 px margin, so a settling plank cannot creep under), then controls */
        if (!best || n < best.n) best = { spot: spot, n: n };
        return n === 0;
      });
      if (best.n !== 0) best = { spot: spots[0], n: best.n }; /* HUBPAIR1d D1 · no free band at all: fall back to the bottom, never top 12 over the header */
      put(best.spot);
    } catch (_) {}
  }
  function padForChip(on) {
    placeChip(on);
    if (on && !placeT) { placeT = 1; try { g.addEventListener("resize", function () { if (pairChip && pairChip.style.display !== "none") placeChip(true); });
      var again = function () { if (pairChip && pairChip.style.display !== "none") placeChip(true); };
      g.addEventListener("load", function () { [400, 1500, 4000, 8000].forEach(function (ms) { setTimeout(again, ms); }); });
      /* HUBPAIR1f · re-place as soon as any image (the plate, the mark) finishes, so the chip settles on the final layout */
      var raf = 0; document.addEventListener("load", function (e) { if (!e || !e.target || e.target.tagName !== "IMG" || raf) return;
        raf = 1; (g.requestAnimationFrame || setTimeout)(function () { raf = 0; again(); }); }, true); } catch (_) {} }
  }
  function paintFlag() {
    var root = document.documentElement;
    if (!root) return;
    root.classList.toggle("pf-offline", state.status === "offline");
    root.classList.toggle("pf-stale", state.status === "stale");
    for (var cf in CAL_FEEDS) { var sf = state.feeds[cf]; root.classList.toggle("pf-off-" + cf, !!(sf && sf.status === "offline")); } /* HOLD1 B2 */
    var show = state.status === "offline" || (state.status === "stale" && Date.now() - state.lastOk > STALE_SHOW);
    if (!document.body) { document.addEventListener("DOMContentLoaded", paintFlag, { once: true }); return; }
    /* WGQUIET1 · Atlas P1: no offline / pairing / status pill on any board. A missing feed shows the awake board silently;
       the state stays readable for QA on <html data-feed-status>. */
    /* HUBPAIR1 · "unpaired" also when the key is saved but no valid hub (was reported as plain offline) */
    try { document.documentElement.setAttribute("data-feed-status", show ? (pairState() !== "paired" && !forceOffline ? "unpaired" : state.status) : "live"); } catch (_) {}
    if (chip) chip.style.display = "none";
    /* HUBPAIR1 · WGQUIET1 stays for offline / stale, but a Dad screen that cannot pair is no longer masked as Ready */
    paintPairing();
  }
  /* PFCHIP1 (0010, Atlas F4): WGQUIET1 returned before the offline / stale status chip was ever built, so that chip, its
     phone-only placement (matchMedia max-width:700 under the kid header) and its CSS could never run. They are removed; the
     pairing chip above is the only pf-flag, and on a staged board it is sized in canvas px inside the stage. */
  var css = document.createElement("style");
  css.setAttribute("data-private-feed", "");
  /* PRIVFEED1 · offline: no kid time rows, no camera stills, no leave-by times (fail closed) */
  /* HOLD1 B2 · kids-data.js fills all 8 mounts from kids-week.json, so they hide when kids-week has no data (not on the page flag) */
  /* HOLD1 E1.2 · prism-face.css forces the kid hero and ahead rows to display:flex!important with an id in the selector
     (html.kw-root:not(#hf-wall-off) body.kw-on #sec-days > .consume-ahead: two ids), which outranked this hide, so the
     mounts stayed shown (empty) with kids-week offline. Three :not(#pf-none) give it three ids so the hide wins on every
     board; #pf-none never exists. */
  var KW_HIDE = ["today-events", "sports", "school", "appointments", "consume-next", "consume-ahead", "dan-leave", "dan-week"]
    .map(function (m) { return "html.pf-off-kids-week [data-mount-" + m + "]:not(#pf-none):not(#pf-none):not(#pf-none)"; }).join(",");
  css.textContent = KW_HIDE + "{display:none!important}" +
    "img[data-pf-offline]{visibility:hidden}" +
    /* HOLD1 B4 · the as-of cue: quiet, one line, never a touch target; 16 px (the wall floor, above the 14 px phone and kid floor) */
    "[data-pf-asof]{display:block;margin:0;padding:0;font-family:inherit;font-size:16px!important;line-height:1.3;font-weight:600;letter-spacing:.02em;" +
    "white-space:nowrap;opacity:.78;pointer-events:none;text-align:right}" +
    "[data-pf-asof][hidden]{display:none!important}";
  (document.head || document.documentElement).appendChild(css);
  document.addEventListener("DOMContentLoaded", function () { scanImgs(document); });
  /* HUBPAIR1 · the pairing notice does not wait for a feed answer */
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { paintPairing(); }, { once: true }); else if (document.body) paintPairing();

  g.PrivateFeed = { hasHub: function () { return !!(g.HouseHub && (g.HouseHub.lights() || (qs("pfBase") && g.HouseHub.okForKey(qs("pfBase"))))); }, get: getJSON, cam: getCam, needsPairing: needsPairing, pairState: pairState, canSnap: function () { return !forceOffline && !!token() && !!origFetch; }, bindSnap: function (img, url) { img.setAttribute("data-pf-snap", url); fixImg(img); }, /* PRIVFEED3 · cam stills never hit the static path */ state: function () { return state; }, names: loadNames,
    /* HOLD1 */ asOf: asOf, asOfPaint: paintAsOf, revoked: function () { return revokedF; }, dropped: function (n) { if (n) return !!droppedF[n]; for (var k in droppedF) if (droppedF[k]) return true; return false; }, _hubBase: hubBase, retrySteps: RETRY_STEPS };
})(window);
