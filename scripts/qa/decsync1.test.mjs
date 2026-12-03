/* DECSYNC1 · December noon and 9pm must change the cover, the kid tiles, the hub window and the phase.
   November 30 must keep doing the same. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";

function changed(a, b, key) {
  return JSON.stringify(a[key]) !== JSON.stringify(b[key]);
}

test("DECSYNC1 December noon and 9pm flip the cover, tiles, window and phase", { skip: browser ? false : "SKIP no playwright" }, () => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/decsync1.py")], { encoding: "utf8", timeout: 120000 });
  assert.equal(r.status, 0, (r.stderr || "").slice(-600) + (r.stdout || "").slice(-400));
  const o = JSON.parse(r.stdout.trim().split("\n").pop());
  for (const name of ["decNoon", "decNight", "novNoon", "novNight"]) {
    assert.ok(o[name] && o[name].rgb, name + " has no cover pixel " + JSON.stringify(o[name]));
    assert.ok(o[name].scene, name + " data-scene-phase");
    assert.ok(o[name].nov, name + " data-nov-phase");
    assert.equal(o[name].scene, o[name].nov, name + " phase attributes disagree");
  }
  assert.equal(o.decNoon.scene, "morning", JSON.stringify(o.decNoon));
  assert.equal(o.decNight.scene, "night", JSON.stringify(o.decNight));
  assert.notDeepEqual(o.decNoon.rgb, o.decNight.rgb, "December cover pixel did not change");
  assert.ok(changed(o.decNoon, o.decNight, "tiles"), "December kid tiles did not change " + JSON.stringify(o.decNoon.tiles));
  assert.notEqual(o.decNoon.window, o.decNight.window, "December hub window did not change");
  /* DECSYNC1 re-point (Atlas ruling A, Dec 3): December uses Prism's shipped set, frost by day and night after dark. */
  assert.match(o.decNoon.window, /december\/hub\/hub-window-frost-/);
  assert.match(o.decNight.window, /december\/hub\/hub-window-night-/);
  assert.match(o.decNoon.bg, /bg-wall-dec-morning/);
  assert.match(o.decNight.bg, /bg-wall-dec-night/);
  /* Prism's December set: only Harris has a night tile; Ainsley, Hayes and Dad keep one tile until their frost cuts ship after launch. */
  assert.match(o.decNoon.tiles[2], /december\/hub\/kidtile-harris-438x420/);
  assert.match(o.decNight.tiles[2], /december\/hub\/kidtile-harris-night-438x420/);
  for (const i of [0, 1, 3]) {
    assert.match(o.decNoon.tiles[i], /december\/hub\/kidtile-(ainsley|hayes|dad)-438x420/, "December tile " + i);
    assert.equal(o.decNoon.tiles[i], o.decNight.tiles[i], "December tile " + i + " should not swap at night yet");
  }
  assert.equal(o.novNoon.scene, "morning");
  assert.equal(o.novNight.scene, "night");
  assert.notDeepEqual(o.novNoon.rgb, o.novNight.rgb, "November cover pixel did not change");
  assert.ok(changed(o.novNoon, o.novNight, "tiles"), "November kid tiles did not change");
  assert.notEqual(o.novNoon.window, o.novNight.window, "November hub window did not change");
});
