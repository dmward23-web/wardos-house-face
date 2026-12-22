/* KIDCHORE1 r2 · Slice 1a Node unit tests for kid-chore-law.js */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { KID_RECORD_FORMS, tapIdOk } from "../lights-write-proxy.mjs";

const require = createRequire(import.meta.url);
const L = require("../../kid-chore-law.js");

function makeStorage(init = {}) {
  const m = new Map(Object.entries(init).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  return {
    get length() { return m.size; },
    key(i) { return Array.from(m.keys())[i] ?? null; },
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { m.set(k, String(v)); },
    removeItem(k) { m.delete(k); }
  };
}

test("1. Frozen config, verbatim Dec 21 locked L1 lists, 54/67 slots & DAD_ID_PREFIXES", () => {
  assert.equal(Object.isFrozen(L), true);
  assert.equal(Object.isFrozen(L.LISTS), true);
  assert.deepEqual(L.KIDS, ["hayes", "harris", "ainsley"]);
  assert.deepEqual(L.DAD_ID_PREFIXES, ["kc-sick", "kcdx-"]);
  assert.equal(L.isDadReservedId("kc-sick-20261204"), true);
  assert.equal(L.isDadReservedId("kcdx-1"), true);
  assert.equal(L.isDadReservedId("kc-hay-am1"), false);

  const expected = {
    ainsley: { am: 3, pm: 4, wk: 5, daily: 7, slots: 54, hexLen: 14, maxStars: 59 },
    hayes:   { am: 4, pm: 5, wk: 4, daily: 9, slots: 67, hexLen: 17, maxStars: 71 },
    harris:  { am: 4, pm: 5, wk: 4, daily: 9, slots: 67, hexLen: 17, maxStars: 71 },
  };
  for (const kid of L.KIDS) {
    const ex = expected[kid];
    assert.equal(L.LISTS[kid].am.length, ex.am);
    assert.equal(L.LISTS[kid].pm.length, ex.pm);
    assert.equal(L.LISTS[kid].wk.length, ex.wk);
    assert.equal(L.LISTS[kid].daily.length, ex.daily);
    assert.equal(L.LISTS[kid].pm.filter((x) => x.shower).length, 1);
    assert.equal(L.slotCountForKid(kid), ex.slots);
    assert.equal(L.maskHexLenForKid(kid), ex.hexLen);
    const slots = L.kcfzSlots(kid, "2026-12-04");
    assert.equal(slots.length, ex.slots);
    assert.equal(slots.reduce((a, b) => a + b.stars, 0), ex.maxStars);
  }
  assert.equal(L.LISTS.hayes.pm[0].label, "Feed bearded dragon + fresh water");
  assert.equal(L.LISTS.hayes.pm[4].label, "Bathroom check: wipe toilet seat + hang wet towel");
  assert.equal(L.LISTS.harris.am[1].label, "Get dressed, PJs in hamper + brush teeth");
  assert.equal(L.LISTS.harris.pm[4].label, "Bathroom check: wipe toilet seat + hang wet towel");
  assert.equal(L.LISTS.harris.wk[3].label, "Wipe boys' bathroom sink, counter + toilet");
  assert.equal(L.LISTS.ainsley.am[0].label, "Make bed + pick up bedroom floor");
  assert.equal(L.LISTS.ainsley.wk[0].label, "Fold own laundry + put clean clothes away");
  assert.equal(L.LISTS.ainsley.wk[4].label, "Pack bag for Mom's (chargers, swim gear, school stuff)");
});
test("2. FNV-1a 16-bit vectors (§0m M-1) + kid 52-id fingerprints", () => {
  assert.equal(L.fnv1a16(""), "9dc5");
  assert.equal(L.fnv1a16("a"), "292c");
  assert.equal(L.fnv1a16("foobar"), "f968");
  assert.equal(L.fnv1a16("a,b"), "6b46");
  assert.equal(L.fnv1a16("ab,c"), "9ce3");
  assert.equal(L.fnv1a16("a,bc"), "ab3f");

  for (const kid of L.KIDS) {
    const fp = L.kcfzFp(kid, "2026-12-04");
    assert.match(fp, /^[0-9a-f]{4}$/);
    /* Same config across different weeks => same fp */
    assert.equal(fp, L.kcfzFp(kid, "2026-12-18"));
  }
  /* Distinct kids have distinct fps */
  assert.notEqual(L.kcfzFp("hayes", "2026-12-04"), L.kcfzFp("harris", "2026-12-04"));
  assert.notEqual(L.kcfzFp("hayes", "2026-12-04"), L.kcfzFp("ainsley", "2026-12-04"));
});

test("3. HUBID1 contract replay (§0p P-2 / §0q Q-3): all 30 check ids, kc-lock, real kcfzId & kcfzxId", () => {
  const formByName = Object.fromEntries(KID_RECORD_FORMS.map((f) => [f.name, f.re]));
  for (const kid of L.KIDS) {
    for (const item of L.LISTS[kid].all) {
      assert.equal(formByName.check.test(item.id), true, "check id rejected: " + item.id);
      assert.equal(tapIdOk(item.id), true);
    }
  }
  assert.equal(formByName.lock.test(L.LOCK_ID), true);

  /* Replay all-0, all-1, and every single-bit mask (incl. high bits 53..66) across all 3 kids and 20 weeks */
  for (const kid of L.KIDS) {
    const S = L.slotCountForKid(kid);
    const W = L.maskHexLenForKid(kid);
    const maxStars = kid === "ainsley" ? 59 : 71;
    const patterns = [
      new Array(S).fill(false),
      new Array(S).fill(true),
      ...Array.from({ length: S }, (_, idx) => Array.from({ length: S }, (__, j) => j === idx))
    ];
    for (const bits of patterns) {
      const id = L.kcfzId(kid, "2026-12-04", bits, 0, maxStars);
      assert.ok(id, "kcfzId returned null");
      assert.equal(formByName.kcfz.test(id), true, "kcfz rejected by HUBID1: " + id);
      const parsed = L.kcfzParse(id, S);
      assert.ok(parsed);
      assert.equal(parsed.maskHex.length, W);
      assert.deepEqual(parsed.bits, bits);
      assert.equal(typeof parsed.maskBigInt, "bigint");
    }
    /* Edge earned/possible */
    for (const [e, p] of [[0, 0], [0, maxStars], [maxStars, maxStars], [999, 999]]) {
      const id = L.kcfzId(kid, "2026-12-04", new Array(S).fill(true), e, p);
      assert.equal(formByName.kcfz.test(id), true);
    }
    /* 20 weeks sample */
    let d = "2026-12-04";
    for (let w = 0; w < 20; w++) {
      assert.equal(L.kcfzSlots(kid, d).length, S);
      const xid = L.kcfzxId(d);
      assert.equal(formByName.kcfzx.test(xid), true, "kcfzx rejected: " + xid);
      assert.equal(xid.length, 14);
      d = L.addDaysIso(d, 7);
    }
  }
});

test("4. Strict kcfzParse & >53-bit BigInt masks: rejects uppercase, wrong width, padding bits (M57), tests bits 53..66 & merge", () => {
  const fp = L.kcfzFp("hayes", "2026-12-04");
  const fpAin = L.kcfzFp("ainsley", "2026-12-04");
  const valid = "kcfz-00000000000000001-" + fp + "-1-71";
  assert.ok(L.kcfzParse(valid, 67));
  assert.equal(L.kcfzParse(valid, 67).bits[0], true);
  assert.equal(L.kcfzParse(valid, 67).bits[1], false);

  /* Uppercase rejected */
  assert.equal(L.kcfzParse("kcfz-0000000000000000A-" + fp + "-1-71", 67), null);
  assert.equal(L.kcfzParse("kcfz-00000000000000001-" + fp.toUpperCase() + "-1-71", 67), null);
  /* Wrong fp length */
  assert.equal(L.kcfzParse("kcfz-00000000000000001-abc-1-71", 67), null);
  assert.equal(L.kcfzParse("kcfz-00000000000000001-abcde-1-71", 67), null);
  /* Wrong mask width */
  assert.equal(L.kcfzParse("kcfz-000000000001-" + fp + "-1-71", 67), null);
  assert.equal(L.kcfzParse("kcfz-0000000000000001-" + fp + "-1-71", 67), null);
  assert.equal(L.kcfzParse("kcfz-000000000000000001-" + fp + "-1-71", 67), null);
  assert.equal(L.kcfzParse("kcfz-00000000000001-" + fp + "-1-71", 67), null);
  /* Leading zeros on earned/possible */
  assert.equal(L.kcfzParse("kcfz-00000000000000001-" + fp + "-01-71", 67), null);
  assert.equal(L.kcfzParse("kcfz-00000000000000001-" + fp + "-1-071", 67), null);
  /* earned > possible */
  assert.equal(L.kcfzParse("kcfz-00000000000000001-" + fp + "-72-71", 67), null);
  /* Padding bits rejected (M57): Ainsley S=54 (bits 54..55=0), Hayes/Harris S=67 (bit 67=0) */
  assert.equal(L.kcfzParse("kcfz-80000000000000-" + fpAin + "-1-59", 54), null);
  assert.equal(L.kcfzParse("kcfz-40000000000000-" + fpAin + "-1-59", 54), null);
  const ainBit53 = L.kcfzParse("kcfz-20000000000000-" + fpAin + "-2-59", 54);
  assert.ok(ainBit53 && ainBit53.bits[53] === true && ainBit53.items === 1);
  assert.equal(L.kcfzParse("kcfz-80000000000000000-" + fp + "-1-71", 67), null);
  const hayBit66 = L.kcfzParse("kcfz-40000000000000000-" + fp + "-2-71", 67);
  assert.ok(hayBit66 && hayBit66.bits[66] === true && hayBit66.items === 1);
  /* Explicit high-bit (>53) round-trip & BigInt union/OR merge */
  const bLo = new Array(67).fill(false); bLo[0] = true; bLo[53] = true;
  const bHi = new Array(67).fill(false); bHi[54] = true; bHi[63] = true; bHi[66] = true;
  const hLo = L.kcfzMaskHex(bLo, 67);
  const hHi = L.kcfzMaskHex(bHi, 67);
  const merged = L.kcfzMergeMasks(hLo, hHi, 67);
  const mBits = L.kcfzBigIntToBits(L.kcfzHexToBigInt(merged, 67), 67);
  assert.deepEqual([mBits[0], mBits[52], mBits[53], mBits[54], mBits[63], mBits[65], mBits[66]], [true, false, true, true, true, false, true]);
  assert.equal(L.kcfzParse("kcfz-8000000000000-" + fp + "-1-50", 50), null);
  assert.equal(L.kcfzParse("kcfz-4000000000000-" + fp + "-1-50", 50), null);
  assert.ok(L.kcfzParse("kcfz-3000000000000-" + fp + "-1-50", 50));
});

test("5. hubStamp ABSENT / ZERO / number, broken store, own-queue ABSENT (§0n N-2/N-4, M85)", () => {
  const k = L.dayKey("hayes", "2026-12-04");
  const id = "kc-hay-pm1";
  const st = makeStorage({
    [L.HUBST_KEY]: {
      [k + "|" + id]: 1765000000000,
      [k + "|kc-hay-pm2"]: 0,
      [k + "|kc-hay-pm3"]: -5
    },
    [L.QUEUE_KEY]: [{ key: k, id: "kc-hay-pm4", v: true, t: 1765000000100 }]
  });
  assert.equal(L.hubStamp(k, id, { storage: st }), 1765000000000);
  assert.equal(L.hubStamp(k, "kc-hay-pm2", { storage: st }), L.ZERO);
  assert.equal(L.hubStamp(k, "kc-hay-pm3", { storage: st }), L.ZERO);
  assert.equal(L.hubStamp(k, "kc-hay-am1", { storage: st }), L.ABSENT);
  /* Own queue -> ABSENT even if hubst has an old entry (M85) */
  const st2 = makeStorage({
    [L.HUBST_KEY]: { [k + "|" + id]: 1765000000000 },
    [L.QUEUE_KEY]: [{ key: k, id, v: true, t: 1765000000999 }]
  });
  assert.equal(L.hubStamp(k, id, { storage: st2 }), L.ABSENT);
  /* Broken hubst store -> always ABSENT */
  assert.equal(L.hubStamp(k, id, { storage: st, broken: true }), L.ABSENT);
});

test("6. UNITLESS boundaries (§0q Q-2) and daily-key scope (§0q Q-1 / Q1a)", () => {
  const wedKey = L.dayKey("hayes", "2026-12-09");
  for (const [val, expected] of [
    [-1, false],
    [0, false],
    [1, true],
    [1765000000, true],
    [999999999999, true],
    [1000000000000, false]
  ]) {
    const st = makeStorage({ [L.HUBST_KEY]: { [wedKey + "|kc-hay-am1"]: val } });
    assert.equal(L.weekUnitless("hayes", "2026-12-04", { storage: st }), expected, "boundary " + val);
  }
});

test("7. kcfzWinner: none vs invalid (M63/M66), kcfzx ignored, ranking, kcpay lock (M64), unpaired/own-queue (M87), seconds-scale kcfz", () => {
  const wk = L.weekKey("hayes", "2026-12-04");
  const idA = L.kcfzId("hayes", "2026-12-04", new Array(67).fill(true), 65, 71);
  const idB = L.kcfzId("hayes", "2026-12-04", new Array(67).fill(false), 0, 71);
  const badFp = "kcfz-00000000000000000-0000-0-71";

  /* Only kcfzx present => state "none" (kcfzx- never collected) */
  let st = makeStorage({ [wk]: { "kcfzx-20261204": true } });
  assert.equal(L.kcfzWinner("hayes", "2026-12-04", { storage: st, paired: true, pulled: true }).state, "none");

  /* Only invalid/wrong-fp kcfz present => "unknown", never "none" */
  st = makeStorage({ [wk]: { [badFp]: true } });
  const wInv = L.kcfzWinner("hayes", "2026-12-04", { storage: st, paired: true, pulled: true });
  assert.equal(wInv.state, "unknown");
  assert.equal(wInv.reason, "invalid");

  /* Two valid kcfz: lower raw hub s.t wins; ZERO loses to positive ms; seconds-scale loses to ms */
  st = makeStorage({
    [wk]: { [idA]: true, [idB]: true },
    [L.HUBST_KEY]: { [wk + "|" + idA]: 1765500002000, [wk + "|" + idB]: 1765500001000 }
  });
  const wRank = L.kcfzWinner("hayes", "2026-12-04", { storage: st, paired: true, pulled: true });
  assert.equal(wRank.state, "valid");
  assert.equal(wRank.id, idB);
  assert.equal(wRank.conflict, true);

  /* ZERO vs positive ms -> positive ms wins */
  st = makeStorage({
    [wk]: { [idA]: true, [idB]: true },
    [L.HUBST_KEY]: { [wk + "|" + idA]: 0, [wk + "|" + idB]: 1765500005000 }
  });
  assert.equal(L.kcfzWinner("hayes", "2026-12-04", { storage: st, paired: true, pulled: true }).id, idB);

  /* Seconds-scale kcfz alone -> unknown; beside ms kcfz -> ms wins */
  st = makeStorage({
    [wk]: { [idA]: true },
    [L.HUBST_KEY]: { [wk + "|" + idA]: 1765500000 }
  });
  assert.equal(L.kcfzWinner("hayes", "2026-12-04", { storage: st, paired: true, pulled: true }).state, "unknown");

  st = makeStorage({
    [wk]: { [idA]: true, [idB]: true },
    [L.HUBST_KEY]: { [wk + "|" + idA]: 1765500000, [wk + "|" + idB]: 1765500005000 }
  });
  assert.equal(L.kcfzWinner("hayes", "2026-12-04", { storage: st, paired: true, pulled: true }).id, idB);

  /* M87: unpaired device or own kcfz queued => cannot rank => unknown */
  assert.equal(L.kcfzWinner("hayes", "2026-12-04", { storage: st, paired: false, pulled: true }).state, "unknown");
  const stQ = makeStorage({
    [wk]: { [idA]: true, [idB]: true },
    [L.HUBST_KEY]: { [wk + "|" + idA]: 1765500001000, [wk + "|" + idB]: 1765500002000 },
    [L.QUEUE_KEY]: [{ key: wk, id: idA, v: true, t: 1765500001000 }]
  });
  assert.equal(L.kcfzWinner("hayes", "2026-12-04", { storage: stQ, paired: true, pulled: true }).state, "unknown");

  /* kcpay lock (M64): kcpay names idA, lower-stamp idB arrives later => idA stays locked winner */
  const kcpayId = "kcpay-20261211-1000-500-" + idA.slice(5);
  st = makeStorage({
    [wk]: { [idA]: true, [idB]: true, [kcpayId]: true },
    [L.HUBST_KEY]: { [wk + "|" + idA]: 1765500009000, [wk + "|" + idB]: 1765500001000, [wk + "|" + kcpayId]: 1765500010000 }
  });
  const wLocked = L.kcfzWinner("hayes", "2026-12-04", { storage: st, paired: true, pulled: true });
  assert.equal(wLocked.state, "valid");
  assert.equal(wLocked.locked, true);
  assert.equal(wLocked.id, idA);
  assert.equal(wLocked.conflict, true);

  /* kcpay names missing kcfz -> unknown, never re-rank */
  st = makeStorage({
    [wk]: { [idB]: true, [kcpayId]: true },
    [L.HUBST_KEY]: { [wk + "|" + idB]: 1765500001000, [wk + "|" + kcpayId]: 1765500010000 }
  });
  assert.equal(L.kcfzWinner("hayes", "2026-12-04", { storage: st, paired: true, pulled: true }).state, "unknown");
});

test("8. canWriteKcfz (conditions 1-6, Q1c) and canWriteKcfzx (single-write M86)", () => {
  const wk = L.weekKey("hayes", "2026-12-04");
  const d0 = L.dayKey("hayes", "2026-12-04");
  const revealAt = L.ctToEpochMs("2026-12-11", 490);
  const after10 = revealAt + L.FREEZE_DELAY_MS;

  const clean = makeStorage({
    [d0]: { "kc-hay-pm1": true },
    [L.HUBST_KEY]: { [d0 + "|kc-hay-pm1"]: revealAt - 60000 }
  });
  const baseOpts = { storage: clean, paired: true, pulled: true, hubNow: after10, lastPullHubMs: after10 };
  assert.equal(L.canWriteKcfz("hayes", "2026-12-04", revealAt, baseOpts), true);
  /* Condition (1): unpaired */
  assert.equal(L.canWriteKcfz("hayes", "2026-12-04", revealAt, { ...baseOpts, paired: false }), false);
  /* Condition (2): hubNow < revealAt + 10 min */
  assert.equal(L.canWriteKcfz("hayes", "2026-12-04", revealAt, { ...baseOpts, hubNow: after10 - 1 }), false);
  /* Condition (3): own queue non-empty */
  assert.equal(L.canWriteKcfz("hayes", "2026-12-04", revealAt, { ...baseOpts, queue: [{ key: d0, id: "kc-hay-pm2", v: true, t: after10 }] }), false);
  /* Condition (4): pull before revealAt + 10 min */
  assert.equal(L.canWriteKcfz("hayes", "2026-12-04", revealAt, { ...baseOpts, lastPullHubMs: after10 - 1 }), false);
  /* Condition (5): missing hubst entry for a true slot */
  const noHubst = makeStorage({ [d0]: { "kc-hay-pm1": true } });
  assert.equal(L.canWriteKcfz("hayes", "2026-12-04", revealAt, { ...baseOpts, storage: noHubst }), false);
  /* Condition (6) / Q1c: seconds-scale check lands between attempts -> blocked */
  const unitlessSt = makeStorage({
    [d0]: { "kc-hay-pm1": true },
    [L.HUBST_KEY]: { [d0 + "|kc-hay-pm1"]: 1765000000 }
  });
  assert.equal(L.canWriteKcfz("hayes", "2026-12-04", revealAt, { ...baseOpts, storage: unitlessSt }), false);

  /* canWriteKcfzx (M86): writes once on conflict, false if already written or queued */
  const idA = L.kcfzId("hayes", "2026-12-04", new Array(67).fill(true), 65, 71);
  const idB = L.kcfzId("hayes", "2026-12-04", new Array(67).fill(false), 0, 71);
  const confSt = makeStorage({
    [wk]: { [idA]: true, [idB]: true },
    [L.HUBST_KEY]: { [wk + "|" + idA]: 1765500001000, [wk + "|" + idB]: 1765500002000 }
  });
  assert.equal(L.canWriteKcfzx("hayes", "2026-12-04", { storage: confSt, paired: true, pulled: true }), true);
  const alreadyWritten = makeStorage({
    [wk]: { [idA]: true, [idB]: true, "kcfzx-20261204": true },
    [L.HUBST_KEY]: { [wk + "|" + idA]: 1765500001000, [wk + "|" + idB]: 1765500002000 }
  });
  assert.equal(L.canWriteKcfzx("hayes", "2026-12-04", { storage: alreadyWritten, paired: true, pulled: true }), false);
});

test("9. Custody, turnover (14:59 vs 15:00), non-handoff Friday (M24), Dec 25 9:00 AM revealAt (M25/M33), late game (M5/M6)", () => {
  const calMonths = {
    fetchedAt: "2026-12-18T12:00:00-06:00",
    days: {
      "2026-12-03": { withDan: false },
      "2026-12-04": { withDan: true, danFrom: 900 },
      "2026-12-05": { withDan: true },
      "2026-12-06": { withDan: true },
      "2026-12-07": { withDan: true },
      "2026-12-08": { withDan: true },
      "2026-12-09": { withDan: true },
      "2026-12-10": { withDan: true },
      "2026-12-11": { withDan: true, danUntil: 900 },
      "2026-12-12": { withDan: false },
      "2026-12-17": { withDan: false },
      "2026-12-18": { withDan: true, danFrom: 900 },
      "2026-12-19": { withDan: true },
      "2026-12-20": { withDan: true },
      "2026-12-21": { withDan: true },
      "2026-12-22": { withDan: true },
      "2026-12-23": { withDan: true },
      "2026-12-24": { withDan: true },
      "2026-12-25": { withDan: true, danUntil: 540 },
      "2026-12-26": { withDan: false }
    }
  };
  const weeks = L.danWeeks(calMonths);
  assert.equal(weeks.length, 2);
  assert.equal(weeks[0].weekStartIso, "2026-12-04");
  assert.equal(weeks[0].endDateIso, "2026-12-11");
  assert.equal(weeks[1].weekStartIso, "2026-12-18");
  assert.equal(weeks[1].endDateIso, "2026-12-25");
  assert.equal(weeks[1].endMin, 540);

  /* Dec 25 revealAt = min(11:00 AM no-school, 9:00 AM handoff) = 9:00 AM (540) */
  const rev25 = L.revealForWeek("hayes", weeks[1], calMonths, null);
  assert.equal(rev25.revealCT.date, "2026-12-25");
  assert.equal(rev25.revealCT.min, 540);

  /* Dec 11 revealAt = min(8:10 AM school day, 3:00 PM handoff) = 8:10 AM (490) */
  const rev11 = L.revealForWeek("hayes", weeks[0], calMonths, null);
  assert.equal(rev11.revealCT.min, 490);

  /* Turnover: Fri Dec 18 14:59 is off-week, 15:00 is on-week */
  assert.equal(L.activeWeekAt(calMonths, L.ctToEpochMs("2026-12-18", 899)).onWeek, false);
  assert.equal(L.activeWeekAt(calMonths, L.ctToEpochMs("2026-12-18", 900)).onWeek, true);

  /* Non-handoff Friday (M24): 14-day contiguous withDan:true span does NOT reset on middle Friday */
  const twoWeek = {
    fetchedAt: "2026-12-11T12:00:00-06:00",
    days: Object.fromEntries(
      Array.from({ length: 15 }, (_, i) => [L.addDaysIso("2026-12-04", i), { withDan: true }])
    )
  };
  assert.equal(L.danWeeks(twoWeek).length, 1);
  assert.equal(L.danWeeks(twoWeek)[0].weekStartIso, "2026-12-04");

  /* Late game > 8:00 PM excuses 3 non-shower PM chores, keeps shower in possible (M5/M6) */
  const gameCal = {
    fetchedAt: "2026-12-08T12:00:00-06:00",
    days: { ...calMonths.days, "2026-12-08": { withDan: true, lateGame: { hayes: true } } }
  };
  const tally = L.computeWeekTally("hayes", weeks[0], rev11.revealAt, gameCal, null, {
    storage: makeStorage(),
    paired: true,
    pulled: true,
    hubNow: L.ctToEpochMs("2026-12-08", 720)
  });
  assert.equal(tally.possible, 67); /* 71 - 4 excused non-shower PM chores; shower stays */
});

test("10. Pay basis-point boundaries (M1-M4) and splits", () => {
  /* 69.99% => 0, 70.00% => half, 89.99% => half, 90.00% => full */
  assert.equal(L.computePay("hayes", 6999, 10000).payCents, 0);
  assert.equal(L.computePay("hayes", 7000, 10000).payCents, 500);
  assert.equal(L.computePay("hayes", 8999, 10000).payCents, 500);
  assert.equal(L.computePay("hayes", 9000, 10000).payCents, 1000);
  assert.deepEqual(L.computePay("hayes", 9000, 10000).split, { save: 500, spend: 400, give: 100 });
  assert.deepEqual(L.computePay("hayes", 7000, 10000).split, { save: 250, spend: 200, give: 50 });
  assert.equal(L.computePay("ainsley", 9000, 10000).payCents, 2000);
  assert.deepEqual(L.computePay("ainsley", 9000, 10000).split, { save: 1000, spend: 800, give: 200 });
  assert.deepEqual(L.computePay("ainsley", 7000, 10000).split, { save: 500, spend: 400, give: 100 });
});

test("11. pruneHubst (§0p P-3, M71/M73/M77) + 2-year 128 KB cap", () => {
  const nowMs = L.ctToEpochMs("2026-12-18", 900);
  const oldSettled = "2026-09-04";   /* > 8 weeks old, has rankable kcfz */
  const oldUnsettled = "2026-09-18"; /* > 8 weeks old, NO kcfz */
  const recent = "2026-12-04";       /* < 8 weeks old, has kcfz */

  const fzOld = L.kcfzId("hayes", oldSettled, new Array(67).fill(true), 71, 71);
  const fzRec = L.kcfzId("hayes", recent, new Array(67).fill(true), 71, 71);
  const wkOld = L.weekKey("hayes", oldSettled);
  const wkUns = L.weekKey("hayes", oldUnsettled);
  const wkRec = L.weekKey("hayes", recent);

  const st = makeStorage({
    [wkOld]: { [fzOld]: true },
    [wkUns]: { "kc-hay-wk1": true },
    [wkRec]: { [fzRec]: true }
  });
  const hubst = {
    [L.dayKey("hayes", oldSettled) + "|kc-hay-am1"]: 1757000000000,
    [wkOld + "|" + fzOld]: 1757500000000,
    [L.dayKey("hayes", oldUnsettled) + "|kc-hay-am1"]: 1758200000000,
    [wkUns + "|kc-hay-wk1"]: 1758200000000,
    [wkRec + "|" + fzRec]: 1765500000000,
    "weird-unparseable-key|x": 1750000000000
  };

  /* hubNow null -> no pruning */
  assert.equal(L.pruneHubst(hubst, null, { storage: st }).changed, false);

  const res = L.pruneHubst(hubst, nowMs, { storage: st });
  assert.equal(res.changed, true);
  /* Old settled dropped */
  assert.equal(Object.prototype.hasOwnProperty.call(res.map, L.dayKey("hayes", oldSettled) + "|kc-hay-am1"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(res.map, wkOld + "|" + fzOld), false);
  /* Old unsettled KEPT (M73/M77) */
  assert.equal(Object.prototype.hasOwnProperty.call(res.map, L.dayKey("hayes", oldUnsettled) + "|kc-hay-am1"), true);
  assert.equal(Object.prototype.hasOwnProperty.call(res.map, wkUns + "|kc-hay-wk1"), true);
  /* Recent & unparseable KEPT */
  assert.equal(Object.prototype.hasOwnProperty.call(res.map, wkRec + "|" + fzRec), true);
  assert.equal(Object.prototype.hasOwnProperty.call(res.map, "weird-unparseable-key|x"), true);

  /* 2-year synthetic cap < 128 KB after pruning */
  const bigKeys = {};
  const bigHubst = {};
  let d = "2025-01-03";
  for (let w = 0; w < 104; w++) {
    for (const kid of L.KIDS) {
      const fz = L.kcfzId(kid, d, new Array(L.slotCountForKid(kid)).fill(true), kid === "ainsley" ? 59 : 71, kid === "ainsley" ? 59 : 71);
      const wk = L.weekKey(kid, d);
      bigKeys[wk] = { [fz]: true };
      const t = L.ctToEpochMs(d, 900);
      bigHubst[wk + "|" + fz] = t + 1000;
      for (const sl of L.kcfzSlots(kid, d)) bigHubst[sl.key + "|" + sl.id] = t;
    }
    d = L.addDaysIso(d, 7);
  }
  const prunedBig = L.pruneHubst(bigHubst, nowMs, { keys: bigKeys });
  const bytes = Buffer.byteLength(JSON.stringify(prunedBig.map), "utf8");
  assert.ok(bytes < 128 * 1024, "2-year pruned hubst exceeded 128 KB: " + bytes);
});

test("12. Mutant-coverage: M29/M30/M37/M38/M43/M44/M45/M52/M54/M59/M61/M76/M79", () => {
  /* M76: SLOT_COUNT === 67 & MASK_HEX_LEN === 17 + per-kid SLOT_COUNTS / MASK_HEX_LENS */
  assert.strictEqual(L.SLOT_COUNT, 67);
  assert.strictEqual(L.MASK_HEX_LEN, 17);
  assert.deepEqual(L.SLOT_COUNTS, { hayes: 67, harris: 67, ainsley: 54 });
  assert.deepEqual(L.MASK_HEX_LENS, { hayes: 17, harris: 17, ainsley: 14 });
  assert.strictEqual(L.HANDOFF_MIN, 900, "M35 default handoff is 3:00 PM CT, not midnight");

  const cal = {
    fetchedAt: "2026-12-11T08:00:00-06:00",
    days: {
      "2026-12-04": { withDan: true, danFrom: 900 },
      "2026-12-05": { withDan: true }, "2026-12-06": { withDan: true },
      "2026-12-07": { withDan: true }, "2026-12-08": { withDan: true },
      "2026-12-09": { withDan: true }, "2026-12-10": { withDan: true },
      "2026-12-11": { withDan: true, danUntil: 900 },
    }
  };
  const wk = L.danWeeks(cal)[0];
  const rev = L.revealForWeek("hayes", wk, cal, null).revealAt;
  const dk = L.dayKey("hayes", "2026-12-04");
  const wkey = L.weekKey("hayes", "2026-12-04");

  /* M29: planted kc-sick does NOT change tally */
  const t29 = L.computeWeekTally("hayes", wk, rev, cal, null, {
    keys: { [dk]: { "kc-sick": true } }, hubst: {}, hubNow: rev - 60000, paired: true, pulled: true
  });
  assert.strictEqual(t29.earned, 0, "M29 kc-sick ignored");

  /* M30: isLocked is true when hubNow >= revealAt even without kc-lock */
  assert.strictEqual(L.isLocked("hayes", "2026-12-04", rev, { keys: {}, hubNow: rev }), true, "M30 hubNow >= revealAt locks");
  /* M38: isLocked is false when hubNow === null even if Date.now() >= revealAt */
  assert.strictEqual(L.isLocked("hayes", "2026-12-04", Date.now() - 60000, { keys: {}, hubNow: null }), false, "M38 hubNow null never falls back to Date.now");

  /* M37, M44, M45, M52: pre-reveal stamp (< rev) NOT late; post-reveal stamp (>= rev) IS late; t:0 check in mask & NOT late */
  const tLate = L.computeWeekTally("hayes", wk, rev, cal, null, {
    keys: { [dk]: { "kc-hay-am1": true, "kc-hay-pm1": true, "kc-hay-pm2": true } },
    hubst: { [dk + "|kc-hay-am1"]: 0, [dk + "|kc-hay-pm1"]: rev - 60000, [dk + "|kc-hay-pm2"]: rev + 1000 },
    hubNow: rev + 5000, paired: true, pulled: true
  });
  assert.strictEqual(tLate.bits[0], true, "M52 t:0 check in mask");
  assert.strictEqual(tLate.bits[4], true, "M44 pre-reveal check in mask");
  assert.strictEqual(tLate.bits[5], false, "M45 post-reveal check excluded");
  assert.strictEqual(!!tLate.lateSlots[dk + "|kc-hay-pm1"], false, "M37 pre-reveal NOT late");
  assert.strictEqual(!!tLate.lateSlots[dk + "|kc-hay-pm2"], true, "M45 post-reveal IS late");

  /* M43 & M54: once kcfz exists, tally uses kcfz earned (not kc- ids) and bit-0 checked slot is late */
  const bits = new Array(67).fill(false); bits[4] = true;
  const fz = L.kcfzId("hayes", "2026-12-04", bits, 1, 71);
  const tFz = L.computeWeekTally("hayes", wk, rev, cal, null, {
    keys: { [dk]: { "kc-hay-pm1": true, "kc-hay-pm2": true }, [wkey]: { "kc-lock": true, [fz]: true } },
    hubst: { [wkey + "|" + fz]: rev + 660000, [dk + "|kc-hay-pm1"]: rev - 1000, [dk + "|kc-hay-pm2"]: rev - 1000 },
    hubNow: rev + 700000, paired: true, pulled: true
  });
  assert.strictEqual(tFz.state, "frozen", "M43 frozen state");
  assert.strictEqual(tFz.earned, 1, "M43 earned from kcfz not recomputed 2");
  assert.strictEqual(!!tFz.lateSlots[dk + "|kc-hay-pm2"], true, "M54 bit-0 checked slot is late after kcfz");

  /* M59: equal-timestamp tie-breaker picks lexicographically smaller id */
  const bits2 = new Array(67).fill(false); bits2[0] = true;
  const fzA = L.kcfzId("hayes", "2026-12-04", bits2, 1, 71);
  const fzB = fz;
  const smaller = fzA < fzB ? fzA : fzB;
  const tieW = L.kcfzWinner("hayes", "2026-12-04", {
    weekObj: { [fzA]: true, [fzB]: true },
    hubst: { [wkey + "|" + fzA]: rev + 660000, [wkey + "|" + fzB]: rev + 660000 },
    paired: true, pulled: true, broken: false
  });
  assert.strictEqual(tieW.id, smaller, "M59 lexicographically smaller id wins tie");

  /* M61: hubNow === null while locked -> state unknown (hubnow-null-gap) */
  const t61 = L.computeWeekTally("hayes", wk, rev, cal, null, {
    keys: { [wkey]: { "kc-lock": true } }, hubst: {}, hubNow: null, paired: true, pulled: false
  });
  assert.strictEqual(t61.state, "unknown", "M61 hubNow-null gap is unknown");

  /* M79: canWriteKcfz false when winner already exists */
  assert.strictEqual(L.canWriteKcfz("hayes", "2026-12-04", rev, {
    weekObj: { "kc-lock": true, [fz]: true },
    hubst: { [wkey + "|" + fz]: rev + 660000 },
    hubNow: rev + 700000, lastPullHubMs: rev + 700000, paired: true, pulled: true, queue: [], broken: false
  }), false, "M79 no second kcfz when winner exists");
});
