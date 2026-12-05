/* DADFIT1 + ORBSTAGE1 (r15g, Dec 3) · two hub fit bugs the cloud's puppeteer run surfaced (H1P2D3 P2 Dad clip, H1P2D4 2560 hscroll),
   both already present at f37f7f9a. Real browser via Playwright (scripts/qa/dadfit_orb.py), so this runs on the box too.
   Can fail: revert the DADFIT1 rule and the 1920 Dad rows clip; revert ORBSTAGE1 and the orb lands past x=2560 (hscroll). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
let res = null;
const run = () => {
  if (res) return res;
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/dadfit_orb.py")], { encoding: "utf8", timeout: 240000 });
  assert.equal(p.status, 0, "dadfit_orb.py exit " + p.status + " " + String(p.stderr).slice(-600));
  res = JSON.parse(p.stdout.trim().split("\n").pop());
  return res;
};
test("DADFIT1 · source: the Dad stage grows upward when it carries rows, and the hub loads hub-compose.css at WORLD23", () => {
  const css = strip(read("hub-compose.css"));
  assert.match(css, /\.tile\.dan \[data-dad-stage\]:has\(\.kf-rows\)\s*\{[^}]*height:\s*auto !important;[^}]*max-height:\s*300px !important;/);
  assert.match(read("sheet-index.html"), /href="hub-compose\.css\?v=WORLD23"/);
});
test("ORBSTAGE1 · source: the orb maps viewport px into the transformed stage, and the hub loads house-ori-calm.js at WORLD23", () => {
  const js = strip(read("house-ori-calm.js"));
  assert.match(js, /getComputedStyle\(cb\)\.transform === "none"/);
  assert.match(js, /x = \(x - cr\.left\) \/ sc; y = \(y - cr\.top\) \/ sc;/);
  assert.match(read("sheet-index.html"), /src="house-ori-calm\.js\?v=HUBNOCAM1"/ /* HUBNOCAM1 · the Cameras button skips the veil */);
});
test("DADFIT1 browser · the worst-case Dad face (next leave + two rows) fits the Dad tile at 1920 and 2560, under the Dad label", SKIP, () => {
  const r = run();
  for (const k of ["1920x1080", "2560x1440"]) {
    assert.equal(r[k].injected, true, k + " Dad stage found");
    assert.deepEqual(r[k].bad, [], k + " " + JSON.stringify(r[k]));
  }
});
test("ORBSTAGE1 browser · no horizontal scroll and the calm orb stays inside the viewport at 1920 and 2560", SKIP, () => {
  const r = run();
  for (const k of ["1920x1080", "2560x1440"]) {
    const o = r[k];
    assert.ok(o.orb, k + " orb present");
    assert.ok(o.hscroll <= 1, k + " hscroll " + o.hscroll);
    assert.ok(o.orb[0] >= 0 && o.orb[2] <= o.vw && o.orb[1] >= 0 && o.orb[3] <= o.vh, k + " orb " + JSON.stringify(o.orb) + " in " + o.vw + "x" + o.vh);
  }
});
