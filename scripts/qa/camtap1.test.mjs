/* CAMTAP1 (0015, Dec 5) · Atlas 7:47 AM: "on the camera board, tapping a live tile must not hit the openViewer() stub
   'Cameras aren't connected yet' — either open that tile full-screen live (preferred) or make tap a no-op; test goes red
   if the stub string is reachable from the board. (2) No LIVE pill on anything that isn't actually playing frames (old
   still pads included if they ever show)."
   Fix: a tap on a playing board tile opens it full screen (1920x1080, its own moving video, a 64 px+ Close inside the
   48 px safe area, LIVE pill and camera name inside the safe area, no board chrome above it; Home hides so Close is
   the one exit); a tap on a tile that is not playing, or on a still pad, does nothing and never navigates. The stub
   notice is gone from house-nest.js. Pads say "Still" / "No still yet", and banner, zone meta and status line say
   cams "online" / "stills pending", never LIVE; only a tile whose video is playing carries LIVE.
   Real browser (scripts/qa/camtap1.py, three fixtures at 1920x1080 DPR 1): live (stubbed WebRTC, moving canvas), dead
   (stream init rejects), pads (unpaired, stills only).
   Can fail: 651d1648 (and main 4b9c4909) show "cams LIVE" / "LIVE · stills" with no frame playing, and a live tile tap
   navigates away with no full-screen view (red). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
const STUB = /aren.t connected yet/i;

test("CAMTAP1 · the stub notice is not in any script or page the camera board loads", () => {
  for (const f of ["house-nest.js", "sheet-google-home.html", "sheet-index.html", "house-ori-calm.js"]) {
    const s = fs.readFileSync(path.join(ROOT, f), "utf8");
    assert.doesNotMatch(s, STUB, f + " still carries the openViewer stub notice");
  }
  const page = fs.readFileSync(path.join(ROOT, "sheet-google-home.html"), "utf8");
  assert.doesNotMatch(page, /nest-webrtc\.html/, "the camera board links the old nest-webrtc page that holds the stub");
  assert.doesNotMatch(page, /"cams LIVE/, "the board status line still claims cams LIVE");
});

test("CAMTAP1 · a playing tile opens full screen live; other taps are no-ops; LIVE shows only on playing frames", { ...SKIP, timeout: 300000 }, () => {
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/camtap1.py")], { encoding: "utf8", timeout: 280000, maxBuffer: 1 << 22 });
  assert.equal(p.status, 0, "camtap1.py exit " + p.status + " " + String(p.stderr).slice(-600));
  const r = JSON.parse(p.stdout.trim());
  for (const k of ["live", "dead", "pads"]) {
    const o = r[k];
    assert.ok(o, k + ": no probe");
    assert.deepEqual(o.errors, [], k + ": page errors");
    assert.deepEqual(o.before.liveNotPlaying, [], k + ": LIVE shown with no frame playing " + JSON.stringify(o.before.liveNotPlaying));
    assert.equal(o.before.stub, false, k + ": stub notice on load");
    assert.ok(o.taps.length >= 3, k + ": fixture precondition, fewer than 3 tappable camera targets " + o.taps.length);
    for (const [i, t] of o.taps.entries()) {
      const tag = k + " tap " + i + " " + JSON.stringify(t);
      assert.equal(t.stub, false, tag + ": the stub notice is reachable");
      assert.equal(t.mark, true, tag + ": the tap navigated away");
      assert.equal(t.href, o.before.href, tag + ": the URL changed");
      assert.deepEqual(t.liveNotPlaying, [], tag + ": LIVE shown with no frame playing");
      if (k === "live") {
        assert.equal(t.wasLive, true, tag + ": fixture precondition, tile not playing before the tap");
        assert.equal(t.full, true, tag + ": a playing tile did not open full screen");
      } else {
        assert.equal(t.wasLive, false, tag + ": fixture precondition, a tile plays in the " + k + " fixture");
        assert.equal(t.full, false, tag + ": a tile that is not playing opened full screen");
      }
    }
    if (k === "pads") assert.ok(o.taps.every((t) => t.kind === "pad"), "pads: fixture precondition, no still pads shown");
  }
  const L = r.live, f = L.open;
  assert.deepEqual(f.tile, [0, 0, 1920, 1080], "full-screen tile does not cover the 1920x1080 canvas");
  assert.equal(f.tileOnTop, true, "something covers the full-screen tile");
  assert.ok(f.video && f.video.w > 0 && f.video.paused === false, "full-screen video not playing " + JSON.stringify(f.video));
  assert.ok(f.video.box[0] >= 1800 && f.video.box[1] >= 1000, "full-screen video is not full size " + JSON.stringify(f.video.box));
  assert.equal(L.moved, true, "full-screen frames did not change");
  assert.deepEqual(f.above, [], "board chrome sits above the full-screen camera (only Close may) " + JSON.stringify(f.above));
  for (const [n, b] of [["LIVE pill", f.pill], ["camera name", f.label]]) {
    assert.ok(b, "full screen: no " + n);
    assert.ok(b.l >= 48 && b.t >= 48 && b.r <= 1872 && b.b <= 1032, "full screen: " + n + " outside the 48 px safe area " + JSON.stringify(b));
    assert.ok(b.font >= 24, "full screen: " + n + " under 24 px " + JSON.stringify(b));
  }
  assert.equal(f.pill.text, "LIVE", "full screen: the playing camera's pill is not LIVE");
  const c = f.close;
  assert.ok(c && c.text === "Close" && c.onTop, "no Close control on top " + JSON.stringify(c));
  assert.ok(c.w >= 64 && c.h >= 64, "Close under 64x64 " + JSON.stringify(c));
  assert.ok(c.top >= 48 && c.right <= 1872 && c.bottom <= 1032, "Close outside the 48 px safe area " + JSON.stringify(c));
  assert.ok(c.font >= 24, "Close text under 24 px");
  assert.equal(L.closeGone, true, "Close did not close the full-screen view");
  assert.equal(L.closed.full, false, "still full screen after Close");
  assert.equal(L.closed.mark, true, "Close navigated away");
  assert.deepEqual(L.closed.liveNotPlaying, [], "LIVE without frames after Close");
});
