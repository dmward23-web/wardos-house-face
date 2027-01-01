/* WALLDECK1 · Dec 5 2026. Turns on the command-deck layer (wardos-deck.css) and puts the moving scene behind it.
   Why the wall was static: the served hub (sheet-index.html) only ever painted a still plate onto #acer-cover;
   the cinema loop was wired into wall.html alone and caps.json says video:false. This mounts Prism's pinned
   December loop (muted, looping, inline, no controls) behind the deck. Reduced motion, a decode error or a
   stall keeps the graded still. One encode only, the 1920x1080 wall loop (locked spec: no phone variant; phones letterbox the
   whole stage). Outside December: no video. */
(function () {
  "use strict";
  var d = document, de = d.documentElement;
  de.classList.add("wd1");
  var DIR = "art/cinema/xmas-2026/";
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
  function mount() {
    if (!season(houseNow()) || d.getElementById("wd1-bg")) return;
    var reduce = false;
    try { reduce = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
    var v = d.createElement("video");
    v.id = "wd1-bg"; v.setAttribute("aria-hidden", "true");
    v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true;
    v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); v.setAttribute("disablepictureinpicture", "");
    v.preload = reduce ? "none" : "auto";
    v.poster = DIR + "xmas-hero-fallback-1920x1080-graded-snowin1.png";   /* SNOWIN1: the clean room plate (no particles over the room); pinned in pins.js */
    if (!reduce) { v.autoplay = true; v.src = DIR + "xmas-hero-loop-1920x1080-25s-wall-snowin1.mp4"; }
    v.addEventListener("error", function () { v.removeAttribute("src"); v.load(); });   /* poster stays */
    d.body.insertBefore(v, d.body.firstChild);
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
  var PINS = [[".hdr-brand", 48, 264], ["#house-wx", 336, 240], ["#index-sensi-chip", 588, 240]];   /* HOTFIX1 (b) NO-LOGO LOCK · no mark pin */
  function pinOne(el, l, w, t, h) {
    var st = el.style, want = l + "px";
    if (st.getPropertyValue("left") === want && st.getPropertyPriority("left") === "important" && st.getPropertyValue("top") === (t || 48) + "px") return;
    st.setProperty("position", "absolute", "important"); st.setProperty("left", want, "important"); st.setProperty("right", "auto", "important");
    st.setProperty("top", (t || 48) + "px", "important"); st.setProperty("width", w + "px", "important"); st.setProperty("height", (h || 80) + "px", "important");
    st.setProperty("margin", "0", "important"); st.setProperty("transform", "none", "important");
  }
  var mo = typeof MutationObserver === "function" ? new MutationObserver(function () { pinAll(); }) : null, watched = [];
  function pinAll() {
    if (d.documentElement.getAttribute("data-emerg2-phone") === "1") return; /* EMERG2: phone layout owns the header row */
    PINS.forEach(function (p) { var el = d.querySelector(p[0]); if (!el) return; pinOne(el, p[1], p[2], p[3], p[4]);
      if (mo && watched.indexOf(el) < 0) { watched.push(el); mo.observe(el, { attributes: true, attributeFilter: ["style"] }); } });
  }
  /* house-board-strip pins the "hot" schedule card position:fixed inline; inside the deck's left rail (whose blur makes it the
     containing block) that throws it off the card and out of view, so keep it in flow in the rail. */
  function flowOne(el) {
    var st = el.style;
    if (st.getPropertyValue("position") === "relative" && st.getPropertyPriority("position") === "important" && st.getPropertyValue("max-width") === "none" &&
        [].every.call(el.querySelectorAll(".leaveby-chip"), function (c) { return c.style.getPropertyValue("width") === "auto"; })) return;
    st.setProperty("position", "relative", "important"); st.setProperty("left", "0px", "important"); st.setProperty("top", "0px", "important");
    st.setProperty("right", "auto", "important"); st.setProperty("bottom", "auto", "important"); st.setProperty("transform", "none", "important");
    var sw = el.querySelector(".leaveby-switch");
    if (sw) { sw.style.setProperty("overflow", "visible", "important"); sw.style.setProperty("padding-top", "8px", "important"); }
    [].forEach.call(el.querySelectorAll(".leaveby-chip"), function (c) {
      c.style.setProperty("width", "auto", "important"); c.style.setProperty("max-width", "none", "important"); c.style.setProperty("padding", "0 16px", "important"); c.style.setProperty("white-space", "nowrap", "important");
    });
    st.setProperty("width", "100%", "important"); st.setProperty("max-width", "none", "important"); st.setProperty("background", "transparent", "important"); st.setProperty("box-shadow", "none", "important"); st.setProperty("border", "0", "important");
  }
  function flowLeaveby() {
    var el = d.querySelector(".panel > .hub-upper > .leaveby"); if (!el) return; flowOne(el);
    if (mo && watched.indexOf(el) < 0) { watched.push(el); new MutationObserver(function () { flowOne(el); }).observe(el, { attributes: true, attributeFilter: ["style"] }); }
  }
  /* prism-face.js paints each person's name as an inline colour pill; inside the deck's framed strip that read as a pill in a
     pill (and the tan Dad pill failed contrast), so the name becomes plain white type with the person's colour as a side bar. */
  function flatOne(el) {
    var st = el.style, bg = st.getPropertyValue("background") || st.getPropertyValue("background-color");
    if (st.getPropertyValue("background") === "transparent" && st.getPropertyValue("border-left-width") === "6px") return;
    var bar = (bg && bg !== "transparent" && bg !== "none") ? bg : (getComputedStyle(el).getPropertyValue("--wd-kid") || "currentColor");
    st.setProperty("background", "transparent", "important"); st.setProperty("border-radius", "0", "important");
    st.setProperty("padding", "4px 0 4px 16px", "important"); st.setProperty("border-left", "6px solid " + bar.trim(), "important");
  }
  function flatLabels() {
    [].forEach.call(d.querySelectorAll(".grid-wrap nav.tile-grid a.tile .tile-label"), function (el) {
      flatOne(el);
      if (mo && watched.indexOf(el) < 0) { watched.push(el); new MutationObserver(function () { flatOne(el); }).observe(el, { attributes: true, attributeFilter: ["style"] }); }
    });
  }
  /* Atlas ruling 1 (r2): the left card shows real Next Up items with times, or folds away. Empty = the feed is offline, or the
     schedule canvas holds no timed item. wardos-deck.css folds .hub-upper on html.wd1-nextup-empty and lifts the offline line. */
  var TIMED = /(?:^|\D)\d{1,2}:\d{2}\s*[ap]/i;
  function nextUp() {
    var c = d.querySelector(".panel > .hub-upper > .leaveby [data-live='leaveby-layouts']");
    /* HOLD1 B3 (IL-043) · fold when the card's own feed (cal-live) has no data, or no timed item is painted. The page-wide
       pf-offline no longer folds it: a held cal-live keeps the card up even when kids-week never answered. */
    var empty = de.classList.contains("pf-off-cal-live") || !c || !TIMED.test(c.textContent || "");
    if (de.classList.contains("wd1-nextup-empty") !== empty) de.classList.toggle("wd1-nextup-empty", empty);
  }
  function watchNextUp() {
    nextUp();
    if (typeof MutationObserver !== "function") return;
    var up = d.querySelector(".panel > .hub-upper");
    if (up) new MutationObserver(nextUp).observe(up, { childList: true, subtree: true, characterData: true });
    new MutationObserver(nextUp).observe(de, { attributes: true, attributeFilter: ["class"] });
  }
  /* r2c: mount() was one-shot, so a page loaded Dec 31 23:59 kept looping into January. Re-check the house clock every
     minute (and when the wall wakes): out of season the scene comes down and the still shows; back in season it mounts. */
  function recheck() {
    var v = d.getElementById("wd1-bg");
    if (season(houseNow())) { if (!v) mount(); return; }
    if (v) { try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {} if (v.parentNode) v.parentNode.removeChild(v); }
    de.classList.remove("wd1-scene");
  }
  function start() { mount(); pinAll(); flowLeaveby(); flatLabels(); watchNextUp();
    setInterval(recheck, 60000); d.addEventListener("visibilitychange", function () { if (!d.hidden) recheck(); }); }
  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", start); else start();
  addEventListener("load", function () { pinAll(); flowLeaveby(); flatLabels(); nextUp(); });
})();
