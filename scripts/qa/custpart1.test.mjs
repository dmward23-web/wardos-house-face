/* CUSTPART1 · node --test scripts/qa/custpart1.test.mjs
   Dan's Christmas correction (Dec 5 2026, via Atlas + Alfred): the kids stay with Dan until Fri Dec 25 9:00 AM CT, so Dec 25 is a
   PARTIAL Dad day. The month generator (CALMA1 r3d) marks the start day of a timed "Kids with Dan" span with danFrom and the end day
   with danUntil (CT minutes); away-filter.js flips the house state at that minute. Synthetic dates only. Every check has a red. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const require = createRequire(import.meta.url);
const SRC = fs.readFileSync(path.join(ROOT, "away-filter.js"), "utf8");
const load = (src) => { const T = fs.mkdtempSync(path.join(os.tmpdir(), "custpart1-")); fs.chmodSync(T, 0o700);
  const f = path.join(T, "away-filter.js"); fs.writeFileSync(f, src); const m = require(f); fs.rmSync(T, { recursive: true, force: true }); return m; };
const AF = require(path.join(ROOT, "away-filter.js"));

function feed(extra = {}) {
  const days = {};
  for (let d = 10; d <= 31; d++) days["2026-12-" + String(d).padStart(2, "0")] = { withDan: false, items: [] };
  for (let d = 18; d <= 25; d++) days["2026-12-" + d] = { withDan: true, items: [] };
  days["2026-12-18"].danFrom = 900; days["2026-12-25"].danUntil = 540;
  for (let d = 1; d <= 9; d++) days["2027-01-0" + d] = { withDan: d >= 1 && d <= 8, items: [] };
  days["2027-01-01"].danFrom = 900; days["2027-01-08"].danUntil = 900;
  return { days, ...extra };
}
const at = (s) => Date.parse(s);
const CASES = [   // [CT time, away?]
  ["2026-12-18T14:59:00-06:00", true], ["2026-12-18T15:00:00-06:00", false], ["2026-12-24T17:00:00-06:00", false],
  ["2026-12-25T08:00:00-06:00", false], ["2026-12-25T08:59:00-06:00", false], ["2026-12-25T09:00:00-06:00", true],
  ["2026-12-25T10:00:00-06:00", true], ["2026-12-26T10:00:00-06:00", true], ["2027-01-01T16:00:00-06:00", false]];
const caseBad = (M, extra) => { M.setMonths(feed(extra)); return CASES.filter(([t, a]) => M.isAwayAt(at(t)) !== a).map(([t]) => t); };

test("Dec 25 partial Dad day: home until 9:00 AM CT, away from 9:00 AM on; Dec 18 away until the 3:00 PM pickup", () => {
  assert.deepEqual(caseBad(AF, {}), []);
});
test("the day's own minute wins over the feed's changeMin (changeMin 900 would otherwise hold Dec 25 home until 3:00 PM)", () => {
  assert.deepEqual(caseBad(AF, { changeMin: 900 }), []);
});
test("awayUntil ends at the next pickup's danFrom (Dec 18 3:00 PM; after Dec 25 9:00 AM, Jan 1 3:00 PM)", () => {
  AF.setMonths(feed());
  assert.equal(new Date(AF.awayUntil(at("2026-12-18T10:00:00-06:00"))).toISOString(), "2026-12-18T21:00:00.000Z");
  assert.equal(new Date(AF.awayUntil(at("2026-12-25T10:00:00-06:00"))).toISOString(), "2027-01-01T21:00:00.000Z");
  assert.equal(AF.awayUntil(at("2026-12-25T08:00:00-06:00")), 0, "Christmas morning is a Dad morning");
});
test("junk minutes are dropped (the day reads as a full Dad day, as before)", () => {
  for (const v of [1440, -1, 5.5, "540", null, NaN]) {
    const j = feed(); j.days["2026-12-25"].danUntil = v; AF.setMonths(j);
    assert.equal(AF.isAwayAt(at("2026-12-25T10:00:00-06:00")), false, String(v));
  }
  const j = feed(); j.days["2026-12-26"].danFrom = 600; AF.setMonths(j);   // a minute on a not-Dad day is ignored
  assert.equal(AF.isAwayAt(at("2026-12-26T12:00:00-06:00")), true);
});
test("switch-day kid-item hiding is untouched (hiddenSwitch and its use in keepItem are byte-identical)", () => {
  assert.ok(SRC.includes('function hiddenSwitch(iso) { return !!MONTHS && CHANGE_MIN === null && isSwitchDay(iso); }'));
  assert.ok(SRC.includes('if (hiddenSwitch(w.ms != null ? ct(w.ms).iso : w.iso)) return dad && dadActs(o);'));
  AF.setMonths(feed()); assert.equal(AF.isSwitchDay("2026-12-25"), true); assert.equal(AF.isAwayDay("2026-12-25"), false);
});

const RED_FLAG = "    var pa = partAway(c.iso, c.min); if (pa !== null) return pa;";
const RED_SET = 'if (d.withDan) ["danFrom", "danUntil"].forEach(function (f) { if (isMin(d[f])) days[k][f] = d[f]; });';
const RED_UNTIL = "if (w) { var dd = day(d); return msAt(d, isMin(dd.danFrom) ? dd.danFrom : at); }";
const once = (a) => assert.equal(SRC.split(a).length, 2, "red anchor missing: " + a);
test("RED: without the partial check in flagAwayAt, Dec 25 10:00 AM reads home", () => {
  once(RED_FLAG); assert.notDeepEqual(caseBad(load(SRC.replace(RED_FLAG, "")), {}), []);
});
test("RED: without keeping the minutes in setMonths, the partial days read full", () => {
  once(RED_SET); assert.notDeepEqual(caseBad(load(SRC.replace(RED_SET, "")), {}), []);
});
test("RED: without danFrom in awayUntil, the window ends at the next home day's midnight", () => {
  once(RED_UNTIL); const M = load(SRC.replace(RED_UNTIL, "if (w) return msAt(d, at);")); M.setMonths(feed());
  assert.notEqual(new Date(M.awayUntil(at("2026-12-25T10:00:00-06:00"))).toISOString(), "2027-01-01T21:00:00.000Z");
});
