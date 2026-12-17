/* NAVFLASH1 B4 (IL-062) · release marker only: dispatches kw-ready once the final list is on screen.
   r3 F1: the kid cue is a feed-rendered musts tile (#sec-musts [data-mount-quests] [data-check]); the old
   [data-day-iso] cue went stale on the HUBFW1 base, where musts render as tiles, so every kid board fell to the 2.5 s floor.
   Owns no timer (the inline head script owns the 2.5 s floor and the 4 s cap). One source only: silent when
   html[data-kc="1"] is set or window.KidChores exists (KIDCHORE1 r2 kid-chores.js then owns kw-ready). */
(function (global) {
  "use strict";
  var h = document.documentElement, fired = false, mo = null;
  function sel() {
    return h.getAttribute("data-nf-page") === "today" ? (h.getAttribute("data-nf-sel") || "#nf-none") : "#sec-musts [data-mount-quests] [data-check]";
  }
  function otherSource() { return h.getAttribute("data-kc") === "1" || !!global.KidChores; }
  function check() {
    if (fired || otherSource()) return false;
    if (!document.querySelector(sel())) return false;
    fired = true; if (mo) { mo.disconnect(); mo = null; }
    try { global.dispatchEvent(new Event("kw-ready")); } catch (e) {}
    return true;
  }
  function watch() {
    if (check()) return;
    var root = h.getAttribute("data-nf-page") === "today" ? document.body : (document.getElementById("sec-musts") || document.body);
    if (!root || typeof MutationObserver === "undefined") return;
    mo = new MutationObserver(function () { check(); });
    mo.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["data-check"] });
  }
  global.NfReady = { refresh: function () { fired = false; watch(); } };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch); else watch();
})(window);
