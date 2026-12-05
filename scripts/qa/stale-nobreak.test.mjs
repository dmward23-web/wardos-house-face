/* STALEOK1 · stale-nobreak (Dan 12/5 10:01: "I don't ever want to see a break in the calendar. Ever. Fix that permanently.")
   Atlas rulings (C) and (D): an old, stale, day-lagged or failing calendar feed never blanks the hub calendar and never
   shows an ended event; past 6 h one small grey "updated h:mm" line (weekday past 24 h), nothing under 6 h, no red, no
   STALE/offline words; past the window end with nothing left: "Nothing new on the calendar" plus the note. A bad dump
   never overwrites a good cal-live. Every browser lane has a red control that must FAIL. Synthetic neutral fixtures only. */
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const PY = path.join(HERE, "stale_nobreak.py");

function run(cases, red = "") {
  const env = { ...process.env, STALENOBREAK_CASES: cases.join(","), STALENOBREAK_RED: red, WARDOS_ROOT: ROOT };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync("python3", [PY], { env, encoding: "utf8", timeout: 600000, maxBuffer: 64 << 20 });
  assert.equal(r.status, 0, "harness failed: " + String(r.stderr).slice(-600));
  return JSON.parse(r.stdout.trim().split("\n").pop());
}

const GREY = "rgb(138, 143, 152)";
const LOUD = /\bstale\b|offline|error|cal error/i;
function check(res) {
  const bad = [];
  const need = (c, cond, msg) => { if (!cond) bad.push(c + ": " + msg); };
  for (const [c, v] of Object.entries(res)) {
    need(c, !v.error, "painted (" + (v.error || "") + ")");
    if (v.error) continue;
    need(c, !/Team Blue practice|practice/i.test(v.strip), "ended event never shows");
    need(c, !LOUD.test(v.strip), "no STALE/offline/error words: " + v.strip.slice(0, 160));
    for (const n of v.notes) need(c, n.color === GREY, "note is quiet grey, got " + n.color);
    need(c, (v.errs || []).length === 0, "no page errors " + JSON.stringify(v.errs || []).slice(0, 200));
  }
  const note = (c) => (res[c] && res[c].notes || []).map((n) => n.t).join(" | ");
  const strip = (c) => (res[c] && res[c].strip) || "";
  if (res.fresh10m) { need("fresh10m", /Swim/.test(strip("fresh10m")) && /Bluefield library/.test(strip("fresh10m")), "today + tomorrow show"); need("fresh10m", note("fresh10m") === "", "no note under 6 h"); }
  if (res.midnightGap) { need("midnightGap", /Swim/.test(strip("midnightGap")), "asOfIso from yesterday still shows the calendar"); need("midnightGap", note("midnightGap") === "", "no note under 6 h"); }
  if (res.age6h1m) { need("age6h1m", /Swim/.test(strip("age6h1m")), "shows past 6 h"); need("age6h1m", /^updated \d{1,2}:\d{2} [AP]M$/.test(note("age6h1m")), "time-only note, got '" + note("age6h1m") + "'"); }
  if (res.age30h) { need("age30h", /Swim/.test(strip("age30h")), "shows at 30 h"); need("age30h", /^updated Fri \d{1,2}:\d{2} [AP]M$/.test(note("age30h")), "weekday note past 24 h, got '" + note("age30h") + "'"); }
  if (res.age3d) { need("age3d", /Swim/.test(strip("age3d")), "shows at 3 days"); need("age3d", /^updated Wed \d{1,2}:\d{2} [AP]M$/.test(note("age3d")), "weekday note at 3 d, got '" + note("age3d") + "'"); }
  if (res.statusStale) { need("statusStale", /Swim/.test(strip("statusStale")), "status stale still shows"); need("statusStale", /^updated /.test(note("statusStale")), "status stale carries the note"); }
  if (res.windowEnd) { need("windowEnd", /Nothing new on the calendar/.test(strip("windowEnd")), "empty past the window says so, got " + strip("windowEnd").slice(0, 120)); need("windowEnd", /^updated Fri /.test(note("windowEnd")), "and carries the note"); }
  if (res.cacheOnly4h) { need("cacheOnly4h", /Bluefield library/.test(strip("cacheOnly4h")), "failed pulls keep the last good calendar, got " + strip("cacheOnly4h").slice(0, 120)); need("cacheOnly4h", !/Swim/.test(strip("cacheOnly4h")), "the swim that ended while offline drops"); }
  if (res.reloadOutage7h) { need("reloadOutage7h", /Bluefield library/.test(strip("reloadOutage7h")), "a reload during a hub outage keeps the stored extract on glass, got " + strip("reloadOutage7h").slice(0, 120)); need("reloadOutage7h", /^updated \d{1,2}:\d{2} [AP]M$/.test(note("reloadOutage7h")), "grey note on the cached copy, got '" + note("reloadOutage7h") + "'"); }
  return bad;
}

