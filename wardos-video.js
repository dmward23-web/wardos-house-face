/* VIDFAST1 · Dec 5 2026 (WALLDECK1 fast lane; Alfred's video-only alternative, Atlas GO). Motion only, no layout:
   the served hub (sheet-index.html) only ever painted the still plate onto #acer-cover. This mounts Prism's pinned December loop
   (muted, looping, inline, no controls) directly above that still and under the board. It adds no class and no stylesheet,
   moves and hides nothing; the still canvas stays underneath, so a decode error, a stall or a refused autoplay shows the still.
   Reduced motion: no video. Outside December: no video. One encode only, the 1920x1080 wall loop (no phone variant, no poster). */
(function () {
  "use strict";
  var d = document;
  var SRC = "art/cinema/xmas-2026/xmas-hero-loop-1920x1080-25s-wall-snowin1.mp4";   /* SNOWIN1: the clean room plate, pinned in pins.js */
  /* r2c (Alfred VIDFAST1 F1 / WALLDECK1 F5): the season follows the HOUSE clock (HouseScene.now(): pinned or live) in
     America/Chicago, the same clock DECCOVER2 uses for the still, so a pinned November house never plays the December loop
     and a pinned December house on a November device does. Falls back to the device clock. */
  function houseNow() {
    var w = new Date();
    try { if (window.HouseScene && typeof HouseScene.now === "function") { var hn = HouseScene.now(); if (hn && !isNaN(+hn)) w = new Date(+hn); } } catch (e) { w = new Date(); }
    return w;
  }
  function ctMonth(when) {
    try { return Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "numeric" }).format(when)); } catch (e) { return when.getMonth() + 1; }
  }
  function season(now) { return ctMonth(now) === 12; }   /* the December plate only */
  var failed = false;   /* a decode error or 404 is final for this page: the still stays, no re-fetch every minute */
  function mount() {
    if (failed || !season(houseNow()) || d.getElementById("wd1-bg")) return;
    try { if (matchMedia("(prefers-reduced-motion: reduce)").matches) return; } catch (e) {}
    var v = d.createElement("video");
    v.id = "wd1-bg"; v.setAttribute("aria-hidden", "true");
    v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true; v.autoplay = true; v.preload = "auto";
    v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); v.setAttribute("disablepictureinpicture", "");
    v.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;object-fit:cover;z-index:0;pointer-events:none;background:transparent";
    v.addEventListener("error", function () { failed = true; if (v.parentNode) v.parentNode.removeChild(v); });   /* the still canvas shows */
    v.src = SRC;
    /* same z as #acer-cover, painted after it: sit right after the canvas if it exists; wardos-stage.js inserts the canvas
       as body's first child, which keeps it before (under) the video either way */
    var c = d.getElementById("acer-cover");
    if (c && c.parentNode === d.body) d.body.insertBefore(v, c.nextSibling); else d.body.insertBefore(v, d.body.firstChild);
    var p = v.play(); if (p && p.catch) p.catch(function () { d.addEventListener("pointerdown", function () { v.play(); }, { once: true }); });
    /* phones see the wall scaled into a band (WALLMEDIA1); the loop sits exactly under that band, like the still */
    function fit() {
      var st = d.querySelector(".wardos-stage"); if (!st) return;
      var r = st.getBoundingClientRect(), full = r.width >= innerWidth - 1 && r.height >= innerHeight - 1, vs = v.style;
      vs.left = full ? "0" : r.left + "px"; vs.top = full ? "0" : r.top + "px";
      vs.width = full ? "100vw" : r.width + "px"; vs.height = full ? "100vh" : r.height + "px";
    }
    fit(); addEventListener("resize", fit); addEventListener("load", fit);
    var stg = d.querySelector(".wardos-stage");
    if (stg && typeof MutationObserver === "function") new MutationObserver(fit).observe(stg, { attributes: true, attributeFilter: ["style", "class"] });
    d.addEventListener("visibilitychange", function () { if (!d.hidden && v.paused && v.parentNode) v.play(); });
  }
  /* r2c: re-check the house clock every minute and on wake (mount was one-shot: Dec 31 23:59 kept looping into January). */
  function recheck() {
    var v = d.getElementById("wd1-bg");
    if (season(houseNow())) { if (!v) mount(); return; }
    if (v && v.parentNode) { try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {} v.parentNode.removeChild(v); }
  }
  function start() { mount(); setInterval(recheck, 60000); d.addEventListener("visibilitychange", function () { if (!d.hidden) recheck(); }); }
  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", start); else start();
})();
