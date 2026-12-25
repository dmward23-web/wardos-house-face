/* PAIRTILE1 · the Home Screen tile can pair itself. An iOS standalone app has its own empty storage, apart from Safari's, and the
   manifest start_url carries no fragment, so the tile opens with no device key and no hub. pair-tile.js (sheet-index.html only)
   takes the pairing link there. Unit cases run pair-tile.js + the real house-hub.js in a small fake DOM; the last case runs the
   real wall page in Chrome (pairtile1.py) on a qa .invalid host with a fake hub. Every key, code and hub here is synthetic. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const HUB = "https://hub.qa.invalid", CODE = "QaCode_0123456789abcde", KEY = "qa-fake-device-key-0000";
const LINK = "https://qa-page.invalid/sheet-index.html#pair=" + CODE + "&hub=" + encodeURIComponent(HUB);
const SLOTS = ["wardos-lights-proxy-token", "wardosNestProxyToken", "wardos-private-feed-token"];
const tick = () => new Promise((r) => setImmediate(r));

function node(tag) {
  const n = {
    tag, attrs: {}, children: [], listeners: {}, style: { cssText: "" }, className: "", textContent: "", value: "", disabled: false, parent: null,
    setAttribute(k, v) { this.attrs[k] = String(v); }, hasAttribute(k) { return k in this.attrs; },
    appendChild(c) { c.parent = this; this.children.push(c); return c; },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((x) => x !== this); this.parent = null; },
    addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); },
    fire(t, ev = {}) { for (const f of this.listeners[t] || []) f({ isTrusted: true, stopPropagation() {}, ...ev }); },
  };
  return n;
}
const find = (n, a) => (a in n.attrs ? n : n.children.map((c) => find(c, a)).find(Boolean));

/* a wall page on a Pages-like host (no saved hub, no sibling hub), standalone unless told otherwise */
function screen({ href = "https://qa-page.invalid/sheet-index.html", store = {}, standalone = true, displayMode = false, reply, kidWorld = false } = {}) {
  const u = new URL(href), ls = { ...store }, calls = [], nav = [];
  const body = node("body");
  if (kidWorld) body.setAttribute("data-kid-world", "");
  const document = { readyState: "complete", body, createElement: node, getElementById: () => null, addEventListener() {} };
  const win = {
    document, URL, Promise, JSON, Math, Date, innerWidth: 390, innerHeight: 844, addEventListener() {}, setTimeout: () => 0, clearTimeout() {},
    navigator: standalone && !displayMode ? { standalone: true } : {},
    matchMedia: (q) => ({ matches: standalone && displayMode && /standalone/.test(q) }),
    location: { href, hostname: u.hostname, origin: u.origin, pathname: u.pathname, search: u.search, hash: u.hash, replace: (x) => nav.push(x) },
    localStorage: { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: (k) => { delete ls[k]; } },
    sessionStorage: { setItem() {}, getItem: () => null },
    fetch: (url, init) => { calls.push({ url: String(url), init }); const r = reply ? reply({ url, init, ls }) : { status: 200, j: { ok: true, key: KEY } }; return r === "down" ? Promise.reject(new Error("net")) : Promise.resolve({ status: r.status, json: () => Promise.resolve(r.j) }); },
  };
  win.window = win;
  const ctx = vm.createContext(win);
  vm.runInContext(rd("house-hub.js"), ctx, { filename: "house-hub.js" });
  vm.runInContext(rd("pair-tile.js"), ctx, { filename: "pair-tile.js" });
  const s = {
    win, ls, calls, nav, body,
    openBtn: () => find(body, "data-tile-open"),
    card: () => find(body, "data-tile-card"),
    status: () => (find(body, "data-tile-status") || {}).textContent || "",
    async pair(text, ev) {
      if (!s.card()) s.openBtn().fire("click");
      find(body, "data-tile-input").value = text;
      find(body, "data-tile-go").fire("click", ev);
      for (let i = 0; i < 8; i++) await tick();
    },
  };
  return s;
}

test("the tile with no key offers Pair this screen (navigator.standalone and display-mode: standalone), outside the scaled stage", () => {
  for (const s of [screen(), screen({ displayMode: true })]) {
    assert.ok(s.openBtn(), "button");
    assert.equal(s.openBtn().className, "pair-screen", "wardos-stage.js leaves .pair-screen on body, in device pixels");
    s.openBtn().fire("click");
    assert.equal(s.card().className, "pair-screen");
    assert.match(find(s.body, "data-tile-input").style.cssText, /user-select:text/, "paste works on a no-select board");
  }
});

test("Safari (not standalone) is unchanged: nothing added", () => {
  const s = screen({ standalone: false });
  assert.equal(s.body.children.length, 0);
});

test("SEEDGUARD1 · a screen that holds any device key never gets the offer", () => {
  for (const slot of SLOTS) assert.equal(screen({ store: { [slot]: "held-device-key-000000" } }).body.children.length, 0, slot);
});

test("kid pages never get the offer", () => {
  assert.equal(screen({ href: "https://qa-page.invalid/kid-hayes.html" }).body.children.length, 0);
  assert.equal(screen({ kidWorld: true }).body.children.length, 0);
});

test("a pasted pairing link (with chat text around it) redeems on the pinned hub and stores key + hub on this screen", async () => {
  const s = screen();
  await s.pair("Here is the link: " + LINK + ". Works once");
  assert.equal(s.calls.length, 1);
  assert.equal(s.calls[0].url, HUB + "/api/pair");
  assert.equal(s.calls[0].init.method, "POST");
  assert.deepEqual(JSON.parse(s.calls[0].init.body), { code: CODE });
  assert.equal(s.calls[0].init.credentials, "omit");
  assert.equal(s.calls[0].init.referrerPolicy, "no-referrer");
  assert.equal(s.ls["wardos-lights-proxy-token"], KEY);
  assert.equal(s.ls["wardos-lights-proxy"], HUB);
  assert.deepEqual(s.nav, ["/sheet-index.html"], "clean reload, no code in the address");
});

