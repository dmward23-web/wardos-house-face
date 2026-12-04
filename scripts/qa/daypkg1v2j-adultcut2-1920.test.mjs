/* DAYPKG1 v2j · the ADULTCUT2 outbound sign-in RED control on the 1920 wall lane (CRAWL1920, 0009), in its own file.
   The assertions live in daypkg1v2j-crawl.test.mjs; this file only selects the size.
   ADULTCUT2T (0010, Atlas F2 re-ruled): the control takes about 600 s solo (Alfred 0009), so the 210 s budget could only
   time out; the lane budget is now 840 s (Atlas floor 660 s), under the gate runner's 1200 s per-file cap.
   LANEGUARD1: the inner run drops NODE_TEST_CONTEXT and the lane is RED on no pass, a skip, or a run under 5 s. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runLane, laneGuard } from "./crawl-lane.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
export const ADULTCUT2_LANE_MS = 840000;

test("DAYPKG1 v2j ADULTCUT2 RED control @1920 lane", browser ? { timeout: ADULTCUT2_LANE_MS + 40000 } : { skip: "SKIP no playwright (QA_NO_BROWSER)" }, () => {
  const r = runLane({ root: ROOT, file: "scripts/qa/daypkg1v2j-crawl.test.mjs", pattern: "ADULTCUT2 RED control @1920", size: 1920, innerTimeoutMs: ADULTCUT2_LANE_MS, crawl: false });
  assert.equal(laneGuard({ tag: "ADULTCUT2 1920", ...r }), "");
});
