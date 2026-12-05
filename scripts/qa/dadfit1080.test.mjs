/* DADFIT1080 (0007 v2, Dec 3) · Atlas 1:19 PM ruling: at 1920x1080 the Dad page must fit with no scroll (the wall can't be
   scrolled) and the "This week" list must be fully visible. Real browser on the real Dec 4 fixture (scripts/qa/dadfit1080.py),
   day (12:00) and night (21:30) frozen clocks.
   Can fail: drop the DADFIT1080 block in sheet-dan.html and scrollHeight goes to 2796 with the week running to y=2541;
   drop only the world-bleed rule and scrollHeight is 1088.
   DADX0 / DADTYPE24 (0009, Alfred final-aa23 #4): no side scroll (drop the DADX0 rule and scrollWidth is 1928), every
   Dad-seat text >= 24 px (drop the DADTYPE24 rule and 74 labels and rows read 16 to 22 px), 7/7 week cards whole, 0 clipped text. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
let res = null;
const run = () => {
  if (res) return res;
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/dadfit1080.py")], { encoding: "utf8", timeout: 240000 });
  assert.equal(p.status, 0, "dadfit1080.py exit " + p.status + " " + String(p.stderr).slice(-600));
  res = JSON.parse(p.stdout.trim().split("\n").pop());
  return res;
};
test("DADFIT1080 · source: the 1920 wall Dad seat grid keeps the week in its own stretched row", () => {
  const html = strip(fs.readFileSync(path.join(ROOT, "sheet-dan.html"), "utf8"));
  assert.match(html, /grid-template-areas:\s*"title kids" "next hours" "line music" "week week" "foot foot" !important;/);
  assert.match(html, /\.ori-world \{ top: 0 !important; bottom: auto !important; height: 1080px !important; overflow: hidden !important; \}/);
});
for (const k of ["day", "night"]) {
  test(`DADFIT1080 browser · ${k}: page scrollHeight <= 1080, the full week (7 days) is on canvas, nothing cut or off canvas`, SKIP, () => {
    const r = run()[k];
    assert.deepEqual(r.errors, [], k + " page errors");
    assert.ok(r.scrollH <= 1080, k + " document scrollHeight " + r.scrollH);
    assert.ok(r.bodyScrollH <= 1080, k + " body scrollHeight " + r.bodyScrollH);
    assert.equal(r.weekShown, true, k + " This week shown");
    assert.equal(r.days, 7, k + " day cards " + r.days);
    assert.ok(r.rows >= 15, k + " week rows " + r.rows);
    assert.ok(r.week.t >= 0 && r.week.l >= 0 && r.week.r <= 1920 && r.week.b <= 1032, k + " week box " + JSON.stringify(r.week));
    assert.deepEqual(r.cut, [], k + " cut " + JSON.stringify(r.cut.slice(0, 5)));
    assert.equal(r.scrollW, r.clientW, k + " document scrollWidth " + r.scrollW + " vs clientWidth " + r.clientW);
    assert.ok(r.bodyScrollW <= 1920, k + " body scrollWidth " + r.bodyScrollW);
    assert.equal(r.nSmall, 0, k + " Dad text under 24 px " + JSON.stringify(r.small));
    assert.equal(r.dayWhole, 7, k + " whole week cards " + r.dayWhole + "/7");
    assert.equal(r.nClipped, 0, k + " clipped text " + JSON.stringify(r.clipped));
    assert.equal(r.nOffText, 0, k + " off-canvas text " + JSON.stringify(r.offText.slice(0, 5)));
  });
}
