/* SNOWIN1 r1 (Dan Dec 6 4:53 PM "It's snowing in the house too."; Atlas GO Dec 15 2026 6:01 PM, option (a) clean plate 6:32 PM).
   On the December hub at 1920x1080 snow shows only on the window glass and the sill, never over the room, tree, stairs or floor:
   - the coat is masked to Prism's pane mask, lifted above the room plate, and paints nothing in the porch fallback (month-overlay.js);
   - the room plate itself (the hub loop and its poster) is the clean plate, pinned in art/cinema/xmas-2026/pins.js as hubLoop / hubPoster.
   Static law and the plate speck check (scripts/qa/snowin1-plate.mjs, /usr/bin/ffmpeg) run everywhere; the screen-pixel browser gate
   (scripts/qa/snowin1_gate.py, 10 runs) runs where Playwright is installed and QA_NO_BROWSER is not 1. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { plateSpecks, LIMIT } from "./snowin1-plate.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const DIR = "art/cinema/xmas-2026/";
const Pins = createRequire(import.meta.url)(path.join(ROOT, DIR, "pins.js"));
const pin = (role) => Pins.pins.find((p) => p.role === role);
const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, f))).digest("hex");
const MASK = path.join(ROOT, DIR, "window-pane-alpha-1920x1080.png");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";

test("SNOWIN1 plate: the hub plays the clean loop and poster, each one verified pin, allow-listed; the old files stay as they were", () => {
  const loop = pin("hubLoop"), poster = pin("hubPoster");
  assert.ok(loop && poster && loop.state === "verified" && poster.state === "verified", "hubLoop + hubPoster pins");
  for (const p of [loop, poster]) assert.equal(sha(DIR + p.file), p.sha256, p.file);
  const deck = read("wardos-deck.js"), video = read("wardos-video.js"), allow = read("scripts/privacy-art-allowlist.txt").split("\n");
  assert.ok(deck.includes('v.poster = DIR + "' + poster.file + '"') && deck.includes('v.src = DIR + "' + loop.file + '"'), "deck plays the clean plate");
  assert.ok(video.includes('"' + DIR + loop.file + '"'), "wardos-video.js plays the clean loop");
  for (const f of ["xmas-hero-loop-1920x1080-25s-wall.mp4", "xmas-hero-fallback-1920x1080-graded.png"]) {
    assert.ok(!deck.includes('"' + f + '"') && !video.includes(DIR + f + '"'), "the hub no longer plays " + f);
  }
  for (const p of [loop, poster]) assert.ok(allow.includes(DIR + p.file), "allow-listed " + p.file);
  /* the old pins are untouched: the pinned sha equals the sha of the old file itself (no 64-hex literal, so pii-guard stays clean) */
  assert.equal(pin("loopWall").sha256, sha(DIR + "xmas-hero-loop-1920x1080-25s-wall.mp4"), "the old wall loop pin is untouched");
  assert.equal(pin("fallback").sha256, sha(DIR + "xmas-hero-fallback-1920x1080-graded.png"), "the old poster pin is untouched");
  assert.equal(pin("loopWall").file, "xmas-hero-loop-1920x1080-25s-wall.mp4");
  assert.equal(pin("fallback").file, "xmas-hero-fallback-1920x1080-graded.png");
});

test("SNOWIN1 plate speck check: the clean loop and poster carry no moving bright blobs over the room; the original plate is RED (control)", () => {
  const loop = plateSpecks(path.join(ROOT, DIR, pin("hubLoop").file), MASK), poster = plateSpecks(path.join(ROOT, DIR, pin("hubPoster").file), MASK);
  assert.ok(loop.perFrame <= LIMIT.video, "hub loop blobs/frame " + loop.perFrame);
  assert.ok(poster.perFrame <= LIMIT.poster, "hub poster blobs " + poster.perFrame);
  const oldLoop = plateSpecks(path.join(ROOT, DIR, "xmas-hero-loop-1920x1080-25s-wall.mp4"), MASK);
  const oldPoster = plateSpecks(path.join(ROOT, DIR, "xmas-hero-fallback-1920x1080-graded.png"), MASK);
  assert.ok(oldLoop.perFrame > 5 * LIMIT.video, "control: original loop blobs/frame " + oldLoop.perFrame);
  assert.ok(oldPoster.perFrame > 5 * LIMIT.poster, "control: original poster blobs " + oldPoster.perFrame);
});

test("SNOWIN1 coat: hub mask, lift and fallback in month-overlay.js; the room sill literal is WardosScene.PANE_SILL", () => {
  const s = read("month-theme/month-overlay.js"), scene = read("wardos-scene.js");
  assert.ok(/function hubPage\(\) \{ return \/\(\?:\^\|\\\/\)sheet-index\\\.html\$\/\.test/.test(s), "hubPage");
  assert.ok(s.includes('img.src = base + "art/cinema/xmas-2026/window-pane-alpha-1920x1080.png"'), "the hub coat loads Prism's pane mask");
  assert.ok(s.includes('} else if (mode !== "kid" && document.getElementById("wd1-bg")) {'), "room plate up -> cinema rule");
  assert.ok(s.includes('} else if (dec && mode !== "kid" && hubPage()) {\n      return null;'), "hub fallback paints nothing");
  assert.ok(s.includes('L.style.zIndex = hubPage() ? "1" : "0";'), "hub coat lifted above the room plate");
  assert.ok(s.includes('var cw = cinemaWin(W, H, mode, sp.id === "december");'), "drawCoat passes the month");
  const lit = /l = \{ x0: (\d+), x1: (\d+), y0: (\d+), y1: (\d+) \};/.exec(s), ps = /PANE_SILL = Object\.freeze\(\{ x0: (\d+), x1: (\d+), y0: (\d+), y1: (\d+) \}\)/.exec(scene);
  assert.ok(lit && ps, "both sill lines found");
  assert.deepEqual(lit.slice(1), ps.slice(1), "sill literal = WardosScene.PANE_SILL");
});

test("SNOWIN1 gate (real browser, screen pixels at 1920x1080): 10 runs, 0 fail", { skip: browser ? false : "SKIP no playwright" }, () => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/snowin1_gate.py")], { encoding: "utf8", timeout: 1500000 });
  const sum = (r.stdout || "").trim().split("\n").pop();
  assert.equal(r.status, 0, sum + "\n" + (r.stdout || "").split("\n").filter((l) => /"fails": \["/.test(l)).slice(0, 4).join("\n") + (r.stderr || "").slice(-400));
  assert.match(sum, /^SNOWIN1 gate: 10 runs, 0 fail$/);
});
