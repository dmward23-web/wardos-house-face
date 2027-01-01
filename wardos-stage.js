/* ACERFIX · one 1920x1080 stage. Every viewport gets one uniform scale.
   s = min(innerWidth/1920, innerHeight/1080), origin 0 0, centered and letterboxed.
   Gate scales: 1920x1080 → 1, 1536x864 → 0.8, 1536x816 → min(1536/1920, 816/1080) = 0.7556.
   Scale is not clamped. A 0.8 floor would paint 864px into an 816px work area and clip.
   Touch targets are 88 stage px (66.5 CSS px at 0.7556) and type is 24 stage px (18.1 CSS px).
   Home is 96 stage px (72.5 CSS px at 0.7556). ?diag=1 is a local overlay only. */
if (typeof document !== "undefined" && typeof document.write === "function" && document.readyState === "loading") {
  if (!window.HouseAudit) document.write('<script src="house-audit.js?v=AUDIT1"><\/script>');
  if (!document.querySelector('script[src*="emerg2-phone.js"]')) document.write('<script src="emerg2-phone.js?v=EMERG2"><\/script>'); /* EMERG2 phone layout */
  /* IDLEONCE1 source: house-links may have queued house-home.js in the same document.write batch; honour its flag. */
  if (!window.__wardosHomeQueued && !document.querySelector('script[src*="house-home.js"]')) { window.__wardosHomeQueued = 1; document.write('<script src="house-home.js?v=R58HOME"><\/script>'); }
}
(function (global) {
  "use strict";
  var STAGE_W = 1920;
  var STAGE_H = 1080;
  var stage = null;

  function viewport() {
    var vv = global.visualViewport;
    return {
      innerWidth: global.innerWidth || 0,
      innerHeight: global.innerHeight || 0,
      dpr: global.devicePixelRatio || 1,
      screenWidth: global.screen ? global.screen.width : 0,
      screenHeight: global.screen ? global.screen.height : 0,
      availWidth: global.screen ? global.screen.availWidth : 0,
      availHeight: global.screen ? global.screen.availHeight : 0,
      visualWidth: vv ? vv.width : null,
      visualHeight: vv ? vv.height : null,
      visualScale: vv ? vv.scale : null
    };
  }

  function scaleOf(box) {
    var b = box || viewport();
    var s = Math.min(b.innerWidth / STAGE_W, b.innerHeight / STAGE_H);
    if (!isFinite(s) || s <= 0) s = 1;
    return s;
  }

  function outsideStage(n) {
    return n.nodeType === 1 && (n.id === "wardos-diag" || n.id === "acer-cover" || n.classList.contains("pair-screen") || n.classList.contains("chore-shortcuts") || n.classList.contains("hl-layer") || n.classList.contains("kw-clip"));
  }
  function ensureStage() {
    if (stage && stage.isConnected) return stage;
    stage = document.querySelector(".wardos-stage");
    if (!stage) {
      stage = document.createElement("div");
      stage.className = "wardos-stage";
    }
    var kids = [];
    var i;
    for (i = 0; i < document.body.childNodes.length; i++) kids.push(document.body.childNodes[i]);
    if (stage.parentNode !== document.body) document.body.appendChild(stage);
    for (i = 0; i < kids.length; i++) {
      var n = kids[i];
      if (n === stage) continue;
      if (outsideStage(n)) continue;
      stage.appendChild(n);
    }
    /* The kid world canvas is created after the first place(). Fixed to the
       viewport it ignores the stage scale and hangs off a short window. */
    var cv = document.querySelector(".kw-canvas");
    if (cv && !stage.contains(cv)) stage.insertBefore(cv, stage.firstChild);
    return stage;
  }

  function wanted() {
    return true;
  }

  var coverUrl = "";
  /* DECCOVER1 · December never paints a November wall. Same sun split as novPhase. */
  function seasonCoverUrl() {
    /* DECCOVER2 (Dec 3): read the house clock (pinned or live) so a pinned November day never borrows a December plate */
    var when = new Date();
    try {
      if (global.HouseScene && typeof HouseScene.now === "function") {
        var hn = HouseScene.now();
        if (hn && !isNaN(+hn)) when = new Date(+hn);
      }
    } catch (eN) { when = new Date(); }
    var month = 0, y = 0, day = 0;
    try {
      var parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(when), o = {};
      for (var i = 0; i < parts.length; i++) o[parts[i].type] = Number(parts[i].value);
      y = o.year; month = o.month; day = o.day;
    } catch (eM) { return ""; }
    if (month !== 12) return "";
    try {
      if (global.HouseScene && typeof HouseScene.plates === "function") {
        var pack = HouseScene.plates(when);
        if (pack && /bg-wall-dec-/.test(pack.wall || "")) return pack.wall;
      }
    } catch (eP) { /* local sun split */ }
    var R = Math.PI / 180, lat = 38.9, lon = -94.7;
    var n = Math.round(Date.UTC(y, month - 1, day, 12) / 864e5 + 2440587.5 - 2451545);
    var J = n - lon / 360, M = (357.5291 + 0.98560028 * J) % 360;
    var C = 1.9148 * Math.sin(M * R) + 0.02 * Math.sin(2 * M * R) + 0.0003 * Math.sin(3 * M * R);
    var lam = (M + C + 180 + 102.9372) % 360;
    var tr = 2451545 + J + 0.0053 * Math.sin(M * R) - 0.0069 * Math.sin(2 * lam * R);
    var dec = Math.asin(Math.sin(lam * R) * Math.sin(23.4397 * R));
    var w = Math.acos((Math.sin(-0.833 * R) - Math.sin(lat * R) * Math.sin(dec)) / (Math.cos(lat * R) * Math.cos(dec))) / R;
    var ms = function (jd) { return (jd - 2440587.5) * 864e5; };
    var rise = ms(tr - w / 360), set = ms(tr + w / 360), t = when.getTime();
    var phase = (t < rise || t >= set) ? "night" : (t >= set - 20 * 60000 ? "dusk" : "morning");
    return "assets/month-theme/december/bg-wall-dec-" + phase + ".webp";
  }
  function extendCover(node, box) {
    /* One plate, painted once. A CSS cover on the document shifts under the
       transformed stage, so the letterbox and the stage were two copies. */
    var src = "";
    try { src = getComputedStyle(document.documentElement).getPropertyValue("--wg-hubbg") || ""; } catch (e0) { src = ""; }
    if (!src) {
      try { src = getComputedStyle(node).backgroundImage || ""; } catch (e1) { src = ""; }
    }
    var m = /url\(["']?([^"')]+)/.exec(src);
    var fallback = seasonCoverUrl() || "month-theme/november/wall-day.webp";
    var url = m ? m[1] : (coverUrl || fallback);
    if (/month-theme\/november\/(?:wall-|phone-)/.test(url) && /bg-wall-dec-/.test(fallback)) url = fallback;
    [document.documentElement, document.body].forEach(function (el) {
      el.style.setProperty("background-image", "none", "important");
      el.style.setProperty("background-color", "#07080b", "important");
    });
    node.style.setProperty("background-image", "none", "important");
    node.style.setProperty("background-color", "transparent", "important");
    var panels = node.querySelectorAll(":scope > .panel");
    for (var i = 0; i < panels.length; i++) {
      panels[i].style.setProperty("background-image", "none", "important");
      panels[i].style.setProperty("background-color", "transparent", "important");
    }
    if (!url || !box) return;
    var paint = function (img) {
      var c = document.getElementById("acer-cover");
      if (!c) {
        c = document.createElement("canvas");
        c.id = "acer-cover";
        c.setAttribute("aria-hidden", "true");
        c.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:0;pointer-events:none";
        document.body.insertBefore(c, document.body.firstChild);
      }
      var dpr = box.dpr || global.devicePixelRatio || 1;
      var w = box.innerWidth, h = box.innerHeight;
      c.width = Math.max(1, Math.round(w * dpr));
      c.height = Math.max(1, Math.round(h * dpr));
      var ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      var cover = Math.max(w / img.width, h / img.height);
      var dw = img.width * cover;
      var dh = img.height * cover;
      ctx.imageSmoothingEnabled = true;
      ctx.filter = "none";
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    };
    if (coverUrl === url && extendCover.img && extendCover.img.complete && extendCover.img.naturalWidth) {
      paint(extendCover.img);
      return;
    }
    coverUrl = url;
    var img = new Image();
    extendCover.img = img;
    img.onload = function () { if (coverUrl === url) paint(img); };
    img.src = url;
  }


  /* WALLMEDIA1 · Atlas ruling Dec 3 2026 (Nov 9 single-1920-canvas lock): a phone gets the wall, scaled. Inside the
     stage, viewport media rules (width/height/aspect/orientation) are judged against the 1920x1080 canvas, not the
     phone, so LAW8C1 / hub-fit phone trims stop firing and wall-only rules apply. C2 (Atlas 2:45 PM Dec 3): at every
     viewport narrower than 1920 (phone, Dan's iPad landscape 1180, desk 1280, Acer 1536), not just below 1025, so the
     in-between band shows exactly the wall, scaled, never an off-spec desk layout. The 1920 wall and wider keep the
     real viewport. Other features (reduced motion, hover) stay real. */
  var WM_FEAT = /\(\s*(min-|max-)?(width|height|aspect-ratio|orientation)\s*:\s*([^)]+)\)/g;
  function wmJudge(pre, name, val) {
    val = String(val).trim();
    if (name === "orientation") return val === "landscape";
    if (name === "aspect-ratio") {
      var m = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(val); if (!m) return null;
      var r = STAGE_W / STAGE_H, q = +m[1] / +m[2];
      return pre === "min-" ? r >= q : pre === "max-" ? r <= q : Math.abs(r - q) < 1e-6;
    }
    var px = /^(\d+(?:\.\d+)?)px$/.exec(val); if (!px) return null;
    var v = name === "width" ? STAGE_W : STAGE_H, n = +px[1];
    return pre === "min-" ? v >= n : pre === "max-" ? v <= n : v === n;
  }
  function wmQuery(q) {
    q = q.trim();
    if (/^not\b|\bor\b|[<>=]/.test(q)) return null;
    var dead = false, bad = false, any = false;
    var rest = q.replace(WM_FEAT, function (all, pre, name, val) {
      var ok = wmJudge(pre || "", name, val); any = true;
      if (ok === null) { bad = true; return all; }
      if (!ok) dead = true;
      return "(min-resolution: 0dppx)";
    });
    if (!any || bad) return null;
    return dead ? "not all" : rest;
  }
  var wmRules = [];
  /* EMERG2: on a phone the viewport media rules must see the real phone viewport again. */
  function wallMediaRestore() {
    for (var i = 0; i < wmRules.length; i++) { try { wmRules[i].media.mediaText = wmRules[i].__wmOrig; } catch (e) {} }
    document.documentElement.removeAttribute("data-wallmedia");
  }
  function wallMediaRewall() {
    for (var i = 0; i < wmRules.length; i++) {
      var rr = wmRules[i], parts = rr.__wmOrig.split(","), out = [];
      for (var j = 0; j < parts.length; j++) { var t = wmQuery(parts[j]); out.push(t === null ? parts[j].trim() : t); }
      try { rr.media.mediaText = out.join(", "); } catch (e) {}
    }
  }
  function wasPhone() { return document.documentElement.getAttribute("data-emerg2-phone") === "1"; }
  function wallMedia() {
    var de = document.documentElement;
    if (phoneMode()) return;
    if (de.getAttribute("data-wardos-stage") !== "1" || (global.innerWidth || 0) >= 1920) return;
    de.setAttribute("data-wallmedia", "1");
    var walk = function (rules) {
      for (var i = 0; rules && i < rules.length; i++) {
        var r = rules[i];
        if (r.type === 4 && r.media) {
          if (!r.__wm) {
            var parts = r.media.mediaText.split(","), out = [], hit = false;
            for (var j = 0; j < parts.length; j++) { var t = wmQuery(parts[j]); if (t === null) out.push(parts[j].trim()); else { out.push(t); hit = true; } }
            if (hit) { try { r.__wmOrig = r.media.mediaText; r.media.mediaText = out.join(", "); wmRules.push(r); } catch (e) {} }
            r.__wm = 1;
          }
          walk(r.cssRules);
        } else if (r.type === 3 && r.styleSheet) {
          try { walk(r.styleSheet.cssRules); } catch (e) {}
        }
      }
    };
    for (var k = 0; k < document.styleSheets.length; k++) {
      var sh = document.styleSheets[k], rs = null;
      try { rs = sh.cssRules; } catch (e) { continue; }
      walk(rs);
    }
  }

  /* VPPIN1: a phone browser widens the layout viewport to fit the unscaled 1920
     stage (a 440 phone read innerWidth 1760), so the wall shrank to a quarter and
     WALLMEDIA1 never fired. minimum-scale=1 keeps the layout viewport at the device
     width; the stage then scales to fit exactly like the wall. */
  function pinViewport() {
    var m = document.querySelector('meta[name="viewport"]');
    if (!m) return;
    var c = m.getAttribute("content") || "";
    /* CANVASJS1: a fixed layout width (width=1080 / 1170 on the sheets) made an iPad lay the Dad page out 1080 wide,
       off-centre with k 0.5625. Every staged page takes the device width; the stage does the scaling. */
    if (/width\s*=\s*\d+/i.test(c) && !/device-width/i.test(c)) { m.setAttribute("content", "width=device-width, initial-scale=1, minimum-scale=1, viewport-fit=cover"); return; }
    if (!/width\s*=\s*device-width/i.test(c) || /minimum-scale/i.test(c)) return;
    m.setAttribute("content", c.replace(/[\s,]*$/, "") + ", minimum-scale=1");
  }

  /* EMERG2: phone portrait (<= 500 CSS px wide). No 1920 stage scaling; emerg2-phone.css reflows the board.
     prism-face.js, wardos-deck.js and house-home.js pin wall positions with inline !important, which beats any
     stylesheet rule, so phone mode lifts those pins (saving each element's style attribute once) and puts them
     back when the viewport leaves phone mode. */
  function phoneMode() {
    var w = global.innerWidth || 0, h = global.innerHeight || 0;
    if (!(w > 0 && w <= 500 && h > w)) return false;
    /* EMERG2R8 · kid pages only. House and sheet phone layout is deferred to PHONE1.
       Fail closed: no body yet, or any page that is not one of the three kid boards, stays out of phone mode. */
    var b = document.body;
    if (!b || b.getAttribute("data-kid-world") !== "1") return false;
    var kid = b.getAttribute("data-kid");
    return kid === "ainsley" || kid === "hayes" || kid === "harris";
  }
  var PIN_PROPS = ["position", "left", "top", "right", "bottom", "width", "min-width", "max-width", "height", "min-height", "max-height", "transform", "margin", "inset"];
  var savedPins = [];
  var pinObserver = null;
  var lifting = false;
  function isHome(el) { return el.classList && (el.classList.contains("wardos-home") || el.classList.contains("kw-home") || el.classList.contains("hub-home")); }
  function liftPins() {
    if (lifting) return;
    lifting = true;
    try {
      var all = document.querySelectorAll("[style]");
      for (var i = 0; i < all.length; i++) {
        var el = all[i];
        if (isHome(el) || el.id === "acer-cover") continue;
        var st = el.style, hit = false, k;
        for (k = 0; k < PIN_PROPS.length; k++) {
          var p = PIN_PROPS[k];
          if (st.getPropertyPriority(p) !== "important") continue;
          var v = st.getPropertyValue(p);
          if ((p === "left" || p === "width" || p === "min-width" || p === "right") && /^-?\d+(\.\d+)?px$/.test(v) && (p === "left" || p === "right" ? Math.abs(parseFloat(v)) > 0 : parseFloat(v) > 300)) { hit = true; break; }
          if (p === "position" && (v === "absolute" || v === "fixed") && /px/.test(st.getPropertyValue("left")) && parseFloat(st.getPropertyValue("left")) > 300) { hit = true; break; }
        }
        if (!hit) continue;
        if (el.getAttribute("data-emerg2-pin") !== "1") {
          savedPins.push([el, el.getAttribute("style")]);
          el.setAttribute("data-emerg2-pin", "1");
        }
        for (k = 0; k < PIN_PROPS.length; k++) st.removeProperty(PIN_PROPS[k]);
      }
      phoneHome(true);
    } finally { lifting = false; }
  }
  function restorePins() {
    for (var i = 0; i < savedPins.length; i++) {
      var el = savedPins[i][0];
      el.removeAttribute("data-emerg2-pin");
      if (savedPins[i][1] === null) el.removeAttribute("style"); else el.setAttribute("style", savedPins[i][1]);
    }
    savedPins = [];
    phoneHome(false);
  }
  var PHONE_HOME = { left: "12px", top: "12px", width: "48px", height: "48px", "min-width": "48px", "min-height": "48px", "max-width": "48px", "max-height": "48px", "border-radius": "12px" };
  var WALL_HOME = { left: "48px", top: "48px", width: "96px", height: "96px", "min-width": "96px", "min-height": "96px", "max-width": "96px", "max-height": "96px" };
  function phoneHome(on) {
    var all = document.querySelectorAll("a.wardos-home, a.kw-home, a.hub-home, button.kw-home");
    for (var i = 0; i < all.length; i++) {
      var b = all[i];
      if (on) {
        if (b.getAttribute("data-emerg2-home") !== "1") { savedPins.push([b, b.getAttribute("style"), "home"]); b.setAttribute("data-emerg2-home", "1"); }
        Object.keys(PHONE_HOME).forEach(function (k) { if (b.style.getPropertyValue(k) !== PHONE_HOME[k]) b.style.setProperty(k, PHONE_HOME[k], "important"); });
        var im = b.querySelector("img");
        if (im) { im.style.setProperty("width", "30px", "important"); im.style.setProperty("height", "30px", "important"); }
      } else if (b.getAttribute("data-emerg2-home") === "1") {
        b.removeAttribute("data-emerg2-home");
        var im2 = b.querySelector("img");
        if (im2) { im2.style.removeProperty("width"); im2.style.removeProperty("height"); }
      }
    }
  }
  function watchPins(on) {
    if (on && !pinObserver && typeof MutationObserver === "function") {
      pinObserver = new MutationObserver(function () { if (phoneMode()) liftPins(); });
      pinObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["style"], childList: true, subtree: true });
    } else if (!on && pinObserver) { pinObserver.disconnect(); pinObserver = null; }
  }
  /* EMERG2R8D: the Friday cue is appended by kids-data.js, which can run before phone mode starts.
     On phone kid pages move a stage/body cue to just after the kid header. Leaving phone mode puts it back
     where the wall path appends it, so the 1920 wall DOM and pixels stay as before. */
  var cueObserver = null;
  function seatWeekCue() {
    var hdr = document.querySelector(".panel.cmd-kid > header.kb3-header");
    if (!hdr || !hdr.parentNode) return;
    var seated = hdr.nextElementSibling && hdr.nextElementSibling.classList.contains("week-ahead") ? hdr.nextElementSibling : null;
    var loose = document.querySelectorAll(".wardos-stage > .week-ahead, body > .week-ahead");
    for (var i = 0; i < loose.length; i++) {
      if (seated) { loose[i].parentNode.removeChild(loose[i]); continue; }
      hdr.parentNode.insertBefore(loose[i], hdr.nextSibling);
      seated = loose[i];
    }
    if (!cueObserver && typeof MutationObserver === "function") {
      cueObserver = new MutationObserver(function () { if (phoneMode()) seatWeekCue(); });
      cueObserver.observe(document.documentElement, { childList: true, subtree: true });
    }
  }
  function unseatWeekCue() {
    var cue = document.querySelector(".panel.cmd-kid > .week-ahead");
    if (!cue) return;
    var st = document.querySelector(".wardos-stage");
    if (st && document.documentElement.getAttribute("data-wardos-stage") === "1") st.appendChild(cue);
    else if (document.body) document.body.appendChild(cue);
  }
  function placePhone() {
    var de = document.documentElement;
    pinViewport();
    var node = ensureStage();
    node.style.position = "";
    node.style.left = "";
    node.style.top = "";
    node.style.width = "";
    node.style.height = "";
    /* scale(1): kid pages treat a stage without scale( as not staged and hold the veil until the 4 s fail-open. */
    node.style.transform = "scale(1)";
    node.style.transformOrigin = "";
    /* a desktop-to-phone resize leaves place()'s inline overflow:hidden; phone mode scrolls vertically. */
    [[de, "html"], [document.body, "body"]].forEach(function (pair) {
      var el = pair[0];
      if (el.getAttribute("data-emerg2-ov") === null) el.setAttribute("data-emerg2-ov", el.style.getPropertyValue("overflow") + "|" + el.style.getPropertyPriority("overflow"));
      el.style.setProperty("overflow-x", "hidden", "important");
      el.style.setProperty("overflow-y", "auto", "important");
    });
    de.setAttribute("data-wardos-stage", "1");
    de.setAttribute("data-emerg2-phone", "1");
    wallMediaRestore();
    if (!document.getElementById("emerg2-phone-css")) {
      var pl = document.createElement("link");
      pl.id = "emerg2-phone-css"; pl.rel = "stylesheet"; pl.href = "emerg2-phone.css?v=EMERG2R8D";
      document.head.appendChild(pl);
    }
    de.style.setProperty("--wardos-s", "1");
    ensureHome(node);
    liftPins();
    /* No style observer here: wardos-deck.js re-pins from its own style observer, and two observers
       rewriting the same style attribute never settle. The deck and prism-face skip their wall pins
       while data-emerg2-phone=1; these timers lift anything written before phone mode started. */
    /* KIDCHORE1 r2 waits for wardos-stage liftType to raise #sec-kc .kc-stars to 20px.
       Phone mode returns before the wall place() path, so run the same lift here and again
       after late kid rows are built. The phone CSS floor stays 16px; liftType only raises text under 20px. */
    seatWeekCue();
    liftType();
    [300, 800, 1600, 3000].forEach(function (t) { setTimeout(function () { if (phoneMode()) liftPins(); if (phoneMode()) liftType(); }, t); });
    return { s: 1, left: 0, top: 0, box: viewport(), phone: true };
  }
  function place() {
    if (!document.body) return null;
    if (phoneMode()) return placePhone();
    if (wasPhone()) {
      if (cueObserver) { cueObserver.disconnect(); cueObserver = null; }
      unseatWeekCue();
      watchPins(false); restorePins(); wallMediaRewall();
      [document.documentElement, document.body].forEach(function (el) {
        var saved = el.getAttribute("data-emerg2-ov");
        if (saved === null) return;
        el.removeAttribute("data-emerg2-ov");
        el.style.removeProperty("overflow-x");
        el.style.removeProperty("overflow-y");
        var bits = saved.split("|");
        if (bits[0]) el.style.setProperty("overflow", bits[0], bits[1] || ""); else el.style.removeProperty("overflow");
      });
    }
    document.documentElement.removeAttribute("data-emerg2-phone");
    if (!wanted()) {
      document.documentElement.removeAttribute("data-wardos-stage");
      ensureHome(document.body);
      return null;
    }
    pinViewport();
    var node = ensureStage();
    var box = viewport();
    var s = scaleOf(box);
    var left = Math.max(0, Math.round((box.innerWidth - STAGE_W * s) / 2));
    var top = Math.max(0, Math.round((box.innerHeight - STAGE_H * s) / 2));
    node.style.position = "absolute";
    node.style.left = left + "px";
    node.style.top = top + "px";
    node.style.width = STAGE_W + "px";
    node.style.height = STAGE_H + "px";
    node.style.transformOrigin = "0 0";
    node.style.transform = "scale(" + s + ")";
    document.documentElement.setAttribute("data-wardos-stage", "1");
    document.documentElement.style.setProperty("overflow", "hidden", "important");
    document.body.style.setProperty("overflow", "hidden", "important");
    document.body.style.setProperty("margin", "0", "important");
    document.body.style.setProperty("background-color", "#07080b", "important");
    ensureHome(node);
    /* prism-face.css, prism-face.js and the Home icon are static tags in each sheet. */
    document.documentElement.style.setProperty("--wardos-s", String(s));
    node.style.zIndex = "1";
    extendCover(node, box);
    document.body.style.setProperty("background-image", "none", "important");
    /* WMFIRST1 (Alfred final-aa23 #1): wall media first, so the type lift reads the 1920 sizes; before, a 1280 window
       read the 16 px pre-wall size and pinned 20 px inline over the wall's 24 px (Dad Spotify button and footer). */
    wallMedia();
    liftType();
    unclip();
    setTimeout(function () { wallMedia(); liftType(); unclip(); extendCover(node, viewport()); }, 400);
    setTimeout(function () { wallMedia(); liftType(); unclip(); extendCover(node, viewport()); }, 1200);
    if (!document.getElementById("acer-type-floor")) {
      var floor = document.createElement("style");
      floor.id = "acer-type-floor";
      floor.textContent = "@media (min-width:1400px) and (min-height:700px){"
        + "html body .roster-abbr,html body .status-kicker,html body .status-note,html body .status-temp,"
        + "html body .panel .banner,html body .panel .mpill,html body .panel .legend,html body .panel .leg,"
        + "html body .panel .dow-h,html body .panel .day .dom,html body .panel .day-tag,html body .panel .month-range,"
        + "html body .panel .cheer-sub,html body .panel .cheer-label,html body .kw-clock,html body .consume-hero-meta{"
        + "font-size:24px !important;line-height:1.2 !important;}"
        + "html body .panel .chore,html body .roster-plate,html body .hub-launch a,html body #sec-jar,html body #sec-days,html body .day{"
        + "border-radius:16px !important;box-shadow:0 8px 0 #101820 !important;}"
        + "}";
      document.head.appendChild(floor);
    }
    var bar = document.querySelector("body > .chore-shortcuts");
    if (bar) {
      bar.style.setProperty("left", Math.round(left + 300 * s) + "px", "important");
      bar.style.setProperty("top", Math.round(top + 64 * s) + "px", "important");
      bar.style.setProperty("transform", "scale(" + s + ")", "important");
      bar.style.setProperty("transform-origin", "0 0", "important");
    }
    var link = document.querySelector('link[data-wardos-stage-css="1"]');
    if (link && link.parentNode) link.parentNode.appendChild(link);
    wallMedia();
    return { s: s, left: left, top: top, box: box };
  }

  function point(ev) {
    var node = stage || document.querySelector(".wardos-stage");
    var s = scaleOf();
    if (!node) return { x: ev.clientX, y: ev.clientY, s: s };
    var r = node.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / s, y: (ev.clientY - r.top) / s, s: s };
  }

  function diagWanted() {
    try {
      return new URLSearchParams(global.location.search).get("diag") === "1";
    } catch (e) {
      return false;
    }
  }

  function diagSnapshot() {
    var box = viewport();
    var s = scaleOf(box);
    var stamp = "";
    try { stamp = global.HouseScene && HouseScene.ctStamp ? HouseScene.ctStamp() : ""; } catch (e) { stamp = ""; }
    return {
      innerWidth: box.innerWidth,
      innerHeight: box.innerHeight,
      devicePixelRatio: box.dpr,
      screenWidth: box.screenWidth,
      screenHeight: box.screenHeight,
      availWidth: box.availWidth,
      availHeight: box.availHeight,
      visualWidth: box.visualWidth,
      visualHeight: box.visualHeight,
      visualScale: box.visualScale,
      stageScale: s,
      ct: stamp
    };
  }

  function unclip() {
    var nodes = document.querySelectorAll("span, a, button, p, div, li");
    var i, el, n, c, r, b;
    for (i = 0; i < nodes.length; i++) {
      el = nodes[i];
      if (!el.childNodes || el.childNodes.length !== 1 || el.childNodes[0].nodeType !== 3) continue;
      if (!el.textContent.replace(/\s+/g, "").trim()) continue;
      n = el.parentElement;
      while (n && n !== document.body) {
        c = getComputedStyle(n);
        if (c.overflowX === "hidden" || c.overflowY === "hidden" || c.overflowX === "clip" || c.overflowY === "clip") {
          r = el.getBoundingClientRect();
          b = n.getBoundingClientRect();
          if (n.offsetHeight > 96 || n.offsetWidth > 420) break;
          if (r.right > b.right + 2 || r.bottom > b.bottom + 2 || r.left < b.left - 2 || r.top < b.top - 2) {
            n.style.setProperty("overflow", "visible", "important");
            n.style.setProperty("height", "auto", "important");
            n.style.setProperty("max-height", "none", "important");
          }
        }
        n = n.parentElement;
      }
    }
  }

  function liftType() {
    var root = document.querySelector(".wardos-stage") || document.body;
    var nodes = root.querySelectorAll("p, span, a, button, li, label, h1, h2, h3, h4, small, b, strong, div");
    var i, el, px;
    for (i = 0; i < nodes.length; i++) {
      el = nodes[i];
      if (el.closest && el.closest("canvas, script, style, svg")) continue;
      /* HOTFIX1 r4 (Alfred r3 #1) · a block that fits its own type to the 16 px wall floor (Dad seat week and Next 24 hours)
         marks itself data-type-fit; lifting it to 20 px after its fit pushed rows out of their card */
      if (el.closest && el.closest("[data-type-fit]")) continue;
      px = parseFloat(getComputedStyle(el).fontSize) || 0;
      if (px > 0 && px < 20) el.style.setProperty("font-size", "20px", "important");
    }
  }

  function ensureHome(node) {
    var hdr = document.querySelector("header.hdr");
    if (hdr) {
      hdr.style.setProperty("pointer-events", "none", "important");
      var bits = hdr.querySelectorAll("a, button, input");
      for (var hi = 0; hi < bits.length; hi++) bits[hi].style.setProperty("pointer-events", "auto", "important");
    }
    var clocks = document.querySelectorAll(".live-clock, .live-clock-host");
    for (var ci = 0; ci < clocks.length; ci++) clocks[ci].style.setProperty("pointer-events", "none", "important");
    var path = (global.location && global.location.pathname) || "";
    var existing = document.querySelector(".kw-home, .hub-home, .wardos-home");
    if (existing) {
      existing.classList.add("wardos-home");
      if (existing.tagName === "A") existing.setAttribute("href", global.HouseAudit && HouseAudit.href ? HouseAudit.href("sheet-index.html") : "sheet-index.html");
      existing.setAttribute("data-kw-home", "");
      if (!existing.getAttribute("aria-label")) existing.setAttribute("aria-label", "Home");
      var icon = existing.querySelector("img");
      if (icon && !icon.getAttribute("src")) icon.setAttribute("src", "assets/icons/home-key-light.svg");
      return;
    }
    if (/sheet-index\.html$/.test(path)) return;
    var btn = document.createElement("a");
    btn.className = "wardos-home";
    btn.href = global.HouseAudit && HouseAudit.href ? HouseAudit.href("sheet-index.html") : "sheet-index.html";
    btn.setAttribute("data-kw-home", "");
    btn.setAttribute("aria-label", "Home");
    var img = document.createElement("img");
    img.src = "assets/icons/home-key-light.svg";
    img.alt = "";
    img.setAttribute("draggable", "false");
    btn.appendChild(img);
    node.appendChild(btn);
    document.querySelectorAll(".live-clock, .live-clock-host").forEach(function (el) {
      el.style.setProperty("pointer-events", "none", "important");
    });
  }

  function paintDiag() {
    var old = document.getElementById("wardos-diag");
    if (!diagWanted()) {
      if (old && old.parentNode) old.parentNode.removeChild(old);
      return;
    }
    var snap = diagSnapshot();
    var host = old || document.createElement("aside");
    host.id = "wardos-diag";
    host.setAttribute("role", "status");
    host.setAttribute("aria-label", "Display diagnostics");
    while (host.firstChild) host.removeChild(host.firstChild);
    var line = document.createElement("p");
    line.textContent = "inner " + snap.innerWidth + "x" + snap.innerHeight
      + "  dpr " + snap.devicePixelRatio
      + "  screen " + snap.screenWidth + "x" + snap.screenHeight
      + "  avail " + snap.availWidth + "x" + snap.availHeight
      + "  stage " + snap.stageScale
      + (snap.ct ? "  " + snap.ct : "")
      + (global.HouseAudit && HouseAudit.active() ? "  audit on" : "");
    host.appendChild(line);
    var close = document.createElement("button");
    close.type = "button";
    close.className = "wardos-diag-close";
    close.textContent = "Close";
    close.addEventListener("click", function () {
      if (host.parentNode) host.parentNode.removeChild(host);
    });
    host.appendChild(close);
    var node = stage || document.body;
    if (host.parentNode !== node) node.appendChild(host);
  }

  function boot() {
    place();
    paintDiag();
    global.addEventListener("resize", function () { place(); paintDiag(); });
    global.addEventListener("load", function () { wallMedia(); });
    try { new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) for (var j = 0; j < ms[i].addedNodes.length; j++) { var n = ms[i].addedNodes[j]; if (n.nodeName === "STYLE") wallMedia(); else if (n.nodeName === "LINK") n.addEventListener("load", wallMedia); } }).observe(document.documentElement, { childList: true, subtree: true }); } catch (e) {}
    if (global.visualViewport) global.visualViewport.addEventListener("resize", function () { place(); paintDiag(); });
    document.addEventListener("fullscreenchange", function () { place(); paintDiag(); });
    /* COVERSYNC1: the cover canvas is painted on place() (load/resize). A board
       left open overnight kept the night plate after HouseScene flipped --wg-hubbg
       and the hub-window tile to day. Repaint whenever the solar scene notifies. */
    if (global.HouseScene && typeof HouseScene.subscribe === "function") {
      HouseScene.subscribe(function () {
        if (document.documentElement.getAttribute("data-wardos-stage") !== "1") return;
        var node = stage || document.querySelector(".wardos-stage");
        if (node) extendCover(node, viewport());
      });
    }
    /* DECSYNC1: December sets --wg-hubbg after the first place(). Repaint the
       cover when that variable changes, including a phase flip at dusk. */
    var lastHub = "";
    function coverFromHub() {
      if (document.documentElement.getAttribute("data-wardos-stage") !== "1") return;
      var src = "";
      try { src = getComputedStyle(document.documentElement).getPropertyValue("--wg-hubbg") || ""; } catch (eHub) { src = ""; }
      if (src === lastHub) return;
      lastHub = src;
      var node = stage || document.querySelector(".wardos-stage");
      if (node) extendCover(node, viewport());
    }
    try {
      new MutationObserver(function () { coverFromHub(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    } catch (eObs) { /* no observer */ }
    coverFromHub();
  }

  function repaint() {
    if (!document.body) return;
    var node = stage || document.querySelector(".wardos-stage");
    if (node) extendCover(node, viewport());
  }
  global.WardosStage = {
    STAGE_W: STAGE_W,
    STAGE_H: STAGE_H,
    viewport: viewport,
    scaleOf: scaleOf,
    place: place,
    repaint: repaint,
    point: point,
    diagSnapshot: diagSnapshot,
    diagWanted: diagWanted
  };

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})(typeof window !== "undefined" ? window : globalThis);
