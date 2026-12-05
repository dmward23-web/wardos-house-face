// MONTHFIT1 (Dec 2 2026): early in a month every week shows; the month grid must stay inside the 1920x1080 wall
// safe area (bottom <= 1032), no day may clip its items, and every item a day can't show is counted in its "+N more".
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
test("MONTHFIT1 month weeks fit the wall, no day clips, and +N more counts every hidden item", SKIP, () => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/monthfit1_probe.py")], { encoding: "utf8", timeout: 180000 });
  assert.equal(r.status, 0, r.stderr);
  const data = JSON.parse(r.stdout.trim());
  for (const [name, c] of Object.entries(data)) {
    assert.ok(c.n >= 35, name + " visible cells " + c.n);
    assert.ok(c.shH <= 1088, name + " page scroll height " + c.shH);
    let accounted = 0;
    for (const d of c.days) {
      assert.ok(d.bottom <= 1032.5, name + " " + d.k + " bottom " + d.bottom);
      assert.ok(d.sh <= d.ch + 1, name + " " + d.k + " clips " + d.sh + " > " + d.ch);
      if (d.k !== "out") {
        assert.equal(d.shown + d.mn, d.fx, name + " " + d.k + " shown " + d.shown + " + more " + d.mn + " != fixture " + d.fx);
        if (d.fx >= 1) assert.ok(d.shown >= 1, name + " " + d.k + " shows no item at all");
        accounted += d.shown + d.mn;
      }
    }
    assert.equal(accounted, c.total, name + " every fixture item is shown or counted");
  }
});
