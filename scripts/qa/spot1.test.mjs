/* SPOT1 · Music on the 1080p wall: unpaired reads as unpaired, idle reads as ready, the wall stage and the home card fit,
 * Dad's board offers a music control (setup only when Spotify needs it). Fast, no browser (the browser gate is spot1_gate.py). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rd = (f) => fs.readFileSync(path.join(root, f), "utf8");

async function phase(key, hub, status = 200, body = { ok: true, state: "idle", setup: { clientId: true, connected: true }, player: { active: false } }) {
  const calls = [];
  const ctx = { console, URL, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, localStorage: { getItem: (k) => (k === "wardos-lights-proxy-token" ? key : null), setItem() {}, removeItem() {} },
    location: { href: "https://example.invalid/sheet-spotify.html", hostname: "example.invalid" }, document: { hidden: false, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] },
    addEventListener() {}, HouseHub: { lights: () => hub, okForKey: () => false },
    fetch: async (u) => { calls.push(String(u)); return { status, ok: status < 400, json: async () => body }; } };
  ctx.window = ctx; vm.createContext(ctx); vm.runInContext(rd("house-spotify.js"), ctx);
  ctx.HouseSpotify.start({});
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  return { phase: ctx.HouseSpotify.get().phase, calls };
}

test("SPOT1 unpaired is not an outage: no key or no saved hub reads no_key and sends nothing", async () => {
  for (const [k, h] of [[null, ""], ["fixture", ""], [null, "https://hub.test"]]) {
    const r = await phase(k, h);
    assert.equal(r.phase, "no_key", JSON.stringify([k, h]));
    assert.deepEqual(r.calls, []);
  }
});

test("SPOT1 the wall's idle + connected answer reads idle; a dead hub still reads offline", async () => {
  assert.equal((await phase("fixture", "https://hub.test")).phase, "idle");
  assert.equal((await phase("fixture", "https://hub.test", 401, {})).phase, "bad_key");
});

test("SPOT1 wall stage: three columns, no page scroll, 64px keys, nothing record-shaped", () => {
  const css = rd("sheet-spotify.css"), wall = css.slice(css.indexOf("/* SPOT1"));
  assert.match(wall, /@media \(min-width: 1600px\) and \(orientation: landscape\)/);
  assert.match(wall, /grid-template-areas: "top top top" "stage hub rooms"/);
  assert.match(wall, /html, html body \{ height: 100%; overflow: hidden; \}/);
  assert.match(wall, /\.spw-ib \{ width: 64px; height: 64px;/);
  assert.match(wall, /\.spw-back \{ height: 72px;/);
  assert.match(wall, /spw-title::before \{ display: none !important; \}/);
  assert.doesNotMatch(wall.replace(/\/\*[\s\S]*?\*\//g, ""), /vinyl|turntable|victrola|record|disc/i);
  assert.match(rd("sheet-spotify.js"), /"Ready to play"/);
  assert.doesNotMatch(rd("sheet-spotify.js"), /pick a playlist below/);
});

test("SPOT1 home card: speaker chips off the wall card, two-line title, 64px skip", () => {
  const css = rd("house-spotify.css"), t = css.slice(css.indexOf("/* SPOT1"));
  assert.match(t, /#hub-spotify-tile \.sp-rooms \{ display: none !important; \}/);
  assert.match(t, /\.sp-title \{[^}]*-webkit-line-clamp: 2 !important/);
  assert.match(t, /\.sp-btn \{ flex: 0 0 64px !important; min-width: 64px !important; \}/);
});

test("SPOT1 Dad's board: music control shown, setup hidden until needed, Desk gate kept, stamps on the pages", () => {
  const dan = rd("sheet-dan.html");
  assert.match(dan, /<a class="ds-pair-btn ds-spot" href="sheet-spotify\.html" data-spot-music>Music<\/a>/);
  assert.match(dan, /href="sheet-spotify-setup\.html" data-spot-setup hidden>/);
  assert.equal((dan.match(/href="sheet-desk-gate\.html"/g) || []).length, 1);
  assert.match(dan, /S\.phase === "need_app" \|\| S\.phase === "need_auth"/);
  for (const [f, a] of [["sheet-dan.html", "house-spotify.js"], ["sheet-index.html", "house-spotify.js"], ["sheet-index.html", "house-spotify.css"], ["sheet-spotify.html", "house-spotify.js"], ["sheet-spotify.html", "sheet-spotify.js"], ["sheet-spotify.html", "sheet-spotify.css"]])
    assert.ok(rd(f).includes(a + "?v=SPOT1"), f + " " + a);
});

test("SPOT1 videos: shell paints from the markup, no WebGL world, keyboard does not rescale, footer is two lines", () => {
  const html = rd("sheet-spotify.html"), js = rd("sheet-spotify.js"), lib = rd("sheet-spotify-lib.js");
  assert.doesNotMatch(html, /<script src="ori\/|class="spw-boot"/);
  assert.match(html, /<body class="spw-entered spw-settled spw-nogl spw-gated">/);
  assert.match(html, /id="spw-title">Loading music…</);
  assert.match(js, /window\.addEventListener\("resize", holdForKeyboard, true\)/);
  assert.doesNotMatch(lib, /scrollIntoView\(/);
  assert.match(lib, /'For the whole house, make a speaker group in the Google Home app\.'/);
  assert.match(rd("sheet-spotify.css"), /\.spw-room-ft \{[^}]*-webkit-line-clamp: 2/);
});
