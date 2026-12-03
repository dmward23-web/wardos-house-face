/* IDLEONCE1 source (Dec 3): one house-home.js per page. Two copies armed two idle timers (r58 ERR_ABORTED). */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";

test("IDLEONCE1 source: every top-level page loads house-home.js exactly once", { skip: !browser && "no browser", timeout: 600000 }, () => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/idleonce1_src.py"), ROOT], { encoding: "utf8", timeout: 590000 });
  const line = (r.stdout || "").trim().split("\n").pop();
  const o = JSON.parse(line);
  assert.ok(o.pages >= 30, "crawl found too few pages " + line);
  assert.deepEqual(o.multi, {}, "pages with a duplicate or failed house-home load: " + line);
  assert.equal(o.ok, o.pages);
});
