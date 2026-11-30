/* CHOREFUTURE1 · the chores sheet matches the kid week, Friday evening still marks Friday, and Saturday midnight rolls. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";

test("CHOREFUTURE1 future days do not complete", { skip: browser ? false : "SKIP no playwright", timeout: 180000 }, () => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/chorefuture1.py")], { encoding: "utf8", timeout: 170000 });
  assert.equal(r.status, 0, (r.stderr || "").slice(-800) + (r.stdout || "").slice(-400));
  const o = JSON.parse(r.stdout.trim().split("\n").pop());
  const fri = o.fri;
  assert.equal(fri.after.line, true, "Friday did not say the new week starts at midnight " + JSON.stringify(fri.after).slice(0, 240));
  assert.equal(fri.after.store, fri.before.store, "a future tap wrote storage");
  const friDay = (fri.after.taps || []).find((t) => t.iso === "2026-12-04");
  assert.ok(friDay && friDay.off === false, "Friday 15:30 is not tappable " + JSON.stringify(fri.after.taps).slice(0, 400));
  assert.equal((fri.after.taps || []).some((t) => t.iso > "2026-12-04"), false, "Friday still shows next week " + JSON.stringify(fri.after.taps).slice(0, 400));
  const today = (o.thu.taps || []).find((t) => t.iso === "2026-12-03");
  assert.ok(today, "Thursday has no today button " + JSON.stringify(o.thu.taps).slice(0, 400));
  assert.match(today.cls, /\bdone\b/, "tapping today did not toggle " + JSON.stringify(today));
  const sheet = o.sheetFri;
  assert.equal(sheet.line, true, "sheet-chores missed the midnight line " + JSON.stringify(sheet.taps).slice(0, 400));
  const sheetFri = (sheet.taps || []).find((t) => t.iso === "2026-12-04");
  assert.ok(sheetFri && sheetFri.off === false && /\bis-today\b/.test(sheetFri.cls), "sheet Friday is not tappable " + JSON.stringify(sheet.taps).slice(0, 400));
  assert.equal((sheet.taps || []).some((t) => t.iso > "2026-12-04"), false, "sheet-chores still shows next week " + JSON.stringify(sheet.taps).slice(0, 300));
  for (const key of ["friEve", "sheetEve"]) {
    const row = o[key];
    const before = (row.before.taps || []).find((t) => t.iso === "2026-12-04");
    const after = (row.after.taps || []).find((t) => t.iso === "2026-12-04");
    assert.ok(before && before.off === false, key + " Friday is blocked " + JSON.stringify(row.before.taps).slice(0, 300));
    assert.match(after.cls, /\bdone\b/, key + " Friday did not toggle " + JSON.stringify(after));
    assert.notEqual(row.after.store, row.before.store, key + " Friday tap did not write");
  }
  for (const key of ["satKid", "satSheet"]) {
    const row = o[key];
    assert.equal(row.before.line, false, key + " still shows the Friday cue");
    const sat = (row.after.taps || []).find((t) => t.iso === "2026-12-05");
    assert.ok(sat && sat.off === false && !/\bis-future\b/.test(sat.cls), key + " Saturday did not roll " + JSON.stringify(row.after.taps).slice(0, 300));
    assert.equal(row.after.store, row.before.store, key + " a future tap wrote storage");
    for (const tap of row.after.taps || []) {
      if (tap.iso > "2026-12-05") {
        assert.match(tap.cls, /\bis-future\b/, key + " future day is not grey " + JSON.stringify(tap));
        assert.equal(tap.off, true, key + " future day is tappable " + JSON.stringify(tap));
        assert.equal(tap.grey, true, key + " future day is not dimmed " + JSON.stringify(tap));
        assert.equal(/\bdone\b/.test(tap.cls), false, key + " future day went done " + JSON.stringify(tap));
      }
    }
  }
});
