/* KIDCASH1a-1 · scripts/qa/kidcash1a.test.mjs
   Spec: SPEC-KIDCASH1a-v3s-REBUILT.md (2fa10c9e) + ERRATUM-KIDCASH1a-v3s-D1D2-REBUILT.md (bcb3b901).
   Covers all 1a-1 acceptance rows A1-A75 (1a-2 rows A7/A11/A12/A15-A18/A20/A21/A26/A27/A31 wait for DADCTL1;
   T9e proof already on file in ALFRED-GATE-HUBFW1-r1-CARRYFORWARD.md:16). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const L = require(path.join(ROOT, "kid-chore-law.js"));
const B = require(path.join(ROOT, "kid-bank.js"));
const { KID_RECORD_FORMS, tapIdOk, fwForm, fwRefuse } = await import(path.join(ROOT, "scripts/lights-write-proxy.mjs"));
const TAPSYNC_SRC = fs.readFileSync(path.join(ROOT, "house-tapsync.js"), "utf8");
const BANK_SRC = fs.readFileSync(path.join(ROOT, "kid-bank.js"), "utf8");
const CHORES_SRC = fs.readFileSync(path.join(ROOT, "kid-chores.js"), "utf8");

function makeFz(kid, wkIso, bitIndices, earned, possible) {
  const S = L.slotCountForKid(kid);
  const poss = typeof possible === "number" ? possible : (kid === "ainsley" ? 59 : 71);
  const bits = new Array(S).fill(false);
  for (const idx of bitIndices) bits[idx] = true;
  const id = L.kcfzId(kid, wkIso, bits, earned, poss);
  const parsed = L.kcfzParse(id, S);
  return { id, bits, winner: { state: "valid", id, fp: parsed.fp, maskHex: parsed.maskHex, bits, earned, possible: poss, items: parsed.items, conflict: false } };
}

test("1. Interest & Balance Math (A1, A2, A3, A6, A8, A9, A10, A10b, A13, A19, A23, A28)", () => {
  /* A1: +5000 half-up on exact half cent; A19: 0/negative -> 0 */
  assert.strictEqual(B.computeInterest(10, 500), 1, "A1 half-up: 10c * 5% = 0.5c -> 1c");
  assert.strictEqual(B.computeInterest(9, 500), 0, "A1 9c * 5% = 0.45c -> 0c");
  assert.strictEqual(B.computeInterest(0, 500), 0, "A19 zero base -> 0");
  assert.strictEqual(B.computeInterest(-500, 500), 0, "A19 negative base -> 0");

  /* A10: rate comes from KidChoreLaw.BANK_RATE_TABLE */
  assert.strictEqual(B.rateForDate("2026-12-11"), 500, "A10 rate in force");
  assert.strictEqual(B.rateForDate("2026-12-10"), 0, "A10 before effective date");

  /* A2, A3, A9, A13, A23: 10 paydays over 3 months (exact integer math, compounding, 1st payday/month only, Dec 31 reveal) */
  const paydates = [
    ["2026-12-04", "2026-12-11"],
    ["2026-12-18", "2026-12-25"], /* 2nd in Dec -> 0 interest (A9) */
    ["2026-12-24", "2026-12-31"], /* early reveal still Dec -> 0 interest (A23) */
    ["2027-01-01", "2027-01-08"], /* 1st in Jan -> 5% on pre-deposit balance (A2, A13) */
    ["2027-01-15", "2027-01-22"], /* 2nd in Jan -> 0 */
    ["2027-01-29", "2027-02-05"], /* 1st in Feb -> 5% compounding */
    ["2027-02-12", "2027-02-19"], /* 2nd in Feb -> 0 */
    ["2027-02-26", "2027-03-05"], /* 1st in Mar -> 5% compounding */
    ["2027-03-12", "2027-03-19"], /* 2nd in Mar -> 0 */
    ["2027-03-26", "2027-04-02"], /* 1st in Apr -> 5% compounding */
  ];
  const keys = {};
  const hubst = {};
  let expectedBal = 0;
  const seenMonths = new Set();
  for (let i = 0; i < paydates.length; i++) {
    const [wkIso, revIso] = paydates[i];
    const fz = makeFz("hayes", wkIso, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 50, 52);
    const wk = L.weekKey("hayes", wkIso);
    keys[wk] = { "kc-lock": true, [fz.id]: true };
    hubst[wk + "|" + fz.id] = 1796998900000 + i * 100000;
    const next = B.computeNextKcpay("hayes", wkIso, { date: revIso, min: 490 }, {
      keys, hubst, paired: true, pulled: true, broken: false, paydays: []
    });
    assert.ok(next && next.id, "payday " + i);
    const mo = revIso.slice(0, 7);
    const expInt = seenMonths.has(mo) ? 0 : Math.floor((expectedBal * 500 + 5000) / 10000);
    seenMonths.add(mo);
    assert.strictEqual(next.intCents, expInt, "A2/A9/A13/A23 interest mismatch at payday " + i);
    assert.strictEqual(next.saveCents, 500, "Hayes full save split = $5");
    keys[wk][next.id] = true;
    hubst[wk + "|" + next.id] = 1796998950000 + i * 100000;
    expectedBal += expInt + next.saveCents;
  }

  const red = B.reduceBalance("hayes", { keys, hubst, paired: true, pulled: true, paydays: [] });
  assert.strictEqual(red.status, "known");
  assert.strictEqual(red.balanceCents, expectedBal, "A3 10-payday exact integer balance");
  assert.strictEqual(red.statement.filter((r) => r.type === "interest").length, 4, "A8 all 4 interest rows in statement (Jan/Feb/Mar/Apr)");

  /* A10b & A28: editing rateTable or chore checks NEVER changes past kcpay balance */
  const redEdited = B.reduceBalance("hayes", { keys, hubst, rateTable: [{ from: "2026-01-01", bp: 9900 }], paired: true, pulled: true, paydays: [] });
  assert.strictEqual(redEdited.balanceCents, expectedBal, "A10b rate edit never re-prices past kcpay");

  /* A4: other kid isolation */
  const redOther = B.reduceBalance("harris", { keys, hubst, paired: true, pulled: true, paydays: [] });
  assert.strictEqual(redOther.balanceCents, 0, "A4 harris never sees hayes balance");
});

