/* PFCHIP1 (0010, Dec 4) · Atlas F4 (Alfred 0009): the pf-flag chip must actually render and be measured wall-scaled.
   The offline / stale status chip (max-width:700 phone placement under the kid header) could never render: WGQUIET1
   returned before it was built, so 0010 removed it. The pairing chip (.pf-flag--pair) is the only pf-flag. Public wall
   surfaces hide it on purpose (house-scroll.css, wall-acer-lock.css); scripts/qa/pfchip1.py lifts that hide with a
   test-only style tag on an unpaired screen and measures the chip in 1920x1080 canvas px on the hub and Dad at 1920x1080,
   1180x820 (iPad, touch, DPR 2) and 430x932 (phone, touch, DPR 3).
   Law: the chip lives inside the stage, sits inside it, and its canvas rect matches the 1920 rect within 1.5 px at every
   size; the public hide still holds before the fixture lifts it; no page errors.
   Can fail: put 4011179b's private-feed.js back (device-px sizing, max-width:700 phone rule) and the 430 chip shrinks to
   395.6 canvas px wide at x 762.2 (1920: 598.6 at 660.7), so both routes go red at p430. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api, PIL"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright/PIL (QA_NO_BROWSER)" };
const ROUTES = ["sheet-index", "sheet-dan"];
const SIZES = ["1920", "ipad1180", "p430"];
let res = null;
const run = () => {
  if (res) return res;
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/pfchip1.py"), "-", ROUTES.join(",")], { encoding: "utf8", timeout: 400000, maxBuffer: 1 << 24 });
  assert.equal(p.status, 0, "pfchip1.py exit " + p.status + " " + String(p.stderr).slice(-600));
  res = JSON.parse(p.stdout.trim().split("\n").pop());
  return res;
};
for (const route of ROUTES) {
  test("PFCHIP1 · " + route + ": the pairing chip renders inside the stage, wall-scaled at 1920, 1180x820 and 430x932", { ...SKIP, timeout: 420000 }, () => {
    const r = run();
    const ref = r[route + "@1920"];
    assert.ok(ref && ref.chip, route + " @1920: no pairing chip on an unpaired screen");
    for (const s of SIZES) {
      const o = r[route + "@" + s];
      assert.ok(o && o.chip, route + " @" + s + ": no chip");
      assert.equal(o.stageAttr, "1", route + " @" + s + ": not a staged board");
      assert.deepEqual(o.errors, [], route + " @" + s + ": page errors");
      assert.equal(o.publicDisplay, "none", route + " @" + s + ": the public no-pairing-chip rule no longer hides it");
      assert.equal(o.display, "block", route + " @" + s + ": fixture did not render the chip");
      assert.ok(o.inStage, route + " @" + s + ": chip is outside the .wardos-stage node");
      assert.ok(o.inside, route + " @" + s + ": chip runs outside the canvas " + JSON.stringify(o.box));
      o.canvas.forEach((v, i) => assert.ok(Math.abs(v - ref.canvas[i]) <= 1.5,
        route + " @" + s + ": canvas rect " + JSON.stringify(o.canvas) + " is not the 1920 rect " + JSON.stringify(ref.canvas)));
    }
  });
}
