/* CAMREST7 · Atlas Dec 3 2026 11:40 triage of the camrest4/5 reds (0007 on 0006).
   REAL: on a phone the layout viewport widened to the unscaled canvas, so WALLMEDIA1 never fired on kid boards (VPPIN1);
   the 100vw caps squeezed the kid world inside the stage (KWFULL1); the Harris light rocker sat under the schedule band
   at 1920 (PADLIFT1); sheet-lights kept "Lights are offline" up after the hub came back (LIVEBACK1).
   Static pins plus browser proofs (0007 v2, Atlas 1:19 PM: camrest4/5 stay as written, so the KWFULL1 / LIVEBACK1 /
   LIGHTSPAD1 browser checks live here). Can-fail: drop any of the fixes and this goes red. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const RELEASE_STAMP = JSON.parse(fs.readFileSync(path.join(ROOT, "version.json"), "utf8")).token;
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/[^\n]*/g, "$1");
const read = (f) => strip(fs.readFileSync(path.join(ROOT, f), "utf8"));

test("CAMREST7 · VPPIN1: the stage pins minimum-scale=1 on a device-width viewport before it places the canvas", () => {
  const s = read("wardos-stage.js");
  assert.match(s, /function pinViewport\(\)/);
  assert.match(s, /\+ ", minimum-scale=1"\)/);
  const place = s.slice(s.indexOf("function place("));
  assert.ok(place.indexOf("pinViewport();") > 0 && place.indexOf("pinViewport();") < place.indexOf("wallMedia();"), "place() calls pinViewport before wallMedia");
});

test("CAMREST7 · KWFULL1 + PADLIFT1: the stage drops the vw caps on the kid world and lifts the light pad clear of the band", () => {
  const c = read("wardos-stage.css").replace(/\s+/g, " ");
  assert.match(c, /html\[data-wardos-stage\] \.kw-stage, html\[data-wardos-stage\] \.kw-canvas, html\[data-wardos-stage\] \.hl-layer \{ max-width: none !important; \}/);
  assert.match(c, /@media \(min-width: 1400px\) and \(min-height: 700px\) \{ html\.kw-root\[data-wardos-stage\] body\.kw-on \.kw-stage \.kw-light \{ left: 64px !important; right: auto !important; top: auto !important; bottom: 232px !important; \} \}/);
});

test("CAMREST7 · LIVEBACK1: a live paint hides the offline line", () => {
  const h = read("sheet-lights.html");
  assert.match(h, /if \(say && offline\) \{[\s\S]*?\} else if \(say\) \{\s*say\.textContent = "";\s*say\.hidden = true;\s*say\.classList\.remove\("is-on"\);\s*\}/);
});

test("CAMREST7 · the changed stage files carry fresh tokens everywhere they are versioned", () => {
  const hits = [];
  for (const f of fs.readdirSync(ROOT).filter((n) => n.endsWith(".html")).concat(["house-links.js"])) {
    const t = fs.readFileSync(path.join(ROOT, f), "utf8");
    for (const m of t.matchAll(/wardos-stage\.css\?v=([A-Z0-9]+)/g)) if (m[1] !== "CAMREST7") hits.push(f + " css " + m[1]);
    for (const m of t.matchAll(/wardos-stage\.js\?v=([A-Z0-9]+)/g)) if (m[1] !== RELEASE_STAMP /* EMERG2R7 · token-only refresh; EMERG2R5 tags the EMERG2 stage; HOTFIX1 r4 · token-only expectation refresh: the stage type lift skips data-type-fit blocks, was WALLMEDIA1 */) hits.push(f + " js " + m[1]);
  }
  assert.deepEqual(hits, []);
  assert.match(fs.readFileSync(path.join(ROOT, "house-links.js"), "utf8"), /wardos-stage\.css\?v=CAMREST7/);
});

