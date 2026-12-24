/* JESSYNEXT1 · contractor CLASS (marker or trade word, never a person's name) never leads cal-live Next Up
   (boardStrip / nextLeave); contractor rows stay in upcomingLeaves. Neutral fixtures, clock-relative.
   Can fail: point JESSYNEXT1_GEN at a generator without the filter (pre-fix 577b1869) and cases 1-4 fail. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GEN = process.env.JESSYNEXT1_GEN || path.join(HERE, "..", "cal-from-events.mjs");
const iso = (ms) => new Date(ms).toISOString();
const ev = (id, summary, startMs, hours, extra = {}) => ({
  id, summary, status: "confirmed", eventType: "default",
  start: { dateTime: iso(startMs) }, end: { dateTime: iso(startMs + hours * 3600e3) }, ...extra,
});
function run(events) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jessynext1-"));
  try {
    const evp = path.join(dir, "events.json"), out = path.join(dir, "cal-live.json");
    fs.writeFileSync(evp, JSON.stringify({ events }));
    execFileSync(process.execPath, [GEN, "--events", evp, "--out", out], { stdio: "pipe" });
    return JSON.parse(fs.readFileSync(out, "utf8"));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const H = 3600e3, now = Date.now();
const placeOf = (cal) => String((cal.boardStrip || {}).place || "");

test("1 · a real future Jessy house-projects block is the earliest leave: Next Up is the next non-contractor event", () => {
  const cal = run([
    ev("jn1-a", "Jessy \u2014 house projects", now + 2 * H, 3),
    ev("jn1-b", "Hardware store run", now + 6 * H, 1),
  ]);
  assert.equal(cal.nextLeave && cal.nextLeave.id, "jn1-b");
  assert.doesNotMatch(placeOf(cal), /jessy|house\s*project/i, placeOf(cal));
  assert.ok(cal.upcomingLeaves.some((r) => r.id === "jn1-a"), "contractor row must stay in upcomingLeaves");
});

test("2 · no name involved: trade words in the title are the class (plumber, lawn mow, handyman)", () => {
  const cal = run([
    ev("jn1-c", "Plumber visit \u00b7 kitchen sink", now + 1 * H, 1),
    ev("jn1-d", "Lawn mow", now + 1.5 * H, 1),
    ev("jn1-e", "Handyman \u00b7 garage shelves", now + 2 * H, 1),
    ev("jn1-f", "Hardware store run", now + 5 * H, 1),
  ]);
  assert.equal(cal.nextLeave && cal.nextLeave.id, "jn1-f");
});

test("3 · explicit marker: #contractor in the notes, or extendedProperties wardosClass=contractor", () => {
  const cal = run([
    ev("jn1-g", "Garage shelves", now + 1 * H, 2, { description: "Crew arrives at nine. #contractor" }),
    ev("jn1-h", "Basement walls", now + 2 * H, 2, { extendedProperties: { private: { wardosClass: "contractor" } } }),
    ev("jn1-i", "Hardware store run", now + 5 * H, 1),
  ]);
  assert.equal(cal.nextLeave && cal.nextLeave.id, "jn1-i");
});

test("4 · only contractor rows ahead: Next Up names none of them", () => {
  const cal = run([ev("jn1-j", "Jessy \u2014 house projects", now + 3 * H, 3)]);
  assert.ok(!cal.nextLeave || cal.nextLeave.id !== "jn1-j", JSON.stringify(cal.nextLeave));
  assert.doesNotMatch(placeOf(cal), /jessy|house\s*project/i);
  assert.equal(cal.status, "live");
});

test("6 · MUST-KEEP: a kid title with a trade word stays Next Up (Hayes gingerbread house project due)", () => {
  const cal = run([
    ev("jn1-k", "Jessy \u2014 house projects", now + 1 * H, 3),
    ev("jn1-l", "Hayes \u2014 gingerbread house project due", now + 2 * H, 1),
    ev("jn1-m", "Hardware store run", now + 6 * H, 1),
  ]);
  assert.equal(cal.nextLeave && cal.nextLeave.id, "jn1-l", JSON.stringify(cal.nextLeave && cal.nextLeave.summary));
  assert.match(placeOf(cal), /gingerbread/i);
});

test("5 · family events are not contractor class (no false positives)", async () => {
  const { isContractorWork } = await import(pathToFileURL(GEN).href);
  assert.equal(typeof isContractorWork, "function", "generator must export isContractorWork");
  for (const s of ["Hayes basketball \u00b7 away", "Ainsley painting class", "Dan \u00b7 Costco run", "Lawrence trip", "Install day at school", "Kids \u2014 drop-off", "Hayes \u2014 gingerbread house project due", "Harris \u2014 lawn games at recess", "Ainsley \u2014 home project poster"]) {
    assert.equal(isContractorWork({ summary: s }), false, s);
  }
  for (const s of ["House projects", "Electrician \u00b7 panel", "HVAC tune-up", "House cleaning", "Pest control"]) {
    assert.equal(isContractorWork({ summary: s }), true, s);
  }
});

test("7 · CALFILTER1 IL-162: leaf removal / landscaping / yard work / lawn care / lawn service are contractor class", async () => {
  const { isContractorWork } = await import(pathToFileURL(GEN).href);
  for (const s of ["Leaf removal - K&K Green Grass via LawnStarter", "Leaf removal - K&K Green Grass via LawnStarter (Tue Dec 22)", "Landscaping crew",
    "Yard work", "Lawn care", "Lawn service", "Leaf-removal crew", "LawnStarter visit"]) {
    assert.equal(isContractorWork({ summary: s }), true, s);
  }
});

test("8 · CALFILTER1 IL-162: word boundaries keep Lawrence (and family events) out of the contractor class", async () => {
  const { isContractorWork } = await import(pathToFileURL(GEN).href);
  for (const s of ["Lawrence", "Lawrence soccer game", "Trip to Lawrence", "Lawrenceville trip", "Lawnstartery club", "Landscapington fair", "Yard sale", "Hayes basketball · away", "Ainsley painting class"]) {
    assert.equal(isContractorWork({ summary: s }), false, s);
  }
});

test("9 · CALFILTER1 IL-162: a leaf-removal row never leads cal-live Next Up but stays in upcomingLeaves", () => {
  const cal = run([
    ev("jn1-n", "Leaf removal - K&K Green Grass via LawnStarter", now + 1 * H, 1),
    ev("jn1-o", "Landscaping crew", now + 2 * H, 1),
    ev("jn1-p", "Hardware store run", now + 5 * H, 1),
  ]);
  assert.equal(cal.nextLeave && cal.nextLeave.id, "jn1-p", JSON.stringify(cal.nextLeave && cal.nextLeave.summary));
  assert.ok(cal.upcomingLeaves.some((r) => r.id === "jn1-n"), "contractor row must stay in upcomingLeaves");
});
