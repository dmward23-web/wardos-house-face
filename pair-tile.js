/* PAIRTILE1 · pair INSIDE an installed Home Screen app (iOS standalone).
 * Why: an iOS Home Screen web app keeps its own storage, apart from Safari's. manifest.webmanifest start_url carries no
 * fragment, so the tile opens with no device key and (on the Pages host) no hub either; a #pair= link tapped anywhere
 * opens Safari, never the tile. This adds the one way in: paste the pairing link (or type the code, when this screen
 * already knows the house hub) into the tile and tap Pair.
 * Rules kept: only a one-time code is ever taken from the person (never a device key); SEEDGUARD1: offered and used only
 * while this screen holds NO device key, so nothing here can replace a paired screen's key; TAPPAIR1: redeem only on a
 * real tap; HUBPIN1: the hub is the screen's own, else a link &hub= only if it is pinned (HouseHub.okLinkHub);
 * nothing is written to the URL, the manifest or a log. Kid pages never get it. Load after house-hub.js. */
(function (g) {
  "use strict";
  if (g.PairTile) return;
  var KEY_LS = "wardos-lights-proxy-token";
  var KEY_SLOTS = [KEY_LS, "wardosNestProxyToken", "wardos-private-feed-token"];
  var CODE_RE = /^[A-Za-z0-9_-]{16,64}$/, HUB_RE = /^https:\/\/[A-Za-z0-9.-]+(:\d+)?$/;
  var KID_RE = /\/(?:kid-[a-z-]+|mercury-run)(?:\.html|\/)?$/i;

  function standalone() {
    try { return g.navigator.standalone === true || !!(g.matchMedia && g.matchMedia("(display-mode: standalone)").matches); } catch (e) { return false; }
  }
  function noDeviceKey() {
    try { for (var i = 0; i < KEY_SLOTS.length; i++) { if (g.localStorage.getItem(KEY_SLOTS[i])) return false; } return true; } catch (e) { return false; }
  }
  function kidPage() {
    try {
      if (KID_RE.test(String(g.location.pathname || ""))) return true;
      return !!(document.body && document.body.hasAttribute("data-kid-world"));
    } catch (e) { return true; }
  }

  /* a whole pairing link (with or without chat text around it) or a bare code; anything else is null */
  function readEntry(text) {
    var t = String(text || "").trim().replace(/&amp;/g, "&");
    if (CODE_RE.test(t)) return { code: t, hub: "" };
    var m = /#(pair=[^\s<>"'`]*)/.exec(t);
    if (!m) return null;
    var out = {};
    m[1].split("&").forEach(function (kv) {
      var i = kv.indexOf("=");
      if (i > 0) { try { out[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1).replace(/[.,;:!?)\]]+$/, "")); } catch (e) { /* */ } }
    });
    return CODE_RE.test(out.pair || "") ? { code: out.pair, hub: out.hub || "" } : null;
  }
  function validHub(o) { return !!(o && HUB_RE.test(o) && g.HouseHub && g.HouseHub.okForKey(o)); }
  function pickHub(linkHub) {
    var H = g.HouseHub; if (!H) return "";
    var own = H.lights();
    if (validHub(own)) return own;
    if (!linkHub) return "";
    var o = H.okLinkHub(linkHub);
    return validHub(o) ? o : "";
  }

  function redeem(code, hub, fail) {
    fetch(hub + "/api/pair", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code }), cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, j: j }; }); })
      .then(function (res) {
        if (res.status === 200 && res.j && typeof res.j.key === "string" && res.j.key.length >= 16) {
          if (!noDeviceKey()) { fail("This screen is already paired. Close the app and open it again."); return; }
          g.HouseHub.saveLights(hub);
          try { g.localStorage.setItem(KEY_LS, res.j.key); } catch (e) { fail("This screen could not save its pairing. Check that storage is allowed."); return; }
          try { g.sessionStorage.setItem("wardos-paired-note", "1"); } catch (e) { /* */ }
          g.location.replace(g.location.pathname + g.location.search); /* reload clean, every module starts keyed */
          return;
        }
        fail(res.status === 429 ? "Too many tries. Wait a minute, then ask for a new link." : "That code expired or was already used. Ask for a new link.");
      }, function () { fail("Could not reach the house hub. Check the connection, then ask for a new link."); });
  }

  function el(tag, css, text) {
    var e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (text) e.textContent = text;
    return e;
  }
  var FONT = "font-family:Inter,system-ui,sans-serif;";
  /* "pair-screen" keeps both nodes out of the scaled 1920x1080 stage (wardos-stage.js outsideStage): real device pixels */
  var open = null, card = null;

  function placeOpen() {
    if (!open) return;
    var W = g.innerWidth || 0, H = g.innerHeight || 0, css = open.style;
    var b = document.getElementById("wardos-pair-banner"), r = b && b.getBoundingClientRect ? b.getBoundingClientRect() : null;
    if (W > H && r && r.width > 0) { /* landscape: under the "Setting up this screen" line */
      css.left = Math.max(8, Math.round(r.left)) + "px"; css.top = Math.min(H - 64, Math.round(r.bottom + 10)) + "px"; css.bottom = "auto"; css.transform = "none";
    } else { /* portrait: the empty band under the scaled wall */
      css.left = "50%"; css.top = "auto"; css.bottom = "calc(28px + env(safe-area-inset-bottom, 0px))"; css.transform = "translateX(-50%)";
    }
  }

  function closeCard() { if (card) card.remove(); card = null; }
  function openCard() {
    if (card || !noDeviceKey()) return;
    card = el("div", "position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483000;display:flex;align-items:flex-start;justify-content:center;overflow:auto;background:rgba(8,12,18,.86);padding:calc(12px + env(safe-area-inset-top, 0px)) 12px 12px;box-sizing:border-box");
    card.className = "pair-screen";
    card.setAttribute("data-tile-card", ""); card.setAttribute("role", "dialog"); card.setAttribute("aria-label", "Pair this screen");
    var box = el("div", FONT + "width:100%;max-width:420px;box-sizing:border-box;background:#16202b;color:#f4ead8;border-radius:20px;padding:18px 18px 16px;text-align:center");
    box.appendChild(el("div", "font-size:21px;font-weight:800;margin-bottom:6px", "Pair this screen"));
    box.appendChild(el("div", "font-size:16px;line-height:1.35;margin-bottom:12px", "Press and hold the new pairing link, choose Copy, then paste it here. Don't open the link."));
    var input = el("input", FONT + "display:block;width:100%;box-sizing:border-box;min-height:48px;font-size:17px;padding:10px 12px;border-radius:12px;border:2px solid #8ee7ff;background:#fff;color:#0c1822;-webkit-user-select:text;user-select:text;margin-bottom:10px");
    input.type = "text";
    input.setAttribute("data-tile-input", ""); input.setAttribute("placeholder", "Paste the pairing link"); input.setAttribute("aria-label", "Pairing link or code");
    input.setAttribute("autocomplete", "off"); input.setAttribute("autocapitalize", "none"); input.setAttribute("autocorrect", "off"); input.setAttribute("spellcheck", "false");
    var status = el("div", "font-size:16px;line-height:1.35;min-height:22px;color:#ffd9a0;margin-bottom:8px");
    status.setAttribute("data-tile-status", ""); status.setAttribute("role", "status");
    var go = el("button", FONT + "display:block;width:100%;min-height:52px;font-size:18px;font-weight:800;border-radius:14px;border:0;background:#8ee7ff;color:#0c1822", "Pair");
    go.type = "button"; go.setAttribute("data-tile-go", "");
    var no = el("button", FONT + "display:block;width:100%;min-height:48px;margin-top:6px;font-size:16px;font-weight:600;background:none;border:0;color:#f4ead8", "Not now");
    no.type = "button"; no.setAttribute("data-tile-close", "");
    function fail(msg) { go.disabled = false; go.textContent = "Pair"; status.textContent = msg; }
    function submit(ev) {
      if (!ev || ev.isTrusted !== true || go.disabled) return; /* TAPPAIR1: scripted clicks never redeem */
      if (!noDeviceKey()) { fail("This screen is already paired. Close the app and open it again."); return; }
      var e = readEntry(input.value);
      if (!e) { fail("That is not a pairing link. Copy the whole link and paste it here."); return; }
      var hub = pickHub(e.hub);
      if (!hub) { fail(e.hub ? "That link is not for this house." : "Paste the whole link, not only the code."); return; }
      input.value = ""; status.textContent = "";
      go.disabled = true; go.textContent = "Pairing\u2026";
      redeem(e.code, hub, fail);
    }
    go.addEventListener("click", submit);
    input.addEventListener("keydown", function (ev) { if (ev && ev.key === "Enter") submit(ev); });
    no.addEventListener("click", closeCard);
    card.addEventListener("click", function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); });
    box.appendChild(input); box.appendChild(status); box.appendChild(go); box.appendChild(no); card.appendChild(box);
    document.body.appendChild(card);
  }

  function mount() {
    if (open || !g.HouseHub || !standalone() || !noDeviceKey() || kidPage()) return;
    open = el("button", FONT + "position:fixed;z-index:2147482999;min-height:52px;padding:0 24px;font-size:18px;font-weight:800;white-space:nowrap;border-radius:16px;border:0;background:#8ee7ff;color:#0c1822;box-shadow:0 6px 20px rgba(0,0,0,.45)", "Pair this screen");
    open.type = "button"; open.className = "pair-screen"; open.setAttribute("data-tile-open", "");
    open.addEventListener("click", function (ev) { if (ev && ev.stopPropagation) ev.stopPropagation(); openCard(); });
    document.body.appendChild(open);
    placeOpen();
    /* the stage scales after load and on rotate: follow the banner */
    setTimeout(placeOpen, 600); setTimeout(placeOpen, 1600);
    g.addEventListener("resize", function () { setTimeout(placeOpen, 100); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true }); else mount();

  g.PairTile = { readEntry: readEntry };
})(window);
