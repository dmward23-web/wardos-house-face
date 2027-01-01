import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const PY = process.env.HOLD1_PY || "/workspace/pwenv/bin/python";
const CASES = ["mon-day", "tue-day", "wed-day", "thu-day", "fri-day", "sat-day", "sun-day", "fri-eve", "fri-2359", "sat-0002", "jan1-1500", "away-day"];

export function clockTest(args, sizes) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "emerg2-clock-"));
  try {
    const r = spawnSync(PY, [path.join(ROOT, "scripts/qa/emerg2_phone_allpairs.py"), "--root", ROOT, "--outdir", out, ...args], {
      cwd: ROOT, encoding: "utf8", timeout: 1000000, maxBuffer: 32 * 1024 * 1024,
    });
    if (r.stdout) process.stdout.write(r.stdout);
    if (r.stderr) process.stderr.write(r.stderr);
    assert.equal(r.status, 0, "clock matrix failed");
    const got = JSON.parse(fs.readFileSync(path.join(out, "allpairs.json"), "utf8")).cases;
    const want = [];
    for (const c of CASES) for (const k of ["ainsley", "hayes", "harris"]) for (const s of sizes) want.push(c + "-" + k + "-" + s);
    assert.deepEqual(Object.keys(got).sort(), want.sort());
    for (const [key, d] of Object.entries(got)) {
      for (const f of ["hits", "ellipsis", "offscreen", "missing"]) assert.equal(d[f].length, 0, key + " " + f);
      assert.ok(d.scrollW <= d.vw && d.bodyScrollW <= d.vw, key + " scrollWidth");
      if (d.cuePlace) assert.equal(d.cuePlace.ok, true, key + " cue under header");
      if (key.startsWith("jan1-1500-")) {
        assert.ok(d.welcome, key + " welcome-home state missing");
        for (const f of ["hits", "ellipsis", "offscreen", "missing"]) assert.equal(d.welcome[f].length, 0, key + " welcome " + f);
      }
    }
    const line = "EMERG2R8D_CLOCK_MATRIX_PASS " + want.length + "/" + want.length + " (" + sizes.join(",") + ")\n";
    process.stdout.write(line);
    fs.writeSync(1, line);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
}
