/* VIDFAST1 · Dec 5 2026 static checks (no browser; the browser gate is scripts/qa/vidfast1_gate.py).
   WALLDECK1 fast lane: motion only. The hub loads wardos-video.js, which mounts the one pinned wall loop and nothing else:
   no stylesheet, no class, no hide, no layout. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const RELEASE_STAMP = JSON.parse(fs.readFileSync(path.join(ROOT, "version.json"), "utf8")).token;
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const DIR = "art/cinema/xmas-2026/", MP4 = "xmas-hero-loop-1920x1080-25s-wall-snowin1.mp4"; /* SNOWIN1 · the hub loop is the clean room plate */
const Pins = createRequire(import.meta.url)(path.join(ROOT, DIR, "pins.js"));

test("the hub loads wardos-video.js once, in head, after the deck (r2c: one scene owner)", () => {
  const html = read("sheet-index.html");
  assert.equal((html.match(/src="wardos-video\.js\?v=SNOWIN1"/g) || []).length, 1, "one script tag");
  assert.ok(html.indexOf('src="wardos-video.js?v=SNOWIN1"') < html.indexOf("</head>"), "in head"); /* SNOWIN1 · token-only expectation refresh: wardos-video.js re-tokened SNOWIN1 */
  /* r2c (Alfred WALLDECK1 r2b F4, Atlas path ruling): VIDFAST1 merged into WALLDECK1. The deck mounts #wd1-bg first (its
     DOMContentLoaded listener is registered first), so wardos-video.js, which bails on an existing #wd1-bg, never mounts a
     second loop. The browser gate (walldeck1_gate.py G13) proves exactly one #wd1-bg on the page. */
  assert.equal((html.match(new RegExp('src="wardos-deck\\.js\\?v=' + RELEASE_STAMP + '"', 'g')) || []).length, 1, 'one deck script tag'); /* HOLD1 token-only expectation refresh (IL-043): wardos-deck.js re-tokened HOLD1 */
  assert.ok(html.indexOf('src="wardos-deck.js?v=' + RELEASE_STAMP + '"') < html.indexOf('src="wardos-video.js?v=SNOWIN1"'), "deck before video"); /* HOLD1 · token-only expectation refresh (Atlas 12:16 PM Dec 9, IL-043): wardos-deck.js re-tokened HOLD1 */
  for (const f of ["wardos-deck.js", "wardos-video.js"]) assert.ok(/getElementById\("wd1-bg"\)\) return;/.test(read(f)), f + " bails on an existing scene");
});

test("the wall loop ships, matches its verified pin, and is allow-listed", () => {
  const pin = Pins.pins.find((x) => x.file === MP4);
  assert.ok(pin && pin.state === "verified", "verified pin");
  assert.equal(crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, DIR, MP4))).digest("hex"), pin.sha256);
  assert.ok(read("scripts/privacy-art-allowlist.txt").split("\n").includes(DIR + MP4), "allow-listed");
  assert.ok(read("wardos-video.js").includes(DIR + MP4), "the script uses the pinned file");
});

test("motion only: no class, no stylesheet, no hide, no poster, no phone variant", () => {
  const js = read("wardos-video.js").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!/classList|className|createElement\(["']style|createElement\(["']link|insertRule|adoptedStyleSheets/.test(js), "adds no class or stylesheet");
  assert.ok(!/display\s*[:=,]\s*["']?none|visibility\s*[:=]|removeChild\((?!v\))/.test(js), "hides nothing but its own video");
  assert.ok(!/poster/.test(js), "no poster (the still canvas stays underneath)");
  assert.ok(!/960x540|phone/i.test(js), "no phone encode");
  assert.equal((js.match(/getElementById\("acer-cover"\)/g) || []).length, 1, "reads the still only to sit above it");
  /* r2c (Alfred VIDFAST1 F1): December by the house clock (HouseScene.now()) in America/Chicago, not the device clock */
  assert.ok(/prefers-reduced-motion: reduce/.test(js) && /ctMonth\(now\) === 12/.test(js), "reduced motion and December guards");
  assert.ok(/HouseScene\.now\(\)/.test(js) && /timeZone: "America\/Chicago"/.test(js) && !/season\(new Date\(\)\)/.test(js), "season reads the house clock in CT");
  assert.ok(/setInterval\(recheck, 60000\)/.test(js), "re-checks the season (mount is no longer one-shot)");
  const mp4s = fs.readdirSync(path.join(ROOT, DIR)).filter((f) => f.endsWith(".mp4")).sort();
  assert.deepEqual(mp4s, [MP4, "xmas-hero-loop-1920x1080-25s-wall.mp4", "xmas-hero-loop-1920x1080-25s.mp4"], "only the 1920x1080 encodes ship"); /* SNOWIN1 · the clean hub loop joins; the old wall encode stays as it was */
});