test("CAMREST7 · box-node triage: run-tests.sh pins the TAP reporter (RTTAP1) and house-proc judges the node binary, not comm (PROCNAME1)", () => {
  assert.match(fs.readFileSync(path.join(ROOT, "scripts/qa/run-tests.sh"), "utf8"), /node --test --test-reporter=tap "\$1"/);
  const hp = fs.readFileSync(path.join(ROOT, "scripts/house-proc.sh"), "utf8").split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
  assert.match(hp, /hp_is_node\(\) \{ \[ -n "\$1" \] && case "\$\(hp_exe "\$1"\)" in node\|nodejs\) true ;; \*\) false ;; esac; \}/);
  assert.doesNotMatch(hp, /\/proc\/[^ ]*\/comm/, "no comm check left");
});

test("CAMREST7 · LIGHTSPAD1: sheet-lights keeps the room pads on the wall offline and an offline pad tap retries the hub", () => {
  const h = read("sheet-lights.html");
  assert.match(h, /html:not\(#hf-wall-off\):not\(#lightspad1\) body\.lights-offline \.panel\.lights-cmd #lights-pad-grid \{ display: flex !important; \}/);
  assert.match(h, /if \(document\.body\.classList\.contains\("lights-offline"\)\) \{[\s\S]{0,400}?L\.fetchLive\(\)[\s\S]{0,120}?L\.probeProxy\(\)[\s\S]{0,40}?return;/);
});
/* ---- browser proofs (scripts/qa/camrest4_viewport.py) ---- */
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
const J = (o) => JSON.stringify(o).slice(0, 1200);
function probe(mode, w, h) {
  return new Promise((resolve, reject) => {
    const p = spawn("python3", [path.join(ROOT, "scripts/qa/camrest4_viewport.py"), mode, String(w), String(h)]);
    let out = "", err = "";
    const t = setTimeout(() => p.kill("SIGTERM"), 180000);
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => {
      clearTimeout(t);
      if (code !== 0) return reject(new Error(mode + " exit " + code + " " + err.slice(-600)));
      try { resolve(JSON.parse(out.trim().split("\n").pop())); } catch (e) { reject(new Error(mode + " bad json " + out.slice(-300))); }
    });
  });
}
test("CAMREST7 browser · KWFULL1: the kid world at 440 is the wall's width in canvas px", SKIP, async () => {
  const wall = await probe("kid0", 1920, 1080), phone = await probe("kid0", 440, 956);
  assert.deepEqual(wall.errors, [], "wall " + J(wall.errors)); assert.deepEqual(phone.errors, [], "440 " + J(phone.errors));
  assert.ok(wall.cr5.kwCanvasW >= 600, "wall kid world width " + wall.cr5.kwCanvasW);
  assert.equal(phone.cr5.kwCanvasW, wall.cr5.kwCanvasW, "kid world canvas px at 440 equals the wall");
});
test("CAMREST7 browser · LIVEBACK1: a live hub on sheet-lights shows every pad and no offline line", SKIP, async () => {
  const r = await probe("lightsC", 1920, 1080), c = r.cr5;
  assert.deepEqual(r.errors, [], J(r.errors));
  assert.ok(c.lightPads >= 3, "pads " + J(c));
  assert.equal(c.padGridShown, true, "pad grid shown");
  assert.equal(c.offlineSay && c.offlineSay.shown, false, "no offline line on a live hub " + J(c.offlineSay));
});
test("CAMREST7 browser · LIGHTSPAD1: offline (no key, revoked key) the room pads stay on the wall, and a pad tap says offline and retries the hub", SKIP, async () => {
  for (const m of ["lights0", "lights401"]) {
    const r = await probe(m, 1920, 1080), c = r.cr5, t = r.padTap;
    assert.deepEqual(r.errors, [], m + " " + J(r.errors));
    assert.ok(c.lightPads >= 3, m + " pads " + J(c));
    assert.equal(c.padGridShown, true, m + " pad grid shown offline");
    assert.deepEqual(c.lightClip, [], m + " clipped " + J(c.lightClip));
    assert.ok(t && t.found && t.tapped && t.hit === true, m + " pad centre is the pad " + J(t));
    assert.ok(t.fetchCalls >= 1, m + " a tap retries the hub " + J(t));
    assert.equal(t.writes, 0, m + " an offline tap writes nothing");
    assert.ok(t.say && t.say.hidden === false && t.say.disp !== "none" && t.say.text === "Lights are offline", m + " offline line after the tap " + J(t.say));
  }
});
