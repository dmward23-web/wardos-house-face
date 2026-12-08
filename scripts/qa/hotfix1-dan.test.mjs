/* HOTFIX1 (a) browser · Atlas wall audit (4:13 PM Dec 8 2026): the wall Dad seat shows every row. Real browser on the Dec 4
   fixture (scripts/qa/hotfix1_dan.py), day 12:00 and night 21:30, 1920x1080, plus a torture case: the second Next 24 hours
   stop gets a long neutral Qz title.
   Can fail: the base tree (b8a3f00b7) draws 10 "+N more" cuts in This week (day and night); drop the HOTFIX1 Next 24 hours
   unclamp block in dad-seat.js fitWeek and the torture title is cut ("..." clamp, cutTitle 1). */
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
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/hotfix1_dan.py")], { encoding: "utf8", timeout: 240000 });
  assert.equal(p.status, 0, "hotfix1_dan.py exit " + p.status + " " + String(p.stderr).slice(-600));
  res = JSON.parse(p.stdout.trim().split("\n").pop());
  return res;
};
for (const k of ["day", "night"]) {
  test(`HOTFIX1 (a) browser · ${k}: no "+N more", every week card draws each row, no cut title, nothing under 16 px`, SKIP, () => {
    const r = run()[k];
    assert.equal(r.seat, true, k + " Dad seat present");
    assert.equal(r.errors, 0, k + " page errors");
    assert.equal(r.days, 7, k + " day cards");
    assert.equal(r.more, 0, k + " +N more cuts");
    assert.equal(r.shortDays, 0, k + " day cards missing rows");
    assert.equal(r.cutTitle, 0, k + " cut titles");
    assert.equal(r.small, 0, k + " seat text under 16 px");
  });
}
test("HOTFIX1 (a) browser · torture: a long Next 24 hours title shows whole (no clamp, no ellipsis) at >= 16 px", SKIP, () => {
  const r = run().long;
  assert.equal(r.stretched, true, "torture title injected");
  assert.equal(r.shown, true, "torture title drawn in Next 24 hours");
  assert.equal(r.cutTitle, 0, "cut titles");
  assert.equal(r.small, 0, "seat text under 16 px");
  assert.equal(r.more, 0, "+N more cuts");
});
