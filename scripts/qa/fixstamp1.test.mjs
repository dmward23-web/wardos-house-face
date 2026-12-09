/* FIXSTAMP1 (IL-037, Dec 9 2026) · the board ages cache feeds (cal-live fetchedAt, kids-week refreshedAt, nest / lights / sensi
   updatedAt) on the real clock, not the ?now= page pin (house-scene.js). A literal cache stamp in a QA harness or test therefore
   goes stale 6 h after it is written: the page falls to its empty stale state, so asserts go red days later (tilecue1) or pass on
   an empty board. Harnesses serve stamps through fixture_clock.fresh_iso / restamp / restamp_bytes instead. This lint fails on any
   literal cache stamp in scripts/qa code. Data files under scripts/qa/fixtures are served through those restampers and are not
   scanned. Red on base 3dd21690 (svchub1, daytime1, tilecue1, p1fj, p1be, cover1, livefix3_viewport, acer_* literals). */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const QA = path.dirname(fileURLToPath(import.meta.url));
const STAMP = /(fetchedAt|refreshedAt|updatedAt)["']?\s*[:=]\s*["']20\d\d-\d\d-\d\d/;

test("FIXSTAMP1 · no literal cache stamp in scripts/qa harness or test code", () => {
  const hits = [];
  for (const f of fs.readdirSync(QA)) {
    if (!/\.(py|mjs|js)$/.test(f)) continue;
    const lines = fs.readFileSync(path.join(QA, f), "utf8").split("\n");
    lines.forEach((l, i) => { if (STAMP.test(l)) hits.push(f + ":" + (i + 1)); });
  }
  assert.deepEqual(hits, [], "literal cache stamps age out on the real clock; use fixture_clock.fresh_iso or new Date(Date.now() - ...)");
});

test("FIXSTAMP1 · fixture_clock.fresh_iso is a few minutes before the real clock", () => {
  const r = spawnSync("python3", ["-c", "import fixture_clock,json;print(json.dumps([fixture_clock.fresh_iso(), fixture_clock.restamp({'fetchedAt':'1999-01-01T00:00:00Z','x':1})]))"], { cwd: QA, encoding: "utf8" });
  assert.equal(r.status, 0, "fixture_clock imports");
  const [iso, obj] = JSON.parse(r.stdout);
  const age = Date.now() - Date.parse(iso);
  assert.ok(age > 0 && age < 15 * 60 * 1000, "fresh_iso is 0-15 min old: " + age);
  assert.ok(Date.now() - Date.parse(obj.fetchedAt) < 15 * 60 * 1000 && obj.x === 1, "restamp moves only the stamp");
});
