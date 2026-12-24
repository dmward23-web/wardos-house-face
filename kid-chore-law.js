/* KIDCHORE1 r2 · kid-chore-law.js · frozen config, pure chore/cash law math, hubStamp, kcfz/kcpay parsing & ranking.
   Spec: SPEC-KIDCHORE1-r2-v3r-REBUILT.md (a3f6ae13) + ERRATUM-KIDCHORE1-r2-v3r-N1-REBUILT.md (3b372340).
   Law: KID-CHORE-LAW.md (8fae748a). No DOM, no network, no writes. */
(function (g) {
  "use strict";

  var KIDS = Object.freeze(["hayes", "harris", "ainsley"]);
  var KID_PREFIX = Object.freeze({ hayes: "hay", harris: "har", ainsley: "ain" });

  function freezeItems(arr) {
    return Object.freeze(arr.map(function (it) { return Object.freeze(it); }));
  }

  /* L1 · lists verbatim from KID-CHORE-LAW-2026-12-21-1949-6b37e39c.md (Dan LOCK Dec 21 2026 7:47-7:48 PM CT).
     Ainsley: 3 AM / 4 PM / 5 WK = 54 slots (59 stars/wk). Hayes & Harris: 4 AM / 5 PM / 4 WK = 67 slots (71 stars/wk). */
  var RAW_LISTS = {
    harris: {
      am: [
        { id: "kc-har-am1", label: "Make bed", group: "am", stars: 1, shower: false },
        { id: "kc-har-am2", label: "Get dressed, PJs in hamper + brush teeth", group: "am", stars: 1, shower: false },
        { id: "kc-har-am3", label: "Breakfast dish to sink", group: "am", stars: 1, shower: false },
        { id: "kc-har-am4", label: "Fill water bottle + pack snacks in backpack", group: "am", stars: 1, shower: false }
      ],
      pm: [
        { id: "kc-har-pm1", label: "Backpack + soccer gear and shoes by door", group: "pm", stars: 1, shower: false },
        { id: "kc-har-pm2", label: "Set napkins + forks for dinner + clear his plate", group: "pm", stars: 1, shower: false },
        { id: "kc-har-pm3", label: "Pick up toys + clear bedroom floor", group: "pm", stars: 1, shower: false },
        { id: "kc-har-pm4", label: "Dirty clothes in hamper, bath/shower + brush teeth", group: "pm", stars: 1, shower: true },
        { id: "kc-har-pm5", label: "Bathroom check: wipe toilet seat + hang wet towel", group: "pm", stars: 1, shower: false }
      ],
      wk: [
        { id: "kc-har-wk1", label: "Put clean clothes away in drawers", group: "wk", stars: 2, shower: false },
        { id: "kc-har-wk2", label: "Full bedroom reset (floor clear)", group: "wk", stars: 2, shower: false },
        { id: "kc-har-wk3", label: "Line up shoes in closet", group: "wk", stars: 2, shower: false },
        { id: "kc-har-wk4", label: "Wipe boys' bathroom sink, counter + toilet", group: "wk", stars: 2, shower: false }
      ]
    },
    hayes: {
      am: [
        { id: "kc-hay-am1", label: "Make bed", group: "am", stars: 1, shower: false },
        { id: "kc-hay-am2", label: "Get dressed, PJs in hamper + brush teeth", group: "am", stars: 1, shower: false },
        { id: "kc-hay-am3", label: "Rinse breakfast dish into dishwasher", group: "am", stars: 1, shower: false },
        { id: "kc-hay-am4", label: "Fill water bottle + pack snacks in backpack", group: "am", stars: 1, shower: false }
      ],
      pm: [
        { id: "kc-hay-pm1", label: "Feed bearded dragon + fresh water", group: "pm", stars: 1, shower: false },
        { id: "kc-hay-pm2", label: "Backpack + basketball/sports bag to garage cubby", group: "pm", stars: 1, shower: false },
        { id: "kc-hay-pm3", label: "Clear dinner plate + wipe his spot", group: "pm", stars: 1, shower: false },
        { id: "kc-hay-pm4", label: "Dirty clothes in hamper, shower + brush teeth", group: "pm", stars: 1, shower: true },
        { id: "kc-hay-pm5", label: "Bathroom check: wipe toilet seat + hang wet towel", group: "pm", stars: 1, shower: false }
      ],
      wk: [
        { id: "kc-hay-wk1", label: "Put clean clothes away in drawers/closet", group: "wk", stars: 2, shower: false },
        { id: "kc-hay-wk2", label: "Full bedroom reset (floor + desk/surfaces clear)", group: "wk", stars: 2, shower: false },
        { id: "kc-hay-wk3", label: "Trash + recycling bins to curb", group: "wk", stars: 2, shower: false },
        { id: "kc-hay-wk4", label: "Bearded dragon tank spot-clean", group: "wk", stars: 2, shower: false }
      ]
    },
    ainsley: {
      am: [
        { id: "kc-ain-am1", label: "Make bed + pick up bedroom floor", group: "am", stars: 1, shower: false },
        { id: "kc-ain-am2", label: "Breakfast dishes into dishwasher", group: "am", stars: 1, shower: false },
        { id: "kc-ain-am3", label: "Backpack + swim bag ready by door", group: "am", stars: 1, shower: false }
      ],
      pm: [
        { id: "kc-ain-pm1", label: "Bags to garage cubby + hang wet swim gear", group: "pm", stars: 1, shower: false },
        { id: "kc-ain-pm2", label: "Unload dishwasher / put clean dishes away", group: "pm", stars: 1, shower: false },
        { id: "kc-ain-pm3", label: "Wipe kitchen counters + clear main-floor clutter", group: "pm", stars: 1, shower: false },
        { id: "kc-ain-pm4", label: "Bedroom floor clear, clothes in hamper + shower", group: "pm", stars: 1, shower: true }
      ],
      wk: [
        { id: "kc-ain-wk1", label: "Fold own laundry + put clean clothes away", group: "wk", stars: 2, shower: false },
        { id: "kc-ain-wk2", label: "Full bedroom clean-up (surfaces, floor, trash)", group: "wk", stars: 2, shower: false },
        { id: "kc-ain-wk3", label: "Clean bathroom (sink, mirror, counter, toilet, trash)", group: "wk", stars: 2, shower: false },
        { id: "kc-ain-wk4", label: "House helper job (kitchen trash + tidy/vacuum main floor)", group: "wk", stars: 2, shower: false },
        { id: "kc-ain-wk5", label: "Pack bag for Mom's (chargers, swim gear, school stuff)", group: "wk", stars: 2, shower: false }
      ]
    }
  };

  var LISTS = {};
  var SLOT_COUNTS = {};
  var MASK_HEX_LENS = {};
  KIDS.forEach(function (k) {
    var r = RAW_LISTS[k];
    var am = freezeItems(r.am);
    var pm = freezeItems(r.pm);
    var wk = freezeItems(r.wk);
    var daily = Object.freeze(am.concat(pm));
    var all = Object.freeze(daily.concat(wk));
    LISTS[k] = Object.freeze({ am: am, pm: pm, wk: wk, daily: daily, all: all });
    var sc = daily.length * 7 + wk.length;
    SLOT_COUNTS[k] = sc;
    MASK_HEX_LENS[k] = Math.ceil(sc / 4);
  });
  Object.freeze(LISTS);
  Object.freeze(SLOT_COUNTS);
  Object.freeze(MASK_HEX_LENS);

  function slotCountForKid(kid) {
    return Object.prototype.hasOwnProperty.call(SLOT_COUNTS, kid) ? SLOT_COUNTS[kid] : 0;
  }
  function maskHexLenForKid(kid) {
    return Object.prototype.hasOwnProperty.call(MASK_HEX_LENS, kid) ? MASK_HEX_LENS[kid] : 0;
  }

  var DAILY_STARS = 1;
  var WEEKLY_STARS = 2;
  var TIER_FULL_BP = 9000;
  var TIER_HALF_BP = 7000;
  var CAPS_CENTS = Object.freeze({ hayes: 1000, harris: 1000, ainsley: 2000 });
  var SPLITS_CENTS = Object.freeze({
    hayes: Object.freeze({
      full: Object.freeze({ save: 500, spend: 400, give: 100 }),
      half: Object.freeze({ save: 250, spend: 200, give: 50 }),
      zero: Object.freeze({ save: 0, spend: 0, give: 0 })
    }),
    harris: Object.freeze({
      full: Object.freeze({ save: 500, spend: 400, give: 100 }),
      half: Object.freeze({ save: 250, spend: 200, give: 50 }),
      zero: Object.freeze({ save: 0, spend: 0, give: 0 })
    }),
    ainsley: Object.freeze({
      full: Object.freeze({ save: 1000, spend: 800, give: 200 }),
      half: Object.freeze({ save: 500, spend: 400, give: 100 }),
      zero: Object.freeze({ save: 0, spend: 0, give: 0 })
    })
  });

  var HANDOFF_MIN = 900;          /* 3:00 PM CT */
  var DROP_FALLBACK_MIN = 490;    /* 8:10 AM CT */
  var NOSCHOOL_AM_END_MIN = 660;  /* 11:00 AM CT */
  var LATE_GAME_END_MIN = 1200;   /* 8:00 PM CT */
  var FREEZE_DELAY_MS = 10 * 60 * 1000;
  var STALE_FEED_MS = 36 * 60 * 60 * 1000;
  var PRUNE_AGE_MS = 8 * 7 * 86400000;
  var UNITLESS_MAX = 1e12;
  var LEGACY_SLOT_COUNT = 52;
  var MAX_SLOT_COUNT = 67;
  var MAX_MASK_HEX_LEN = 17;
  var SLOT_COUNT = MAX_SLOT_COUNT;
  var MASK_HEX_LEN = MAX_MASK_HEX_LEN;
  var INFER_SLOT_COUNT_BY_HEX_LEN = Object.freeze({ 13: 52, 14: 54, 17: 67 });
  /* KIDCASH1a config constants (SPEC-KIDCASH1a-v3s-REBUILT.md §Files/ownership) */
  var BANK_RATE_TABLE = Object.freeze([Object.freeze({ from: "2026-12-11", bp: 500 })]);
  /* KIDFIX1 · SPEC-KIDCASH1a [v3d]: the Dan week of the first payday after the 1a-1 push (live Dec 22 2026 -> payday Fri Dec 25).
     Earlier weeks are ignored and the opening balance is 0. */
  var OPEN_WEEK = "2026-12-18";
  var SETTLE_MIN = 10;
  var KCPAY_CAP_MIN = 60;
  var WR_REASONS = Object.freeze(["Goal", "Toy", "Treat", "Other"]);

  /* §0e D3 · reserved for DADCTL1; kid-chores.js never writes or reads these prefixes */
  var DAD_ID_PREFIXES = Object.freeze(["kc-sick", "kcdx-"]);
  var LATE_COPY = "Checked after payday closed. Not counted this week.";
  var DAD_UNITLESS_COPY = "Late checks: can't tell yet.";
  var UNKNOWN_MONEY_COPY = "Bank total is updating.";

  var ABSENT = "ABSENT";
  var ZERO = "ZERO";
  var HUBST_KEY = "house-tapsync:hubst:v1";
  var QUEUE_KEY = "house-tapsync:queue";
  var LOCK_ID = "kc-lock";

  var ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  var KEY_DATE_RE = /^house-checkoffs:(hayes|harris|ainsley):(week:)?(\d{4}-\d{2}-\d{2})$/;
  var KCFZ_RE = /^kcfz-([0-9a-f]+)-([0-9a-f]{4})-(0|[1-9]\d{0,2})-(0|[1-9]\d{0,2})$/;
  var KCPAY_RE = /^kcpay-(20\d\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01]))-(0|[1-9]\d{0,5})-(0|[1-9]\d{0,5})-([0-9a-f]+)-([0-9a-f]{4})-(0|[1-9]\d{0,2})-(0|[1-9]\d{0,2})$/;
  var KCFZX_RE = /^kcfzx-20\d\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/;

  var ctFmt = null;
  try {
    ctFmt = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    });
  } catch (e) { ctFmt = null; }

  function pad2(n) { return n < 10 ? "0" + n : String(n); }

  function dayOfWeekIso(dateIso) {
    var m = ISO_RE.exec(String(dateIso || ""));
    if (!m) return -1;
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
  }

  function addDaysIso(dateIso, delta) {
    var m = ISO_RE.exec(String(dateIso || ""));
    if (!m) return "";
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + (delta | 0)));
    return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
  }

  function diffDaysIso(aIso, bIso) {
    var ma = ISO_RE.exec(String(aIso || "")), mb = ISO_RE.exec(String(bIso || ""));
    if (!ma || !mb) return NaN;
    var ta = Date.UTC(+ma[1], +ma[2] - 1, +ma[3]);
    var tb = Date.UTC(+mb[1], +mb[2] - 1, +mb[3]);
    return Math.round((tb - ta) / 86400000);
  }

  function ctParts(ms) {
    var d = new Date(ms);
    if (ctFmt && typeof ctFmt.formatToParts === "function") {
      var parts = ctFmt.formatToParts(d), y = "", mo = "", da = "", h = 0, mi = 0;
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        if (p.type === "year") y = p.value;
        else if (p.type === "month") mo = p.value;
        else if (p.type === "day") da = p.value;
        else if (p.type === "hour") h = (+p.value) % 24;
        else if (p.type === "minute") mi = +p.value;
      }
      var date = y + "-" + mo + "-" + da;
      return { date: date, min: h * 60 + mi, dow: dayOfWeekIso(date) };
    }
    var f = new Date(ms - 6 * 3600000);
    var fd = f.getUTCFullYear() + "-" + pad2(f.getUTCMonth() + 1) + "-" + pad2(f.getUTCDate());
    return { date: fd, min: f.getUTCHours() * 60 + f.getUTCMinutes(), dow: f.getUTCDay() };
  }

  function ctToEpochMs(dateIso, min) {
    var m = ISO_RE.exec(String(dateIso || ""));
    if (!m) return NaN;
    var targetMin = Math.max(0, Math.min(1439, Math.floor(min)));
    var hh = Math.floor(targetMin / 60), mm = targetMin % 60;
    var guess = Date.UTC(+m[1], +m[2] - 1, +m[3], hh + 6, mm, 0, 0);
    for (var i = 0; i < 3; i++) {
      var p = ctParts(guess);
      var dd = diffDaysIso(p.date, dateIso);
      var dm = (dd * 1440) + (targetMin - p.min);
      if (dm === 0) return guess;
      guess += dm * 60000;
    }
    return guess;
  }

  function format12h(min) {
    var m = ((Math.floor(min) % 1440) + 1440) % 1440;
    var h24 = Math.floor(m / 60), mm = m % 60;
    var ap = h24 >= 12 ? "PM" : "AM";
    var h12 = h24 % 12;
    if (h12 === 0) h12 = 12;
    return h12 + ":" + pad2(mm) + " " + ap;
  }

  function dayKey(kid, dateIso) { return "house-checkoffs:" + kid + ":" + dateIso; }
  function weekKey(kid, weekStartIso) { return "house-checkoffs:" + kid + ":week:" + weekStartIso; }

  function parseKeyDate(key) {
    var m = KEY_DATE_RE.exec(String(key || ""));
    if (!m) return null;
    return { kid: m[1], isWeek: !!m[2], date: m[3] };
  }

  function isDadReservedId(id) {
    var s = String(id || "");
    for (var i = 0; i < DAD_ID_PREFIXES.length; i++) {
      if (s.indexOf(DAD_ID_PREFIXES[i]) === 0) return true;
    }
    return false;
  }

  function utf8Bytes(str) {
    var s = String(str), out = [];
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c < 0x80) {
        out.push(c);
      } else if (c < 0x800) {
        out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
        var c2 = s.charCodeAt(++i);
        var cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return out;
  }

  /* §0m M-1 · FNV-1a 32-bit over UTF-8 bytes, low 16 bits as 4 lowercase hex */
  function fnv1a16(str) {
    var bytes = utf8Bytes(str);
    var h = 0x811c9dc5;
    for (var i = 0; i < bytes.length; i++) {
      h = Math.imul(h ^ bytes[i], 0x01000193) >>> 0;
    }
    return ("0000" + (h & 0xffff).toString(16)).slice(-4);
  }

  /* §0i I1 · 7 days (day index 0..6, Fri first) × daily chores + weekly chores = 54 slots (Ainsley: 7 daily + 5 weekly) or 67 slots (Hayes, Harris: 9 daily + 4 weekly), per SLOT_COUNTS */
  function kcfzSlots(kid, weekStartIso) {
    var cfg = LISTS[kid];
    if (!cfg || !ISO_RE.test(String(weekStartIso || ""))) return [];
    var slots = [];
    for (var d = 0; d < 7; d++) {
      var date = addDaysIso(weekStartIso, d);
      var dk = dayKey(kid, date);
      for (var i = 0; i < cfg.daily.length; i++) {
        var it = cfg.daily[i];
        slots.push({ key: dk, id: it.id, date: date, dayIndex: d, group: it.group, stars: it.stars, shower: it.shower });
      }
    }
    var wk = weekKey(kid, weekStartIso);
    for (var j = 0; j < cfg.wk.length; j++) {
      var w = cfg.wk[j];
      slots.push({ key: wk, id: w.id, date: null, dayIndex: -1, group: "wk", stars: w.stars, shower: false });
    }
    return slots;
  }

  function kcfzFp(kid, weekStartIso) {
    var slots = kcfzSlots(kid, weekStartIso);
    var ids = [];
    for (var i = 0; i < slots.length; i++) ids.push(slots[i].id);
    return fnv1a16(ids.join(","));
  }

  /* >53-bit BigInt bitmask primitives (Ainsley = 54 slots / 14 hex, Hayes & Harris = 67 slots / 17 hex).
     Wire format: canonical lowercase fixed-width hex string of length ceil(S/4), bit i = 1n << BigInt(i),
     padding bits >= S MUST be 0. Zero 53-bit Number bitwise/precision ops anywhere. */
  function kcfzBitsToBigInt(bits, slotCount) {
    var S = typeof slotCount === "number" ? slotCount : (bits ? bits.length : 0);
    if (!Number.isInteger(S) || S <= 0 || !bits || bits.length < S) return null;
    var mask = 0n;
    for (var i = 0; i < S; i++) {
      if (bits[i]) mask |= (1n << BigInt(i));
    }
    return mask;
  }

  function kcfzBigIntToHex(maskBigInt, slotCount) {
    var S = typeof slotCount === "number" ? slotCount : 0;
    if (typeof maskBigInt !== "bigint" || maskBigInt < 0n || !Number.isInteger(S) || S <= 0) return null;
    if ((maskBigInt >> BigInt(S)) !== 0n) return null;
    var W = Math.ceil(S / 4);
    var hex = maskBigInt.toString(16);
    if (hex.length > W) return null;
    return hex.length < W ? "0".repeat(W - hex.length) + hex : hex;
  }

  function kcfzHexToBigInt(maskHex, slotCount) {
    if (typeof maskHex !== "string" || !/^[0-9a-f]+$/.test(maskHex)) return null;
    var S = typeof slotCount === "number" ? slotCount : (INFER_SLOT_COUNT_BY_HEX_LEN[maskHex.length] || 0);
    if (!Number.isInteger(S) || S <= 0) return null;
    var W = Math.ceil(S / 4);
    if (maskHex.length !== W) return null;
    var val = BigInt("0x" + maskHex);
    if ((val >> BigInt(S)) !== 0n) return null;
    return val;
  }

  function kcfzBigIntToBits(maskBigInt, slotCount) {
    var S = typeof slotCount === "number" ? slotCount : 0;
    if (typeof maskBigInt !== "bigint" || maskBigInt < 0n || !Number.isInteger(S) || S <= 0) return null;
    if ((maskBigInt >> BigInt(S)) !== 0n) return null;
    var bits = new Array(S);
    for (var i = 0; i < S; i++) {
      bits[i] = ((maskBigInt >> BigInt(i)) & 1n) === 1n;
    }
    return bits;
  }

  function kcfzMergeMasks(aHex, bHex, slotCount) {
    var a = kcfzHexToBigInt(aHex, slotCount);
    var b = kcfzHexToBigInt(bHex, slotCount);
    if (a === null || b === null) return null;
    var S = typeof slotCount === "number" ? slotCount : (INFER_SLOT_COUNT_BY_HEX_LEN[aHex.length] || 0);
    return kcfzBigIntToHex(a | b, S);
  }

  function kcfzMaskHex(bits, slotCount) {
    var S = typeof slotCount === "number" ? slotCount : (bits ? bits.length : SLOT_COUNT);
    var mask = kcfzBitsToBigInt(bits, S);
    return mask === null ? null : kcfzBigIntToHex(mask, S);
  }

  function kcfzId(kid, weekStartIso, bits, earned, possible) {
    var slots = kcfzSlots(kid, weekStartIso);
    var S = slots.length;
    if (!S || !bits || bits.length !== S) return null;
    if (!Number.isInteger(earned) || !Number.isInteger(possible) || earned < 0 || possible < 0 || earned > possible || possible > 999) return null;
    var maskHex = kcfzMaskHex(bits, S);
    if (!maskHex) return null;
    var fp = kcfzFp(kid, weekStartIso);
    return "kcfz-" + maskHex + "-" + fp + "-" + earned + "-" + possible;
  }

  function kcfzxId(weekStartIso) {
    var m = ISO_RE.exec(String(weekStartIso || ""));
    if (!m) return null;
    var id = "kcfzx-" + m[1] + m[2] + m[3];
    return KCFZX_RE.test(id) ? id : null;
  }

  /* §0m M-1 · strict parse: lowercase hex, exact fp 4 hex, exact mask width ceil(S/4), no padding bits set, no leading zeros, earned <= possible */
  function kcfzParse(id, expectedSlotCount) {
    if (typeof id !== "string") return null;
    var m = KCFZ_RE.exec(id);
    if (!m) return null;
    var maskHex = m[1], fp = m[2], earned = +m[3], possible = +m[4];
    var S = typeof expectedSlotCount === "number" ? expectedSlotCount : (INFER_SLOT_COUNT_BY_HEX_LEN[maskHex.length] || 0);
    if (!Number.isInteger(S) || S <= 0) return null;
    if (earned > possible) return null;
    var maskBigInt = kcfzHexToBigInt(maskHex, S);
    if (maskBigInt === null) return null;
    var bits = kcfzBigIntToBits(maskBigInt, S);
    var items = 0;
    for (var i = 0; i < S; i++) if (bits[i]) items++;
    return { id: id, maskHex: maskHex, maskBigInt: maskBigInt, bits: bits, fp: fp, earned: earned, possible: possible, items: items };
  }

  function kcpayParse(id, expectedSlotCount) {
    if (typeof id !== "string") return null;
    var m = KCPAY_RE.exec(id);
    if (!m) return null;
    var fzId = "kcfz-" + m[4] + "-" + m[5] + "-" + m[6] + "-" + m[7];
    var fz = kcfzParse(fzId, expectedSlotCount);
    if (!fz) return null;
    return {
      id: id,
      dateCompact: m[1],
      payCents: +m[2],
      saveCents: +m[3],
      kcfzId: fzId,
      maskHex: fz.maskHex,
      maskBigInt: fz.maskBigInt,
      fp: fz.fp,
      earned: fz.earned,
      possible: fz.possible,
      bits: fz.bits,
      items: fz.items
    };
  }

  function getStorage(opts) {
    if (opts && opts.storage) return opts.storage;
    try { return g.localStorage || null; } catch (e) { return null; }
  }

  function readJson(storage, key, fallback) {
    if (!storage) return fallback;
    try {
      var raw = storage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed !== null && typeof parsed === "object" ? parsed : fallback;
    } catch (e) { return fallback; }
  }

  function isHubstBroken(opts) {
    if (opts && typeof opts.broken === "boolean") return opts.broken;
    try {
      return !!(g.HouseTapSync && typeof g.HouseTapSync.hubstBroken === "function" && g.HouseTapSync.hubstBroken());
    } catch (e) { return false; }
  }

  function getQueue(opts) {
    if (opts && Array.isArray(opts.queue)) return opts.queue;
    var arr = readJson(getStorage(opts), QUEUE_KEY, []);
    return Array.isArray(arr) ? arr : [];
  }

  function isInOwnQueue(key, id, opts) {
    var q = getQueue(opts);
    for (var i = 0; i < q.length; i++) {
      var c = q[i];
      if (c && c.key === key && c.id === id) return true;
    }
    return false;
  }

  function hasOwnQueuedPrefix(key, prefix, opts) {
    var q = getQueue(opts);
    for (var i = 0; i < q.length; i++) {
      var c = q[i];
      if (c && c.key === key && typeof c.id === "string" && c.id.indexOf(prefix) === 0) return true;
    }
    return false;
  }

  /* §0n N-2 / N-4 · returns ABSENT | ZERO | positive number */
  function hubStamp(key, id, opts) {
    if (isHubstBroken(opts)) return ABSENT;
    if (isInOwnQueue(key, id, opts)) return ABSENT;
    var map = (opts && opts.hubst) || readJson(getStorage(opts), HUBST_KEY, null);
    if (!map || typeof map !== "object") return ABSENT;
    var fk = key + "|" + id;
    if (!Object.prototype.hasOwnProperty.call(map, fk)) return ABSENT;
    var v = map[fk];
    if (typeof v !== "number" || !isFinite(v)) return ABSENT;
    if (v <= 0) return ZERO;
    return v;
  }

  function isUnitlessStamp(st) {
    return typeof st === "number" && st > 0 && st < UNITLESS_MAX;
  }

  /* §0p P-1 / §0q Q-1 / Q-2 · scans every slot (54 or 67, per kid) of kcfzSlots(kid, weekStartIso) through hubStamp */
  function weekUnitless(kid, weekStartIso, opts) {
    var slots = kcfzSlots(kid, weekStartIso);
    for (var i = 0; i < slots.length; i++) {
      var st = hubStamp(slots[i].key, slots[i].id, opts);
      if (isUnitlessStamp(st)) return true;
    }
    return false;
  }

  function recordRankStamp(key, id, opts) {
    var st = hubStamp(key, id, opts);
    if (isUnitlessStamp(st)) return ABSENT;
    return st;
  }

  function compareRank(a, b) {
    var aNum = typeof a.stamp === "number";
    var bNum = typeof b.stamp === "number";
    if (aNum && !bNum) return -1;
    if (!aNum && bNum) return 1;
    if (aNum && bNum && a.stamp !== b.stamp) return a.stamp - b.stamp;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }

  function isPaired(opts) {
    if (opts && typeof opts.paired === "boolean") return opts.paired;
    var st = getStorage(opts);
    try { return !!(st && st.getItem("wardos-lights-proxy-token")); } catch (e) { return false; }
  }

  function hasPulled(opts) {
    if (opts && typeof opts.pulled === "boolean") return opts.pulled;
    try {
      return !!(g.HouseTapSync && typeof g.HouseTapSync.hubNow === "function" && g.HouseTapSync.hubNow() !== null);
    } catch (e) { return false; }
  }

  function getHubNow(opts) {
    if (opts && Object.prototype.hasOwnProperty.call(opts, "hubNow")) return opts.hubNow;
    try {
      return g.HouseTapSync && typeof g.HouseTapSync.hubNow === "function" ? g.HouseTapSync.hubNow() : null;
    } catch (e) { return null; }
  }

  /* §0k K3, §0l L1, §0m M-2/M-4, §0n N-2, §0p P-1, §0j J6, M87 */
  function kcfzWinner(kid, weekStartIso, opts) {
    var wk = weekKey(kid, weekStartIso);
    var storage = getStorage(opts);
    var wkObj = (opts && opts.weekObj) || (opts && opts.keys && opts.keys[wk]) || readJson(storage, wk, {});
    var S = (opts && typeof opts.slotCount === "number") ? opts.slotCount : slotCountForKid(kid);
    var expectedFp = (opts && opts.expectedFp) || kcfzFp(kid, weekStartIso);

    var kcpayIds = [], kcfzIds = [];
    var keys = Object.keys(wkObj || {});
    for (var i = 0; i < keys.length; i++) {
      var id = keys[i];
      if (wkObj[id] !== true) continue;
      if (id.indexOf("kcpay-") === 0) kcpayIds.push(id);
      else if (id.indexOf("kcfz-") === 0) kcfzIds.push(id);
    }

    var conflict = kcfzIds.length > 1 || kcpayIds.length > 1;
    var paired = isPaired(opts);
    var pulled = hasPulled(opts);
    var broken = isHubstBroken(opts);

    if (kcpayIds.length > 0) {
      var validPays = [];
      for (var p = 0; p < kcpayIds.length; p++) {
        var pp = kcpayParse(kcpayIds[p], S);
        if (pp && pp.fp === expectedFp) validPays.push(pp);
      }
      if (validPays.length === 0) {
        return { state: "unknown", reason: "kcpay-invalid", locked: true, conflict: conflict };
      }
      var winPay = validPays[0];
      if (validPays.length > 1) {
        if (!paired || !pulled || broken || hasOwnQueuedPrefix(wk, "kcpay-", opts) || hasOwnQueuedPrefix(wk, "kcfz-", opts)) {
          return { state: "unknown", reason: "unrankable", locked: true, conflict: true };
        }
        var rankablePays = [];
        for (var rp = 0; rp < validPays.length; rp++) {
          var pst = recordRankStamp(wk, validPays[rp].id, opts);
          if (pst !== ABSENT) rankablePays.push({ id: validPays[rp].id, stamp: pst, rec: validPays[rp] });
        }
        if (rankablePays.length === 0) {
          return { state: "unknown", reason: "unrankable", locked: true, conflict: true };
        }
        rankablePays.sort(compareRank);
        winPay = rankablePays[0].rec;
      }
      if (wkObj[winPay.kcfzId] !== true) {
        return { state: "unknown", reason: "kcpay-missing-kcfz", locked: true, kcpayId: winPay.id, conflict: conflict };
      }
      var lockedFz = kcfzParse(winPay.kcfzId, S);
      if (!lockedFz || lockedFz.fp !== expectedFp) {
        return { state: "unknown", reason: "kcpay-invalid-kcfz", locked: true, kcpayId: winPay.id, conflict: conflict };
      }
      return {
        state: "valid",
        locked: true,
        id: lockedFz.id,
        kcpayId: winPay.id,
        payCents: winPay.payCents,
        saveCents: winPay.saveCents,
        fp: lockedFz.fp,
        maskHex: lockedFz.maskHex,
        bits: lockedFz.bits,
        earned: lockedFz.earned,
        possible: lockedFz.possible,
        items: lockedFz.items,
        conflict: conflict
      };
    }

    if (kcfzIds.length === 0) {
      return { state: "none", locked: false, conflict: false };
    }

    var validFzs = [];
    for (var f = 0; f < kcfzIds.length; f++) {
      var fpParsed = kcfzParse(kcfzIds[f], S);
      if (fpParsed && fpParsed.fp === expectedFp) validFzs.push(fpParsed);
    }
    if (validFzs.length === 0) {
      return { state: "unknown", reason: "invalid", locked: false, conflict: conflict };
    }

    if (!paired || !pulled || broken || hasOwnQueuedPrefix(wk, "kcfz-", opts)) {
      return { state: "unknown", reason: "unrankable", locked: false, conflict: conflict };
    }

    var rankable = [];
    for (var rf = 0; rf < validFzs.length; rf++) {
      var fst = recordRankStamp(wk, validFzs[rf].id, opts);
      if (fst !== ABSENT) rankable.push({ id: validFzs[rf].id, stamp: fst, rec: validFzs[rf] });
    }
    if (rankable.length === 0) {
      return { state: "unknown", reason: "unrankable", locked: false, conflict: conflict };
    }
    rankable.sort(compareRank);
    var win = rankable[0].rec;
    return {
      state: "valid",
      locked: false,
      id: win.id,
      fp: win.fp,
      maskHex: win.maskHex,
      bits: win.bits,
      earned: win.earned,
      possible: win.possible,
      items: win.items,
      conflict: conflict
    };
  }

  /* §0r R-1 · Writer conditions (1)-(6) for M-2 kcfz writer */
  function canWriteKcfz(kid, weekStartIso, revealAtMs, opts) {
    if (typeof revealAtMs !== "number" || !isFinite(revealAtMs)) return false;
    if (!isPaired(opts)) return false;
    var hn = getHubNow(opts);
    if (hn === null || hn < revealAtMs + FREEZE_DELAY_MS) return false;
    var q = getQueue(opts);
    if (q.length > 0) return false;
    var lastPullHubMs = opts && typeof opts.lastPullHubMs === "number" ? opts.lastPullHubMs : null;
    if (lastPullHubMs === null || lastPullHubMs < revealAtMs + FREEZE_DELAY_MS) return false;
    var winner = kcfzWinner(kid, weekStartIso, opts);
    if (winner.state !== "none") return false;
    if (isHubstBroken(opts)) return false;
    var storage = getStorage(opts);
    var slots = kcfzSlots(kid, weekStartIso);
    var cache = {};
    for (var i = 0; i < slots.length; i++) {
      var sl = slots[i];
      if (!Object.prototype.hasOwnProperty.call(cache, sl.key)) {
        cache[sl.key] = (opts && opts.keys && opts.keys[sl.key]) || readJson(storage, sl.key, {});
      }
      if (cache[sl.key] && cache[sl.key][sl.id] === true) {
        if (hubStamp(sl.key, sl.id, opts) === ABSENT) return false;
      }
    }
    var wk = weekKey(kid, weekStartIso);
    var wkObj = (opts && opts.weekObj) || (opts && opts.keys && opts.keys[wk]) || readJson(storage, wk, {});
    var wKeys = Object.keys(wkObj || {});
    for (var j = 0; j < wKeys.length; j++) {
      var wid = wKeys[j];
      if (wkObj[wid] === true && (wid.indexOf("kcfz-") === 0 || wid.indexOf("kcpay-") === 0)) {
        if (hubStamp(wk, wid, opts) === ABSENT) return false;
      }
    }
    if (weekUnitless(kid, weekStartIso, opts)) return false;
    return true;
  }

  /* §0k K4 / §0q Q-1 / Q-1b / M86 */
  function canWriteKcfzx(kid, weekStartIso, opts) {
    if (!isPaired(opts)) return false;
    if (isHubstBroken(opts)) return false;
    if (weekUnitless(kid, weekStartIso, opts)) return false;
    var winner = kcfzWinner(kid, weekStartIso, opts);
    if (!winner.conflict) return false;
    var xid = kcfzxId(weekStartIso);
    if (!xid) return false;
    var wk = weekKey(kid, weekStartIso);
    var wkObj = (opts && opts.weekObj) || (opts && opts.keys && opts.keys[wk]) || readJson(getStorage(opts), wk, {});
    if (wkObj && wkObj[xid] === true) return false;
    if (isInOwnQueue(wk, xid, opts)) return false;
    return true;
  }

  function feedStampMs(calMonths) {
    if (!calMonths || typeof calMonths !== "object") return NaN;
    var raw = calMonths.fetchedAt || calMonths.generatedAt || calMonths.refreshedAt || "";
    if (!raw) return NaN;
    var t = Date.parse(raw);
    return isFinite(t) ? t : NaN;
  }

  function custodyFresh(calMonths, nowMs) {
    if (!calMonths || !calMonths.days || typeof calMonths.days !== "object") {
      return { ok: false, reason: "missing" };
    }
    var st = feedStampMs(calMonths);
    if (isFinite(st) && typeof nowMs === "number" && nowMs - st > STALE_FEED_MS) {
      return { ok: false, reason: "stale" };
    }
    var today = ctParts(nowMs).date;
    var day = calMonths.days[today];
    if (!day || typeof day.withDan !== "boolean") {
      return { ok: false, reason: "no-today" };
    }
    return { ok: true };
  }

  function danWeeks(calMonths) {
    if (!calMonths || !calMonths.days || typeof calMonths.days !== "object") return [];
    var dates = Object.keys(calMonths.days).filter(function (k) { return ISO_RE.test(k); }).sort();
    var out = [];
    var i = 0;
    while (i < dates.length) {
      var d = dates[i];
      if (!calMonths.days[d] || calMonths.days[d].withDan !== true) { i++; continue; }
      var span = [d];
      var j = i + 1;
      while (j < dates.length && diffDaysIso(dates[j - 1], dates[j]) === 1 && calMonths.days[dates[j]] && calMonths.days[dates[j]].withDan === true) {
        span.push(dates[j]);
        j++;
      }
      var startIso = span[0];
      var endIso = span[span.length - 1];
      var startDay = calMonths.days[startIso];
      var endDay = calMonths.days[endIso];
      var startMin = (typeof startDay.danFrom === "number" && isFinite(startDay.danFrom)) ? startDay.danFrom : HANDOFF_MIN;
      var endMin = (typeof endDay.danUntil === "number" && isFinite(endDay.danUntil)) ? endDay.danUntil : HANDOFF_MIN;
      out.push({
        weekStartIso: startIso,
        startMin: startMin,
        endDateIso: endIso,
        endMin: endMin,
        startMs: ctToEpochMs(startIso, startMin),
        endMs: ctToEpochMs(endIso, endMin),
        dates: span
      });
      i = j;
    }
    return out;
  }

  function fallbackWeek(nowMs) {
    var p = ctParts(nowMs);
    var daysSinceFri = (p.dow - 5 + 7) % 7;
    if (daysSinceFri === 0 && p.min < HANDOFF_MIN) daysSinceFri = 7;
    var startIso = addDaysIso(p.date, -daysSinceFri);
    var endIso = addDaysIso(startIso, 7);
    var span = [];
    for (var d = 0; d <= 7; d++) span.push(addDaysIso(startIso, d));
    return {
      weekStartIso: startIso,
      startMin: HANDOFF_MIN,
      endDateIso: endIso,
      endMin: HANDOFF_MIN,
      startMs: ctToEpochMs(startIso, HANDOFF_MIN),
      endMs: ctToEpochMs(endIso, HANDOFF_MIN),
      dates: span
    };
  }

  function activeWeekAt(calMonths, nowMs) {
    var fresh = custodyFresh(calMonths, nowMs);
    if (!fresh.ok) {
      return {
        custody: "unknown",
        reason: fresh.reason,
        onWeek: true,
        week: fallbackWeek(nowMs),
        nextHandoff: null,
        isPayday: false
      };
    }
    var weeks = danWeeks(calMonths);
    var today = ctParts(nowMs).date;
    for (var i = 0; i < weeks.length; i++) {
      var w = weeks[i];
      if (nowMs >= w.startMs && nowMs < w.endMs) {
        return {
          custody: "known",
          onWeek: true,
          week: w,
          nextHandoff: { dateIso: w.endDateIso, min: w.endMin, ms: w.endMs },
          isPayday: today === w.endDateIso
        };
      }
    }
    var next = null;
    for (var j = 0; j < weeks.length; j++) {
      if (weeks[j].startMs > nowMs) {
        next = { dateIso: weeks[j].weekStartIso, min: weeks[j].startMin, ms: weeks[j].startMs };
        break;
      }
    }
    return {
      custody: "known",
      onWeek: false,
      week: null,
      nextHandoff: next,
      isPayday: false
    };
  }

  function weekForDate(calMonths, dateIso) {
    var weeks = danWeeks(calMonths);
    for (var i = 0; i < weeks.length; i++) {
      var w = weeks[i];
      if (dateIso >= w.weekStartIso && dateIso < w.endDateIso) return w;
      if (dateIso === w.weekStartIso) return w;
    }
    return null;
  }

  function isNoSchoolDay(dateIso, calMonths, calLive) {
    var dow = dayOfWeekIso(dateIso);
    if (dow === 0 || dow === 6) return true;
    if (dateIso.slice(5) === "12-25") return true;
    var day = calMonths && calMonths.days && calMonths.days[dateIso];
    if (day && day.noSchool === true) return true;
    if (day && Array.isArray(day.items)) {
      for (var i = 0; i < day.items.length; i++) {
        var l = String((day.items[i] && day.items[i].l) || "");
        if (/\bno\s+school\b|\bwinter\s+break\b|\bspring\s+break\b|\bholiday\b|\bchristmas\b/i.test(l)) return true;
      }
    }
    return false;
  }

  /* DAYLABEL1 (Dan, Tue Dec 22 2026) · six slots swap their DISPLAY text by the day's school and activity. Ids, slots, stars and
     RAW_LISTS never change. Order per slot: [school + activity, school only, activity only, neither]. */
  var DAY_LABELS = Object.freeze({
    "kc-ain-am3": ["Backpack + swim bag ready by door", "Backpack + water bottle ready by door",
      "Swim bag + water bottle ready by door", "Fill water bottle + tidy bedroom surfaces"],
    "kc-ain-pm1": ["Bags to garage cubby + hang wet swim gear", "Backpack to garage cubby + unpack lunchbox",
      "Hang wet swim gear + towel to laundry", "Shoes to garage cubby + lay out tomorrow's clothes"],
    "kc-hay-am4": ["Fill water bottle + pack snacks in backpack", "Fill water bottle + pack snacks in backpack",
      "Fill water bottle + tidy desk/nightstand", "Fill water bottle + tidy desk/nightstand"],
    "kc-hay-pm2": ["Backpack + basketball/sports bag to garage cubby", "Backpack + shoes to garage cubby",
      "Basketball/sports bag + shoes to garage cubby", "Shoes to garage cubby + 10-min living room pickup"],
    "kc-har-am4": ["Fill water bottle + pack snacks in backpack", "Fill water bottle + pack snacks in backpack",
      "Fill water bottle + put away morning toys/books", "Fill water bottle + put away morning toys/books"],
    "kc-har-pm1": ["Backpack + soccer gear and shoes by door", "Backpack + shoes to garage cubby",
      "Soccer gear + shoes to garage cubby", "Shoes to garage cubby + put away living room toys"]
  });
  var ACTIVITY_RE = Object.freeze({
    ainsley: /\bswim\b/i,
    hayes: /\b(basketball|sports?|practice|game|baseball|soccer|futsal)\b/i,
    harris: /\b(soccer|futsal)\b/i
  });

  function choreLabelForDay(kid, item, daySched) {
    if (!item) return "";
    var v = Object.prototype.hasOwnProperty.call(DAY_LABELS, item.id) ? DAY_LABELS[item.id] : null;
    if (!v || !daySched || String(item.id).indexOf("kc-" + KID_PREFIX[kid] + "-") !== 0) return item.label;
    return v[(daySched.hasSchool ? 0 : 2) + (daySched.hasActivity ? 0 : 1)];
  }

  /* Is this calendar line this kid's? own = it came from the kid's own kids-week rows. */
  function eventIsKids(kid, text, tag, own) {
    if (/\bcancel|\bno\s+(swim|practice|game|soccer|futsal|basketball|baseball)\b/i.test(text)) return false;
    var named = KIDS.filter(function (k) { return new RegExp("\\b(" + k + "|" + KID_PREFIX[k] + ")\\b", "i").test(text); });
    if (named.indexOf(kid) >= 0) return true;
    if (/\bkids\b/i.test(text) || (kid !== "ainsley" && /\bboys\b/i.test(text))) return true;
    if (tag === KID_PREFIX[kid]) return true;
    return !!own && !named.length;
  }

  /* The day's (hasSchool, hasActivity). No feed for the date: Monday to Friday is school, Saturday and Sunday are not, no activity. */
  function choreDaySched(kid, dateIso, calMonths, calLive, kidsWeek) {
    var dow = dayOfWeekIso(dateIso);
    var hasSchool = dow >= 1 && dow <= 5 && !isNoSchoolDay(dateIso, calMonths, calLive);
    var re = ACTIVITY_RE[kid];
    var hit = false;
    function see(text, tag, own) {
      text = String(text || "");
      if (!hit && re && re.test(text) && eventIsKids(kid, text, tag, own)) hit = true;
    }
    function onDate(iso) {
      var ms = Date.parse(iso || "");
      return isFinite(ms) && ctParts(ms).date === dateIso;
    }
    var day = calMonths && calMonths.days && calMonths.days[dateIso];
    (day && Array.isArray(day.items) ? day.items : []).forEach(function (it) { if (it) see(it.l, it.c, false); });
    ((calLive && calLive.upcomingLeaves) || []).forEach(function (ev) { if (ev && onDate(ev.start)) see(ev.summary, "", false); });
    var wk = kidsWeek && kidsWeek.kids && kidsWeek.kids[kid];
    if (wk) ["today", "upcoming", "sports", "school", "week", "appointments"].forEach(function (k) {
      (Array.isArray(wk[k]) ? wk[k] : []).forEach(function (r) { if (r && onDate(r.startIso)) see(r.what, "", true); });
    });
    return { hasSchool: hasSchool, hasActivity: hit };
  }

  function morningEndMin(kid, dateIso, calMonths, calLive) {
    var day = calMonths && calMonths.days && calMonths.days[dateIso];
    if (day && day.schoolLeaveMin) {
      if (typeof day.schoolLeaveMin === "number" && isFinite(day.schoolLeaveMin)) return day.schoolLeaveMin;
      if (typeof day.schoolLeaveMin === "object" && typeof day.schoolLeaveMin[kid] === "number") return day.schoolLeaveMin[kid];
    }
    var pref = KID_PREFIX[kid] || kid;
    var kidRe = new RegExp("\\b(" + kid + "|" + pref + ")\\b", "i");
    if (calLive && Array.isArray(calLive.upcomingLeaves)) {
      for (var i = 0; i < calLive.upcomingLeaves.length; i++) {
        var ev = calLive.upcomingLeaves[i];
        if (!ev || ev.allDay || !ev.start) continue;
        var st = Date.parse(ev.start);
        if (!isFinite(st) || ctParts(st).date !== dateIso) continue;
        var sum = String(ev.summary || "");
        if (/\b(school|drop[\s-]?off|leave[\s-]?by)\b/i.test(sum) && (kidRe.test(sum) || /\bkids\b|\ball\b/i.test(sum))) {
          var m = ctParts(st).min;
          if (m >= 360 && m <= 660) return m;
        }
      }
    }
    return isNoSchoolDay(dateIso, calMonths, calLive) ? NOSCHOOL_AM_END_MIN : DROP_FALLBACK_MIN;
  }

  function revealForWeek(kid, week, calMonths, calLive) {
    if (!week || !week.endDateIso) return { revealCT: null, revealAt: null };
    var amEnd = morningEndMin(kid, week.endDateIso, calMonths, calLive);
    var min = Math.min(amEnd, week.endMin);
    return {
      revealCT: { date: week.endDateIso, min: min },
      revealAt: ctToEpochMs(week.endDateIso, min)
    };
  }

  function isLateGameNight(kid, dateIso, calMonths, calLive) {
    var pref = KID_PREFIX[kid] || kid;
    var kidRe = new RegExp("\\b(" + kid + "|" + pref + ")\\b", "i");
    var gameRe = /\b(game|practice|scrimmage|tournament|tourney|match|meet|swim|soccer|basketball|baseball|softball|football|volleyball|hockey|lacrosse)\b/i;

    var day = calMonths && calMonths.days && calMonths.days[dateIso];
    if (day && day.lateGame) {
      if (day.lateGame === true) return true;
      if (typeof day.lateGame === "object" && day.lateGame[kid] === true) return true;
    }
    if (day && Array.isArray(day.items)) {
      for (var i = 0; i < day.items.length; i++) {
        var it = day.items[i];
        if (!it) continue;
        var matchKid = it.c === pref || it.c === kid || kidRe.test(String(it.l || ""));
        if (!matchKid) continue;
        if (typeof it.endMin === "number" && it.endMin > LATE_GAME_END_MIN && gameRe.test(String(it.l || ""))) return true;
      }
    }
    if (calLive && Array.isArray(calLive.upcomingLeaves)) {
      for (var j = 0; j < calLive.upcomingLeaves.length; j++) {
        var ev = calLive.upcomingLeaves[j];
        if (!ev || ev.allDay || !ev.start || !ev.end) continue;
        var st = Date.parse(ev.start), en = Date.parse(ev.end);
        if (!isFinite(st) || !isFinite(en) || ctParts(st).date !== dateIso) continue;
        var sum = String(ev.summary || "");
        if (!kidRe.test(sum) || !gameRe.test(sum)) continue;
        var endP = ctParts(en);
        if (endP.date > dateIso || endP.min > LATE_GAME_END_MIN) return true;
      }
    }
    return false;
  }

  function isLocked(kid, weekStartIso, revealAtMs, opts) {
    var wk = weekKey(kid, weekStartIso);
    var wkObj = (opts && opts.weekObj) || (opts && opts.keys && opts.keys[wk]) || readJson(getStorage(opts), wk, {});
    if (wkObj && wkObj[LOCK_ID] === true) return true;
    var hn = getHubNow(opts);
    if (hn !== null && typeof revealAtMs === "number" && isFinite(revealAtMs) && hn >= revealAtMs) return true;
    return false;
  }

  function computePay(kid, earned, possible) {
    var cap = CAPS_CENTS[kid] || 0;
    var splits = SPLITS_CENTS[kid] || { full: { save: 0, spend: 0, give: 0 }, half: { save: 0, spend: 0, give: 0 }, zero: { save: 0, spend: 0, give: 0 } };
    var bp = (possible > 0 && earned > 0) ? Math.floor((earned * 10000) / possible) : 0;
    if (possible > 0 && bp >= TIER_FULL_BP) {
      return { bp: bp, tier: "full", payCents: cap, split: splits.full };
    }
    if (possible > 0 && bp >= TIER_HALF_BP) {
      return { bp: bp, tier: "half", payCents: Math.floor(cap / 2), split: splits.half };
    }
    return { bp: bp, tier: "zero", payCents: 0, split: splits.zero };
  }

  function isSlotLate(slotIndex, slot, isChecked, revealAtMs, winner, opts) {
    if (!isChecked) return false;
    if (winner && winner.state === "valid" && winner.bits) {
      return !winner.bits[slotIndex];
    }
    if (typeof revealAtMs !== "number" || !isFinite(revealAtMs)) return false;
    var st = hubStamp(slot.key, slot.id, opts);
    if (typeof st === "number" && !isUnitlessStamp(st) && st >= revealAtMs) return true;
    return false;
  }

  function computeWeekTally(kid, week, revealAtMs, calMonths, calLive, opts) {
    var slots = kcfzSlots(kid, week.weekStartIso);
    var storage = getStorage(opts);
    var keyCache = {};
    function readKey(k) {
      if (!Object.prototype.hasOwnProperty.call(keyCache, k)) {
        keyCache[k] = (opts && opts.keys && opts.keys[k]) || readJson(storage, k, {});
      }
      return keyCache[k] || {};
    }

    var winner = kcfzWinner(kid, week.weekStartIso, opts);
    var unitless = weekUnitless(kid, week.weekStartIso, opts);
    var locked = isLocked(kid, week.weekStartIso, revealAtMs, opts);
    var hn = getHubNow(opts);

    var spanDays = diffDaysIso(week.weekStartIso, week.endDateIso);
    var excusedByDay = {};
    for (var d = 0; d < 7; d++) {
      var dt = addDaysIso(week.weekStartIso, d);
      excusedByDay[d] = isLateGameNight(kid, dt, calMonths, calLive);
    }

    var bits = new Array(slots.length);
    var lateSlots = {};
    var dayDots = [];
    for (var dd = 0; dd < 7; dd++) dayDots.push({ date: addDaysIso(week.weekStartIso, dd), earned: 0, possible: 0, inWeek: dd < spanDays || dd === 0 });

    var possible = 0;
    var liveEarned = 0;
    var gapEarned = 0;

    for (var i = 0; i < slots.length; i++) {
      var sl = slots[i];
      var obj = readKey(sl.key);
      var checked = obj[sl.id] === true;
      var inWeek = true;
      if (sl.dayIndex >= 0) {
        if (sl.dayIndex > spanDays) inWeek = false;
        else if (sl.dayIndex === spanDays && sl.group === "pm") inWeek = false;
      }
      var excused = inWeek && sl.group === "pm" && !sl.shower && !!excusedByDay[sl.dayIndex];
      if (inWeek && !excused) {
        possible += sl.stars;
        if (sl.dayIndex >= 0) dayDots[sl.dayIndex].possible += sl.stars;
      }

      var st = hubStamp(sl.key, sl.id, opts);
      var stampLate = typeof st === "number" && !isUnitlessStamp(st) && typeof revealAtMs === "number" && isFinite(revealAtMs) && st >= revealAtMs;
      var ownQueued = isInOwnQueue(sl.key, sl.id, opts);

      var bitOn = inWeek && checked && !stampLate;
      bits[i] = bitOn;

      var late = isSlotLate(i, sl, checked, revealAtMs, winner, opts);
      if (late) lateSlots[sl.key + "|" + sl.id] = true;

      if (inWeek && checked && !stampLate) {
        liveEarned += sl.stars;
        if (!ownQueued) gapEarned += sl.stars;
        if (sl.dayIndex >= 0 && winner.state !== "valid") {
          dayDots[sl.dayIndex].earned += sl.stars;
        }
      }
    }

    if (winner.state === "valid") {
      for (var k = 0; k < slots.length; k++) {
        if (slots[k].dayIndex >= 0 && winner.bits[k]) {
          dayDots[slots[k].dayIndex].earned += slots[k].stars;
        }
      }
      if (unitless && !winner.locked) {
        return {
          state: "unitless",
          locked: true,
          unitless: true,
          winner: winner,
          earned: null,
          possible: null,
          pay: null,
          bits: winner.bits,
          lateSlots: lateSlots,
          dayDots: dayDots,
          conflict: winner.conflict
        };
      }
      var fPay = computePay(kid, winner.earned, winner.possible);
      return {
        state: "frozen",
        locked: true,
        unitless: unitless,
        winner: winner,
        earned: winner.earned,
        possible: winner.possible,
        pay: fPay,
        bits: winner.bits,
        lateSlots: lateSlots,
        dayDots: dayDots,
        conflict: winner.conflict
      };
    }

    if (winner.state === "unknown") {
      return {
        state: "unknown",
        reason: winner.reason,
        locked: locked,
        unitless: unitless,
        winner: winner,
        earned: null,
        possible: null,
        pay: null,
        bits: bits,
        lateSlots: lateSlots,
        dayDots: dayDots,
        conflict: winner.conflict
      };
    }

    if (unitless) {
      return {
        state: "unitless",
        locked: locked,
        unitless: true,
        winner: winner,
        earned: null,
        possible: null,
        pay: null,
        bits: bits,
        lateSlots: lateSlots,
        dayDots: dayDots,
        conflict: false
      };
    }

    if (locked) {
      if (hn === null) {
        return {
          state: "unknown",
          reason: "hubnow-null-gap",
          locked: true,
          unitless: false,
          winner: winner,
          earned: null,
          possible: null,
          pay: null,
          bits: bits,
          lateSlots: lateSlots,
          dayDots: dayDots,
          conflict: false
        };
      }
      return {
        state: "gap",
        locked: true,
        unitless: false,
        winner: winner,
        earned: gapEarned,
        possible: possible,
        pay: null,
        bits: bits,
        lateSlots: lateSlots,
        dayDots: dayDots,
        conflict: false
      };
    }

    return {
      state: "open",
      locked: false,
      unitless: false,
      winner: winner,
      earned: liveEarned,
      possible: possible,
      pay: computePay(kid, liveEarned, possible),
      bits: bits,
      lateSlots: lateSlots,
      dayDots: dayDots,
      conflict: false
    };
  }

  function pruneHubst(hubstMap, hubNowMs, opts) {
    if (!hubstMap || typeof hubstMap !== "object") return { map: {}, changed: false };
    if (typeof hubNowMs !== "number" || !isFinite(hubNowMs)) return { map: hubstMap, changed: false };
    var cutoff = hubNowMs - PRUNE_AGE_MS;
    var storage = getStorage(opts);

    var settledWeeks = {};
    var wkKeys = [];
    if (opts && opts.keys) {
      wkKeys = Object.keys(opts.keys);
    } else if (storage) {
      for (var i = 0; i < storage.length; i++) {
        var sk = storage.key(i);
        if (sk) wkKeys.push(sk);
      }
    }
    for (var j = 0; j < wkKeys.length; j++) {
      var info = parseKeyDate(wkKeys[j]);
      if (!info || !info.isWeek) continue;
      var wStartMs = ctToEpochMs(info.date, HANDOFF_MIN);
      if (!isFinite(wStartMs) || wStartMs >= cutoff) continue;
      var checkOpts = Object.assign({}, opts || {}, { hubst: hubstMap, paired: true, pulled: true, broken: false });
      if (weekUnitless(info.kid, info.date, checkOpts)) continue;
      var w = kcfzWinner(info.kid, info.date, checkOpts);
      if (w.state !== "valid") continue;
      if (!settledWeeks[info.kid]) settledWeeks[info.kid] = [];
      settledWeeks[info.kid].push({ startIso: info.date, endIso: addDaysIso(info.date, 6) });
    }

    var out = {};
    var changed = false;
    var entries = Object.keys(hubstMap);
    for (var e = 0; e < entries.length; e++) {
      var fullKey = entries[e];
      var bar = fullKey.indexOf("|");
      var lsKey = bar >= 0 ? fullKey.slice(0, bar) : fullKey;
      var p = parseKeyDate(lsKey);
      var drop = false;
      if (p && settledWeeks[p.kid]) {
        var list = settledWeeks[p.kid];
        for (var s = 0; s < list.length; s++) {
          if (p.isWeek) {
            if (p.date === list[s].startIso) { drop = true; break; }
          } else {
            if (p.date >= list[s].startIso && p.date <= list[s].endIso) { drop = true; break; }
          }
        }
      }
      if (drop) changed = true;
      else out[fullKey] = hubstMap[fullKey];
    }
    return { map: changed ? out : hubstMap, changed: changed };
  }

  var api = Object.freeze({
    KIDS: KIDS,
    KID_PREFIX: KID_PREFIX,
    LISTS: LISTS,
    DAILY_STARS: DAILY_STARS,
    WEEKLY_STARS: WEEKLY_STARS,
    TIER_FULL_BP: TIER_FULL_BP,
    TIER_HALF_BP: TIER_HALF_BP,
    CAPS_CENTS: CAPS_CENTS,
    SPLITS_CENTS: SPLITS_CENTS,
    HANDOFF_MIN: HANDOFF_MIN,
    DROP_FALLBACK_MIN: DROP_FALLBACK_MIN,
    NOSCHOOL_AM_END_MIN: NOSCHOOL_AM_END_MIN,
    LATE_GAME_END_MIN: LATE_GAME_END_MIN,
    FREEZE_DELAY_MS: FREEZE_DELAY_MS,
    STALE_FEED_MS: STALE_FEED_MS,
    PRUNE_AGE_MS: PRUNE_AGE_MS,
    SLOT_COUNT: SLOT_COUNT,
    MASK_HEX_LEN: MASK_HEX_LEN,
    LEGACY_SLOT_COUNT: LEGACY_SLOT_COUNT,
    MAX_SLOT_COUNT: MAX_SLOT_COUNT,
    MAX_MASK_HEX_LEN: MAX_MASK_HEX_LEN,
    SLOT_COUNTS: SLOT_COUNTS,
    MASK_HEX_LENS: MASK_HEX_LENS,
    slotCountForKid: slotCountForKid,
    maskHexLenForKid: maskHexLenForKid,
    BANK_RATE_TABLE: BANK_RATE_TABLE,
    OPEN_WEEK: OPEN_WEEK,
    SETTLE_MIN: SETTLE_MIN,
    KCPAY_CAP_MIN: KCPAY_CAP_MIN,
    WR_REASONS: WR_REASONS,
    DAD_ID_PREFIXES: DAD_ID_PREFIXES,
    LATE_COPY: LATE_COPY,
    DAD_UNITLESS_COPY: DAD_UNITLESS_COPY,
    UNKNOWN_MONEY_COPY: UNKNOWN_MONEY_COPY,
    ABSENT: ABSENT,
    ZERO: ZERO,
    HUBST_KEY: HUBST_KEY,
    QUEUE_KEY: QUEUE_KEY,
    LOCK_ID: LOCK_ID,
    ctParts: ctParts,
    ctToEpochMs: ctToEpochMs,
    addDaysIso: addDaysIso,
    diffDaysIso: diffDaysIso,
    dayOfWeekIso: dayOfWeekIso,
    format12h: format12h,
    dayKey: dayKey,
    weekKey: weekKey,
    parseKeyDate: parseKeyDate,
    isDadReservedId: isDadReservedId,
    fnv1a16: fnv1a16,
    kcfzSlots: kcfzSlots,
    kcfzFp: kcfzFp,
    kcfzBitsToBigInt: kcfzBitsToBigInt,
    kcfzBigIntToHex: kcfzBigIntToHex,
    kcfzHexToBigInt: kcfzHexToBigInt,
    kcfzBigIntToBits: kcfzBigIntToBits,
    kcfzMergeMasks: kcfzMergeMasks,
    kcfzMaskHex: kcfzMaskHex,
    kcfzId: kcfzId,
    kcfzxId: kcfzxId,
    kcfzParse: kcfzParse,
    kcpayParse: kcpayParse,
    hubStamp: hubStamp,
    isUnitlessStamp: isUnitlessStamp,
    weekUnitless: weekUnitless,
    kcfzWinner: kcfzWinner,
    canWriteKcfz: canWriteKcfz,
    canWriteKcfzx: canWriteKcfzx,
    custodyFresh: custodyFresh,
    danWeeks: danWeeks,
    fallbackWeek: fallbackWeek,
    activeWeekAt: activeWeekAt,
    weekForDate: weekForDate,
    isNoSchoolDay: isNoSchoolDay,
    choreLabelForDay: choreLabelForDay,
    choreDaySched: choreDaySched,
    morningEndMin: morningEndMin,
    revealForWeek: revealForWeek,
    isLateGameNight: isLateGameNight,
    isLocked: isLocked,
    computePay: computePay,
    isSlotLate: isSlotLate,
    computeWeekTally: computeWeekTally,
    pruneHubst: pruneHubst
  });

  g.KidChoreLaw = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
