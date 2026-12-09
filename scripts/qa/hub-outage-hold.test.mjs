/* HOLD1 · IL-043 (Atlas 12:16 Dec 9 2026, NEVER-AGAIN item 1). Dan saw the wall drop the schedule at 11:54: the box hub was
   paused, private-feed.js went pf-offline, wardos-deck.js nextUp() counted offline as empty and wardos-deck.css folded the
   schedule card. Rule: the last good calendar is held in memory only (never storage); a failed or unreachable hub keeps the
   rows up with a quiet "As of h:mm AM" cue inside the card; the schedule card never folds while timed rows exist.
   Replayed through the real fetch path (scripts/qa/hub_outage_hold.py, fixture hub on loopback, Qz rows only, stamps computed
   from the clock each load runs on). A missing browser or python is a FAIL, never a skip.
   Can-fail: on base 3dd21690 the down state folds the card and draws no rows. HOLD1_ROOT=<copy> replays a mutant copy. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
let R = null;
function run() {
  if (R) return R;
  const args = [path.join(ROOT, "scripts/qa/hub_outage_hold.py")];
  if (process.env.HOLD1_ROOT) args.push(process.env.HOLD1_ROOT);
  const out = execFileSync("python3", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 900000 });
  R = JSON.parse(out.trim().split("\n").pop());
  return R;
}
const shown = (s, k) => { assert.equal(s.card, true, k + ": schedule card is up"); assert.equal(s.folded, false, k + ": not folded"); assert.ok(s.timed >= 1, k + ": timed rows drawn"); };
const cue = (s, k) => {
  assert.equal(s.cue, true, k + ": as-of cue shown");
  assert.equal(s.cueOk, true, k + ": cue reads As of h:mm AM/PM");
  assert.ok(s.cuePx >= 16, k + ": cue at or above the 16px wall floor");
  assert.equal(s.cueInCard, true, k + ": cue inside the card");
  assert.equal(s.cueOverlap, 0, k + ": cue overlaps nothing");
  assert.equal(s.cueCut, false, k + ": cue not cut");
};

test("HOLD1 T0 hub up: rows live, no cue, no offline flag", () => {
  const s = run().up; shown(s, "up");
  assert.equal(s.calFeed, "live"); assert.equal(s.cue, false); assert.equal(s.pfOffline, false, "a healthy hub raises no offline flag");
});
test("HOLD1 T1 hub down: rows held from memory with the as-of cue, card never folds", () => {
  const s = run().down; shown(s, "down"); cue(s, "down");
  assert.equal(s.calFeed, "stale"); assert.equal(s.late, true, "held row still drawn");
});
test("HOLD1 T1b mixed: kids-week never answered this session, cal-live held: card still up with the cue", () => {
  const s = run().mixed; shown(s, "mixed"); cue(s, "mixed");
});
test("HOLD1 T5 held rows still age on the clock: a passed row drops, a later row stays", () => {
  const s = run().aged; shown(s, "aged"); cue(s, "aged");
  assert.equal(s.early, false, "passed row dropped"); assert.equal(s.late, true, "later row kept");
});
test("HOLD1 T2 hub back: live again, cue gone, flag cleared", () => {
  const s = run().back; shown(s, "back");
  assert.equal(s.calFeed, "live"); assert.equal(s.cue, false); assert.equal(s.pfOffline, false);
});
test("HOLD1 T3 boot with no hub fails closed: nothing to hold, nothing drawn, no cue", () => {
  const s = run().cold;
  assert.equal(s.timed, 0); assert.equal(s.cue, false); assert.equal(s.calFeed, "offline");
});
test("HOLD1 T4 the held copy never touches storage", () => {
  for (const k of ["up", "down", "aged", "back", "mixed", "cold", "real"]) assert.equal(run()[k].storeHits, 0, k + ": no feed bytes in local or session storage");
});
test("HOLD1 T6 one load on the real clock (no pin): rows live, card up", () => {
  const s = run().real; shown(s, "real"); assert.equal(s.calFeed, "live");
});
