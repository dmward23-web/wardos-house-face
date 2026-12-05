/* P1-F CHORELABEL1, P1-G WEEKORDER1, P1-H SPOTIFYBTN1, P1-I DANLAYOUT1, P1-J KIDJAR1. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
let cached = null;
function data() {
  if (cached) return cached;
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/p1fj.py")], { encoding: "utf8", timeout: 180000 });
  assert.equal(r.status, 0, (r.stderr || "").slice(-800) + (r.stdout || "").slice(-400));
  cached = JSON.parse(r.stdout.trim().split("\n").pop());
  return cached;
}

test("CHORELABEL1 chore names come from the feed", { skip: browser ? false : "SKIP no playwright", timeout: 180000 }, () => {
  const o = data();
  for (const route of ["sheet-chores", "kid-hayes"]) {
    const labels = o.labels[route];
    assert.ok(labels.includes("Empty the dishwasher"), route + " " + JSON.stringify(labels).slice(0, 300));
    for (const label of labels) assert.ok(label !== "Empty" && label !== "Gear", route + " " + label);
  }
});

test("WEEKORDER1 chore pills follow the date", { skip: browser ? false : "SKIP no playwright", timeout: 180000 }, () => {
  const o = data();
  assert.ok(o.order.am.length >= 1, JSON.stringify(o.order.am));
  for (const row of o.order.am.concat(o.order.pm)) {
    const sorted = row.slice().sort();
    assert.deepEqual(row, sorted, JSON.stringify(row));
  }
  assert.equal(o.order.am[0][0], "2026-11-28", JSON.stringify(o.order.am[0]));
});

test("SPOTIFYBTN1 the Spotify link clears the gold", { skip: browser ? false : "SKIP no playwright", timeout: 180000 }, () => {
  const o = data();
  assert.ok(o.spotify.ratio >= 4.5, JSON.stringify(o.spotify));
});

test("DANLAYOUT1 an empty week and a long title stay in the card", { skip: browser ? false : "SKIP no playwright", timeout: 180000 }, () => {
  const o = data();
  for (const key of ["empty", "stress"]) {
    const row = o[key];
    assert.equal(row.clip, false, key + " " + JSON.stringify(row));
    assert.equal(row.foot, true, key + " footer " + JSON.stringify(row));
    assert.equal(row.days.length, 7, key + " " + JSON.stringify(row.days));
    const tops = row.days.map((d) => d.top);
    const isos = row.days.map((d) => d.iso);
    assert.deepEqual(tops, tops.slice().sort((a, b) => a - b), JSON.stringify(row.days));
    assert.deepEqual(isos, isos.slice().sort(), JSON.stringify(isos));
  }
});

test("KIDJAR1 the wall jar has no typing control", { skip: browser ? false : "SKIP no playwright", timeout: 180000 }, () => {
  const o = data();
  for (const route of ["kid-hayes", "kid-harris"]) {
    const jar = o.jars[route];
    assert.equal(jar.stage, "1", route + " " + JSON.stringify(jar));
    assert.deepEqual(jar.plus, [], route + " " + JSON.stringify(jar));
    assert.match(jar.cue, /Fills on Friday/);
  }
});
