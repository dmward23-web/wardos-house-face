// HAYESSKY1 (0009, Alfred final-aa23 item 6 / D5): the Hayes wall sky the 1920 board paints is Prism's softened r15e plate
// (bolt turned to a distant glow, commit 322635853, r15e SUMS line 13), never the pre-soften original with the bolt.
// Can fail: copy the original (sha 33c11dd7...) back over assets/ori/hayes/wall-900x864/sky.webp and both asserts go red.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SOFT = "8ec4624fac566bf40652f36d0e3744dd7e83f2e4b9464d1da992e8a0ab82f2c5";
const BOLT = "33c11dd70dba958112f33eaa6e1c8e2aa5e2e878c5c18d099f891650fb0ee8f0";
test("HAYESSKY1 · Hayes wall-900x864 sky is the softened plate, not the bolt original", () => {
  const sha = crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, "assets/ori/hayes/wall-900x864/sky.webp"))).digest("hex");
  assert.notEqual(sha, BOLT, "the pre-soften bolt sky is back");
  assert.equal(sha, SOFT, "Hayes wall sky is not Prism's r15e softened plate");
});
// No cache bump needed: the softened bytes landed at 07:04 (322635853) and r15g WORLD23 (1c31efa28, 08:45) already busts them.
test("HAYESSKY1 · kid-world serves the wall-900x864 plate under a cache token newer than the softened bytes (WORLD23+)", () => {
  const kw = fs.readFileSync(path.join(ROOT, "kid-world.js"), "utf8");
  const m = kw.match(/"assets\/ori\/" \+ world \+ "\/wall-900x864\/" \+ layer\.id \+ "\.webp\?v=WORLD(\d+)"/);
  assert.ok(m, "wall-900x864 plate url not found in kid-world.js");
  assert.ok(Number(m[1]) >= 23, "wall-900x864 cache token older than WORLD23: " + m[1]);
});
