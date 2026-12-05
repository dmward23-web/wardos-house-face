/* WALLSCALE1 (0009, Dec 3) · Atlas 6:58 PM, Alfred final-aa23 #1 media scope: kid boards x3 and Dad below 1920 are the
   1920 wall, scaled. Real browser on the Dec 4 fixture (scripts/qa/wallscale1.py), day 12:00 and night 21:30, at 1536x864,
   1280x800, 1180x820 (iPad, touch, DPR 2), 440x956 and 390x844 (phones, touch, DPR 3).
   Pixel law: the stage crop vs the 1920 render downscaled to the same box, motion held still in both. Limits (grey 0-255):
     desktop and iPad (1536, 1280, 1180): mean diff <= 3.0 and <= 1.5 % of pixels off by more than 48
     phones (440, 390, a 0.20-0.23 scale where text antialias dominates): mean diff <= 5.0 and <= 3.0 %
   Head on the box: worst desktop 2.16 / 0.95 %, worst phone 4.67 / 2.69 % (Dad 440 night).
   DOM law: the same live layers (canvas, iframe, video) as the 1920 render; 7 day keys, the banner and the clock inside the canvas; the canvas scaled to fit and centred; no document wider
   than the window; Home never over the clock.
   Can fail: point kid-world.js canvasW()/canvasH() back at window.innerWidth/innerHeight and the night-host no-mount check
   back at the window size: kid-hayes 1180 goes to 5.57 / 2.99 %, 390 to 5.83 / 3.37 %, Dad 1536 day to 21.9 / 10.6 %.
   Drop any staged guard in hayes-loot.js, wg-assets.js or month-overlay.js (private-feed.js stays byte-pinned by daypkg1v2i) and the source pin goes red;
   drop the one in hayes-loot.js and kid-hayes below 1920 grows a loot layer the wall doesn't have.
   Drop the KWDOC1 rule (wardos-stage.css) and kid scrollWidth is 1920 at a 1536 window. Move WMFIRST1's wallMedia()
   back after liftType() and the Dad 1280 Spotify button and footer drop to 20 px (Dad 1280 day 3.95 / 2.32 %). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api, PIL"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright/PIL (QA_NO_BROWSER)" };
const ROUTES = ["kid-harris", "kid-hayes", "kid-ainsley", "sheet-dan"];
const SIZES = ["1536", "1280", "ipad1180", "p440", "p390"];
const LIMIT = { "1536": [3.0, 1.5], "1280": [3.0, 1.5], ipad1180: [3.0, 1.5], p440: [5.0, 3.0], p390: [5.0, 3.0] };
let res = null;
const run = () => {
  if (res) return res;
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/wallscale1.py"), "-"], { encoding: "utf8", timeout: 900000, maxBuffer: 1 << 26 });
  assert.equal(p.status, 0, "wallscale1.py exit " + p.status + " " + String(p.stderr).slice(-600));
  res = JSON.parse(p.stdout.trim().split("\n").pop());
  return res;
};
test("WALLSCALE1 · source: layout width reads go through the 1920 canvas", () => {
  const kw = strip(fs.readFileSync(path.join(ROOT, "kid-world.js"), "utf8"));
  assert.match(kw, /function canvasW\(\) \{ return CANVAS_W; \}/);
  assert.match(kw, /function canvasH\(\) \{ return CANVAS_H; \}/);
  const nh = strip(fs.readFileSync(path.join(ROOT, "night/night-host.js"), "utf8"));
  assert.match(nh, /staged \? 1920 : innerWidth/);
  const ws = strip(fs.readFileSync(path.join(ROOT, "wardos-stage.js"), "utf8"));
  assert.match(ws, /wallMedia\(\);\s*liftType\(\);\s*unclip\(\);\s*setTimeout\(/, "WMFIRST1: wall media runs before the first type lift, not only in the 400 ms retry");
  /* every other kid/Dad read that picks art or a layout by window size must ask "staged?" first (grep table, 0009) */
  const STG = /data-wardos-stage"\) === "1"\)?\)? \|\| !?!?\(?(?:d(?:ocument)?\.querySelector && )?d(?:ocument)?\.querySelector\('script\[src\*="wardos-stage\.js"\]'\)/;
  const pins = {
    "hayes-loot.js": /innerHeight === 1080\) \|\| \(!!\(document\.documentElement && document\.documentElement\.getAttribute && document\.documentElement\.getAttribute\("data-wardos-stage"\) === "1"\)/,
    "wg-assets.js": /function staged\(\) \{[^}]*getAttribute\("data-wardos-stage"\) === "1"[^}]*wardos-stage\.js[^}]*hasAttribute\("data-kid-world"\)\)\); \}\s*function phone\(\) \{ return !staged\(\) && innerWidth/,
    "month-theme/month-overlay.js": /var phone = !\(document\.documentElement\.getAttribute\("data-wardos-stage"\) === "1"[^;]*\) && \(window\.innerWidth \|\| 0\) < 700;\s*var month/,
  };
  for (const [f, re] of Object.entries(pins)) {
    const src = strip(fs.readFileSync(path.join(ROOT, f), "utf8"));
    assert.match(src, re, f + " reads the window without the staged guard");
    assert.match(src, STG, f + " staged check");
  }
});
for (const route of ROUTES) for (const t of ["day", "night"]) {
  test(`WALLSCALE1 browser · ${route} ${t}: 1536/1280/1180/440/390 are the 1920 wall scaled (pixels + DOM)`, SKIP, () => {
    const all = run();
    const ref = all[`${route}@1920@${t}`];
    assert.ok(ref && ref.stage, route + " 1920 render");
    assert.deepEqual(ref.errors, [], route + " 1920 page errors");
    for (const s of SIZES) {
      const r = all[`${route}@${s}@${t}`], id = `${route} ${t} ${s}`;
      assert.ok(r && r.stage, id + " stage present");
      assert.deepEqual(r.errors, [], id + " page errors");
      assert.equal(r.scaleOk, true, id + " stage scale " + JSON.stringify(r.stage));
      assert.equal(r.centredX && r.centredY, true, id + " stage centred " + JSON.stringify(r.stage));
      assert.ok(r.scrollW <= r.vw, id + " document scrollWidth " + r.scrollW + " vs " + r.vw);
      const [m, pc] = LIMIT[s];
      assert.ok(r.meanDiff <= m, id + " mean pixel diff " + r.meanDiff + " > " + m);
      assert.ok(r.pctOver48 <= pc, id + " pixels off by >48 " + r.pctOver48 + "% > " + pc + "%");
      assert.deepEqual(r.layers, ref.layers, id + " live layers (canvas/iframe/video) differ from the 1920 wall");
      assert.ok(r.clock >= 1 && r.clockIn === r.clock, id + " clock inside the canvas " + r.clockIn + "/" + r.clock);
      assert.equal(r.homeOverClock, false, id + " Home over the clock");
      if (route.startsWith("kid-")) {
        assert.equal(r.days, ref.days, id + " day keys " + r.days + " vs 1920 " + ref.days);
        assert.equal(r.daysIn, 7, id + " day keys inside the canvas " + r.daysIn);
        assert.ok(r.banner >= 1 && r.bannerIn === r.banner, id + " week banner inside the canvas " + r.bannerIn + "/" + r.banner);
      }
    }
  });
}
