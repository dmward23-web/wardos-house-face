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

/* LANEBUDGET1 (0011, Alfred 0010 #3) · the crawl lanes get >= 420 s, and a lane killed by its spawn cap says "timed out",
   the signal and the last inner error line instead of a bare "exit 1; ran no test". */
test("LANEBUDGET1 RED control: a real inner run killed by the spawn cap reads timed out + signal + last inner error", async () => {
  const { runLane, CRAWL_LANE_MS } = await import("./crawl-lane.mjs");
  assert.ok(CRAWL_LANE_MS >= 420000, "crawl lane budget " + CRAWL_LANE_MS);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lanebudget-"));
  fs.mkdirSync(path.join(dir, "q"));
  fs.writeFileSync(path.join(dir, "q", "hang.test.mjs"), 'import test from "node:test";\ntest("hang", () => { console.log("error: inner page sheet-qa goto timed out"); const t = Date.now(); while (Date.now() - t < 60000) {} });\n');
  const r = runLane({ root: dir, file: "q/hang.test.mjs", pattern: "hang", size: 1, innerTimeoutMs: 1000, crawl: false });
  fs.rmSync(dir, { recursive: true, force: true });
  const g = laneGuard({ tag: "hang", ...r });
  assert.ok(r.timedOut, "spawn cap seen as a timeout " + JSON.stringify({ status: r.status, signal: r.signal, ms: r.ms }));
  assert.match(g, /timed out after \d+ ms/);
  /* node --test traps the cap's SIGTERM and exits 1 itself, so the kill shows as "exit 1" or "signal SIG…" */
  assert.match(g, /signal SIG[A-Z]+|exit 1/);
  assert.match(laneGuard({ tag: "t", status: null, signal: "SIGTERM", timedOut: true, stdout: "", ms: 421000, pages: 0 }), /signal SIGTERM; timed out after 421000 ms/);
  assert.match(g, /last inner error: inner page sheet-qa goto timed out/);
  assert.equal(laneGuard({ tag: "t", status: 0, stdout: OK + "error: not a failure\n", ms: 130000, pages: 17 }), "", "an error: line alone does not fail a green lane");
});

test("LANEBUDGET1 static: the 440, 1280 and 1920 crawl lanes run on CRAWL_LANE_MS (no 220 s budget left)", () => {
  for (const f of ["daypkg1v2j-crawl-440.test.mjs", "daypkg1v2j-crawl-1280.test.mjs", "daypkg1v2j-crawl-1920.test.mjs"]) {
    const t = fs.readFileSync(path.join(HERE, f), "utf8");
    assert.ok(/innerTimeoutMs: CRAWL_LANE_MS/.test(t) && /timeout: CRAWL_LANE_MS \+ 40000/.test(t), f + " uses CRAWL_LANE_MS");
    assert.ok(!/220000|260000/.test(t), f + " has no 220 s budget");
  }
});

/* GOTO2 (0011, Alfred 0010 #2) · the crawl's goto helper, lifted out of daypkg1v2j_crawl.py and run against fake pages:
   one goto timeout is retried and logged as a flake; the same page timing out twice raises; a non-timeout error raises
   at once; a late load event is logged, not failed; no goto in the crawl waits for the full load event any more. */
test("GOTO2: one timeout retries, two raise, other errors raise at once, late load is logged; no load-event goto left", () => {
  const src = fs.readFileSync(path.join(HERE, "daypkg1v2j_crawl.py"), "utf8");
  assert.ok(!/wait_until="load"/.test(src), "a goto still waits for the load event");
  assert.equal((src.match(/\bgoto2\(/g) || []).length, 5, "def + 4 call sites (facestrip, crawl, authprobe, control)");
  assert.equal((src.match(/\.goto\(/g) || []).length, 1, "the only raw goto is inside goto2");
  const m = src.match(/GOTO_FLAKES = \[\]\ndef goto2[\s\S]*?\n            if attempt == 2: raise\n/);
  assert.ok(m, "goto2 found");
  const py = m[0] + `
import json
class TimeoutError_(Exception): pass
TimeoutError_.__name__ = "TimeoutError"
class P:
    def __init__(s, plan, late=False): s.plan = list(plan); s.n = 0; s.late = late
    def goto(s, url, wait_until=None, timeout=None):
        assert wait_until == "domcontentloaded"; s.n += 1
        k = s.plan.pop(0)
        if k == "t": raise TimeoutError_("Timeout 60000ms exceeded")
        if k == "x": raise RuntimeError("net::ERR_ABORTED")
    def wait_for_load_state(s, st, timeout=None):
        if s.late: raise TimeoutError_("Timeout 20000ms exceeded")
res = {}
p = P(["t", "ok"]); goto2(p, "u", "a"); res["once"] = [p.n, list(GOTO_FLAKES)]
del GOTO_FLAKES[:]
p = P(["t", "t"])
try: goto2(p, "u", "b"); res["twice"] = "no raise"
except Exception as e: res["twice"] = [p.n, type(e).__name__, list(GOTO_FLAKES)]
del GOTO_FLAKES[:]
p = P(["x", "ok"])
try: goto2(p, "u", "c"); res["other"] = "no raise"
except Exception as e: res["other"] = [p.n, type(e).__name__]
p = P(["ok"], late=True); goto2(p, "u", "d"); res["late"] = [p.n, list(GOTO_FLAKES)]
print(json.dumps(res))
`;
  const r = spawnSync("python3", ["-c", py], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout.trim());
  assert.deepEqual(o.once, [2, [["a", "goto-timeout", 1]]]);
  assert.deepEqual(o.twice, [2, "TimeoutError", [["b", "goto-timeout", 1], ["b", "goto-timeout", 2]]]);
  assert.deepEqual(o.other, [1, "RuntimeError"]);
  assert.deepEqual(o.late, [1, [["d", "load-late", 1]]]);
});
