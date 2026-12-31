/* JANROLL1 · January 2027 rollover engine. Isolated: loaded after janroll1-config.js; does nothing unless the manifest
   flag is on (or ?janroll=1). Clock: livinghouse LHClock if present, else ?now= (+ ?freeze=1 holds it), else real time.
   Renderer: opaque per-phase bg scenes crossfaded as the base (or a layered sky), 3-5 parallax layers, ambient layers,
   chore-progress glow, positioned week sprites, optional transparent light grades; Prism's 5 time-of-day states, 4 weeks.
   Only transform/opacity are animated, from one requestAnimationFrame loop; images are preloaded and decoded first. */
(function (g) {
  "use strict";
  try { boot(); } catch (e) { try { console.warn("JANROLL1 off:", e && e.message); } catch (e2) { /* */ } }

  function boot() {
    var C = g.JANROLL1;
    if (!C || !document.documentElement) return;
    var q = new URLSearchParams(location.search);
    var flag = q.get("janroll");
    var on = flag === "1" ? true : flag === "0" ? false : C.enabled === true;
    if (!on) return;

    var path = (location.pathname.split("/").pop() || "sheet-index.html").toLowerCase();
    var kid = /^kid-(ainsley|hayes|harris)\.html$/.exec(path);
    var host = kid ? kid[1] : path === "wall." + "html" ? "wall" : path === "sheet-index.html" ? "home" : null;
    if (!host) return;
    var isWall = host === "wall" || host === "home";

    var html = document.documentElement;
    var RM = g.matchMedia ? g.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
    var T0 = Date.parse(C.theme.start), T1 = Date.parse(C.theme.end);
    var A0 = Date.parse(C.attract.show), A1 = Date.parse(C.attract.hide);

    /* ---------- clock ---------- */
    var rawNow = q.get("now"), pinBase = null, pinWall = Date.now();
    if (rawNow) { var pd = Date.parse(rawNow); if (!isNaN(pd)) pinBase = pd; }
    var frozen = pinBase !== null && (q.get("freeze") === "1" || q.get("rec") === "1");
    var testMs = null;   /* QA only: JanRoll1.setNow(iso) moves the engine clock without a reload */
    function nowMs() {
      if (testMs !== null) return testMs;
      if (g.LHClock && typeof g.LHClock.ms === "function") return g.LHClock.ms();
      if (pinBase === null) return Date.now();
      return frozen ? pinBase : pinBase + (Date.now() - pinWall);
    }
    var fmtCache = {};
    function ctParts(ms) {
      var d = new Date(ms), o = {};
      new Intl.DateTimeFormat("en-US", { timeZone: C.tz, year: "numeric", month: "numeric", day: "numeric",
        hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(d).forEach(function (p) { o[p.type] = +p.value; });
      return o;
    }
    function phaseAt(ms) {
      var p = ctParts(ms), mins = p.hour * 60 + p.minute, cur = C.phases[0].id;
      for (var i = 0; i < C.phases.length; i++) {
        var f = C.phases[i].from.split(":");
        if (mins >= (+f[0]) * 60 + (+f[1])) cur = C.phases[i].id;
      }
      return cur;
    }
    function weekAt(ms) {
      var day = ctParts(ms).day, w = 1;
      for (var i = 0; i < C.weekStarts.length; i++) if (day >= C.weekStarts[i]) w = i + 1;
      return w;
    }
    function inJanuary(ms) { return ms >= T0 && ms < T1; }

    /* ---------- state ---------- */
    var S = { host: host, active: false, phase: null, week: null, scene: null, attract: null, attractDismissed: false,
              chore: { count: 0, total: 0, frac: 0 }, frames: 0, reduced: !!RM.matches, errors: [] };
    g.JanRoll1 = S;
    S.prepState = function () {
      return {
        ahead: PREP_AHEAD,
        night: prep.phaseDone.night || "",
        preparedBeforeMidnight: !!prep.preparedBeforeMidnight,
        phases: Object.keys(prep.phaseDone).reduce(function (o, k) { o[k] = prep.phaseDone[k]; return o; }, {}),
        nodes: document.querySelectorAll(".jr-scene, .jr-bg, .jr-layer").length
      };
    };
    var storeKey = "janroll1-welcome-dismissed";

    function css() {
      html.style.setProperty("--jr-fade", (RM.matches ? 1 : C.fadeMs) + "ms");
      html.style.setProperty("--jr-phase-fade", (RM.matches ? 1 : C.phaseFadeMs) + "ms");
      html.style.setProperty("--jr-attract-fade", (RM.matches ? 1 : C.attract.fadeMs) + "ms");
      html.setAttribute("data-janroll-reduced", RM.matches ? "1" : "0");
    }

    /* ---------- assets ---------- */
    var loaded = {};   /* src -> true (decoded) | false (failed) */
    var imgEls = {};  /* src -> decoded Image (natural size for sprites) */
    function preload(src, cb) {
      if (!src) { cb(false); return; }
      if (loaded[src] !== undefined) { cb(loaded[src]); return; }
      var im = new Image();
      im.decoding = "async";
      imgEls[src] = im;
      im.onload = function () {
        var done = function () { loaded[src] = true; cb(true); };
        if (im.decode) im.decode().then(done, done); else done();
      };
      im.onerror = function () { loaded[src] = false; cb(false); };
      im.src = src;
    }

    /* neutral stand-ins (temporary; replaced when the slot is ready) */
    var STANDIN = {
      sky:  "linear-gradient(180deg,#0b1220 0%,#16243c 55%,#22344f 100%)",
      far:  "linear-gradient(180deg,rgba(0,0,0,0) 58%,rgba(34,48,72,.85) 60%,rgba(34,48,72,.85) 100%)",
      mid:  "linear-gradient(180deg,rgba(0,0,0,0) 70%,rgba(24,34,52,.9) 72%,rgba(24,34,52,.9) 100%)",
      near: "linear-gradient(180deg,rgba(0,0,0,0) 82%,rgba(16,22,36,.95) 84%,rgba(16,22,36,.95) 100%)",
      fore: "linear-gradient(180deg,rgba(0,0,0,0) 90%,rgba(10,14,24,1) 92%)",
      spark: "radial-gradient(circle at 50% 30%,rgba(196,180,154,.16),rgba(0,0,0,0) 60%)"
    };
    function standinFor(layer) {
      if (layer.kind === "chore" || layer.kind === "glow") return "radial-gradient(circle at 50% 70%,rgba(196,180,154,.16),rgba(0,0,0,0) 55%)";
      if (layer.kind === "ambient") return "none";
      return STANDIN[layer.id] || STANDIN.mid;
    }

    /* ---------- scene ---------- */
    function phaseIds() {
      var out = [];
      C.phases.forEach(function (p) { if (out.indexOf(p.id) < 0) out.push(p.id); });
      return out;
    }
    var imgCache = {};
    function preloadImg(src, cb) {
      if (imgCache[src]) { var c = imgCache[src]; if (c.done) cb(c.ok, c.im); else c.cbs.push(cb); return; }
      var ent = imgCache[src] = { done: false, ok: false, im: null, cbs: [cb] };
      preload(src, function (ok) {
        ent.done = true; ent.ok = ok; ent.im = ok ? imgEls[src] : null;
        ent.cbs.forEach(function (f) { f(ok, ent.im); }); ent.cbs = [];
      });
    }
    /* bg base: each phase uses its own bg if ready, else the nearest ready phase (ties prefer the earlier one).
       When flat layers are present, composite bg + all non-chore static/ambient layers once into a single 1920x1080
       canvas per phase so the compositor draws 1 opaque layer instead of 7 full-screen alpha/screen layers per frame. */
    function drawCover(ctx, im, dx, dy, dw, dh) {
      var iw = im.naturalWidth || im.width || dw, ih = im.naturalHeight || im.height || dh;
      var s = Math.max(dw / iw, dh / ih);
      var sw = iw * s, sh = ih * s;
      ctx.drawImage(im, dx + (dw - sw) * 0.5, dy + (dh - sh) * 0.5, sw, sh);
    }
    function loadBgs(spec, bgs, layers) {
      var ids = phaseIds();
      ids.forEach(function (p) {
        var b = spec.bg[p];
        if (b && b.ready && b.src) preload(b.src, function (ok) { if (ok) { bgs[p].art = true; bgs[p].src = b.src; bgs[p].im = imgEls[b.src]; paintBgs(spec, bgs, layers); } });
      });
    }
    function paintBgs(spec, bgs, layers) {
      var ids = phaseIds();
      var flatList = (layers || []).filter(function (r) { return r.flat && r.art && r.im; });
      var flatKey = flatList.map(function (r) { return r.spec.id; }).join(",");
      ids.forEach(function (p, i) {
        var pick = null;
        if (bgs[p].art) pick = p;
        else for (var d = 1; d < ids.length && !pick; d++) {
          if (i - d >= 0 && bgs[ids[i - d]].art) pick = ids[i - d];
          else if (i + d < ids.length && bgs[ids[i + d]].art) pick = ids[i + d];
        }
        var el = bgs[p].el, cv = bgs[p].cv, ctx = bgs[p].ctx;
        if (pick) {
          var key = bgs[pick].src + "|" + flatKey;
          if (cv && PREP_AHEAD && prep.canvases[p]) {
            if (bgs[p].paintedKey !== "prep|" + p) {
              ctx.globalCompositeOperation = "source-over";
              ctx.clearRect(0, 0, cv.width, cv.height);
              ctx.drawImage(prep.canvases[p], 0, 0);
              bgs[p].paintedKey = "prep|" + p;
            }
            cv.style.display = "";
            el.style.backgroundImage = "none";
          } else if (cv && ctx && bgs[pick].im && !PREP_AHEAD) {
            if (bgs[p].paintedKey !== key) {
              ctx.globalCompositeOperation = "source-over";
              ctx.clearRect(0, 0, cv.width, cv.height);
              drawCover(ctx, bgs[pick].im, 0, 0, cv.width, cv.height);
              for (var k = 0; k < flatList.length; k++) {
                var r = flatList[k];
                ctx.save();
                if (r.spec.blend && r.spec.blend !== "normal") ctx.globalCompositeOperation = r.spec.blend;
                drawCover(ctx, r.im, -cv.width * 0.02, -cv.height * 0.02, cv.width * 1.04, cv.height * 1.04);
                ctx.restore();
              }
              bgs[p].paintedKey = key;
            }
            cv.style.display = "";
            el.style.backgroundImage = "none";
          } else if (PREP_AHEAD && cv) {
            /* not prepared yet: do not decode or composite here. Keep what this canvas already shows. */
            if (!bgs[p].paintedKey) cv.style.display = "none";
          } else {
            el.style.backgroundImage = "url(\"" + bgs[pick].src + "\")";
          }
          el.setAttribute("data-jr-bg-from", pick); el.removeAttribute("data-jr-standin");
        } else {
          if (cv) cv.style.display = "none";
          el.style.backgroundImage = STANDIN.sky; el.setAttribute("data-jr-standin", "1");
        }
        bgs[p].from = pick;
      });
    }
    function spriteVisible(sp, week) {
      if (sp.week) return week === sp.week;
      if (sp.fromWeek) return week >= sp.fromWeek;
      return true;
    }
    /* Design pixels (1920x1080) -> % of the scene box, so sprites scale with the stage. Size in % too; natural size
       needs the decoded image. Anchor shifts use translate on the box; parallax moves the inner art (transform only). */
    function placeSprite(root, box, sp, im) {
      var W = 1920, H = 1080;
      var w = sp.w, h = sp.h;
      if (im && (w == null || h == null)) {
        var nw = im.naturalWidth || 1, nh = im.naturalHeight || 1;
        if (h != null && w == null) w = h * nw / nh;
        else if (w != null && h == null) h = w * nh / nw;
        else { w = nw; h = nh; }
      }
      box.style.left = (sp.x / W * 100).toFixed(3) + "%";
      box.style.top = (sp.y / H * 100).toFixed(3) + "%";
      if (w != null) box.style.width = (w / W * 100).toFixed(3) + "%";
      if (h != null) box.style.height = (h / H * 100).toFixed(3) + "%";
      var a = sp.anchor || "topleft";
      var tx = a.indexOf("center") >= 0 && a !== "bottomcenter" ? "-50%" : a === "bottomcenter" ? "-50%" : "0";
      var ty = a.indexOf("bottom") === 0 ? "-100%" : "0";
      box.style.transform = "translate(" + tx + "," + ty + ")";
    }
    /* Stacking: the scene must sit above the page's own backdrop and under its UI.
       wall.html cinema: #wardos-scene (z 1) < scene (z 2) < #ui (z 3).
       sheet-index hub: #acer-cover (z 0) < scene (z 0, later in DOM) < .wardos-stage (z 1).
       kid boards: inside .wardos-stage after .kw-canvas, z 1 (same slot the month coat uses). */
    function placeScene(root) {
      var stage = document.querySelector(".wardos-stage");
      if (kid && stage) {
        var kw = stage.querySelector(".kw-canvas");
        root.style.position = "absolute";
        root.style.zIndex = "1";
        if (kw) kw.parentNode.insertBefore(root, kw.nextSibling); else stage.insertBefore(root, stage.firstChild);
        return;
      }
      if (host === "home" && stage) {
        root.style.zIndex = "0";
        stage.parentNode.insertBefore(root, stage);
        return;
      }
      var ui = document.getElementById("ui");
      if (host === "wall" && ui && ui.parentNode === document.body) {
        root.style.zIndex = "2";
        document.body.insertBefore(root, ui);
        return;
      }
      root.style.zIndex = "0";
      document.body.insertBefore(root, document.body.firstChild);
    }
    function buildScene(name, parent) {
      var spec = C.scenes[name];
      var root = document.createElement("div");
      root.className = "jr-scene" + (kid ? " jr-kid" : "");
      root.setAttribute("data-jr-scene", name);
      root.setAttribute("aria-hidden", "true");
      var layers = [], bgs = {};
      var bgBase = spec.base === "bg" && spec.bg;
      var layers = [];
      if (bgBase) {
        phaseIds().forEach(function (p) {
          var be = document.createElement("div");
          be.className = "jr-bg";
          be.setAttribute("data-jr-bg", p);
          be.style.zIndex = "1";
          var cv = document.createElement("canvas");
          cv.className = "jr-bg-cv";
          cv.width = 1920; cv.height = 1080;
          cv.style.display = "none";
          be.appendChild(cv);
          root.appendChild(be);
          bgs[p] = { el: be, cv: cv, ctx: cv.getContext("2d"), art: false, im: null, phase: p, paintedKey: "" };
        });
      }
      spec.layers.forEach(function (L, i) {
        var el = document.createElement("div");
        var flat = !!(bgBase && L.id !== "sky" && L.kind !== "chore");
        el.className = "jr-layer" + (flat ? " jr-flat" : "");
        el.setAttribute("data-jr-layer", L.id);
        el.setAttribute("data-jr-index", String(i));
        el.style.zIndex = String(10 + i);
        if (L.blend && L.blend !== "normal") el.style.mixBlendMode = L.blend;
        var target = el, wrap = null;
        if (L.kind === "chore") {
          wrap = document.createElement("div");
          wrap.className = "jr-chore";
          wrap.style.zIndex = String(10 + i);
          wrap.appendChild(el);
          el.style.zIndex = "";
        }
        var rec = { spec: L, el: el, wrap: wrap, index: i, art: false, flat: flat, im: null };
        el.style.backgroundImage = flat ? "none" : standinFor(L);
        el.setAttribute("data-jr-standin", "1");
        if (bgBase && L.id === "sky") { el.style.backgroundImage = "none"; el.setAttribute("data-jr-hidden-by-bg", "1"); }
        if (L.ready && L.src) {
          preload(L.src, function (ok) {
            if (!ok) return;
            if (!flat) el.style.backgroundImage = "url(\"" + L.src + "\")";
            el.removeAttribute("data-jr-standin");
            rec.art = true;
            rec.im = imgEls[L.src];
            if (flat && bgBase) paintBgs(spec, bgs, layers);
          });
        }
        root.appendChild(wrap || el);
        layers.push(rec);
      });
      if (bgBase) loadBgs(spec, bgs, layers);
      var sprites = [];
      (spec.sprites || []).forEach(function (sp) {
        var box = document.createElement("div");
        box.className = "jr-sprite";
        box.setAttribute("data-jr-sprite", sp.id);
        if (sp.disc) box.setAttribute("data-jr-disc", "1");
        box.style.zIndex = "30";
        placeSprite(root, box, sp, null);
        var art = document.createElement("div");
        art.className = "jr-sprite-art";
        box.appendChild(art);
        var rec = { spec: sp, el: box, art: art, index: sprites.length, ready: false };
        if (sp.ready && sp.src) preloadImg(sp.src, function (ok, im) {
          if (!ok) return;
          placeSprite(root, box, sp, im);
          art.style.backgroundImage = "url(\"" + sp.src + "\")";
          rec.ready = true;
          box.classList.toggle("jr-vis", spriteVisible(sp, S.week || 1));
        });
        root.appendChild(box);
        sprites.push(rec);
      });
      var lightEls = {};
      (spec.lightGrades ? phaseIds() : []).forEach(function (p) {
        var le = document.createElement("div");
        le.className = "jr-light";
        le.setAttribute("data-phase", p);
        le.style.zIndex = "40";
        var ls = spec.lights && spec.lights[p];
        if (ls && ls.ready && ls.src) preload(ls.src, function (ok) { if (ok) { le.style.backgroundImage = "url(\"" + ls.src + "\")"; le.setAttribute("data-jr-art", "1"); } });
        root.appendChild(le);
        lightEls[p] = le;
      });
      if (parent) parent.appendChild(root);
      else placeScene(root);
      return { name: name, root: root, layers: layers, lights: lightEls, bgs: bgs, sprites: sprites, spec: spec };
    }

    function applySceneState(sc, ms) {
      var week = weekAt(ms), phase = phaseAt(ms);
      sc.layers.forEach(function (r) {
        var vis = true;
        if (r.spec.kind === "detail") vis = week >= r.spec.unlockWeek;
        if (r.el.hasAttribute("data-jr-hidden-by-bg")) vis = false;
        r.el.classList.toggle("jr-vis", vis);
      });
      if (PREP_AHEAD && sc.bgs && Object.keys(sc.bgs).length && sc.name === host) {
        if (prep.phaseDone[phase] !== "ready") {
          startPrep(phase, false);
          if (sc.shownPhase && prep.phaseDone[sc.shownPhase] === "ready") phase = sc.shownPhase;
        } else {
          sc.shownPhase = phase;
          phaseIds().forEach(function (q) { if (q !== phase) queuePhase(sc.spec, q); });
          runPrepAsync();
        }
      }
      Object.keys(sc.bgs || {}).forEach(function (p) {
        sc.bgs[p].el.classList.toggle("jr-vis", p === phase);
        if (sc.bgs[p].el.hasAttribute("data-jr-standin") || sc.bgs[p].from) { /* painted */ }
      });
      if (sc.bgs && Object.keys(sc.bgs).length) paintBgs(sc.spec, sc.bgs, sc.layers);
      (sc.sprites || []).forEach(function (r) {
        /* a sprite is shown only once its art is decoded, so no empty box or stand-in ever appears */
        r.el.classList.toggle("jr-vis", r.ready && spriteVisible(r.spec, week));
      });
      Object.keys(sc.lights).forEach(function (p) { sc.lights[p].classList.toggle("jr-vis", p === phase); });
      sc.root.setAttribute("data-jr-phase", phase);
      sc.root.setAttribute("data-jr-week", String(week));
      if (kid) applyChore(sc);
      S.week = week; S.phase = phase;
    }

    /* ---------- header ---------- */
    var hdr = null;
    function buildHeader() {
      if (!kid) return;
      var h = document.querySelector('.kb3-header[data-kb3-header="' + kid[1] + '"]') || document.querySelector(".kb3-header");
      var slot = C.headers[kid[1]];
      if (!h || !slot) return;
      hdr = document.createElement("div");
      hdr.className = "jr-hdr jr-standin-" + kid[1];
      hdr.setAttribute("data-jr-slot", "header." + kid[1]);
      hdr.setAttribute("data-jr-standin", "1");
      hdr.setAttribute("aria-hidden", "true");
      h.insertBefore(hdr, h.firstChild);
      if (slot.ready && slot.src) preload(slot.src, function (ok) {
        if (!ok) return;
        hdr.style.backgroundImage = "url(\"" + slot.src + "\")";
        hdr.className = "jr-hdr";
        hdr.removeAttribute("data-jr-standin");
      });
    }

    /* ---------- chores (kid boards) ---------- */
    function readChores() {
      var rows = document.querySelectorAll(".kc-row");
      var done = document.querySelectorAll(".kc-row.is-done").length;
      return { count: done, total: rows.length };
    }
    function applyChore(sc) {
      sc = sc || S.scene;
      if (!sc) return;
      sc.layers.forEach(function (r) {
        if (r.spec.kind === "chore" && r.wrap) r.wrap.style.setProperty("--jr-chore", String(S.chore.frac));
      });
    }
    var choreTimer = null;
    function checkChores(initial) {
      if (!kid) return;
      var c = readChores();
      var frac = c.total ? Math.round((c.count / c.total) * 1000) / 1000 : 0;
      if (!initial && c.count === S.chore.count && c.total === S.chore.total) return;
      var prev = S.chore.count;
      S.chore = { count: c.count, total: c.total, frac: frac };
      applyChore();
      if (!initial) {
        try {
          g.dispatchEvent(new CustomEvent("wardos:chore-done", { detail: { kid: kid[1], count: c.count, total: c.total, frac: frac, delta: c.count - prev } }));
        } catch (e) { /* */ }
      }
    }
    function watchChores() {
      if (!kid || !g.MutationObserver) return;
      var mo = new MutationObserver(function () {
        if (choreTimer) return;
        choreTimer = setTimeout(function () { choreTimer = null; checkChores(false); }, 60);
      });
      mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
      g.addEventListener("storage", function () { checkChores(false); });
      g.addEventListener("tapsync:pull", function () { setTimeout(function () { checkChores(false); }, 80); });
    }

    /* ---------- attract mode ---------- */
    /* Runs once per page per browser session: the played flag is stored when the reveal starts, so a reload or a
       return visit inside the window does not replay it. Wall + Home show all three names; a kid board its own name. */
    var playedKey = storeKey + ":" + host;
    try { if (g.sessionStorage && g.sessionStorage.getItem(playedKey) === "1") S.attractDismissed = true; } catch (e) { /* */ }
    S.attractPlayed = false;
    function attractWanted(ms) { return (isWall || C.attract.onKidBoards !== false) && ms >= A0 && ms < A1 && !S.attractDismissed && !S.attractPlayed; }
    function markPlayed() {
      S.attractPlayed = true;
      try { g.sessionStorage && g.sessionStorage.setItem(playedKey, "1"); } catch (e) { /* */ }
    }
    function buildAttract() {
      var a = document.createElement("div");
      a.className = "jr-attract";
      a.id = "jr-attract";
      a.setAttribute("role", "dialog");
      a.setAttribute("aria-label", C.attract.line);
      var sc = buildScene("attract", a);
      sc.root.classList.add("jr-on");
      var copy = document.createElement("div");
      copy.className = "jr-attract-copy";
      var line = document.createElement("div");
      line.className = "jr-attract-line";
      line.textContent = C.attract.line;
      var names = document.createElement("div");
      names.className = "jr-attract-names";
      var nameList = kid ? [kid[1].charAt(0).toUpperCase() + kid[1].slice(1)] : (C.attract.names || []);
      a.setAttribute("data-jr-attract-host", host);
      nameList.forEach(function (n) {
        var s = document.createElement("span");
        s.className = "jr-attract-name";
        s.textContent = n;
        s.style.setProperty("--jr-c", C.colors[n.toLowerCase()] || C.colors.neutral);
        names.appendChild(s);
      });
      var sub = document.createElement("div");
      sub.className = "jr-attract-sub";
      sub.textContent = C.attract.sub || "";
      copy.appendChild(line); copy.appendChild(names); copy.appendChild(sub);
      var hint = document.createElement("div");
      hint.className = "jr-attract-hint";
      hint.textContent = "Tap anywhere to continue";
      a.appendChild(copy); a.appendChild(hint);
      document.body.appendChild(a);
      var steps = [line].concat([].slice.call(names.children), [sub, hint]);
      var step = RM.matches ? 0 : C.attract.revealStepMs;
      steps.forEach(function (el, i) { setTimeout(function () { el.classList.add("jr-revealed"); }, 300 + i * step); });
      requestAnimationFrame(function () { requestAnimationFrame(function () { a.classList.add("jr-on"); }); });
      var dismiss = function (why) { dismissAttract(why); };
      a.addEventListener("pointerdown", function () { dismiss("tap"); });
      a.addEventListener("click", function () { dismiss("tap"); });
      S.attractScene = sc;
      markPlayed();
      /* settles in ~10-12 s: hold the settled reveal, then fade back to the board on its own (tap still dismisses earlier) */
      var settle = C.attract.settleMs || 11000;
      S.attractTimer = setTimeout(function () { dismissAttract("settled"); }, settle);
      return a;
    }
    function dismissAttract(why) {
      if (!S.attract) return;
      var a = S.attract, sc = S.attractScene;
      S.attract = null; S.attractScene = null;
      if (S.attractTimer) { clearTimeout(S.attractTimer); S.attractTimer = null; }
      if (why === "tap") {
        S.attractDismissed = true;
        try { g.sessionStorage && g.sessionStorage.setItem(playedKey, "1"); } catch (e) { /* */ }
      }
      a.classList.remove("jr-on");
      a.style.pointerEvents = "none";
      setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, (RM.matches ? 1 : C.attract.fadeMs) + 80);
      S.attractState = "dismissed:" + why;
    }


    /* ---------- midnight prep: decode and composite January off the page before it is shown ----------
       The flattened phase canvas decodes its webp layers inside drawImage. Doing that for every phase inside the
       midnight tick stalled one frame for 1-1.8 s. So, in the last 10 minutes of December (no January node is made),
       decode each image and draw the layers of the phase that midnight opens (night), one step per idle slice, into a
       detached canvas. The other phases are prepared one at a time after January is up. A page opened after midnight
       prepares the current phase the same way while the scene is still transparent. January is shown only once the
       phase it opens on is prepared; until then December stays up. */
    var PREP_AHEAD = true;
    var prep = { bits: {}, failed: {}, steps: [], running: false, canvases: {}, phaseDone: {}, started: false, nightReadyBeforeSwitch: false };
    S.prep = prep;
    function prepIdle(fn) {
      /* one step per frame: idle callbacks can sit until their timeout, and the Dec 31 check only waits 3 s */
      if (g.requestAnimationFrame) g.requestAnimationFrame(function () { fn(); });
      else setTimeout(fn, 16);
    }
    function flatLayersOf(spec) {
      return spec.layers.filter(function (L) { return L.id !== "sky" && L.kind !== "chore" && L.ready && L.src; });
    }
    function prepSources(spec) {
      var out = [];
      phaseIds().forEach(function (p) { var b = spec.bg[p]; if (b && b.ready && b.src && out.indexOf(b.src) < 0) out.push(b.src); });
      flatLayersOf(spec).forEach(function (L) { if (out.indexOf(L.src) < 0) out.push(L.src); });
      return out;
    }
    function decodeOne(src, done) {
      if (prep.bits[src] || prep.failed[src]) { done(); return; }
      preload(src, function (ok) {
        if (!ok) { prep.failed[src] = true; done(); return; }
        var im = imgEls[src];
        if (g.createImageBitmap) {
          g.createImageBitmap(im).then(function (bm) { prep.bits[src] = bm; done(); }, function () { prep.bits[src] = im; done(); });
        } else { prep.bits[src] = im; done(); }
      });
    }
    function phasePick(spec, p) {
      var ids = phaseIds(), i = ids.indexOf(p);
      if (spec.bg[p] && spec.bg[p].ready && prep.bits[spec.bg[p].src]) return spec.bg[p].src;
      for (var d = 1; d < ids.length; d++) {
        if (i - d >= 0 && spec.bg[ids[i - d]] && prep.bits[spec.bg[ids[i - d]].src]) return spec.bg[ids[i - d]].src;
        if (i + d < ids.length && spec.bg[ids[i + d]] && prep.bits[spec.bg[ids[i + d]].src]) return spec.bg[ids[i + d]].src;
      }
      return null;
    }
    function queuePhase(spec, p) {
      if (prep.phaseDone[p] || prep.queued && prep.queued[p]) return;
      prep.queued = prep.queued || {};
      prep.queued[p] = true;
      var cv = document.createElement("canvas");
      cv.width = 1920; cv.height = 1080;
      var ctx = cv.getContext("2d");
      prep.steps.push(function () {
        var src = phasePick(spec, p);
        if (!src) { prep.phaseDone[p] = "failed"; return; }
        ctx.globalCompositeOperation = "source-over";
        ctx.clearRect(0, 0, 1920, 1080);
        drawCover(ctx, prep.bits[src], 0, 0, 1920, 1080);
      });
      flatLayersOf(spec).forEach(function (L) {
        prep.steps.push(function () {
          if (prep.phaseDone[p] === "failed" || !prep.bits[L.src]) return;
          ctx.save();
          if (L.blend && L.blend !== "normal") ctx.globalCompositeOperation = L.blend;
          drawCover(ctx, prep.bits[L.src], -1920 * 0.02, -1080 * 0.02, 1920 * 1.04, 1080 * 1.04);
          ctx.restore();
        });
      });
      prep.steps.push(function () {
        if (prep.phaseDone[p] === "failed") return;
        prep.canvases[p] = cv;
        prep.phaseDone[p] = "ready";
        /* IL-195: record the pre-midnight night prep when the phase becomes ready, not only on the next 1 s tick */
        if (p === "night" && nowMs() < T0) prep.preparedBeforeMidnight = true;
      });
    }
    function runPrep() {
      if (prep.running) return;
      prep.running = true;
      var step = function () {
        var fn = prep.steps.shift();
        if (!fn) { prep.running = false; if (prep.after) prep.after(); return; }
        try { fn(); } catch (e) { /* keep going */ }
        prepIdle(step);
      };
      prepIdle(step);
    }
    function startPrep(firstPhase, rest) {
      var spec = C.scenes[host];
      if (!spec || spec.base !== "bg" || !spec.bg) return;
      if (!prep.started) {
        prep.started = true;
        prepSources(spec).forEach(function (src) { prep.steps.push(function () { /* placeholder */ }); });
        prep.steps = [];
        prepSources(spec).forEach(function (src) { prep.steps.push(function (done) { decodeOne(src, done); }); prep.steps[prep.steps.length - 1].async = true; });
      }
      queuePhase(spec, firstPhase);
      if (rest) phaseIds().forEach(function (p) { if (p !== firstPhase) queuePhase(spec, p); });
      runPrepAsync();
    }
    function runPrepAsync() {
      if (prep.running) return;
      prep.running = true;
      var step = function () {
        var fn = prep.steps.shift();
        if (!fn) {
          prep.running = false;
          if (S.active && S.scene) applySceneState(S.scene, nowMs());
          return;
        }
        if (fn.async) {
          var called = false;
          try { fn(function () { if (!called) { called = true; prepIdle(step); } }); } catch (e) { prepIdle(step); }
        } else {
          try { fn(); } catch (e) { /* */ }
          prepIdle(step);
        }
      };
      prepIdle(step);
    }
    function phasePrepared(p) {
      var spec = C.scenes[host];
      if (!PREP_AHEAD || !spec || spec.base !== "bg" || !spec.bg) return true;
      return prep.phaseDone[p] === "ready" || prep.phaseDone[p] === "failed" && false;
    }

    /* ---------- activation ---------- */
    var preloadedJan = false;
    /* Resolves once every ready art file for the scene is decoded (or failed), capped at 1500 ms so a slow file never leaves December up. */
    function whenReady(name, cb) {
      var sp = C.scenes[name], srcs = [];
      sp.layers.forEach(function (L) { if (L.ready && L.src) srcs.push(L.src); });
      (sp.sprites || []).forEach(function (x) { if (x.ready && x.src) srcs.push(x.src); });
      if (sp.base === "bg" && sp.bg) Object.keys(sp.bg).forEach(function (p) { if (sp.bg[p].ready) srcs.push(sp.bg[p].src); });
      if (sp.lightGrades) Object.keys(sp.lights || {}).forEach(function (p) { if (sp.lights[p].ready) srcs.push(sp.lights[p].src); });
      if (kid && C.headers[kid[1]].ready) srcs.push(C.headers[kid[1]].src);
      if (!srcs.length) { cb(); return; }
      var left = srcs.length, done = false;
      var fin = function () { if (!done) { done = true; cb(); } };
      setTimeout(fin, 1500);
      srcs.forEach(function (src) { preload(src, function () { if (--left <= 0) fin(); }); });
    }
    function preloadJanuary() {
      if (preloadedJan) return;
      preloadedJan = true;
      var names = [host].concat(isWall ? ["attract"] : []);
      names.forEach(function (n) {
        var sp = C.scenes[n];
        sp.layers.forEach(function (L) { if (L.ready) preload(L.src, function () {}); });
        (sp.sprites || []).forEach(function (x) { if (x.ready) preload(x.src, function () {}); });
        if (sp.base === "bg" && sp.bg) Object.keys(sp.bg).forEach(function (p) { if (sp.bg[p].ready) preload(sp.bg[p].src, function () {}); });
        if (sp.lightGrades) Object.keys(sp.lights || {}).forEach(function (p) { if (sp.lights[p].ready) preload(sp.lights[p].src, function () {}); });
      });
      if (kid && C.headers[kid[1]].ready) preload(C.headers[kid[1]].src, function () {});
      if (PREP_AHEAD) startPrep("night", false);
    }

    function activate(ms) {
      if (S.active) return;
      if (PREP_AHEAD && C.scenes[host] && C.scenes[host].base === "bg") {
        var openPhase = phaseAt(ms);
        if (!phasePrepared(openPhase)) {
          if (prep.phaseDone[openPhase] === "failed") return;
          startPrep(openPhase, false);
          return;
        }
        if (!S.active && !inJanuary(ms)) return;
        if (ms < T0) return;
        prep.nightReadyBeforeSwitch = prep.nightReadyBeforeSwitch || !!prep.preparedBeforeMidnight;
      }
      S.active = true;
      html.setAttribute("data-janroll", "jan");
      S.scene = buildScene(host);
      if (kid) buildHeader();
      applySceneState(S.scene, ms);
      if (kid) checkChores(true);
      var sc = S.scene, h = hdr;
      whenReady(host, function () {
        if (!S.active || S.scene !== sc) return;
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            sc.root.classList.add("jr-on");
            if (h) h.classList.add("jr-on");
          });
        });
      });
      startLoop();
      if (host === "wall") holdWallBackdrop();
      if (PREP_AHEAD && S.scene && S.scene.bgs && Object.keys(S.scene.bgs).length) {
        phaseIds().forEach(function (q) { queuePhase(S.scene.spec, q); });
        runPrepAsync();
      }
    }
    /* The wall's December cinema (video + WebGL/2D canvases, or the governor's poster) keeps drawing under the
       opaque January scene, where nobody can see it. Once the January fade-in has finished, pause that video and
       hide those layers; put them back before January fades out. Look unchanged: the January bg is opaque. */
    var heldBack = null, holdTimer = 0, holdSince = 0;
    function sceneCovering() {
      /* January covers the wall only when its scene is on, fully faded in, and showing a painted phase bg */
      var sc = S.scene;
      if (!S.active || !sc || !sc.root.classList.contains("jr-on")) return false;
      if (parseFloat(g.getComputedStyle(sc.root).opacity) < 0.99) return false;
      var ids = Object.keys(sc.bgs || {});
      for (var i = 0; i < ids.length; i++) {
        var bg = sc.bgs[ids[i]];
        if (bg.el.classList.contains("jr-vis") && bg.art && !bg.el.hasAttribute("data-jr-standin")) return true;
      }
      return false;
    }
    function holdWallBackdrop() {
      clearTimeout(holdTimer);
      holdSince = Date.now();
      holdTimer = setTimeout(tryHold, (RM.matches ? 1 : C.fadeMs) + 120);
    }
    function tryHold() {
      holdTimer = 0;
      if (!S.active || heldBack) return;
      /* never hide the December backdrop until January is really covering the wall; give up after 60 s and leave it */
      if (!sceneCovering()) {
        if (Date.now() - holdSince < 60000) holdTimer = setTimeout(tryHold, 500);
        return;
      }
      heldBack = [];
      ["bg", "gl", "fx", "poster"].forEach(function (id) {
        var el = document.getElementById(id);
        if (!el) return;
        heldBack.push({ el: el, vis: el.style.visibility, paused: el.tagName === "VIDEO" ? el.paused : null });
        if (el.tagName === "VIDEO" && !el.paused) { try { el.pause(); } catch (e) { /* */ } }
        el.style.visibility = "hidden";
      });
    }
    function keepWallBackdropHeld() {
      /* the cinema governor's one retry (fbLive) clears gl/fx visibility; while January covers the wall, hide them again */
      if (!heldBack || !S.active) return;
      if (!sceneCovering()) { releaseWallBackdrop(); return; }
      heldBack.forEach(function (h) {
        if (h.el.style.visibility !== "hidden") h.el.style.visibility = "hidden";
        if (h.el.tagName === "VIDEO" && !h.el.paused) { try { h.el.pause(); } catch (e) { /* */ } }
      });
    }
    function releaseWallBackdrop() {
      clearTimeout(holdTimer); holdTimer = 0;
      if (!heldBack) return;
      var mode = html.getAttribute("data-scene-mode");
      heldBack.forEach(function (h) {
        var el = h.el, id = el.id;
        if (id === "gl" || id === "fx") {
          /* follow the governor's current mode, not the state saved when January started */
          el.style.visibility = mode === "poster" ? "hidden" : (mode === "live" ? "" : h.vis);
        } else {
          el.style.visibility = h.vis;
        }
        if (el.tagName === "VIDEO" && mode !== "poster" && h.paused === false && el.paused) {
          try { var pr = el.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) { /* */ }
        }
      });
      heldBack = null;
    }
    function deactivate() {
      if (!S.active) return;
      S.active = false;
      releaseWallBackdrop();
      dismissAttract("window");
      var sc = S.scene, h = hdr;
      S.scene = null; hdr = null;
      if (sc) sc.root.classList.remove("jr-on");
      if (h) h.classList.remove("jr-on");
      html.setAttribute("data-janroll", "dec");
      setTimeout(function () {
        if (S.active) return;
        if (sc && sc.root.parentNode) sc.root.parentNode.removeChild(sc.root);
        if (h && h.parentNode) h.parentNode.removeChild(h);
      }, (RM.matches ? 1 : C.fadeMs) + 80);
    }

    function tick() {
      var ms = nowMs();
      /* preload January art in the last 10 minutes of December so midnight swaps from decoded images */
      if (!preloadedJan && ms >= T0 - 10 * 60 * 1000 && ms < T1) preloadJanuary();
      if (ms < T0 && prep.phaseDone.night === "ready") prep.preparedBeforeMidnight = true;
      if (inJanuary(ms)) {
        if (!S.active) activate(ms);
        else if (S.scene) {
          var w = weekAt(ms), p = phaseAt(ms);
          if (w !== S.week || p !== S.phase) applySceneState(S.scene, ms);
          if (S.attractScene && p !== S.attractScene.phase) { applySceneState(S.attractScene, ms); S.attractScene.phase = p; }
        }
        /* the played flag stops a replay; it must not dismiss the reveal that is already showing (next 1 s tick) */
        if (S.attract ? (attractWanted(ms) || (ms >= A0 && ms < A1 && !S.attractDismissed)) : attractWanted(ms)) {
          if (!S.attract) { S.attract = buildAttract(); S.attractState = "showing"; applySceneState(S.attractScene, ms); S.attractScene.phase = phaseAt(ms); }
        } else if (S.attract) {
          dismissAttract("window");
        }
      } else {
        if (S.active) deactivate();
        else if (!html.hasAttribute("data-janroll")) html.setAttribute("data-janroll", "dec");
      }
      if (host === "wall") keepWallBackdropHeld();
      S.now = ms;
    }

    /* ---------- animation loop (parallax drift; transform only) ---------- */
    var raf = 0, running = false, lastT = 0;
    function startLoop() { if (!running) { running = true; lastT = 0; raf = requestAnimationFrame(frame); } }
    function frame(t) {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      if (!S.active) { running = false; return; }
      if (document.hidden) return;
      if (lastT && t - lastT < 15) return;   /* cap at ~60fps on 120Hz panels */
      lastT = t;
      S.frames++;
      if (RM.matches) return;
      var sec = t / 1000;
      [S.scene, S.attractScene].forEach(function (sc) {
        if (!sc) return;
        for (var i = 0; i < sc.layers.length; i++) {
          var r = sc.layers[i], d = r.spec.depth || 0;
          if (r.flat || (!d && !r.spec.drift)) continue;
          var amp = 10 * d + (r.spec.drift ? 6 : 0);
          var x = Math.sin(sec * 0.11 + i * 0.7) * amp;
          var y = Math.cos(sec * 0.07 + i * 0.5) * amp * 0.25;
          r.el.style.transform = "translate3d(" + x.toFixed(2) + "px," + y.toFixed(2) + "px,0)";
        }
        (sc.sprites || []).forEach(function (r, j) {
          var d = r.spec.depth || 0;
          if (!d) return;
          /* a week sprite that is not shown is not moved (it is visibility:hidden; moving it still costs style work) */
          if (!r.el.classList.contains("jr-vis")) return;
          var amp = 10 * d;
          r.art.style.transform = "translate3d(" + (Math.sin(sec * 0.11 + j * 0.7) * amp).toFixed(2) + "px," + (Math.cos(sec * 0.07 + j * 0.5) * amp * 0.25).toFixed(2) + "px,0)";
        });
      });
    }

    function start() {
      css();
      if (RM.addEventListener) RM.addEventListener("change", function () { S.reduced = !!RM.matches; css(); });
      if (kid) { checkChores(true); watchChores(); }
      tick();
      setInterval(tick, 1000);
      document.addEventListener("visibilitychange", function () { if (!document.hidden) tick(); });
    }
    S.tick = tick;
    S.setNow = function (iso) { var v = iso === null ? null : Date.parse(iso); testMs = (v === null || isNaN(v)) ? null : v; tick(); return S.state(); };
    S.state = function () {
      return { host: host, active: S.active, phase: S.phase, week: S.week, now: S.now, reduced: !!RM.matches,
        attract: !!S.attract, attractDismissed: S.attractDismissed, chore: S.chore, frames: S.frames,
        layers: S.scene ? S.scene.layers.map(function (r) { return { id: r.spec.id, kind: r.spec.kind, depth: r.spec.depth, vis: r.el.classList.contains("jr-vis"), standin: r.el.hasAttribute("data-jr-standin") }; }) : [],
        sprites: S.scene ? S.scene.sprites.map(function (r) { return { id: r.spec.id, week: r.spec.week || null, vis: r.el.classList.contains("jr-vis"), ready: r.ready, want: spriteVisible(r.spec, S.week || 1) }; }) : [],
        bgs: S.scene ? Object.keys(S.scene.bgs).map(function (p) { return { phase: p, vis: S.scene.bgs[p].el.classList.contains("jr-vis"), from: S.scene.bgs[p].from || null }; }) : [] };
    };
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
    /* set the attribute as early as possible (script sits at end of body or in head) */
    try { if (inJanuary(nowMs())) html.setAttribute("data-janroll", "jan"); } catch (e) { /* */ }
  }
})(window);