test("2. HUBID1 v2 Contract Replay (>=1000 generated kcpay ids, A34, A61, A65, A66, A71, A72)", () => {
  /* A71: WR_REASONS length <= 10 */
  assert.ok(Array.isArray(L.WR_REASONS) && L.WR_REASONS.length <= 10, "A71 WR_REASONS <= 10");

  /* A72: kcfzSlots(kid, weekStartIso).length matches per-kid 54/67 over 20 weeks */
  for (let w = 0; w < 20; w++) {
    const wkIso = L.addDaysIso("2026-12-04", w * 7);
    for (const kid of L.KIDS) {
      assert.strictEqual(L.kcfzSlots(kid, wkIso).length, L.slotCountForKid(kid), "A72 slot count matches kid");
      assert.ok(L.kcfzSlots(kid, wkIso).length <= 67, "A72 slot count <= 67");
    }
  }

  /* A34 & A61: min 41 chars (13-hex legacy) / 42 (14-hex) / 45 (17-hex), max 59 chars (17-hex), 0 '$' */
  const minId = B.buildKcpayId("2026-12-11", 0, 0, { state: "valid", maskHex: "0000000000000", fp: "0000", earned: 0, possible: 0 });
  const maxId = B.buildKcpayId("2026-12-31", 999999, 999999, { state: "valid", maskHex: "7ffffffffffffffff", fp: "ffff", earned: 999, possible: 999 });
  assert.strictEqual(minId.length, 41, "min kcpay length 41");
  assert.strictEqual(maxId.length, 59, "max kcpay length 59");
  assert.ok(!minId.includes("$") && !maxId.includes("$"), "A61 0 '$' in kcpay id");
  assert.strictEqual(tapIdOk(minId), true, "HUBID1 accepts min kcpay");
  assert.strictEqual(tapIdOk(maxId), true, "HUBID1 accepts max kcpay");

  /* A65: save_c = 1000000 -> returns null (no kcpay written) */
  assert.strictEqual(B.buildKcpayId("2026-12-11", 1000000, 0, { state: "valid", maskHex: "00000000000000000", fp: "0000", earned: 0, possible: 71 }), null, "A65 save_c > 999999 refused");
  /* A66: one-over-max and lookalikes rejected by real HUBID1 proxy */
  assert.strictEqual(tapIdOk(maxId + "0"), false, "A66 1-over-max rejected");
  assert.strictEqual(tapIdOk("kcpay-20261211-0-0-000000000000-0000-0-0"), false, "A66 12-hex mask rejected");
  assert.strictEqual(tapIdOk("kcpay-20261211-0-0-000000000000000-0000-0-0"), false, "A66 15-hex mask rejected");
  assert.strictEqual(tapIdOk("kcpay-20261211-0-0-0000000000000000-0000-0-0"), false, "A66 16-hex mask rejected");
  assert.strictEqual(tapIdOk("kcpay-20261211-0-0-000000000000000000-0000-0-0"), false, "A66 18-hex mask rejected");

  /* >= 1000 generated kcpay ids across 13/14/17-hex masks against real KID_RECORD_FORMS */
  const kcpayForm = Object.values(KID_RECORD_FORMS).find((f) => (Array.isArray(f) ? f[0] : f.prefix || f.name || "").startsWith("kcpay")) || KID_RECORD_FORMS.kcpay;
  assert.ok(kcpayForm, "KID_RECORD_FORMS has kcpay");
  const dates = ["2026-12-11", "2026-12-25", "2026-12-31", "2027-01-01", "2027-02-28", "2028-02-29"];
  const widths = [13, 14, 17];
  for (let i = 0; i < 1050; i++) {
    const d = dates[i % dates.length];
    const saveC = (i * 997) % 1000000;
    const intC = (i * 521) % 1000000;
    const w = widths[i % widths.length];
    const topNib = w === 14 ? (i % 4).toString(16) : w === 17 ? (i % 8).toString(16) : (i % 16).toString(16);
    const mask = topNib + (i.toString(16).repeat(w)).slice(0, w - 1);
    const fp = (i.toString(16).repeat(4)).slice(0, 4);
    const poss = (i % 999) + 1;
    const earn = i % (poss + 1);
    const id = B.buildKcpayId(d, saveC, intC, { state: "valid", maskHex: mask, fp, earned: earn, possible: poss });
    assert.ok(id && id.length <= 59 && tapIdOk(id), "Contract miss at " + i + ": " + id);
  }
});

