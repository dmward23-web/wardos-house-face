import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PY = process.env.HOLD1_PY || "/workspace/pwenv/bin/python";

test("EMERG2 r8 phone all-pairs text overlap, short-label ellipsis, and scrollWidth: 360/390/430 all 3 kids", () => {
  const args = [path.join(ROOT, "scripts/qa/emerg2_phone_allpairs.py"), "--root", ROOT];
  if (process.env.EMERG2R8_ALLPAIRS_OUTDIR) args.push("--outdir", process.env.EMERG2R8_ALLPAIRS_OUTDIR);
  const r = spawnSync(PY, args, { cwd: ROOT, encoding: "utf8", timeout: 300000 });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  assert.equal(r.status, 0, "emerg2_phone_allpairs.py failed");
  assert.match(r.stdout || "", /PHONE_ALLPAIRS_PASS 0/);
});
