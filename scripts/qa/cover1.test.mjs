/* COVER1 · the Day switch must not cover a tile time or title. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";

test("COVER1 the Day switch stays off the tile text", { skip: browser ? false : "SKIP no playwright", timeout: 90000 }, () => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/cover1.py")], { encoding: "utf8", timeout: 80000 });
  assert.equal(r.status, 0, (r.stderr || "").slice(-500) + (r.stdout || "").slice(-300));
  const o = JSON.parse(r.stdout.trim().split("\n").pop());
  for (const size of ["1920x1080", "1280x800"]) {
    const row = o[size];
    assert.ok(row && !row.missing, size + " has no switch");
    assert.deepEqual(row.hits, [], size + " " + JSON.stringify(row));
  }
});
