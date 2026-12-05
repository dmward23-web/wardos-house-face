/* CAMLIVE3 (0015, Dec 5) · Atlas 7:08 AM: on the paired wall every hub camera tile showed a LIVE badge plus the
   "Camera resting" overlay on black and nothing moved, although stills and the stream request answered 200.
   Cause: prism-face.js called the deck resting when each tile's textContent matched /rest|unavailable/; the rest
   overlay's word stays in the DOM after a tile goes LIVE, so the deck kept cams-resting and prism-face.css
   (#hub-cam-deck.cams-resting .hub-cam-rest { display:flex !important }) drew the overlay over the live video.
   Real browser (scripts/qa/camlive3.py): three cameras rest first (stills 503), then a stubbed WebRTC client (moving
   canvas stream, no network) takes them LIVE through the real house-nest.js path. Every LIVE tile must show its video,
   never the rest overlay, and the deck must drop cams-resting.
   Can fail: main 4b9c4909's prism-face.js + prism-face.css give LIVE pill + rest overlay on all three (red). */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
test("CAMLIVE3 · a LIVE hub camera shows its moving video, never the resting overlay (default and classic look)", { ...SKIP, timeout: 300000 }, () => {
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/camlive3.py")], { encoding: "utf8", timeout: 280000, maxBuffer: 1 << 22 });
  assert.equal(p.status, 0, "camlive3.py exit " + p.status + " " + String(p.stderr).slice(-600));
  const r = JSON.parse(p.stdout.trim().split("\n").pop());
  for (const k of ["default", "classic"]) {
    const o = r[k];
    assert.ok(o && !o.missing && o.tiles.length === 3, k + ": no three-camera deck");
    assert.deepEqual(o.errors, [], k + ": page errors");
    /* precondition: the fixture really rests first, so the overlay exists in the DOM before LIVE (else this is vacuous) */
    assert.equal(o.early.deckResting, true, k + ": fixture precondition, the deck rests before the stream");
    assert.ok(o.tiles.every((t) => t.hadRest), k + ": fixture precondition, every tile built its rest overlay");
    assert.equal(o.streams, 3, k + ": three streams started");
    for (const [i, t] of o.tiles.entries()) {
      assert.equal(t.live, true, k + " tile " + i + ": not LIVE " + JSON.stringify(t));
      assert.equal(t.pill, "LIVE", k + " tile " + i + ": pill " + JSON.stringify(t));
      assert.equal(t.restShown, false, k + " tile " + i + ": LIVE pill with the resting overlay shown " + JSON.stringify(t));
      assert.notEqual(t.top, "rest", k + " tile " + i + ": the resting overlay covers the video");
      assert.ok(t.video && t.video.shown && t.video.w > 0 && !t.video.paused, k + " tile " + i + ": video not playing " + JSON.stringify(t.video));
    }
    assert.deepEqual(o.moved, [true, true, true], k + ": frames did not change across 1.5 s");
    assert.equal(o.deckResting, false, k + ": the deck still carries cams-resting with all three LIVE");
  }
});
