/* KIDCASH1a-1 · kid-bank.js · Bank of Dad save balance + 5%/month interest (display-only 1a-1).
   Spec: SPEC-KIDCASH1a-v3s-REBUILT.md (2fa10c9e) + ERRATUM-KIDCASH1a-v3s-D1D2-REBUILT.md (bcb3b901).
   Law: KID-CHORE-LAW.md (8fae748a).
   Rules:
   - Never parses a kcfz- id itself (A57: every kcfz read goes through KidChoreLaw.kcfzWinner).
   - Never writes/reads kcwr- ids, no Withdraw button, no pending line (A36), no goal/placeholder slot (A37).
   - All $ on kid boards sit inside #sec-kc [data-kc-money][data-kc-kid="<own kid>"] (A22).
   - Never reads kcpay ids on hub, other kids' boards, or main wall (A61).
   - Never edits kids-data.js. */
(function (g) {
  "use strict";
  var L = g.KidChoreLaw || (typeof require === "function" ? require("./kid-chore-law.js") : null);
  if (!L) return;

  var MAX_CENTS = 999999;
  var MAX_ID_LEN = 59;
  var ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  var KCPAY_EXACT_RE = /^kcpay-(20\d\d)(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])-(0|[1-9]\d{0,5})-(0|[1-9]\d{0,5})-((?:[0-9a-f]{13}|[0-9a-f]{14}|[0-9a-f]{17}))-([0-9a-f]{4})-(0|[1-9]\d{0,2})-(0|[1-9]\d{0,2})$/;
  var UNKNOWN_BANK_COPY = L.UNKNOWN_MONEY_COPY || "Bank total is updating.";
  var UNKNOWN_LATE_COPY = L.DAD_UNITLESS_COPY || "Late checks: can't tell yet.";

  function isRealDateCompact(yyyymmdd) {
    if (!/^\d{8}$/.test(String(yyyymmdd || ""))) return false;
    var y = +yyyymmdd.slice(0, 4), m = +yyyymmdd.slice(4, 6), d = +yyyymmdd.slice(6, 8);
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function getStorage(opts) {
    if (opts && opts.storage) return opts.storage;
    try { return g.localStorage || null; } catch (e) { return null; }
  }

  function readJson(storage, key, fallback) {
    try {
      if (!storage) return fallback;
      var raw = storage.getItem(key);
      if (!raw) return fallback;
      var p = JSON.parse(raw);
      return p !== null && typeof p === "object" ? p : fallback;
    } catch (e) { return fallback; }
  }

  function writeBool(storage, key, id, val) {
    if (!storage || L.isDadReservedId(id)) return false;
    var obj = readJson(storage, key, {});
    var b = !!val;
    if (obj[id] === b) return false;
    obj[id] = b;
    try { storage.setItem(key, JSON.stringify(obj)); return true; } catch (e) { return false; }
  }

  function getQueue(opts) {
    if (opts && Array.isArray(opts.queue)) return opts.queue;
    var q = readJson(getStorage(opts), L.QUEUE_KEY, []);
    return Array.isArray(q) ? q : [];
  }

  function isInQueue(key, id, opts) {
    var q = getQueue(opts);
    for (var i = 0; i < q.length; i++) {
      if (q[i] && q[i].key === key && q[i].id === id) return true;
    }
    return false;
  }

  function hasQueuedPrefix(key, prefix, opts) {
    var q = getQueue(opts);
    for (var i = 0; i < q.length; i++) {
      if (q[i] && q[i].key === key && typeof q[i].id === "string" && q[i].id.indexOf(prefix) === 0) return true;
    }
    return false;
  }

  function getHubNow(opts) {
    if (opts && Object.prototype.hasOwnProperty.call(opts, "hubNow")) return opts.hubNow;
    try { return g.HouseTapSync && typeof g.HouseTapSync.hubNow === "function" ? g.HouseTapSync.hubNow() : null; } catch (e) { return null; }
  }

  function getLastPullHub(opts) {
    if (opts && Object.prototype.hasOwnProperty.call(opts, "lastPullHubMs")) return opts.lastPullHubMs;
    try { return g.HouseTapSync && typeof g.HouseTapSync.lastPullHub === "function" ? g.HouseTapSync.lastPullHub() : null; } catch (e) { return null; }
  }

  function isPaired(opts) {
    if (opts && typeof opts.paired === "boolean") return opts.paired;
    var hn = getHubNow(opts);
    return !!(g.HouseTapSync && hn !== null);
  }

  function isHubstBroken(opts) {
    if (opts && typeof opts.broken === "boolean") return opts.broken;
    try { return !!(g.HouseTapSync && typeof g.HouseTapSync.hubstBroken === "function" && g.HouseTapSync.hubstBroken()); } catch (e) { return false; }
  }

  function fmtCents(c) {
    if (typeof c !== "number" || !isFinite(c)) return "";
    var neg = c < 0;
    var abs = Math.abs(Math.round(c));
    var whole = Math.floor(abs / 100);
    var rem = abs % 100;
    var s = rem === 0 ? "$" + whole : "$" + whole + "." + (rem < 10 ? "0" + rem : String(rem));
    return neg ? "-" + s : s;
  }

  /* §Interest: dated rate table from kid-chore-law.js (A10, A10b) */
  function rateForDate(dateIso, rateTable) {
    var tbl = Array.isArray(rateTable) ? rateTable : L.BANK_RATE_TABLE;
    if (!Array.isArray(tbl) || !ISO_RE.test(String(dateIso || ""))) return 0;
    var bestFrom = "";
    var bestBp = 0;
    for (var i = 0; i < tbl.length; i++) {
      var row = tbl[i];
      if (!row || !ISO_RE.test(String(row.from || "")) || typeof row.bp !== "number" || !isFinite(row.bp)) continue;
      if (row.from <= dateIso && row.from >= bestFrom) {
        bestFrom = row.from;
        bestBp = row.bp;
      }
    }
    return bestBp;
  }

  /* §Interest: exact integer cent math, half-up on exact half cent (A1, A3, A19) */
  function computeInterest(baseCents, rateBp) {
    if (typeof baseCents !== "number" || !isFinite(baseCents) || baseCents <= 0) return 0;
    if (typeof rateBp !== "number" || !isFinite(rateBp) || rateBp <= 0) return 0;
    return Math.floor((Math.floor(baseCents) * Math.floor(rateBp) + 5000) / 10000);
  }

  /* §Ledger: build HUBID1-valid kcpay id (<= 55 chars, 0..999999 cents, real yyyymmdd, A34/A61/A65) */
  function buildKcpayId(revealDateIso, saveCents, intCents, winner) {
    var m = ISO_RE.exec(String(revealDateIso || ""));
    if (!m) return null;
    var d8 = m[1] + m[2] + m[3];
    if (!isRealDateCompact(d8)) return null;
    if (!Number.isInteger(saveCents) || saveCents < 0 || saveCents > MAX_CENTS) return null;
    if (!Number.isInteger(intCents) || intCents < 0 || intCents > MAX_CENTS) return null;
    if (!winner || winner.state !== "valid") return null;
    if (!/^(?:[0-9a-f]{13}|[0-9a-f]{14}|[0-9a-f]{17})$/.test(String(winner.maskHex || ""))) return null;
    if (!/^[0-9a-f]{4}$/.test(String(winner.fp || ""))) return null;
    if (!Number.isInteger(winner.earned) || !Number.isInteger(winner.possible)) return null;
    if (winner.earned < 0 || winner.possible < 0 || winner.earned > winner.possible || winner.possible > 999) return null;
    var id = "kcpay-" + d8 + "-" + saveCents + "-" + intCents + "-" + winner.maskHex + "-" + winner.fp + "-" + winner.earned + "-" + winner.possible;
    if (id.length > MAX_ID_LEN || !KCPAY_EXACT_RE.test(id)) return null;
    return id;
  }

  /* Scan ONLY owning kid's week keys (A4, A61) */
  function listKidWeekKeys(kid, opts) {
    var prefix = "house-checkoffs:" + kid + ":week:";
    var out = [];
    if (opts && opts.keys && typeof opts.keys === "object") {
      var ks = Object.keys(opts.keys);
      for (var i = 0; i < ks.length; i++) {
        if (ks[i].indexOf(prefix) === 0 && ISO_RE.test(ks[i].slice(prefix.length))) out.push(ks[i]);
      }
      return out.sort();
    }
    var st = getStorage(opts);
    if (!st) return out;
    try {
      for (var j = 0; j < st.length; j++) {
        var k = st.key(j);
        if (k && k.indexOf(prefix) === 0 && ISO_RE.test(k.slice(prefix.length))) out.push(k);
      }
    } catch (e) { /* */ }
    return out.sort();
  }

  function readWeekObj(wk, opts) {
    if (opts && opts.keys && Object.prototype.hasOwnProperty.call(opts.keys, wk)) return opts.keys[wk] || {};
    return readJson(getStorage(opts), wk, {});
  }

  function comparePayRank(a, b) {
    var aNum = typeof a.stamp === "number";
    var bNum = typeof b.stamp === "number";
    if (aNum && !bNum) return -1;
    if (!aNum && bNum) return 1;
    if (aNum && bNum && a.stamp !== b.stamp) return a.stamp - b.stamp;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }

  /* §Ledger: winning kcpay for a single kid-week (A30, A64) */
  function winningKcpay(kid, weekStartIso, opts) {
    var wk = L.weekKey(kid, weekStartIso);
    var wkObj = readWeekObj(wk, opts);
    var rawIds = [];
    var ks = Object.keys(wkObj || {});
    for (var i = 0; i < ks.length; i++) {
      if (wkObj[ks[i]] === true && ks[i].indexOf("kcpay-") === 0) rawIds.push(ks[i]);
    }
    if (rawIds.length === 0) return { state: "none", pay: null, conflict: false };

    var valid = [];
    for (var j = 0; j < rawIds.length; j++) {
      if (!KCPAY_EXACT_RE.test(rawIds[j])) continue;
      var parsed = L.kcpayParse(rawIds[j]);
      if (parsed && isRealDateCompact(parsed.dateCompact)) valid.push(parsed);
    }
    if (valid.length === 0) return { state: "unknown", pay: null, conflict: rawIds.length > 1 };

    var conflict = rawIds.length > 1;
    if (valid.length === 1) {
      /* Single kcpay: if it is our own unpulled write and we haven't pulled yet, still rankable when alone unless conflict */
      return { state: "valid", pay: valid[0], conflict: conflict };
    }

    /* Multiple valid kcpay ids: lowest raw hub s.t wins, ties -> lexically smallest id (A30, A64).
       Own unpulled kcpay (hubStamp === ABSENT) never beats a pulled one. */
    if (!isPaired(opts) || isHubstBroken(opts)) {
      return { state: "unrankable", pay: null, conflict: true };
    }
    var rankable = [];
    for (var r = 0; r < valid.length; r++) {
      var st = L.hubStamp(wk, valid[r].id, opts);
      if (st !== L.ABSENT && !L.isUnitlessStamp(st)) {
        rankable.push({ id: valid[r].id, stamp: st, pay: valid[r] });
      }
    }
    if (rankable.length === 0) return { state: "unrankable", pay: null, conflict: true };
    rankable.sort(comparePayRank);
    return { state: "valid", pay: rankable[0].pay, conflict: true };
  }

  function getPaydays(kid, opts) {
    if (opts && Array.isArray(opts.paydays)) return opts.paydays;
    try {
      if (g.KidChores && typeof g.KidChores.paydays === "function") return g.KidChores.paydays(kid) || [];
    } catch (e) { /* */ }
    return [];
  }

  /* §Interest + §Ledger: reduce balance from frozen kcpay facts ONLY (never recomputes past weeks, A6/A10b/A28/A73) */
  function reduceBalance(kid, opts) {
    if (!L.LISTS[kid]) return { status: "unknown", balanceCents: null, weeks: [], statement: [] };
    var wkKeys = listKidWeekKeys(kid, opts);
    var paidByWeek = {};
    var paidList = [];
    var unrankableAny = false;

    for (var i = 0; i < wkKeys.length; i++) {
      var wkIso = wkKeys[i].slice(("house-checkoffs:" + kid + ":week:").length);
      var res = winningKcpay(kid, wkIso, opts);
      if (res.state === "valid" && res.pay) {
        var entry = {
          weekStartIso: wkIso,
          dateCompact: res.pay.dateCompact,
          monthKey: res.pay.dateCompact.slice(0, 4) + "-" + res.pay.dateCompact.slice(4, 6),
          saveCents: res.pay.payCents, /* NOTE: kcpayParse puts field 2 into payCents (= save_c) and field 3 into saveCents (= int_c) */
          intCents: res.pay.saveCents,
          id: res.pay.id,
          kcfzId: res.pay.kcfzId,
          earned: res.pay.earned,
          possible: res.pay.possible
        };
        paidByWeek[wkIso] = entry;
        paidList.push(entry);
      } else if (res.state === "unrankable") {
        unrankableAny = true;
      }
    }

    paidList.sort(function (a, b) {
      return a.dateCompact < b.dateCompact ? -1 : a.dateCompact > b.dateCompact ? 1 : (a.weekStartIso < b.weekStartIso ? -1 : 1);
    });

    var bal = 0;
    var statement = [];
    var creditedMonths = {};
    for (var p = 0; p < paidList.length; p++) {
      var e = paidList[p];
      if (e.intCents > 0) {
        bal += e.intCents;
        statement.push({ type: "interest", dateCompact: e.dateCompact, weekStartIso: e.weekStartIso, cents: e.intCents, balanceAfter: bal });
      }
      creditedMonths[e.monthKey] = true;
      bal += e.saveCents;
      statement.push({ type: "payday", dateCompact: e.dateCompact, weekStartIso: e.weekStartIso, cents: e.saveCents, balanceAfter: bal });
    }

    /* Check locked/unpaid weeks for unknown-balance stop conditions (CAP +60, hubNow null on synced kc-lock, UNITLESS, save_c > 999999) */
    var hn = getHubNow(opts);
    var pds = getPaydays(kid, opts);
    var pdByWeek = {};
    for (var d = 0; d < pds.length; d++) {
      if (pds[d] && pds[d].weekStartIso) pdByWeek[pds[d].weekStartIso] = pds[d];
    }

    var status = "known";
    var reason = "";

    /* Also inspect any week key with synced kc-lock=true and no kcpay (A25b, A38, A69) */
    var seenWeeks = {};
    for (var u = 0; u < wkKeys.length; u++) {
      seenWeeks[wkKeys[u].slice(("house-checkoffs:" + kid + ":week:").length)] = true;
    }
    for (var u2 = 0; u2 < pds.length; u2++) {
      if (pds[u2] && pds[u2].weekStartIso) seenWeeks[pds[u2].weekStartIso] = true;
    }

    /* KIDFIX1 · weeks before OPEN_WEEK never had a kcpay writer: they cannot make the balance unknown ([v3d]) */
    var openWeek = (opts && opts.openWeek) || g.KID_CASH_OPEN_WEEK || L.OPEN_WEEK;
    var allWks = Object.keys(seenWeeks).sort();
    for (var w = 0; w < allWks.length; w++) {
      var wIso = allWks[w];
      if (openWeek && wIso < openWeek) continue;
      if (paidByWeek[wIso]) continue; /* Paid-stays (A73): existing kcpay is final! */
      var pd = pdByWeek[wIso] || null;
      var revAt = pd && typeof pd.revealAt === "number" && isFinite(pd.revealAt) ? pd.revealAt : null;
      var wkObj = readWeekObj(L.weekKey(kid, wIso), opts);
      var hasLock = wkObj && wkObj[L.LOCK_ID] === true;
      var locked = hasLock || (hn !== null && revAt !== null && hn >= revAt);
      if (!locked) continue;

      /* Locked week with NO kcpay yet */
      if (unrankableAny) { status = "unknown"; reason = "unrankable"; break; }
      if (hn === null) { status = "unknown"; reason = "hubnow-null"; break; }
      if (L.weekUnitless(kid, wIso, opts)) { status = "unknown"; reason = "unitless"; break; }
      if (revAt === null) { status = "unknown"; reason = "reveal-null"; break; }
      if (hn >= revAt + L.KCPAY_CAP_MIN * 60000) { status = "unknown"; reason = "cap-60"; break; }
    }

    return {
      status: status,
      reason: reason,
      balanceCents: status === "known" ? bal : null,
      priorBalanceCents: bal,
      creditedMonths: creditedMonths,
      weeks: paidList,
      statement: statement
    };
  }

  /* §Ledger SETTLE + §Interest: compute the exact next kcpay id for a week */
  function computeNextKcpay(kid, weekStartIso, revealCT, opts) {
    if (!revealCT || !ISO_RE.test(String(revealCT.date || ""))) return null;
    var winner = L.kcfzWinner(kid, weekStartIso, opts);
    if (!winner || winner.state !== "valid") return null;

    var payInfo = L.computePay(kid, winner.earned, winner.possible);
    var saveCents = (opts && typeof opts.overrideSaveCents === "number") ? opts.overrideSaveCents : payInfo.split.save;
    if (!Number.isInteger(saveCents) || saveCents < 0 || saveCents > MAX_CENTS) return null;

    /* Base = sum of earlier kcpay (save_c + int_c) before this payday's deposit (A2, A13) */
    var red = reduceBalance(kid, opts);
    var baseCents = red.priorBalanceCents || 0;
    var monthKey = revealCT.date.slice(0, 7);
    var alreadyCredited = !!red.creditedMonths[monthKey];
    var rateBp = rateForDate(revealCT.date, opts && opts.rateTable);
    var intCents = alreadyCredited ? 0 : computeInterest(baseCents, rateBp);
    if (!Number.isInteger(intCents) || intCents < 0 || intCents > MAX_CENTS) return null;

    return {
      id: buildKcpayId(revealCT.date, saveCents, intCents, winner),
      saveCents: saveCents,
      intCents: intCents,
      baseCents: baseCents,
      monthKey: monthKey,
      winner: winner
    };
  }

  /* §Ledger SETTLE (law l.107): ALL conditions must hold */
  function canWriteKcpay(kid, weekStartIso, revealCT, revealAtMs, opts) {
    if (typeof revealAtMs !== "number" || !isFinite(revealAtMs)) return false;
    if (!revealCT || !ISO_RE.test(String(revealCT.date || ""))) return false;
    if (!isPaired(opts)) return false;
    if (isHubstBroken(opts)) return false;
    var hn = getHubNow(opts);
    var settleMs = revealAtMs + L.SETTLE_MIN * 60000;
    if (hn === null || hn < settleMs) return false;
    var q = getQueue(opts);
    if (q.length > 0) return false;
    var lastPull = getLastPullHub(opts);
    if (typeof lastPull !== "number" || !isFinite(lastPull) || lastPull < settleMs) return false;

    /* No existing kcpay on week key or in own queue (A6, A56, A70b) */
    var wk = L.weekKey(kid, weekStartIso);
    var wkObj = readWeekObj(wk, opts);
    var ks = Object.keys(wkObj || {});
    for (var i = 0; i < ks.length; i++) {
      if (wkObj[ks[i]] === true && ks[i].indexOf("kcpay-") === 0) return false;
    }
    if (hasQueuedPrefix(wk, "kcpay-", opts)) return false;

    /* UNITLESS check before every attempt (A69, A69e) */
    if (L.weekUnitless(kid, weekStartIso, opts)) return false;

    /* Valid kcfz winner required via kcfzWinner only (A43, A57) */
    var winner = L.kcfzWinner(kid, weekStartIso, opts);
    if (!winner || winner.state !== "valid") return false;

    var next = computeNextKcpay(kid, weekStartIso, revealCT, opts);
    return !!(next && next.id);
  }

  /* §Ledger Late count (Atlas 8:35 + 8:37, v3l D3/D4): pure read KidBank.lateChecks(kid, weekStartIso) */
  function lateChecks(kid, weekStartIso, opts) {
    if (!L.LISTS[kid] || !ISO_RE.test(String(weekStartIso || ""))) {
      return { status: "unknown", count: null, text: UNKNOWN_LATE_COPY };
    }
    var revAt = null;
    if (opts && Object.prototype.hasOwnProperty.call(opts, "revealAt")) {
      revAt = (typeof opts.revealAt === "number" && isFinite(opts.revealAt)) ? opts.revealAt : null;
    } else {
      var pds = getPaydays(kid, opts);
      for (var i = 0; i < pds.length; i++) {
        if (pds[i] && pds[i].weekStartIso === weekStartIso) {
          revAt = (typeof pds[i].revealAt === "number" && isFinite(pds[i].revealAt)) ? pds[i].revealAt : null;
          break;
        }
      }
    }

    var wk = L.weekKey(kid, weekStartIso);
    var wkObj = readWeekObj(wk, opts);
    var hn = getHubNow(opts);
    var hasLock = wkObj && wkObj[L.LOCK_ID] === true;
    var locked = hasLock || (hn !== null && revAt !== null && hn >= revAt);

    if (!locked) {
      return { status: "unlocked", count: null, text: "" };
    }

    /* Locked week STATE TABLE (v3l D3): blank NEVER shows for a locked week */
    if (revAt === null) return { status: "unknown", count: null, text: UNKNOWN_LATE_COPY };
    if (!isPaired(opts) || hn === null || isHubstBroken(opts)) return { status: "unknown", count: null, text: UNKNOWN_LATE_COPY };
    if (getQueue(opts).length > 0) return { status: "unknown", count: null, text: UNKNOWN_LATE_COPY };
    var lastPull = getLastPullHub(opts);
    if (typeof lastPull !== "number" || !isFinite(lastPull)) return { status: "unknown", count: null, text: UNKNOWN_LATE_COPY };
    if (L.weekUnitless(kid, weekStartIso, opts)) return { status: "unknown", count: null, text: UNKNOWN_LATE_COPY };

    var winner = L.kcfzWinner(kid, weekStartIso, opts);
    if (!winner || winner.state !== "valid" || !winner.bits) {
      return { status: "unknown", count: null, text: UNKNOWN_LATE_COPY };
    }

    /* Universe = exact slots of KidChoreLaw.kcfzSlots(kid, weekStartIso) (A45) */
    var slots = L.kcfzSlots(kid, weekStartIso);
    var storage = getStorage(opts);
    var keyCache = {};
    function readKey(k) {
      if (!Object.prototype.hasOwnProperty.call(keyCache, k)) {
        keyCache[k] = (opts && opts.keys && opts.keys[k]) || readJson(storage, k, {});
      }
      return keyCache[k] || {};
    }

    var lateCount = 0;
    for (var s = 0; s < slots.length; s++) {
      var sl = slots[s];
      if (isInQueue(sl.key, sl.id, opts)) continue; /* Own-queue slots excluded (A41) */
      var obj = readKey(sl.key);
      if (obj[sl.id] !== true) continue;
      /* v3l D4: with valid winner, paid (bit-1) slots are NEVER late even if re-ticked after reveal (A60).
         Unpaid (bit-0) true slots are in MISSING (and/or STAMP) -> union counts each slot ONCE (A49, A50). */
      if (winner.bits[s]) continue;
      /* Read hubStamp through shared helper (A48) */
      L.hubStamp(sl.key, sl.id, opts);
      lateCount++;
    }

    var txt = lateCount === 0 ? "" : (lateCount === 1 ? "1 late check not counted" : lateCount + " late checks not counted");
    return { status: "known", count: lateCount, text: txt };
  }

  function runWritersForKid(kid, opts) {
    var pds = getPaydays(kid, opts);
    var st = getStorage(opts);
    for (var i = 0; i < pds.length; i++) {
      var pd = pds[i];
      if (!pd || !pd.weekStartIso || !pd.revealCT || pd.revealAt === null) continue;
      if (canWriteKcpay(kid, pd.weekStartIso, pd.revealCT, pd.revealAt, opts)) {
        var next = computeNextKcpay(kid, pd.weekStartIso, pd.revealCT, opts);
        if (next && next.id) {
          writeBool(st, L.weekKey(kid, pd.weekStartIso), next.id, true);
        }
      }
    }
  }

  /* DOM helpers */
  function h(tag, attrs, children) {
    var el = g.document.createElement(tag);
    if (attrs) {
      var ks = Object.keys(attrs);
      for (var i = 0; i < ks.length; i++) {
        var k = ks[i], v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === "text") el.textContent = String(v);
        else el.setAttribute(k, v === true ? "" : String(v));
      }
    }
    if (children) {
      for (var j = 0; j < children.length; j++) if (children[j]) el.appendChild(children[j]);
    }
    return el;
  }

  function clearEl(el) { while (el && el.firstChild) el.removeChild(el.firstChild); }

  function buildCoinStack(cents) {
    var dollars = Math.max(0, Math.floor(cents / 100));
    var coins = dollars <= 40 ? dollars : Math.min(40, Math.round(20 + Math.log2(dollars - 39) * 4));
    var wrap = h("div", { class: "kb-coins", "aria-hidden": "true" });
    var show = Math.min(coins, 24);
    for (var i = 0; i < show; i++) wrap.appendChild(h("span", { class: "kb-coin" }));
    return wrap;
  }

  function liveOpts() {
    var hn = getHubNow();
    return {
      storage: getStorage(),
      paired: isPaired(),
      pulled: hn !== null,
      hubNow: hn,
      lastPullHubMs: getLastPullHub(),
      broken: isHubstBroken()
    };
  }

  /* Render Bank of Dad inside owning kid's #sec-kc [data-kc-money][data-kc-kid=<kid>] ONLY (A22, A35, A36, A37, A42) */
  function renderKidBank(kid) {
    var sec = g.document.getElementById("sec-kc");
    if (!sec) return;
    var opts = liveOpts();
    runWritersForKid(kid, opts);
    var red = reduceBalance(kid, opts);

    var old = sec.querySelector(".kb-bank");
    if (old && old.parentNode) old.parentNode.removeChild(old);

    /* Only render inside own money node; create it if custody unknown left none */
    var moneyNode = sec.querySelector('[data-kc-money="1"][data-kc-kid="' + kid + '"]');
    if (!moneyNode) {
      moneyNode = h("div", { class: "kc-money", "data-kc-money": "1", "data-kc-kid": kid });
      var hdr = sec.querySelector(".kc-hdr");
      if (hdr) hdr.appendChild(moneyNode);
      else sec.insertBefore(moneyNode, sec.firstChild);
    }

    var box = h("div", { class: "kb-bank", "data-kc-bank": red.status });
    if (red.status !== "known") {
      clearEl(moneyNode);
      box.appendChild(h("div", { class: "kb-unknown", text: UNKNOWN_BANK_COPY }));
      moneyNode.appendChild(box);
      return;
    }

    box.appendChild(h("div", { class: "kb-bal", text: "Bank of Dad" })); /* EMERG1A · no currency on a kid board; the four jars stay */
    var jarGrid = h("div", { class: "bod-jars kb3-jars-compact", "aria-hidden": "true" }, [
      h("div", { class: "bod-jar bod-jar--cash" }, [
        h("div", { class: "bod-jar-top" }, [h("span", { text: "Cash" })]),
        h("div", { class: "bod-vessel" }, [h("img", { src: "kidboards/svg/jar-cash.svg", alt: "", width: "48", height: "58" })])
      ]),
      h("div", { class: "bod-jar bod-jar--save" }, [
        h("div", { class: "bod-jar-top" }, [h("span", { text: "Save" })]),
        h("div", { class: "bod-vessel" }, [h("img", { src: "kidboards/svg/jar-save.svg", alt: "", width: "48", height: "58" })])
      ]),
      h("div", { class: "bod-jar bod-jar--spend" }, [
        h("div", { class: "bod-jar-top" }, [h("span", { text: "Spend" })]),
        h("div", { class: "bod-vessel" }, [h("img", { src: "kidboards/svg/jar-spend.svg", alt: "", width: "48", height: "58" })])
      ]),
      h("div", { class: "bod-jar bod-jar--give" }, [
        h("div", { class: "bod-jar-top" }, [h("span", { text: "Give" })]),
        h("div", { class: "bod-vessel" }, [h("img", { src: "kidboards/svg/jar-give.svg", alt: "", width: "48", height: "58" })])
      ])
    ]);
    box.appendChild(jarGrid);
    if (kid === "ainsley") {
      if (false && red.statement.length > 0) { /* EMERG1A · the statement rows are money figures */
        var stmt = h("div", { class: "kb-stmt" });
        var recent = red.statement.slice(-6);
        for (var i = 0; i < recent.length; i++) {
          var row = recent[i];
          var lbl = row.type === "interest" ? "5% interest" : "Payday save";
          stmt.appendChild(h("div", { class: "kb-stmt-row", text: lbl + " +" + fmtCents(row.cents) }));
        }
        box.appendChild(stmt);
      }
    }
    moneyNode.appendChild(box);
  }

  /* Render Bank of Dad balance + late-check count on Dad's allowance sheet ONLY (A35, A44, A52, A58, A59) */
  function renderDadAllowance() {
    var banks = g.document.querySelectorAll("section.bank[data-bank-kid]");
    if (!banks.length) return;
    var isDadMoney = !!(g.document.querySelector('meta[name="ward-money"][content="dad"]'));
    if (!isDadMoney) return;
    var opts = liveOpts();

    for (var i = 0; i < banks.length; i++) {
      var bank = banks[i];
      var kid = String(bank.getAttribute("data-bank-kid") || "").toLowerCase();
      if (!L.LISTS[kid]) continue;
      runWritersForKid(kid, opts);
      var red = reduceBalance(kid, opts);

      var oldB = bank.querySelector(".kb-dad-bank");
      if (oldB && oldB.parentNode) oldB.parentNode.removeChild(oldB);
      var oldL = bank.querySelector(".kb-dad-late");
      if (oldL && oldL.parentNode) oldL.parentNode.removeChild(oldL);

      var bankBox = h("div", { class: "kb-dad-bank", "data-kc-bank": red.status });
      if (red.status === "known") {
        bankBox.textContent = "Bank of Dad · " + fmtCents(red.balanceCents);
      } else {
        bankBox.textContent = UNKNOWN_BANK_COPY;
      }
      bank.appendChild(bankBox);

      /* Latest locked week's lateChecks (v3l D3 state table) */
      var pds = getPaydays(kid, opts);
      var latestLocked = null;
      for (var p = pds.length - 1; p >= 0; p--) {
        if (!pds[p] || !pds[p].weekStartIso) continue;
        var lc = lateChecks(kid, pds[p].weekStartIso, opts);
        if (lc.status !== "unlocked") { latestLocked = lc; break; }
      }
      if (latestLocked) {
        var attrVal = latestLocked.status === "unknown" ? "unknown" : String(latestLocked.count);
        var lateEl = h("div", { class: "kb-dad-late", "data-kc-late": attrVal });
        if (latestLocked.text) lateEl.textContent = latestLocked.text;
        bank.appendChild(lateEl);
      }
    }
  }

  function renderAll() {
    if (!g.document || !g.document.body) return;
    var bodyKid = g.document.body.getAttribute("data-kid");
    if (bodyKid && L.LISTS[bodyKid]) {
      renderKidBank(bodyKid);
      return;
    }
    if (g.document.querySelector("section.bank[data-bank-kid]")) {
      renderDadAllowance();
    }
    /* Hub / sheet-chores / main wall: NO-OP, reads 0 kcpay keys (A5, A61) */
  }

  function boot() {
    setTimeout(renderAll, 20);
    g.addEventListener("tapsync:pull", function () { setTimeout(renderAll, 20); });
    g.addEventListener("privatefeed:drop", function () { setTimeout(renderAll, 20); });
    g.addEventListener("storage", function () { setTimeout(renderAll, 20); });
    g.addEventListener("kw-ready", function () { setTimeout(renderAll, 0); });
    /* KB3 r3: kid-chores.js re-renders #sec-kc after later feed loads and drops .kb-bank
       (kw-ready fires only once). Re-render Bank of Dad when a kid re-render removed it. */
    if (typeof MutationObserver === "function" && g.document.body && g.document.body.getAttribute("data-kid")) {
      var bankQueued = false;
      new MutationObserver(function () {
        var sec = g.document.getElementById("sec-kc");
        if (!sec || !sec.querySelector(".kc-money") || sec.querySelector(".kb-bank") || bankQueued) return;
        bankQueued = true;
        setTimeout(function () { bankQueued = false; renderAll(); }, 0);
      }).observe(g.document.body, { childList: true, subtree: true });
    }
  }

  var api = Object.freeze({
    rateForDate: rateForDate,
    computeInterest: computeInterest,
    buildKcpayId: buildKcpayId,
    winningKcpay: winningKcpay,
    reduceBalance: reduceBalance,
    computeNextKcpay: computeNextKcpay,
    canWriteKcpay: canWriteKcpay,
    lateChecks: lateChecks,
    runWritersForKid: runWritersForKid,
    fmtCents: fmtCents,
    refresh: renderAll,
    UNKNOWN_BANK_COPY: UNKNOWN_BANK_COPY,
    UNKNOWN_LATE_COPY: UNKNOWN_LATE_COPY
  });

  g.KidBank = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;

  if (g.document) {
    if (g.document.readyState === "loading") g.document.addEventListener("DOMContentLoaded", boot, { once: true });
    else boot();
  }
})(typeof window !== "undefined" ? window : globalThis);
