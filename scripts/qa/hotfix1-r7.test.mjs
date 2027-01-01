/* HOTFIX1 r7 browser · Alfred LIVE audit (Dec 9 2026 7:08 AM CT) and Atlas scope ruling (7:12 AM): a feed in the live shape
   (scripts/qa/hotfix1_r7.py, Dec 4 fixture plus neutral Qz rows at run time; kid names come from the fixture at run time).
   Can fail: r6 head 3ee914ff (strip rows spill and clamp, later-day clocks print bare "8:10", the Dad footer ends past 1080
   and the page runs 1130 tall, the hub All day column lists the specials line twice, the full hub day sets data-bug="overflow"
   with tomorrow past the card and tomorrow plus a kid tile repeat the specials); Mfit (old fitAhead), Mtwo (drop the two-line title
   cap in fitAhead spills), Mhook (drop the strip refit on resize), Mclock (old clock regex in the row builder), Mfoot (drop the seat band block in dad-seat.js fitWeek), Mwrap (drop the footer wrap), Mdup (drop the
   all-day dedupe in house-board-strip.js layoutDay), Mtags (drop the tag union in stopHtml), Mfold (drop the Tomorrow fold in
   fitStripRows), Mtmr (drop the Tomorrow skip of today's all-day lines), Mtile (drop the kid tile skip in hub-compose.js soonest),
   Mfstep (drop the footer type step-down in dad-seat.js fitWeek: a live-length footer wraps and takes a line from the week),
   Mftag (drop the footer's data-type-fit mark: the stage type lift sets the stepped footer back to 20 px and it runs past the right edge). */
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
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/hotfix1_r7.py")], { encoding: "utf8", timeout: 300000, maxBuffer: 16 * 1024 * 1024 });
  const dumps = String(p.stderr || "").split("\n").filter((l) => l.startsWith("IL198_STRIP_DUMP"));
  for (const d of dumps) console.error(d);
  let parsed = null;
  try { parsed = JSON.parse(String(p.stdout || "").trim().split("\n").pop()); } catch { /* reported below */ }
  const missing = ["strip", "strip_eve", "strip_resize"].filter((k) => !parsed || !parsed[k] || !parsed[k].strip || !(parsed[k].shown >= 3));
  for (const k of missing) {
    if (!dumps.some((d) => d.match(/"label"\s*:\s*"([a-z_]+)"/)?.[1] === k)) {
      const d = "IL198_STRIP_DUMP " + JSON.stringify({ label: k, shown: parsed?.[k]?.shown ?? null });
      dumps.push(d);
      console.error(d);
    }
  }
  assert.equal(missing.length, 0, "rows shown fewer than 3: " + missing.join(", ") + "\n" + dumps.join("\n"));
  assert.equal(p.status, 0, "hotfix1_r7.py exit " + p.status + " " + String(p.stderr).slice(-600) + "\n" + dumps.join("\n"));
  res = parsed;
  return res;
};
for (const [k, at] of [["strip", "7:00 AM"], ["strip_eve", "7:10 PM"], ["strip_resize", "7:00 AM resized to 2560x1440"]]) {
  test(`HOTFIX1 r7 browser · kid strip ${at}: every shown row sits whole in its box, no clamp, no ellipsis, no overlap, every clock has AM or PM, the rest counted in +N more`, SKIP, () => {
  const r = run()[k];
  assert.equal(r.strip, true, "strip present");
  assert.equal(r.errors, 0, "page errors");
  assert.ok(r.edited >= 1, "live-shape rows injected");
  assert.ok(r.shown >= 3, "rows shown " + r.shown);
  assert.ok(r.qz >= 3, "live-shape rows drawn " + r.qz);
  assert.equal(r.shown + r.counted, r.built, "shown plus +N more equals rows built");
  assert.equal(r.overlap, 0, "rows overlapping");
  assert.equal(r.spill, 0, "rows spilling their box");
  assert.equal(r.clamp, 0, "clamped titles");
  assert.equal(r.ell, 0, "ellipsized titles");
  assert.equal(r.past, 0, "rows past the strip");
  assert.equal(r.morePast, 0, "+N more past the strip");
  assert.equal(r.bare, 0, "bare clocks");
  assert.equal(r.noMer, 0, "clocks without AM or PM");
  assert.equal(r.small, 0, "strip text under 16 px");
  assert.equal(r.lines, 0, "titles past two lines");
});
}
test("HOTFIX1 r7 browser · Dad sheet 7:00 AM: six long leave-by lines keep the footer inside 1080 and the 48 px safe area, uncut, page 1080 tall", SKIP, () => {
  const r = run().dan;
  assert.equal(r.foot, true, "footer present");
  assert.equal(r.errors, 0, "page errors");
  assert.equal(r.text, true, "long leave-by lines reach the footer");
  assert.ok(r.bottom <= 1032, "footer bottom " + r.bottom);
  assert.equal(r.cutRight, 0, "footer cut at the right");
  assert.equal(r.cutDown, 0, "footer cut at the bottom");
  assert.equal(r.docH, 1080, "page height");
  assert.equal(r.small, 0, "footer under 16 px");
  assert.equal(r.bugs, 0, "data-bug on the Dad seat");
});
test("HOTFIX1 r7 browser · hub 7:00 AM: both boys' all-day school specials list once in the All day column, with both tags", SKIP, () => {
  const r = run().hub;
  assert.equal(r.col, true, "All day column built");
  assert.equal(r.errors, 0, "page errors");
  assert.equal(r.specials, 1, "specials lines");
  assert.equal(r.tags, 2, "tags on the specials line");
});
test("HOTFIX1 r7 browser · hub 7:00 AM full day (IL-027): the Day panel fits its card with no data-bug, every today stop shows, tomorrow folds into a counted +N more, specials read once on the hub", SKIP, () => {
  const r = run().hub_fit;
  assert.equal(r.drawn, true, "Day panel drawn");
  assert.equal(r.errors, 0, "page errors");
  assert.ok(r.edited >= 2, "full-day rows injected");
  assert.equal(r.bug, 0, "data-bug on the Day panel");
  assert.equal(r.bugs, 0, "data-bug in the hub card");
  assert.ok(r.stops >= 8, "today stops built " + r.stops);
  assert.equal(r.stopsShown, r.stops, "every today stop shows");
  assert.equal(r.stopsPast, 0, "today stops past the card");
  assert.equal(r.chipsPast, 0, "tomorrow chips past the card");
  assert.equal(r.headShown, 1, "Tomorrow line shows");
  assert.equal(r.headPast, 0, "Tomorrow line past the card");
  assert.ok(r.folded >= 1, "this day folds tomorrow " + r.folded);
  assert.equal(r.folded, r.chips - r.chipsShown, "+N more counts every folded chip");
  assert.equal(r.tmrSpecials, 0, "tomorrow repeats today's all-day specials");
  assert.equal(r.specials, 1, "specials on the whole hub");
});
test("HOTFIX1 r7 browser · Dad sheet 5:10 PM with a six-stop tomorrow and a live-length footer: the footer steps its type down to one line inside 1080, no day card marked", SKIP, () => {
  const r = run().dan_eve;
  assert.equal(r.foot, true, "footer present");
  assert.equal(r.errors, 0, "page errors");
  assert.ok(r.busy >= 6, "a six-stop day " + r.busy);
  assert.equal(r.days, 7, "seven day cards");
  assert.ok(r.bottom <= 1032, "footer bottom " + r.bottom);
  assert.equal(r.cutRight, 0, "footer cut at the right");
  assert.equal(r.small, 0, "footer under 16 px");
  assert.equal(r.wrapped, 0, "footer wrapped while one line fits at 16 px or more");
  assert.equal(r.docH, 1080, "page height");
  assert.equal(r.bugs, 0, "data-bug on the Dad seat");
});
