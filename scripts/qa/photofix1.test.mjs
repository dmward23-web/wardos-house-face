/* PHOTOFIX1 (Dan's Tue Dec 22 2026 1:11 PM wall photos + his day-label rule): no board mark, Morning above Evening, and
   six chore rows whose display text follows the day's school and activity. Ids, slot counts and stars never move. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
const L = require(path.join(ROOT, "kid-chore-law.js"));
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("NO-LOGO: none of the three kid boards carries the mark, and no board style keeps a slot for it", () => {
  for (const k of ["ainsley", "hayes", "harris"]) assert.equal(/wardos-mark|alt="WardOS"|>\s*WARD\s*OS\s*</i.test(rd("kid-" + k + ".html")), false, k);
  for (const f of ["kids-boards-3layer.css", "kid-chores.css"]) assert.equal(/\.kb3-wardos-mark/.test(rd(f)), false, f);
});

test("Morning is appended above Evening with no clock branch", () => {
  const js = rd("kid-chores.js");
  assert.match(js, /sec\.appendChild\(morningBlock\);\s*sec\.appendChild\(eveningBlock\);/);
  assert.equal(/appendChild\(isEveningLive|if \(isEveningLive\)/.test(js), false);
});

const item = (kid, id) => L.LISTS[kid].all.find((i) => i.id === id);
const label = (kid, id, school, act) => L.choreLabelForDay(kid, item(kid, id), { hasSchool: school, hasActivity: act });
/* [school + activity, school only, activity only, neither] */
const WANT = {
  ainsley: {
    "kc-ain-am3": ["Backpack + swim bag ready by door", "Backpack + water bottle ready by door", "Swim bag + water bottle ready by door", "Fill water bottle + tidy bedroom surfaces"],
    "kc-ain-pm1": ["Bags to garage cubby + hang wet swim gear", "Backpack to garage cubby + unpack lunchbox", "Hang wet swim gear + towel to laundry", "Shoes to garage cubby + lay out tomorrow's clothes"],
  },
  hayes: {
    "kc-hay-am4": ["Fill water bottle + pack snacks in backpack", "Fill water bottle + pack snacks in backpack", "Fill water bottle + tidy desk/nightstand", "Fill water bottle + tidy desk/nightstand"],
    "kc-hay-pm2": ["Backpack + basketball/sports bag to garage cubby", "Backpack + shoes to garage cubby", "Basketball/sports bag + shoes to garage cubby", "Shoes to garage cubby + 10-min living room pickup"],
  },
  harris: {
    "kc-har-am4": ["Fill water bottle + pack snacks in backpack", "Fill water bottle + pack snacks in backpack", "Fill water bottle + put away morning toys/books", "Fill water bottle + put away morning toys/books"],
    "kc-har-pm1": ["Backpack + soccer gear and shoes by door", "Backpack + shoes to garage cubby", "Soccer gear + shoes to garage cubby", "Shoes to garage cubby + put away living room toys"],
  },
};
const COMBOS = [[true, true], [true, false], [false, true], [false, false]];

for (const kid of Object.keys(WANT)) {
  test("day labels, all four combos, " + kid, () => {
    for (const id of Object.keys(WANT[kid])) COMBOS.forEach(([s, a], i) => assert.equal(label(kid, id, s, a), WANT[kid][id][i], id + " " + s + "/" + a));
    for (const it of L.LISTS[kid].all) if (!WANT[kid][it.id]) for (const [s, a] of COMBOS) assert.equal(label(kid, it.id, s, a), it.label, it.id);
  });
}

test("base labels and slot counts are untouched by the resolver", () => {
  assert.deepEqual(["ainsley", "hayes", "harris"].map((k) => L.SLOT_COUNTS[k]), [54, 67, 67]);
  for (const kid of Object.keys(WANT)) for (const id of Object.keys(WANT[kid])) assert.equal(item(kid, id).label, WANT[kid][id][0], id);
});

test("no feed: Monday to Friday is school, Saturday and Sunday are not, and there is no activity", () => {
  for (const k of ["ainsley", "hayes", "harris"]) {
    assert.deepEqual(L.choreDaySched(k, "2026-12-09", null, null, null), { hasSchool: true, hasActivity: false });
    assert.deepEqual(L.choreDaySched(k, "2026-12-12", null, null, null), { hasSchool: false, hasActivity: false });
    assert.deepEqual(L.choreDaySched(k, "2026-12-13", null, null, null), { hasSchool: false, hasActivity: false });
  }
});

const months = { days: { "2026-12-22": { withDan: true, items: [{ c: "ain", l: "Ainsley swim · 5:00 practice" },
  { c: "aware", l: "Ainsley + Hayes + Harris · No school (Winter Break)" }] } } };
test("Winter Break Tuesday: Ainsley is swim only, the boys are neither (her practice is not theirs)", () => {
  assert.deepEqual(L.choreDaySched("ainsley", "2026-12-22", months, null, null), { hasSchool: false, hasActivity: true });
  assert.deepEqual(L.choreDaySched("hayes", "2026-12-22", months, null, null), { hasSchool: false, hasActivity: false });
  assert.deepEqual(L.choreDaySched("harris", "2026-12-22", months, null, null), { hasSchool: false, hasActivity: false });
});

test("activity comes from that day's own events in cal-months, cal-live or kids-week", () => {
  const act = (kid, cm, cl, kw, d) => L.choreDaySched(kid, d || "2026-12-09", cm, cl, kw).hasActivity;
  const cm = (l, c) => ({ days: { "2026-12-09": { items: [{ c: c || "aware", l }] } } });
  assert.equal(act("hayes", cm("Hayes basketball practice", "hay")), true);
  assert.equal(act("harris", cm("Harris futsal")), true);
  assert.equal(act("harris", cm("Hayes soccer")), false);
  assert.equal(act("harris", cm("Harris · specials: PE")), false);
  assert.equal(act("hayes", cm("Hayes basketball practice CANCELLED")), false);
  assert.equal(act("harris", null, { upcomingLeaves: [{ summary: "Boys soccer", start: "2026-12-09T17:00:00-06:00" }] }), true);
  const kw = { kids: { ainsley: { today: [{ what: "Swim", startIso: "2026-12-09T22:25:00.000Z" }] } } };
  assert.equal(act("ainsley", null, null, kw), true);
  assert.equal(act("ainsley", null, null, kw, "2026-12-10"), false);
});
