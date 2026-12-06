/* WALLFIX1 · Alfred 12:22 Dec 6 2026, live wall FAIL on main 7e211a69 (Atlas 12:11 ruling on services wording).
   #1 a timed row stays on until it ends, #4 all-day rows never print a clock, #5 services wording is cut (aside) or the
   string drops (main text); bare 'service' is untouched. Neutral fixtures only.
   Can-fail: on the base tree (no servicesCut, layoutDay keeping rows only to start + 10 min, allDay dropped) every test here is red. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
const LAW = require(path.join(ROOT, "house-face-law.js"));
const HFL = LAW.servicesCut ? LAW : (globalThis.HouseFaceLaw || LAW);

function loadStrip() {
  const g = { console, Intl, Date, Math, JSON, Number, String, Object, Array, RegExp, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    document: { readyState: "loading", addEventListener() {}, querySelector() { return null; }, getElementById() { return null; } } };
  g.globalThis = g; g.window = g; vm.createContext(g);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "house-board-strip.js"), "utf8"), g);
  return g.HouseBoardStrip._h;
}

test("WALLFIX1 #5 servicesCut: the aside is cut in hyphen, space, slash and joined word forms, and mid-title; the school-day fact stays", () => {
  assert.equal(typeof HFL.servicesCut, "function", "servicesCut exported");
  const cases = [
    ["Northside school day (no pull-outs)", "Northside school day"],
    ["Northside school day (no pull outs)", "Northside school day"],
    ["Northside school day (no pull/outs)", "Northside school day"],
    ["Northside school day (no pullouts)", "Northside school day"],
    ["Northside school day - no pull-outs", "Northside school day"],
    ["Northside school day · no pull outs", "Northside school day"],
    ["Northside school day, no pullouts, early out", "Northside school day, early out"],
    ["Qzala (with interventions) school day", "Qzala school day"],
  ];
  for (const [inp, want] of cases) assert.equal(HFL.servicesCut(inp), want, "cut: " + inp.length);
});

test("WALLFIX1 #5 servicesCut: the phrase as the event itself drops the string; bare 'service' is left alone", () => {
  for (const s of ["Pull-outs at Northside", "Northside - pull outs", "Northside / pull/outs group", "Resource room"]) assert.equal(HFL.servicesCut(s), null, "drop: " + s.length);
  for (const s of ["Northside service day", "Qzala service hours", "Northside school day"]) assert.equal(HFL.servicesCut(s), s, "untouched: " + s.length);
  assert.equal(HFL.isServices("Northside service day"), false);
});

test("WALLFIX1 #5 faceText and cleanFeed: no services word survives on a kid-visible string; the school-day row stays", () => {
  assert.equal(HFL.faceText("Northside school day (no pull-outs)"), "Northside school day");
  assert.equal(HFL.faceText("Pull-outs at Northside"), "");
  const out = HFL.cleanFeed("kids-week", { kids: { hayes: { id: "hayes", week: [
    { when: "Mon", what: "Northside school day (no pull outs)" },
    { when: "Tue", what: "Pull outs at Northside" },
    { when: "Wed", what: "Northside service day" } ] } } });
  const wk = out.kids.hayes.week.map((r) => r.what);
  assert.ok(wk.includes("Northside service day"), "bare service row kept");
  assert.ok(wk.some((w) => /^Northside school day$/.test(w)), "school-day fact kept, aside cut");
  assert.ok(!JSON.stringify(out).match(new RegExp(HFL.SVC_SRC, "iu")), "no services word anywhere in the cleaned feed");
});

test("WALLFIX1 #1 eventEndMs: a started row is on until its end; no end keeps the old start + 10 min grace", () => {
  const H = loadStrip();
  const st = Date.parse("2026-12-06T12:05:00-06:00"), en = Date.parse("2026-12-06T14:25:00-06:00");
  assert.equal(H.eventEndMs({ start: "2026-12-06T12:05:00-06:00", end: "2026-12-06T14:25:00-06:00" }), en);
  assert.equal(H.eventEndMs({ startIso: "2026-12-06T12:05:00-06:00", endIso: "2026-12-06T14:25:00-06:00" }), en);
  assert.equal(H.eventEndMs({ start: "2026-12-06T12:05:00-06:00" }), st + 600000);
  assert.equal(H.eventEndMs({ start: "2026-12-06T12:05:00-06:00", end: "2026-12-06T12:00:00-06:00" }), st + 600000, "end before start is not an end");
});

test("WALLFIX1 #4 isAllDayEv: allDay flag, date-only start, or Chicago midnight to midnight is all-day; a timed row is not", () => {
  const H = loadStrip();
  assert.equal(H.isAllDayEv({ allDay: true, start: "2026-12-06T00:00:00-06:00" }), true);
  assert.equal(H.isAllDayEv({ start: "2026-12-06" }), true);
  assert.equal(H.isAllDayEv({ start: "2026-12-06T00:00:00-06:00", end: "2026-12-07T00:00:00-06:00" }), true);
  assert.equal(H.isAllDayEv({ start: "2026-12-06T00:00:00-06:00", end: "2026-12-06T01:00:00-06:00" }), false);
  assert.equal(H.isAllDayEv({ start: "2026-12-06T12:05:00-06:00", end: "2026-12-06T14:25:00-06:00" }), false);
});

test("WALLFIX1 #4 classifyFetched keeps allDay (booleans only) on the rebuilt row", () => {
  const src = fs.readFileSync(path.join(ROOT, "house-face-law.js"), "utf8");
  const body = src.slice(src.indexOf("function classifyFetched"), src.indexOf("function cleanFeed"));
  assert.match(body, /if \(v\.allDay === true \|\| v\.allDay === "true"\) next\.allDay = true; else if \(v\.allDay === false\) next\.allDay = false;/);
  assert.doesNotMatch(body, /next\.allDay = v\.allDay;/, "never copies a non-boolean");
});
