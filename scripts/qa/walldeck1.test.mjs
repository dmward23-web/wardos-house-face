/* WALLDECK1 · Dec 5 2026 static checks (no browser). The browser gate is scripts/qa/walldeck1_gate.py.
   The hub loads the deck layer last, the scene loop is pinned and muted/looping/inline, reduced motion keeps the still,
   and the deck never hides data: it only restyles existing nodes. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, f))).digest("hex");
const DIR = "art/cinema/xmas-2026/";
const ENC = {
  "xmas-hero-loop-1920x1080-25s-wall.mp4": "963ff0a2645359211f2b221d4ce361c90ea92363a5d6661505f75c12ce504bdf",
  "xmas-hero-loop-960x540-25s-phone.mp4": "41c639c5a9d6e8ce28f4c1806098b2f65802100cb1e009fad7485e2fae48ed8c"
};

test("sheet-index loads the deck css after every other stylesheet and the deck js in head", () => {
  const html = read("sheet-index.html");
  const css = html.lastIndexOf('href="wardos-deck.css?v=WALLDECK1"');
  assert.ok(css > 0, "deck css linked");
  const later = html.slice(css).match(/<link[^>]+rel="stylesheet"/g) || [];
  assert.equal(later.length, 0, "no stylesheet after the deck css");
  const js = html.indexOf('src="wardos-deck.js?v=WALLDECK1"');
  assert.ok(js > 0 && js < html.indexOf("</head>"), "deck js in head");
});

test("the two scene encodes ship and match their pins", () => {
  for (const [f, h] of Object.entries(ENC)) assert.equal(sha(DIR + f), h, f);
  const js = read("wardos-deck.js");
  for (const f of Object.keys(ENC)) assert.ok(js.includes(f), "deck js uses " + f);
  const allow = read("scripts/privacy-art-allowlist.txt").split("\n");
  for (const f of Object.keys(ENC)) assert.ok(allow.includes(DIR + f), "allow-listed " + f);
});

test("the scene video is muted, looping, inline, with the graded poster, and reduced motion loads nothing", () => {
  const js = read("wardos-deck.js");
  for (const k of ["v.muted = true", "v.loop = true", "v.playsInline = true", 'setAttribute("muted"', 'setAttribute("playsinline"', "xmas-hero-fallback-1920x1080-graded.png", "prefers-reduced-motion: reduce"]) assert.ok(js.includes(k), k);
  assert.match(js, /if \(!reduce\) \{ v\.autoplay = true; v\.src =/, "src only set when motion is allowed");
  assert.ok(!/\.controls\s*=\s*true|setAttribute\("controls"/.test(js), "no controls");
});

test("December only: the season gate is the month check", () => {
  const js = read("wardos-deck.js");
  const m = js.match(/function season\(now\) \{ return now\.getMonth\(\) === 11; \}/);
  assert.ok(m, "season gate");
  const fn = new Function("now", "return now.getMonth() === 11;");
  assert.equal(fn(new Date(2026, 11, 5)), true);
  assert.equal(fn(new Date(2027, 0, 2)), false);
  assert.equal(fn(new Date(2026, 10, 30)), false);
});

test("the deck css only restyles: no content, no text, no data selectors that inject words", () => {
  const css = read("wardos-deck.css");
  const contents = [...css.matchAll(/(?<![-\w])content:\s*([^;]+);/g)].map((m) => m[1].trim());
  for (const c of contents) assert.ok(/^(""|none)$/.test(c), "content " + c);
  assert.ok(!/@import|url\(\s*["']?https?:/i.test(css), "no remote assets");
  assert.ok(!/(?<![-\w])animation:\s*(?!none)/.test(css), "no new css animation (the loop is the motion)");
});
