/* WALLMEDIA1 · Atlas ruling Dec 3 2026 (Nov 9 single-1920-canvas lock, finding 2): a phone shows exactly the wall.
   Before this, LAW8C1 / hub-fit max-width:600px rules still fired inside the scaled stage (leave-by layout switch
   hidden, lights card drew a phone 'All Off'), wall-only min-width rules did not, and the leave-by fitter measured a
   screen-px band on a 0.23x stage ('+3 more' that the wall never shows).
   Can-fail: wardos-stage.js wallMedia() returning early, or the fitter band left in screen px, turns this red. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FIT_SKIP, measureFit, assertFits } from "./fit1920.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/[^\n]*/g, "$1");
const tally = (m) => { const c = {}; for (const l of m.leaves) c[l.t] = (c[l.t] || 0) + 1; return c; };

test("WALLMEDIA1 static: the stage judges width/height media against 1920x1080 below 1920 px (C2, Atlas 2:45 PM Dec 3; was below 1025) and the fitter band is canvas px", () => {
  const st = strip(fs.readFileSync(path.join(ROOT, "wardos-stage.js"), "utf8"));
  assert.match(st, /function wallMedia\(\)/);
  assert.match(st, /innerWidth \|\| 0\) >= 1920\) return;/);
  assert.match(st, /wallMedia\(\);\s*return \{ s: s, left: left, top: top, box: box \};/);
  const bs = strip(fs.readFileSync(path.join(ROOT, "house-board-strip.js"), "utf8"));
  assert.match(bs, /var limit = edge - 32 \* k;/);
  for (const f of fs.readdirSync(ROOT).filter((n) => n.endsWith(".html"))) {
    const h = fs.readFileSync(path.join(ROOT, f), "utf8");
    for (const m of h.matchAll(/wardos-stage\.js\?v=([A-Z0-9]+)/g)) assert.equal(m[1], "HOTFIX1" /* HOTFIX1 r4 · token-only expectation refresh: the stage type lift skips data-type-fit blocks, was WALLMEDIA1 */, f + " wardos-stage.js token");
    for (const m of h.matchAll(/house-board-strip\.js\?v=([A-Z0-9]+)/g)) assert.equal(m[1], "HOTFIX1" /* HOTFIX1 · token-only expectation refresh (Atlas 4:13 PM Dec 8), was TILECUE1 */ /* TILECUE1 weekday cue + All day part, was WALLDECK1 (stale-cue fix), was WALLMEDIA1 */, f + " house-board-strip.js token");
  }
});

test("WALLMEDIA1 browser: at 440@3x and 390 the phone shows exactly the wall (words, layout switch state, lights card)", { skip: FIT_SKIP, timeout: 300000 }, () => {
  const m = measureFit();
  assert.equal(m.wall.wm, null, "the 1920 wall keeps the real viewport (no media rewrite)");
  /* WALLDECK1 r2 (Atlas ruling 1, Dec 5 2026): the Day / Rail / Who / Peek / Radar / List switch is gone from the wall's
     Next Up card. It stays in the DOM (the card still renders through it) but shows no chip; the phone checks below still
     demand exactly the wall's state, so a phone that brought the switch back still goes red. */
  assert.ok(m.wall.sw.present, "wall: leave-by layout switch still in the DOM");
  assert.equal(m.wall.sw.vis, false, "wall: leave-by layout switch hidden (WALLDECK1 ruling 1)");
  assert.deepEqual(m.wall.sw.chips, [], "wall: no switch chip words on the wall");
  for (const k of ["p440", "p390"]) {
    const p = m[k];
    assertFits(p, m.wall, k);
    assert.equal(p.wm, "1", k + ": media judged against the canvas");
    assert.deepEqual(tally(p), tally(m.wall), k + ": every word, and how often, as on the wall");
    assert.equal(p.sw.vis, m.wall.sw.vis, k + ": leave-by layout switch shown exactly as on the wall");
    assert.deepEqual(p.sw.chips, m.wall.sw.chips, k + ": same switch chips as the wall");
    assert.deepEqual(p.lights, m.wall.lights, k + ": lights card state as on the wall");
  }
});

/* C2 (Atlas 2:45 PM Dec 3): Dan's home iPad in landscape (1180x820) sits in the old in-between band (1025..1919) that drew
   an off-spec desk layout. It must show exactly the wall, scaled. Can fail: the breakpoint back at 1025 turns this red. */
test("WALLMEDIA1 browser: iPad landscape 1180x820 shows exactly the wall (words, layout switch state, lights card)", { skip: FIT_SKIP, timeout: 300000 }, () => {
  const m = measureFit();
  const p = m.ipad1180;
  assert.ok(p, "ipad1180 measured");
  assertFits(p, m.wall, "ipad1180");
  assert.equal(p.wm, "1", "ipad1180: media judged against the canvas");
  assert.deepEqual(tally(p), tally(m.wall), "ipad1180: every word, and how often, as on the wall");
  assert.equal(p.sw.vis, m.wall.sw.vis, "ipad1180: leave-by layout switch shown exactly as on the wall");
  assert.deepEqual(p.sw.chips, m.wall.sw.chips, "ipad1180: same switch chips as the wall");
  assert.deepEqual(p.lights, m.wall.lights, "ipad1180: lights card state as on the wall");
});