test("a bare code works only when the screen already knows the hub; its own hub wins over the link's", async () => {
  const none = screen();
  await none.pair(CODE);
  assert.equal(none.calls.length, 0);
  assert.match(none.status(), /whole link/);
  const own = screen({ store: { "wardos-lights-proxy": HUB } });
  await own.pair(CODE);
  assert.equal(own.calls[0].url, HUB + "/api/pair");
  const other = screen({ store: { "wardos-lights-proxy": HUB } });
  await other.pair("https://x.invalid/#pair=" + CODE + "&hub=" + encodeURIComponent("https://cams.qa.invalid"));
  assert.equal(other.calls[0].url, HUB + "/api/pair");
});

test("HUBPIN1 · a hub that is not on the pinned list is refused before any request", async () => {
  for (const bad of ["https://evil.example.com", "https://hub.qa.invalid.evil.com", "http://hub.qa.invalid"]) {
    const s = screen();
    await s.pair("https://qa-page.invalid/sheet-index.html#pair=" + CODE + "&hub=" + encodeURIComponent(bad));
    assert.equal(s.calls.length, 0, bad);
    assert.equal(s.ls["wardos-lights-proxy-token"], undefined);
    assert.match(s.status(), /not for this house/);
  }
});

test("a device key is never accepted from the box: legacy key links and junk send nothing and store nothing", async () => {
  for (const text of ["https://qa-page.invalid/sheet-index.html?lightsProxyToken=" + "a".repeat(32), "hello", "", "https://x.invalid/#pair=short&hub=" + encodeURIComponent(HUB)]) {
    const s = screen({ store: { "wardos-lights-proxy": HUB } });
    await s.pair(text);
    assert.equal(s.calls.length, 0, text);
    assert.deepEqual(Object.keys(s.ls), ["wardos-lights-proxy"]);
  }
});

test("TAPPAIR1 · a scripted click or Enter never redeems; a real Enter does", async () => {
  const s = screen();
  await s.pair(LINK, { isTrusted: false });
  find(s.body, "data-tile-input").fire("keydown", { key: "Enter", isTrusted: false });
  await tick();
  assert.equal(s.calls.length, 0);
  find(s.body, "data-tile-input").fire("keydown", { key: "Enter" });
  for (let i = 0; i < 8; i++) await tick();
  assert.equal(s.calls.length, 1);
});

test("SEEDGUARD1 · a key that lands before the tap: no request; one that lands during the request: not replaced", async () => {
  const a = screen();
  a.openBtn().fire("click");
  a.ls["wardos-private-feed-token"] = "held-device-key-000000";
  await a.pair(LINK);
  assert.equal(a.calls.length, 0);
  assert.match(a.status(), /already paired/);
  const b = screen({ reply: ({ ls }) => { ls["wardos-lights-proxy-token"] = "first-device-key-000000"; return { status: 200, j: { ok: true, key: KEY } }; } });
  await b.pair(LINK);
  assert.equal(b.ls["wardos-lights-proxy-token"], "first-device-key-000000");
  assert.deepEqual(b.nav, []);
});

test("a refused, limited, keyless or unreachable redeem stores nothing and says why; the button comes back", async () => {
  for (const [r, re] of [[{ status: 401, j: {} }, /expired or was already used/], [{ status: 429, j: {} }, /Too many tries/], [{ status: 200, j: {} }, /expired or was already used/], ["down", /Could not reach/]]) {
    const s = screen({ reply: () => r });
    await s.pair(LINK);
    assert.match(s.status(), re);
    assert.deepEqual(s.ls, {});
    assert.equal(find(s.body, "data-tile-go").disabled, false);
    assert.equal(find(s.body, "data-tile-input").value, "", "the code does not stay in the box");
  }
});

test("wiring: only the wall page loads pair-tile.js, after house-hub.js; the manifest start_url carries no key or code", () => {
  const idx = rd("sheet-index.html");
  assert.ok(idx.indexOf('src="pair-tile.js?v=') > idx.indexOf('src="house-hub.js?v=') && idx.indexOf('src="house-hub.js?v=') >= 0);
  for (const f of fs.readdirSync(ROOT).filter((x) => x.endsWith(".html") && x !== "sheet-index.html")) assert.doesNotMatch(rd(f), /pair-tile\.js/, f);
  const m = JSON.parse(rd("manifest.webmanifest"));
  assert.equal(m.start_url, "/wardos-house-face/sheet-index.html");
  assert.doesNotMatch(rd("pair-tile.js"), /lightsProxyToken|nestProxyToken=|console\.|history\.|<textarea/);
});

const noBrowser = process.env.QA_NO_BROWSER === "1";
test("Chrome · the real wall page as a tile at 390x844 and 430x932: offer, paste, pair, reload paired; Safari unchanged", { skip: noBrowser && "QA_NO_BROWSER=1", timeout: 420000 }, () => {
  const r = spawnSync(process.env.HOLD1_PY || "python3", [path.join(ROOT, "scripts/qa/pairtile1.py")], { encoding: "utf8", timeout: 400000, env: process.env });
  assert.equal(r.status, 0, (r.stdout || "").slice(-4000) + (r.stderr || "").slice(-3000));
  assert.match(r.stdout, /^PAIRTILE1-BROWSER PASS /m);
});
