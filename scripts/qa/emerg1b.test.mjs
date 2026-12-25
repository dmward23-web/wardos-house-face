/* EMERG1 · Atlas every-tile sweep (Dec 23 2026): K1 kid boards never open the Dad board, D1 Dad week keeps a marked appointment and a handoff is not "School pickup", all-day wording, opened day. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const require = createRequire(import.meta.url);
const W = require(path.join(ROOT, "emerg1-wall.js"));
const KIDS = ["ainsley", "hayes", "harris"];

test("K1: no kid page or kid tap rule links to the Today sheet or a Dad sheet", () => {
  for (const k of KIDS) assert.doesNotMatch(rd("kid-" + k + ".html"), /sheet-(today|dan|allowance)\.html/, k);
  const hl = rd("house-links.js");
  const kidRules = hl.split("\n").filter((l) => l.includes('["kid-*"'));
  assert.ok(kidRules.length >= 5);
  for (const l of kidRules) assert.match(l, /, (mine|CHORES|LIGHTS)\],?\s*$/, l);
  assert.match(hl, /MONTH \+ "\?kid=" \+ m\[1\] \+ "&from=kid-" \+ m\[1\] \+ "\.html"/);
});

test("K1: the month page opened from a kid board keeps only that kid's rows and has no way to the Dad board", () => {
  assert.equal(W.kidView("?kid=hayes&from=kid-hayes.html"), "hayes");
  assert.equal(W.kidView("?kid=dan"), "");
  assert.ok(W.kidRow("Hayes basketball practice", "hayes"));
  assert.ok(W.kidRow("Hayes + Harris \u00b7 field trip", "harris"));
  for (const no of ["Dan \u00b7 errand run", "Harris soccer", "Ainsley \u00b7 appt", "Holiday cards and wrapping"]) assert.ok(!W.kidRow(no, "hayes"), no);
  const m = rd("month.html");
  assert.match(m, /if \(wallView\(\)\) \{[\s\S]{0,200}a\.removeAttribute\("href"\)/);
  assert.match(m, /emerg1-wall\.js\?v=/);
});

test("month at 1920 with no kid is built from cal-months only, exactly as on the base; the kid filter acts only with ?kid=", () => {
  const m = rd("month.html");
  assert.match(m, /var shown2 = \(day2 \? day2\.items : \[\]\)\.map/);
  assert.match(m, /ownerRow\(label\) \|\| \(wallView\(\) && wallDrop\(label\)\)\) return null;/);
  assert.doesNotMatch(m, /var merged = modelDay/);
  assert.equal(W.kidView(""), "");
  assert.equal(W.kidView("?from=sheet-index.html"), "");
});

test("month and strip keep Dad travel, booking and errand rows off shared glass", () => {
  for (const s of ["Dan \u00b7 errand run \u00b7 store to store", "9:30 AM Somewhere: last full day to book the house", "\u2708\ufe0f Dan " + "W" + "N" + "1111 leave 7:10", "Lake house refund", "Feb trip planning"]) assert.ok(W.dadPrivate(s), s);
  for (const s of ["Hayes field trip", "Field trip", "Kids \u00b7 pickup \u00b7 3:00", "Book order due", "Christmas Eve", "Dan \u00b7 Jacobs holiday"]) assert.ok(!W.dadPrivate(s), s);
});

test("all-day rows read All day, never 'day'", () => {
  assert.doesNotMatch(rd("house-board-strip.js"), /allDay \? "day"/);
});

function display() {
  const ctx = vm.createContext({ console, Intl, Date });
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.runInContext(rd("house-face-law.js"), ctx);
  vm.runInContext(rd("house-event-display.js"), ctx);
  return ctx.HouseEventDisplay;
}

test("D1: the handoff reads Pickup; a school run still reads School pickup", () => {
  const D = display(), at = "2027-01-01T14:40:00-06:00";
  assert.equal(D.summarize({ summary: "Kids \u00b7 pickup \u00b7 3:00", startIso: at }, "adult").title, "Pickup");
  assert.equal(D.summarize({ summary: "Hayes + Harris \u00b7 school pickup \u00b7 3:40", startIso: at }, "adult").title, "School pickup");
});

test("D1: a week row marked to show keeps the marker, so the Dad week does not print Open day over an appointment", () => {
  const D = display(), ev = { summary: "Ainsley \u00b7 appt", start: "2027-01-04T14:40:00-06:00" };
  assert.equal(D.isDenied(ev, "adult"), true, "control: unmarked clinical rows stay off");
  assert.equal(D.isDenied({ ...ev, wardosShow: true }, "adult"), false);
  assert.match(rd("dad-seat.js"), /wardosShow: !!\(r && r\.wardosShow === true\), _hf1: 1/);
});

test("Dad week: one opened day at a time, laid over the seat; opened day not held to a column width", () => {
  assert.match(rd("dad-seat.js"), /_open = \{\}; if \(!was\) _open\[iso\] = true;/);
  assert.match(rd("sheet-dan.html"), /\.ds-day\.is-open \{[^}]*position: absolute !important; inset: 0 !important/);
  /* the busy-day 440 px floor stays: dropping it clipped 4 of 14 rows on Saturday. The opened day is not held by it. */
  assert.match(rd("sheet-dan.html"), /\.ds-grid \.ds-day\.is-open \{[^}]*min-width: 0 !important/);
  /* the glass week section (backdrop-filter) is the containing block of the opened day and clips it: without this rule the
     opened day fills only the week strip (440 px at 1920, 276 px on the Dec 23 feed) instead of the whole 870 px seat */
  assert.match(rd("sheet-dan.html"), /html:not\(#hf-glass-off\) body \.panel \[data-dad-seat\] \.ds-sec:has\(\.ds-day\.is-open\) \{ overflow: visible !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; \}/);
});

