/* CAMLIVE3 (0015, Dec 5) · Atlas 7:08 AM: on the paired wall every hub camera tile showed a LIVE badge plus the
   "Camera resting" overlay on black and nothing moved, although stills and the stream request answered 200.
   Cause: prism-face.js called the deck resting when each tile's textContent matched /rest|unavailable/; the rest
   overlay's word stays in the DOM after a tile goes LIVE, so the deck kept cams-resting and prism-face.css
   (#hub-cam-deck.cams-resting .hub-cam-rest { display:flex !important }) drew the overlay over the live video.
   Real browser (scripts/qa/camlive3.py): three cameras rest first (stills 503), then a stubbed WebRTC client (moving
   canvas stream, no network) takes them LIVE through the real house-nest.js path. Every LIVE tile must show its video,
   never the rest overlay, and the deck must drop cams-resting.
   Can fail: main 4b9c4909's prism-face.js + prism-face.css give LIVE pill + rest overlay on all three (red).
   HUBNOCAM1 (Atlas 7:10 AM, Dan: "I thought we removed the cameras from the Home Screen and have access to them through
   the camera board"; his Nov 14 main-board rule): the paired home face shows no camera tile, video, stream or camera
   word, and the same LIVE checks run on the camera board, where the deck now lives. Can fail: main 4b9c4909 mounts the
   deck on the paired hub (3 tiles, 3 streams) and the board has no deck (red). */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
test("CAMLIVE3 + HUBNOCAM1 · no camera tile on the paired home face; on the camera board a LIVE camera shows its moving video, never the resting overlay (default and classic look)", { ...SKIP, timeout: 300000 }, () => {
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/camlive3.py")], { encoding: "utf8", timeout: 280000, maxBuffer: 1 << 22 });
  assert.equal(p.status, 0, "camlive3.py exit " + p.status + " " + String(p.stderr).slice(-600));
  const r = JSON.parse(p.stdout.trim().split("\n").pop());
  for (const k of ["default", "classic"]) {
    const o = r[k];
    /* HUBNOCAM1 · the home face */
    const h = o && o.hub;
    assert.ok(h, k + ": no hub probe");
    assert.deepEqual(h.errors, [], k + ": hub page errors");
    assert.equal(h.deck, false, k + ": the home face still carries the camera deck");
    assert.equal(h.tiles, 0, k + ": camera tiles on the home face");
    assert.deepEqual(h.shownCamEls, [], k + ": a camera element shows on the home face");
    assert.equal(h.videos, 0, k + ": a video element on the home face");
    assert.equal(h.streams, 0, k + ": the home face started camera streams");
    assert.deepEqual(h.words, [], k + ": camera status words show on the home face");
    /* CAMLIVE3 · the camera board */
    assert.ok(o && !o.missing && o.tiles.length === 3, k + ": no three-camera deck on the camera board");
    assert.deepEqual(o.errors, [], k + ": board page errors");
    /* precondition: the fixture really rests first, so the overlay exists in the DOM before LIVE (else this is vacuous) */
    assert.ok(o.early.tiles.every((t) => t.resting), k + ": fixture precondition, every tile rests before the stream");
    assert.ok(o.tiles.every((t) => t.hadRest), k + ": fixture precondition, every tile built its rest overlay");
    assert.equal(o.streams, 3, k + ": three streams started");
    assert.equal(o.deckShown, true, k + ": the board deck is not shown");
    /* wall law: the deck fits the 1920x1080 canvas inside the 48 px safe area, labels at 24 px or more */
    assert.ok(o.deckBox[1] <= 1032 && o.foots.length === 3 && o.foots.every((b) => b <= 1032), k + ": the board deck runs past the safe area " + JSON.stringify([o.deckBox, o.foots]));
    assert.ok(o.labelPx.length === 3 && o.labelPx.every((px) => px >= 24), k + ": camera labels under 24 px " + JSON.stringify(o.labelPx));
    assert.equal(o.gridShown, false, k + ": the old still pads still show beside the live deck");
    for (const [i, t] of o.tiles.entries()) {
      assert.equal(t.live, true, k + " tile " + i + ": not LIVE " + JSON.stringify(t));
      assert.equal(t.pill, "LIVE", k + " tile " + i + ": pill " + JSON.stringify(t));
      assert.equal(t.restShown, false, k + " tile " + i + ": LIVE pill with the resting overlay shown " + JSON.stringify(t));
      assert.notEqual(t.top, "rest", k + " tile " + i + ": the resting overlay covers the video");
      assert.equal(t.top, "video", k + " tile " + i + ": something other than the video is on top " + JSON.stringify(t));
      assert.ok(t.video && t.video.shown && t.video.w > 0 && !t.video.paused, k + " tile " + i + ": video not playing " + JSON.stringify(t.video));
    }
    assert.deepEqual(o.moved, [true, true, true], k + ": frames did not change across 1.5 s");
    assert.equal(o.deckResting, false, k + ": the deck still carries cams-resting with all three LIVE");
  }
});
