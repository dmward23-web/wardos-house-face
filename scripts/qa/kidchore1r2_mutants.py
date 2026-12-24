"""KIDCHORE1 r2 · Mutant Harness (87 active RED proofs + 4 lost/waived explicitly tracked).
Spec: SPEC-KIDCHORE1-r2-v3r-REBUILT.md (a3f6ae13) + ERRATUM-KIDCHORE1-r2-v3r-N1-REBUILT.md (3b372340).
Atlas 3:10 PM Thu Dec 17 2026 ruling:
  - Scoped waivers for M56, M60, M67, M68 (M56-M60-M67-M68-DERIVATION.md df1c08a8): listed as lost/waived, NEVER dropped or invented.
  - 3 NEW hardening mutants M85, M86, M87 added.
Total: 81 active numbered (M1-M84 + M28b minus 4 waived) + K1-K3 + M85-M87 = 87 active RED proofs + 4 lost/waived.

Runs strictly inside an isolated copy under TMPDIR (never mutates the live repo, never writes to /tmp).
"""
import os, sys, json, time, shutil, tempfile, subprocess

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TMP_ROOT = os.environ.get("TMPDIR") or "/workspace/wright-scratch2/round1b2-r1-build/tmp"
os.makedirs(TMP_ROOT, exist_ok=True)
NODE_PATH = os.environ.get("NODE_PATH") or "/workspace/wardos-ops/deps/node_modules:/workspace/node_modules"

GATES = {
    "law": ["node", "--test", "scripts/qa/kidchore1r2-law.test.mjs"],
    "sync": ["node", "--test", "scripts/qa/kidchore1r2-sync-nomoney.test.mjs"],
    "smoke": ["node", "--test", "scripts/qa/kidchore1r2-chores-smoke.test.mjs"],
    "pw2": ["node", "--test", "scripts/qa/kidchore1r2.test.mjs"],
    "pw3": ["node", "--test", "scripts/qa/kidchore1r2.test.mjs"],
}

WAIVED = [
    ("M56", "lost/waived", "Atlas 3:10 PM ruling + M56-M60-M67-M68-DERIVATION.md (df1c08a8): definition lost in surviving reviews"),
    ("M60", "lost/waived", "Atlas 3:10 PM ruling + M56-M60-M67-M68-DERIVATION.md (df1c08a8): definition lost in surviving reviews"),
    ("M67", "lost/waived", "Atlas 3:10 PM ruling + M56-M60-M67-M68-DERIVATION.md (df1c08a8): definition lost in surviving reviews"),
    ("M68", "lost/waived", "Atlas 3:10 PM ruling + M56-M60-M67-M68-DERIVATION.md (df1c08a8): definition lost in surviving reviews"),
]

