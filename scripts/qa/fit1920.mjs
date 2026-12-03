/* FIT1920PHONE · shared runner + assertions for the locked single 1920 canvas at phone sizes (Atlas ruling Dec 3 2026 on the
   Nov 9 lock: no phone hub layout; the whole 1920 canvas scales to fit). Used by coldname-h1 (COLDLOAD1 retarget) and
   sunhome-audit (#15 retarget). Playwright, so it runs on the box and in the cloud. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PY = process.env.WARDOS_PY || (spawnSync("python3", ["-c", "import playwright.sync_api"]).status === 0 ? "python3" : null);
export const FIT_SKIP = process.env.QA_NO_BROWSER === "1" ? "SKIP QA_NO_BROWSER=1" : (PY ? false : "needs python playwright");
let cache = null;
export function measureFit() {
  if (cache) return cache;
  const r = spawnSync(PY, [path.join(ROOT, "scripts/qa/fit1920_phone.py"), ROOT], { encoding: "utf8", timeout: 240000 });
  assert.equal(r.status, 0, (r.stderr || "").slice(-800));
  cache = JSON.parse(r.stdout.trim().split("\n").pop());
  return cache;
}
export function assertFits(m, wall, label) {
  const s = m.stage, [iw, ih] = m.inner, k = Math.min(iw / 1920, ih / 1080);
  assert.ok(s, label + ": stage present");
  assert.equal(s.w, 1920, label + ": canvas stays 1920 wide (no phone reflow)");
  assert.equal(s.h, 1080, label + ": canvas stays 1080 high");
  assert.ok(Math.abs(s.rw - 1920 * k) <= 1 && Math.abs(s.rh - 1080 * k) <= 1, `${label}: canvas scales to fit (${s.rw}x${s.rh}, want ${1920 * k}x${1080 * k})`);
  assert.ok(s.x >= -0.5 && s.y >= -0.5 && s.r <= iw + 0.5 && s.b <= ih + 0.5, `${label}: canvas inside the viewport ${JSON.stringify(s)}`);
  assert.ok(m.scroll[0] <= iw, `${label}: no horizontal scroll (${m.scroll[0]} > ${iw})`);
  assert.equal(m.micro.length, wall.micro.length, label + ": tile-micro words render as on the wall");
  for (const l of m.micro) assert.ok(l.x >= s.x - 1 && l.y >= s.y - 1 && l.r <= s.r + 1 && l.b <= s.b + 1, `${label}: tile-micro "${l.t}" inside the scaled canvas`);
  assert.ok(m.leaves.length >= 10, label + ": the canvas carries its words (" + m.leaves.length + ")");
  for (const l of m.leaves) assert.ok(l.x >= s.x - 1 && l.y >= s.y - 1 && l.r <= s.r + 1 && l.b <= s.b + 1, `${label}: "${l.t}" inside the scaled canvas`);
  assert.ok(m.leaves.filter((l) => l.clip).length <= wall.leaves.filter((l) => l.clip).length, label + ": nothing newly clipped");
}
