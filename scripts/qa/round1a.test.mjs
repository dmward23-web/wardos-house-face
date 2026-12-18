/* ROUND1A r1 · Atlas 8:00 AM Dec 17 2026 ruling, option (a): STALE1 (IL-049), TIMESCASE1 (IL-001, IL-016, IL-018, IL-020, IL-061),
   KIDFOLD time and sentence case (IL-024, IL-039, IL-040, IL-050). Node checks load the real files in a vm; browser checks drive
   the real pages through scripts/qa/round1a_screen.py (Dec 4 fixture plus neutral Qz rows at run time).
   Can fail: SNOWIN1 base 98b2f957 (every row below), and each mutant in scripts/qa/round1a_kmutants.py. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
let res = null;
const run = () => {
  if (res) return res;
    /* R1A_SCEN (kmutants only): run just the named screens; the tests it does not feed are filtered out by --test-name-pattern */
  const scen = String(process.env.R1A_SCEN || "").split(",").filter(Boolean);
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/round1a_screen.py"), ...scen], { encoding: "utf8", timeout: 600000 });
  assert.equal(p.status, 0, "round1a_screen.py exit " + p.status + " " + String(p.stderr).slice(-600));
  res = JSON.parse(p.stdout.trim().split("\n").pop());
  return res;
};

function bootLaw() {
  const ctx = { Intl, Date, document: { readyState: "complete", write() {}, documentElement: { getAttribute() { return null; }, setAttribute() {} } } };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("house-event-display.js"), ctx);
  vm.runInContext(read("house-face-law.js"), ctx);
  return ctx.HouseFaceLaw;
}

/* IL-061 · torture table: neutral possessive scrubs (Qz names, Northside) as the refresh leaves them */
const TORTURE = [
  ["Qzmart delivery to (Northside)", "Qzmart delivery (Northside)"],
  ["Qzmart delivery to ( Northside )", "Qzmart delivery (Northside)"],
  ["Qzflowers drop-off for ()", "Qzflowers drop-off"],
  ["Qzcake pickup at () · 4:00 PM", "Qzcake pickup · 4:00 PM"],
  ["Qzbooks order for", "Qzbooks order"],
  ["Qzlamp delivery to, Northside", "Qzlamp delivery, Northside"],
  ["Qzmart delivery to (Northside) ()", "Qzmart delivery (Northside)"]
];
const KEEP = ["Drive to Northside", "Practice at Northside gym", "Qzmart delivery (Northside)", "Back to school night", "Pickup at 3:15 PM", "Qzhoops (home)"];

test("ROUND1A · IL-061 · the render-time law collapses a scrubbed possessive: orphan to / for / at and empty parens go", () => {
  const L = bootLaw();
  assert.equal(typeof L.possTidy, "function", "HouseFaceLaw.possTidy");
  for (const [inp, want] of TORTURE) assert.equal(L.possTidy(inp, "summary"), want, inp);
  for (const ok of KEEP) assert.equal(L.possTidy(ok, "summary"), ok, "untouched: " + ok);
});
test("ROUND1A · IL-061 · a location loses separators left at either end, other fields keep theirs", () => {
  const L = bootLaw();
  assert.equal(L.possTidy(", Qz Hall", "location"), "Qz Hall");
  assert.equal(L.possTidy(" · Northside ·", "location"), "Northside");
  assert.equal(L.possTidy("— Northside, ", "where"), "Northside");
  assert.equal(L.possTidy("Northside · Gym", "location"), "Northside · Gym");
});
test("ROUND1A · IL-061 · cleanFeed runs the law on cal-live rows and kid rows; faceText itself is unchanged (byte-equal to the writers)", () => {
  const L = bootLaw();
  const cal = L.cleanFeed("cal-live", { upcomingLeaves: [{ summary: "Qzmart delivery to (Northside)", start: "2026-12-04T14:00:00-06:00", location: ", Qz Hall" }] });
  const row = cal.upcomingLeaves[0];
  assert.equal(row.summary, "Qzmart delivery (Northside)");
  if (row.location != null) assert.equal(row.location, "Qz Hall");
  const kw = L.cleanFeed("kids-week", { boardStrip: { queue: [{ summary: "Qzflowers drop-off for ()", startIso: "2026-12-04T20:00:00Z" }] } });
  assert.equal(kw.boardStrip.queue[0].summary, "Qzflowers drop-off");
  assert.equal(L.faceText("Qzmart delivery to (Northside)"), "Qzmart delivery to (Northside)", "faceText unchanged");
});