# (id, file, gate, desc, old, new)
MUTANTS = [
    # --- kid-chore-law.js (48 mutants -> fast Node law gate) ---
    ("M1", "kid-chore-law.js", "law", "69.99% pays half instead of 0",
     "var TIER_HALF_BP = 7000;", "var TIER_HALF_BP = 6990;"),
    ("M2", "kid-chore-law.js", "law", "70% pays 0 instead of half",
     "if (possible > 0 && bp >= TIER_HALF_BP) {", "if (possible > 0 && bp > TIER_HALF_BP) {"),
    ("M3", "kid-chore-law.js", "law", "89% pays full instead of half",
     "var TIER_FULL_BP = 9000;", "var TIER_FULL_BP = 8900;"),
    ("M4", "kid-chore-law.js", "law", "90% pays half instead of full",
     "if (possible > 0 && bp >= TIER_FULL_BP) {", "if (possible > 0 && bp > TIER_FULL_BP) {"),
    ("M5", "kid-chore-law.js", "law", "shower excused on a late game",
     "var excused = inWeek && sl.group === \"pm\" && !sl.shower && !!excusedByDay[sl.dayIndex];",
     "var excused = inWeek && sl.group === \"pm\" && !!excusedByDay[sl.dayIndex];"),
    ("M6", "kid-chore-law.js", "law", "excused night kept in possible",
     "if (inWeek && !excused) {", "if (inWeek) {"),
    ("M9", "kid-chore-law.js", "law", "handoff minute off by one",
     "var startMin = (typeof startDay.danFrom === \"number\" && isFinite(startDay.danFrom)) ? startDay.danFrom : HANDOFF_MIN;",
     "var startMin = ((typeof startDay.danFrom === \"number\" && isFinite(startDay.danFrom)) ? startDay.danFrom : HANDOFF_MIN) + 1;"),
    ("M14", "kid-chore-law.js", "law", "last-Friday morning dropped from 52 slots",
     "for (var d = 0; d < 7; d++) {", "for (var d = 1; d < 7; d++) {"),
    ("M24", "kid-chore-law.js", "law", "reset on a non-handoff Friday",
     "while (j < dates.length && diffDaysIso(dates[j - 1], dates[j]) === 1 && calMonths.days[dates[j]] && calMonths.days[dates[j]].withDan === true) {",
     "while (j < dates.length && diffDaysIso(dates[j - 1], dates[j]) === 1 && calMonths.days[dates[j]] && calMonths.days[dates[j]].withDan === true && span.length < 7) {"),
    ("M25", "kid-chore-law.js", "law", "Dec 25 uses 3:00 PM over feed 9:00 AM",
     "var endMin = (typeof endDay.danUntil === \"number\" && isFinite(endDay.danUntil)) ? endDay.danUntil : HANDOFF_MIN;",
     "var endMin = HANDOFF_MIN;"),
    ("M29", "kid-chore-law.js", "law", "planted kc-sick or kcdx- id changes tally",
     "var checked = obj[sl.id] === true;",
     "var checked = obj[sl.id] === true || obj[\"kc-sick\"] === true;"),
    ("M30", "kid-chore-law.js", "law", "lock time rule removed (post-reveal tap counts)",
     "if (hn !== null && typeof revealAtMs === \"number\" && isFinite(revealAtMs) && hn >= revealAtMs) return true;",
     "if (false && hn !== null) return true;"),
    ("M33", "kid-chore-law.js", "law", "revealAt = morning end only (ignores Dec 25 9:00 AM handoff)",
     "var min = Math.min(amEnd, week.endMin);", "var min = amEnd;"),
    ("M35", "kid-chore-law.js", "law", "week turns at midnight instead of handoff minute",
     "var HANDOFF_MIN = 900;", "var HANDOFF_MIN = 0;"),
    ("M37", "kid-chore-law.js", "law", "late check keyed on device clock instead of hub stamp",
     "if (typeof st === \"number\" && !isUnitlessStamp(st) && st >= revealAtMs) return true;",
     "if (Date.now() >= revealAtMs) return true;"),
    ("M38", "kid-chore-law.js", "law", "lock falls back to Date.now() when hubNow is null",
     "if (wkObj && wkObj[LOCK_ID] === true) return true;\n    var hn = getHubNow(opts);",
     "if (wkObj && wkObj[LOCK_ID] === true) return true;\n    var hn = getHubNow(opts); if (hn === null) hn = Date.now();"),
    ("M43", "kid-chore-law.js", "law", "stars/pay recomputed from kc- ids once kcfz exists",
     "if (winner.state === \"valid\") {", "if (false && winner.state === \"valid\") {"),
    ("M44", "kid-chore-law.js", "law", "next-week tap marked late against earlier reveal",
     "var stampLate = typeof st === \"number\" && !isUnitlessStamp(st) && typeof revealAtMs === \"number\" && isFinite(revealAtMs) && st >= revealAtMs;",
     "var stampLate = typeof st === \"number\" && !isUnitlessStamp(st);"),
    ("M45", "kid-chore-law.js", "law", "late copy missing on stamp >= revealAt check",
     "if (typeof st === \"number\" && !isUnitlessStamp(st) && st >= revealAtMs) return true;",
     "if (false && st >= revealAtMs) return true;"),
    ("M46", "kid-chore-law.js", "law", "kcfz conflict picks later-stamped or larger id",
     "if (aNum && bNum && a.stamp !== b.stamp) return a.stamp - b.stamp;",
     "if (aNum && bNum && a.stamp !== b.stamp) return b.stamp - a.stamp;"),
    ("M49", "kid-chore-law.js", "law", "kcfz mask drops/shifts one slot",
     "if (bits[i]) mask |= (1n << BigInt(i));",
     "if (bits[i]) mask |= (1n << BigInt(i + 1));"),
    ("M50", "kid-chore-law.js", "law", "wrong-width kcfz read as valid",
     "if (maskHex.length !== W) return null;", "if (false && maskHex.length !== W) return null;"),
    ("M51", "kid-chore-law.js", "law", "same-length config reorder/rename (wrong fp) read as valid",
     "if (fpParsed && fpParsed.fp === expectedFp) validFzs.push(fpParsed);",
     "if (fpParsed) validFzs.push(fpParsed);"),
    ("M52", "kid-chore-law.js", "law", "unstamped or t:0 true check left out of mask",
     "var bitOn = inWeek && checked && !stampLate;",
     "var bitOn = inWeek && checked && !stampLate && typeof st === \"number\";"),
    ("M54", "kid-chore-law.js", "law", "true slot with bit 0 shows plain tick after kcfz",
     "if (winner && winner.state === \"valid\" && winner.bits) {\n      return !winner.bits[slotIndex];\n    }",
     "if (winner && winner.state === \"valid\" && winner.bits) {\n      return false;\n    }"),
    ("M55", "kid-chore-law.js", "law", "hubStamp returns non-ZERO for raw hub s.t <= 0",
     "if (v <= 0) return ZERO;", "if (v < 0) return ZERO;"),
    ("M57", "kid-chore-law.js", "law", "mask padding bit accepted on synthetic S",
     "if ((val >> BigInt(S)) !== 0n) return null;",
     "if (false && (val >> BigInt(S)) !== 0n) return null;"),
    ("M58", "kid-chore-law.js", "law", "ranking ignores raw hubst (returns ZERO for valid ms)",
     "function recordRankStamp(key, id, opts) {\n    var st = hubStamp(key, id, opts);",
     "function recordRankStamp(key, id, opts) {\n    var st = ZERO;"),
    ("M59", "kid-chore-law.js", "law", "tie-breaker picks lexicographically larger id",
     "return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;",
     "return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;"),
    ("M61", "kid-chore-law.js", "law", "hubNow-null gap between lock and kcfz not shown as unknown",
     "if (hn === null) {\n        return {\n          state: \"unknown\",", "if (false && hn === null) {\n        return {\n          state: \"unknown\","),
    ("M62", "kid-chore-law.js", "law", "wrong FNV-1a basis constant",
     "var h = 0x811c9dc5;", "var h = 0x811c9dc4;"),
    ("M63", "kid-chore-law.js", "law", "all-invalid kcfz week returns none instead of unknown",
     "if (validFzs.length === 0) {\n      return { state: \"unknown\", reason: \"invalid\", locked: false, conflict: conflict };\n    }",
     "if (validFzs.length === 0) {\n      return { state: \"none\", locked: false, conflict: false };\n    }"),
    ("M64", "kid-chore-law.js", "law", "kcfzWinner re-ranks after kcpay exists",
     "if (kcpayIds.length > 0) {", "if (false && kcpayIds.length > 0) {"),
    ("M65", "kid-chore-law.js", "law", "strict kcfz regex accepts uppercase hex",
     "var KCFZ_RE = /^kcfz-([0-9a-f]+)-([0-9a-f]{4})-(0|[1-9]\\d{0,2})-(0|[1-9]\\d{0,2})$/;",
     "var KCFZ_RE = /^kcfz-([0-9a-f]+)-([0-9a-f]{4})-(0|[1-9]\\d{0,2})-(0|[1-9]\\d{0,2})$/i;"),
    ("M66", "kid-chore-law.js", "law", "kcpay with missing kcfz accepted as valid",
     "if (wkObj[winPay.kcfzId] !== true) {\n        return { state: \"unknown\", reason: \"kcpay-missing-kcfz\", locked: true, kcpayId: winPay.id, conflict: conflict };\n      }",
     "if (false && wkObj[winPay.kcfzId] !== true) { return { state: \"unknown\" }; }"),
    ("M69", "kid-chore-law.js", "law", "later-landed stamp beats earlier-landed stamp",
     "if (aNum && !bNum) return -1;", "if (aNum && !bNum) return 1;"),
    ("M70", "kid-chore-law.js", "law", "absent hubst entry treated as ZERO instead of ABSENT",
     "if (!Object.prototype.hasOwnProperty.call(map, fk)) return ABSENT;",
     "if (!Object.prototype.hasOwnProperty.call(map, fk)) return ZERO;"),
    ("M73", "kid-chore-law.js", "law", "pruneHubst removes an unsettled week's entry",
     "if (w.state !== \"valid\") continue;",
     "if (false && w.state !== \"valid\") continue;"),
    ("M74", "kid-chore-law.js", "law", "seconds-scale s.t treated as epoch ms",
     "return typeof st === \"number\" && st > 0 && st < UNITLESS_MAX;",
     "return false;"),
    ("M75", "kid-chore-law.js", "law", "UNITLESS boundary error (<= 1e12 treated as UNITLESS)",
     "return typeof st === \"number\" && st > 0 && st < UNITLESS_MAX;",
     "return typeof st === \"number\" && st > 0 && st <= UNITLESS_MAX;"),
    ("M76", "kid-chore-law.js", "law", "SLOT_COUNT / MASK_HEX_LEN mismatch",
     "var MAX_MASK_HEX_LEN = 17;", "var MAX_MASK_HEX_LEN = 16;"),
    ("M77", "kid-chore-law.js", "law", "pruneHubst never prunes old settled weeks",
     "if (!isFinite(wStartMs) || wStartMs >= cutoff) continue;", "if (true) continue;"),
    ("M79", "kid-chore-law.js", "law", "canWriteKcfz fires even when winner already exists",
     "if (winner.state !== \"none\") return false;", "if (false && winner.state !== \"none\") return false;"),
    ("M80", "kid-chore-law.js", "law", "weekUnitless reads week key only (ignores daily keys)",
     "var slots = kcfzSlots(kid, weekStartIso);\n    for (var i = 0; i < slots.length; i++) {",
     "var slots = kcfzSlots(kid, weekStartIso).filter(function(s){ return s.group === \"wk\"; });\n    for (var i = 0; i < slots.length; i++) {"),
    ("M81", "kid-chore-law.js", "law", "canWriteKcfz skips condition (6) weekUnitless check",
     "if (weekUnitless(kid, weekStartIso, opts)) return false;\n    return true;",
     "if (false && weekUnitless(kid, weekStartIso, opts)) return false;\n    return true;"),
    ("M85", "kid-chore-law.js", "law", "NEW (Atlas 3:10 PM): §0n N-4 own-queue id not ABSENT",
     "if (isInOwnQueue(key, id, opts)) return ABSENT;",
     "if (false && isInOwnQueue(key, id, opts)) return ABSENT;"),
    ("M86", "kid-chore-law.js", "law", "NEW (Atlas 3:10 PM): §0k K4 kcfzx written twice for one kid-week",
     "if (wkObj && wkObj[xid] === true) return false;",
     "if (false && wkObj && wkObj[xid] === true) return false;"),
    ("M88", "kid-chore-law.js", "law", "kcfzMergeMasks uses AND instead of OR",
     "return kcfzBigIntToHex(a | b, S);", "return kcfzBigIntToHex(a & b, S);"),
    ("M89", "kid-chore-law.js", "law", "kcfzBigIntToBits truncates high bits (>53) via Number shift",
     "bits[i] = ((maskBigInt >> BigInt(i)) & 1n) === 1n;", "bits[i] = !!((Number(maskBigInt) >> i) & 1);"),
    ("M87", "kid-chore-law.js", "law", "NEW (Atlas 3:10 PM): J6/K3 ranking on unpaired device or own kcfz queued",
     "if (!paired || !pulled || broken || hasOwnQueuedPrefix(wk, \"kcfz-\", opts)) {",
     "if (false && !paired) {"),

    # --- house-tapsync.js (9 mutants -> fast Node sync gate) ---
    ("M18", "house-tapsync.js", "sync", "non-boolean tapsync value queued",
     "var c = { key: k, id: id, v: !!after[id], t: now };",
     "var c = { key: k, id: id, v: after[id] ? 1 : 0, t: now };"),
    ("M34", "house-tapsync.js", "sync", "hubNow returns Date.now()+0 before any pull (no known flag)",
     "hubNow: function () { return known ? Date.now() + offset : null; },",
     "hubNow: function () { return Date.now() + offset; },"),
    ("M39", "house-tapsync.js", "sync", "push drops non-kc changes from queue",
     "var all = jget(QUEUE, []), q = all.filter(fwGate);",
     "var all = jget(QUEUE, []), q = all.filter(function(c){ return fwGate(c) && String(c.id).indexOf(\"kc-\") === 0; });"),
    ("M40", "house-tapsync.js", "sync", "SEEDED set unconditionally before hub answers",
     "if (document.readyState === \"loading\") document.addEventListener(\"DOMContentLoaded\", tick); else tick();",
     "rawSet(SEEDED, \"1\"); if (document.readyState === \"loading\") document.addEventListener(\"DOMContentLoaded\", tick); else tick();"),
    ("M41", "house-tapsync.js", "sync", "applyServer returns early without applying remote state",
     "function applyServer(taps) {\n    var meta = jget(META, {}), hubst = jget(HUBST, {}), changed = false;",
     "function applyServer(taps) {\n    return false; var meta = {};"),
    ("M71", "house-tapsync.js", "sync", "hubst rewritten on every unchanged poll",
     "if (raw === prev) { lastHubstRaw = raw; return; }", "if (false && raw === prev) { lastHubstRaw = raw; return; }"),
    ("M72", "house-tapsync.js", "sync", "KEY_RE unanchored accepts arbitrary keys",
     "var KEY_RE = /^house-checkoffs:(hayes|harris|ainsley):(week:)?\\d{4}-\\d{2}-\\d{2}$/;",
     "var KEY_RE = /house-checkoffs:/;"),
    ("M78", "house-tapsync.js", "sync", "HUBFW1 v3 refused fw id dropped instead of kept for retry",
     "kept[sk] = { key: c.key, id: c.id, v: c.v, t: c.t, n: n, first: first, due: sentAt + Math.min(SKEW, 30000 * Math.pow(2, n - 1)) };",
     "/* M78 dropped */"),
    ("M83", "house-tapsync.js", "sync", "different kcfz id dropped unsent by fwGate",
     "var f = fwPrefix(c.id);\n    if (!f) return true;",
     "var f = fwPrefix(c.id);\n    if (f && f[0] === \"kcfz\") return false; if (!f) return true;"),

    # --- house-nomoney.js (K1-K3 -> fast Node sync gate) ---
    ("K1", "house-nomoney.js", "sync", "L8 exemption widened to whole #sec-kc",
     "if (!moneyEl && el.hasAttribute && el.hasAttribute(\"data-kc-money\") && el.getAttribute(\"data-kc-kid\") === bodyKid && el.id !== \"sec-kc\") {",
     "if (!moneyEl && el.id === \"sec-kc\") { return true; } if (!moneyEl && el.hasAttribute && el.hasAttribute(\"data-kc-money\")) {"),
    ("K2", "house-nomoney.js", "sync", "L8 exemption removed (own kid money scrubbed)",
     "if (isKcMoneyExempt(node)) return;", "if (false && isKcMoneyExempt(node)) return;"),
    ("K3", "house-nomoney.js", "sync", "L8 exemption honoured for another kid's data-kc-kid",
     "if (!moneyEl && el.hasAttribute && el.hasAttribute(\"data-kc-money\") && el.getAttribute(\"data-kc-kid\") === bodyKid && el.id !== \"sec-kc\") {",
     "if (!moneyEl && el.hasAttribute && el.hasAttribute(\"data-kc-money\") && el.id !== \"sec-kc\") {"),

    # --- kid-chores.js (22 mutants -> fast Node smoke gate) ---
    ("M7", "kid-chores.js", "smoke", "kid board renders another kid's data-kc-kid on money node",
     "var moneyNode = h(\"div\", { class: \"kc-money\", \"data-kc-money\": \"1\", \"data-kc-kid\": kid });",
     "var moneyNode = h(\"div\", { class: \"kc-money\", \"data-kc-money\": \"1\", \"data-kc-kid\": \"hayes\" });"),
    ("M8", "kid-chores.js", "smoke", "dollar sign shown on sheet-chores",
     "box.appendChild(h(\"div\", { class: \"kc-sheet-stars\", \"data-kc-stars\": \"1\", text: starTxt }));",
     "box.appendChild(h(\"div\", { class: \"kc-sheet-stars\", \"data-kc-stars\": \"1\", text: starTxt + \" ($5)\" }));"),
    ("M10", "kid-chores.js", "smoke", "off-week renders chores instead of off-week banner",
     "if (act.custody === \"known\" && !act.onWeek) {", "if (false && act.custody === \"known\" && !act.onWeek) {"),
    ("M11", "kid-chores.js", "smoke", "morning missed grey a minute late",
     "var amMissed = (selectedDayIdx < todayIdx) || (selectedDayIdx === todayIdx && !act.isPayday && pNow.min >= amEnd);",
     "var amMissed = (selectedDayIdx < todayIdx) || (selectedDayIdx === todayIdx && !act.isPayday && pNow.min > amEnd);"),
    ("M12", "kid-chores.js", "smoke", "chore label altered instead of frozen LISTS",
     "h(\"span\", { class: \"kc-lbl\", text: it.label })",
     "h(\"span\", { class: \"kc-lbl\", text: \"FEED:\" + it.label })"),
    ("M15", "kid-chores.js", "smoke", "Morning block not rendered first",
     "sec.appendChild(morningBlock);\n    sec.appendChild(eveningBlock);",
     "sec.appendChild(eveningBlock);\n    sec.appendChild(morningBlock);"),
    ("M16", "kid-chores.js", "smoke", "Thu due weekly chores not greyed on payday",
     "var wkMissed = act.isPayday;", "var wkMissed = false;"),
    ("M19", "kid-chores.js", "smoke", "unknown custody shows $ on kid board",
     "if (act.custody === \"known\") {", "if (true || act.custody === \"known\") {"),
    ("M20", "kid-chores.js", "smoke", "strip starts Saturday instead of Friday",
     "var DAY_NAMES = [\"Fri\", \"Sat\", \"Sun\", \"Mon\", \"Tue\", \"Wed\", \"Thu\"];",
     "var DAY_NAMES = [\"Sat\", \"Sun\", \"Mon\", \"Tue\", \"Wed\", \"Thu\", \"Fri\"];"),
    ("M21", "kid-chores.js", "smoke", "Ainsley gets no stars on kid board",
     "if (tally.earned !== null && tally.possible !== null) {",
     "if (kid !== \"ainsley\" && tally.earned !== null && tally.possible !== null) {"),
    ("M22", "kid-chores.js", "smoke", "legacy list only hidden instead of removed from DOM",
     "if (el.parentNode) el.parentNode.removeChild(el);",
     "el.setAttribute(\"hidden\", \"hidden\");"),
    ("M23", "kid-chores.js", "smoke", "Dad bank sheet pays from legacy engine instead of summary()",
     "if (big) big.textContent = fmtCents(sum.payCents);",
     "if (big) big.textContent = \"$999\";"),
    ("M27", "kid-chores.js", "smoke", "sick/approve control rendered on kid board",
     "var hdrChildren = [h(\"div\", { class: \"kc-title\", text: \"Chores\" })];",
     "var hdrChildren = [h(\"div\", { class: \"kc-title\", text: \"Chores Approve\" })];"),
    ("M31", "kid-chores.js", "smoke", "sheet-chores or Dad bank shows $ or stars with unknown custody",
     "if (!sum || sum.custody !== \"known\") {\n        box.setAttribute(\"data-kc-custody\", \"unknown\");\n        box.appendChild(h(\"div\", { class: \"kc-sheet-stars\", text: \"Chores\" }));",
     "if (!sum || sum.custody !== \"known\") {\n        box.setAttribute(\"data-kc-custody\", \"unknown\");\n        box.appendChild(h(\"div\", { class: \"kc-sheet-stars\", text: \"0 stars $0\" }));"),
    ("M32", "kid-chores.js", "smoke", "chore interaction writes legacy house-bank:v1 key",
     "writeBool(sKey, itemId, !curVal);",
     "lsSet(\"house-bank:v1\", \"{}\"); writeBool(sKey, itemId, !curVal);"),
    ("M36", "kid-chores.js", "smoke", "kid-chores.js writes forbidden kc-sick id",
     "if (L.isDadReservedId(id)) return; /* §0e D3: never write kc-sick or kcdx- */",
     "/* M36 */ lsSet(key, JSON.stringify({ \"kc-sick\": true })); return;"),
    ("M42", "kid-chores.js", "smoke", "tap skips optimistic checkbox update",
     "writeBool(sKey, itemId, !curVal);\n            renderKidBoard(kid);",
     "/* M42 skipped */"),
    ("M47", "kid-chores.js", "smoke", "money figure shown from gap recompute",
     "} else if (tally.state === \"gap\") {\n        /* §0h H4: NO money figure from recompute in lock->kcfz gap */\n        hdrChildren.push(moneyNode);",
     "} else if (tally.state === \"gap\") {\n        moneyNode.textContent = \"$5\";\n        hdrChildren.push(moneyNode);"),
    ("M48", "kid-chores.js", "smoke", "late line put in aria-label instead of aria-describedby",
     "\"aria-describedby\": lateId,",
     "\"aria-label\": late ? L.LATE_COPY : null,"),
    ("M53", "kid-chores.js", "smoke", "paydays() returns revealAt for unknown custody",
     "return [{ weekStartIso: fw.weekStartIso, revealCT: null, revealAt: null }];",
     "return [{ weekStartIso: fw.weekStartIso, revealCT: { date: fw.endDateIso, min: 490 }, revealAt: 1796998200000 }];"),
    ("M82", "kid-chores.js", "smoke", "kid #sec-kc money node paints a $ figure after freeze/pay",
     "/* EMERG1A · no currency on a kid board: the stars line says it; this node stays as the Bank of Dad mount */",
     "moneyNode.textContent = \"$1\";"),
    ("M84", "kid-chores.js", "smoke", "kcfzx written twice on refresh",
     "if (L.canWriteKcfzx(kid, w.weekStartIso, opts)) {\n        var xid = L.kcfzxId(w.weekStartIso);\n        if (xid) writeBool(wk, xid, true);\n      }",
     "var xid = L.kcfzxId(w.weekStartIso); if (xid) lsSet(wk, JSON.stringify(Object.assign(jget(wk, {}), { [xid]: true })));"),

    # --- Repo / Playwright 2-device browser mutants (5 mutants) ---
    ("M13", "kids-data.js", "smoke", "kids-data.js edited vs merge-base sha256",
     "\"use strict\";", "\"use strict\"; /* M13 */"),
    ("M17", "kid-chores.js", "pw2", "persistence lost on reload (browser 2-device)",
     "lsSet(key, JSON.stringify(obj));", "/* M17 no persist */"),
    ("M26", "kid-chores.js", "pw2", "late missed-grey tap earns nothing (browser)",
     "disabled: tally.locked", "disabled: tally.locked || missed"),
    ("M28", "kid-chores.js", "smoke", "post-reveal tap changes tally on locked board",
     "if (isLockedNow) return;", "if (false && isLockedNow) return;"),
    ("M28b", "kid-chores.js", "smoke", "kc-lock writer skipped (kc-lock never written/synced)",
     "if (wkObj[L.LOCK_ID] !== true) {\n          writeBool(wk, L.LOCK_ID, true);\n        }",
     "/* M28b lock writer skipped */"),
]

