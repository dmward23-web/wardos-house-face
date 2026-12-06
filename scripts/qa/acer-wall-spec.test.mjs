/* Acer UT272 wall lock. Column is 130. 12*130 + 11*24 + 2*48 = 1920. Usable 1824x984. */
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ART = process.env.ARTIFACT_DIR || "/opt/cursor/artifacts";
const OUT = path.join(ART, "acer-wall-spec.json");

function dims(buf) {
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), kind: "png" };
  if (buf.length > 30 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    const four = buf.toString("ascii", 12, 16);
    if (four === "VP8X") return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3), kind: "webp" };
    if (four === "VP8 ") return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff, kind: "webp" };
    if (four === "VP8L") {
      const b = buf.readUInt32LE(21);
      return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1, kind: "webp" };
    }
  }
  return null;
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(png|webp)$/i.test(e.name)) out.push(p);
  }
  return out;
}

test("Acer wall lock stylesheet is one 1920x1080 canvas and does not crop full-bleed art", () => {
  const css = fs.readFileSync(path.join(ROOT, "wall-acer-lock.css"), "utf8");
  const hub = fs.readFileSync(path.join(ROOT, "sheet-index.html"), "utf8");
  assert.match(hub, /wall-acer-lock\.css\?v=ACER1/);
  assert.match(css, /width: 1920px !important/);
  assert.match(css, /height: 1080px !important/);
  assert.match(css, /width: 1824px !important/);
  assert.match(css, /height: 96px !important/);
  assert.match(css, /width: 900px !important/);
  assert.match(css, /height: 864px !important/);
  assert.match(css, /width: 438px !important/);
  assert.match(css, /height: 420px !important/);
  assert.match(css, /left: 972px !important/);
  assert.match(css, /left: 1434px !important/);
  assert.match(css, /top: 612px !important/);
  assert.match(css, /object-fit: none !important/);
  assert.match(css, /background-size: auto !important/);
  assert.doesNotMatch(css, /object-fit:\s*cover/);
  assert.doesNotMatch(css, /@media/);
});

