import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { ROOT, PY, clockTest } from "./emerg2-clock-helper.mjs";

test("EMERG2 r8d clock matrix wall: 12 clock cases, 3 kids, 1920x1080 = 36", () => {
  clockTest(["--matrix", "--sizes", "1920x1080"], ["1920x1080"]);
});

test("EMERG2 r8d Friday mutant: removing the week-ahead phone fix goes RED on all 3 kids at 360/390/430/480", () => {
  const r = spawnSync(PY, [path.join(ROOT, "scripts/qa/emerg2_friday_cue_mutant.py"), ROOT], {
    cwd: ROOT, encoding: "utf8", timeout: 400000, maxBuffer: 16 * 1024 * 1024,
  });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  assert.equal(r.status, 0, "Friday mutant failed");
  assert.match(r.stdout || "", /EMERG2R8D_FRIDAY_MUTANT_RED_OK 12\/12/);
});
