/* KWWEEK1 (0007 v2, Dec 3) · Atlas 1:19 PM rule: a control hidden on the wall is a product gap unless a Dan lock removed it.
   No Dan lock removed My Week or the day strip (kid-world.css 4635abd56 Nov 6, 603eda1c9 Nov 10 cite none), so the 1920
   kid stage keeps both. Real browser on the real Dec 4 fixture (scripts/qa/kwweek1.py), all three kids.
   Can fail: drop the KWWEEK1 block in kid-world.css and the strip and My Week are display:none (0 days, pathShown false),
   which is also what camrest5 test 2 saw (pad to My week gap null). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
let res = null;
const run = () => {
  if (res) return res;
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/kwweek1.py")], { encoding: "utf8", timeout: 300000 });
  assert.equal(p.status, 0, "kwweek1.py exit " + p.status + " " + String(p.stderr).slice(-600));
  res = JSON.parse(p.stdout.trim().split("\n").pop());
  return res;
};
test("KWWEEK1 · source: the 1920 kid stage shows the week strip, My Week and the open drawer", () => {
  const css = strip(fs.readFileSync(path.join(ROOT, "kid-world.css"), "utf8"));
  assert.match(css, /html\.kw-root:not\(#kwweek1\) body\.kw-on \.kw-week \{\s*display: grid !important;/);
  assert.match(css, /html\.kw-root:not\(#kwweek1\) body\.kw-on \.kw-path \{\s*display: inline-flex !important;/);
  assert.match(css, /html\.kw-root:not\(#kwweek1\) body\.kw-on \.kw-drawer:not\(\[hidden\]\) \{\s*display: block !important;/);
});
const LETTERS = { harris: ["S28", "S29", "M30", "T1", "W2", "T3", "F4"], hayes: ["S28", "S29", "M30", "T1", "W2", "T3", "F4"], ainsley: ["S", "S", "M", "T", "W", "T", "F"] };
for (const kid of ["harris", "hayes", "ainsley"]) {
  test(`KWWEEK1 browser · ${kid} at 1920: 7 day keys and My Week on the stage, on top, wall-sized; My Week opens the week drawer inside the stage`, SKIP, () => {
    const r = run()[kid];
    assert.deepEqual(r.errors, [], kid + " page errors");
    assert.deepEqual(r.days, LETTERS[kid], kid + " day keys");
    for (const b of r.dayBoxes) assert.ok(b.l >= 48 && b.r <= 948 && b.t >= 168 && b.b <= 1032, kid + " day key inside the stage " + JSON.stringify(b));
    assert.deepEqual(r.dayHit, r.days.map(() => true), kid + " every day key is on top at its centre");
    assert.ok(r.dayMinH >= 64, kid + " day key height " + r.dayMinH);
    assert.deepEqual(r.smallDayText, [], kid + " day text under 24px");
    assert.equal(r.pathShown, true, kid + " My Week shown");
    assert.equal(r.pathHit, true, kid + " My Week on top at its centre");
    assert.ok(r.path.b - r.path.t >= 64 && r.path.l >= 48 && r.path.r <= 948 && r.path.t >= 168 && r.path.b <= 1032, kid + " My Week box " + JSON.stringify(r.path));
    assert.ok(r.pathFont >= 24, kid + " My Week font " + r.pathFont);
    if (r.padGap !== null) assert.ok(r.padGap >= 16, kid + " pad to My Week gap " + r.padGap);
    assert.equal(r.drawerBefore.shown, false, kid + " drawer starts closed");
    assert.equal(r.drawer.shown, true, kid + " My Week opens the drawer");
    const d = r.drawer.box;
    assert.ok(d.l >= 48 && d.r <= 948 && d.t >= 168 && d.b <= 1032 && d.b <= r.path.t, kid + " drawer inside the stage and above My Week " + JSON.stringify(d));
    assert.ok(r.drawer.items >= 7, kid + " drawer items " + r.drawer.items);
    assert.deepEqual(r.drawer.small, [], kid + " drawer text under 24px");
    /* KWX64 (Alfred final-aa23 #11, 64 px touch lock): the drawer close x is at least 64x64 canvas px and on top.
       Can fail: min-width/min-height 40px in .cw-x (the 693c2d630 size) measures 40x40. */
    assert.ok(r.drawer.x, kid + " drawer close x shown");
    assert.ok(r.drawer.x.w >= 64 && r.drawer.x.h >= 64, kid + " drawer close x " + JSON.stringify(r.drawer.x));
    assert.equal(r.drawer.x.hit, true, kid + " drawer close x on top at its centre");
    /* KWMORE1: a list that scrolls past the drawer shows "More below"; scrolled to its end, the cue goes. */
    if (r.drawer.overflow) {
      assert.equal(r.drawer.cue, true, kid + " overflowing week list shows the More below cue");
      assert.equal(r.drawerEnd && r.drawerEnd.cue, false, kid + " cue clears at the end of the list");
    } else assert.equal(r.drawer.cue, false, kid + " no cue on a list that fits");
  });
}
/* Atlas 1:45 PM conditions, day and night, all three kids: nothing on the strip or My Week overlaps the schedule band or
   the jar (the light pad gap is camrest5 t2 + the padGap assert above), 0 cut, 0 off-canvas, every key >= 64 px, text >= 24 px. */
for (const kid of ["harris", "hayes", "ainsley"]) for (const tod of ["day", "night"]) {
  test(`KWWEEK1 browser · ${kid} ${tod} at 1920: strip and My Week clear of the schedule band and the jar, 0 cut, 0 off-canvas`, SKIP, () => {
    const r = run()[kid + "-" + tod];
    assert.deepEqual(r.errors, [], kid + " " + tod + " page errors");
    assert.deepEqual(r.days, LETTERS[kid], kid + " " + tod + " day keys");
    assert.ok(r.clear.checked >= 2, kid + " " + tod + " schedule band and jar both found " + JSON.stringify(r.clear));
    assert.deepEqual(r.clear.overlaps, [], kid + " " + tod + " overlaps");
    assert.deepEqual(r.cut, [], kid + " " + tod + " cut text");
    assert.equal(r.offCanvas, 0, kid + " " + tod + " off-canvas");
    assert.ok(r.dayMinH >= 64 && r.path && r.path.b - r.path.t >= 64 && r.path.r - r.path.l >= 64, kid + " " + tod + " tap targets " + r.dayMinH + " " + JSON.stringify(r.path));
    assert.deepEqual(r.smallDayText, [], kid + " " + tod + " day text under 24px");
    assert.ok(r.pathFont >= 24, kid + " " + tod + " My Week font");
    if (r.padGap !== null) assert.ok(r.padGap >= 16, kid + " " + tod + " pad gap " + r.padGap);
  });
}
