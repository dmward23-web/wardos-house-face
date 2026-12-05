/* RPFCAM1 (0010, Dec 4) · Alfred 0009 new P2: the staged camera guard in prism-face.js (CANVASJS1:
   staged = data-wardos-stage or a wardos-stage.js script; cw/ch = 1920x1080 when staged) had no test that could fail.
   Real browser, Dec 4 fixture (scripts/qa/rpfcam1.py): the hub camera deck at 1180x820 and 430x932 must carry the same
   cams-resting state as the 1920 wall (true on this fixture: 3 cameras, all resting).
   Can fail: replace the guard with cw = innerWidth, ch = innerHeight and cams-resting drops at 1180 and 430
   (1920 stays true), so this goes red. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
test("RPFCAM1 · hub camera deck: the resting-wall state is the 1920 wall's at 1180x820 and 430x932", { ...SKIP, timeout: 300000 }, () => {
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/rpfcam1.py")], { encoding: "utf8", timeout: 280000, maxBuffer: 1 << 22 });
  assert.equal(p.status, 0, "rpfcam1.py exit " + p.status + " " + String(p.stderr).slice(-600));
  const r = JSON.parse(p.stdout.trim().split("\n").pop());
  const ref = r["board@1920"];
  /* HUBNOCAM1 (Dec 5) · the deck moved to the camera board (sheet-google-home.html, which loads prism-face.js);
     the home face must carry no deck and no tile at any size */
  for (const s of ["1920", "ipad1180", "p430"]) {
    const h = r["hub@" + s];
    assert.equal(h.deck, null, s + ": home face still carries the camera deck");
    assert.equal(h.tiles, 0, s + ": home face still carries a camera tile");
    assert.deepEqual(h.errors, [], s + ": hub page errors");
  }
  assert.ok(ref && ref.cams >= 1, "no camera deck on the camera board at 1920");
  assert.equal(ref.resting, true, "fixture precondition: the 1920 wall shows the resting deck");
  for (const s of ["ipad1180", "p430"]) {
    const o = r["board@" + s];
    assert.equal(o.stageAttr, "1", s + ": camera board is not staged");
    assert.deepEqual(o.errors, [], s + ": page errors");
    assert.equal(o.cams, ref.cams, s + ": camera count differs from the wall");
    assert.equal(o.resting, ref.resting, s + ": cams-resting is " + o.resting + ", the wall's is " + ref.resting + " (device window read instead of the canvas)");
  }
});