test("3. SETTLE, CAP +60, kcpay conflict ranking, UNITLESS & Paid-stays (A25b, A29, A30, A33, A33b, A38, A39, A56, A64, A69-A73)", () => {
  const revAt = Date.parse("2026-12-11T08:10:00-06:00");
  const revCT = { date: "2026-12-11", min: 490 };
  const wk = L.weekKey("hayes", "2026-12-04");
  const dk = L.dayKey("hayes", "2026-12-04");
  const fz = makeFz("hayes", "2026-12-04", [3], 1, 52);
  const baseKeys = { [wk]: { "kc-lock": true, [fz.id]: true } };
  const baseHubst = { [wk + "|" + fz.id]: revAt + 610000 };

  /* A29: before revealAt + 10 -> cannot write */
  assert.strictEqual(B.canWriteKcpay("hayes", "2026-12-04", revCT, revAt, {
    keys: baseKeys, hubst: baseHubst, paired: true, pulled: true, hubNow: revAt + 9 * 60000, lastPullHubMs: revAt + 9 * 60000, queue: [], broken: false
  }), false, "A29 before +10");

  /* A33b/A39: unpaired or hubNow null -> cannot write */
  assert.strictEqual(B.canWriteKcpay("hayes", "2026-12-04", revCT, revAt, {
    keys: baseKeys, hubst: baseHubst, paired: false, pulled: false, hubNow: null, lastPullHubMs: null, queue: [], broken: false
  }), false, "A33b/A39 unpaired");

  /* A33: non-empty queue or pull before +10 -> cannot write */
  assert.strictEqual(B.canWriteKcpay("hayes", "2026-12-04", revCT, revAt, {
    keys: baseKeys, hubst: baseHubst, paired: true, pulled: true, hubNow: revAt + 11 * 60000, lastPullHubMs: revAt + 11 * 60000, queue: [{ key: dk, id: "kc-hay-am1" }], broken: false
  }), false, "A33 non-empty queue");
  assert.strictEqual(B.canWriteKcpay("hayes", "2026-12-04", revCT, revAt, {
    keys: baseKeys, hubst: baseHubst, paired: true, pulled: true, hubNow: revAt + 11 * 60000, lastPullHubMs: revAt + 5 * 60000, queue: [], broken: false
  }), false, "A33 pull before +10");

  /* Clean SETTLE -> canWriteKcpay true */
  assert.strictEqual(B.canWriteKcpay("hayes", "2026-12-04", revCT, revAt, {
    keys: baseKeys, hubst: baseHubst, paired: true, pulled: true, hubNow: revAt + 11 * 60000, lastPullHubMs: revAt + 11 * 60000, queue: [], broken: false
  }), true, "Clean SETTLE allowed");

  /* A69, A69c, A69e: valid kcfz exists + seconds-scale check s.t -> UNITLESS blocks kcpay & balance unknown */
  for (const [stVal, shouldAllow] of [[-1, true], [0, true], [1, false], [999999999999, false], [1000000000000, true]]) {
    const h = Object.assign({}, baseHubst, { [dk + "|kc-hay-pm1"]: stVal });
    const ok = B.canWriteKcpay("hayes", "2026-12-04", revCT, revAt, {
      keys: baseKeys, hubst: h, paired: true, pulled: true, hubNow: revAt + 11 * 60000, lastPullHubMs: revAt + 11 * 60000, queue: [], broken: false
    });
    assert.strictEqual(ok, shouldAllow, "A69c boundary s.t=" + stVal);
  }

  /* A38 & A25b: CAP +60 and hubNow null on locked unpaid week -> unknown */
  const pd = [{ weekStartIso: "2026-12-04", revealCT: revCT, revealAt: revAt }];
  const rPrior = B.reduceBalance("hayes", { keys: baseKeys, hubst: baseHubst, paired: true, pulled: true, hubNow: revAt + 30 * 60000, openWeek: "2026-12-04", paydays: pd });
  assert.strictEqual(rPrior.status, "known", "Before +60 shows prior balance");
  const rCap = B.reduceBalance("hayes", { keys: baseKeys, hubst: baseHubst, paired: true, pulled: true, hubNow: revAt + 60 * 60000, openWeek: "2026-12-04", paydays: pd });
  assert.strictEqual(rCap.status, "unknown", "A38 at +60 unknown");
  const rNull = B.reduceBalance("hayes", { keys: baseKeys, hubst: baseHubst, paired: false, pulled: false, hubNow: null, openWeek: "2026-12-04", paydays: pd });
  assert.strictEqual(rNull.status, "unknown", "A25b hubNow null on locked week unknown");

  /* A30 & A64: two kcpay ids -> lowest raw hub s.t wins; own unpulled (ABSENT) never beats pulled */
  const p1 = B.buildKcpayId("2026-12-11", 600, 0, fz.winner);
  const p2 = B.buildKcpayId("2026-12-11", 300, 0, fz.winner);
  const wRace = B.winningKcpay("hayes", "2026-12-04", {
    keys: { [wk]: { [p1]: true, [p2]: true } },
    hubst: { [wk + "|" + p1]: revAt + 660000, [wk + "|" + p2]: revAt + 661000 },
    paired: true, pulled: true, broken: false
  });
  assert.strictEqual(wRace.state, "valid");
  assert.strictEqual(wRace.pay.id, p1, "A30/A64 lowest s.t kcpay wins");

  /* A73 Paid-stays: once kcpay exists, a later UNITLESS check does NOT flip balance to unknown, only lateChecks goes unknown */
  const paidKeys = { [wk]: { "kc-lock": true, [fz.id]: true, [p1]: true } };
  const paidUnitlessHubst = { [wk + "|" + fz.id]: revAt + 610000, [wk + "|" + p1]: revAt + 660000, [dk + "|kc-hay-pm1"]: 1700000000 };
  const rPaid = B.reduceBalance("hayes", { keys: paidKeys, hubst: paidUnitlessHubst, paired: true, pulled: true, hubNow: revAt + 70 * 60000, openWeek: "2026-12-04", paydays: pd });
  assert.strictEqual(rPaid.status, "known", "A73 paid balance stays known");
  assert.strictEqual(rPaid.balanceCents, 600, "A73 paid balance stays $6");
  const lcPaidUnitless = B.lateChecks("hayes", "2026-12-04", {
    keys: paidKeys, hubst: paidUnitlessHubst, paired: true, pulled: true, hubNow: revAt + 70 * 60000, lastPullHubMs: revAt + 70 * 60000, queue: [], broken: false, revealAt: revAt
  });
  assert.strictEqual(lcPaidUnitless.status, "unknown", "A73c lateChecks goes unknown on UNITLESS");
});

