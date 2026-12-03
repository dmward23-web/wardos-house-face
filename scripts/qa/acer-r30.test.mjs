/* Round 30 gate. Synthetic tokens only. Clinical words are built from fragments so this file
   does not store a real session title. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const bit = (a, b) => a + b;

function bootLaw() {
  const ctx = {
    window: null,
    Intl,
    Date,
    document: { readyState: "complete", write() {}, documentElement: { getAttribute() { return null; }, setAttribute() {} } }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("house-event-display.js"), ctx);
  vm.runInContext(read("house-face-law.js"), ctx);
  return ctx;
}

function bootSaves() {
  const store = {};
  const ctx = {
    window: null,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); }
    },
    document: { readyState: "complete" },
    Date,
    Math
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("house-saves.js"), ctx);
  return ctx;
}

const FIELDS = ["what", "kind", "description", "notes", "location", "hint"];
const BOYS = ["hayes", "harris"];

test("r30 clinical prose is dropped for both boys before a title is written", () => {
  const ctx = bootLaw();
  const D = ctx.HouseEventDisplay;
  const Law = ctx.HouseFaceLaw;
  const token = bit("spe", "ech");
  for (const field of FIELDS) {
    for (const kid of BOYS) {
      const row = { what: "Homework", kind: "school", when: "Mon 10 · 4:00 PM", startIso: "2026-11-10T16:00:00-06:00" };
      row[field] = token;
      assert.equal(D.summarize(row, kid), null, field + " " + kid);
      const data = {
        kids: { [kid]: { today: [Object.assign({}, row)], hottest: Object.assign({}, row) } },
        boardStrip: { queue: [Object.assign({ kid }, row)] }
      };
      Law.cleanKidsWeek(data);
      const blob = JSON.stringify(data);
      assert.equal(data.kids[kid].today.length, 0, field + " stayed on " + kid);
      assert.equal(blob.includes(token), false, field + " still in the hub payload");
      assert.equal(/Homework/.test(JSON.stringify(data.kids[kid].today)), false);
    }
  }
});

test("r30 Ainsley and Dan keep their own future sessions", () => {
  const ctx = bootLaw();
  const D = ctx.HouseEventDisplay;
  const Law = ctx.HouseFaceLaw;
  const swim = { what: "Swim", kind: "appointment", when: "Fri 20 · 4:25 PM", startIso: "2026-11-20T16:25:00-06:00" };
  const dad = { what: "Conference", kind: "session", when: "Fri 20 · 2:00 PM", startIso: "2026-11-20T14:00:00-06:00" };
  assert.equal(D.summarize(swim, "ainsley"), null);
  assert.equal(D.summarize(dad, "dan"), null);
  const data = {
    kids: {
      ainsley: { today: [Object.assign({}, swim)], hottest: Object.assign({}, swim) },
      dan: { today: [Object.assign({}, dad)], hottest: Object.assign({}, dad) }
    },
    boardStrip: { queue: [Object.assign({ kid: "ainsley" }, swim), Object.assign({ kid: "dan" }, dad)] }
  };
  Law.cleanKidsWeek(data);
  assert.equal(data.kids.ainsley.today.length, 0);
  assert.equal(data.kids.dan.today.length, 0);
  const hub = JSON.stringify(data.boardStrip.queue);
  assert.equal(/Swim|Conference|School pickup/.test(hub), false);
  assert.equal(hub.includes("Appointment"), false);
});

test("r30 money names lose the whole money expression on add, read, and update", () => {
  const S = bootSaves().HouseSaves;
  for (const raw of ["allowance 50", "income 50", "jar 50"]) {
    assert.equal(S.add("hayes", raw, 0), null, raw);
    const kept = S.add("hayes", "Gem Jar", 3);
    S.update("hayes", kept.id, raw, 3);
    const names = S.list("hayes").map((x) => x.name);
    assert.equal(JSON.stringify(names), JSON.stringify(["Gem Jar"]), raw);
    S.remove("hayes", kept.id);
  }
  assert.equal(S.add("hayes", "$50 toy", 0).name, "toy");
  assert.equal(S.add("hayes", "Jar", 0).name, "Jar");
  assert.equal(S.add("hayes", "Gem Jar", 4).name, "Gem Jar");
});

test("r30 a stored priced toy loses the number on read", () => {
  const store = {};
  const ctx = {
    window: null,
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); }
    },
    document: { readyState: "complete" },
    Date,
    Math
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("house-saves.js"), ctx);
  store["house-saves:v1"] = JSON.stringify({
    hayes: [
      { id: "a", name: "allowance 50", need: 1 },
      { id: "b", name: "$50 toy", need: 1 },
      { id: "c", name: "Gem Jar", need: 2 }
    ]
  });
  const names = ctx.HouseSaves.list("hayes").map((x) => x.name);
  assert.equal(JSON.stringify(names), JSON.stringify(["toy", "Gem Jar"]));
});

test("r30 served data1 fixture has no session title, coach, or rate", () => {
  const raw = read("scripts/qa/fixtures/data1.events.json");
  assert.equal(/therap|clinical|provider|counsel/i.test(raw), false);
  assert.equal(/\$\s*\d/.test(raw), false);
  assert.equal(/Coach /.test(raw), false);
  assert.match(raw, /Ainsley swim/);
  assert.match(raw, /reading block/);
});

test("r30 missing feed copy is distinct from an empty next card", () => {
  const src = read("kid-world.js");
  assert.match(src, /Schedule not loaded · tap to retry/);
  assert.equal((src.match(/Schedule not loaded · tap to retry/g) || []).length >= 2, true);
  const kids = read("kids-data.js");
  assert.match(kids, /Nothing next/);
});

test("r30 today and month hide the stale leave-by anchor", () => {
  for (const f of ["sheet-today.html", "month.html"]) {
    assert.match(read(f), /a\.leaveby \{ display: none !important; \}/);
  }
});

test("r30 mercury home sits inside the inset and the visible type is 24px", () => {
  const css = read("mercury-run.css");
  assert.match(css, /\.hud \{[^}]*left: 64px/);
  assert.match(css, /\.hud \{[^}]*top: 64px/);
  assert.match(css, /font-size: 24px/);
  assert.match(css, /\.merc-home[\s\S]{0,240}min-width: 64px/);
  assert.match(read("mercury-run.html"), /house-hub\.js/);
});

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
}

test("r30 the save sheet has a Home control and the floor sizes", () => {
  const js = stripComments(read("house-home.js"));
  assert.match(js, /className = "wardos-home"/);
  assert.match(js, /left: "48px"/);
  assert.match(js, /top: "48px"/);
  assert.match(js, /width: "96px"/);
  assert.match(js, /height: "96px"/);
  assert.match(js, /home-key-light\.svg/);
  const saves = read("house-saves.js");
  assert.doesNotMatch(saves, /saves-home/);
  const css = read("house-engage.css");
  assert.match(css, /\.saves-add-name \{[\s\S]*min-height: 64px[\s\S]*font-size: 24px/);
  assert.match(css, /\.saves-add-save \{[\s\S]*min-height: 64px[\s\S]*font-size: 24px/);
  assert.match(css, /\.saves-list-del \{[\s\S]*width: 64px/);
  assert.match(css, /\.saves-sheet-title \{[\s\S]*font-size: 24px/);
});

test("r30 a kid subscene Home is not the hud rule at the origin", () => {
  const css = read("prism-face.css");
  assert.doesNotMatch(css, /html\.kw-root body\.kw-on \.kw-home \{/);
  const home = read("house-home.js");
  const paint = home.slice(home.indexOf("function paint"), home.indexOf("function mount"));
  const box = paint.slice(paint.indexOf("var box = {"), paint.indexOf("};"));
  assert.match(box, /left: "48px"/);
  assert.match(box, /top: "48px"/);
  assert.match(box, /width: "96px"/);
  assert.match(box, /height: "96px"/);
});

test("r30 expanded chores keep the option D day strip", () => {
  const html = read("sheet-chores.html");
  assert.match(html, /var iconW = 64/);
  assert.match(html, /var dayGap = 16/);
  assert.match(html, /daysW = circle \* 7 \+ dayGap \* 6/);
  assert.match(html, /overflow-y", "scroll"/);
  assert.match(read("prism-face.js"), /window\.fitChoreColumns/);
});

test("r30 kid rows keep a 16px gap and hub chips are 16px apart", () => {
  const kid = read("kid-world.js");
  const gap = kid.slice(kid.indexOf("function fitMustRows"), kid.indexOf("function paintPublicMusts"));
  assert.match(gap, /var gap = 16/);
  assert.match(read("prism-face.css"), /\.hub-lights-bulk \{[\s\S]*gap: 16px !important/);
  assert.match(read("sheet-index.html"), /\.hdr-right \{ display: flex; flex-direction: row; align-items: center; gap: 16px/);
});

test("r30 mercury buffer stays 1x at 1920 and keeps the smaller-screen floor", () => {
  const src = read("mercury-run.js");
  assert.match(src, /function wallNative\(w, h\) \{ return w >= 1920 && h >= 1080; \}/);
  assert.match(src, /wallNative\(w, h\) \? 1 :/);
  assert.match(src, /if \(wallNative\(w0, h0\)\) return;/);
  assert.match(src, /function floorDpr\(w\) \{ return Math\.min\(1\.35, devicePixelRatio \|\| 1, 1400 \/ w\); \}/);
  const css = read("mercury-run.css");
  assert.match(css, /\.hud \{[^}]*left: 64px/);
  assert.match(css, /\.hud \{[^}]*top: 64px/);
});

test("r30 month uses the pinned clock and a flat chip", () => {
  const html = read("month.html");
  assert.match(html, /function pinnedNow\(\)/);
  assert.match(html, /HouseScene\.now/);
  assert.doesNotMatch(html, /function ctToday\(\) \{[\s\S]{0,220}format\(new Date\(\)\)/);
  assert.match(html, /\.live-clock[\s\S]{0,180}text-shadow: none !important/);
});

test("r30 Ainsley has no jar add control", () => {
  const js = read("prism-face.js");
  assert.match(js, /data-kid"\) === "ainsley"\) \? "" : '<button type="button" class="prism-jar-plus"/);
});

const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";

test("r30 the open saves sheet keeps one shared home that a real tap can reach", { skip: browser ? false : "SKIP no playwright (QA_NO_BROWSER)" }, () => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/acer_r30_saves_home.py")], { encoding: "utf8", timeout: 120000 });
  assert.equal(r.status, 0, (r.stderr || "").slice(-800) + (r.stdout || "").slice(-400));
  const row = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.equal(row.modal, true, JSON.stringify(row));
  /* KIDJAR2 (Atlas ruling A, Dec 2 2026: KIDJAR1 stands on stage) · the stage "+" is hidden, the jar card opens the list, no text box */
  assert.equal(row.stage, true, "kid-hayes at 1920x1080 must be on the wall stage " + JSON.stringify(row));
  assert.equal(row.plusVisible, false, "the jar + must stay hidden on stage " + JSON.stringify(row));
  assert.equal(row.inputs, 0, "the stage saves sheet must have no text box " + JSON.stringify(row));
  assert.equal(row.shared, 1, JSON.stringify(row.homes));
  const home = row.home;
  assert.ok(home.left >= 48 && home.top >= 48, JSON.stringify(home));
  assert.ok(Math.abs(home.w - 96) <= 1 && Math.abs(home.h - 96) <= 1, JSON.stringify(home));
  assert.equal(home.hit, true, JSON.stringify(home));
  assert.equal(home.covered, false, JSON.stringify(home));
  assert.equal(row.reached, true, row.url);
  for (const extra of row.extras) {
    assert.ok(extra.left >= 48 && extra.top >= 48 && extra.right <= 1872 && extra.bottom <= 1032, JSON.stringify(extra));
    assert.equal(extra.hit, true, JSON.stringify(extra));
    assert.equal(extra.overlap, false, JSON.stringify(extra));
    assert.equal(extra.reached, true, JSON.stringify(extra));
  }
});
