/* HOTFIX1 (c) · hub left list (Atlas 4:13 PM Dec 8 2026: kill "+1 more", no clipping; dedicated red asked by Alfred pre-review 5:52 PM).
   A long Monday evening of neutral stops (Qzstop titles, synthetic feeds) on the hub at 1920x1080: every stop is drawn, none hides
   behind "+N more", none is cut below the upper card or by an ellipsis, and the type stays at or above the 16 px wall floor.
   Base b8a3f00 is red here (it hides rows behind "+N more"). A missing browser or python is a FAIL, never a skip. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FX = path.join(ROOT, "scripts/qa/fixtures/private");
const NOW = "2026-12-07T16:00:00-06:00";
const STOPS = [["16:20", "Qzstop one"], ["16:40", "Qzstop two"], ["17:00", "Qzstop three"], ["17:20", "Qzstop four"], ["17:40", "Qzstop five"], ["18:00", "Qzstop six"], ["18:20", "Qzstop seven"], ["18:40", "Qzstop eight"], ["19:00", "Qzstop nine"], ["19:20", "Qzstop ten"], ["19:40", "Qzstop eleven"]];

function feedsDir() {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "hf1c-"));
  fs.chmodSync(dir, 0o700);
  const kw = JSON.parse(fs.readFileSync(path.join(FX, "kids-week.synthetic.json"), "utf8"));
  kw.asOfIso = NOW; kw.refreshedAt = new Date(Date.now() - 60000).toISOString();
  fs.writeFileSync(path.join(dir, "kids-week.json"), JSON.stringify(kw));
  const cal = JSON.parse(fs.readFileSync(path.join(FX, "cal-live.synthetic.json"), "utf8"));
  cal.fetchedAt = new Date(Date.now() - 60000).toISOString(); cal.asOfIso = "2026-12-07"; cal.windowStart = "2026-12-05"; cal.windowEnd = "2026-12-20";   /* stamped fresh on the real clock, as daytime1 does */
  cal.upcomingLeaves = STOPS.map(([t, s], i) => ({ id: "qc" + i, summary: s, start: "2026-12-07T" + t + ":00-06:00", end: "2026-12-07T" + t + ":00-06:00", location: "Northside", busy: false, allDay: false }));
  if (cal.nextLeave) cal.nextLeave = null;
  fs.writeFileSync(path.join(dir, "cal-live.json"), JSON.stringify(cal));
  const months = JSON.parse(fs.readFileSync(path.join(FX, "cal-months.synthetic.json"), "utf8"));
  for (let d = 1; d <= 20; d++) { const k = "2026-12-" + String(d).padStart(2, "0"); months.days[k] = Object.assign({}, months.days[k] || {}, { withDan: true }); }   /* as daytime1: the away filter keeps the day */
  fs.writeFileSync(path.join(dir, "cal-months.json"), JSON.stringify(months));
  return dir;
}
export function hubC(root) {
  const dir = feedsDir();
  try {
    const out = execFileSync("python3", [path.join(root || ROOT, "scripts/qa/hotfix1_c.py"), dir, NOW], { cwd: root || ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 240000 });
    return JSON.parse(out.trim().split("\n").pop());
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test("HOTFIX1 (c) · hub left list: a long evening shows every stop, no +N more, no cut row, no ellipsis, no type under 16 px", () => {
  const r = hubC();
  assert.equal(r.hub, true, "hub upper card rendered");
  assert.equal(r.errors, 0, "no page errors");
  assert.ok(r.qz >= 3, "the evening stops are on the card (" + r.qz + ")");
  assert.equal(r.more, 0, "no +N more cue");
  assert.equal(r.hidden, 0, "no stop hidden");
  assert.equal(r.clipped, 0, "no row cut below the card");
  assert.equal(r.cut, 0, "no ellipsis cut");
  assert.equal(r.small, 0, "nothing under the 16 px floor");
});
