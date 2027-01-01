import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PY = fs.existsSync("/workspace/pwenv/bin/python3") ? "/workspace/pwenv/bin/python3" : "python3";
const parts = (process.env.JANROLL1_PARTS || "").split(",");
test("janroll1 split render parts", () => {
  assert.ok(parts.length > 0 && parts.every((p) => /^[1-4]$/.test(p)), "JANROLL1_PARTS must list render parts");
  for (const p of parts) {
    const r = spawnSync(PY, [path.join(ROOT, "scripts/qa/janroll1_split.py"), "render", p], { encoding: "utf8", cwd: ROOT, timeout: 1150000 });
    assert.equal(r.status, 0, (r.stderr || "").slice(-2000) + String(r.error || ""));
  }
});
