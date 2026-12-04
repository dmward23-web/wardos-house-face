/* LANEGUARD1 (0010, Alfred 0009 P1 / Atlas F1) · one runner for the per-viewport crawl lanes (440, 1280, 1920) and the
   ADULTCUT2 1920 RED control lane. The 0009 gate showed the 440 and 1280 wrappers passing in 0-1 s: they inherited
   NODE_TEST_CONTEXT from the outer runner, so the inner `node --test` reported to a parent that was not listening, ran
   nothing and exited 0. Every lane now (1) drops NODE_TEST_CONTEXT, (2) must report pass >= 1 and skipped 0, and (3) must
   take at least LANE_MIN_MS and, for crawl lanes, write a crawl table with at least one page. A lane that finishes under
   5 s or crawls 0 pages is RED, never green. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

export const LANE_MIN_MS = 5000;

/* the guard on its own, so a test can prove it goes red (crawl-lane.test.mjs) */
export function laneGuard({ tag, status, stdout, ms, pages }) {
  const out = String(stdout || "");
  const fails = [];
  if (status !== 0) fails.push("exit " + status);
  if (!/(ℹ|#) pass [1-9]/.test(out)) fails.push("ran no test");
  if (!/(ℹ|#) skipped 0\b/.test(out)) fails.push("skipped a test");
  if (!(ms >= LANE_MIN_MS)) fails.push("finished in " + ms + " ms (< " + LANE_MIN_MS + " ms: the inner run did not run)");
  if (pages !== undefined && !(pages > 0)) fails.push("crawled " + pages + " pages");
  return fails.length ? tag + " lane RED: " + fails.join("; ") + "\n" + out.slice(-800) : "";
}

/* the env a lane hands its inner run: NODE_TEST_CONTEXT is dropped (LANEGUARD1) */
export function laneEnv(extra) {
  const { NODE_TEST_CONTEXT, ...e } = process.env;
  return { ...e, ...extra };
}

export function runLane({ root, file, pattern, size, innerTimeoutMs, crawl }) {
  const dir = crawl ? fs.mkdtempSync(path.join(os.tmpdir(), "crawl-lane-")) : null;
  const t0 = Date.now();
  const r = spawnSync(process.execPath, ["--test", "--test-timeout=" + innerTimeoutMs, "--test-name-pattern=" + pattern, path.join(root, file)], {
    encoding: "utf8",
    timeout: innerTimeoutMs + 20000,
    env: laneEnv({ CRAWL_ONLY: String(size), ...(dir ? { V2J_CRAWL_OUT_DIR: dir } : {}) })
  });
  const ms = Date.now() - t0;
  let pages;
  if (crawl) {
    try { pages = Object.keys(JSON.parse(fs.readFileSync(path.join(dir, "crawl-" + size + ".json"), "utf8")).pages || {}).length; } catch (e) { pages = 0; }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
  }
  return { status: r.status, signal: r.signal, stdout: String(r.stdout) + String(r.stderr).slice(-400), ms, pages };
}
