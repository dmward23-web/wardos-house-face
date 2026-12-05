/* WALLDECK1 · Dec 5 2026. Turns on the command-deck layer (wardos-deck.css) and puts the moving scene behind it.
   Why the wall was static: the served hub (sheet-index.html) only ever painted a still plate onto #acer-cover;
   the cinema loop was wired into wall.html alone and caps.json says video:false. This mounts Prism's pinned
   December loop (muted, looping, inline, no controls) behind the deck. Reduced motion, a decode error or a
   stall keeps the graded still. Phones and narrow screens get the 960x540 encode. Outside December: no video. */
(function () {
  "use strict";
  var d = document, de = d.documentElement;
  de.classList.add("wd1");
  var DIR = "art/cinema/xmas-2026/";
  function season(now) { return now.getMonth() === 11; }   /* the December plate only */
  function mount() {
    if (!season(new Date()) || d.getElementById("wd1-bg")) return;
    var reduce = false;
    try { reduce = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
    var small = Math.min(screen.width || 1920, innerWidth || 1920) < 1200;
    var v = d.createElement("video");
    v.id = "wd1-bg"; v.setAttribute("aria-hidden", "true");
    v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true;
    v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); v.setAttribute("disablepictureinpicture", "");
    v.preload = reduce ? "none" : "auto";
    v.poster = DIR + "xmas-hero-fallback-1920x1080-graded.png";
    if (!reduce) { v.autoplay = true; v.src = DIR + (small ? "xmas-hero-loop-960x540-25s-phone.mp4" : "xmas-hero-loop-1920x1080-25s-wall.mp4"); }
    v.addEventListener("error", function () { v.removeAttribute("src"); v.load(); });   /* poster stays */
    /* Outside the wall band (phone letterbox) a soft, dimmed copy of the same scene, not the old porch still. */
    var ext = d.createElement("div");
    ext.id = "wd1-ext"; ext.setAttribute("aria-hidden", "true");
    ext.style.backgroundImage = "url(\"" + DIR + "xmas-hero-fallback-1920x1080-graded.png\")";
    d.body.insertBefore(v, d.body.firstChild); d.body.insertBefore(ext, v);
    de.classList.add("wd1-scene");
    if (!reduce) { var p = v.play(); if (p && p.catch) p.catch(function () { /* autoplay refused: retry on first touch */ d.addEventListener("pointerdown", function () { v.play(); }, { once: true }); }); }
    /* Phones and narrow screens see the wall scaled into a band (WALLMEDIA1); the scene sits exactly under that band. */
    function fit() {
      var st = d.querySelector(".wardos-stage"); if (!st) return;
      var r = st.getBoundingClientRect(), full = r.width >= innerWidth - 1 && r.height >= innerHeight - 1, vs = v.style;
      vs.left = full ? "0" : r.left + "px"; vs.top = full ? "0" : r.top + "px";
      vs.width = full ? "100vw" : r.width + "px"; vs.height = full ? "100vh" : r.height + "px";
    }
    fit(); addEventListener("resize", fit); addEventListener("load", fit);
    var stg = d.querySelector(".wardos-stage");
    if (stg && typeof MutationObserver === "function") new MutationObserver(fit).observe(stg, { attributes: true, attributeFilter: ["style", "class"] });
    d.addEventListener("visibilitychange", function () { if (!d.hidden && !reduce && v.paused && v.src) v.play(); });
  }

  /* Header row: prism-face.js pins these with inline !important, so the deck pins them the same way and
     re-pins if anything moves them (style-attribute observer, no timers). */
  var PINS = [[".hdr-brand", 48, 264], ["#house-wx", 336, 216], ["#index-sensi-chip", 576, 216], ["img#wardos-mark", 832, 256, 56, 64]];
  function pinOne(el, l, w, t, h) {
    var st = el.style, want = l + "px";
    if (st.getPropertyValue("left") === want && st.getPropertyPriority("left") === "important" && st.getPropertyValue("top") === (t || 48) + "px") return;
    st.setProperty("position", "absolute", "important"); st.setProperty("left", want, "important"); st.setProperty("right", "auto", "important");
    st.setProperty("top", (t || 48) + "px", "important"); st.setProperty("width", w + "px", "important"); st.setProperty("height", (h || 80) + "px", "important");
    st.setProperty("margin", "0", "important"); st.setProperty("transform", "none", "important");
  }
  var mo = typeof MutationObserver === "function" ? new MutationObserver(function () { pinAll(); }) : null, watched = [];
  function pinAll() {
    PINS.forEach(function (p) { var el = d.querySelector(p[0]); if (!el) return; pinOne(el, p[1], p[2], p[3], p[4]);
      if (mo && watched.indexOf(el) < 0) { watched.push(el); mo.observe(el, { attributes: true, attributeFilter: ["style"] }); } });
  }
  /* An empty schedule card (unpaired, or nothing left today) folds away instead of sitting over the art as a blank slab. */
  function emptyCheck() {
    var u = d.querySelector(".panel > .hub-upper"); if (!u) return;
    var lay = u.querySelector(".leaveby-layouts"), nt = u.querySelector(".hub-next-title");
    var empty = !(lay && lay.textContent.trim()) && !(nt && nt.textContent.trim());
    if (u.classList.contains("wd1-empty") !== empty) u.classList.toggle("wd1-empty", empty);
  }
  function watchUpper() {
    var u = d.querySelector(".panel > .hub-upper"); if (!u) return; emptyCheck();
    if (typeof MutationObserver === "function") new MutationObserver(emptyCheck).observe(u, { childList: true, subtree: true, characterData: true });
  }
  function start() { mount(); pinAll(); watchUpper(); }
  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", start); else start();
  addEventListener("load", pinAll);
})();
