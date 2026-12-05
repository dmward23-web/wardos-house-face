/* CUSTWIDE1 (0015 round 2, Dec 5) · Alfred PR24 1c9dfc8a NO-GO #1 (P0) and #2: 13 of 18 custody phrasings painted on the
   hub Hayes tile (KIDNEXT1 lifts a kid's today rows onto the wall) and on kid-hayes.html. Fix: NOCUST_RX in
   house-face-law.js widens to to/at/from/back from/overnight at a parent's, w/ a parent, a parent's weekend, parenting
   time, kid or weekend exchange/swap, pickup from a parent and GAL; hub-compose.js runs every row, every string field,
   through HouseFaceLaw.isCustody before it can become a tile's next (no law loaded = no row).
   Must-keep rows (Mother's Day, a parent's birthday, swaps and exchanges that are not about the kids, weekend sports)
   still paint, so the law can't pass by dropping everything.
   Real browser (scripts/qa/custwide1.py), paired hub and kid-hayes.html, neutral fixture, frozen Saturday 7:04 AM.
   Can fail: 7e2f7604 (PR24 + CAMTAP1) and main 4b9c4909 paint custody rows on both pages (red); CUSTOFF (the hub
   custody gate removed) paints the field-only rows on the hub tile (red). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = process.env.WARDOS_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };

const CUSTODY = ["Hayes to Mom's for the weekend", "Hayes at Mom's", "Drop Hayes at mom's", "Hayes back from Mom's",
  "Hayes overnight at Mom's", "Hayes to Dad's", "Kids to Mom's 5pm", "Hayes handoff", "Exchange kids at school",
  "Hayes pickup from Mom", "Hayes w/ Mom", "Hayes Mom weekend", "Hayes to mother's", "Hayes swap weekend",
  "Hayes GAL visit", "Hayes parenting time", "Staying at Dad's tonight", "Switch weekends", "Picking up from Dad"];
const KEEP = ["Hayes Mother's Day card craft", "Hayes Mom's birthday dinner", "Hayes Father's Day breakfast",
  "Hayes swap shoes for cleats", "Hayes exchange library books", "Hayes weekend Lego build", "Card for Dad's birthday",
  "Mother's Day brunch", "Gallon of milk", "Exchange gift at the party", "Weekend soccer", "Pickup at school 3:00",
  "Hayes basketball \u00b7 Team Blue @ Northside (away)", "Dinner at Grandma's", "Gift to Mom for her birthday"];

function law() {
  const g = {}; g.window = g;
  vm.createContext(g);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "house-face-law.js"), "utf8"), g);
  return g.HouseFaceLaw;
}

test("CUSTWIDE1 · isCustody drops every custody phrasing and keeps the must-keep rows", () => {
  const L = law();
  for (const t of CUSTODY) assert.equal(L.isCustody(t), true, "custody phrasing passes the law: " + JSON.stringify(t));
  for (const t of KEEP) assert.equal(L.isCustody(t), false, "must-keep row dropped by the law: " + JSON.stringify(t));
});

test("CUSTWIDE1 · hub-compose custody gate: any string field, nested, and fail closed with no law", () => {
  const load = (withLaw) => {
    const g = {}; g.window = g;
    vm.createContext(g);
    if (withLaw) vm.runInContext(fs.readFileSync(path.join(ROOT, "house-face-law.js"), "utf8"), g);
    vm.runInContext(fs.readFileSync(path.join(ROOT, "hub-compose.js"), "utf8"), g);
    assert.ok(g.HubComposeKidNext && typeof g.HubComposeKidNext.custodyRow === "function", "hub-compose.js exposes custodyRow");
    return g.HubComposeKidNext.custodyRow;
  };
  const c = load(true);
  assert.equal(c({ what: "Hayes plan", when: "Sat \u00b7 9:00" }), false, "a neutral row is kept");
  assert.equal(c({ what: "Hayes plan", notes: "to Mom's after" }), true, "notes field");
  assert.equal(c({ what: "Hayes plan", where: "Mom's house" }), true, "where field");
  assert.equal(c({ what: "Hayes plan", meta: { extra: ["x", "w/ Dad"] } }), true, "nested field");
  assert.equal(c({ what: "Hayes Mother's Day card craft" }), false, "must-keep row");
  assert.equal(load(false)({ what: "Hayes plan" }), true, "no law loaded: fail closed");
});

/* The browser path also cleans the feed in WardKids, so the hub gate is the backstop for any row that reaches
   hub-compose raw. Prove the backstop on its own: a raw custody row at 9:00 must never be soonest().
   Can fail: CUSTOFF (the custodyRow call in soonest removed) returns the 9:00 custody row (red). */
