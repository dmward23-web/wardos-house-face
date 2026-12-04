/* DESKLINK1 (0011, Dan 3:31 PM Dec 4 via Atlas: RELINK sheet-desk-gate, don't cut it) · Alfred 0010 #1 found the Desk PIN
   gate a true orphan. It now hangs off Dad's own seat, sheet-dan.html (the Dad surface that owns the House/Desk boundary),
   and stays out of the kid closure (CLOSURE18 is unchanged; acer-r58 now allows the link on sheet-dan only).
   Browser: on sheet-dan at 1920x1080, 1180x820 and 430x932 the Desk gate link is visible, inside the viewport, the top
   element at its centre, overlaps no sibling control, is not clipped, is >= 64 canvas px tall with >= 24 px type, and a
   mouse tap at its centre lands on sheet-desk-gate.html (title DESK GATE). Can fail: with the link removed `found` is
   false and every size is RED (mutant DLCUT in the 0011 handoff). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };

test("DESKLINK1 static: sheet-dan links the Desk gate; no other page does", () => {
  const dan = fs.readFileSync(path.join(ROOT, "sheet-dan.html"), "utf8");
  assert.equal((dan.match(/href="sheet-desk-gate\.html"/g) || []).length, 1, "sheet-dan has exactly one Desk gate link");
  const crawl = fs.readFileSync(path.join(ROOT, "scripts/qa/daypkg1v2j-crawl.test.mjs"), "utf8");
  const c18 = crawl.match(/const CLOSURE18 = \[([\s\S]*?)\]\.map/);
  assert.ok(c18 && !/"sheet-dan"|"sheet-desk-gate"/.test(c18[1]), "sheet-dan and the Desk gate stay out of the kid closure");
  for (const f of fs.readdirSync(ROOT)) {
    if (!f.endsWith(".html") || f === "sheet-dan.html" || f === "sheet-desk-gate.html") continue;
    assert.ok(!fs.readFileSync(path.join(ROOT, f), "utf8").includes('href="sheet-desk-gate.html"'), f + " links the Desk gate");
  }
});

test("DESKLINK1 browser: the Desk gate link on sheet-dan is whole, tappable and lands on sheet-desk-gate at 1920, 1180 and 430", { ...SKIP, timeout: 300000 }, () => {
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/desklink1.py")], { encoding: "utf8", timeout: 280000, maxBuffer: 1 << 22 });
  assert.equal(p.status, 0, "desklink1.py exit " + p.status + " " + String(p.stderr).slice(-600));
  const r = JSON.parse(p.stdout.trim().split("\n").pop());
  assert.deepEqual(Object.keys(r.sizes), ["1920x1080", "1180x820", "430x932"]);
  for (const [sz, o] of Object.entries(r.sizes)) {
    const s = sz + " " + JSON.stringify(o);
    assert.ok(!o.err, s);
    assert.equal(o.found, true, "no Desk gate link on sheet-dan " + s);
    assert.ok(o.visible && o.inView, "visible and on screen " + s);
    assert.ok(o.hit, "a tap at its centre lands on the link " + s);
    assert.ok(o.sibs.length >= 1 && o.sibs.every((x) => !x.over), "overlaps a sibling control " + s);
    assert.equal(o.clipped, false, "text clipped " + s);
    assert.equal(o.text, "Desk gate");
    if (sz === "1920x1080") { assert.ok(o.canvasH >= 64, "64 px touch target " + s); assert.ok(o.fontPx >= 24, "24 px type " + s); }
    assert.equal(o.landed, "sheet-desk-gate.html", "the tap lands on the Desk gate " + s);
    assert.match(o.landedTitle, /DESK GATE/);
  }
});
