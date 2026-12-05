/* KIDNEXT1 (0015, Dec 5) · Atlas 7:13 AM (Dan: a kid had basketball that day and it wasn't up on the board). The
   kids feed was right (today, hottest and upcoming all held the 1:05 game), yet every hub kid tile read "Nothing next".
   Cause: hub-compose.js whenMs() took only startIso or an am/pm clock and dropped any row naming a weekday; the feed
   writes "Sat · 1:05" and the face law scrubs that to "1:05", so every row parsed to NaN. Fix: a clock-only row counts
   as today when it sits in the feed's today list and the feed is dated today in Chicago (or its weekday/date names
   today); no am/pm reads 7-11 as morning and 12, 1-6 as afternoon; the kid's own tile drops the implied name and
   folds a game row to "Basketball · <place>".
   Real browser (scripts/qa/kidnext1.py), paired hub, neutral fixture, frozen Saturday 7:04 AM Chicago.
   Can fail: main 4b9c4909 renders "Nothing next" on every kid tile (red); MN2 (weekday check removed) paints the
   weekday-only "Fri · 4:00" row on Harris (red); 7e2f7604 reads "Sat · 7:30" as morning only, so pm0900/pm1600 are red. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import vm from "node:vm";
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
    /* control: an upcoming row from another day is not today, with a date ("Fri 4 · 4:00") or weekday only ("Fri · 4:00", MN2) */
    assert.equal(t.harris.title, "Nothing next", k + ": a Friday row painted as today " + JSON.stringify(t.harris));
    assert.equal(t.harris.time, "", k + ": harris time " + JSON.stringify(t.harris));
    /* the Day card (next-up strip) carries the game with its full time */
    assert.ok(o.day && /1:05/.test(o.day) && /basketball/i.test(o.day), k + ": the Day card does not show the 1:05 game " + JSON.stringify(o.day));
  }
  /* KIDNEXT1 PM (Alfred PR24 #4, Atlas ruling Dec 5): "Sat · 7:30" with no am/pm is the 7:30 AM reading until that has
     passed, then the 7:30 PM reading; once 7:30 PM has passed too it is gone. */
  const pm = (k) => { const o = r[k]; assert.ok(o && o.fed, k + ": feed never loaded"); assert.deepEqual(o.errors, [], k + ": page errors"); return o.tiles.hayes; };
  for (const k of ["pm0704", "pm0900", "pm1600"]) {
    const h = pm(k);
    assert.equal(h.time, "7:30", k + ": the 7:30 practice is still ahead today " + JSON.stringify(h));
    assert.ok(/practice/i.test(h.title), k + ": hayes title " + JSON.stringify(h));
  }
  assert.equal(pm("pm1950").title, "Nothing next", "pm1950: 7:30 PM has passed, the row must be gone " + JSON.stringify(r.pm1950.tiles.hayes));
  /* a day-old feed's today list is yesterday's: it must not paint as today */
  const s = r.stale;
  assert.ok(s && s.fed, "stale: feed never loaded");
  for (const id of ["hayes", "ainsley"]) assert.equal(s.tiles[id].time, "", "stale: " + id + " painted yesterday's row as today " + JSON.stringify(s.tiles[id]));
});

/* KIDNEXT1 MN2 (Alfred PR24 #3): on the real browser path the face law scrubs "Fri · 4:00" to "4:00" before hub-compose
   sees it, so the weekday branch of whenMs() is reached only by rows that keep their weekday. Load hub-compose.js in a
   vm with a frozen Saturday 7:04 AM Chicago clock and call whenMs() directly: a weekday-only off-day row is not today,
   with or without a date, in or out of the today list; and the no-am/pm PM reading (#4) holds at the unit level too.
   Can fail: MN2 (weekday check removed) reads "Fri · 4:00" as today at 4 PM (red). */
function kidNext(nowIso, asOf) {
  const g = { HouseScene: { now: () => new Date(nowIso) }, WardKids: { _data: { asOfIso: asOf || nowIso.slice(0, 10) } } };
  g.window = g;
  vm.createContext(g);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "hub-compose.js"), "utf8"), g);
  assert.ok(g.HubComposeKidNext && typeof g.HubComposeKidNext.whenMs === "function", "hub-compose.js exposes HubComposeKidNext.whenMs");
  return g.HubComposeKidNext.whenMs;
}
test("KIDNEXT1 · whenMs: a weekday-only off-day row is never today; no am/pm 7-11 flips to PM once the AM reading has passed", () => {
  const w = kidNext("2026-12-05T07:04:00-06:00");
  for (const when of ["Fri · 4:00", "FRI · 4:00", "Fri 4 · 4:00", "Sun · 9:00", "Mon · 7:30"]) {
    assert.ok(Number.isNaN(w({ when }, false)), "off-day " + JSON.stringify(when) + " (upcoming) read as today");
    assert.ok(Number.isNaN(w({ when }, true)), "off-day " + JSON.stringify(when) + " (today list) read as today");
  }
  assert.equal(w({ when: "Sat · 4:00" }, false), Date.parse("2026-12-05T16:00:00-06:00"), "Sat · 4:00 is today at 4 PM");
  assert.equal(w({ when: "Sat 5 · 1:05" }, false), Date.parse("2026-12-05T13:05:00-06:00"), "Sat 5 · 1:05 is today");
  assert.ok(Number.isNaN(w({ when: "Sat 12 · 1:05" }, false)), "a Saturday with another date is not today");
  assert.equal(w({ when: "Sat · 7:30" }, true), Date.parse("2026-12-05T07:30:00-06:00"), "7:30 at 7:04 is still the AM reading");
  const w9 = kidNext("2026-12-05T09:00:00-06:00");
  assert.equal(w9({ when: "Sat · 7:30" }, true), Date.parse("2026-12-05T19:30:00-06:00"), "7:30 at 9:00 takes the PM reading");
  assert.equal(w9({ when: "Sat · 7:30 am" }, true), Date.parse("2026-12-05T07:30:00-06:00"), "an explicit am never flips");
  assert.equal(w9({ when: "Sat · 8:55" }, true), Date.parse("2026-12-05T08:55:00-06:00"), "inside the 10-minute grace it stays AM");
});