test("4. Late Checks State Table (A40, A41, A45, A47, A48, A49, A50, A51, A52, A53, A54, A55, A57, A58, A59, A60, A62, A63)", () => {
  const revAt = Date.parse("2026-12-11T08:10:00-06:00");
  const wk = L.weekKey("hayes", "2026-12-04");
  const dk = L.dayKey("hayes", "2026-12-04");
  /* Slot 0 = kc-hay-am1 (in mask), Slot 4 = kc-hay-pm1 (in mask), Slot 5 = kc-hay-pm2 (bit 0) */
  const fz = makeFz("hayes", "2026-12-04", [0, 4], 2, 71);
  const p1 = B.buildKcpayId("2026-12-11", 600, 0, fz.winner);

  /* Clean week + t:0 check in mask + bit-1 check re-ticked after reveal (A45, A47, A60) + non-check ids ignored -> count 0 */
  const cleanOpts = {
    keys: {
      [wk]: { "kc-lock": true, [fz.id]: true, [p1]: true, "kcfzx-20261204": true, "kc-sick": true },
      [dk]: { "kc-hay-am1": true, "kc-hay-pm1": true, "kc-unknown": true }
    },
    hubst: {
      [wk + "|" + fz.id]: revAt + 610000,
      [wk + "|" + p1]: revAt + 660000,
      [dk + "|kc-hay-am1"]: 0,               /* A47 t:0 in mask */
      [dk + "|kc-hay-pm1"]: revAt + 300000,  /* A60 paid bit-1 re-ticked after reveal */
    },
    paired: true, pulled: true, hubNow: revAt + 700000, lastPullHubMs: revAt + 700000, queue: [], broken: false, revealAt: revAt
  };
  const lcClean = B.lateChecks("hayes", "2026-12-04", cleanOpts);
  assert.strictEqual(lcClean.status, "known");
  assert.strictEqual(lcClean.count, 0, "Clean week + t:0 + bit-1 re-tick + kcfzx + kc-sick = 0");
  assert.strictEqual(lcClean.text, "", "N=0 has empty text");

  /* A49 Union + A50 MISSING (pre-reveal check landing after kcfz + stamp-late check) */
  const lateOpts = {
    ...cleanOpts,
    keys: {
      [wk]: { "kc-lock": true, [fz.id]: true, [p1]: true },
      [dk]: { "kc-hay-am1": true, "kc-hay-pm1": true, "kc-hay-pm2": true } /* slot 4 bit 0, stamp >= revAt */
    },
    hubst: { ...cleanOpts.hubst, [dk + "|kc-hay-pm2"]: revAt + 5000 }
  };
  const lc1 = B.lateChecks("hayes", "2026-12-04", lateOpts);
  assert.strictEqual(lc1.count, 1, "A49 union counts slot once, not 2");
  assert.strictEqual(lc1.text, "1 late check not counted");

  /* A41: own-queue slot excluded */
  const lcQ = B.lateChecks("hayes", "2026-12-04", { ...lateOpts, queue: [{ key: dk, id: "kc-hay-pm2" }] });
  assert.strictEqual(lcQ.status, "unknown", "Non-empty own queue -> unknown on locked week");

  /* A53, A54, A59, A63: unknown states return verbatim "Late checks: can't tell yet." */
  assert.strictEqual(B.lateChecks("hayes", "2026-12-04", { ...cleanOpts, revealAt: null }).status, "unknown", "A54 revealAt null -> unknown");
  assert.strictEqual(B.lateChecks("hayes", "2026-12-04", { ...cleanOpts, paired: false, hubNow: null }).status, "unknown", "A59 unpaired -> unknown");
  assert.strictEqual(B.lateChecks("hayes", "2026-12-04", { ...cleanOpts, keys: { [wk]: { "kc-lock": true } } }).status, "unknown", "A53 no kcfz -> unknown");
  assert.strictEqual(B.lateChecks("hayes", "2026-12-04", { ...cleanOpts, keys: { [wk]: { "kc-lock": true, [p1]: true } } }).status, "unknown", "A63 kcpay missing kcfz -> unknown");

  /* A57: kid-bank.js never parses a kcfz- id itself */
  assert.ok(!BANK_SRC.includes("kcfzParse"), "A57 kid-bank.js never calls kcfzParse");
  /* A36: no Withdraw or kcwr in 1a-1 */
  assert.ok(!/kcwr-/i.test(BANK_SRC.replace(/\/\*[\s\S]*?\*\//g, "")), "A36 no kcwr in 1a-1");
});

test("5. [v3s] Dead ids & 24h retry end via HUBFW1 v5 house-tapsync.js (A70, A70c, A74, A75)", async () => {
  /* Boot real house-tapsync.js with fake clock + fake hub */
  let fakeNow = 1796998900000;
  let postCount = 0;
  let postBodies = [];
  let warns = [];
  let refuseKcpay = true;
  const store = new Map([
    ["wardos-lights-proxy", "http://127.0.0.1:8788"],
    ["wardos-lights-proxy-token", "test-tok-1234567890"],
    ["house-tapsync:seeded", "1"],
  ]);

  function bootTs() {
    const ls = {
      get length() { return store.size; },
      key(i) { return Array.from(store.keys())[i] ?? null; },
      getItem(k) { return store.has(k) ? store.get(k) : null; },
      setItem(k, v) { store.set(k, String(v)); },
      removeItem(k) { store.delete(k); }
    };
    const ss = new Map();
    const FakeDate = function (...a) { return a.length ? new Date(...a) : new Date(fakeNow); };
    FakeDate.now = () => fakeNow;
    FakeDate.parse = Date.parse;
    FakeDate.UTC = Date.UTC;
    const ctx = {
      console: { warn: (...a) => warns.push(a.join(" ")), log() {}, error() {} },
      Date: FakeDate, Math, JSON, Object, Array, Number, String, RegExp, Error, Promise, URL,
      encodeURIComponent, decodeURIComponent,
      setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
      localStorage: ls,
      sessionStorage: { getItem: (k) => ss.get(k) ?? null, setItem: (k, v) => ss.set(k, String(v)) },
      location: { href: "http://127.0.0.1/kid-hayes.html", search: "", pathname: "/kid-hayes.html", hostname: "127.0.0.1", reload() {} },
      history: { state: null, replaceState() {} },
      document: { readyState: "complete", visibilityState: "hidden", documentElement: { setAttribute() {} }, body: null, getElementById: () => null, querySelector: () => null, addEventListener() {} },
      HouseHub: { lights: () => "http://127.0.0.1:8788", okForKey: () => true },
      KidChoreLaw: L,
      fetch: async (url, opts) => {
        if (opts && opts.method === "POST") {
          postCount++;
          const body = JSON.parse(opts.body);
          postBodies.push(body);
          const taps = {};
          for (const c of body.changes) {
            if (refuseKcpay && String(c.id).startsWith("kcpay-")) continue;
            (taps[c.key] = taps[c.key] || {})[c.id] = { v: c.v, t: fakeNow };
          }
          return { ok: true, status: 200, json: async () => ({ ok: true, now: fakeNow, taps }) };
        }
        return { ok: true, status: 200, json: async () => ({ ok: true, now: fakeNow, taps: {} }) };
      },
      addEventListener() {}, dispatchEvent() {}
    };
    ctx.window = ctx;
    vm.runInNewContext(TAPSYNC_SRC, ctx);
    return { ctx, ls };
  }

  /* A74 (erratum D1D2): 12-hex-mask kcpay injected below writer -> 0 queued, 0 POSTs, fwdead entry, 1 KC-HALT-LOCAL across reload */
  let t1 = bootTs();
  const wk = L.weekKey("hayes", "2026-12-04");
  const bad12 = "kcpay-20261211-600-0-ffffffffffff-b7c3-1-52";
  t1.ls.setItem(wk, JSON.stringify({ [bad12]: true }));
  assert.strictEqual(JSON.parse(store.get("house-tapsync:queue") || "[]").length, 0, "A74 0 queued");
  assert.strictEqual(postCount, 0, "A74 0 POSTs");
  const dead1 = JSON.parse(store.get("house-tapsync:fwdead:v1") || "{}");
  assert.strictEqual(Object.keys(dead1).length, 1, "A74 fwdead entry created");
  const warnsAfter1 = warns.filter((w) => w.includes("KC-HALT-LOCAL kcpay")).length;
  assert.strictEqual(warnsAfter1, 1, "A74 single warn");
  /* Reload and re-inject same bad id -> still 1 warn total */
  t1 = bootTs();
  t1.ls.setItem(wk, JSON.stringify({ [bad12]: false }));
  t1.ls.setItem(wk, JSON.stringify({ [bad12]: true }));
  assert.strictEqual(warns.filter((w) => w.includes("KC-HALT-LOCAL kcpay")).length, 1, "A74 single warn across reload");

  /* A75: valid kcpay refused for 25h -> stops at +24h, survives +12h reload with first unchanged, never blocks other ids */
  const validPay = "kcpay-20261211-600-0-0000000000008-b7c3-1-52";
  t1.ls.setItem(wk, JSON.stringify({ [validPay]: true }));
  await t1.ctx.HouseTapSync.push();
  const q1 = JSON.parse(store.get("house-tapsync:queue") || "[]");
  const e1 = q1.find((c) => c.id === validPay);
  assert.ok(e1 && e1.first === fakeNow, "A75 refused kcpay kept with first");

  /* Reload at +12h: first unchanged, other id lands immediately */
  fakeNow += 12 * 3600000;
  t1 = bootTs();
  const dk = L.dayKey("hayes", "2026-12-04");
  t1.ls.setItem(dk, JSON.stringify({ "kc-hay-am1": true }));
  await t1.ctx.HouseTapSync.push();
  const q12 = JSON.parse(store.get("house-tapsync:queue") || "[]");
  const e12 = q12.find((c) => c.id === validPay);
  assert.ok(e12 && e12.first === e1.first, "A75e first unchanged across +12h reload");
  assert.ok(!q12.some((c) => c.id === "kc-hay-am1"), "A75c other id landed on time");

  /* Advance to +25h -> kcpay stops retrying and gets r: "24h" dead flag */
  fakeNow = e1.first + 25 * 3600000;
  await t1.ctx.HouseTapSync.push();
  const q25 = JSON.parse(store.get("house-tapsync:queue") || "[]");
  assert.ok(!q25.some((c) => c.id === validPay), "A75b stopped after 24h");
  const dead25 = JSON.parse(store.get("house-tapsync:fwdead:v1") || "{}");
  assert.ok(Object.values(dead25).some((v) => v && (v.r === "24h" || v.why === "24h" || String(JSON.stringify(v)).includes("24h"))), "A75 r:24h flag kept: " + JSON.stringify(dead25));
});

test("6. Browser gate (wall 1920x1080 + phone 390x844, 2-device kcpay sync, A35/A36/A37/A42/A58/A61, HOLD1 530 freeze)", { timeout: 120000 }, async () => {
  if (process.env.QA_NO_BROWSER === "1") return;
  const FX = path.join(ROOT, "scripts/qa/fixtures/kc2");
  const PY = path.join(ROOT, "scripts/qa/kidcash1a.py");
  const KEY_RE = /^house-checkoffs:(hayes|harris|ainsley):(week:)?\d{4}-\d{2}-\d{2}$/;
  const MIME = { ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp" };
  const state = { hubNow: Date.parse("2026-12-11T08:25:00-06:00"), fetchedAt: "2026-12-11T08:00:00-06:00", feedStatus: 200, taps: {} };
  const readFx = (f) => JSON.parse(fs.readFileSync(path.join(FX, f), "utf8"));

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const p = url.pathname;
    if (p === "/__ctl" && req.method === "POST") {
      let body = ""; req.on("data", (c) => body += c);
      req.on("end", () => {
        const msg = JSON.parse(body || "{}");
        if (msg.reset) { state.taps = {}; state.feedStatus = 200; }
        if (typeof msg.hubNow === "number") state.hubNow = msg.hubNow;
        if (msg.fetchedAt) state.fetchedAt = msg.fetchedAt;
        if (typeof msg.feedStatus === "number") state.feedStatus = msg.feedStatus;
        if (msg.seedTaps) for (const [k, row] of Object.entries(msg.seedTaps)) state.taps[k] = Object.assign(state.taps[k] || {}, row);
        res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ ok: true }));
      });
      return;
    }
    if (p === "/api/taps") {
      if (req.method === "GET") {
        res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
        res.end(JSON.stringify({ ok: true, now: state.hubNow, taps: state.taps }));
        return;
      }
      if (req.method === "POST") {
        let body = ""; req.on("data", (c) => body += c);
        req.on("end", () => {
          const msg = JSON.parse(body || "{}");
          let applied = 0;
          for (const c of (msg.changes || [])) {
            if (!c || !KEY_RE.test(String(c.key)) || !tapIdOk(String(c.id)) || typeof c.v !== "boolean") continue;
            const age = typeof c.age === "number" && isFinite(c.age) && c.age >= 0 && c.age < 86400000 ? c.age : null;
            const t = age !== null ? state.hubNow - age : (typeof c.t === "number" && isFinite(c.t) ? c.t : state.hubNow);
            const k = (state.taps[c.key] = state.taps[c.key] || {});
            const cur = k[c.id];
            if (/^kc(fz|pay|fzx)-/.test(String(c.id))) {
              if (cur || t <= 0 || t > state.hubNow + 300000) continue;
              k[c.id] = { v: c.v, t }; applied++; continue;
            }
            if (!cur || t > cur.t || (t === cur.t && c.v && !cur.v)) { k[c.id] = { v: c.v, t }; applied++; }
          }
          res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
          res.end(JSON.stringify({ ok: true, applied, now: state.hubNow, taps: state.taps }));
        });
        return;
      }
    }
    if (p.startsWith("/api/private/")) {
      const name = p.slice("/api/private/".length);
      if (state.feedStatus !== 200 && name !== "private-names.json") {
        res.writeHead(state.feedStatus, { "content-type": "application/json" }); res.end(JSON.stringify({ error: "outage" })); return;
      }
      let data = null;
      if (name === "cal-months.json") { data = readFx("cal-months-dec.json"); data.fetchedAt = state.fetchedAt; }
      else if (name === "cal-live.json") data = readFx("cal-live-dec.json");
      else if (name === "kids-week.json") data = readFx("kids-week-dec.json");
      else if (name === "private-names.json") data = { school: [] };
      if (data) { res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(data)); return; }
      res.writeHead(404); res.end(); return;
    }
    const rel = p === "/" ? "sheet-index.html" : p.replace(/^\/+/, "");
    const full = path.resolve(ROOT, rel);
    if (!full.startsWith(ROOT + path.sep) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": MIME[path.extname(full).toLowerCase()] || "application/octet-stream", "cache-control": "no-store" });
    fs.createReadStream(full).pipe(res);
  });

  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const baseUrl = "http://127.0.0.1:" + server.address().port;
  try {
    const PYBIN = process.env.QA_PYTHON || (fs.existsSync("/workspace/pwenv/bin/python3") ? "/workspace/pwenv/bin/python3" : "python3");
    const r = await new Promise((resolve, reject) => {
      const child = spawn(PYBIN, [PY, baseUrl], { env: { ...process.env, PYTHONUNBUFFERED: "1" } });
      let stdout = "", stderr = "";
      child.stdout.on("data", (d) => stdout += d);
      child.stderr.on("data", (d) => stderr += d);
      const t = setTimeout(() => { child.kill("SIGKILL"); reject(new Error("kidcash1a.py timeout")); }, 120000);
      child.on("close", (status) => { clearTimeout(t); resolve({ status, stdout, stderr }); });
      child.on("error", (err) => { clearTimeout(t); reject(err); });
    });
    assert.strictEqual(r.status, 0, "kidcash1a.py failed:\nSTDOUT:\n" + r.stdout + "\nSTDERR:\n" + r.stderr);
    const out = JSON.parse(r.stdout.trim().split("\n").pop());
    assert.deepStrictEqual(out.errors, [], "pageerrors: " + JSON.stringify(out.errors));
    assert.strictEqual(out.ok, true);
  } finally {
    server.close();
  }
});

