/* NAVFLASH1 r3 (IL-062): static law on the four boards, then the real-browser gate (scripts/qa/navflash1_gate.py, 44 runs). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const KIDS = ["kid-hayes.html", "kid-harris.html", "kid-ainsley.html"];
const PAGES = [...KIDS, "sheet-today.html"];
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const count = (s, re) => (s.match(re) || []).length;

test("NAVFLASH1 static: one head glass script before every script tag, one nf-ready tag, the #062018 cover style", () => {
  for (const p of PAGES) {
    const s = read(p);
    assert.equal(count(s, /<script id="nf-head">/g), 1, p + " nf-head");
    assert.equal(count(s, /<style id="nf-style">/g), 1, p + " nf-style");
    assert.ok(s.indexOf('<script id="nf-head">') < s.indexOf("<script src="), p + " nf-head runs before any script src");
    assert.ok(/#nf-veil\{[^}]*background:#062018/.test(s), p + " cover colour");
    assert.equal(count(s, /<script src="nf-ready\.js\?v=NAVFLASH1"><\/script>/g), 1, p + " nf-ready tag");
    assert.equal(count(s, /setTimeout\(function \(\) \{ release\("failopen"\); \}, 4000\)/g), 1, p + " 4 s cap");
    assert.ok(/e\.persisted && window\.NfReady/.test(s) && !/pageshow[^\n]*nf-veil/.test(s), p + " pageshow only refreshes");
  }
  const kidAfter = (s) => s.indexOf('nf-ready.js') > s.indexOf('kids-data.js');
  for (const p of KIDS) assert.ok(kidAfter(read(p)), p + " nf-ready after kids-data.js");
  const t = read("sheet-today.html");
  assert.ok(t.indexOf("nf-ready.js") > t.indexOf("house-today-bind.js"), "sheet-today nf-ready after house-today-bind.js");
});

test("NAVFLASH1 B1 static: no legacy HUD chrome on the kid boards", () => {
  for (const p of KIDS) {
    const s = read(p);
    for (const k of ['class="hud-tick', 'class="storm-float"', 'class="session-rail', 'class="bar-card"', 'class="hdr ', 'class="hot-banner"', 'class="storm-meter"', 'class="bars"']) assert.equal(s.includes(k), false, p + " " + k);
  }
});

test("NAVFLASH1 cue: nf-ready waits for a feed-rendered musts tile (kid) or the bound date (today) and owns no timer", () => {
  const s = read("nf-ready.js").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(s.includes('"#sec-musts [data-mount-quests] [data-check]"'), "kid cue");
  assert.equal(/setTimeout|setInterval/.test(s), false, "no timer");
  assert.ok(/data-kc/.test(s) && /KidChores/.test(s), "silent when KIDCHORE1 owns kw-ready");
});

test("NAVFLASH1 B3: DEFER-AUDIT matches the script tags on this tree", () => {
  const a = read("DEFER-AUDIT.md");
  assert.ok(a.includes("0 scripts newly deferred by NAVFLASH1"));
  for (const p of PAGES) {
    const s = read(p), tags = s.match(/<script src=[^>]*>/g) || [];
    const row = new RegExp("\\| " + p.replace(".", "\\.") + " \\| (\\d+) \\| (\\d+) \\|").exec(a);
    assert.ok(row, p + " row");
    assert.equal(Number(row[1]), tags.length, p + " script src count");
    assert.equal(Number(row[2]), tags.filter((x) => /\bdefer\b/.test(x)).length, p + " defer count");
  }
});

test("NAVFLASH1 gate (real browser): 44 runs, 0 fail, 0 not-run (forced bfcache reaches persisted=true)", { skip: browser ? false : "SKIP no playwright" }, () => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/navflash1_gate.py")], { encoding: "utf8", timeout: 900000 });
  const lines = (r.stdout || "").trim().split("\n");
  const sum = JSON.parse(lines.pop() || "{}");
  const bad = lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((x) => x && !x.ok).map((x) => x.page + " " + x.run + ": " + x.why);
  assert.deepEqual(bad, [], "failing runs");
  assert.equal(r.status, 0, (r.stderr || "").slice(-500));
  assert.equal(sum.runs, 44); assert.equal(sum.fail, 0); assert.equal(sum.notrun, 0);
});
