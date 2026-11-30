/* STRIPCLIP1 · coming-up titles stay inside the row. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";

test("STRIPCLIP1 coming-up titles are not clipped by the row", { skip: browser ? false : "SKIP no playwright", timeout: 120000 }, () => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/stripclip1.py")], { encoding: "utf8", timeout: 110000 });
  assert.equal(r.status, 0, (r.stderr || "").slice(-500) + (r.stdout || "").slice(-300));
  const o = JSON.parse(r.stdout.trim().split("\n").pop());
  for (const feed of Object.keys(o)) {
    for (const route of Object.keys(o[feed])) {
      const rows = o[feed][route];
      assert.ok(rows.length >= 1, feed + " " + route + " has no coming-up title");
      const over = rows.filter((row) => row.over);
      assert.deepEqual(over, [], feed + " " + route + " clips " + JSON.stringify(over));
    }
  }
});
