/* ORICALM1 · one tame orb that floats near its home spot beside the header. No zipping, no chasing taps. */
(function () {
  if (!document.documentElement.classList.contains("ori-calm")) return;
  var orb = document.createElement("div");
  orb.className = "ori-calm-orb";
  orb.setAttribute("aria-hidden", "true");
  document.body.appendChild(orb);
  function home() {
    var hdr = document.querySelector("header.hdr");
    var r = hdr ? hdr.getBoundingClientRect() : null;
    var x, y;
    if (r && r.left >= 80) { x = r.left - 40; y = r.top + r.height * 0.5; }
    else { x = r ? r.right - 20 : innerWidth - 30; y = r ? r.bottom + 2 : 120; }
    /* ORBSTAGE1 (Dec 3, r15g) · the orb lives inside the scaled 1920 stage, where position:fixed resolves against the
       transformed stage, not the viewport: map viewport px into stage px so 2560 (scale 1.333) never throws it past the right edge.
       At 1920 the stage scale is 1 and its origin is 0,0, so the wall position is unchanged. */
    var cb = orb.parentElement;
    while (cb && cb !== document.documentElement && getComputedStyle(cb).transform === "none") cb = cb.parentElement;
    if (cb && cb !== document.documentElement && cb.offsetWidth) {
      var cr = cb.getBoundingClientRect(), sc = cr.width / cb.offsetWidth || 1;
      x = (x - cr.left) / sc; y = (y - cr.top) / sc;
    }
    orb.style.setProperty("--orb-x", Math.round(x) + "px");
    orb.style.setProperty("--orb-y", Math.round(y) + "px");
  }
  home();
  addEventListener("resize", home);
  setTimeout(home, 800);
})();
/* ORICALM1 · soft dark veil when leaving the main board, so the Ori boards still arrive the way they did. */
(function () {
  var root = document.documentElement;
  if (!root.classList.contains("ori-calm")) return;
  /* VEILPAUSE1 · on leave, hold the board's ambient CSS motion so a slow phone frame paints the veil first; resume on back. */
  var held = [];
  /* VEILPAUSE1 P3 (Alfred) · reduced motion is the OS setting too, not only the ori-reduced class (nothing set that class, so
     the instant path never ran). VEILDROP1 · if the navigation never lands (offline, a stalled server), the veil drops after
     4s and the held motion resumes, so the board is never left behind a blank veil. */
  var RMQ = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null, DROP_MS = 4000;
  function leave(href) { location.href = href; setTimeout(clear, DROP_MS); }
  function clear() {
    /* A restored page still has the leave iris. Hold it long enough for the return read, then fade it off. */
    document.querySelectorAll(".ori-iris[data-calm]").forEach(function (el) {
      if (el.getAttribute("data-calm-fade") === "1") return;
      el.setAttribute("data-calm-fade", "1");
      var start = 0;
      function step(now) {
        if (!start) start = now;
        var t = now - start;
        var op = t < 220 ? 1 : Math.max(0, 1 - (t - 220) / 420);
        el.style.opacity = String(op);
        if (op > 0.001) requestAnimationFrame(step);
        else el.remove();
      }
      requestAnimationFrame(step);
    });
    held.splice(0).forEach(function (an) { try { an.play(); } catch (e) {} });
  }
  addEventListener("pageshow", clear);
  document.addEventListener("click", function (ev) {
    if (ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    var a = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
    if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
    var u; try { u = new URL(a.href, location.href); } catch (e) { return; }
    if (u.origin !== location.origin || !/\.html$/.test(u.pathname) || u.pathname === location.pathname) return;
    ev.preventDefault();
    try { sessionStorage.setItem("ori-veil-next", String(Date.now())); } catch (e) {}
    /* The camera row's tap budget is 300ms. The veil hold below is for the other boards.
       WALLDECK1 r2 (Dan, Dec 5 2026 4:55 PM CT): the camera deck left the wall and cameras open from the dock's Cameras tile,
       so that tile keeps the same 300ms budget (no veil hold). */
    if (a.classList.contains("hub-cam") || (a.closest("nav.hub-launch") && /\/sheet-google-home\.html$/.test(u.pathname))) { leave(u.href); return; }
    var el = document.createElement("div");
    el.className = "ori-iris";
    el.setAttribute("data-calm", "1");
    el.setAttribute("aria-hidden", "true");
    el.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#062018;opacity:1;pointer-events:none";
    /* .ori-iris fades in from 0 over 420ms. That animation overrides this inline
       opacity, and on a stalled thread it finishes on the compositor before any
       sample. The calm veil is already opaque; it does not use that fade. */
    el.style.setProperty("animation", "none", "important");
    try { document.getAnimations().forEach(function (an) { if (an.playState === "running") { an.pause(); held.push(an); } }); } catch (e) {}
    root.appendChild(el);
    void getComputedStyle(el).opacity;
    el.style.opacity = "1";
    if (root.classList.contains("ori-reduced") || (RMQ && RMQ.matches)) { setTimeout(function () { leave(u.href); }, 0); return; }
    /* Opacity is set, not transitioned, so a paused animation cannot pin it at 0.
       The 320ms starts at the first opaque frame. Counting from the click let a
       stalled thread spend the hold before the iris was readable, then leave on
       the next frame. Leave on the frame after it has been painted at >= .9 for
       320ms, and never later than 1.5s. */
    var t0 = Date.now(), gone = false, shown = false, hold = 0;
    function go() { if (gone) return; gone = true; leave(u.href); }
    function tick() {
      if (gone) return;
      /* Until the iris is actually opaque, keep the clock at this frame so a
         stall cannot satisfy the 320ms before a readable paint. */
      if (!hold) {
        t0 = Date.now();
        if ((parseFloat(getComputedStyle(el).opacity) || 0) >= 0.9) hold = 1;
      }
      if (shown) return go(); if (Date.now() - t0 >= 320 && (parseFloat(getComputedStyle(el).opacity) || 0) >= 0.9) shown = true; requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
    setTimeout(go, 1500);
  }, false);
})();
