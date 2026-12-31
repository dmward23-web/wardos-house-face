/* EMERG1 M1 · the wall month merges the live calendar like the phone list. Ships only after the default-deny calendar filter
   (CALFILTER1) is live. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
function make(root, M, L, search='') {
 const rd=f=>fs.readFileSync(root+'/'+f,'utf8');
 const m=rd('month.html');
 const a=m.indexOf('  var MN = [');
 const b=m.indexOf('  function initial()',a);
 let src=m.slice(a,b);
 const listener=src.lastIndexOf('grid.addEventListener');
 src=src.slice(0,listener);
 src=src.replace('shown2.slice(0, 3).forEach','wall[k2] = shown2; shown2.slice(0, 3).forEach');
 const grid={style:{},innerHTML:'',setAttribute(){},querySelectorAll(){return []}};
 const ctx=vm.createContext({console,Intl,Date,URLSearchParams,document:{querySelector:()=>grid,querySelectorAll:()=>[],getElementById:()=>null,addEventListener(){}},history:{replaceState(){}},location:{search,hash:''}});
 ctx.window=ctx;
 for(const f of ['house-face-law.js','emerg1-wall.js','house-event-display.js']) vm.runInContext(rd(f),ctx);
 vm.runInContext('var wall={};\n'+src+'\nthis.api={set(d,l){DATA=d;LIVE=l},modelDay,render,wall,plainWords};',ctx);
 ctx.api.set(M,L);
 const cache={};
 return {
  api:ctx.api,ctx,
  day(iso){
   const [y,mo]=iso.split('-').map(Number), k=y+'-'+mo;
   if(!cache[k]){ctx.api.render(y,mo);cache[k]=1;}
   const p=ctx.api.modelDay(iso);
   return {wall:(ctx.api.wall[iso]||[]),phone:p.chips.map(l=>({l})).concat(p.rows)};
  }
 };
}

test("M1: the wall month cell is built from the same merged day as the phone list, deduped", () => {
  const m = fs.readFileSync(path.join(ROOT, "month.html"), "utf8");
  assert.match(m, /var merged = modelDay\(k2\), seen = \{\};/);
  assert.doesNotMatch(m, /var shown2 = \(day2 \? day2\.items : \[\]\)/);
});

const DAY = "2027-01-07";
const row = (l, c = "shr") => ({ c, l });
const live = (summary, start) => {
  const e = { summary, start: start ? DAY + "T" + start + ":00-06:00" : DAY, allDay: !start };
  e.end = start ? e.start : "2027-01-08";
  return e;
};
function render(monthItems, liveEvents = []) {
  const days = { [DAY]: { withDan: true, items: monthItems } };
  /* the live window does not cover this day, so rows from both feeds reach the merge */
  const h = make(ROOT, { days }, { windowStart: "2027-01-01", windowEnd: "2027-01-01", upcomingLeaves: liveEvents });
  const d = h.day(DAY);
  return { wall: Array.from(d.wall, x => x.l), times: Array.from(d.wall, x => x.at ? x.at.min : null), phone: Array.from(d.phone, x => x.l) };
}

test("M1: two same-title events at different times show twice", () => {
  const swim = [
    { summary: "Hayes swim · 4:00", start: DAY + "T16:00:00-06:00", end: DAY + "T17:00:00-06:00", allDay: false },
    { summary: "Hayes swim · 6:00", start: DAY + "T18:00:00-06:00", end: DAY + "T19:00:00-06:00", allDay: false }
  ];
  const h = make(ROOT, { days: { [DAY]: { withDan: true, items: [row("Hayes swim · 4:00", "hay"), row("Hayes swim · 6:00", "hay")] } } },
    { windowStart: DAY, windowEnd: DAY, upcomingLeaves: swim });
  const d = h.day(DAY);
  assert.deepEqual(Array.from(d.wall, x => x.l), ["Swim", "Swim"]);
  assert.deepEqual(Array.from(d.phone, x => x.l), ["Swim", "Swim"], "the wall matches the phone list");
  const b = render([row("Hayes swim · 4:00", "hay")], [live("Hayes swim", "18:00")]);
  assert.deepEqual(b.wall, ["Swim", "Swim"]);
  const c = render([], [live("Hayes swim", "08:00"), live("Hayes swim", "20:00")]);
  assert.deepEqual(c.wall, ["Swim", "Swim"], "explicit morning and evening times differ");
});

test("M1: one event in both feeds shows once", () => {
  const cases = [
    [row("Hayes swim · 4:00", "hay"), live("Hayes swim · 4:00", "16:00")],
    [row("Hayes swim · 4:00", "hay"), live("Hayes swim · 4:00 PM", "16:00")],
    [row("Hayes swim · 4:00 PM", "hay"), live("Hayes swim · 16:00", "16:00")],
    [row("Hayes swim · 4:00", "hay"), live("Hayes swim", "16:00")],
    [row("Hayes swim", "hay"), live("Hayes swim · 4:00", "16:00")],
    [row("Hayes swim · 4:00", "hay"), live("Hayes swim", null)],
  ];
  for (const [mo, l] of cases) {
    const r = render([mo], [l]);
    assert.equal(r.phone.length, 2, "both feeds reach the wall dedup: " + JSON.stringify([mo, l, r]));
    assert.equal(r.wall.length, 1, JSON.stringify([mo, l, r]));
  }
  /* an untimed copy collapses into one occurrence only; a second timed occurrence stays */
  for (const untimedFirst of [true, false]) {
    const timed = [live("Hayes swim", "16:00"), live("Hayes swim", "18:00")];
    // Distinct timed copies across the two feeds keep each occurrence.
    const r = untimedFirst
      ? render([row("Hayes swim · 4:00", "hay")], [live("Hayes swim", null), ...timed.slice(1)])
      : render([row("Hayes swim · 4:00", "hay")], [...timed, live("Hayes swim", null)]);
    assert.equal(r.wall.length, 2, JSON.stringify(r));
  }
});

test("M1: No school spelling variants show once", () => {
  const r = render([row("No school"), row("No School"), row("NO-SCHOOL"), row("No school (Winter Break)")], [live("no school", null)]);
  assert.deepEqual(r.wall, ["No school"]);
});

test("M1: two different symbol labels both show", () => {
  const r = render([row("★★★"), row("🎉")], [live("★★★", null)]);
  assert.deepEqual([...r.phone].sort(), ["★★★", "★★★", "🎉"].sort());
  assert.deepEqual(r.wall, ["★★★", "🎉"]);
});

test("M1: tutoring stays on the first wall line when the day shows an extra timed row", () => {
  const h = make(ROOT, { days: { [DAY]: { withDan: true, items: [row("Ainsley · Paula tutoring · 4:00", "ain")] } } },
    { windowStart: DAY, windowEnd: DAY, upcomingLeaves: [live("Ainsley · Paula tutoring · 1:00", "13:00"), live("Hayes swim", "13:00"), live("Hayes swim", "14:00"), live("Hayes soccer", "15:00")] });
  const r = h.day(DAY);
  const wall = Array.from(r.wall, x => x.l);
  assert.match(wall[0], /^Tutoring/);
  assert.equal(wall.filter(x => x === "Swim").length, 2, JSON.stringify(wall));
});
