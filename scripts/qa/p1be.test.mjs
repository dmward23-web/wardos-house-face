/* P1-B PASTSTRIP1, P1-C ALLDONE1, P1-D DAYBLANK1, P1-E OFFBANNER1. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";

function load() {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/p1be.py")], { encoding: "utf8", timeout: 180000 });
  assert.equal(r.status, 0, (r.stderr || "").slice(-700) + (r.stdout || "").slice(-400));
  return JSON.parse(r.stdout.trim().split("\n").pop());
}
let cached = null;
function data() {
  if (!cached) cached = load();
  return cached;
}

test("PASTSTRIP1 a 3:00 pickup is gone at 3:30 and present at 7:30", { skip: browser ? false : "SKIP no playwright", timeout: 180000 }, () => {
  const o = data();
  const late = [o.pastLate.hero].concat(o.pastLate.ahead).join(" ");
  assert.doesNotMatch(late, /School pickup/, "past pickup still on the board " + late);
  assert.doesNotMatch(o.pastLate.hero, /3:00 PM[\s\S]*NEXT|NEXT[\s\S]*3:00 PM/, "NEXT chip on the 3:00 pickup " + JSON.stringify(o.pastLate));
  assert.match(o.pastEarly, /School pickup/);
});

test("ALLDONE1 kid tiles name the next thing, never All done", { skip: browser ? false : "SKIP no playwright", timeout: 180000 }, () => {
  const o = data();
  for (const tile of o.tiles) {
    assert.ok(tile.time, tile.id + " has no time " + JSON.stringify(tile));
    assert.ok(tile.title && tile.title !== "All done", tile.id + " " + JSON.stringify(tile));
  }
  for (const title of o.empty) assert.notEqual(title, "All done", JSON.stringify(o.empty));
});

test("DAYBLANK1 the Day card keeps a stop instead of the word Today", { skip: browser ? false : "SKIP no playwright", timeout: 180000 }, () => {
  const o = data();
  for (const key of ["day1530", "day2030"]) {
    assert.doesNotMatch(o[key], /\bToday\b/, key + " " + o[key]);
    assert.match(o[key], /\d:\d{2}|Nothing next/, key + " " + o[key]); /* DAYEMPTY1: same strength, new empty wording */
    assert.doesNotMatch(o[key], /Clear tonight/, key + " " + o[key]);
  }
  assert.match(o.day1530, /Pizza|6:21|5:30/, o.day1530);
});

test("OFFBANNER1 the offline line covers no control", { skip: browser ? false : "SKIP no playwright", timeout: 180000 }, () => {
  const o = data();
  assert.equal(o.offline.shown, true, JSON.stringify(o.offline));
  assert.match(o.offline.text, /Calendar is taking a break/);
  assert.equal(o.offline.cover, 0, JSON.stringify(o.offline));
});
