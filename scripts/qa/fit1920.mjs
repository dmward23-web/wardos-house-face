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
  /* D3 asserts (Atlas 1:19 PM Dec 3, Alfred pre-gate PR22 D3): absolute, not relative to the wall in the same build. */
  assert.ok(m.scroll[1] <= ih + 0.5, `${label}: no vertical scroll (${m.scroll[1]} > ${ih})`);
  for (const l of m.leaves) {
    const cx = (l.x - s.x) / k, cy = (l.y - s.y) / k, cr = (l.r - s.x) / k, cb = (l.b - s.y) / k;
    assert.ok(cx >= -1 && cy >= -1 && cr <= 1921 && cb <= 1081, `${label}: "${l.t}" inside the 1920x1080 canvas in canvas px [${cx},${cy},${cr},${cb}]`);
  }
  const clipped = m.leaves.filter((l) => l.clip).map((l) => l.t);
  assert.deepEqual(clipped, [], label + ": no clipped words (absolute) " + JSON.stringify(clipped));
  assert.equal(m.leaves.length, HUB_LEAVES, `${label}: the canvas carries exactly ${HUB_LEAVES} words on the fixed offline fixture (${m.leaves.length})`);
  assert.equal(wall.leaves.length, HUB_LEAVES, `wall: exactly ${HUB_LEAVES} words (${wall.leaves.length})`);
  /* WALLDECK1 r2: the count fell 30 -> 23 because the rulings removed words (layout switch chips, the big camera deck, header chips);
     the exact word list is pinned too, so a swapped or lost word is red even when the count holds (stricter than the count alone). */
  assert.deepEqual(wall.leaves.map((l) => l.t).sort(), [...HUB_WORDS].sort(), "wall: exactly the pinned hub words");
  assert.deepEqual(m.leaves.map((l) => l.t).sort(), [...HUB_WORDS].sort(), label + ": exactly the pinned hub words");
  /* Legibility floor: 14 px at the 1920 wall (scale 1). Phone text size is ruled out by the Nov 9 2026 single-1920 lock
     (purchased-hardware-lock.md, LOCKED IMAGE / LAYOUT SPEC: one 1920x1080 canvas, no phone variants); at 440 the canvas is
     drawn at about 0.23x, so phone text is small by design and is not floored here. */
  for (const l of wall.leaves) assert.ok(l.fs >= 14, `wall: "${l.t}" is ${l.fs}px, under the 14px floor at 1920`);
}
/* Fixed expected word count for sheet-index.html?pfOffline=1&spook=0&now=2026-12-04T07:30 (measured Dec 3 2026 on 0007 v2: 30).
   WALLDECK1 r2 (Dec 5 2026, Atlas rulings 1-3 + Dan 4:55 PM "The big ass Cameras can go away now with the camera tile"): 23, with the words pinned. */
export const HUB_WORDS = Object.freeze(["Calendar is taking a break", "Music offline", "Speaker", "Today", "Month", "Lights", "Cameras", "Chores", "Groceries",
  "Weekend", "Trips", "Ainsley", "Hayes", "Harris", "Dad", "Fri \u00b7 7:30 AM", "The Wards", "Outdoor", "\u2014\u00b0", "offline", "Indoor", "\u2014\u00b0", "offline"]);
export const HUB_LEAVES = 23;
