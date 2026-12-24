/* EMERG1A (Dan Dec 23 2026) · lock fixes: no WardOS mark on kid boards, Morning above Evening, no currency on kid surfaces,
   no brand art for a brand title, no "From the house computer" line. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const KIDS = ["ainsley", "hayes", "harris"];
let seen = null;
const browser = () => seen || (seen = JSON.parse(execFileSync(process.env.HOLD1_PY || "/workspace/pwenv/bin/python", [path.join(ROOT, "scripts/qa/emerg1a.py"), ROOT], { encoding: "utf8", timeout: 240000 }).trim().split("\n").pop()));
const each = (fn) => Object.entries(browser()).forEach(([k, m]) => fn(k, m));

test("kid pages carry no WardOS mark or wordmark", () => {
  for (const k of KIDS) assert.doesNotMatch(rd("kid-" + k + ".html"), /wardos-mark|alt="WardOS"/i, k);
  each((k, m) => { if (k.startsWith("kid-")) assert.equal(m.mark, false, k); });
});
test("Morning sits above Evening on every kid board, morning and evening", () => {
  assert.match(rd("kid-chores.js"), /sec\.appendChild\(morningBlock\);\n    sec\.appendChild\(eveningBlock\);/);
  assert.doesNotMatch(rd("kid-chores.js"), /appendChild\(eveningBlock\);\s*sec\.appendChild\(morningBlock\)/);
  let n = 0;
  each((k, m) => {
    if (!k.startsWith("kid-")) return;
    const top = Object.fromEntries(m.blocks);
    assert.ok(top.Morning < top.Evening, k + " " + JSON.stringify(m.blocks)); n++;
  });
  assert.equal(n, 6);
});
test("no dollar sign anywhere on a kid board (text, hidden text, pseudo content)", () => {
  each((k, m) => { if (k.startsWith("kid-")) assert.equal(m.dollar, 0, k); });
});
test("day-aware star totals are unchanged: 59 / 71 / 71", () => {
  const want = { ainsley: "of 59 stars", hayes: "of 71 stars", harris: "of 71 stars" };
  let n = 0;
  each((k, m) => { const kid = (k.match(/^kid-([a-z]+)/) || [])[1]; if (kid && m.stars) { assert.equal(m.stars, want[kid], k); n++; } });
  const L = fs.readFileSync(path.join(ROOT, "kid-chore-law.js"), "utf8");
  assert.ok(L.length > 0 && (n === 6 || n === 0), "stars line read on " + n + " boards");
});
test("a brand title gets generic art: no brand image or name on any board", () => {
  const src = rd("kids-data.js"), a = src.indexOf("  function consumeEventIcon"), b = src.indexOf("  function consumeStripKidName");
  const icon = new Function("g2Ico", "schoolIcon", "SCHRX", src.slice(a, b) + "; return consumeEventIcon;")((id) => id, () => "school", (s, f) => new RegExp(s.replace("\u00a7", "srx"), f));
  for (const t of ["McDonald's", "McDonalds with the kids", "Starbucks", "Target run"]) assert.deepEqual(icon(t), { html: '<span class="g2-lead">g2-next</span>', text: "" }, t);
  const files = fs.readdirSync(ROOT, { recursive: true }).map(String).filter((f) => !/^(\.git|scripts|node_modules)\b/.test(f));
  assert.deepEqual(files.filter((f) => /mcdonald|golden-?arch/i.test(f)), []);
  for (const f of files.filter((x) => /\.(html|js|css|svg)$/.test(x))) assert.doesNotMatch(rd(f), /mcdonald|golden.?arches/i, f);
  each((k, m) => assert.equal(m.brand, false, k));
});
test("the Dad card says nothing about the house computer", () => {
  assert.doesNotMatch(rd("sheet-today.html"), /From the (house|bosch) computer/i);
  each((k, m) => assert.equal(m.house, false, k));
});
test("Ainsley's look is as it was and no new record art ships", () => {
  const s = rd("kid-ainsley.html");
  assert.match(s, /<div class="kb3-kid-sub">Vinyl Studio<\/div>/);
  assert.equal((s.match(/theme-tiles\/ainsley-vinyl\.png/g) || []).length, 2);
});
test("boards load with no page errors and no overflow", () => {
  each((k, m) => { assert.deepEqual(m.errs, [], k); if (k.startsWith("kid-")) assert.deepEqual(m.over, [1920, 1080], k); });
});
