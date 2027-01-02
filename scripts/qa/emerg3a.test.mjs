import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PY = process.env.HOLD1_PY || "/workspace/pwenv/bin/python";

test("EMERG3B regression audit: chores, Dad board, Hayes stacked #sec-days, Harris producer AM/PM, Chores cue, Back nav", () => {
  const r = spawnSync(PY, [path.join(ROOT, "scripts/qa/emerg3a_audit.py"), ROOT], {
    cwd: ROOT, encoding: "utf8", timeout: 300000, maxBuffer: 16 * 1024 * 1024,
  });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  assert.equal(r.status, 0, "EMERG3B regression audit failed");
  assert.match(r.stdout || "", /EMERG3B_AUDIT_PASS/);
});

test("EMERG3B planted-bug mutants: all 7 mutants go RED", () => {
  const r = spawnSync(PY, [path.join(ROOT, "scripts/qa/emerg3a_mutants.py"), ROOT], {
    cwd: ROOT, encoding: "utf8", timeout: 400000, maxBuffer: 16 * 1024 * 1024,
  });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  assert.equal(r.status, 0, "EMERG3B mutants failed");
  assert.match(r.stdout || "", /EMERG3B_MUTANTS_RED_OK 8\/8/);
});

import fs from "node:fs";
import os from "node:os";

test("EMERG3D kid-privacy mutant: daypkg1v2g goes RED if sheet-dan.html becomes reachable from a kid page", () => {
  const tmpBase = process.env.TMPDIR || os.tmpdir();
  const dir = fs.mkdtempSync(path.join(tmpBase, "e3d-mut-dan-"));
  try {
    for (const ent of fs.readdirSync(ROOT)) {
      if (ent === ".git" || ent === "scripts") continue;
      const src = path.join(ROOT, ent), dst = path.join(dir, ent);
      if (ent === "emerg1-back.js") {
        const body = fs.readFileSync(src, "utf8");
        const mutated = body.replace(
          'doc.documentElement.hasAttribute("data-dad-only")',
          'f === "sheet-dan.html"'
        );
        assert.notEqual(mutated, body, "mutant anchor must match emerg1-back.js");
        fs.writeFileSync(dst, mutated, "utf8");
      } else {
        fs.symlinkSync(src, dst);
      }
    }
    fs.mkdirSync(path.join(dir, "scripts", "qa"), { recursive: true });
    fs.copyFileSync(path.join(ROOT, "scripts/qa/daypkg1v2g.test.mjs"), path.join(dir, "scripts/qa/daypkg1v2g.test.mjs"));
    fs.symlinkSync(path.join(ROOT, "scripts/qa/fixtures"), path.join(dir, "scripts/qa/fixtures"));
    const env = Object.assign({}, process.env);
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, ["--test", "--test-name-pattern=P1-2: no Dad sheet", path.join(dir, "scripts/qa/daypkg1v2g.test.mjs")], {
      cwd: dir, env, encoding: "utf8", timeout: 60000,
    });
    assert.notEqual(r.status, 0, "daypkg1v2g must fail when sheet-dan.html is reachable; stdout=" + (r.stdout || "").slice(0, 400));
    assert.match((r.stdout || "") + (r.stderr || ""), /sheet-dan\.html reachable/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
