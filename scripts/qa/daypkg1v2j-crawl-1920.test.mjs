/* DAYPKG1 v2j · the 1920 viewport of the kid crawl, in its own file so the suite's file cap covers one viewport.
   The assertions live in daypkg1v2j-crawl.test.mjs; this file only selects the size. LANEGUARD1 (0010): the inner run
   drops NODE_TEST_CONTEXT and the lane is RED if it reports no pass, a skip, finishes under 5 s or crawls 0 pages. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runLane, laneGuard } from "./crawl-lane.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";

test("DAYPKG1 v2j browser crawl @1920 lane", browser ? { timeout: 260000 } : { skip: "SKIP no playwright (QA_NO_BROWSER)" }, () => {
  const r = runLane({ root: ROOT, file: "scripts/qa/daypkg1v2j-crawl.test.mjs", pattern: "browser crawl @1920", size: 1920, innerTimeoutMs: 220000, crawl: true });
  assert.equal(laneGuard({ tag: "1920 crawl", ...r }), "");
});
