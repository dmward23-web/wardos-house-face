// AINSJAR1920 (0007 v2): at the 1920 wall Ainsley's jar is a readable state line, never a number (AINSJAR1, Oct 2 two-state rule).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PY = process.env.PYTHON || "python3";
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");
test("AINSJAR1920 source: the 1920 block shows her state line and hides the count", () => {
  const c = strip(readFileSync(path.join(ROOT, "prism-face.css"), "utf8"));
  assert.match(c, /:not\(#ainsjar1920\) body\.theme-ainsley\.kw-on #sec-jar \.jar-state \{[^}]*width: auto !important/);
  assert.match(c, /:not\(#ainsjar1920\) body\.theme-ainsley\.kw-on #sec-jar \.prism-jar-count \{ display: none !important; \}/);
});
test("AINSJAR1920 (real browser, Dec 4 fixture): state line readable inside her jar, on top, 24px, no digit", () => {
  for (const iso of ["2026-12-04T21:30:00-06:00", "2026-12-04T12:00:00-06:00"]) {
    const r = JSON.parse(execFileSync(PY, [path.join(ROOT, "scripts/qa/ainsjar1920.py"), iso], { cwd: ROOT, encoding: "utf8", timeout: 120000 }).trim().split("\n").pop());
    const tag = iso + " " + JSON.stringify(r);
    assert.equal(r.vw, 1920, tag); assert.equal(r.vh, 1080, tag);
    assert.equal(r.state, "Jar is empty", tag);
    assert.equal(r.shown, true, tag); assert.equal(r.onTop, true, tag);
    assert.ok(r.box[2] >= 100 && r.box[3] >= 24, "state line is a clip, not text: " + tag);
    assert.ok(r.sw <= r.cw, "state text truncated: " + tag);
    assert.ok(r.fs >= 24, tag);
    const [x, y, w, h] = r.box, [jx, jy, jw, jh] = r.jar;
    assert.ok(x >= jx && y >= jy && x + w <= jx + jw && y + h <= jy + jh && y + h <= 1080, "outside her jar: " + tag);
    assert.deepEqual(r.digits, [], tag);
  }
});