/* QA_NO_BROWSER=1 (CI no-browser lane): the six playwright cases skip cleanly; the cal-from-events case still runs.
   Only the explicit flag skips: a missing playwright on a gate run still fails loudly in the harness. */
const NO_BROWSER = process.env.QA_NO_BROWSER === "1";
const SKIP = NO_BROWSER ? { skip: "SKIP QA_NO_BROWSER=1 (no playwright launch)" } : {};

const ALL = ["fresh10m", "age6h1m", "age30h", "age3d", "statusStale", "midnightGap", "windowEnd", "cacheOnly4h", "reloadOutage7h"];

test("stale-nobreak: every age, stale status, midnight gap, window end and failed pulls keep the calendar on glass", SKIP, () => {
  const res = run(ALL);
  assert.deepEqual(Object.keys(res).sort(), [...ALL].sort(), "every case ran");
  const bad = check(res);
  assert.deepEqual(bad, [], bad.join("\n"));
});

for (const [red, cases] of [["failclosed", ["age6h1m", "age30h"]], ["dropgood", ["cacheOnly4h"]], ["ended", ["fresh10m"]], ["loudnote", ["age30h"]], ["nocalx", ["reloadOutage7h"]]]) {
  test("stale-nobreak RED control '" + red + "' must fail", SKIP, () => {
    const bad = check(run(cases, red));
    assert.ok(bad.length > 0, "red control " + red + " passed: the test cannot fail");
  });
}

test("cal-from-events: a bad dump never overwrites a good cal-live (rc 1 still alerts); with no good file the error payload is written", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "stalenb-cfe-"));
  try {
    const out = path.join(d, "cal-live.json"), bad = path.join(d, "dump.json");
    fs.writeFileSync(bad, "{ not json");
    const good = JSON.stringify({ status: "live", fetchedAt: "2026-12-05T15:00:00.000Z", upcomingLeaves: [{ id: "g1", summary: "Ainsley · Team Blue game", start: "2026-12-06T10:00:00-06:00" }] });
    fs.writeFileSync(out, good);
    const env = { ...process.env, HOME: d }; delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, [path.join(ROOT, "scripts/cal-from-events.mjs"), "--events", bad, "--out", out], { env, encoding: "utf8" });
    assert.notEqual(r.status, 0, "a bad dump still exits non-zero");
    assert.equal(fs.readFileSync(out, "utf8"), good, "the good calendar is kept byte for byte");
    /* control: no good file, so the error payload is written (the guard keys on a usable live file, not on any file) */
    fs.writeFileSync(out, JSON.stringify({ status: "error", upcomingLeaves: [] }));
    const r2 = spawnSync(process.execPath, [path.join(ROOT, "scripts/cal-from-events.mjs"), "--events", bad, "--out", out], { env, encoding: "utf8" });
    assert.notEqual(r2.status, 0);
    assert.equal(JSON.parse(fs.readFileSync(out, "utf8")).status, "error", "with no good file the error payload lands");
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
