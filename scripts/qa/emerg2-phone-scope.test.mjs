import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PY = process.env.HOLD1_PY || "/workspace/pwenv/bin/python";

test("EMERG2R8 phone mode is on for the three kid boards and off for every other changed page", () => {
  const r = spawnSync(PY, [path.join(ROOT, "scripts/qa/emerg2_phone_scope.py"), "--root", ROOT], { cwd: ROOT, encoding: "utf8", timeout: 300000 });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  assert.equal(r.status, 0, "emerg2_phone_scope.py failed");
  assert.match(r.stdout || "", /PHONE_SCOPE_PASS 0/);
});
