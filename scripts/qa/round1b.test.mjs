/* ROUND1B · Round 1A C1–C2 follow-ups (Alfred Round 1A r1 PASS 008e6289, Atlas 2:57 PM Dec 17 2026).
   IL-154: possTidy runs only on a string the scrub (faceText) changed, and keeps newlines.
   IL-155: no test reads an inherited old-scratch (wright-scratch, not wright-scratch2) path.
   Run: node --test scripts/qa/round1b.test.mjs */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

function bootLaw(src) {
  const ctx = { Intl, Date, document: { readyState: "complete", write() {}, documentElement: { getAttribute() { return null; }, setAttribute() {} } } };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("house-event-display.js"), ctx);
  vm.runInContext(src || read("house-face-law.js"), ctx);
  return ctx.HouseFaceLaw;
}

/* IL-154 option (c) (Atlas 3:30 PM Dec 17): possTidy reads horizontal whitespace only (newlines kept), and only the end-of-string
   to / for / at trim is gated on faceText changing the string; the IL-061 orphan-prep and paren tidies stay as passed. */
test("IL-154 possTidy keeps newlines and still tidies horizontal space and orphan prepositions", () => {
  const L = bootLaw();
  for (const s of ["a\n\nb", "Notes:\n- bring water\n- shin guards", "Bring\ncleats", "Line one\n(home)"]) assert.equal(L.possTidy(s, "summary"), s, JSON.stringify(s));
  assert.equal(L.possTidy("Gym   (  home )", "summary"), "Gym (home)");
  assert.equal(L.possTidy("Qzmart delivery to (Northside)", "summary"), "Qzmart delivery (Northside)");
  assert.equal(L.possTidy("Qzbooks order for", "summary"), "Qzbooks order");
});

test("IL-154 RED: the r1 possTidy (\\s classes) folds a newline", () => {
  const src = read("house-face-law.js");
  const anchor = '.replace(/[^\\S\\n]{2,}/g, " ")';
  assert.equal(src.split(anchor).length, 2, "mutant anchor found once");
  const L = bootLaw(src.replace(anchor, '.replace(/\\s{2,}/g, " ")'));
  assert.notEqual(L.possTidy("a\n\nb", "summary"), "a\n\nb", "mutant folds the blank line");
});

test("IL-155: no qa test reads an inherited old-scratch path", () => {
  const dir = path.join(ROOT, "scripts/qa");
  const bad = fs.readdirSync(dir).filter((f) => /\.test\.mjs$/.test(f)).filter((f) => read("scripts/qa/" + f).includes("/workspace/" + "wright-scratch/"));
  assert.deepEqual(bad, []);
});

const walked = (L, obj) => L.cleanFeed("cal-live", { board: obj }).board;
const ENDS = ["Drive to", "Pack for", "Meet at"];

test("IL-154 (c) an unscrubbed title ending in to / for / at is not chewed (walk, member scrub, fetched-row label)", () => {
  const L = bootLaw();
  for (const s of ENDS) {
    assert.equal(L.faceText(s), s, "fixture is unscrubbed: " + s);
    const w = walked(L, { place: s, note: s });
    assert.equal(w.place, s, "walk kept: " + s + " -> " + JSON.stringify(w.place));
    assert.equal(w.note, s, "walk note kept: " + s);
    const row = L.cleanFeed("cal-live", { upcomingLeaves: [{ summary: s, start: "2026-12-04T14:00:00-06:00" }] }).upcomingLeaves[0];
    assert.equal(row.summary, s, "row kept: " + s + " -> " + JSON.stringify(row.summary));
  }
  /* the scrubbed form still loses its orphan end (IL-061 unchanged) */
  assert.equal(L.possTidy("Qzbooks order for", "summary", true), "Qzbooks order");
  assert.equal(L.possTidy("Drive to", "summary"), "Drive to".slice(0, 5), "default (no flag) = scrubbed behaviour");
  assert.equal(L.possTidy("Qzmart delivery to (Northside)", "summary", false), "Qzmart delivery (Northside)", "orphan prep before ( stays ungated");
});

test("IL-154 (c) RED: without the gate the unscrubbed end is trimmed", () => {
  const src = read("house-face-law.js");
  const anchor = "if (scrubbed !== false || !eosOwn) u = u.replace(EOS_PREP, \"\");";
  assert.equal(src.split(anchor).length, 2, "mutant anchor found once");
  const L = bootLaw(src.replace(anchor, "u = u.replace(EOS_PREP, \"\");"));
  const w = walked(L, { place: "Drive to" });
  assert.equal(w.place, "Drive", "mutant chews the unscrubbed end: " + JSON.stringify(w.place));
});