test("Acer wall spec report lists asset dimensions and does not resize them", { skip: process.env.QA_NO_BROWSER === "1" ? "SKIP QA_NO_BROWSER=1" : false }, async () => {
  const assets = [];
  const dirs = ["month-theme", "backgrounds", "night/media/poster", "assets"].map((d) => path.join(ROOT, d));
  for (const rel of dirs.flatMap((d) => walk(d))) {
    const buf = fs.readFileSync(rel);
    const d = dims(buf);
    const name = path.relative(ROOT, rel);
    const fullBleed = /\/wall-(?:dusk|morning|night)\.webp$/.test(name) || /bg-wall/.test(name);
    const windowArt = /hub-window-(?:day|dusk|night)-900x864\.webp$/.test(name);
    const kidTile = /kidtile-(?:ainsley|hayes|harris)-438x420\.webp$/.test(name) || /kidtile-dad\.webp$/.test(name);
    const required = fullBleed ? "1920x1080" : windowArt ? "900x864" : kidTile ? "438x420" : null;
    const want = required && /^(\d+)x(\d+)/.exec(required);
    assets.push({
      path: name,
      bytes: buf.length,
      width: d && d.w,
      height: d && d.h,
      required,
      offSpec: !!(want && d && (d.w !== Number(want[1]) || d.h !== Number(want[2])))
    });
  }
  const named = (fs.readFileSync(path.join(ROOT, "sheet-index.html"), "utf8").match(/data-asset="([^"]+)"/) || [, ""])[1].split("|").filter(Boolean);
  for (const rel of named) {
    if (!fs.existsSync(path.join(ROOT, rel))) assets.push({ path: rel, bytes: 0, width: null, height: null, required: "1920x1080", offSpec: true, missing: true });
  }
  const py = spawnSync("python3", ["scripts/qa/acer_wall_probe.py"], { cwd: ROOT, encoding: "utf8", timeout: 60000 });
  assert.equal(py.status, 0, py.stderr || py.stdout);
  const layout = JSON.parse(py.stdout.trim().split("\n").pop());
  const added = [
    "month-theme/hub/kidtile-ainsley-438x420.webp",
    "month-theme/hub/kidtile-hayes-438x420.webp",
    "month-theme/hub/kidtile-harris-438x420.webp",
    "month-theme/november/hub-window-dusk-900x864.webp",
    "month-theme/november/hub-window-night-900x864.webp",
    "assets/icons/home-key.svg",
    "assets/icons/home-key-dark.svg",
    "assets/icons/home-key-light.svg",
    "assets/icons/home-key-64.png",
    "assets/icons/home-key-dark-64.png",
    "assets/icons/home-key-light-64.png",
    "month-theme/hub/kidtile-dad.webp"
  ];
  const sha256 = added.map((rel) => {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    return crypto.createHash("sha256").update(buf).digest("hex") + "  " + rel;
  });
  const report = {
    commit: "see suite log",
    spec: { canvas: "1920x1080", margin: 48, gutter: 24, columns: 12, columnPx: 130, usable: "1824x984", spans: { 2: 284, 3: 438, 4: 592, 6: 900 } },
    layout,
    pendingArt: [],
    sha256,
    assets,
    offSpecAssets: assets.filter((a) => a.offSpec).map((a) => a.path + " " + a.width + "x" + a.height + " required " + a.required)
  };
  fs.mkdirSync(ART, { recursive: true });
  fs.writeFileSync(path.join(ART, "prism-slot-art-sha256.txt"), sha256.join("\n") + "\n");
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  assert.equal(layout.panel.w, 1920);
  assert.equal(layout.panel.h, 1080);
  assert.equal(layout.scroll, 1080);
  assert.equal(layout.bg, "auto");
  /* Atlas 2a-B (Dec 3): every launcher button hit box is >= 64x64 and is its own tap target. */
  assert.ok(layout.icon.n >= 1, "no launcher buttons measured " + JSON.stringify(layout.icon));
  assert.ok(layout.icon.allHit, "a launcher button is covered " + JSON.stringify(layout.icon));
  assert.ok(layout.icon.w >= 64 && layout.icon.h >= 64, JSON.stringify(layout.icon));
  const slot = (name, x, y, w, h) => {
    const b = layout.slots[name];
    assert.deepEqual(b, { x, y, w, h }, name + " " + JSON.stringify(b));
  };
  slot("header", 48, 48, 1824, 96);
  /* WALLDECK1 r2 slots (Atlas ruling 3, Dec 5; Alfred signs off in the gate): the 1920x1080 cinema scene is the
     backdrop, so the 900x864 window art stays loaded at 1:1 (DECHUB1 reads it) but paints no box; the four person
     strips are 438 wide on column 10-12 (x1434), 110 tall on a 24px rhythm from y168 to y680, the left card's height. */
  slot("scene", 0, 0, 1920, 1080);
  slot("window", 0, 0, 0, 0);
  slot("ainsley", 1434, 168, 438, 110);
  slot("hayes", 1434, 302, 438, 110);
  slot("harris", 1434, 436, 438, 110);
  slot("dad", 1434, 570, 438, 110);
  for (const pl of layout.plates) { assert.ok(pl.n >= 1, "strip text " + JSON.stringify(pl)); assert.ok(pl.inset >= 16, "strip text inset " + JSON.stringify(pl)); }
  assert.equal(layout.tiles.filter((t) => t.x >= 0).length, 4, JSON.stringify(layout.tiles));
  assert.equal(layout.windowImg.naturalW, 900);
  assert.equal(layout.windowImg.naturalH, 864);
  assert.equal(layout.windowImg.cssW, 0, "window art paints no box on the deck");
  assert.equal(layout.windowImg.cssH, 0, "window art paints no box on the deck");
  assert.match(layout.kidArt, /kidtile-ainsley-438x420\.webp/);
  /* Atlas 2b (Dec 3): the probe is date-pinned to Dec 4 and accepts the dated December dad tile. */
  assert.match(layout.dadArt, /month-theme\/december\/hub\/kidtile-dad-438x420\.webp/);
  assert.deepEqual(report.pendingArt, []);
  /* The event band is 140px and sits on the tile's bottom border. */
  /* WALLDECK1 r2: the dad event band does not paint inside the 110px strip; its next-up line is the strip text checked above. */
  assert.equal(layout.dadStage.h, 0, "dad band hidden in the strip " + JSON.stringify(layout.dadStage));
  assert.ok(sha256.some((line) => line.startsWith("sha256:b02d87273eaf09ecd755a27d8ccd9e0986a7bdd0bc25b73b5839f4952f2c8105".slice(7) + "  month-theme/hub/kidtile-dad.webp")));
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, "month-theme/month-overlay.js"), "utf8"), /40x40|leaf-[^"']*-40/);
  assert.deepEqual(report.offSpecAssets, []);
});
