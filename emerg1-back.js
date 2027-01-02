/* EMERG1-BACK (Dan Dec 23 2026) · every sheet goes back to the board it came from. Self-contained block: its own style, no
   layout rule shared with any page (EMERG2 owns the phone layout). The origin is read from ?from=, then document.referrer, then
   this tab's last board; only the board files below are ever accepted, and the target is built from the matched key, so
   ?from= cannot send the screen anywhere else. No history.back(): a kiosk with no history still goes to the board. */
(function (g) {
  "use strict";
  var BOARDS = { "sheet-index.html": "Home", "sheet-today.html": "Today", "kid-ainsley.html": "Ainsley", "kid-hayes.html": "Hayes", "kid-harris.html": "Harris" };
  var KEY = "wardos-back-from";
  function own(k) { return Object.prototype.hasOwnProperty.call(BOARDS, k); }
  function fileOf(path) { var f = String(path || "").split("/").pop(); return f || "index.html"; }
  function pick(search, referrer, here, last) {
    var from = "";
    try { from = new URLSearchParams(search || "").get("from") || ""; } catch (e) { from = ""; }
    if (own(from)) return from;
    var ref = "";
    try { var u = new URL(referrer || ""); if (u.origin === new URL(here).origin) ref = fileOf(u.pathname); } catch (e1) { ref = ""; }
    if (own(ref)) return ref;
    return own(last) ? last : "";
  }
  /* the Dad card on the hub opens the Today sheet, so both count as "Dad's board": a kid board opened from either goes back there,
     even after a trip into one of the kid's own sheets (up = the value remembered for that kid board) */
  var UPS = { "sheet-today.html": 1 };   /* the Dad-only sheets are URL-only: never a way back to them from here */
  function up(me, search, referrer, here, stored) {
    if (!/^kid-/.test(me)) return "";
    var f = pick(search, referrer, here, "");
    if (UPS[f]) return f;
    if (f) return "";                                   /* came from Home or another kid board */
    return UPS[stored] ? stored : "";
  }
  var api = { BOARDS: BOARDS, pick: pick, up: up };
  g.WardBack = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  var doc = g.document;
  if (!doc) return;

  var me = fileOf(g.location.pathname), isBoard = own(me), last = "";
  try { last = sessionStorage.getItem(KEY) || ""; } catch (e) { last = ""; }
  var from = pick(g.location.search, doc.referrer, g.location.href, isBoard ? "" : last);
  var back = "";
  if (/^kid-/.test(me)) {
    var stored = "";
    try { stored = sessionStorage.getItem(KEY + ":" + me) || ""; } catch (e3) { stored = ""; }
    back = up(me, g.location.search, doc.referrer, g.location.href, stored);
    try { sessionStorage.setItem(KEY + ":" + me, back); } catch (e4) { /* no storage: ?from still works */ }
    if (back) from = back;
  }
  if (from === me) from = "";
  /* the origin this page hands to whatever it opens: a board hands itself, a sheet hands on where it came from. The Today sheet
     is both: it is a sheet for its own Back button and a board for what it opens */
  var hand = isBoard ? me : from;
  try { if (hand) sessionStorage.setItem(KEY, hand); } catch (e2) { /* no storage: ?from and referrer still work */ }

  function decorate(a) {
    var raw = a.getAttribute("href");
    if (!raw || raw.charAt(0) === "#" || !hand) return;
    var u;
    try { u = new URL(raw, g.location.href); } catch (e) { return; }
    var f = fileOf(u.pathname);
    if (u.origin !== g.location.origin || !/\.html$/.test(f) || f === me || a.hasAttribute("data-e1-back") || a.hasAttribute("data-kw-home")) return;
    if (own(f) && !/^kid-/.test(f) && f !== "sheet-today.html") return;   /* going home or to a board is not "opening a sheet" */
    u.searchParams.set("from", hand);
    a.setAttribute("href", u.pathname.split("/").pop() + u.search + u.hash);
  }
  function onTap(ev) { var a = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null; if (a) decorate(a); }
  g.addEventListener("click", onTap, true);
  /* Dad board -> kid board -> Home goes back to the Dad board, not the hub */
  function homeTap(ev) {
    if (!back || ev.button > 0) return;
    var h = ev.target && ev.target.closest ? ev.target.closest("[data-kw-home], a.wardos-home, a.kw-home") : null;
    if (!h) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    g.location.assign(back);
  }
  g.addEventListener("pointerup", homeTap, true);
  g.addEventListener("click", homeTap, true);

  function paint() {
    /* a board shows the button only when it was opened from a different board that is not Home (Dad opens a kid board) */
    if (!from) return;
    if (isBoard && me !== "sheet-today.html" && (!/^kid-/.test(me) || from === "sheet-index.html")) return;
    if (doc.querySelector("[data-e1-back]")) return;
    /* opened from the older wall face: its own Home control already returns there, so no second button pointing at the hub */
    try { if (from === "sheet-index.html" && sessionStorage.getItem("wardos-face") === "wall") return; } catch (e5) { /* no storage */ }
    var st = doc.createElement("style");
    st.textContent = "a[data-e1-back]{position:fixed!important;left:16px!important;bottom:16px!important;z-index:2147483646!important;display:flex!important;align-items:center!important;gap:10px;box-sizing:border-box;min-height:72px!important;min-width:200px!important;padding:0 26px!important;border-radius:18px!important;background:rgba(10,14,22,.94)!important;border:2px solid #c4b49a!important;color:#fff!important;-webkit-text-fill-color:#fff!important;font:800 26px/1.2 Inter,system-ui,sans-serif!important;text-decoration:none!important;pointer-events:auto!important;touch-action:manipulation}";
    doc.head.appendChild(st);
    var a = doc.createElement("a");
    a.setAttribute("data-e1-back", from);
    a.setAttribute("href", from);
    a.textContent = "\u2039 Back to " + BOARDS[from];
    a.addEventListener("click", function (ev) { ev.preventDefault(); ev.stopPropagation(); g.location.assign(from); });
    doc.body.appendChild(a);
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", paint, { once: true }); else paint();
})(typeof window !== "undefined" ? window : globalThis);
