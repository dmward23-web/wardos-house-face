/* DAYPKG1 v2j · the ADULTCUT2 outbound sign-in RED control on the 1920 wall lane (CRAWL1920, 0009), in its own file so the suite's 240s file cap
   covers one viewport. The assertions live in daypkg1v2j-crawl.test.mjs; this file only selects the size. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";

test("DAYPKG1 v2j ADULTCUT2 RED control @1920 lane", browser ? { timeout: 230000 } : { skip: "SKIP no playwright (QA_NO_BROWSER)" }, () => {
  const r = spawnSync(process.execPath, ["--test", "--test-timeout=220000", "--test-name-pattern=ADULTCUT2 RED control @1920", path.join(ROOT, "scripts/qa/daypkg1v2j-crawl.test.mjs")], {
    encoding: "utf8",
    timeout: 210000,
    /* NODE_TEST_CONTEXT dropped: inherited from the outer runner it makes the inner node --test report to a parent that is not listening, so nothing runs and status is 0 */
    env: (({ NODE_TEST_CONTEXT, ...e }) => ({ ...e, CRAWL_ONLY: "1920" }))(process.env)
  });
  assert.equal(r.status, 0, "1920 lane\n" + String(r.stdout).slice(-800) + String(r.stderr).slice(-400));
  /* a lane that skipped or matched nothing is not a pass (a test only counts if it can fail) */
  assert.match(String(r.stdout), /(ℹ|#) pass [1-9]/, "1920 lane ran no test\n" + String(r.stdout).slice(-400));
  assert.match(String(r.stdout), /(ℹ|#) skipped 0/, "1920 lane skipped\n" + String(r.stdout).slice(-400));
});
