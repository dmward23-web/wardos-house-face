/* HOTFIX1 (a) browser · Atlas wall audit (4:13 PM Dec 8 2026): the wall Dad seat shows every row. Real browser on the Dec 4
   fixture (scripts/qa/hotfix1_dan.py), day 12:00 and night 21:30, 1920x1080, plus a torture case: the second Next 24 hours
   stop gets a long neutral Qz title.
   Can fail: the base tree (b8a3f00b7) draws 10 "+N more" cuts in This week (day and night); drop the HOTFIX1 Next 24 hours
   unclamp block in dad-seat.js fitWeek and the torture title is cut ("..." clamp, cutTitle 1). */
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
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/hotfix1_dan.py")], { encoding: "utf8", timeout: 240000 });
  assert.equal(p.status, 0, "hotfix1_dan.py exit " + p.status + " " + String(p.stderr).slice(-600));
  res = JSON.parse(p.stdout.trim().split("\n").pop());
  return res;
};
for (const k of ["day", "night"]) {
  test(`HOTFIX1 (a) browser · ${k}: no "+N more", every week card draws each row, no cut title, nothing under 16 px`, SKIP, () => {
    const r = run()[k];
    assert.equal(r.seat, true, k + " Dad seat present");
    assert.equal(r.errors, 0, k + " page errors");
    assert.equal(r.days, 7, k + " day cards");
    assert.equal(r.more, 0, k + " +N more cuts");
    assert.equal(r.shortDays, 0, k + " day cards missing rows");
    assert.equal(r.cutTitle, 0, k + " cut titles");
    assert.equal(r.small, 0, k + " seat text under 16 px");
  });
}
test("HOTFIX1 (a) browser · torture: a long Next 24 hours title shows whole (no clamp, no ellipsis) at >= 16 px", SKIP, () => {
  const r = run().long;
  assert.equal(r.stretched, true, "torture title injected");
  assert.equal(r.shown, true, "torture title drawn in Next 24 hours");
  assert.equal(r.cutTitle, 0, "cut titles");
  assert.equal(r.small, 0, "seat text under 16 px");
  assert.equal(r.more, 0, "+N more cuts");
});

/* HOTFIX1 r4 (Alfred r3 gate, Dec 8 2026 7:04 PM) · one browser red per r3 finding (scripts/qa/hotfix1_r4.py, Dec 4 fixture
   plus neutral Qz rows added at run time; kid names come from the fixture at run time).
   Can fail: base b8a3f00b7 (Saturday words split mid-word and stops run past the card; the hero holds the all-day
   row; tomorrow specials read "All day"; the strip-queue hero reads the boy's name); revert the Dad-board boy filter in
   house-event-display.js (Ma: no music row); dad-seat weekEvents -> [] (Ma2: no specials line, Saturday short a row);
   drop the WHO_SEG title shift in kids-data.js (Me2: hero is the name, program shows twice); drop data-type-fit from the
   stage lift (stops past the card); drop keep-all (split words); drop the tolerant dedupe (Qztree twice); drop the kids-data hero fix (all-day hero); drop the
   ahead-strip day cue ("All day" on Saturday specials). */
let r4 = null;
const runR4 = () => {
  if (r4) return r4;
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/hotfix1_r4.py")], { encoding: "utf8", timeout: 300000 });
  assert.equal(p.status, 0, "hotfix1_r4.py exit " + p.status + " " + String(p.stderr).slice(-600));
  r4 = JSON.parse(p.stdout.trim().split("\n").pop());
  return r4;
};
test("HOTFIX1 r4 browser · Dad seat 5:10 PM: the boy's music row shows; Saturday holds all 14 rows inside the card, specials first, Qztree once, no split word, no data-bug, nothing under 16 px", SKIP, () => {
  const r = runR4().dan;
  assert.equal(r.seat, true, "Dad seat present");
  assert.equal(r.errors, 0, "page errors");
  assert.equal(r.edited, 4, "fixture rows injected");
  assert.ok(r.music >= 1, "music row on the Dad seat (Ma)");
  assert.equal(r.sat, true, "Saturday card present");
  /* 14 = the fixture's own 4 Saturday rows + the week specials line + Qztree (cal 8:28 and week 10:00 fold to one) + 8 Qzsat stops */
  assert.equal(r.satRows, 14, "Saturday rows = feed rows (Ma2)");
  assert.equal(r.satInside, 14, "Saturday rows inside the card");
  assert.equal(r.stops, 8, "Qzsat stops shown");
  assert.equal(r.specialsFirst, true, "specials line leads Saturday");
  assert.equal(r.tree, 1, "Qztree once (tolerant dedupe)");
  assert.equal(r.split, 0, "words split across lines (Ruling A)");
  assert.equal(r.bugs, 0, "day cards with data-bug");
  assert.equal(r.small, 0, "seat text under 16 px");
});
for (const k of ["t17", "t18"]) {
  test(`HOTFIX1 r4 browser · boy board ${k}: the 6:50 PM Qzhoops game is the hero, not the all-day row; tomorrow specials read SAT, not All day`, SKIP, () => {
    const r = runR4()["hero_" + k];
    assert.equal(r.hero, true, "hero present");
    assert.equal(r.errors, 0, "page errors");
    assert.equal(r.game, true, "hero is the game");
    assert.equal(r.allDayHero, false, "hero is not the all-day row");
    assert.equal(r.spRow, true, "tomorrow specials row on the ahead strip");
    assert.equal(r.spDay, true, "specials row carries the day cue");
    assert.equal(r.spAllDay, false, "specials row does not read All day");
  });
}
test("HOTFIX1 r4 browser · strip-queue row '<name> · Qzmusic program': the hero reads the program, never the name, and the program shows once (Me2)", SKIP, () => {
  const r = runR4().who;
  assert.equal(r.hero, true, "hero present");
  assert.equal(r.errors, 0, "page errors");
  assert.equal(r.program, true, "hero title is the program");
  assert.equal(r.nameOnly, false, "hero title is not the name");
  assert.equal(r.times, 1, "program shows once on the board");
});
