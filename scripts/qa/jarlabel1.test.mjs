// JARLABEL1 (Atlas 4:10 PM Dec 3): every jar label a kid can see is whole on all 3 kid boards, day and night, at 1920x1080,
// 1280x800 and 1180x820. "Jar" / "Gem Jar" stay screen-reader-only (clipped 1x1) by design and are never half-shown.
// JARSR1 can fail: override .prism-jar-label width:auto, or drop its clip+overflow, and srRect w or pw goes over 1 (controls in
// wright-scratch/pass2/r17/jarsr-control.json, proven on one view before the 18-view run).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PY = process.env.PYTHON || "python3";
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");
const browser = process.env.QA_NO_BROWSER !== "1";
test("JARLABEL1 source: the jar-row words are clipped screen-reader text, not a cut box", () => {
  const c = strip(readFileSync(path.join(ROOT, "prism-face.css"), "utf8"));
  assert.match(c, /#sec-jar \.prism-jar-label,\s*html\.kw-root body\.kw-on #sec-jar \.bank-title,\s*html\.kw-root body\.kw-on #sec-jar \.jar-state \{\s*position: absolute !important;\s*width: 1px !important;\s*height: 1px !important;[^}]*clip: rect\(0 0 0 0\) !important;/);
});
test("JARLABEL1 (real browser, Dec 4 fixture): every visible jar label is whole, >= 14 px, inside the jar, on top, no overlap", { skip: browser ? false : "SKIP needs a browser (QA_NO_BROWSER=1)", timeout: 600000 }, () => {
  const r = JSON.parse(execFileSync(PY, [path.join(ROOT, "scripts/qa/jarlabel1.py")], { cwd: ROOT, encoding: "utf8", timeout: 580000 }).trim().split("\n").pop());
  const views = Object.keys(r);
  assert.equal(views.length, 18, "3 kids x day/night x 1920/1280/1180: " + views.join(","));
  for (const v of views) {
    const o = r[v], tag = v + " " + JSON.stringify(o).slice(0, 900);
    const w = Number(v.split("@")[1]);
    assert.ok(o.jar, "no jar row: " + tag);
    assert.equal(o.inner[0], w, tag); assert.equal(o.inner[2], 1, "DPR 1: " + tag);
    assert.deepEqual(o.bad, [], "jar label cut, under 14 px, outside the jar, covered or overlapping: " + tag);
    const texts = o.vis.map((x) => x.t);
    if (v.startsWith("ainsley")) {
      assert.deepEqual(texts, ["Jar is empty"], "Ainsley's jar shows its state line: " + tag);
      assert.deepEqual(o.sr, ["prism-jar-label:Jar"], tag);
    } else {
      assert.ok(texts.length === 2 && /^\d+$/.test(texts[0]) && /^Fills on Friday/.test(texts[1]), "boy jar shows count + cue: " + tag);
      assert.equal(o.sr.length, 2, "boy jar keeps both screen-reader words: " + tag);
    }
    for (const x of o.vis) assert.ok(x.px >= 14 && x.real && !x.cut, x.t + " " + tag);
    // JARSR1: measured, not pinned: every screen-reader jar word paints <= 1x1 px (box and painted text box)
    assert.equal(o.srRect.length, v.startsWith("ainsley") ? 1 : 2, "screen-reader jar words found: " + tag);
    for (const x of o.srRect) assert.ok(x.w <= 1 && x.h <= 1 && x.pw <= 1 && x.ph <= 1, "screen-reader word paints over 1x1: " + JSON.stringify(x) + " " + tag);
  }
});
