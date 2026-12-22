if (typeof document !== "undefined" && typeof document.write === "function" && document.readyState === "loading" && !window.HouseEventDisplay) {
  document.write('<script src="house-event-display.js?v=HOTFIX1"><\/script>');
}
/* LIVELAW1 · Dan's face laws applied at render time to calendar-fed rows (never by editing data/*-live.json or kids-week.json).
 *  1. School colour days ("<school> Orange Day", "Red Day") and dress-up / spirit / pajama / costume days never show as kid rows or
 *     clothing prompts. The colour still drives the quiet school specials indicator (kids-data.js SPECIALS-COLOR1) through
 *     kid._lawColorRows, which no renderer prints.
 *  2. Rows that already ended today (device clock, CT) drop out of kid cards and TODAY / NEXT slots; the next real item
 *     takes the slot, or the slot is left out. Nothing is invented and no placeholder is written.
 *  3. Face text has no em dashes or arrows (same filter as NODATA3).
 * Loaded before kids-data.js / house-board-strip.js / house-today-bind.js / house-hub-tiles-bind.js; every caller is
 * defensive (window.HouseFaceLaw may be missing on an old cached page). */
(function (g) {
  var COLORS = "orange|red|yellow|green|blue|purple|pink|white|black|gold|silver|maroon|rainbow|neon|tie[- ]?dye|camo|pastel|teal|navy";
  /* DRESSOK1 (Dan 2026-10-23 18:48): PJ / pajama / costume / spirit / theme days SHOW as rows. Colour days (Red Day) stay a
     schedule marker only; a "wear <x>" prompt never shows (row dropped if it is only a prompt, clause stripped otherwise). */
  var COLORDAY = new RegExp("\\b(?:" + COLORS + ")\\s+(?:day|out)\\b|\\bcolou?r\\s+day\\b", "i");
  var DRESS = new RegExp(COLORDAY.source + "|^\\s*wear\\b", "i");
  function isColorDay(s) { return COLORDAY.test(String(s == null ? "" : s)); }
  function isDressDay(s) { return DRESS.test(String(s == null ? "" : s)); }

  function faceDash(s) {
    return String(s == null ? "" : s)
      .replace(/\bMOVED\s*[\u2192\u21d2\u27a1]\s*/gi, "moved to ")
      .replace(/\s*[\u2192\u21d2\u27a1]\s*/g, " to ")
      .replace(/\s*\u2014\s*/g, " \u00b7 ")
      /* SCHOOLKEY2 · no en dash on glass: number ranges keep a tight hyphen (5:30-6:30), word ranges read "to", spaced ones a hyphen */
      .replace(/(\d)\s*\u2013\s*(?=\d)/g, "$1-").replace(/([A-Za-z])\u2013(?=[A-Za-z])/g, "$1 to ").replace(/\s*\u2013\s*/g, " - ")
      .replace(/(\s*\u00b7\s*){2,}/g, " \u00b7 ").replace(/^\s*\u00b7\s*|\s*\u00b7\s*$/g, "");
  }

  var DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function ctNow() {
    var d = g.LHClock ? g.LHClock.now() : new Date(), p = {}; /* Living House: follows its ?now test clock when LHClock exists; every other board has none */
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit", hour: "numeric", minute: "2-digit", hourCycle: "h23", weekday: "short" })
        .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
      return { iso: p.year + "-" + p.month + "-" + p.day, day: +p.day, dow: p.weekday.slice(0, 3), min: (+p.hour % 24) * 60 + (+p.minute) };
    } catch (e) {
      return { iso: d.toISOString().slice(0, 10), day: d.getDate(), dow: DOW[d.getDay()], min: d.getHours() * 60 + d.getMinutes() };
    }
  }
  /* "4:55" / "7:00am" / "3:00 PM" -> minutes; bare 12 and 1-6 read as pm (kid-schedule hours, same rule as kids-data AUDIT1) */
  function toMin(h, m, ap) {
    h = +h; m = +m;
    var hh = h % 12;
    if (ap) { if (/p/i.test(ap)) hh += 12; }
    else if (h === 12 || h <= 6) hh += 12;
    return hh * 60 + m;
  }
  /* A row's day relative to today: 0 today, <0 past, >0 future, null unknown */
  function dayOffset(when, now) {
    var s = String(when || "");
    if (/\btoday\b/i.test(s)) return 0;
    if (/\btomorrow\b/i.test(s)) return 1;
    var m = s.match(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\b\.?(?:\s+(?:\w{3}\s+)?(\d{1,2})\b(?!:))?/i);
    if (!m) return null;
    var dow = m[1].slice(0, 1).toUpperCase() + m[1].slice(1, 3).toLowerCase();
    if (m[2]) {
      var dn = +m[2], diff = dn - now.day;
      if (diff < -20) diff += 30; else if (diff > 20) diff -= 30; /* month wrap */
      return diff;
    }
    var di = DOW.indexOf(dow), ti = DOW.indexOf(now.dow);
    if (di < 0 || ti < 0) return null;
    return (di - ti + 7) % 7; /* weekday only: this or the coming week */
  }
  /* End minute of a timed row today: "5:15–6:15" range end, else start + 90 min (school specials run the school day) */
  function endMin(when, what) {
    var txt = String(when || "") + " · " + String(what || "");
    if (/\bAll day\b/i.test(String(when || ""))) return null;
    var r = txt.match(/(\d{1,2}):(\d{2})\s*(am|pm|a|p)?\s*[\u2013\-]\s*(\d{1,2}):(\d{2})\s*(am|pm|a|p)?/i);
    var t = String(when || "").match(/(\d{1,2}):(\d{2})\s*(am|pm|a\b|p\b)?/i) || (r ? [0, r[1], r[2], r[3]] : null);
    if (!t) return null;
    var start = toMin(t[1], t[2], t[3]);
    if (r) { var e = toMin(r[4], r[5], r[6] || r[3]); if (e > start) return e; }
    if (/\bspecials?\b/i.test(String(what || ""))) return Math.max(start + 90, 15 * 60);
    return start + 90;
  }
  function rowText(r) { return r ? String(r.what || r.summary || r.title || r.place || "") + " " + String(r.hint || "") : ""; }
  /* SPECIALSLAW1 r2 · the ONE specials matcher (single source, no mirror). scripts/specials-law.mjs requires this file in node
     (the same createRequire both feeds already use) and passes the school code; the glass calls it without one (chip rows
     carry no school code), so it matches the generic word. A "No Specials" day is never a marker. */
  function isSpecialText(s, schoolAlt) { var t = String(s == null ? "" : s); if (/No Specials/i.test(t)) return false; return (schoolAlt == null ? /\bspecials?\b/i : new RegExp("(?:" + schoolAlt + ") specials?", "i")).test(t); }
  /* a specials row (any day, incl. the "Today · Special" chip) is a day chip only, never a re-picked NEXT / hottest card */
  function isSpecialRow(r) { return !!r && (r.kind === "special" || isSpecialText(rowText(r) + " " + String(r.when || ""))); }
  function faceNowMs() {
    try {
      if (g.HouseScene && typeof g.HouseScene.now === "function") {
        var d = g.HouseScene.now();
        if (d && isFinite(+d)) return +d;
      }
    } catch (e) { /* pinned clock */ }
    try {
      if (g.LHClock && typeof g.LHClock.ms === "function") return g.LHClock.ms();
    } catch (e2) { /* live clock */ }
    return Date.now();
  }
  function rowEnded(r, now) {
    if (!r) return false;
    now = now || ctNow();
    var iso = r.startIso || r.start || "";
    if (iso && /T\d{2}:/.test(String(iso))) {
      var end = Date.parse(r.endIso || r.end || "") || (Date.parse(iso) + 90 * 60000);
      return Number.isFinite(end) && end < faceNowMs();
    }
    var off = dayOffset(r.when, now);
    if (off === null) return false;
    if (off < 0) return true;
    if (off > 0) return false;
    var e2 = endMin(r.when, r.what);
    return e2 !== null && e2 <= now.min;
  }
  function keepRow(r, now) { return !!r && !isDressDay(rowText(r)) && !rowEnded(r, now); }

  /* Sort key for picking the next real item */
  function rowKey(r, now) {
    var off = dayOffset(r.when, now); if (off === null) off = 99;
    var t = String(r.when || "").match(/(\d{1,2}):(\d{2})\s*(am|pm|a\b|p\b)?/i);
    return off * 1440 + (/\bAll day\b/i.test(String(r.when || "")) ? -1 : (t ? toMin(t[1], t[2], t[3]) : 720));
  }
  /* LIVEFIX1 · therapy law (every board): a therapy / counseling row never shows. Generic words here; provider and person
     names live only on the box (~/.config/wardos/privacy-block.txt, read by scripts/private-dir.mjs and cal-months.py),
     so the builders drop those rows before any data file is written. */
  var THERAPY = /(?:\b(?:ot|speech|drs?|doctors?|appointments?|telehealth|sessions?|counsel(?:or|ors|ing|ling|ling)?|anxiety|provider|clinical)\b|\btherap|\bpsycholog|\bpsychiatr)/i;
  function isTherapy(s) {
    var t = String(s == null ? "" : s);
    try { t = t.normalize("NFKC"); } catch (e) { /* */ }
    return THERAPY.test(t);
  }
  var SOFT_SESSION = /\b(?:appointments?|sessions?)\b/i;
  /* Rule B on every kid's own tile and board (r2c: Ainsley too): a health word in any free line blanks that line (the soft words alone do not). */
  var BOY_HEALTH = /therap|provider|clinical|\bclinics?\b|speech|counsel|psycholog|psychiatr|telehealth|anxiety|\bdoctors?\b|\bdrs?\b|\bot\b/i;
  function boyHealthText(s) {
    var t = String(s == null ? "" : s);
    try { t = t.normalize("NFKC"); } catch (e) { /* */ }
    return isTherapy(t) && BOY_HEALTH.test(t);
  }
  function sourceOf(o) {
    if (typeof o === "string") return o;
    if (!o || typeof o !== "object" || Array.isArray(o)) return "";
    var parts = [];
    Object.keys(o).forEach(function (k) {
      if (/^(id|href|url|link|status|providerOptIn)$/i.test(k) || /iso$/i.test(k)) return;
      if (typeof o[k] === "string") parts.push(o[k]);
    });
    return parts.join("\n");
  }
  function rowTherapy(o, kidId) {
    try {
      if (g.HouseEventDisplay && HouseEventDisplay.keepAppointment && HouseEventDisplay.keepAppointment(o, kidId || (o && (o.kid || o.owner)))) return false;
    } catch (e0) { /* display adapter decides */ }
    var raw = sourceOf(o);
    var t = raw;
    try { t = raw.normalize("NFKC"); } catch (e) { /* */ }
    if (isTherapy(t) && !SOFT_SESSION.test(t)) return true;
    if (isTherapy(t) && /therap|provider|clinical|speech|counsel|psycholog|psychiatr|telehealth|anxiety|\bdoctors?\b|\bdrs?\b|\bot\b/i.test(t)) return true;
    var who = String(kidId || (o && (o.kid || o.owner || o.kidId)) || "");
    if (/^hayes$|^harris$/i.test(who) && (isTherapy(t) || SOFT_SESSION.test(t))) return true;
    return false;
  }
  /* LIVEFIX1 · Dan, Nov 10 2026, 6:08 PM CT: her board shows real clock times. $ % stars and quest counts still come off.
     when/time/hours/whenLabel keep the clock ("4:25"); other strings still drop digits, so "Mon 26 · 2:20" keeps "2:20". */
  var AP = "(?:a\\.?m\\.?|p\\.?m\\.?|a\\b|p\\b)";
  var AIN_RANGE = new RegExp("\\d{1,2}(?::\\d{2})?\\s*" + AP + "?\\s*(?:[-\\u2013]|\\bto\\b)\\s*\\d{1,2}(?::\\d{2})?\\s*" + AP + "?", "gi");
  var AIN_CLOCK = new RegExp("\\d{1,2}:\\d{2}\\s*" + AP + "?|\\b\\d{1,2}\\s*(?:am|pm)\\b", "gi");
  var CLOCK_KEYS = { when: 1, time: 1, hours: 1, whenLabel: 1 };
  function ainsleyText(s, keepClock) {
    if (typeof s !== "string") return s;
    var clocks = [];
    var t = s.replace(/\b(?:leave|leaves|at|by|from|until|til|till|@)\s*(?=\$?\d)/gi, "");
    if (keepClock) t = t.replace(AIN_CLOCK, function (m) { clocks.push(m); return "\u0001"; });
    else t = t.replace(AIN_RANGE, "").replace(AIN_CLOCK, "");
    t = t.replace(/\b\d+\s*(?:x|times|min|mins|minutes|hr|hrs|hours|pages?)\b/gi, "")   /* LIVEFIX3d · quest counts ("20 min", "3x") */
      .replace(/\$\s*\d[\d,.]*(?:\s*\/\s*[a-z]+)?/gi, "")
      .replace(/\d+(?:\.\d+)?\s*%/g, "")
      .replace(/\b\d+\s*-\s*(?=[a-z])/gi, "")
      .replace(/[\d$%\u2605\u2606\u272a-\u2730\u2b50]/g, "");
    if (keepClock) { var ci = 0; t = t.replace(/\u0001/g, function () { return clocks[ci++] || ""; }); }
    return t.split(/\s*\u00b7\s*/).map(function (x) { return x.replace(/\s{2,}/g, " ").replace(/^[\s,:+/-]+|[\s,:+/-]+$/g, ""); })
      .filter(Boolean).join(" \u00b7 ");
  }
  var AIN_KEYS = { when: 1, what: 1, hint: 1, hours: 1, where: 1, label: 1, whenLabel: 1, place: 1, summary: 1, title: 1, text: 1, time: 1, blurb: 1 };
  function ainsleyRow(r) {
    if (typeof r === "string") return ainsleyText(r);
    if (Array.isArray(r)) return r.map(ainsleyRow).filter(function (x) { return x !== ""; });
    if (!r || typeof r !== "object") return r;
    for (var k in r) if (Object.prototype.hasOwnProperty.call(r, k)) {
      if (AIN_KEYS[k] && typeof r[k] === "string") r[k] = ainsleyText(r[k], !!CLOCK_KEYS[k]);
      else if (k === "badges" && Array.isArray(r[k])) r[k] = ainsleyRow(r[k]);
    }
    return r;
  }
  function isAinsley(kid, id) { return /^ainsley$/i.test(String(id || "")) || /^ainsley$/i.test(String((kid && (kid.id || kid.name)) || "")); }
  function cleanAinsley(kid) {
    ROW_LISTS.concat(["rides", "missions", "quests"]).forEach(function (k) { if (Array.isArray(kid[k])) kid[k] = kid[k].map(ainsleyRow); });
    ["hottest", "bag"].forEach(function (k) { if (kid[k] && typeof kid[k] === "object") ainsleyRow(kid[k]); });
    if (typeof kid.streakLabel === "string") kid.streakLabel = ainsleyText(kid.streakLabel);
  }
  var ROW_LISTS = ["today", "school", "sports", "appointments", "week", "events", "ahead", "upcoming"];
  /* KIDFIX1 · an all-day row whose printed day is already past, in a feed generated today, is still running (the generator
     drops ended rows), so it reads today. A held or older feed is left alone; the kid "week" list is left alone. */
  var ONGOING_LISTS = ["today", "school", "sports", "appointments", "events", "ahead", "upcoming"];
  function feedIsTodays(data, now) {
    var ms = Date.parse((data && data.refreshedAt) || "");
    if (!isFinite(ms) || data.pfHeldFrom) return false;
    try {
      var p = {};
      new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit", hour: "numeric", minute: "2-digit", hourCycle: "h23" })
        .formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
      /* the first 5 minutes are the generator's "just ended" grace: a one-day row from yesterday can still be in it */
      return p.year + "-" + p.month + "-" + p.day === now.iso && (+p.hour % 24) * 60 + (+p.minute) > 5;
    } catch (e) { return false; }
  }
  function todayOngoing(kid, now) {
    ONGOING_LISTS.forEach(function (k) {
      (Array.isArray(kid[k]) ? kid[k] : []).forEach(function (r) {
        var when = String((r && r.when) || "");
        var m = when.match(/^\s*(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat)\s+\d{1,2}\s*\u00b7\s*All day\s*$/i);
        if (m && dayOffset(when, now) < 0) r.when = "Today \u00b7 All day";
      });
    });
  }
  function cleanKid(kid, now, id) {
    if (!kid || typeof kid !== "object") return;
    var colorRows = kid._lawColorRows || [];
    ROW_LISTS.forEach(function (k) {
      if (!Array.isArray(kid[k])) return;
      kid[k] = kid[k].filter(function (r) {
        if (r && rowTherapy(r, id)) return false;   /* LIVEFIX1 */
        if (r && isDressDay(rowText(r))) { if (/\b(orange|yellow|green|red)\s+day\b/i.test(rowText(r))) colorRows.push(r); return false; }
        return !rowEnded(r, now);
      });
    });
    kid._lawColorRows = colorRows;
    var hot = kid.hottest;
    if (hot && (isDressDay(rowText(hot)) || rowTherapy(hot, id) || rowEnded(hot, now))) {
      var pool = [];
      ["today", "appointments", "sports", "school", "week"].forEach(function (k) { (kid[k] || []).forEach(function (r) { if (r && r.what && keepRow(r, now) && r.kind !== "note" && !isSpecialRow(r) && !/\bwith Dad\b|\bDad week\b|\bat home\b/i.test(r.what) && !(dayOffset(r.when, now) === 0 && /\bAll day\b/i.test(String(r.when || "")))) pool.push(r); /* NEXT = the next thing coming up; today's all-day notes stay in their own rows */ }); }); /* custody-law:allow (matcher that skips these rows) */
      pool.sort(function (a, b) { return rowKey(a, now) - rowKey(b, now); });
      var nx = pool[0];
      if (nx) {
        var parts = String(nx.when || "").split("\u00b7").map(function (x) { return x.trim(); }).filter(Boolean);
        var head = (parts[0] || "").split(/\s+/)[0].toUpperCase();
        var caps = String(hot.what || "") === String(hot.what || "").toUpperCase();
        kid.hottest = { when: head ? (head + (parts[1] ? " \u00b7 " + parts[1] : "")) : (nx.when || ""), what: caps ? String(nx.what).toUpperCase() : nx.what, where: nx.hint || "", badges: [head, parts[1] || ""].filter(Boolean), _law: "next" };
      } else {
        delete kid.hottest;
      }
    }
  }
  /* a copy with still-running all-day rows relabelled; anything unexpected hands the input back untouched */
  function readOngoing(data) {
    try {
      var now = ctNow();
      if (!data || !data.kids || !feedIsTodays(data, now)) return data;
      var copy = JSON.parse(JSON.stringify(data));
      Object.keys(copy.kids).forEach(function (id) { if (copy.kids[id] && typeof copy.kids[id] === "object") todayOngoing(copy.kids[id], now); });
      return copy;
    } catch (e) { return data; }
  }
  /* Whole kids-week payload (EMBEDDED or fetched). Idempotent; mutates in place and returns it. */
  function cleanKidsWeek(data) {
    if (!data || typeof data !== "object") return data;
    var now = ctNow();
    try {
      var kids = data.kids || {};
      Object.keys(kids).forEach(function (id) { cleanKid(kids[id], now, id); if (kids[id] && isAinsley(kids[id], id)) cleanAinsley(kids[id]); });
      if (Array.isArray(data.leaveBys)) data.leaveBys = data.leaveBys.filter(function (it) { return !rowTherapy(it); });   /* LIVEFIX1 */
      var q = data.boardStrip && data.boardStrip.queue;
      if (Array.isArray(q)) data.boardStrip.queue = q.filter(function (it) { return !isDressDay(rowText(it)) && !rowTherapy(it); });
      if (g.HouseEventDisplay && typeof HouseEventDisplay.scrubPayload === "function") HouseEventDisplay.scrubPayload(data);
      Object.keys(kids).forEach(function (id) { if (kids[id] && isAinsley(kids[id], id)) cleanAinsley(kids[id]); });
    } catch (e) { /* never break a board over a filter */ }
    return data;
  }
  /* cal-live / cal-months events: drop colour + dress-up days (they are never rows on the face) */
  function keepEvent(ev) { return !(ev && (isDressDay(String(ev.summary || ev.title || ev.what || "")) || rowTherapy(ev))); }   /* LIVEFIX1 · therapy out */

  /* PRIVFEED3 · one pass over a private-feed payload (cal-live / cal-months / kids-week) before any page sees it:
     colour-day and dress-up rows drop out, face text loses em dashes, arrows and booking codes ('#...').
     Words only: ids, times, urls, colours and week-state fields are never touched. Data files are never edited. */
  var SKIP_KEY = /^(id|icdId|href|url|link|htmlLink|sourceCalendar|source|tz|status|kind|tone|cadence|theme|color|colour|c|cls|class|.*Iso|start|end|at|fetchedAt|refreshedAt|updatedAt|windowStart|windowEnd|with|withDan)$/;
  /* SEATLAW1 + SCHOOLWORD1 (TEXTLAW5) · same regexes as scripts/text-law.json (scripts/qa/seatlaw.test.mjs keeps them equal):
     ticket section / row / seat never shows, at any viewport, live or cached; 'LKMS' reads 'school'. */
  var RENDER_RULES = [
    [new RegExp("\\s*\\([^()]*\\b(?:Sec(?:tion)?|Row|Seats?)\\b\\.?\\s*[A-Za-z0-9][^()]*\\)", "gi"), ""],
    [new RegExp("\\s*,?\\s*\\b(?:(?:Sec(?:tion)?\\.?\\s*[A-Z]?\\d{1,4}[A-Z]?)(?:\\s*,?\\s*Row\\s*[A-Z0-9]{1,3})?|Row\\s*[A-Z0-9]{1,3}(?=\\s*,?\\s*Seats?\\b))(?:\\s*,?\\s*(?:Seats?\\s*)?\\d{1,3}(?:\\s*[-–]\\s*\\d{1,3})?(?![:\\d]))?(?:\\s*,?\\s*Seats?\\s*\\d{1,3}(?:\\s*[-–]\\s*\\d{1,3})?)?", "g"), ""],
    [new RegExp("\\s*,?\\s*\\b(?:Seats\\s*\\d{1,3}(?:\\s*[-–,&]\\s*\\d{1,3})*|Seat\\s*\\d{1,3}\\s*[-–]\\s*\\d{1,3})\\b", "gi"), ""],
    [new RegExp("\\bLKMS\\b", "g"), "school"]
  ];
  /* DATA1 P2-8 · ONE school word + ONE "for mom" rule for both feeds (cal-from-events.mjs via text-law.json, calendar-refresh.mjs
     via these): "for mom" / "for their mom's" goes as a whole phrase, so no dangling "for (" is left behind. */
  var SCHOOL_WORD = RENDER_RULES[RENDER_RULES.length - 1];
  function schoolWord(t) { return String(t == null ? "" : t).replace(new RegExp(SCHOOL_WORD[0].source, "g"), SCHOOL_WORD[1]); }
  var MOM_PHRASE = /\s*\b(?:for|with|at|to|from) (?:their )?mom(?:['\u2019]?s)?\b|\s*\bmom(?:['\u2019]?s)?\b/gi;
  function momFree(t) { return String(t == null ? "" : t).replace(MOM_PHRASE, "").replace(/\(\s*\)/g, "").replace(/\s{2,}/g, " ").trim(); }
  /* FACESTRIP1 r3 (Alfred 11:21 CT FAIL 0cb4c11b: r3c adds USD glued to digits, sign-minus, zero-width spacing, 'US <sign>50') ·
     FACESTRIP1 r2 (Alfred 10:26 + 10:28 CT FAIL of CALLIVE r3) · money never reaches the face from ANY calendar feed: faceText drops
     the whole amount ('(bring \x2445)' reads '(bring)'), then any sign left. MONEY_SRC and SIGN_SRC are CALLIVE-NODOLLAR r3c's
     shared money / moneysign rules copied byte for byte from scripts/text-law.json r3c 03d916de (flags "", no \b, no \s), so this reads
     every string exactly as calendar-refresh.mjs, cal-from-events.mjs and cal-months-window.py do (scripts/qa/facestrip1.test.mjs
     keeps them equal and checks the output byte for byte). There is NO separate pre-rule any more: the r2 trailing-sign, USD and
     k/m forms live in the one shared rule. The tidy after the strip is the calendar writers' tidy, step for step.
     Engines without lookbehind (old Safari): every lookbehind sits at the start of a top-level alternative, so each one is
     swapped for a capture of the character(s) before the match and that capture is put back (MONEY_LB_FALLBACK). */
  var MONEY_SRC = "(?:-?[\\x24\\uFF04\\uFE69][\\t\\n\\x0B\\f\\r \\x1C-\\x1F\\x85\\u00A0\\u1680\\u2000-\\u200D\\u2028\\u2029\\u202F\\u205F\\u2060\\u3000\\uFEFF\\u00AD]*(?:[-\\u2212][\\t\\n\\x0B\\f\\r \\x1C-\\x1F\\x85\\u00A0\\u1680\\u2000-\\u200D\\u2028\\u2029\\u202F\\u205F\\u2060\\u3000\\uFEFF\\u00AD]*)?(?:[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9](?:[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9,]*[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9])?(?:\\.[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9]+)?|\\.[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9]+)(?:[\\t\\n\\x0B\\f\\r \\x1C-\\x1F\\x85\\u00A0\\u1680\\u2000-\\u200D\\u2028\\u2029\\u202F\\u205F\\u2060\\u3000\\uFEFF\\u00AD]*[-\\u2013][\\t\\n\\x0B\\f\\r \\x1C-\\x1F\\x85\\u00A0\\u1680\\u2000-\\u200D\\u2028\\u2029\\u202F\\u205F\\u2060\\u3000\\uFEFF\\u00AD]*(?:[\\x24\\uFF04\\uFE69]|(?:[uU][sS][dD]?[\\x24\\uFF04\\uFE69]|[uU][sS][dD](?![A-Za-z_])))?[\\t\\n\\x0B\\f\\r \\x1C-\\x1F\\x85\\u00A0\\u1680\\u2000-\\u200D\\u2028\\u2029\\u202F\\u205F\\u2060\\u3000\\uFEFF\\u00AD]*(?:[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9](?:[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9,]*[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9])?(?:\\.[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9]+)?|\\.[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9]+)(?![0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9:]))?(?:[kKmM\\u212A](?![A-Za-z0-9_]))?|(?<![A-Za-z0-9_])-?(?:(?:[uU][sS][dD]?[\\x24\\uFF04\\uFE69]|[uU][sS][dD](?![A-Za-z_]))|US[\\t\\n\\x0B\\f\\r \\x1C-\\x1F\\x85\\u00A0\\u1680\\u2000-\\u200D\\u2028\\u2029\\u202F\\u205F\\u2060\\u3000\\uFEFF\\u00AD]+[\\x24\\uFF04\\uFE69])[\\t\\n\\x0B\\f\\r \\x1C-\\x1F\\x85\\u00A0\\u1680\\u2000-\\u200D\\u2028\\u2029\\u202F\\u205F\\u2060\\u3000\\uFEFF\\u00AD]*(?:[-\\u2212][\\t\\n\\x0B\\f\\r \\x1C-\\x1F\\x85\\u00A0\\u1680\\u2000-\\u200D\\u2028\\u2029\\u202F\\u205F\\u2060\\u3000\\uFEFF\\u00AD]*)?(?:[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9](?:[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9,]*[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9])?(?:\\.[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9]+)?|\\.[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9]+)(?:[\\t\\n\\x0B\\f\\r \\x1C-\\x1F\\x85\\u00A0\\u1680\\u2000-\\u200D\\u2028\\u2029\\u202F\\u205F\\u2060\\u3000\\uFEFF\\u00AD]*[-\\u2013][\\t\\n\\x0B\\f\\r \\x1C-\\x1F\\x85\\u00A0\\u1680\\u2000-\\u200D\\u2028\\u2029\\u202F\\u205F\\u2060\\u3000\\uFEFF\\u00AD]*(?:[\\x24\\uFF04\\uFE69]|(?:[uU][sS][dD]?[\\x24\\uFF04\\uFE69]|[uU][sS][dD](?![A-Za-z_])))?[\\t\\n\\x0B\\f\\r \\x1C-\\x1F\\x85\\u00A0\\u1680\\u2000-\\u200D\\u2028\\u2029\\u202F\\u205F\\u2060\\u3000\\uFEFF\\u00AD]*(?:[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9](?:[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9,]*[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9])?(?:\\.[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9]+)?|\\.[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9]+)(?![0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9:]))?(?:[kKmM\\u212A](?![A-Za-z0-9_]))?|(?<![0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9.,])(?<![0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9][:/\\-\\u2013])-?(?:[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9](?:[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9,]*[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9])?(?:\\.[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9]+)?|\\.[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9]+)(?:[kKmM\\u212A](?![A-Za-z0-9_]))?[\\t\\n\\x0B\\f\\r \\x1C-\\x1F\\x85\\u00A0\\u1680\\u2000-\\u200D\\u2028\\u2029\\u202F\\u205F\\u2060\\u3000\\uFEFF\\u00AD]*(?:[\\x24\\uFF04\\uFE69]|(?:[uU][sS][dD]?[\\x24\\uFF04\\uFE69]|[uU][sS][dD](?![A-Za-z_])))(?:[\\t\\n\\x0B\\f\\r \\x1C-\\x1F\\x85\\u00A0\\u1680\\u2000-\\u200D\\u2028\\u2029\\u202F\\u205F\\u2060\\u3000\\uFEFF\\u00AD]*(?:[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9](?:[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9,]*[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9])?(?:\\.[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9]+)?|\\.[0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9]+)(?:[kKmM\\u212A](?![A-Za-z0-9_]))?)?)(?:(?:[\\t\\n\\x0B\\f\\r \\x1C-\\x1F\\x85\\u00A0\\u1680\\u2000-\\u200D\\u2028\\u2029\\u202F\\u205F\\u2060\\u3000\\uFEFF\\u00AD]*/|[\\t\\n\\x0B\\f\\r \\x1C-\\x1F\\x85\\u00A0\\u1680\\u2000-\\u200D\\u2028\\u2029\\u202F\\u205F\\u2060\\u3000\\uFEFF\\u00AD]+[pP][eE][rR](?![A-Za-z0-9_]))[\\t\\n\\x0B\\f\\r \\x1C-\\x1F\\x85\\u00A0\\u1680\\u2000-\\u200D\\u2028\\u2029\\u202F\\u205F\\u2060\\u3000\\uFEFF\\u00AD]*(?:[hH][oO][uU][rR]|[hH][rR]|[hH]|[wW][eE][eE][kK]|[wW][kK]|[dD][aA][yY]|[mM][oO][nN][tT][hH]|[mM][oO])(?![A-Za-z0-9_]))?";
  var SIGN_SRC = "(?<![A-Za-z_])(?:[uU][sS][dD]?[\\x24\\uFF04\\uFE69]|[uU][sS][dD](?![A-Za-z_]))|[\\x24\\uFF04\\uFE69]";
  var MONEY_LB_FALLBACK = [["(?<![A-Za-z0-9_])", "(^|[^A-Za-z0-9_])"], ["(?<![0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9.,])(?<![0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9][:/\\-\\u2013])", "(^|^[:/\\-\\u2013]|[^0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9.,:/\\-\\u2013]|[^0-9\\uFF10-\\uFF19\\u0660-\\u0669\\u06F0-\\u06F9][:/\\-\\u2013])"], ["(?<![A-Za-z_])", "(^|[^A-Za-z_])"]];
  function lbFree(src) { for (var i = 0; i < MONEY_LB_FALLBACK.length; i++) src = src.split(MONEY_LB_FALLBACK[i][0]).join(MONEY_LB_FALLBACK[i][1]); return src; }
  function keepLead(m) { var p = ""; for (var i = 1; i < arguments.length - 2; i++) if (typeof arguments[i] === "string") p += arguments[i]; return p; }
  var MONEY_RE, SIGN_RE, MONEY_LB_OK = true;
  try { MONEY_RE = new RegExp(MONEY_SRC, "g"); SIGN_RE = new RegExp(SIGN_SRC, "g"); } catch (e) { MONEY_LB_OK = false; MONEY_RE = new RegExp(lbFree(MONEY_SRC), "g"); SIGN_RE = new RegExp(lbFree(SIGN_SRC), "g"); }
  function moneyFree(t) {
    if (typeof t !== "string" || !t) return t;
    MONEY_RE.lastIndex = 0; SIGN_RE.lastIndex = 0;
    var hasSign = SIGN_RE.test(t);
    MONEY_RE.lastIndex = 0; SIGN_RE.lastIndex = 0;
    if (!hasSign) return t;   /* same guard as the calendar writers: no sign (sign char, USD, US-sign) = untouched */
    var u = MONEY_LB_OK ? t.replace(MONEY_RE, "") : t.replace(MONEY_RE, keepLead);
    u = MONEY_LB_OK ? u.replace(SIGN_RE, "") : u.replace(SIGN_RE, keepLead);
    return u.replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").replace(/\s*\(\)/g, "").replace(/\s{2,}/g, " ").trim();
  }
  function renderRules(t) { for (var i = 0; i < RENDER_RULES.length; i++) t = t.replace(RENDER_RULES[i][0], RENDER_RULES[i][1]); return t; }
  /* TIMESCASE1 (IL-061) · render-time law, same layer as the DATA1 'for (' rule: when the box scrub took a possessive first name out
     of a row ('<store> delivery to <name>'s (<town>)' arrives as '<store> delivery to (<town>)'), the orphan 'to' / 'for' / 'at' and
     any empty parens go, so it reads '<store> delivery (<town>)'. A location loses separators left at either end (', <street>').
     The refresh scrub is not edited (Atlas 5:48 PM); faceText itself is unchanged (it stays byte-equal to the calendar writers). */
  var ORPHAN_PREP = /[^\S\n]+\b(?:to|for|at)\b(?=[^\S\n]*(?:\(|\u00b7|,|;))/gi;   /* IL-061 · orphan prep before ( · , ; (ungated) */
  var EOS_PREP = /[^\S\n]+\b(?:to|for|at)\b[^\S\n]*$/i;   /* IL-154 option (c) · end-of-string to / for / at trim, only when faceText changed the string */
  function possTidy(t, key, scrubbed) {
    if (typeof t !== "string" || !t) return t;
    /* IL-154 (Alfred Round 1A C2): horizontal whitespace only, so a multi-line field keeps its newlines ("\n\n" is never folded) */
    /* IL-154 (c) (Atlas 3:30 PM Dec 17): scrubbed === false = faceText left the string alone, so a "to / for / at" that already ended the
       string stays; one that only ends the string after the empty-paren removal ("... for ()") is still tidied (IL-061 unchanged) */
    var eosOwn = EOS_PREP.test(t);
    var u = t.replace(/\([^\S\n]+/g, "(").replace(/[^\S\n]+\)/g, ")").replace(/\([^\S\n]*\)/g, "").replace(ORPHAN_PREP, "");
    if (scrubbed !== false || !eosOwn) u = u.replace(EOS_PREP, "");
    u = u.replace(/[^\S\n]+\(/g, " (").replace(/[^\S\n]{2,}/g, " ");
    if (key === "location" || key === "where") u = u.replace(/^[\s,;:\u00b7\-\u2013\u2014]+|[\s,;:\u00b7\-\u2013\u2014]+$/g, "");
    return u.trim();
  }
  function faceText(s) {
    if (typeof s !== "string" || !s || /^(https?:|data:|\d{4}-\d\d-\d\d|#[0-9a-f]{3,8}$)/i.test(s)) return s;
    s = moneyFree(s); if (!s) return s;   /* FACESTRIP1 */
    s = servicesCut(s); if (s == null) return "";   /* WALLFIX1 #5 */
    var t = faceDash(renderRules(s)).replace(/\s*#[A-Za-z0-9_]+(\/#[A-Za-z0-9_]+)*/g, "")
      .replace(/\s*\((?:tennis shoes|sneakers|wear [^)]*)\)/gi, "").replace(/\s*[-\u2013\u2014\u00b7,:;]?\s*\bwear\b[^()]*$/i, "") /* LAW8C1 · no what-to-wear hints on glass */.replace(/\s{2,}/g, " ").replace(/\s*,\s*(?=,|$)/g, "").replace(/(\s\u00b7\s*)+$/, "").trim();
    return t || s.replace(/[\u2014\u2192]/g, " ").trim();
  }
  /* NOCUSTODY1 · glass law for every board: a feed string that carries one is blanked, and a row whose text carries
     one is dropped. Nothing is put in its place. Same phrase list as scripts/qa/nocustody.test.mjs. */
  var NOCUST_RX = /kids with (?:dad|mom|dan|you)\b|\b(?:dad|mom)(?:['\u2019]?s)? weeks?\b|\bhome week|\baway week|\bcustody\b|\btheir mom['\u2019]?s week|\bkids away\b|\btheir week\b|kids-with-dan|\b(?:your base|base at home|drop zone hq) with dad\b|\bwhose (?:week|weekend|night|turn)\b|\b(?:kids?|boys|weeks?|weekends?|nights?) (?:with|at) (?:mom|mommy|mother|dad|daddy|father)(?:['\u2019]?s)?\b|\bwith (?:mom|mommy|mother)\b|\b(?:mom|mommy|mother|dad|daddy|father)['\u2019]?s (?:kids|weekend|night|house|place)\b|\b(?:mom|mommy|mother)(?:['\u2019]?s)? (?:has|have|had|gets?|got|takes?|keeps?) (?:the )?kids\b|\bhand-?\s?offs?\b|\b(?:chores|payday) with dad\b|who.{1,6}s where|\b(?:kids?|custody) exchange\b|\bexchange (?:day|time|point)\b|(?:^\s*|\b(?!who\b)[a-z]+\s+)(?:has|have|had|gets?|got|keeps?) (?:the )?kids\b(?=\s*(?:$|[\u00b7|]|(?:this|next) (?:week|weekend)\b|(?:until|till|through|thru)\b|all week\b))/i; /* custody-law:allow (Atlas + Alfred: only which parent or household the kids are with; logistics stay) */
  /* a co-parent name joined to kids, week or weekend counts the same; the name is read at run time only (role coparent, never in git) */
  function cpRe() { var w = g.WARDOS_PRIVATE_NAMES, l = w && w.coparent ? [].concat(w.coparent) : []; l = l.map(function (n) { return String(n || "").trim().split(/\s+/)[0]; }).filter(function (n) { return /^[A-Za-z]{2,}$/.test(n); }); if (!l.length) return null; var N = "(?:" + l.join("|") + ")"; return new RegExp("\\b" + N + "(?:['\u2019]?s)? (?:kids|week|weekend|night|house|place)\\b|\\b" + N + " (?:has|have|had|gets?|got|takes?|keeps?) (?:the )?kids\\b|\\b(?:kids?|weeks?|weekends?) (?:with|at) " + N + "\\b", "i"); }
  function isCustody(s) { var t = String(s == null ? "" : s), c; return NOCUST_RX.test(t) || !!((c = cpRe()) && c.test(t)); }
  /* HUBCUST1 · kid-surface house-to-house class (hub kid tiles + kid boards read kids-week). Folds look-alike letters, zero-width
     marks, accents, non-ASCII digits, case, dots/dashes and spaced-out letters first, then matches the house-to-house phrasings
     the gate probes (same class as CALMA1's Month law). isCustody stays the narrow all-board law. */
  var KC_ZW = /[\u00ad\u034f\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g;
  var KC_MN = /[\u0300-\u036f\u0483-\u0489\u0591-\u05bd\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]/g;
  var KC_LOOK = { "\u0430": "a", "\u0435": "e", "\u043e": "o", "\u0440": "p", "\u0441": "c", "\u0443": "y", "\u0445": "x", "\u0456": "i", "\u0458": "j", "\u0455": "s", "\u0501": "d", "\u04bb": "h", "\u04cf": "l", "\u043a": "k", "\u043c": "m", "\u0442": "t", "\u0432": "b", "\u043d": "h",
    "\u0410": "A", "\u0412": "B", "\u0415": "E", "\u041a": "K", "\u041c": "M", "\u041d": "H", "\u041e": "O", "\u0420": "P", "\u0421": "C", "\u0422": "T", "\u0425": "X", "\u0405": "S", "\u0406": "I", "\u0408": "J",
    "\u03b1": "a", "\u03bf": "o", "\u03c1": "p", "\u03bd": "v", "\u03b9": "i", "\u03ba": "k", "\u03c4": "t", "\u03c5": "u", "\u03b5": "e",
    "\u0391": "A", "\u0392": "B", "\u0395": "E", "\u0396": "Z", "\u0397": "H", "\u0399": "I", "\u039a": "K", "\u039c": "M", "\u039d": "N", "\u039f": "O", "\u03a1": "P", "\u03a4": "T", "\u03a5": "Y", "\u03a7": "X" };
  var KC_ND0 = [0x660, 0x6f0, 0x7c0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xde6, 0xe50, 0xed0, 0xf20, 0x1040, 0x1090, 0x17e0, 0x1810, 0x1946, 0x19d0, 0x1b50, 0x1bb0, 0x1c40, 0x1c50, 0xa620, 0xa8d0, 0xa900, 0xa9d0, 0xaa50, 0xabf0, 0xff10];
  function kcDigit(ch) { var cp = ch.charCodeAt(0); for (var i = 0; i < KC_ND0.length; i++) if (cp >= KC_ND0[i] && cp < KC_ND0[i] + 10) return String(cp - KC_ND0[i]); return ch; }
  function kcFold(s) {
    var t = String(s == null ? "" : s);
    try { if (KC_FOLD_ON && t.normalize) t = t.normalize("NFKD"); } catch (e) {}
    if (!KC_FOLD_ON) return t;
    return t.replace(KC_MN, "").replace(KC_ZW, "").replace(/[\u0660-\uff19]/g, kcDigit).replace(/[\u0370-\u03ff\u0400-\u04ff]/g, function (c) { return KC_LOOK[c] || c; });
  }
  var KC_FOLD_ON = true;
  function kcCase(s) { return s.toLowerCase().replace(/[\u2018\u2019\u02bc\u0060\u00b4]/g, "'").replace(/[.\-\u2010-\u2015_]+/g, " ").replace(/\b([a-z]) (?=[a-z]\b)/g, "$1").replace(/\s+/g, " "); }
  var KIDCUST = [
    /\bparenting (?:time|plan|class)\b/, /\bguardian ad litem\b/, /\bgal\b/, /\bvisitation\b/, /\bco ?parent\w*/, /\bex ?(?:wife|husband|spouse)\b/,
    /\bmediat(?:or|ion)\w*/, /\bcourthouse\b/, /\blaw offices?\b/,
    /\b(?:swap|switch|trade) (?:weekends?|weeks?|days?|nights?)\b/,
    /\b(?:kids?|boys) (?:exchange|swap)\b/, /\bexchange (?:at|@|\d)/, /\bexchange (?:the )?(?:kids|boys)\b/,
    /\bw\/ ?(?:their )?(?:mom|mommy|momma|mother)\b/, /\b(?:at|to|with|from|by) (?:their )?(?:mom|mommy|momma|mother)(?:'?s)?\b/,
    /\b(?:their )?(?:mom|mommy|momma|mother)(?:'?s)? (?:weekends?|weeks?|house|night|time|place)\b/,
    /\b(?:mom|mommy|momma|mother) (?:picks?|drops?|has|gets|takes)\b/,
    /\b(?:at|to|from) (?:dad|daddy|dan)'s\b/, /\bback to (?:their )?(?:mom|mommy|momma|mother|dad|daddy)\b/, /\b(?:boys|kids) (?:go|goes|going|went) back\b/,
    /(?:^|[^a-z'])[a-ce-z] picks? up (?:the )?(?:boys|kids)\b/, /\bdrop (?:off )?(?:the )?(?:boys|kids) at (?:\d|their\b|mom\b)/,
    /\bcourt (?:dates?|hearings?|appearances?|orders?)\b/,
    /\b(?:mom|moms|mommy|momma|mother)\b/,   /* a kid surface never names their mom: every such row is house-to-house logistics */
    /* HUBCUST1 r2 (Alfred 7:01) · three classes, each with its own red */
    /\bhand(?:s|ed|ing)?(?:[^\p{L}\p{N}:]{1,3}[\p{L}\p{N}']{1,12}(?![\p{L}\p{N}'])){0,3}[^\p{L}\p{N}:]{0,3}(?:off|over)s?\b/u,   /* KC_HAND (r2e): verb class + up to 3 object words (1-12 letters, digits or apostrophes, whole words) + off/over, up to 3 marks or spaces, no colon */
    /\b(?:her|their mom'?s?|mom'?s?)\s+(?:week(?:end)?s?|wknd|wkend|house|place|time|days?)\b/,   /* KC_HERS: her weekend / her wknd / her house (kid slots only) */
    /\b(?:dad|mom|mum)[^\p{L}\p{N}]{0,3}(?:week(?:end)?|wknd|wk)s?\b/u   /* KC_SLASH: Dad/week, Mom-wknd, dad.wk */
  ];
  var KIDCUST_ON = true;
  var KIDHEALTH_ON = true, KIDDRESS_ON = true;   /* HUBCUST1 r2c · red switches for the tests */
  function cpAny(t) {
    var w = g.WARDOS_PRIVATE_NAMES, l = w && w.coparent ? [].concat(w.coparent) : [];
    l = l.map(function (n) { return kcCase(kcFold(String(n || "").trim().split(/\s+/)[0])); }).filter(function (n) { return /^[a-z]{2,}$/.test(n); });
    return !!l.length && new RegExp("\\b(?:" + l.join("|") + ")\\b").test(t);
  }
  function isKidCustody(s) {
    var f = kcFold(s), c;
    if (isCustody(s) || isCustody(f)) return true;
    if (!KIDCUST_ON) return false;
    c = kcCase(f);
    for (var i = 0; i < KIDCUST.length; i++) if (KIDCUST[i].test(c)) return true;
    return isCustody(c) || cpAny(c);
  }
  function rowCustody(o, kid) {
    if (!o || typeof o !== "object" || Array.isArray(o)) return false;
    var f = [o.summary, o.title, o.what, o.l, o.label, o.text].concat(kid ? [o.hint, o.detail, o.sub, o.note, o.where, o["loca" + "tion"]] : []).filter(function (x) { return typeof x === "string"; });
    if (!kid) return isCustody(f.join(" "));
    for (var i = 0; i < f.length; i++) if (isKidCustody(f[i])) return true;   /* HUBCUST1 · per field, so two fields never join into a false phrase */
    return false;
  }
  function rowDress(o) {
    if (!o || typeof o !== "object" || Array.isArray(o)) return false;
    return isDressDay([o.summary, o.title, o.what, o.l, o.label, o.text, o.hint].filter(function (x) { return typeof x === "string"; }).join(" "));
  }
  /* WALLFIX1 #5 (Atlas 12:11 ruling, Alfred 12:22) · services wording never reaches a kid-visible surface. One rule, byte for byte the
     same here, in the live generator copy and in scripts/qa/wallfix1.test.mjs: a bracketed aside or a list segment that is only the
     services phrase (with an optional no / with / without) is cut, so the school-day fact stays; the phrase anywhere else drops the
     string (and a row whose title carries it). Bare 'service' is not in the class. */
  /* WALLFIX1 r4 (Alfred 14:16 #2): neighbor forms too (IEPs, I.E.P., push-in, SPED, special ed), and every test also runs on the
     cal-months fold (NFKD, marks and format chars out, Cyrillic/Greek look-alikes to Latin), so fullwidth, look-alike and soft-hyphen
     spellings are the same class. A string that only matches after the fold is dropped whole (no aside cut on a disguised form). */
  var SVC_SRC = "pull[^\\p{L}\\p{N}]{0,3}outs?|push[^\\p{L}\\p{N}]{0,3}ins?|interventions?|(?:special|support|related|resource|sped)[^\\p{L}\\p{N}]{1,3}services?|resource[^\\p{L}\\p{N}]{1,3}room|i[^\\p{L}\\p{N}]{0,2}e[^\\p{L}\\p{N}]{0,2}p[^\\p{L}\\p{N}]{0,2}s?|s[^\\p{L}\\p{N}]{0,2}p[^\\p{L}\\p{N}]{0,3}e[^\\p{L}\\p{N}]{0,2}d|special[^\\p{L}\\p{N}]{1,3}ed(?:ucation)?";
  var SVC_RE = (function () {
    try { return new RegExp("(?:^|(?<=[^\\p{L}\\p{N}]))(?:" + SVC_SRC + ")(?![\\p{L}\\p{N}])", "iu"); }
    catch (e) { try { return new RegExp("(?:^|[^A-Za-z0-9])(?:" + SVC_SRC.replace(/\\p\{L\}\\p\{N\}/g, "A-Za-z0-9") + ")(?![A-Za-z0-9])", "i"); } catch (e2) { return /pull.{0,3}outs?|push.{0,3}ins?|interventions?|services?|resource.{1,3}room|i.{0,2}e.{0,2}p|s.{0,2}p.{0,3}e.{0,2}d|special.{1,3}ed/i; } }
  })();
  var SVC_CF = (function () { try { return new RegExp("[\\p{Mn}\\p{Cf}]", "gu"); } catch (e) { return /[\u0300-\u036f\u00ad\u200b-\u200f\u2060-\u2064\ufeff]/g; } })();
  var SVC_GLUE = (function () { try { return new RegExp("(?<=\\p{L})[-.\\u2010\\u2011'\\u2019_](?=\\p{L})", "gu"); } catch (e) { return /([A-Za-z])[-.\u2010\u2011'\u2019_](?=[A-Za-z])/g; } })();
  function svcFold(s) {
    var t = String(s);
    try { if (t.normalize) t = t.normalize("NFKD"); } catch (e) {}
    t = t.replace(SVC_CF, "").replace(KC_ZW, "").replace(/[\u0370-\u03ff\u0400-\u04ff]/g, function (c) { return KC_LOOK[c] || c; });
    /* r5 (Alfred 15:07 #3): a hyphen, dot, apostrophe or underscore between two letters is glued away in the folded view, so
       S.P.E.D., pul-louts and I.E.P.s read as one word (the raw view keeps them apart, so a real aside still cuts) */
    return t.replace(SVC_GLUE, function (m, a) { return typeof a === "string" ? a : ""; });   /* the u form has no group (a is the offset); the fallback keeps its letter */
  }
  function isServices(s) { return typeof s === "string" && (SVC_RE.test(s) || SVC_RE.test(svcFold(s))); }
  /* returns the cut string, or null when the phrase sits in the main text (caller drops) */
  function servicesCut(s) {
    if (typeof s !== "string" || !isServices(s)) return s;
    if (!SVC_RE.test(s)) return null;   /* r4: only the fold shows it, a disguised spelling: the whole string drops */
    var t = s.replace(/\s*[(\[][^()\[\]]*[)\]]/g, function (g0) { return isServices(g0) ? "" : g0; });
    if (!isServices(t)) return t.replace(/\s{2,}/g, " ").trim();
    var SEP = /(\s*[\u00b7|;,]\s*|\s+[-\u2013\u2014]\s+|\s*[\u2013\u2014]\s*)/;
    var parts = t.split(SEP), keep = [], i;
    for (i = 0; i < parts.length; i += 2) {
      var seg = parts[i];
      if (!isServices(seg)) { keep.push(i ? parts[i - 1] : "", seg); continue; }
      if (i === 0) return null;
      /* only an aside like 'no pullouts' / 'with interventions' is cut; a segment that IS the phrase is the event, so the string drops */
      var noSvc = seg.replace(new RegExp(SVC_RE.source, SVC_RE.flags + "g"), " ");
      if (!/(?:^|[^A-Za-z])(?:no|with|w\/o|w\/|without|plus)(?![A-Za-z])/i.test(noSvc)) return null;
      if (noSvc.replace(/(?:^|[^A-Za-z])(?:no|with|w\/o|w\/|without|plus|and)(?![A-Za-z])|[+&]/gi, " ").replace(/[^A-Za-z0-9]+/g, "")) return null;
    }
    var out = keep.join("").replace(/\s{2,}/g, " ").trim();
    return out && !isServices(out) ? out : null;
  }
  function rowServices(o) {
    if (!o || typeof o !== "object" || Array.isArray(o)) return false;
    return [o.summary, o.title, o.what, o.l, o.label, o.text, o.place].some(function (x) { return typeof x === "string" && isServices(x) && servicesCut(x) == null; });
  }
  /* LIVEFIX3d · Ainsley's quest rows are scrubbed as the feed arrives too, so every renderer (quests, claims, flight) gets clean text */
  function feedAinsley(name, d) {
    try { if (name === "kids-week" && d && d.kids && d.kids.ainsley) cleanAinsley(d.kids.ainsley); } catch (e) { /* never break a board */ }
    return d;
  }
  function showMarker(text) {
    var lines = String(text || "").split(/\r\n|\n|\r/);
    var i;
    for (i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/^[ \t\f\v]+|[ \t\f\v]+$/g, "");
      if (line === "#wardos-show") return true;
    }
    return false;
  }
  var SIGNAL_KEY = new RegExp("^(organizer|creator|attendees|conferenceData|extendedProperties|" + "loca" + "tion|eventType)$", "i");
  /* A kid record is a container (today, school, quests, missions, hottest), not an event.
     Its name field is the child, never an event title. An event row may still title itself with name. */
  function kidContainer(v) {
    return !!(v && typeof v === "object" && !Array.isArray(v) && ("today" in v || "school" in v || "quests" in v || "missions" in v || "hottest" in v));
  }
  function titleLike(v) {
    if (!v || typeof v !== "object" || Array.isArray(v)) return false;
    if (kidContainer(v)) return false;
    var keys = ["what", "summary", "title", "l", "name", "subject"];
    var i;
    for (i = 0; i < keys.length; i++) if (typeof v[keys[i]] === "string" && v[keys[i]]) return true;
    return false;
  }
  function eventSignal(v) {
    if (!v || typeof v !== "object" || Array.isArray(v)) return false;
    if (titleLike(v)) return true;
    if (v.kids || v.days || v.upcomingLeaves || kidContainer(v)) return false;
    return !!(v.organizer || v.attendees || v.conferenceData || v.extendedProperties || v.eventType);
  }
  /* TILECUE1 r3 (Alfred 18:09 #1) · timeOnly keeps only the clock, so a row with no ISO lost its day and a kid hero painted a
     bare time for a later-day row. Carry the source's own weekday (a Mon..Sun word at the start of dow / when / whenLabel /
     badge) as dow, "Wed" form; nothing else of the old when survives. */
  var DAY_WORD = /^\s*(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\.?(?![a-z])/i;
  function dayTag(v) {
    var keys = ["dow", "when", "whenLabel", "badge"];
    for (var i = 0; i < keys.length; i++) {
      var m = DAY_WORD.exec(String((v && typeof v[keys[i]] === "string") ? v[keys[i]] : ""));
      if (m) return m[1].charAt(0).toUpperCase() + m[1].slice(1, 3).toLowerCase();
    }
    return "";
  }
  /* HOTFIX1 (d) (Atlas 4:13 PM Dec 8) · a calendar all-day event carries a bare "2026-12-09" date; rejecting it blanked the
     row's date and dropped tomorrow's specials day line from the wall and every board. A bare date is kept, nothing else. */
  function isoOnly(s) {
    if (typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    return typeof s === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/.test(s) ? s : "";
  }
  function normClock(piece) {
    var clock = String(piece || "").replace(/\./g, "").replace(/\s+/g, " ").trim();
    var m = clock.match(/^(\d{1,2})(?::(\d{2}))?\s*([ap]m)?$/i);
    if (!m) return "";
    if (!m[2] && !m[3]) return "";
    return m[1] + ":" + (m[2] || "00") + (m[3] ? " " + m[3].charAt(0).toUpperCase() + "M" : "");
  }
  /* when is a time allowlist. A bare clock or a clock range stays. Any other words are dropped. */
  function timeOnly(s) {
    var raw = String(s || "");
    var trimmed = raw.replace(/^\s+|\s+$/g, "");
    if (/^all day$/i.test(trimmed)) return "All day";
    var whole = trimmed.match(/^(\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?)\s*(?:-|–|—|to)\s*(\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?)$/i);
    if (whole) {
      var left = normClock(whole[1]);
      var right = normClock(whole[2]);
      if (left && right) return left + "–" + right;
    }
    var only = trimmed.match(/^(\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?)$/i);
    if (only) {
      var one = normClock(only[1]);
      if (one) return one;
    }
    var range = raw.match(/(\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?)\s*(?:-|–|—|to)\s*(\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?)/i);
    if (range) {
      var a = normClock(range[1]);
      var b = normClock(range[2]);
      if (a && b) return a + "–" + b;
    }
    var clock = raw.match(/(\d{1,2}:\d{2}\s*(?:[ap]\.?m\.?)?|\d{1,2}\s*[ap]\.?m\.?)/i);
    if (clock) {
      var c = normClock(clock[1]);
      if (c) return c;
    }
    return "";
  }
  function opaqueId(s) {
    if (typeof s !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(s)) return "";
    var flat = s.toLowerCase().replace(/[^a-z]/g, "");
    if (/hayes|harris|therap|clinic|dentist|doctor|checkup|vaccin/.test(flat)) return "";
    return s;
  }
  /* Classify while organizer and the other signal fields are still on the row.
     A therapy object used to be deleted first, and the canned title (Raffle) survived. */
  /* The page sets WardosAudience before a feed is cleaned. The law does not read the URL. */
  function dadPage() {
    return g.WardosAudience === "adult";
  }
  function typedAppointment(v) {
    if (!v || typeof v !== "object") return false;
    var fields = ["kind", "type", "category", "eventType", "class", "cls", "safeCategory"];
    var i, t;
    for (i = 0; i < fields.length; i++) {
      t = String(v[fields[i]] || "").replace(/^\s+|\s+$/g, "").toLowerCase();
      if (t === "appointment" || t === "session" || t.indexOf("appointment") === 0) return true;
    }
    return false;
  }
  function boyApptText(s) {
    var t = String(s || "");
    if (!/\b(?:hayes|harris)\b/i.test(t)) return false;
    var bag = ["dentist", "doctors?", "drs?", "therap\\w*", "counsel\\w*", "psychiatr\\w*", "psycholog\\w*", "cus" + "tody", "legal", "attorney", "court", "checkup", "ortho"];
    return new RegExp("\\b(?:" + bag.join("|") + ")\\b", "i").test(t);
  }
  function slotFromKey(key) {
    var k = String(key || "").toLowerCase();
    if (k === "hayes" || k === "harris" || k === "hay" || k === "har") return "boy";
    if (k === "ainsley" || k === "ain") return "ainsley";
    if (k === "dan" || k === "dad") return "dad";
    return "";
  }
  function slotOfRow(v, slot) {
    if (slot === "boy" || slot === "ainsley") return slot;
    var c = String(v && v.c || "").toLowerCase();
    if (c === "hay" || c === "har") return "boy";
    if (c === "ain") return "ainsley";
    var kid = String(v && (v.kid || v.owner || v.kidId) || "").toLowerCase();
    if (kid === "hayes" || kid === "harris") return "boy";
    if (kid === "ainsley") return "ainsley";
    return slot || "";
  }
  var KEEP_FIELD = { what: 1, title: 1, summary: 1, label: 1, text: 1, l: 1, when: 1, time: 1, c: 1, kid: 1, wardosShow: 1 };
  function scrubMember(v) {
    var o = {};
    var k;
    for (k in KEEP_FIELD) if (KEEP_FIELD[k] && k !== "when" && k !== "time" && v[k] != null) o[k] = typeof v[k] === "string" ? possTidy(faceText(v[k]), k, faceText(v[k]) !== v[k]) : v[k];   /* TIMESCASE1 (IL-061) */
    o.when = timeOnly(v.when);
    o.time = timeOnly(v.time) || o.when;
    o.startIso = isoOnly(v.startIso) || isoOnly(typeof v.start === "string" ? v.start : "");
    o.start = o.startIso;
    o.id = opaqueId(v.id);
    if (dayTag(v)) o.dow = dayTag(v);   /* TILECUE1 r3 */
    if (!o.what && !o.summary && !o.title && !o.l) return null;
    return o;
  }
  /* Display missing or throwing: appointment, legal, mediation, and probe rows render nothing. */
  function lawSignal(v) {
    var bag = [];
    var seen = typeof WeakSet === "function" ? new WeakSet() : null;
    function walk(o) {
      if (o == null) return;
      if (typeof o === "string" || typeof o === "number") { bag.push(String(o)); return; }
      if (typeof o !== "object") return;
      if (seen) { if (seen.has(o)) return; seen.add(o); }
      if (Array.isArray(o)) { for (var i = 0; i < o.length; i++) walk(o[i]); return; }
      var ks = Object.keys(o);
      for (var n = 0; n < ks.length; n++) {
        if (ks[n] === "id" || ks[n].charAt(0) === "_" || /iso$/i.test(ks[n])) continue;
        walk(o[ks[n]]);
      }
    }
    walk(v);
    var raw = bag.join("\n");
    if (isTherapy(raw) || rowTherapy(v)) return true;
    if (/\b(?:legal|mediation|attorney|lawyer)\b/i.test(raw) || /\bcourt\b/i.test(raw)) return true;
    if (/\b(?:appointments?|sessions?|check-?ups?)\b/i.test(raw)) return true;
    if (/\bH4\b/i.test(raw) && /\bcheck/i.test(raw)) return true;
    if (new RegExp("\\b" + "cus" + "tody\\b", "i").test(raw)) return true;
    return false;
  }
  /* Rebuild the row to the allowlist label only, before any page holds the raw strings. */
  function classifyFetched(v, slot) {
    var D = g.HouseEventDisplay;
    /* A kid container is walked, never classified, even when display is loaded. */
    if (kidContainer(v)) return undefined;
    if (!eventSignal(v)) return v;
    /* Drop hidden rows, then leave a label-only chip (c + l) for walk so its shape stays. */
    if (rowTherapy(v) || rowCustody(v) || rowDress(v) || boyApptText(sourceOf(v))) return null;
    if (!v.summary && !v.title && !v.what && !v.name && !v.subject) return undefined;
    /* No display script: a signal row fails closed. Ordinary titles still walk so face text runs. */
    if (!D || typeof D.summarize !== "function") return lawSignal(v) ? null : undefined;
    var row = {};
    var ks = Object.keys(v);
    for (var i = 0; i < ks.length; i++) row[ks[i]] = v[ks[i]];
    var use = slotOfRow(v, slot);
    if (use) row._feed = use === "boy" ? "hayes" : use;
    var aud = dadPage() ? "adult" : (use === "boy" ? "hayes" : (use === "ainsley" ? "ainsley" : "shared"));
    var view = null;
    try { view = D.summarize(row, aud); }
    catch (eSum) { return lawSignal(row) ? null : undefined; }
    var plain = String(row.summary || row.title || row.what || row.l || row.label || "");
    var faced = faceText(plain);
    var label = "";
    if (!view || !view.title) {
      /* A rejected signal or appointment renders nothing. A glass rewrite still applies.
         A plain activity the display did not classify (a quest row with its own fields) keeps its cleaned title. */
      if (typeof D.lockedHide === "function" && D.lockedHide(row, aud)) return null;
      if (!faced) return null;
      if (faced === plain && typeof D.isAppointment === "function" && D.isAppointment(row)) return null;
      label = faced;
    } else {
      label = (view.title === "Appointment" || (D.isNeutralLabel && D.isNeutralLabel(view.title))) ? view.title : (faced || view.title);   /* TILECUE1 r2 */
    }
    label = possTidy(label, "summary", faced !== plain);   /* IL-154 (c) · TIMESCASE1 (IL-061) · the fetched-row path (cal-live, kids-week queue rows) */
    if (!label) return null;
    var next = {
      what: label, title: label, summary: label, label: label, text: label, l: label,
      when: timeOnly(view && view.time) || timeOnly(v.when), time: timeOnly(view && view.time) || timeOnly(v.time),
      start: isoOnly(typeof v.start === "string" ? v.start : "") || isoOnly(v.startIso) || "",
      startIso: isoOnly(v.startIso) || isoOnly(typeof v.start === "string" ? v.start : "") || "",
      end: isoOnly(typeof v.end === "string" ? v.end : "") || "",
      id: opaqueId(v.id)
    };
    /* WALLFIX1 #4 · the rebuilt row keeps the all-day flag (dropping it painted all-day rows as 12:00a); booleans only */
    if (v.allDay === true || v.allDay === "true") next.allDay = true; else if (v.allDay === false) next.allDay = false;
    if (typeof v.busy === "boolean") next.busy = v.busy;
    if (dayTag(v)) next.dow = dayTag(v);   /* TILECUE1 r3 · the source weekday, "Wed" form only */
    if (v.c === "hay" || v.c === "har" || v.c === "ain" || v.c === "shr" || v.c === "aware") next.c = v.c;
    if ((label === "Appointment" || (D.isNeutralLabel && D.isNeutralLabel(label)))) next.wardosShow = true;
    var extra = Object.keys(v);
    for (var j = 0; j < extra.length; j++) if (SKIP_KEY.test(extra[j]) && next[extra[j]] == null) next[extra[j]] = v[extra[j]];
    return next;
  }
  function cleanFeed(name, data) {
    /* HUBCUST1 · inside kids-week, a kid's own subtree (kids.hayes / harris / ainsley: hub kid tiles + kid boards) gets the
       wider kid house-to-house class; Dad's subtree, the Next Up strip and every other feed keep isCustody. */
    var KID = name === "kids-week";
    if (KID) data = readOngoing(data); /* KIDFIX1 · before the walk moves the printed day into row.dow and drops the date */
    function kidOn(slot) { return KID && (slot === "boy" || slot === "ainsley"); }
    function cust(t, slot) { return kidOn(slot) ? isKidCustody(t) : isCustody(t); }
    function walk(v, key, slot) {
      if (Array.isArray(v)) {
        var out = [];
        for (var i = 0; i < v.length; i++) {
          if (typeof v[i] === "string") { if (!cust(v[i], slot)) out.push(walk(v[i], key, slot)); continue; }
          if (rowDress(v[i]) || rowCustody(v[i], kidOn(slot)) || rowServices(v[i])) continue;   /* WALLFIX1 r4 #3: a services row drops, never blanks */
          if (eventSignal(v[i]) || (/^(today|upcomingLeaves|items|queue)$/.test(key) && v[i] && typeof v[i] === "object")) {
            var classified = classifyFetched(v[i], slot);
            if (classified === undefined) { out.push(walk(v[i], key, slot)); continue; }
            if (classified == null) continue;
            if (classified === v[i]) classified = scrubMember(v[i]);
            if (classified == null) continue;
            out.push(classified);
            continue;
          }
          if (rowTherapy(v[i])) continue;
          out.push(walk(v[i], key, slot));
        }
        return out;
      }
      if (v && typeof v === "object") {
        if (typeof v.description === "string" && showMarker(v.description)) { v.wardosShow = true; v.description = ""; }
        var priv = v.extendedProperties && v.extendedProperties.private;
        if (priv && priv["wardos.show"] === "1") v.wardosShow = true;
        if (eventSignal(v) && key) {
          var self = classifyFetched(v, slot);
          if (self !== undefined) {
            if (self == null) return null;
            if (self !== v) return self;
          }
        }
        var r = {};
        for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) {
          var childSlot = slotFromKey(k) || slot;
          if (eventSignal(v[k])) {
            var child = classifyFetched(v[k], childSlot);
            if (child === undefined) { r[k] = walk(v[k], k, childSlot); continue; }
            if (child == null) continue;
            r[k] = child;
            continue;
          }
          /* HUBCUST1 r2b · a kid record is walked, never dropped whole: its fields are scrubbed one by one below
             (a therapy word in a placeholder line once dropped a boy's whole tile). */
          if (!(KID && childSlot && kidContainer(v[k])) && (rowDress(v[k]) || rowCustody(v[k], kidOn(childSlot)) || rowServices(v[k]) || (rowTherapy(v[k]) && typeof v[k] === "object")) && k !== "kids" && !SIGNAL_KEY.test(k)) continue;
          var walked = walk(v[k], k, childSlot);
          if (walked == null) continue;
          r[k] = walked;
        }
        return r;
      }
      if (typeof v === "string" && (key === "when" || key === "time")) return timeOnly(v);
      if (typeof v === "string" && !(key && SKIP_KEY.test(key)) && kidOn(slot) && isKidCustody(v)) return "";   /* HUBCUST1 */
      if (typeof v === "string" && !(key && SKIP_KEY.test(key)) && KIDHEALTH_ON && kidOn(slot) && boyHealthText(v)) return "";   /* HUBCUST1 r2b · Rule B; r2c · every kid slot */
      if (typeof v === "string" && !(key && SKIP_KEY.test(key)) && KIDDRESS_ON && kidOn(slot) && isDressDay(v)) return "";   /* HUBCUST1 r2c · colour day / Wear line in a walked kid record */
      if (typeof v === "string" && !(key && SKIP_KEY.test(key))) return isCustody(v) ? "" : possTidy(faceText(v), key, faceText(v) !== v);   /* TIMESCASE1 (IL-061) */
      return v;
    }
    try { return data && typeof data === "object" ? feedAinsley(name, walk(data, "", "")) : data; } catch (e) { return data; }
  }

  g.HouseFaceLaw = { isServices: isServices, servicesCut: servicesCut, SVC_SRC: SVC_SRC, moneyFree: moneyFree, MONEY_SRC: MONEY_SRC, SIGN_SRC: SIGN_SRC, MONEY_RE: MONEY_RE, MONEY_LB_OK: MONEY_LB_OK, MONEY_LB_FALLBACK: MONEY_LB_FALLBACK, SIGN_RE: SIGN_RE, isCustody: isCustody, isKidCustody: isKidCustody, cleanFeed: cleanFeed, faceText: faceText, isDressDay: isDressDay, isColorDay: isColorDay, faceDash: faceDash, rowEnded: rowEnded, keepRow: keepRow, keepEvent: keepEvent, isTherapy: isTherapy, rowTherapy: rowTherapy, ainsleyText: ainsleyText, THERAPY: THERAPY, cleanKidsWeek: cleanKidsWeek, cleanKid: cleanKid, ctNow: ctNow, DRESS: DRESS, RENDER_RULES: RENDER_RULES, schoolWord: schoolWord, momFree: momFree, cleanAinsley: cleanAinsley, isSpecialText: isSpecialText, isSpecialRow: isSpecialRow, possTidy: possTidy }; /* SPECIALSLAW1 r2 · node: scripts/specials-law.mjs */
})(typeof window !== "undefined" ? window : globalThis);
