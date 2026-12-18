/* MONTHFX1 · ONE shared month overlay for every board: each board keeps its base theme (kid worlds, v5.2 night scene) and this merges on top.
   October keeps the footage coat. November and December are a code-drawn coat from month-theme/season-math.js
   (late harvest into cold, then living snow and window lights through the 25th). ?month=10 (1-12) or ?month=0 (off).
   ?now=<iso> pins the coat the same way the living house clock does. Photoreal layers only, calm motion, never takes taps. */
(function () {
  var q = new URLSearchParams(location.search);
  var base = ((document.currentScript && document.currentScript.src) || "month-theme/month-overlay.js").replace(/month-theme\/month-overlay\.js.*$/, "");
  /* NOSPOOK1 (Atlas + Prism, Nov 23): the v5.2 porch engine on wall.html is Halloween art (graves, skeletons, jack-o'-lanterns,
     bats, witches, ghosts, spooky one-shot sounds). It belongs to October only. In any other month (by the real date, or a
     ?now= / ?month= pin) the engine's layers are hidden (month-overlay.css, html[data-halloween=off]), its loop video is paused,
     its sound bank stays silent, and a season plate sits underneath. December (DECPLATE1) uses the pinned Dec plate, not the harvest plate. Runs even with ?month=0. */
  (function noSpook() {
    if (!(window.VID && document.getElementById("bg") && document.getElementById("gl"))) return;
    var when = seasonDate();
    if (ctDate(when)[1] === 10) return;
    var html = document.documentElement;
    html.setAttribute("data-halloween", "off");
    var phone = !(document.documentElement.getAttribute("data-wardos-stage") === "1" || document.querySelector('script[src*="wardos-stage.js"]')) && (window.innerWidth || 0) < 700; /* CANVASJS1 */
    var month = ctDate(when)[1];
    var plate = month === 12
      ? base + "assets/month-theme/december/bg-wall-dec-" + novPhase(when) + ".webp"
      : base + "month-theme/november/" + (phone ? "phone-" : "wall-") + novPhase(when) + ".webp";
    html.style.setProperty("--km-bg", "url(\"" + plate + "\")");
    var held = document.getElementById("pass1-nov-plate");
    if (held) held.src = plate;
    try { var V = document.getElementById("bg"); if (V && V.pause) V.pause(); } catch (eV) { /* already quiet */ }
    /* the engine's sound bank (night bed, owl, howl, moan, whisper, bone, bats, caw) is Halloween, so off-season it stays silent */
    if (typeof window.sndInit === "function") window.sndInit = function () {};
    if (typeof window.snd === "function") window.snd = function () {};
  })();
  if (q.get("month") === "0") return;
  var RM = matchMedia("(prefers-reduced-motion: reduce)");
  var THEMES = {
    10: { cls: "km-oct", vids: [["km-bats", "night/media/bats-matte.mp4"], ["km-fog", "night/media/smoke-black.mp4"], ["km-embers", "night/media/embers-black.mp4"]], glow: true, grade: true }
  };
  function seasonDate() {
    if (q.get("now")) {
      var pinned = new Date(q.get("now"));
      if (!isNaN(+pinned)) return pinned;
    }
    if (q.has("month")) {
      var m = parseInt(q.get("month"), 10);
      if (m >= 1 && m <= 12) {
        var y = new Date().getFullYear();
        try { y = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric" }).format(new Date())); } catch (eY) { /* keep local year */ }
        return new Date(Date.UTC(y, m - 1, 15, 18, 0, 0));
      }
    }
    return new Date();
  }
  function specNow() {
    var S = window.MonthSeason;
    return (S && S.decide) ? S.decide(seasonDate()) : { id: "other", cold: 0, flakes: 0, snow: 0, lit: 0, windows: 0 };
  }
  var spec = specNow();
  window.WardSunPhase = novPhase;   /* SUNCLOCK1 · the one clock, readable by tests and other layers */
  if (spec.id === "november") { mountNovember(); return; }
  if (spec.id === "december") { mountCoat(spec); return; }
  /* SUNCLOCK1 · ONE day/night clock for every art layer (hero window, hub wall plate --wg-hubbg, data-nov-phase -> 4 person tiles):
     Overland Park sunrise/sunset (city center to 0.1 deg: 38.9 N, 94.7 W) for the America/Chicago date, computed here with the standard sunrise equation
     (NOAA/Meeus low-precision, -0.833 deg horizon; no network). Night = sunset to the next sunrise. Dusk = the last 20 min before
     sunset (kept short so mid-afternoon stays day); there is no dawn band: at sunrise the board goes straight to morning. */
  function ctDate(d) {
    try {
      var p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(d), o = {};
      for (var i = 0; i < p.length; i++) o[p[i].type] = Number(p[i].value);
      if (o.year && o.month && o.day) return [o.year, o.month, o.day];
    } catch (e) { /* local date */ }
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()];
  }
  function sunTimes(y, m, day) {
    var R = Math.PI / 180, lat = 38.9, lon = -94.7;
    var n = Math.round(Date.UTC(y, m - 1, day, 12) / 864e5 + 2440587.5 - 2451545);
    var J = n - lon / 360, M = (357.5291 + 0.98560028 * J) % 360;
    var C = 1.9148 * Math.sin(M * R) + 0.02 * Math.sin(2 * M * R) + 0.0003 * Math.sin(3 * M * R);
    var lam = (M + C + 180 + 102.9372) % 360;
    var tr = 2451545 + J + 0.0053 * Math.sin(M * R) - 0.0069 * Math.sin(2 * lam * R);
    var dec = Math.asin(Math.sin(lam * R) * Math.sin(23.4397 * R));
    var w = Math.acos((Math.sin(-0.833 * R) - Math.sin(lat * R) * Math.sin(dec)) / (Math.cos(lat * R) * Math.cos(dec))) / R;
    var ms = function (jd) { return (jd - 2440587.5) * 864e5; };
    return { rise: ms(tr - w / 360), set: ms(tr + w / 360) };
  }
  function novPhase(d) {
    var c = ctDate(d), s = sunTimes(c[0], c[1], c[2]), t = d.getTime();
    if (t < s.rise || t >= s.set) return "night";
    if (t >= s.set - 20 * 60000) return "dusk";
    return "morning";
  }
  function mountNovember() {
    function go() {
      var when = seasonDate();
      var phase = novPhase(when);
      var phone = !(document.documentElement.getAttribute("data-wardos-stage") === "1" || document.querySelector('script[src*="wardos-stage.js"]')) && (window.innerWidth || 0) < 700;
      var art = phase === "night" ? "night" : phase === "dusk" ? "dusk" : "morning";
      var wallArt = phase === "night" ? "night" : phase === "dusk" ? "dusk" : "day";
      var plate = base + "month-theme/november/" + (phone ? "phone-" + art : "wall-" + wallArt) + ".webp";
      var kidPage = /\/kid-[a-z]+/.test(location.pathname || "") || !!(document.body && document.body.hasAttribute("data-kid-world"));
      var wall = /sheet-index\.html$/.test(location.pathname || "");
      document.documentElement.setAttribute("data-month-theme", "11");
      document.documentElement.setAttribute("data-nov-phase", phase);
      document.documentElement.setAttribute("data-scene-phase", phase);
      document.documentElement.setAttribute("data-sun-phase", phase);
      if (wall) document.querySelectorAll("iframe.night52-scene").forEach(function (fr) {
        fr.removeAttribute("src");
        fr.style.display = "none";
      });
      if (wall && !kidPage) document.documentElement.style.setProperty("--km-bg", "url(\"" + plate + "\")");
      /* Wall plate follows novPhase: morning is wall-day, dusk is wall-dusk, night is wall-night. */
      if (wall && !kidPage && !phone) document.documentElement.style.setProperty("--wg-hubbg", "url(\"" + base + "month-theme/november/wall-" + wallArt + ".webp\")");
      if (wall && !kidPage && !phone && !q.get("now") && !q.has("month") && typeof setInterval === "function") {
        var lastTouch = Date.now();
        ["pointerdown", "touchstart", "keydown"].forEach(function (t) { document.addEventListener(t, function () { lastTouch = Date.now(); }, { capture: true, passive: true }); });
        setInterval(function () {
          if (novPhase(new Date()) === document.documentElement.getAttribute("data-nov-phase")) return;
          if (Date.now() - lastTouch < 60000) return;
          var open = [].some.call(document.querySelectorAll('dialog, [aria-modal="true"], [role="dialog"]'), function (el) { return el.getClientRects().length > 0; });
          if (open) return;
          var G = "house-fresh:last", last = 0;
          try { last = Number(sessionStorage.getItem(G)) || 0; } catch (eG) { /* no storage */ }
          if (Date.now() - last < 45000) return;
          try { sessionStorage.setItem(G, String(Date.now())); } catch (eS) { /* no storage */ }
          location.reload();
        }, 60000);
      }
      /* CINELEAF1 (Prism ruling via Atlas, Nov 23): under ?look=cinema the plate plus the window snow is the whole look, so the
         November coat's leaves (the km-fall leaf sheet, the 14 km-leaf sprites) and its warm glow are suppressed, not masked: the
         layer is mounted empty (data-cinema-bare) and nothing is drawn. Off cinema this layer is unchanged.
         Pass 1 mounts this layer on the hub. The porch (wall.html) mounts it too so the same rule holds there. */
      var leafHost = wall || /\/wall\.html$/.test(location.pathname || "");
      var bare = document.documentElement.getAttribute("data-look") === "cinema";
      if (leafHost && !document.getElementById("km-nov")) {
        var L = document.createElement("div");
        L.id = "km-nov";
        L.className = "km-layer km-nov" + (document.querySelector(".kw-canvas") ? " km-kid" : "");
        L.setAttribute("aria-hidden", "true");
        L.style.zIndex = "1";
        if (bare) L.setAttribute("data-cinema-bare", "1");
        if (!bare) {
          var fall = document.createElement("div");
          fall.className = "km-fall";
          L.appendChild(fall);
          var glow = document.createElement("div");
          glow.className = "km-glow r";
          L.appendChild(glow);
          if (!RM.matches) {
            for (var i = 0; i < 14; i++) {
              var leaf = document.createElement("i");
              leaf.className = "km-leaf b0";
              leaf.style.left = ((i * 7.1) % 100) + "%";
              leaf.style.animationDelay = (-i * 2.4) + "s";
              leaf.style.backgroundImage = "url(\"" + base + "month-theme/november/leaves/leaf-nov-" + (i % 8) + "-24x24.webp\")";
              L.appendChild(leaf);
            }
          }
        }
        if (document.body) document.body.insertBefore(L, document.body.firstChild);
      }
      var fig = document.querySelector(".hub-window");
      if (fig) {
        var winPhase = phase === "night" ? "night" : phase === "dusk" ? "dusk" : "day";
        if (fig.setAttribute) fig.setAttribute("data-sun-phase", phase);
        var img = fig.querySelector("img");
        if (!img) { img = document.createElement("img"); img.alt = ""; img.width = 900; img.height = 864; fig.appendChild(img); }
        /* DECHUB1: follow the real month, never a November hardcode. */
        var isDec = document.documentElement.getAttribute("data-month-theme") === "12";
        var hub = isDec
          ? "assets/month-theme/december/hub/hub-window-" + (winPhase === "day" ? "frost" : winPhase) + "-900x864.webp"
          : "month-theme/november/hub-window-" + winPhase + "-900x864.webp";
        var cur = img.getAttribute ? img.getAttribute("src") : img.src;
        if (cur !== hub) img.src = hub;
      }
      document.querySelectorAll(".tile, #house-wx, #hub-spotify-tile, #index-sensi-chip, .hub-cam, #hub-offline-line").forEach(function (el) {
        if (el && el.setAttribute) el.setAttribute("data-sun-phase", phase);
      });
    }
    function arm() { go(); }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", arm); else arm();
  }
  var m = q.has("month") ? parseInt(q.get("month"), 10) : new Date().getMonth() + 1;
  var t = THEMES[m]; if (!t) return;
  function mount() {
    var L = document.createElement("div"); L.className = "km-layer " + t.cls + (document.querySelector(".kw-canvas") ? " km-kid" : ""); L.setAttribute("aria-hidden", "true");
    if (t.grade) { var g = document.createElement("div"); g.className = "km-grade"; L.appendChild(g); }
    if (t.glow) ["l", "r"].forEach(function (s) { var d = document.createElement("div"); d.className = "km-glow " + s; L.appendChild(d); });
    var vids = t.vids.map(function (p) {
      var v = document.createElement("video"); v.className = "km-vid " + p[0]; v.muted = true; v.loop = true; v.playsInline = true; v.setAttribute("playsinline", "");
      v.preload = "metadata"; v.dataset.src = base + p[1]; v.playbackRate = 0.8;
      v.onerror = function () { v.classList.remove("on"); v.removeAttribute("src"); try { v.load(); } catch (_) {} };   /* LHVID1: a load error drops the player quietly (it only shows once frames load) */
      v.addEventListener("loadeddata", function () { v.classList.add("on"); }, { once: true });
      L.appendChild(v); return v;
    });
    /* LHVID1 · set the sources only when night/media/caps.json says the videos are reachable (the proxy); Pages never requests an mp4 */
    fetch(base + "night/media/caps.json", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (j && j.video === true) { vids.forEach(function (v) { v.src = v.dataset.src; }); sync(); }
    }).catch(function () {});
    function sync() { vids.forEach(function (v) { if (!v.getAttribute("src")) return; if (RM.matches || document.hidden) v.pause(); else v.play().catch(function () {}); }); }
    RM.addEventListener && RM.addEventListener("change", sync); document.addEventListener("visibilitychange", sync);
    /* sits right above each board's base layer and under its UI */
    var kw = document.querySelector(".kw-canvas"), fr = document.querySelector("iframe.night52-scene"), fx = document.getElementById("fx");
    if (kw) { L.style.zIndex = "2"; kw.parentNode.insertBefore(L, kw.nextSibling); }
    else if (fr) { L.style.zIndex = "-1"; fr.parentNode.insertBefore(L, fr.nextSibling); }
    else if (fx) { L.style.zIndex = "auto"; fx.parentNode.insertBefore(L, fx.nextSibling); }
    else { L.style.zIndex = "0"; document.body.insertBefore(L, document.body.firstChild); }
    document.documentElement.setAttribute("data-month-theme", String(m));
    setTimeout(sync, 300);
  }
  function ready() { return document.querySelector(".kw-canvas,iframe.night52-scene,#fx"); }
  function go() { if (ready()) mount(); else { var n = 0, iv = setInterval(function () { if (ready() || ++n > 40) { clearInterval(iv); mount(); } }, 100); } }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();

  function mountCoat(sp) {
    /* DECHUB1: mark the month at once so first paint already uses the December tiles; the coat layer can wait for its host, the art can't. */
    document.documentElement.setAttribute("data-month-theme", sp.id === "december" ? "12" : "11");
    function place(L) {
      var kw = document.querySelector(".kw-canvas"), fr = document.querySelector("iframe.night52-scene"), fx = document.getElementById("fx");
      var mode = kw ? "kid" : fr ? "scene" : "board";
      L.classList.add(mode === "kid" ? "km-kid" : mode === "scene" ? "km-scene" : "km-board");
      if (kw) { L.style.zIndex = "2"; kw.parentNode.insertBefore(L, kw.nextSibling); }
      else if (fr) { L.style.zIndex = "1"; fr.parentNode.insertBefore(L, fr.nextSibling); }
      else if (fx) { L.style.zIndex = "1"; fx.parentNode.insertBefore(L, fx.nextSibling); }
      /* SNOWIN1: on the hub the coat sits above the room plate (#wd1-bg and #acer-cover, z 0, later in the body) and under the stage (z 1,
         later still), or its window snow never shows; what it may paint there is decided per frame by cinemaWin */
      else { L.style.zIndex = hubPage() ? "1" : "0"; if (document.body) document.body.insertBefore(L, document.body.firstChild); }
      return mode;
    }
    function paintDecSun() {
      if (sp.id !== "december") return;
      var phase = novPhase(seasonDate());
      var root = document.documentElement;
      var winPhase = phase === "night" ? "night" : phase === "dusk" ? "dusk" : "day";
      root.setAttribute("data-nov-phase", phase);
      root.setAttribute("data-scene-phase", phase);
      root.setAttribute("data-sun-phase", phase);
      var onHub = /sheet-index\.html$/.test(location.pathname || "");
      if (onHub) {
        var fig = document.querySelector(".hub-window");
        if (fig) {
          fig.setAttribute("data-sun-phase", phase);
          var img = fig.querySelector("img");
          if (!img) { img = document.createElement("img"); img.alt = ""; img.width = 900; img.height = 864; fig.appendChild(img); }
          /* DECHUB1 (Prism, Dec 2): December hub window = the snow-village porch slots (frost by day, dusk, night). Never November art in December. */
          var hub = sp.id === "december"
            ? "assets/month-theme/december/hub/hub-window-" + (winPhase === "day" ? "frost" : winPhase) + "-900x864.webp"
            : "month-theme/november/hub-window-" + winPhase + "-900x864.webp";
          if (img.getAttribute("src") !== hub) img.setAttribute("src", hub);
        }
        document.querySelectorAll(".tile").forEach(function (el) { if (el && el.setAttribute) el.setAttribute("data-sun-phase", phase); });
      }
      /* DECPLATE1 / DECCOVER1: cinema off, every stage page gets this phase's December plate. Never a November plate. */
      if (root.getAttribute("data-look") === "cinema") return;
      var decFile = base + "assets/month-theme/december/bg-wall-dec-" + phase + ".webp";
      root.style.setProperty("--wg-hubbg", "url(\"" + decFile + "\")");
      if (window.WardosStage && typeof WardosStage.repaint === "function") {
        try { WardosStage.repaint(); } catch (ePaint) { /* the style observer paints it */ }
      }
      var heldPlate = document.getElementById("pass1-nov-plate");
      if (heldPlate) heldPlate.src = decFile;
    }
    function goCoat() {
      paintDecSun();
      if (!paintDecSun.armed && !q.get("now") && !q.has("month") && typeof setInterval === "function") {
        paintDecSun.armed = true;
        setInterval(paintDecSun, 60000);
      }
      if (document.getElementById("km-coat")) return;
      var L = document.createElement("div");
      L.id = "km-coat";
      L.className = "km-layer " + (sp.id === "december" ? "km-dec" : "km-nov");
      L.setAttribute("aria-hidden", "true");
      var cv = document.createElement("canvas");
      cv.className = "km-paint";
      L.appendChild(cv);
      var mode = place(L);
      document.documentElement.setAttribute("data-month-theme", sp.id === "december" ? "12" : "11");
      document.documentElement.setAttribute("data-season-id", sp.id);
      document.documentElement.setAttribute("data-season-lit", String(sp.lit || 0));
      document.documentElement.setAttribute("data-season-cold", String(sp.cold || 0));
      /* DECSYNC1: December uses the same novPhase clock as November. The phase
         attributes drive the kid tiles. The hub window and --wg-hubbg follow it,
         and setting the variable repaints the cover canvas. */
      paintDecSun();
      var ctx = cv.getContext("2d");
      var raf = 0, t0 = 0;
      function size() {
        var dpr = Math.min(2, window.devicePixelRatio || 1);
        /* CANVASJS1: inside the 1920 stage the coat covers the canvas, not a window-sized corner of it (Dad 1180 black box) */
        var inStage = !!(L.closest && L.closest(".wardos-stage"));
        var w = inStage ? 1920 : (window.innerWidth || 1), h = inStage ? 1080 : (window.innerHeight || 1);
        cv.width = Math.max(1, Math.round(w * dpr));
        cv.height = Math.max(1, Math.round(h * dpr));
        cv.style.width = w + "px";
        cv.style.height = h + "px";
        return { w: cv.width, h: cv.height, dpr: dpr };
      }
      function frame(now) {
        var box = size();
        var t = RM.matches ? 0 : ((now || 0) - t0) / 1000;
        drawCoat(ctx, box.w, box.h, sp, t, mode);
        if (!RM.matches && !document.hidden) raf = requestAnimationFrame(frame);
      }
      function start() { cancelAnimationFrame(raf); t0 = performance.now(); frame(t0); }
      RM.addEventListener && RM.addEventListener("change", start);
      document.addEventListener("visibilitychange", function () { if (!document.hidden) start(); });
      window.addEventListener("resize", start);
      window.addEventListener("wardos-panemask", start); /* PANEMASK1: redraw once the glass mask is in */
      /* SNOWIN1: on the hub the room plate (#wd1-bg) mounts on DOMContentLoaded and comes down out of season (wardos-deck.js recheck),
         either side of a coat frame; redraw when it comes or goes (reduced motion has no loop to pick it up) */
      if (hubPage() && typeof MutationObserver === "function" && document.body) {
        var roomUp = !!document.getElementById("wd1-bg");
        new MutationObserver(function () { var up = !!document.getElementById("wd1-bg"); if (up !== roomUp) { roomUp = up; start(); } })
          .observe(document.body, { childList: true });
      }
      start();
    }
    function hostReady() { return document.querySelector(".kw-canvas,iframe.night52-scene,#fx"); }
    function kick() {
      if (hostReady()) { goCoat(); return; }
      var n = 0, iv = setInterval(function () { if (hostReady() || ++n > 40) { clearInterval(iv); goCoat(); } }, 100);
    }
    paintDecSun();
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", kick);
    else kick();
  }

  /* COATWIN1 (P2-5, Atlas rule A + Alfred conditions, Nov 23) + PANEMASK1 (Atlas Nov 23 10:26, Prism): under ?look=cinema the coat's
     snow lives ONLY on the window glass of Prism's pane mask (WardosScene.paneMask, art/cinema/xmas-2026/window-pane-alpha-1920x1080.png),
     and its snowbank only on the sill line WardosScene.PANE_SILL. Until the mask is loaded (or with no scene), cinema gets no coat snow. */
  var coatLayer = null;
  /* SNOWIN1 (Dan Dec 6 4:53 PM: "It's snowing in the house too."; Atlas GO Dec 15 6:01 PM): the December coat snows only on glass or
     outdoors, never on the room, tree, stairs or floor. Which coat a board gets:
     - cinema (wall.html): unchanged, WardosScene's pane mask and PANE_SILL (COATWIN1 / PANEMASK1);
     - the room plate is up (#wd1-bg, mounted by wardos-deck.js on the hub; the loop, its poster and the reduced-motion still all show
       the same room): the cinema rule. The hub has no WardosScene, so the coat loads Prism's pane mask itself (roomPane) and uses the
       same sill line as a literal (the snowin1 test checks it against WardosScene.PANE_SILL);
     - the hub in December with no #wd1-bg (deck not mounted yet, mount failed, or a clock split): the porch webp shows, but the room can
       come back on any frame, so the coat paints nothing there, never snow where the room sits and never the window-shaped snow;
     - everything else (the sheets, the classic wall, the kid boards, every other month): unchanged, the full coat (false).
     null = paint no snow (no mask yet, or the hub fallback); fail closed. */
  var ROOM = null;   /* filled lazily: the first coat frame can run before this line is reached (var hoisting) */
  function hubPage() { return /(?:^|\/)sheet-index\.html$/.test(location.pathname || ""); }
  function roomPane() {
    if (ROOM) return ROOM.ready ? ROOM : null;
    ROOM = { ready: false, canvas: null, bbox: null };
    var img = new Image();
    img.onload = function () {
      var c = document.createElement("canvas"); c.width = 1920; c.height = 1080;
      var g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(img, 0, 0, 1920, 1080);
      var d = g.getImageData(0, 0, 1920, 1080), px = d.data, x0 = 1920, x1 = -1, y0 = 1080, y1 = -1, i, x, y;
      for (i = 0; i < 1920 * 1080; i++) {
        if (px[i * 4] > 127) {
          x = i % 1920; y = (i / 1920) | 0;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = px[i * 4 + 3] = 255;
        } else px[i * 4 + 3] = 0;
      }
      if (x1 < 0) return;   /* an empty mask: no glass, no room snow */
      g.putImageData(d, 0, 0);
      ROOM.canvas = c; ROOM.bbox = { x0: x0, x1: x1 + 1, y0: y0, y1: y1 + 1 }; ROOM.ready = true;
      try { window.dispatchEvent(new Event("wardos-panemask")); } catch (e) { /* the next frame picks it up */ }
    };
    img.src = base + "art/cinema/xmas-2026/window-pane-alpha-1920x1080.png";   /* a load error leaves ROOM not ready: no room snow */
    return null;
  }
  function cinemaWin(W, H, mode, dec) {
    var m, l;
    if (document.documentElement.getAttribute("data-look") === "cinema") {
      var S = window.WardosScene;
      m = S && S.paneMask && S.paneMask();
      if (!m || !S.PANE_SILL) return null;
      l = S.PANE_SILL;
    } else if (mode !== "kid" && document.getElementById("wd1-bg")) {
      m = roomPane();
      if (!m) return null;
      l = { x0: 482, x1: 765, y0: 694, y1: 706 };
    } else if (dec && mode !== "kid" && hubPage()) {
      return null;
    } else return false;
    var kx = W / 1920, ky = H / 1080, b = m.bbox;
    return { x0: b.x0 * kx, y0: b.y0 * ky, w: (b.x1 - b.x0) * kx, h: (b.y1 - b.y0) * ky, mask: m.canvas,
      sill: { x0: l.x0 * kx, y0: l.y0 * ky, w: (l.x1 - l.x0) * kx, h: (l.y1 - l.y0) * ky } };
  }
  function drawCoat(ctx, W, H, sp, t, mode) {
    var cw = cinemaWin(W, H, mode, sp.id === "december");
    var veil = mode === "scene" ? 0.42 : mode === "kid" ? 0.62 : 1;
    ctx.clearRect(0, 0, W, H);
    /* COATWIN2 (P2-6, Atlas Nov 23 10:22 + Alfred ADDENDUM-2): under cinema Prism's graded plate IS the look, so the coat paints
       nothing but the window-boxed snow and its sill: no sky veil, no glow orb, no stick trees, no lit windows. Off cinema: unchanged. */
    if (cw === false) {
    var sky = ctx.createLinearGradient(0, 0, 0, H);
    if (sp.id === "december") {
      sky.addColorStop(0, "rgba(6,12,28," + (0.16 * veil) + ")");
      sky.addColorStop(0.55, "rgba(10,18,32," + (0.1 * veil) + ")");
      sky.addColorStop(1, "rgba(18,24,32," + (0.22 * veil) + ")");
    } else {
      var warm = 1 - (sp.cold || 0);
      sky.addColorStop(0, "rgba(48,22,8," + ((0.04 + warm * 0.14) * veil) + ")");
      sky.addColorStop(0.45, "rgba(16,24,36," + ((0.06 + (sp.cold || 0) * 0.12) * veil) + ")");
      sky.addColorStop(1, "rgba(28,20,12," + (0.14 * veil) + ")");
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    var sunX = W * (sp.id === "december" ? 0.22 : 0.78 - (sp.cold || 0) * 0.12);
    var sunY = H * (0.16 + (sp.cold || 0) * 0.08);
    var rad = Math.min(W, H) * (sp.id === "december" ? 0.22 : 0.28);
    var glow = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, rad);
    if (sp.id === "december") {
      glow.addColorStop(0, "rgba(232,238,255,0.55)");
      glow.addColorStop(0.35, "rgba(180,198,230,0.18)");
      glow.addColorStop(1, "rgba(180,198,230,0)");
    } else {
      glow.addColorStop(0, "rgba(255,196,110," + (0.28 + (1 - (sp.cold || 0)) * 0.4) + ")");
      glow.addColorStop(0.4, "rgba(255,120,40,0.12)");
      glow.addColorStop(1, "rgba(255,120,40,0)");
    }
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(sunX, sunY, rad, 0, Math.PI * 2); ctx.fill();

    var groundTop = mode === "kid" ? H * 0.82 : H * 0.72;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, mode === "kid" ? H * 0.78 : 0, W, H);
    ctx.clip();
    ctx.globalAlpha = 0.55 * veil;
    ctx.strokeStyle = sp.id === "december" ? "#101820" : "#1c140e";
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = Math.max(1.5, W * 0.002);
    var baseY = mode === "kid" ? H * 0.9 : H * 0.8;
    for (var i = 0; i < 8; i++) {
      var tx = ((i + 0.35) / 8) * W;
      var th = H * (0.1 + (i % 3) * 0.035) * (mode === "kid" ? 0.55 : 1);
      ctx.beginPath();
      ctx.moveTo(tx, baseY);
      ctx.lineTo(tx - W * 0.004, baseY - th);
      ctx.lineTo(tx + W * 0.004, baseY - th);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(tx, baseY - th * 0.62);
      ctx.quadraticCurveTo(tx - W * 0.03, baseY - th * 0.78, tx - W * 0.05, baseY - th * 0.48);
      ctx.moveTo(tx, baseY - th * 0.42);
      ctx.quadraticCurveTo(tx + W * 0.028, baseY - th * 0.6, tx + W * 0.046, baseY - th * 0.36);
      ctx.stroke();
    }
    ctx.restore();
    }

    var depth = sp.id === "december" ? (sp.snow || 0.35) : (sp.cold || 0) * 0.45;
    var packH = H * (0.045 + depth * (mode === "kid" ? 0.06 : 0.11));
    var frost = ctx.createLinearGradient(0, H - packH, 0, H);
    frost.addColorStop(0, "rgba(255,255,255,0)");
    frost.addColorStop(1, "rgba(236,242,250," + (0.18 + depth * 0.55) + ")");
    if (cw === false) {
      ctx.fillStyle = frost;
      ctx.fillRect(0, H - packH, W, packH);
    } else if (cw) {
      /* SILLFLAT1: the sill bank is flat per-row bands, not a canvas gradient. A GPU 2D canvas dithers gradients differently
         frame to frame (and after a readback), which moved a whole sill row between reads (cloud run 67be327a, outside 283). */
      var sTop = Math.round(cw.sill.y0), sBot = Math.round(cw.sill.y0 + cw.sill.h), sA = 0.18 + depth * 0.55, sy0;
      for (sy0 = sTop; sy0 < sBot; sy0++) {
        ctx.fillStyle = "rgba(236,242,250," + (sA * (sy0 - sTop + 0.5) / (sBot - sTop)).toFixed(3) + ")";
        ctx.fillRect(Math.round(cw.sill.x0), sy0, Math.round(cw.sill.w), 1);
      }
    }

    if (cw === false) {
    var nWin = sp.id === "december" ? 8 : 2;
    var litN = sp.id === "december" ? Math.max(0, Math.round(((sp.lit || 0) / 25) * 8)) : 2;
    if (sp.id === "december" && (sp.lit || 0) > 0 && litN < 1) litN = 1;
    var ww = Math.max(8, Math.min(W * 0.028, 28));
    var gap = ww * 0.7;
    var total = nWin * ww + (nWin - 1) * gap;
    var x0 = mode === "kid" ? W * 0.06 : (W - total) / 2;
    var yW = mode === "kid" ? H * 0.86 : H * 0.58;
    for (var w = 0; w < nWin; w++) {
      var x = x0 + w * (ww + gap);
      var on = w < litN;
      ctx.fillStyle = on ? "rgba(255,198,120,0.9)" : "rgba(12,16,24,0.45)";
      ctx.fillRect(x, yW, ww, ww * 1.4);
      if (!on) continue;
      var wg = ctx.createRadialGradient(x + ww / 2, yW + ww, 1, x + ww / 2, yW + ww, ww * 3);
      wg.addColorStop(0, "rgba(255,170,70,0.4)");
      wg.addColorStop(1, "rgba(255,170,70,0)");
      ctx.fillStyle = wg;
      ctx.beginPath(); ctx.arc(x + ww / 2, yW + ww, ww * 3, 0, Math.PI * 2); ctx.fill();
    }
    }

    var flakes = sp.flakes || 0;
    if (sp.id === "november" && flakes < 0.04) {
      var leaves = Math.round((1 - (sp.cold || 0)) * (mode === "kid" ? 8 : 16));
      ctx.fillStyle = "rgba(168,78,28,0.62)";
      for (var n = 0; n < leaves; n++) {
        var lx = ((n * 97 + t * (10 + (n % 5))) % (W + 40)) - 20;
        var ly = ((n * 53 + t * (16 + (n % 7))) % (H * (mode === "kid" ? 0.28 : 0.62))) + (mode === "kid" ? H * 0.7 : 0);
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(n + t * 0.2);
        ctx.beginPath(); ctx.ellipse(0, 0, 7, 3, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    } else if (flakes > 0 && cw !== null) {
      var count = Math.round(flakes * (sp.id === "december" ? (mode === "kid" ? 46 : 90) : 40));
      var out = ctx;
      if (cw) {
        /* paint flakes on a scratch layer, keep only the glass (destination-in the pane mask), then lay it on the coat */
        if (!coatLayer) coatLayer = document.createElement("canvas");
        if (coatLayer.width !== W || coatLayer.height !== H) { coatLayer.width = W; coatLayer.height = H; }
        ctx = coatLayer.getContext("2d");
        ctx.clearRect(0, 0, W, H);
      }
      for (var s = 0; s < count; s++) {
        var sx = cw ? cw.x0 + 3 + ((s * 131 + t * (16 + (s % 5) * 7) * (0.35 + flakes)) % (cw.w - 6))
          : ((s * 131 + t * (16 + (s % 5) * 7) * (0.35 + flakes)) % (W + 24)) - 12;
        var sy = cw ? cw.y0 + ((s * 77 + t * (26 + (s % 4) * 11) * (0.35 + flakes)) % (cw.h - 3))
          : ((s * 77 + t * (26 + (s % 4) * 11) * (0.35 + flakes)) % (H + 16)) - 8;
        if (mode === "kid" && sy < H * 0.55 && s % 3 !== 0) continue;
        ctx.globalAlpha = 0.35 + (s % 5) * 0.1;
        ctx.fillStyle = "#f4f7fb";
        ctx.beginPath();
        ctx.arc(sx, sy, (s % 3) * 0.7 + 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (cw) {
        ctx.globalCompositeOperation = "destination-in";
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(cw.mask, 0, 0, W, H);
        ctx.globalCompositeOperation = "source-over";
        ctx = out;
        ctx.drawImage(coatLayer, 0, 0);
      }
    }
  }
})();
