import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PY = process.env.HOLD1_PY || "/workspace/pwenv/bin/python";

test("EMERG2 r7 phone kid strip geometry: 360/390/430 all 3 kids, no clip/overlap, privacy clean", () => {
  const args = [path.join(ROOT, "scripts/qa/emerg2_phone_strip.py"), "--root", ROOT];
  if (process.env.EMERG2R7_STRIP_OUTDIR) args.push("--outdir", process.env.EMERG2R7_STRIP_OUTDIR);
  if (process.env.EMERG2R7_STRIP_BASE) args.push("--base", process.env.EMERG2R7_STRIP_BASE);
  const r = spawnSync(PY, args, { cwd: ROOT, encoding: "utf8", timeout: 300000 });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  assert.equal(r.status, 0, "emerg2_phone_strip.py failed");
  assert.match(r.stdout || "", /PHONE_STRIP_PASS 0/);
});