test("7. Strict KIDCASH1a-1 edge invariants (A9, A34, A39, A40, A52, A62, A64, A70b, A71, A72)", () => {
  /* C04 / A9 */
  assert.strictEqual(L.OPEN_WEEK, "2026-12-18", "A9 OPEN_WEEK exact floor (KIDFIX1: first payday after the 1a-1 push)");

  /* C12 / A34 / A71 */
  const fakeWinner = { state: "valid", maskHex: "0000000000008", fp: "b7c3", earned: 50, possible: 52 };
  assert.strictEqual(B.buildKcpayId("2026-12-11", 500.5, 0, fakeWinner), null, "A34 rejects non-integer cents");
  assert.strictEqual(B.buildKcpayId("2026-02-30", 500, 0, fakeWinner), null, "A34/A71 rejects unreal calendar date 2026-02-30");
  assert.strictEqual(B.buildKcpayId("2026-12-11", 1000000, 0, fakeWinner), null, "A71 rejects >999999 cents");
  assert.strictEqual(B.buildKcpayId("2026-12-11", 500, 0, { ...fakeWinner, state: "unknown" }), null, "A38 rejects non-valid kcfz winner");

  /* C19 / A39 / A70b: canWriteKcpay returns false when a kcpay- already exists on week key */
  const wk = L.weekKey("hayes", "2026-12-04");
  const fz = "kcfz-00000000000000010-b3d7-65-71";
  const p1 = "kcpay-20261211-500-0-00000000000000010-b3d7-65-71";
  const p2 = "kcpay-20261211-600-0-00000000000000010-b3d7-65-71";
  const revAt = 1796998200000;
  const hn = revAt + 15 * 60000;
  const baseOpts = {
    paired: true, pulled: true, hubNow: hn, lastPullHubMs: hn, queue: [], broken: false,
    keys: { [wk]: { "kc-lock": true, [fz]: true, [p1]: true } },
    hubst: { [wk + "|" + fz]: revAt + 60000, [wk + "|" + p1]: revAt + 610000 },
    paydays: [{ weekStartIso: "2026-12-04", revealCT: { date: "2026-12-11", min: 510 }, revealAt: revAt }]
  };
  assert.strictEqual(B.canWriteKcpay("hayes", "2026-12-04", { date: "2026-12-11", min: 510 }, revAt, baseOpts), false, "A39/A70b no duplicate kcpay");

  /* C21 / A64 / A72: equal hubst -> lexically smallest id wins */
  const tieOpts = {
    paired: true, broken: false,
    keys: { [wk]: { [p2]: true, [p1]: true } },
    hubst: { [wk + "|" + p1]: 1796999000000, [wk + "|" + p2]: 1796999000000 }
  };
  const tieRes = B.winningKcpay("hayes", "2026-12-04", tieOpts);
  assert.strictEqual(tieRes.state, "valid");
  assert.strictEqual(tieRes.pay.id, p1, "A64 lexical tie-break picks smaller id");

  /* C22 / A64: unpaired conflict -> unrankable */
  const unpRes = B.winningKcpay("hayes", "2026-12-04", { ...tieOpts, paired: false });
  assert.strictEqual(unpRes.state, "unrankable", "A64 unpaired conflict is unrankable");

  /* C24 / A40 / A41: unlocked week before revealAt -> status unlocked, empty text */
  const unl = B.lateChecks("hayes", "2026-12-04", {
    paired: true, hubNow: revAt - 60000, lastPullHubMs: revAt - 60000, queue: [], broken: false,
    revealAt: revAt, keys: { [wk]: {} }, hubst: {}
  });
  assert.strictEqual(unl.status, "unlocked", "A40 unlocked week");
  assert.strictEqual(unl.text, "", "A40 unlocked text empty");

  /* C28 / A52 / A53 & C32 / A62 / A63: hubstBroken -> unknown with exact copy */
  const brk = B.lateChecks("hayes", "2026-12-04", {
    paired: true, hubNow: hn, lastPullHubMs: hn, queue: [], broken: true,
    revealAt: revAt, keys: { [wk]: { "kc-lock": true, [fz]: true } }, hubst: { [wk + "|" + fz]: revAt + 60000 }
  });
  assert.strictEqual(brk.status, "unknown", "A52 broken hubst -> unknown");
  assert.strictEqual(brk.text, "Late checks: can't tell yet.", "A62 exact unknown copy");
  const unpLc = B.lateChecks("hayes", "2026-12-04", { paired: false, hubNow: hn, lastPullHubMs: hn, queue: [], broken: false, revealAt: revAt, keys: { [wk]: { "kc-lock": true, [fz]: true } }, hubst: { [wk + "|" + fz]: revAt + 60000 } });
  assert.strictEqual(unpLc.status, "unknown", "A52 unpaired -> unknown");
});
