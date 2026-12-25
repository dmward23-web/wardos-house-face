/* HOTFIX1 (e) + (f) browser · Atlas wall audit (4:13 PM Dec 8 2026); dedicated reds asked by Atlas 5:49 PM Dec 8.
   Real browser on the Dec 4 fixture (scripts/qa/hotfix1_ef.py) with one neutral all-day row (Qzday outing, midnight to midnight,
   no allDay flag) added to a boy's today list and the Dad list; noon and 21:30.
   Can fail: on base b8a3f00b7 the boy's hero reads 12:00 AM / NOW with a countdown for the all-day row (e), and the hub Dad tile
   repeats the boy's all-day row (f), at both times. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
let res = null;
const run = () => {
  if (res) return res;
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/hotfix1_ef.py")], { encoding: "utf8", timeout: 240000 });
  assert.equal(p.status, 0, "hotfix1_ef.py exit " + p.status + " " + String(p.stderr).slice(-600));
  res = JSON.parse(p.stdout.trim().split("\n").pop());
  return res;
};
for (const k of ["noon", "night"]) {
  test(`HOTFIX1 (e) browser · ${k}: an all-day row on the boy's hero never reads 12:00 AM or NOW and has no countdown`, SKIP, () => {
    const r = run()["e_" + k];
    assert.ok(r.added > 0, "row added");
    assert.equal(r.hero, true, "hero present");
    assert.equal(r.errors, 0, "page errors");
    assert.equal(r.badClock, false, "hero clock reads 12:00 AM or NOW for the all-day row");
    assert.equal(r.countdown, false, "countdown on the all-day row");
    assert.equal(r.heroText, false, "hero text 12:00 AM · NOW");
  });
  test(`HOTFIX1 (f) browser · ${k}: the hub Dad tile never repeats the all-day row the boy's tile shows`, SKIP, () => {
    const r = run()["f_" + k];
    assert.ok(r.added > 0, "row added");
    assert.equal(r.tiles, true, "boy and Dad tiles present");
    assert.equal(r.errors, 0, "page errors");
    /* ROUND1B (Round 1A disclosure 4, Atlas 3:10 PM Dec 17): since IL-001 a timed row wins the boy tile over the all-day row, so at
       noon the boy shows the timed 3:00 PM row; the case under test (Dad never repeats or shows the all-day row) is unchanged */
    if (k === "noon") assert.ok(r.boyHasRow || r.boyTimed, "boy tile shows the all-day row or (IL-001) the timed row that wins (precondition)");
    else assert.equal(r.boyHasRow, true, "boy tile shows the all-day row (precondition)");
    /* DADSWIM1 (Dan photo, Tue Dec 22 2026): a timed row is Dad's own next drive and may match the boy tile; an all-day row may not */
    if (!r.boyTimed) assert.equal(r.dadRepeats, false, "Dad tile repeats the boy tile");
    assert.equal(r.dadHasRow, false, "Dad tile shows the same all-day row");
    assert.equal(r.dadEmpty, false, "Dad tile left empty");
  });
}
