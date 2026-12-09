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
/* IL-037 r2 (Alfred gate 1:22 PM, defect 1): the r1 regex matched key-assignment literals only, so a stamp passed by position
   (tilecue1 feedsDir(day, "2026-12-06T22:10:00.000Z")) or written by subscript (cal["fetchedAt"] = "...") slipped through.
   Rule K: a stamp key followed by ' " ] then : or = and an ISO date literal (key, property and subscript forms).
   Rule P: a function in the same file that takes a stamp-named parameter (fetchedAt, refreshed_at, stamp, ...) is called with an
   ISO date literal on that line. */
const ISO = /["']20\d\d-\d\d-\d\dT\d\d:/;
const STAMP = /(fetchedAt|refreshedAt|updatedAt)["'\]]*\s*[:=]\s*["']20\d\d-\d\d-\d\d/;
const STAMP_PARAM = /^(fetched|refreshed|updated)_?at$|stamp/i;
const DEF = [/function\s+(\w+)\s*\(([^)]*)\)/g, /(?:const|let|var)\s+(\w+)\s*=\s*(?:function\s*)?\(([^)]*)\)/g, /def\s+(\w+)\s*\(([^)]*)\)/g];

function stampFns(src) {
  const out = new Set();
  for (const re of DEF) for (const m of src.matchAll(re)) {
    if (m[2].split(",").some((a) => STAMP_PARAM.test(a.trim().split(/[\s=:]/)[0]))) out.add(m[1]);
  }
  return out;
}

function stampHits(src, name) {
  const hits = [], fns = stampFns(src);
  src.split("\n").forEach((l, i) => {
    let hit = STAMP.test(l);
    if (!hit && ISO.test(l)) for (const f of fns) if (new RegExp("\\b" + f + "\\s*\\(").test(l) && !new RegExp("(function|def)\\s+" + f + "\\s*\\(|(const|let|var)\\s+" + f + "\\s*=").test(l)) hit = true;
    if (hit) hits.push(name + ":" + (i + 1));
  });
  return hits;
}

test("FIXSTAMP1 · the lint sees key, subscript and positional stamps (self-check)", () => {
  const key = 'cal = { fetchedAt: "2026-12-06T22:10:00.000Z" };';
  const sub = 'cal["status"] = "live"; cal["fetchedAt"] = "2026-12-04T12:30:00.000Z"';
  const pos = 'function feedsDir(asOfDay, fetchedAt) {\n  return 1;\n}\nconst dir = feedsDir("2026-12-06", "2026-12-06T22:10:00.000Z");';
  const py = 'def edit_cal(cal, names, stamp):\n    return cal\nedit_cal(body, names, "2026-12-04T12:30:00.000Z")';
  const ok = 'function feedsDir(asOfDay) {\n  return 1;\n}\nconst dir = feedsDir("2026-12-06"); const ev = { startIso: "2026-12-07T08:10:00-06:00" };';
  assert.deepEqual(stampHits(key, "k"), ["k:1"], "key form");
  assert.deepEqual(stampHits(sub, "s"), ["s:1"], "subscript form");
  assert.deepEqual(stampHits(pos, "p"), ["p:4"], "positional form");
  assert.deepEqual(stampHits(py, "y"), ["y:3"], "python positional form");
  assert.deepEqual(stampHits(ok, "o"), [], "event times and plain days are not stamps");
});

test("FIXSTAMP1 · no literal cache stamp in scripts/qa harness or test code", () => {
  const hits = [];
  for (const f of fs.readdirSync(QA)) {
    if (!/\.(py|mjs|js)$/.test(f) || f === "fixstamp1.test.mjs") continue;
    hits.push(...stampHits(fs.readFileSync(path.join(QA, f), "utf8"), f));
  }
  assert.deepEqual(hits, [], "literal cache stamps age out (real clock) or drift from the pin (clock.install); use fixture_clock.fresh_iso(pin=...) or new Date(Date.now() - ...)");
});

test("FIXSTAMP1 · fixture_clock.fresh_iso is a few minutes before the real clock", () => {
  const r = spawnSync("python3", ["-c", "import fixture_clock,json;print(json.dumps([fixture_clock.fresh_iso(), fixture_clock.restamp({'fetchedAt':'1999-01-01T00:00:00Z','x':1})]))"], { cwd: QA, encoding: "utf8" });
  assert.equal(r.status, 0, "fixture_clock imports");
  const [iso, obj] = JSON.parse(r.stdout);
  const age = Date.now() - Date.parse(iso);
  assert.ok(age > 0 && age < 15 * 60 * 1000, "fresh_iso is 0-15 min old: " + age);
  assert.ok(Date.now() - Date.parse(obj.fetchedAt) < 15 * 60 * 1000 && obj.x === 1, "restamp moves only the stamp");
  /* IL-037 r2: a clock.install harness stamps relative to its pin, never the real clock (future stamp, IL-049) */
  const q = spawnSync("python3", ["-c", "import fixture_clock;print(fixture_clock.fresh_iso(pin='2026-12-04T17:10:00-06:00'))"], { cwd: QA, encoding: "utf8" });
  assert.equal(q.status, 0, "fresh_iso(pin=) runs");
  assert.equal(Date.parse("2026-12-04T17:10:00-06:00") - Date.parse(q.stdout.trim()), 5 * 60 * 1000, "fresh_iso(pin=) is 5 min before the pin");
});