/* IL-024 · kid page titles are the one name in sentence case */
test("ROUND1A · IL-024 · each kid page <title> is the one name, sentence case, nothing else", () => {
  for (const [f, n] of [["kid-ainsley.html", "Ainsley"], ["kid-hayes.html", "Hayes"], ["kid-harris.html", "Harris"]]) {
    const m = read(f).match(/<title>([^<]*)<\/title>/g) || [];
    assert.equal(m.length, 1, f + " title count");
    assert.equal(m[0], "<title>" + n + "</title>", f);
  }
});

test("ROUND1A browser · IL-001 · hub 6:20 PM: a boy's tile reads the 6:50 PM game, the same row his board hero shows, never All day", SKIP, () => {
  const r = run().tile;
  assert.equal(r.tile, true); assert.equal(r.errors, 0); assert.ok(r.edited >= 2, "rows injected");
  assert.equal(r.hero.hero, true);
  assert.match(r.hero.title, /Qzhoops game/, "hero row");
  assert.match(r.title, /Qzhoops game/, "hub tile row = hero row");
  assert.equal(r.time, "6:50 PM", "tile clock");
  assert.doesNotMatch(r.time, /all day/i);
});
for (const k of ["hub", "hub_eve", "dan"]) {
  test("ROUND1A browser · IL-016 · " + k + (k === "hub_eve" ? " 9:30 PM" : " 7:00 AM") + ": every painted clock reads h:mm AM/PM and a weekday in a clock label is sentence case", SKIP, () => {
    const r = run()[k];
    assert.equal(r.errors, 0); assert.ok(r.edited >= 2, "rows injected");
    assert.ok(r.clocks >= (k === "hub_eve" ? 5 : 8), "clocks painted " + r.clocks);
    assert.equal(r.good, r.clocks, "clocks in one format: " + JSON.stringify(r.sample));
    assert.equal(r.shortAp, 0, "short 8:10a clocks");
    assert.equal(r.capsDay, 0, "caps weekday in a clock label");
    if (k !== "hub") assert.ok(r.sentDay >= 1, "sentence-case weekday clock painted (" + k + ")");
    if (k === "hub_eve") assert.ok((r.tiles || []).some((x) => /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2}:\d{2} (AM|PM)$/.test(x)), "a hub tile reads a later-day row as 'Sat 8:10 AM': " + JSON.stringify(r.tiles));
  });
}
test("ROUND1A browser · IL-018 · hub 7:00 AM, twelve Tomorrow rows: the list is capped to whole rows that fit, +N more counts every row not shown, nothing cut", SKIP, () => {
  const r = run().tmr;
  assert.equal(r.drawn, true); assert.equal(r.errors, 0); assert.ok(r.edited >= 2, "rows injected");
  assert.equal(r.chips, 12, "every Tomorrow row built (none dropped unseen)");
  assert.equal(r.qz, 8, "injected rows built");
  assert.ok(r.chipsShown >= 1, "rows shown");
  assert.equal(r.chipsShown + r.n, r.chips, "shown plus +N more = every Tomorrow row (" + r.head + ")");
  assert.equal(r.more, r.n > 0 ? 1 : 0, "+N more only when a row is folded");
  assert.equal(r.chipsPast, 0, "Tomorrow chips cut at the card edge");
  assert.equal(r.bug, 0, "data-bug overflow"); assert.equal(r.bugs, 0); assert.equal(r.lbMore, 0);
  assert.ok(r.kids >= 1, "kid rows marked");
  if (r.kidHidden > 0) assert.equal(r.nonKidShown, 0, "a kid row folded while a non-kid row shows");
});
test("ROUND1A browser · IL-020 · the wall clock reads AM at 7:00 AM and PM at 7:10 PM", SKIP, () => {
  const r = run().wall;
  assert.equal(r.amErr + r.pmErr, 0, "page errors");
  assert.match(r.am, /^7:00\s?AM$/, "am " + r.am);
  assert.match(r.pm, /^7:10\s?PM$/, "pm " + r.pm);
});
test("ROUND1A browser · IL-024 · kid pages report the one-name title in the browser", SKIP, () => {
  assert.deepEqual(run().titles, { ainsley: "Ainsley", hayes: "Hayes", harris: "Harris" });
});
test("ROUND1A browser · IL-039 · a later-day 8:30 row with no ISO reads PM from the strip-queue start and sorts after that day's 3:15 PM", SKIP, () => {
  const r = run().kid;
  assert.equal(r.errors, 0); assert.ok(r.edited >= 1);
  const late = r.rows.find((x) => /Qzlate show/.test(x.what));
  assert.ok(late, "late row shown " + JSON.stringify(r.rows.map((x) => x.what)));
  assert.match(late.time, /(^|\s)8:30 PM$/, "late row clock " + late.time);
  const sat = r.rows.filter((x) => x.day === "SAT 5").map((x) => x.what);
  assert.ok(sat.indexOf("Qzlate show") > sat.indexOf("Qzpickup"), "Sat order " + JSON.stringify(sat));
  for (const x of r.rows) assert.match(x.time, /\d{1,2}:\d{2} (AM|PM)$|All day$|^[A-Z][a-z]/, "clock " + x.time);
});
test("ROUND1A browser · IL-040 · the first row of each later day shows its day in the time cell; later rows that day do not", SKIP, () => {
  const r = run().kid;
  assert.ok(r.rows.length >= 5, "rows " + r.rows.length);
  let prev = "";
  for (const x of r.rows) {
    const later = !/^FRI 4$/.test(x.day);
    const first = later && x.day !== prev;
    if (first) { assert.equal(x.cue, x.day.split(" ")[0], "day cue on " + x.what); assert.ok(x.time.startsWith(x.cue + " "), "cue leads the clock " + x.time); }
    else assert.equal(x.cue, "", "no repeated cue on " + x.what);
    prev = x.day;
  }
  assert.ok(r.rows.filter((x) => x.cue).length >= 2, "cues shown");
});
test("ROUND1A browser · IL-050 · the hero countdown to a row more than 2 h out keeps its AM / PM", SKIP, () => {
  const r = run().kid;
  assert.match(r.countdown, /\d{1,2}:\d{2} (AM|PM)$/, "countdown " + r.countdown);
});
test("ROUND1A browser · IL-049 · a cache stamp 10 min in the future reads stale (age Infinity) in the strip, nest and lights; 4 min ahead and 1 min old stay fresh", SKIP, () => {
  const r = run().age;
  assert.equal(r.errors, 0);
  for (const k of ["strip", "nest", "lights"]) {
    assert.ok(r[k], k + " ageMs exported");
    assert.equal(r[k].fut10, true, k + " +10 min stale");
    assert.equal(r[k].fut4, true, k + " +4 min finite");
    assert.equal(r[k].old1, 60, k + " 1 min old");
  }
});
/* IL-049 static: the three gates share one skew window (5 min) */
test("ROUND1A · IL-049 · house-board-strip.js, house-nest.js and house-lights.js each read a stamp more than 5 min ahead as stale", () => {
  for (const f of ["house-board-strip.js", "house-nest.js", "house-lights.js"]) {
    const s = read(f);
    assert.match(s, /STALE_SKEW_MS = 5 \* 60 \* 1000/, f + " skew window");
    assert.match(s, /age < -STALE_SKEW_MS \? Infinity : age/, f + " future stamp is stale");
  }
});