test("TUTORFIX1 on Part B: Ainsley's month keeps her Tutoring chip; Hayes and Harris months do not", () => {
  const m = rd("month.html");
  const src = m.slice(m.indexOf("function tutorChip("), m.indexOf("function modelDay("));
  assert.ok(src.length > 40, "tutorChip + wallDrop present");
  const view = { k: "" };
  const ctx = { window: { WardWall: { kidView: () => view.k, kidRow: W.kidRow, dadPrivate: W.dadPrivate } }, location: { search: "" } };
  vm.createContext(ctx);
  vm.runInContext(m.slice(m.indexOf("function wallView()"), m.indexOf("function modelDay(")) + "\nthis.wallDrop = wallDrop;", ctx);
  assert.equal(W.kidRow("Tutoring · 4:00", "ainsley"), false, "control: the name test alone drops the Tutoring chip");
  view.k = "ainsley";
  assert.equal(ctx.wallDrop("Tutoring · 4:00"), false, "Ainsley's month keeps Tutoring");
  assert.equal(ctx.wallDrop("Tutoring"), false, "Ainsley's month keeps a bare Tutoring chip");
  for (const k of ["hayes", "harris"]) { view.k = k; assert.equal(ctx.wallDrop("Tutoring · 4:00"), true, k + " month drops Ainsley's Tutoring"); }
  view.k = "ainsley";
  assert.equal(ctx.wallDrop("Hayes futsal with the whole team"), true, "Ainsley's month still drops Hayes rows");
  /* the onlyTutor return stays ahead of the wallDrop check */
  assert.ok(m.indexOf("if (onlyTutor && !(it.c === \"ain\" && tutorRow(it.l))) return;") < m.indexOf("ownerRow(label) || wallDrop(label)) return; /* LIVELAW1", m.indexOf("if (onlyTutor")));
});

test("EMERG1 Part B: a click anywhere inside the opened day closes it, even when the click lands on the seat", () => {
  const src = rd("dad-seat.js");
  const a = src.indexOf('var open = root && root.querySelector(".ds-day.is-open");');
  const b = src.indexOf("if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;");
  const c = src.indexOf("ev.stopPropagation();");
  const d = src.indexOf("}, true);");
  const e = src.indexOf('closest("[data-ds-day]")');
  assert.ok(a > 0 && b > a && c > b && d > c && e > d, "capture close of the opened day by click position, before the toggle");
});

test("EMERG1 Part B: a two-column Dad day tightens its row gaps, so a 14-row Saturday stays inside the card on the 1920 canvas", () => {
  assert.match(rd("sheet-dan.html"), /\.ds-day\.is-2col \{ row-gap: 1px !important; padding-top: 6px !important; padding-bottom: 6px !important/);
  assert.doesNotMatch(rd("sheet-dan.html"), /min-width: 440px/);
});

test("EMERG1 Part B: the hub Trips check reads cal-months outside the private-feed fetch wrapper, so a missing months file cannot revoke the calendar feeds", () => {
  const s = rd("emerg1-next.js");
  assert.doesNotMatch(s, /get\("data\/cal-months\.json"\)/);
  assert.match(s, /new XMLHttpRequest\(\)/);
  assert.match(s, /\/api\/private\/cal-months\.json/);
  assert.match(s, /privatefeed:drop", function \(\) \{ CAL = null; if \(dropT\) return;/);
});

test("ROUND1A IL-016: a title never repeats the clock as a bare trailing tail", () => {
  const D = display(), at = "2026-12-05T08:28:00-06:00";
  for (const who of ["shared", "kid", "adult"]) {
    assert.equal(D.summarize({ summary: "Tree farm trip \u00b7 8:28", startIso: at }, who).title, "Tree farm trip", who);
    assert.equal(D.summarize({ summary: "Cookie baking \u00b7 11:35 AM", startIso: at }, who).title, "Cookie baking", who);
    assert.equal(D.summarize({ summary: "Plain title", startIso: at }, who).title, "Plain title", who);
  }
  assert.equal(D.summarize({ summary: "Bus \u00b7 8:28 \u00b7 north lot", startIso: at }, "shared").title, "Bus \u00b7 8:28 \u00b7 north lot", "a clock in the middle stays");
});

test("HOLD1 T1: an empty kid ahead mount keeps its box (never display:none), with no dark blank box painted", () => {
  const css = rd("emerg1.css");
  const rule = css.split("\n").find((l) => l.includes(".consume-ahead:not(:has(.consume-ahead-row))"));
  assert.ok(rule, "empty ahead rule");
  assert.doesNotMatch(rule, /display\s*:\s*none/);
  assert.match(rule, /background:transparent !important/);
});