test("CUSTWIDE1 · hub-compose soonest() never picks a raw custody row (backstop behind the feed clean)", () => {
  const g = { HouseScene: { now: () => new Date("2026-12-05T07:04:00-06:00") }, WardKids: { _data: { asOfIso: "2026-12-05" } },
    HouseEventDisplay: { summarize: (row) => ({ title: String(row.what || ""), time: "" }) } };
  g.window = g;
  vm.createContext(g);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "house-face-law.js"), "utf8"), g);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "hub-compose.js"), "utf8"), g);
  const next = g.HubComposeKidNext && g.HubComposeKidNext.soonest;
  assert.equal(typeof next, "function", "hub-compose.js exposes soonest");
  const game = { kind: "event", when: "Sat \u00b7 1:05", what: "Basketball game" };
  for (const t of CUSTODY) {
    const v = next({ today: [{ kind: "event", when: "Sat \u00b7 9:00", what: t }, game] }, "kid", false);
    assert.ok(v && v.title === "Basketball game", "raw custody row became next: " + JSON.stringify(t) + " -> " + JSON.stringify(v));
    const f = next({ today: [{ kind: "event", when: "Sat \u00b7 9:00", what: "Plan", notes: t }, game] }, "kid", false);
    assert.ok(f && f.title === "Basketball game", "raw custody notes became next: " + JSON.stringify(t) + " -> " + JSON.stringify(f));
  }
  const k = next({ today: [{ kind: "event", when: "Sat \u00b7 9:00", what: "Mother's Day card craft" }, game] }, "kid", false);
  assert.ok(k && k.title === "Mother's Day card craft", "must-keep row is next " + JSON.stringify(k));
});

test("CUSTWIDE1 · hub Hayes tile and kid-hayes.html paint no custody row, in any field; must-keep rows still paint", { ...SKIP, timeout: 300000 }, () => {
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/custwide1.py")], { encoding: "utf8", timeout: 280000, maxBuffer: 1 << 22, env: { ...process.env, WARDOS_ROOT: ROOT } });
  assert.equal(p.status, 0, "custwide1.py exit " + p.status + " " + String(p.stderr).slice(-600));
  const r = JSON.parse(p.stdout.trim().split("\n").pop());
  for (const pg of ["sheet-index.html", "kid-hayes.html"]) {
    for (const sc of ["custody", "fields", "keep", "keep2"]) {
      const o = r[sc + "|" + pg];
      assert.ok(o && o.fed, sc + "|" + pg + ": the kids feed never loaded (fixture precondition)");
      assert.deepEqual(o.errors, [], sc + "|" + pg + ": page errors");
      assert.deepEqual(o.leaks, [], sc + "|" + pg + ": custody rows painted " + JSON.stringify(o.leaks) + " " + JSON.stringify(o.hayes));
    }
    for (const sc of ["custody", "fields"]) {
      const o = r[sc + "|" + pg];
      assert.ok(o.game, sc + "|" + pg + ": the 1:05 game must still show (the law can't pass by blanking the page)");
      if (pg === "sheet-index.html") {
        assert.equal(o.hayes && o.hayes.time, "1:05", sc + ": with every custody row dropped the game is next " + JSON.stringify(o.hayes));
        assert.equal(o.hayes.title, "Basketball \u00b7 Northside", sc + ": hayes title " + JSON.stringify(o.hayes));
      }
    }
  }
  /* must-keep: the soonest keep row is the hub tile's next; kid-hayes shows each one */
  assert.deepEqual(r["keep|sheet-index.html"].kept, ["Qk00"], "keep: hub tile " + JSON.stringify(r["keep|sheet-index.html"].hayes));
  assert.equal(r["keep|sheet-index.html"].hayes.time, "9:10", "keep: hub time " + JSON.stringify(r["keep|sheet-index.html"].hayes));
  assert.deepEqual(r["keep2|sheet-index.html"].kept, ["Qk03"], "keep2: hub tile " + JSON.stringify(r["keep2|sheet-index.html"].hayes));
  assert.deepEqual(r["keep|kid-hayes.html"].kept, ["Qk00", "Qk01", "Qk02"], "keep: kid-hayes dropped a must-keep row");
  assert.deepEqual(r["keep2|kid-hayes.html"].kept, ["Qk03", "Qk04", "Qk05"], "keep2: kid-hayes dropped a must-keep row");
});
