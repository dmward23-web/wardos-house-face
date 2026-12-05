/* DRSCRUB1 · no doctor or therapy names or places in cal-live or kids-week (Atlas 12/5, Dan's kid-surface law).
   Synthetic fixture only (neutral names, no addresses). Runs the real --reclean path on a temp private dir,
   plus the drScrub unit. RED controls: the leak scan must fire on the raw fixture, and on a module copy where
   drScrub and the face-law clean are both identity. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = process.env.WARDOS_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CFE = path.join(ROOT, "scripts/cal-from-events.mjs");
const LEAK = [/\bDr\.?\s+Bluefield\b/, /Bluefield/, /Northside Anxiety/i, /Calm Path Counseling/i, /Lakeview Pediatrics/i];

function fixture() {
  const cal = {
    status: "live", source: "fixture", fetchedAt: "2026-12-05T10:07:00-06:00", asOfIso: "2026-12-05", error: null,
    nextLeave: { id: "n1", summary: "Dan · Dr Bluefield · 9:00", start: "2026-12-08T08:40:00-06:00", end: "2026-12-08T10:00:00-06:00", location: "Bluefield Family Medicine, Suite B", busy: true, allDay: false },
    upcomingLeaves: [
      { id: "a1", summary: "Dan · Dr Bluefield · 9:00", start: "2026-12-08T08:40:00-06:00", end: "2026-12-08T10:00:00-06:00", location: "Bluefield Family Medicine, Suite B", busy: true, allDay: false },
      { id: "a2", summary: "Ainsley · portal forms due before 3:00", start: "2026-12-07T00:00:00-06:00", end: "2026-12-08T00:00:00-06:00", location: "Northside Anxiety Center", busy: false, allDay: true },
      { id: "a3", summary: "Ainsley swim · 5:00 practice", start: "2026-12-07T16:30:00-06:00", end: "2026-12-07T18:00:00-06:00", location: "Northside Pool", busy: true, allDay: false },
      { id: "a4", summary: "Leave · Dan therapy", start: "2026-12-09T12:00:00-06:00", end: "2026-12-09T13:00:00-06:00", location: "Calm Path Counseling", busy: true, allDay: false },
    ],
    boardStrip: { label: "Next up · today", time: "8:40", place: "Dan · Dr Bluefield · 9:00", detailHtml: "<strong>8:40</strong> Dan · Dr Bluefield · 9:00", badge: "Tue" },
  };
  const week = {
    asOfIso: "2026-12-05",
    kids: {
      dan: { id: "dan", name: "Dad", week: [{ when: "Tue 8 · 8:40", what: "Dr Bluefield", tone: "act" }, { when: "Wed 9 · 12:00", what: "Dan therapy", where: "Calm Path Counseling", tone: "act" }], today: [] },
      ainsley: { appointments: [{ when: "Thu 10 · 4:00", what: "Ainsley · Dr Bluefield", where: "Lakeview Pediatrics" }], today: [] },
      hayes: {}, harris: {},
    },
    boardStrip: { queue: [] },
  };
  return { cal, week };
}

function leaks(obj) { const s = JSON.stringify(obj); return LEAK.filter((r) => r.test(s)).map(String); }

function privDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "drscrub1-"));
  fs.writeFileSync(path.join(d, "private-names.tsv"), "partner\tSamplepartner\ncoparent\tSamplecoparent\nschool\tSampleschool\n", { mode: 0o600 });
  const { cal, week } = fixture();
  fs.writeFileSync(path.join(d, "cal-live.json"), JSON.stringify(cal), { mode: 0o600 });
  fs.writeFileSync(path.join(d, "kids-week.json"), JSON.stringify(week), { mode: 0o600 });
  return d;
}
function reclean(cfe, d) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "drscrub1-home-"));
  const env = { ...process.env, HOME: home, WARDOS_PRIVATE_DIR: d };
  delete env.NODE_TEST_CONTEXT; delete env.WARDOS_PRIVATE_NAMES;
  const r = spawnSync(process.execPath, [cfe, "--reclean"], { env, encoding: "utf8" });
  return { rc: r.status, out: r.stdout + r.stderr, cal: JSON.parse(fs.readFileSync(path.join(d, "cal-live.json"), "utf8")), week: JSON.parse(fs.readFileSync(path.join(d, "kids-week.json"), "utf8")) };
}

test("DRSCRUB1 · --reclean leaves no doctor/therapy name or health place in cal-live or kids-week", () => {
  const raw = fixture();
  assert.ok(leaks(raw.cal).length >= 3 && leaks(raw.week).length >= 2, "RED control: the leak scan must fire on the raw fixture");
  const r = reclean(CFE, privDir());
  assert.equal(r.rc, 0, r.out);
  assert.deepEqual(leaks(r.cal), [], "cal-live still carries a provider name or health place");
  assert.deepEqual(leaks(r.week), [], "kids-week still carries a provider name or health place");
  const pool = JSON.stringify(r.cal);
  assert.match(pool, /Northside Pool|Ainsley swim/, "a plain kid row must survive (scrub is not a blanket drop)");
});

test("DRSCRUB1 · unit: Dad health rows become 'Dad appt' with no place; a kid row keeps its kid prefix", async () => {
  const m = await import(pathToFileURL(CFE).href);
  const { cal, week } = fixture();
  const c = m.drScrub(cal, false, "");
  const w = m.drScrub(week, false, "");
  assert.deepEqual(leaks(c), []); assert.deepEqual(leaks(w), []);
  assert.equal(c.upcomingLeaves[0].summary, "Dad appt"); assert.equal(c.upcomingLeaves[0].location, "");
  assert.equal(c.upcomingLeaves[3].summary, "Dad appt"); assert.equal(c.upcomingLeaves[3].location, "");
  assert.equal(c.upcomingLeaves[1].location, "", "a health-office place is blanked even on a non-health title");
  assert.equal(c.upcomingLeaves[1].summary, "Ainsley · portal forms due before 3:00");
  assert.equal(c.upcomingLeaves[2].location, "Northside Pool");
  assert.equal(c.boardStrip.place, "Dad appt"); assert.match(c.boardStrip.detailHtml, /^<strong>8:40<\/strong> Dad appt$/);
  assert.equal(w.kids.dan.week[0].what, "Dad appt"); assert.equal(w.kids.dan.week[1].what, "Dad appt"); assert.equal(w.kids.dan.week[1].where, "");
  assert.equal(w.kids.ainsley.appointments[0].what, "Ainsley · appt"); assert.equal(w.kids.ainsley.appointments[0].where, "");
  assert.equal(JSON.stringify(m.drScrub(c, false, "")), JSON.stringify(c), "idempotent");
});

test("DRSCRUB1 · RED control: with drScrub and the face-law clean both identity, --reclean leaks", () => {
  const src = fs.readFileSync(CFE, "utf8");
  const mut = src.replace("export function drScrub(o, inDan, key) {", "export function drScrub(o, inDan, key) { return o;")
    .replace(/FACE_LAW\.cleanFeed\("(kids-week|cal-live)", /g, "((_n, x) => x)(\"$1\", ");
  assert.notEqual(mut, src);
  const cfe2 = path.join(path.dirname(CFE), "_drscrub1-red.mjs");
  fs.writeFileSync(cfe2, mut);
  try {
    const r = reclean(cfe2, privDir());
    assert.equal(r.rc, 0, r.out);
    assert.ok(leaks(r.cal).length > 0 || leaks(r.week).length > 0, "RED control did not leak: the scan cannot fail");
  } finally { fs.rmSync(cfe2, { force: true }); }
});
