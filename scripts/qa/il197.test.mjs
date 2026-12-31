/* SMALLFIX1 IL-197 · when either side has an exact am/pm or ISO start, require it on both sides.
   Static, no browser. Reuses the EMERG1 M1 month harness. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = process.env.IL197_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
function make(root, M, L) {
  const rd = f => fs.readFileSync(root + "/" + f, "utf8");
  const m = rd("month.html");
  const a = m.indexOf("  var MN = [");
  const b = m.indexOf("  function initial()", a);
  let src = m.slice(a, b);
  src = src.slice(0, src.lastIndexOf("grid.addEventListener"));
  src = src.replace("shown2.slice(0, 3).forEach", "wall[k2] = shown2; shown2.slice(0, 3).forEach");
  const grid = { style: {}, innerHTML: "", setAttribute() {}, querySelectorAll() { return []; } };
  const ctx = vm.createContext({ console, Intl, Date, URLSearchParams, document: { querySelector: () => grid, querySelectorAll: () => [], getElementById: () => null, addEventListener() {} }, history: { replaceState() {} }, location: { search: "", hash: "" } });
  ctx.window = ctx;
  for (const f of ["house-face-law.js", "emerg1-wall.js", "house-event-display.js"]) vm.runInContext(rd(f), ctx);
  vm.runInContext("var wall={};\n" + src + "\nthis.api={set(d,l){DATA=d;LIVE=l},modelDay,render,wall};", ctx);
  ctx.api.set(M, L);
  const cache = {};
  return { day(iso) { const [y, mo] = iso.split("-").map(Number), k = y + "-" + mo; if (!cache[k]) { ctx.api.render(y, mo); cache[k] = 1; } return Array.from(ctx.api.wall[iso] || [], x => x.l); } };
}
const DAY = "2027-01-07";
const row = (l, c = "shr") => ({ c, l });
const live = (summary, start) => ({ summary, start: start ? DAY + "T" + start + ":00-06:00" : DAY, end: start ? DAY + "T" + start + ":00-06:00" : "2027-01-08", allDay: !start });
function wall(monthItems, liveEvents = []) {
  const h = make(ROOT, { days: { [DAY]: { withDan: true, items: monthItems } } }, { windowStart: "2027-01-01", windowEnd: "2027-01-01", upcomingLeaves: liveEvents });
  return h.day(DAY);
}

test("IL-197: two same-title events 12 h apart both show when one side drops am/pm and the ISO start", () => {
  const a = wall([row("Hayes swim · 8:00", "hay")], [live("Hayes swim · 8:00 PM", "20:00")]);
  assert.equal(a.length, 2, "month 8:00 (no am/pm, no ISO) beside live 8:00 PM, 12 h apart: " + JSON.stringify(a));
  const b = wall([row("Hayes swim · 8:00 PM", "hay")], [{ summary: "Hayes swim · 8:00", start: DAY, end: DAY, allDay: false }]);
  assert.equal(b.length, 2, "month 8:00 PM beside live 8:00 with no am/pm and no ISO start, 12 h apart: " + JSON.stringify(b));
});

test("IL-197 control: one event in both feeds still shows once", () => {
  const cases = [
    [row("Hayes swim · 4:00", "hay"), live("Hayes swim · 4:00", "16:00")],
    [row("Hayes swim · 4:00", "hay"), live("Hayes swim · 4:00 PM", "16:00")],
    [row("Hayes swim · 4:00 PM", "hay"), live("Hayes swim · 16:00", "16:00")],
    [row("Hayes swim · 4:00", "hay"), live("Hayes swim", "16:00")],
    [row("Hayes swim", "hay"), live("Hayes swim · 4:00", "16:00")],
    [row("Hayes swim · 4:00", "hay"), live("Hayes swim", null)],
  ];
  for (const [mo, l] of cases) {
    const w = wall([mo], [l]);
    assert.equal(w.length, 1, JSON.stringify([mo, l, w]));
  }
});
