/* WORLD23 · cache-bust for the r15e/r15f art (node --test scripts/qa/world23cb.test.mjs).
   r15e/r15f replaced the Hayes sky plates (wall-900x864, wall-1920x1080, landscape, portrait) and the seven Dad grove plates.
   A wall or phone that already holds the old bytes keeps them unless the request URL changes, so every route that loads
   these files must carry a token newer than the one it carried before r15e, and every page must load the script or css
   that holds that token with a new page token (house-fresh.js reloads only on a new stamp).
   Stale = the token each route carried on the r15e base. A request that still uses one fails. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const RELEASE_STAMP = JSON.parse(fs.readFileSync(path.join(ROOT, "version.json"), "utf8")).token;
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const GROVE = ["sky", "soft", "rays", "far", "mid", "ground", "fore"];
const OLD_GROVE_STAMP = "1792100808";

test("WORLD23 · world-manifest painted plates (landscape, portrait, wall-1920x1080) are off WORLD22", () => {
  const m = code(rd("art/world-manifest.js")).match(/var painted = "assets\/ori\/" \+ world \+ "\/" \+ o \+ "\/" \+ id \+ "\.webp\?v=([A-Za-z0-9_-]+)"/);
  assert.ok(m, "painted url line present");
  assert.notEqual(m[1], "WORLD22", "stale painted token");
  assert.equal(m[1], "WORLD23");
});

test("WORLD23 · kid-world wall-900x864 plates carry the new token", () => {
  const m = code(rd("kid-world.js")).match(/"assets\/ori\/" \+ world \+ "\/wall-900x864\/" \+ layer\.id \+ "\.webp(\?v=[A-Za-z0-9_-]+)?"/);
  assert.ok(m, "wall-900x864 url line present");
  assert.equal(m[1], "?v=WORLD23", "wall-900x864 plates must not load untokened");
});

test("WORLD23 · Dad grove painted stamps moved off the pre-r15e stamp", () => {
  const src = code(rd("ori/plates/painted/manifest.js"));
  const at = src.indexOf("window.ORI_PAINTED ="), pm = JSON.parse(src.slice(src.indexOf("{", at), src.indexOf("}", at) + 1));
  for (const k of GROVE.filter((k) => k !== "soft")) {
    assert.ok(pm["grove-" + k], "grove-" + k + " stamped");
    assert.notEqual(String(pm["grove-" + k]), OLD_GROVE_STAMP, "grove-" + k + " stale stamp");
  }
});

test("WORLD23 · house-ori.css loads every grove plate with the new token", () => {
  const css = code(rd("house-ori.css"));
  const hits = [...css.matchAll(/ori\/plates\/painted\/grove-([a-z]+)\.webp(\?v=[A-Za-z0-9_-]+)?/g)];
  assert.ok(hits.length >= 9, "grove urls found: " + hits.length);
  for (const h of hits) assert.equal(h[2], "?v=WORLD23", "grove-" + h[1]);
  for (const k of GROVE) assert.ok(hits.some((h) => h[1] === k), "grove-" + k + " referenced");
});

test("WORLD23 · every page loads the token holders at WORLD23", () => {
  const want = { "art/world-manifest.js": 4, "kid-world.js": 3, "ori/plates/painted/manifest.js": 21, "house-ori.css": 20 };
  const n = Object.fromEntries(Object.keys(want).map((k) => [k, 0]));
  const walk = (d, out = []) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!/^(scripts|tests?|plates|plates-receipt|vendor|node_modules|\.git)$/.test(e.name)) walk(path.join(d, e.name), out); }
    else if (e.name.endsWith(".html")) out.push(path.join(d, e.name)); } return out; };
  for (const f of walk(ROOT)) {
    const s = fs.readFileSync(f, "utf8"), d = path.dirname(f);
    for (const m of s.matchAll(/(?:src|href)\s*=\s*["']([A-Za-z0-9_./-]+\.(?:js|css))(?:\?v=([A-Za-z0-9_.-]+))?["']/g)) {
      const a = path.relative(ROOT, path.resolve(d, m[1]));
      if (a in want) { n[a]++; assert.equal(m[2], a === "kid-world.js" ? RELEASE_STAMP : "WORLD23", path.relative(ROOT, f) + " " + a); } /* TILECUE1 r3 · token-only expectation refresh (Alfred 18:09 #2): kids-data, house-event-display, house-face-law and kid-world re-tokened TILECUE1 */
    }
  }
  for (const k of Object.keys(want)) assert.ok(n[k] >= want[k], k + " loads " + n[k]);
});