def run_gate(workdir, gate_name):
    env = os.environ.copy()
    env["TMPDIR"] = TMP_ROOT
    env["NODE_PATH"] = NODE_PATH
    if gate_name == "pw2":
        env["KC2_PIN"] = "2"
    elif gate_name == "pw3":
        env["KC2_PIN"] = "3"
    else:
        env.pop("KC2_PIN", None)
    r = subprocess.run(
        GATES[gate_name],
        cwd=workdir,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        timeout=120,
    )
    return r.returncode, r.stdout, r.stderr

def main():
    t0 = time.time()
    assert len(MUTANTS) == 89, f"Expected 89 active mutants, got {len(MUTANTS)}"
    assert len(WAIVED) == 4, f"Expected 4 waived mutants, got {len(WAIVED)}"

    sel = MUTANTS
    if len(sys.argv) > 1:  # CALFILTER1 r3b: "--slice=i/n" runs every n-th mutant from i, so a run can be split into shards
        i, n = (int(x) for x in sys.argv[1].split("=", 1)[1].split("/"))
        assert sys.argv[1].startswith("--slice=") and 1 <= i <= n, sys.argv[1]
        sel = MUTANTS[i - 1::n]
        # IL-178: a slice that selects no mutant tests nothing, so it can never be ok
        if i > len(MUTANTS) or not sel:
            print(json.dumps({"ok": False, "stage": "empty slice", "slice": sys.argv[1], "active_total": 0}))
            sys.exit(1)
    work = tempfile.mkdtemp(prefix="kc2-mut-", dir=TMP_ROOT)
    try:
        shutil.copytree(
            REPO,
            os.path.join(work, "repo"),
            ignore=shutil.ignore_patterns(".git", "node_modules"),
        )
        wrepo = os.path.join(work, "repo")

        # 1. Clean control across all gates
        controls = {}
        for gname in ["law", "sync", "smoke", "pw2", "pw3"]:
            rc, out, err = run_gate(wrepo, gname)
            controls[gname] = rc == 0
            if rc != 0:
                print(json.dumps({"ok": False, "stage": "control", "gate": gname, "rc": rc, "stdout": out[-800:], "stderr": err[-800:]}))
                sys.exit(1)

        clean_cache = {}
        for _, rel, _, _, _, _ in MUTANTS:
            if rel not in clean_cache:
                with open(os.path.join(wrepo, rel), "r", encoding="utf-8") as f:
                    clean_cache[rel] = f.read()

        results = []
        survived = []
        unmatched = []
        for mid, rel, gname, desc, old, new in sel:
            orig = clean_cache[rel]
            if old not in orig:
                unmatched.append({"id": mid, "file": rel, "desc": desc})
                results.append({"id": mid, "status": "UNMATCHED", "gate": gname, "file": rel})
                continue
            mutated = orig.replace(old, new, 1)
            fpath = os.path.join(wrepo, rel)
            with open(fpath, "w", encoding="utf-8") as f:
                f.write(mutated)
            try:
                rc, _, _ = run_gate(wrepo, gname)
            finally:
                with open(fpath, "w", encoding="utf-8") as f:
                    f.write(orig)
            if rc != 0:
                results.append({"id": mid, "status": "RED", "gate": gname, "file": rel})
            else:
                survived.append({"id": mid, "gate": gname, "file": rel, "desc": desc})
                results.append({"id": mid, "status": "SURVIVED", "gate": gname, "file": rel})

        waived_rows = [{"id": w[0], "status": w[1], "note": w[2]} for w in WAIVED]
        elapsed = round(time.time() - t0, 2)
        red_count = sum(1 for r in results if r["status"] == "RED")
        summary = {
            "ok": (red_count == len(sel) and len(survived) == 0 and len(unmatched) == 0),
            "control": controls,
            "active_total": len(sel),
            "red": red_count,
            "survived": survived,
            "unmatched": unmatched,
            "waived": waived_rows,
            "elapsed_sec": elapsed,
        }
        print(json.dumps(summary, indent=2))
        sys.exit(0 if summary["ok"] else 1)
    finally:
        shutil.rmtree(work, ignore_errors=True)

if __name__ == "__main__":
    main()
