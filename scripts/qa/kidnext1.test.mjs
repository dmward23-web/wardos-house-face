/* KIDNEXT1 (0015, Dec 5) · Atlas 7:13 AM (Dan: a kid had basketball that day and it wasn't up on the board). The
   kids feed was right (today, hottest and upcoming all held the 1:05 game), yet every hub kid tile read "Nothing next".
   Cause: hub-compose.js whenMs() took only startIso or an am/pm clock and dropped any row naming a weekday; the feed
   writes "Sat · 1:05" and the face law scrubs that to "1:05", so every row parsed to NaN. Fix: a clock-only row counts
   as today when it sits in the feed's today list and the feed is dated today in Chicago (or its weekday/date names
   today); no am/pm reads 7-11 as morning and 12, 1-6 as afternoon; the kid's own tile drops the implied name and
   folds a game row to "Basketball · <place>".
   Real browser (scripts/qa/kidnext1.py), paired hub, neutral fixture, frozen Saturday 7:04 AM Chicago.
   Can fail: main 4b9c4909 renders "Nothing next" on every kid tile (red). */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
test("KIDNEXT1 · a kid with an event today never renders \"Nothing next\"; the tile shows the time and the short title", { ...SKIP, timeout: 300000 }, () => {
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/kidnext1.py")], { encoding: "utf8", timeout: 280000, maxBuffer: 1 << 22 });
  assert.equal(p.status, 0, "kidnext1.py exit " + p.status + " " + String(p.stderr).slice(-600));
  const r = JSON.parse(p.stdout.trim().split("\n").pop());
  for (const k of ["default", "classic"]) {
    const o = r[k];
    assert.ok(o && o.fed, k + ": the kids feed never loaded (fixture precondition)");
    assert.deepEqual(o.errors, [], k + ": page errors");
    const t = o.tiles;
    for (const id of ["hayes", "ainsley"]) {
      assert.ok(t[id] && t[id].shown, k + ": " + id + " tile missing");
      assert.notEqual(t[id].title, "Nothing next", k + ": " + id + " has an event today but reads Nothing next " + JSON.stringify(t[id]));
    }
    assert.equal(t.hayes.time, "1:05", k + ": hayes time " + JSON.stringify(t.hayes));
    assert.equal(t.hayes.title, "Basketball \u00b7 Northside", k + ": hayes title " + JSON.stringify(t.hayes));
    assert.equal(t.ainsley.time, "10:30", k + ": ainsley time " + JSON.stringify(t.ainsley));
    assert.ok(!/^ainsley\b/i.test(t.ainsley.title) && /swim/i.test(t.ainsley.title), k + ": ainsley title " + JSON.stringify(t.ainsley));
    /* control: an upcoming row from another day is not today */
    assert.equal(t.harris.title, "Nothing next", k + ": a Friday row painted as today " + JSON.stringify(t.harris));
    assert.equal(t.harris.time, "", k + ": harris time " + JSON.stringify(t.harris));
    /* the Day card (next-up strip) carries the game with its full time */
    assert.ok(o.day && /1:05/.test(o.day) && /basketball/i.test(o.day), k + ": the Day card does not show the 1:05 game " + JSON.stringify(o.day));
  }
  /* a day-old feed's today list is yesterday's: it must not paint as today */
  const s = r.stale;
  assert.ok(s && s.fed, "stale: feed never loaded");
  for (const id of ["hayes", "ainsley"]) assert.equal(s.tiles[id].time, "", "stale: " + id + " painted yesterday's row as today " + JSON.stringify(s.tiles[id]));
});
