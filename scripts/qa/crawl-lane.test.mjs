/* LANEGUARD1 (0010, Alfred 0009 P1 / Atlas F1) · the crawl lane guard can fail.
   RED controls: the exact 0009 failure (an inner node --test that inherits NODE_TEST_CONTEXT runs nothing and exits 0 in
   about a second) and a lane that crawled 0 pages both come back RED; a real-looking lane comes back clean. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { laneGuard, laneEnv, LANE_MIN_MS } from "./crawl-lane.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OK = "ℹ tests 1\nℹ pass 1\nℹ fail 0\nℹ skipped 0\n";

test("LANEGUARD1: a clean lane passes the guard", () => {
  assert.equal(LANE_MIN_MS, 5000);
  assert.equal(laneGuard({ tag: "t", status: 0, stdout: OK, ms: 130000, pages: 17 }), "");
});

test("LANEGUARD1 RED: under 5 s, 0 pages, no pass, a skip or a bad exit each fail the lane", () => {
  assert.match(laneGuard({ tag: "t", status: 0, stdout: OK, ms: 900, pages: 17 }), /finished in 900 ms/);
  assert.match(laneGuard({ tag: "t", status: 0, stdout: OK, ms: 130000, pages: 0 }), /crawled 0 pages/);
  assert.match(laneGuard({ tag: "t", status: 0, stdout: "ℹ pass 0\nℹ skipped 0\n", ms: 130000, pages: 17 }), /ran no test/);
  assert.match(laneGuard({ tag: "t", status: 0, stdout: "ℹ pass 1\nℹ skipped 1\n", ms: 130000, pages: 17 }), /skipped a test/);
  assert.match(laneGuard({ tag: "t", status: 1, stdout: OK, ms: 130000, pages: 17 }), /exit 1/);
});

test("LANEGUARD1 RED control: an inner node --test that inherits NODE_TEST_CONTEXT (the 0009 bug) is caught by the guard", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "laneguard-"));
  const f = path.join(dir, "slow.test.mjs");
  fs.writeFileSync(f, 'import test from "node:test";\ntest("slow", () => { const t = Date.now(); while (Date.now() - t < 6000) {} });\n');
  const run = (env) => { const t0 = Date.now(); const r = spawnSync(process.execPath, ["--test", f], { encoding: "utf8", timeout: 60000, env }); return { status: r.status, stdout: String(r.stdout), ms: Date.now() - t0 }; };
  const leaked = run({ ...process.env, NODE_TEST_CONTEXT: "child-v8" });
  const fixed = run(laneEnv({}));
  fs.rmSync(dir, { recursive: true, force: true });
  assert.notEqual(laneGuard({ tag: "leak", ...leaked }), "", "the leaked inner run is RED: " + JSON.stringify(leaked).slice(0, 300));
  assert.equal(laneGuard({ tag: "fixed", ...fixed }), "", "the same run without NODE_TEST_CONTEXT is green");
});

test("LANEGUARD1 static: every crawl lane and the ADULTCUT2 lane run through runLane + laneGuard, none hands process.env on", () => {
  for (const f of ["daypkg1v2j-crawl-440.test.mjs", "daypkg1v2j-crawl-1280.test.mjs", "daypkg1v2j-crawl-1920.test.mjs", "daypkg1v2j-adultcut2-1920.test.mjs"]) {
    const t = fs.readFileSync(path.join(HERE, f), "utf8");
    assert.ok(/runLane\(/.test(t) && /laneGuard\(/.test(t), f + " uses the guarded runner");
    assert.ok(!/\.\.\.process\.env/.test(t) && !/env:\s*process\.env/.test(t), f + " hands no raw process.env to the inner run");
  }
  assert.ok(/const \{ NODE_TEST_CONTEXT, \.\.\.e \} = process\.env/.test(fs.readFileSync(path.join(HERE, "crawl-lane.mjs"), "utf8")), "laneEnv drops NODE_TEST_CONTEXT");
});
