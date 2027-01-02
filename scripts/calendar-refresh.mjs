#!/usr/bin/env node
/**
 * WardOS House Face · dmward23 calendar → kids-week.json + boardStrip
 *
 * Durable path for standing routine "House board calendar refresh".
 * Reads a calendar events dump (MCP list_events / search shape), rewrites
 * schedule fields on kids-week.json, drops past items, advances Next Up
 * (boardStrip + queue with ISO), rebuilds kids-data.js EMBEDDED, mirrors
 * into board-os/house-face when present.
 *
 * NEVER invents calendar facts. NEVER touches Family calendar.
 * Preserves quests / jars / currency / missions / streaks.
 *
 * Usage:
 *   node scripts/calendar-refresh.mjs --events /path/to/events.json
 *   node scripts/calendar-refresh.mjs --events … --deploy "calendar refresh …"
 *   node scripts/calendar-refresh.mjs --events … --dry-run
 *
 * Events file shapes accepted:
 *   { events: [...] }  |  [ ... ]  |  MCP tool result with events[]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
createRequire(import.meta.url)("../house-face-law.js");   /* sets globalThis.HouseFaceLaw */
const FACE_LAW = globalThis.HouseFaceLaw;
import { spawnSync } from "node:child_process";
import { ctMidnight } from "./ct-midnight.mjs"; /* DATA1 P1-5 · one all-day clock for both feeds */
import { isSpecialTitle, mayLead, SPECIALS_PIN_UNTIL_MIN } from "./specials-law.mjs"; /* SPECIALSLAW1 · one specials law, shared with cal-from-events.mjs */
import { errandPrivate, kidPickupWords, STORE_NAME } from "./wall-terms.mjs";
import { privPath, assertPrivateOut, namesRe, privateNames, externalEvents, therapyDrop, EXT_ROLES, apptMark } from "./private-dir.mjs"; /* PRIVFEED1 · EXTFILTER1 */
createRequire(import.meta.url)("../house-event-display.js"); /* KID-FEED-SAFETY · same allowlist as the glass */
const DISPLAY = globalThis.HouseEventDisplay;
/* EXTNAMES1 · private-names.tsv role "external" names people outside the household (never in git). A kid's first name
   followed by one of them is not our kid, so it is cut out before the kid tests. ONLY "external" is filtered, plus the
   old key "otherfamily" during the transition (a later commit drops it). partner, coparent, household, school and every
   other role are never filtered. An unknown role gets one count-only warning and stays unfiltered. No external rows at
   all (and none under the old key) = a config error: one count-only warning. */
const PN = privateNames();
const KNOWN_ROLES = new Set(EXT_ROLES.concat(["partner", "coparent", "household", "school"]));
const EXT_NAMES = EXT_ROLES.flatMap((r) => PN[r] || []).map((n) => n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
const UNKNOWN_ROLES = Object.keys(PN).filter((r) => !KNOWN_ROLES.has(r)).length;
if (UNKNOWN_ROLES) process.stderr.write("WARN private-names: " + UNKNOWN_ROLES + " unknown role(s), not filtered\n");
if (!EXT_NAMES.length) process.stderr.write("WARN private-names: role external has 0 entries (config error)\n");
const EXT_KID = EXT_NAMES.length ? new RegExp("\\b(?:ainsley|hayes|harris)\\s+(?:" + EXT_NAMES.join("|") + ")\\b", "g") : null;
/* SCHOOLNAMES1 · the kids' school code never lives in git: role "school" from private-names.tsv (school-names.js, same
   sources as LHRules). None known = every school pattern below matches nothing (no school drop / pickup / specials). */
const SchoolNames = createRequire(import.meta.url)("../school-names.js");
const SCH = "(?:" + SchoolNames.alt() + ")";
const RX = (src, flags) => new RegExp(src.replace(/§/g, SCH), flags);
const SCHOOL_WORD = SchoolNames.label("school");
const COPARENT_RE = namesRe("coparent"); /* PRIVNAME1 · co-parent name from ~/.config/wardos, never in git */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
/* CALLIVE-NODOLLAR r3 (Alfred 9:30 CT) · ONE money law: the amount regex and the money-sign regex are read from
   scripts/text-law.json (rule ids "money" / "moneysign"), the same rules cal-from-events.mjs, text_law.py (cal-months.py) and
   cal-months-window.py apply, so no writer keeps a private money pattern. A missing rule is a hard fail (no silent fallback). */
const MONEY_LAW = JSON.parse(fs.readFileSync(path.join(__dirname, "text-law.json"), "utf8")).rules;
const moneyRule = (id) => { const r = MONEY_LAW.find((x) => x.id === id); if (!r || typeof r.re !== "string") throw new Error("HARD FAIL: text-law.json has no '" + id + "' rule"); return r; };
export const MONEY_SRC = moneyRule("money").re;
export const MONEY_SIGN_SRC = moneyRule("moneysign").re;
const MONEY_RE = new RegExp(MONEY_SRC, (moneyRule("money").flags || "") + "g");
const MONEY_SIGN_RE = new RegExp(MONEY_SIGN_SRC, "g");
const MONEY_SIGN_ONE = new RegExp(MONEY_SIGN_SRC);
const hasMoneySign = (s) => typeof s === "string" && MONEY_SIGN_ONE.test(s);
/* amounts go whole first, then any sign left: never the sign alone, so no bare number survives */
export const noMoney = (s) => String(s).replace(MONEY_RE, "").replace(MONEY_SIGN_RE, "");
const TZ = "America/Chicago";

const PRESERVE_KID = [
  "id", "name", "you", "theme", "themeLabel", "gradeVoice", "avatar",
  "currency", "bankGoal", "quests", "fun", "streakLabel", "missions",
  "goal", "bag", "rides", "appointmentsEmpty", "sportsEmpty",
];
const PRESERVE_DAN = ["id", "name", "theme", "themeLabel", "avatar", "note", "picks", "leaveBys"];

function parseArgs(argv) {
  const out = {
    eventsPath: null,
    weekPath: privPath("kids-week.json"), /* PRIVFEED1 · box-only */
    mirrorDir: null, /* PRIVFEED1 · no board-os mirror of private data */
    deployNote: null,
    dryRun: false,
    nowIso: null,
    help: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--events" && argv[i + 1]) out.eventsPath = path.resolve(argv[++i]);
    else if (a === "--week" && argv[i + 1]) out.weekPath = path.resolve(argv[++i]);
    else if (a === "--mirror" && argv[i + 1]) out.mirrorDir = path.resolve(argv[++i]);
    else if (a === "--no-mirror") out.mirrorDir = null;
    else if (a === "--deploy" && argv[i + 1]) out.deployNote = argv[++i];
    else if (a === "--deploy") out.deployNote = "calendar refresh";
    else if (a === "--now" && argv[i + 1]) out.nowIso = argv[++i];
    else if (a === "--dry-run") out.dryRun = true;
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

function die(msg, code = 1) {
  console.error("calendar-refresh: ERROR:", msg);
  process.exit(code);
}

/** Chicago "now" via Intl — forever America/Chicago. */
function chicagoNow(overrideIso) {
  if (overrideIso) {
    const d = new Date(overrideIso);
    if (Number.isNaN(d.getTime())) die("bad --now ISO: " + overrideIso);
    return d;
  }
  return new Date();
}

function partsInTZ(date, tz = TZ) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  const bag = {};
  for (const p of fmt.formatToParts(date)) {
    if (p.type !== "literal") bag[p.type] = p.value;
  }
  const isoFmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const iso = isoFmt.format(date); // YYYY-MM-DD
  const dayNum = String(parseInt(bag.day, 10));
  const asOf = `${bag.weekday} ${bag.month} ${dayNum} ${bag.year}`;
  return {
    date,
    iso,
    asOf,
    weekday: bag.weekday,
    month: bag.month,
    day: dayNum,
    year: bag.year,
    hour12: bag.hour,
    minute: bag.minute,
    dayPeriod: bag.dayPeriod,
  };
}

/* ALLDAY1 · an all-day event (date-only start) is a whole civil day, never a clock time. It starts at that
   day's CT midnight (so it sorts before the day's timed rows, never as noon) and carries allDay: true. */
/* ctMidnight lives in ./ct-midnight.mjs (DATA1 P1-5) */

function isAllDay(ev) {
  const block = ev.start;
  if (block && typeof block === "object") return !block.dateTime && !!block.date;
  return typeof block === "string" && block.length === 10;
}

function parseEventTime(ev, which) {
  const block = ev[which] || {};
  if (block.dateTime) {
    const d = new Date(block.dateTime);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (block.date) {
    // All-day: CT midnight of that civil date (ALLDAY1; was noon CT, which printed 12:00 on kid cards).
    // MCP dumps sometimes emit "2026-10-09T00:00:00Z" in date — take YYYY-MM-DD only.
    return ctMidnight(String(block.date).slice(0, 10));
  }
  // compact dump shape
  if (typeof ev[which] === "string") {
    const s = ev[which];
    if (s.length === 10) return ctMidnight(s);
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/* ALLDAY1 · the clock part of a row: "All day" for an all-day item, never 12:00 */
function fmtTime12(date) {
  const p = partsInTZ(date);
  const ap = (p.dayPeriod || "").toLowerCase().startsWith("p") ? "PM" : "AM";
  return `${p.hour12}:${p.minute} ${ap}`;
}

function whenTime(it) {
  return it.allDay ? "All day" : fmtTime12(it.start);
}

/* NEXTLEAVE1 · what counts as a real leave-by for "Next leave": a leave, a school drop / pickup, a sport
   (event start = leave-by), an appointment, or any title that says pickup / drop / leave. Never an all-day note,
   never a school specials note. */
const LEAVE_KINDS = new Set(["leave", "school_drop", "school_pickup", "sport", "appointment"]);
const LEAVE_WORD_RE = /\b(pick\s*-?\s*up|drop(\s*-?\s*off)?|leave)\b/i; // "pickup at Quinn's" is a leave whatever its kind
function isRealLeave(it) {
  if (it.allDay || RX(String.raw`§ specials?`, "i").test(it.raw || "")) return false;
  return LEAVE_KINDS.has(it.kind) || LEAVE_WORD_RE.test(it.raw || "");
}

function isFree(ev) {
  if (ev.availability === "AVAILABILITY_FREE") return true;
  if (ev.transparency === "transparent") return true;
  return false;
}

function summaryOf(ev) {
  return String(ev.summary || ev.title || "").trim();
}

function isAdminNoise(summary) {
  return /^(GET\s*·|Atlas:)/i.test(summary);
}

function kidMentions(summary) {
  const s0 = summary.toLowerCase();
  const s = EXT_KID ? s0.replace(EXT_KID, " ") : s0; /* EXTNAMES1 */
  /* SCHOOL2: "<Family> Kids [<initials> No School]" → each initial names a kid */
  const ns = /Ward Kids \[([AH]+) No School\]/i.exec(summary);
  const nsA = ns ? /A/i.test(ns[1]) : false;
  const nsH = ns ? /H/i.test(ns[1]) : false;
  return {
    ainsley: /\bainsley\b/.test(s) || nsA,
    hayes: /\bhayes\b/.test(s) || nsH,
    harris: /\bharris\b/.test(s) || nsH,
    boys: RX(String.raw`\bboyes\b|\bharris\b.*\bhayes\b|\bhayes\b.*\bharris\b|\bboyes\b|§ drop|§ pickup|Hayes \+ Harris`, "i").test(s),
  };
}

/* SOLOBOY1 2026-10-02 (Dan, Art Club Wed): "Hayes — school pickup · 3:40" names one boy →
   that boy only. "Hayes + Harris — school pickup" / untitled-kid school runs → both boys (unchanged). */
function soloBoy(summary) {
  const m = kidMentions(summary);
  if (m.hayes && !m.harris) return { kid: "hayes" };
  if (m.harris && !m.hayes) return { kid: "harris" };
  return {};
}
function isBoysRun(it, kidId) {
  return (it.kind === "school_drop" || it.kind === "school_pickup") && (!it.kid || it.kid === kidId);
}
/* KIDRIDE1 2026-10-02 (Dan): "<Kid> — … pickup/drop-off · t" (start = leave-by) is Dad's
   leave-by row for that one kid; it also stays on that kid's own glass (and wins his top card). */
const KID_RIDE = /^(Ainsley|Hayes|Harris)\s*—\s*.*\b(pick\s*-?\s*up|drop\s*-?\s*off)\b/i;
const KID_NAME = { ainsley: "Ainsley", hayes: "Hayes", harris: "Harris" };
/* DATA1 helpers */
const KID_PREFIX_RE = /^(Ainsley|Hayes|Harris)\s*[—-]/i;
const SCHOOL_NOTICE_RE = { exec(s) {
  const k = KID_PREFIX_RE.exec(s);
  if (/\bLKMS\b.*\b(raffle|donation|due)\b/i.test(s)) return [s, k ? k[1] : "Ainsley"];
  if (k && RX(String.raw`^(Ainsley|Hayes|Harris)\s*[—-]\s*(?:LKMS|§)\b`, "i").test(s)) return [s, k[1]];
  return null;
} };
const RIDE_WORD_RE = /\b(pick\s*-?\s*up|drop\s*-?\s*off)\b/i;
const DRESS_NOTICE_RE = /\b(pj'?s?|pajamas?|pyjamas?|costumes?|spirit)\b/i;
function soloKid(summary) {
  const m = kidMentions(summary);
  const n = ["ainsley", "hayes", "harris"].filter((k) => m[k]);
  return n.length === 1 ? { kid: n[0] } : {};
}
function isKidRide(it, kidId) {
  return it.kind === "leave" && !!it.kidRide && it.kid === kidId;
}
/* Dad glass label: single-kid ride / school run says whose ("3:15 Hayes school pickup"). */
function danWhat(it) {
  const what = kidsSafeWhat(it.raw, it.kind);
  const solo = it.kidRide || it.kind === "school_drop" || it.kind === "school_pickup" || ((it.kind === "school" || it.kind === "appointment" || it.kind === "other") && it.kid); /* DATA1 P2-7 */
  if (!solo || !it.kid || !KID_NAME[it.kid]) return what;
  if (new RegExp("\\b" + it.kid + "\\b", "i").test(what)) return what;
  return `${KID_NAME[it.kid]} ${what}`;
}

/* WALLERRAND1 · who / where a "Pick up …" / "Drop …" title is for. Kid names come from the existing KID_NAME map above
   (plus the Kids / Boys group words kidMentions already reads); school names / codes come from school-names.js
   (SchoolNames.alt(), private-names.tsv role "school", never in git); "school" is its glass label (SchoolNames.label). */
const KID_PLACE_WORDS = ["school", "practice"];
/* WALLERRAND1 r2 · IL-148 (Alfred r1 D1): an order / gift / present / donation pickup is never a ride, checked FIRST
   ("Pick up Ainsley's Christmas gift", "Pick up practice jerseys order #4411"); kid place words count only after at / from / to
   ("Drop Harris at practice" is a ride, "Pick up school supplies" is not); another family's kid ("Hayes <external name>") is
   stripped before the kid-name read (EXTNAMES1, same names as EXT_KID), and so is a kid name after "the" (a business name). IL-149 (Atlas 11:09 PM Dec 16): nicknames, initials and
   group words are kid rides: kiddos, kids, the boys, boys, and the standalone capital initials A and H (A + H). */
const RIDE_VETO = /\border\b|#\d|\bgift|\bpresent|\bdonation/i;
const KID_GROUP_WORDS = ["kiddos", "kids", "the boys", "boys"];
const RIDE_EXT_KID = EXT_NAMES.length ? new RegExp("\\b(?:ainsley|hayes|harris)\\s+(?:" + EXT_NAMES.join("|") + ")\\b", "gi") : null;
const KID_INITIAL_RE = /(?:^|[\s(,+&])(?:A|H)(?=$|\s*(?:[+&),\u00b7]|and\b|at\b|from\b|to\b))/;
function kidRideTarget(summary) {
  const esc = (w) => w.replace(/[.*+?^$\{}()|[\]\\]/g, "\\$&");
  const s = String(summary || "").replace(/^\s*(?:Pick\s*-?\s*up|Drop(?:\s*-?\s*off)?)\b/i, " ");
  if (RIDE_VETO.test(s)) return false;
  /* "at the Hayes Hardware": a kid name after "the" is a place or business name, not a kid (Alfred r1 D1) */
  const t = (RIDE_EXT_KID ? s.replace(RIDE_EXT_KID, " ") : s).replace(/\bthe\s+(?:ainsley|hayes|harris)\b/gi, " ");
  const who = Object.values(KID_NAME).concat(KID_GROUP_WORDS).map(esc).join("|");
  if (new RegExp("\\b(?:" + who + ")\\b", "i").test(t)) return true;
  if (KID_INITIAL_RE.test(t)) return true;
  const places = KID_PLACE_WORDS.concat(String(SchoolNames.alt() || "").split("|").filter(Boolean));
  return places.some((w) => new RegExp("\\b(?:at|from|to)\\s+(?:the\\s+)?" + esc(w) + "\\b", "i").test(t));
}
/* CALFILTER1 · IL-160: a store-prefixed errand pickup is a Dan errand, not a kid ride, even though it is not led by "Pick up" / "Drop". */
const STORE_PICKUP_WORD = /\bpick\s*-?\s*ups?\b/i;
const STORE_ERRAND_WORD = /\b(?:grocer(?:y|ies)|orders?|pharmacy|rx|prescriptions?|drive[\s-]*up|curbside|store|delivery|prints?|ornaments?|engrav(?:er|ers|ing)|gifts?|presents?|dry[\s-]*clean(?:ing|ers?)?|packages?|parcels?|ups|fedex|usps|target|walmart|costco|sam'?s club|best buy|micro center|home depot|lowe'?s|menards|kohl'?s|macy'?s|nordstrom|old navy|dollar (?:general|tree)|aldi|trader joe'?s|whole foods|hobby lobby|michaels|gamestop|apple store|ulta|sephora|petco|petsmart|office depot|staples|fedex office|ups store|post office)\b/i;
function storePrefixedErrandPickup(summary) {
  const t = String(summary || "");
  if (errandPrivate(t)) return true;   /* CALFILTER1 r3 · Dan errand / run naming a store, "pickup" or not */
  if (/^\s*(?:Pick\s*up|Drop)\b/i.test(t)) return false;
  const m = STORE_PICKUP_WORD.exec(t);
  if (!m || !/[A-Za-z0-9]/.test(t.slice(0, m.index))) return false;
  if (kidPickupWords(t)) return false;
  if (kidRideTarget("Pick up " + t)) return false;
  /* a pickup titled as Dan's own is a Dan errand by default, unless a kid / school / activity word or the shared
     kid-ride rule above says it is a kid ride */
  if (DAN_LED_PICKUP.test(t)) return true;
  return STORE_ERRAND_WORD.test(t) || STORE_NAME.test(t);
}
const DAN_LED_PICKUP = /^\s*(?:Dan|Dad)\b/i;
function eventProbe(ev, summary) {
  var probe = {};
  if (ev && typeof ev === "object") {
    Object.keys(ev).forEach(function (k) { probe[k] = ev[k]; });
  }
  probe.summary = summary;
  probe.title = summary;
  probe.what = summary;
  if (ev && ev.eventType && !probe.eventType) probe.eventType = ev.eventType;
  return probe;
}
function classify(ev) {
  const summary = summaryOf(ev);
  const probe = eventProbe(ev, summary);
  /* Classify the whole event before any field is dropped. A health word in any
     field, with no show marker and no disguised boy name in the title, is not a row. */
  if (DISPLAY && DISPLAY.isAppointment && DISPLAY.isAppointment(probe)) {
    const view = DISPLAY.summarize ? DISPLAY.summarize(probe, "shared") : null;
    if (view && view.title === "Appointment") return { kind: "appointment", summary: "Appointment", wardosShow: true };
    /* A boy's appointment stays on Dad's week under its own name. Kid boards and the hub skip it. */
  }
  if (!summary || isAdminNoise(summary)) return null;
  /* KID-FEED-SAFETY · provider/therapy is denied before school/other classification. Opt-in is an explicit boolean, never a title. */
  const boyHealth = /\b(?:hayes|harris)\b/i.test(summary) && /\b(?:dentist|doctors?|drs?|therap\w*|counsel\w*|psychiatr\w*|psycholog\w*|cus(?:tody)|legal|attorney|court|checkup|ortho)\b/i.test(summary);
  if (therapyDrop(summary) || (DISPLAY && DISPLAY.isDenied(probe, "shared") && !boyHealth)) {
    return null;
  }
  if (/^Kids with Dan/i.test(summary)) return { kind: "custody", summary };
  if (/^Leave\s*·/i.test(summary) || /^Leave\b/i.test(summary)) {
    return { kind: "leave", summary, busy: !isFree(ev) };
  }
  /* RIDES LAW (Dan 9/29): Dad's own pickups/drop-offs ("Pick up <kid> + a friend…",
     "Drop <kid> at a friend's…") are Dad logistics, never a kid's activity. Treat as
     leave → Dad strip / dan box only; kid glass shows the kid's own practice event. */
  if (/^(Pick\s*up|Drop)\b/i.test(summary) && !RX(String.raw`§ (drop|pickup)`, "i").test(summary)) {
    /* WALLERRAND1 (Atlas 10:03 PM CT Dec 16, Alfred 10:08 PM): only a pickup / drop that names a kid or a kid place is a ride.
       A Dan-only errand / order / gift pickup ("Pick up Boulevard tees · order #…", "Pick up order …", "Pick up dry cleaning")
       is not a ride and never reaches kids-week.json (no board item at all: not the strip, queue, nextLeave or dan.week). */
    if (!kidRideTarget(summary)) return null;
    return { kind: "leave", summary, busy: !isFree(ev), ride: true };
  }
  if (storePrefixedErrandPickup(summary)) return null;   /* CALFILTER1 · IL-160: a store-prefixed errand pickup never reaches kids-week.json */
  /* KIDRIDE1: "<co-parent>: <Kid> — … pickup/drop-off" (Free, their week) = awareness on the kid's
     glass only — never a Dad leave-by row or a sport card. */
  /* AWAY1 (Oct 11): co-parent events never reach the House Face. */
  if (COPARENT_RE.test(summary)) return null;
  /* SCHOOL first (before KIDRIDE1): titles like "… Math Counts · pickup 4:00" are school,
     not Dad leave-by rides. KIDRIDE1 still catches real kid pickup/drop-off leave-bys. */
  if (RX(String.raw`§ drop-off|§ drop\b`, "i").test(summary)) return { kind: "school_drop", summary, ...soloBoy(summary) };
  if (RX(String.raw`§ pickup`, "i").test(summary)) return { kind: "school_pickup", summary, ...soloBoy(summary) };
  if (/Homework Help/i.test(summary)) return { kind: "school", summary, kid: "ainsley" };
  /* DATA1 P0-1 · "<kid> — LKMS raffle / donation / … due" and any "<kid> — <school> <notice>" is school info (never a
     ride: pickup / drop-off titles fall through to KIDRIDE1). P0-2 · school dress-up notices (PJ / pajama / costume /
     spirit days, Dan 10/23) are school rows too; colour days stay schedule markers (house-face-law.js isColorDay). */
  { const km = SCHOOL_NOTICE_RE.exec(summary);
    if (km && !RIDE_WORD_RE.test(summary.replace(/\([^)]*\)/g, ""))) return { kind: "school", summary, kid: km[1] ? km[1].toLowerCase() : undefined }; }
  if (DRESS_NOTICE_RE.test(summary) && KID_PREFIX_RE.test(summary)) return { kind: "school", summary, kid: KID_PREFIX_RE.exec(summary)[1].toLowerCase(), dressNotice: true };
  if (RX(String.raw`hearing\/vision|Hearing\/Vision|PE \(tennis|§ specials?|§ spirit|§ (Orange|Yellow|Green|Red) Day|Peace Week|field trip|yearbook|picture (retake|makeup)|baby pic|LKMS (choir|fall conferences|Cougar Night|Bingo|baby|Homework Help|Math Counts|Outsiders)|Outsiders Day|\b[A-Z][a-z]+ conference\b|choir Sing|permission form due|Ward Kids \[[AH]+ No School\]|no school \(elem|conference sign-ups|Tailgate|Halloween Bash|Halloween parade|Halloween class parties|Abraca-Boo|Fall Family Fun Night|Chat\s*&\s*Chew|Chat and Chew|Art Club|fall conferences`, "i").test(summary)) { /* SPECIALS1+SCHOOL2: all kids school info on kid boards + hub */
    return { kind: "school", summary, ...soloKid(summary) }; /* DATA1 P2-7 · a one-kid specials row knows whose */
  }
  { const kr = KID_RIDE.exec(summary);
    if (kr && !RX(String.raw`§ (drop|pickup)`, "i").test(summary)) {
      return { kind: "leave", summary, busy: !isFree(ev), ride: true, kidRide: true, kid: kr[1].toLowerCase() };
    } }
  if (/swim|Swim/i.test(summary)) return { kind: "sport", sport: "swim", summary, kid: "ainsley" };
  if (/baseball|BASEBALL|Falcons/i.test(summary) && /hayes/i.test(summary)) {
    return { kind: "sport", sport: "baseball", summary, kid: "hayes" };
  }
  if (/flag/i.test(summary) && /harris/i.test(summary)) {
    return { kind: "sport", sport: "flag", summary, kid: "harris" };
  }
  if (/flag/i.test(summary) && /hayes/i.test(summary)) {
    return { kind: "sport", sport: "flag", summary, kid: "hayes" };
  }
  /* DATA1 P1-4 · dentist / doctor / appointment works for any kid (was Ainsley only) */
  { const am = /^(Ainsley|Hayes|Harris)\b.*\b(appointment|appt|dentist|doctor|dr\.?|orthodontist|ortho|checkup|check-up|physical|eye exam)\b/i.exec(summary);
    if (am) return { kind: "appointment", summary, kid: am[1].toLowerCase() }; }
  if (/vanity|Jessy/i.test(summary) && /ainsley/i.test(summary)) {
    return { kind: "appointment", summary, kid: "ainsley", herSpace: true };
  }
  /* DATA1 P1-4 · "✈️ Dan …" flights are Dad travel leaves (leave-by = event start) */
  if (/^\s*\u2708\uFE0F?\s*Dan\b/u.test(summary)) return { kind: "leave", summary, busy: !isFree(ev), travel: true };
  if (/DRIVE\s*→\s*Nashville|Dan DRIVE/i.test(summary)) {
    return { kind: "leave", summary, busy: !isFree(ev), travel: true };
  }
  if (/^Dan\s*—/i.test(summary) || /^Dan\s+—/i.test(summary)) {
    // Dad box only — skip pure adult chores unless Leave/Drive
    if (/Large Item|garage-sale|HOA|cleaners|\bDr\.? [A-Z][a-z]+|KS DL|tree-trim|\bgift\b/i.test(summary)) {
      return { kind: "dad", summary, busy: !isFree(ev) };
    }
  }
  if (/pack late-lunch|snacks/i.test(summary) && /hayes/i.test(summary)) {
    return { kind: "school", summary, kid: "hayes" };
  }
  if (/Madi|provider collab/i.test(summary)) {
    return { kind: "school", summary, kid: "hayes" };
  }
  // Fallback: kid-named timed events land on boards
  const kids = kidMentions(summary);
  if (kids.ainsley || kids.hayes || kids.harris) {
    return { kind: "other", summary, kids, ...soloKid(summary) };
  }
  /* DATA1 P1-4 · Dad-only and household items (HOA pickup, curbside order, "Kids — pack night") reach Dad's week */
  if (/^Dan\s*[—-]/i.test(summary)) return { kind: "dad", summary, busy: !isFree(ev) };
  return { kind: "generic", summary, busy: !isFree(ev) };
}

function fmtTime(date) {
  const p = partsInTZ(date);
  let h = p.hour12;
  const min = p.minute;
  const ap = (p.dayPeriod || "").toLowerCase().startsWith("p") ? "p" : "a";
  if (min === "00") return `${h}:00`;
  return `${h}:${min}`;
}

function fmtTimeShort(date) {
  const p = partsInTZ(date);
  return `${p.hour12}:${p.minute}`;
}

function fmtDayLabel(date) {
  const p = partsInTZ(date);
  return `${p.weekday} ${p.day}`;
}

function fmtDowShort(date) {
  return partsInTZ(date).weekday;
}

function loadEvents(filePath) {
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
  /* EXTFILTER1 · external calendar rows filtered at ingest (same rule as cal-months.py) */
  if (Array.isArray(raw)) return dedupeEvents(externalEvents(raw));
  if (Array.isArray(raw.events)) return dedupeEvents(externalEvents(raw.events));
  if (raw.result && Array.isArray(raw.result.events)) return dedupeEvents(externalEvents(raw.result.events));
  die("events file has no events[]: " + filePath);
}

/* DEDUPE1 · same start + same who + same title (ignoring "(...)" notes, punctuation, case)
 * = one card. Keep the longest title (most detail). Stops double-booked calendar
 * writes (e.g. two "Hayes — school specials: PE + Library" at 7:00) from showing twice. */
function dedupeKey(ev) {
  const st = (ev.start && (ev.start.dateTime || ev.start.date)) || ev.start || "";
  const t = new Date(st);
  const when = isNaN(t) ? String(st) : t.toISOString();
  const base = String(ev.summary || ev.title || "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9+]+/g, " ")
    .trim();
  return when + "|" + base;
}
function dedupeEvents(list) {
  const keep = new Map();
  const out = [];
  for (const ev of list) {
    if (!ev || ev.status === "cancelled" || ev.status === "canceled") { out.push(ev); continue; }
    const k = dedupeKey(ev);
    if (!keep.has(k)) { keep.set(k, out.length); out.push(ev); continue; }
    const i = keep.get(k);
    const a = String(out[i].summary || ""), b = String(ev.summary || "");
    if (b.length > a.length) out[i] = ev;
    console.error("[dedupe] dropped duplicate: " + noMoney(b.length > a.length ? a : b));   /* R3-HUNK-C · run log money-clean */
  }
  return out;
}

export const schoolWord = (s) => FACE_LAW.schoolWord(s);
export const momFree = (s) => FACE_LAW.momFree(s);
function stripDollars(s) {
  return noMoney(String(s || "")) /* DATA1 P2-10 · rates go whole; CALLIVE-NODOLLAR r3 · the one money law, whole amount then any sign */
    .replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").replace(/\s*\(\)/g, "") /* CALLIVE-NODOLLAR · a bare '$' goes too; '( bring cash)' reads '(bring cash)', empty '()' goes */
    .replace(/\s{2,}/g, " ").trim();
}

function kidsSafeWhat(summary, kind) {
  if (DISPLAY && DISPLAY.CLINICAL.test(String(summary || ""))) return "";
  let s = summary
    .replace(/^Leave\s*·\s*/i, "")
    .replace(/^Ainsley\s*—\s*/i, "")
    .replace(/^Hayes\s*—\s*/i, "")
    .replace(/^Harris\s*—\s*/i, "")
    .replace(/^Hayes \+ Harris\s*—\s*/i, "")
    .replace(/^Dan\s*—\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  s = stripDollars(s);
  s = momFree(schoolWord(s)); /* DATA1 P2-8 · one school word + whole "for mom" phrase, same law as cal-live */
  s = s.replace(/^Kids\s*[—-]\s*/i, "").replace(/\s*#[A-Z0-9]{5,8}\b/g, "").trim(); /* DATA1 P1-4 · no booking codes */
  s = s.replace(/\s*\((?:tennis shoes|wear [^)]*)\)/gi, "").trim(); /* LAW8C1 · no clothing hints */
  s = FACE_LAW.faceText(s); /* DRESSOK1 · a colour day keeps its marker, never the "wear …" prompt */
  // kids-safe: drop parenthesised adult notes / refund chatter from leave titles on kid glass
  if (kind === "leave") {
    s = s.replace(/\(Mom[^)]*\)/gi, "").replace(/WK\d+/gi, "").trim();
  }
  // Drop trailing "· 3:00" / "· 5:00 practice" clock echo when strip already shows time
  s = s.replace(/\s*·\s*\d{1,2}:\d{2}(\s*(am|pm|a|p|practice|game))?\s*$/i, "").trim();
  s = s.replace(/\b\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?\s*[-–—]\s*\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?/gi, " ").replace(/\s{2,}/g, " ").trim();
  s = s.replace(/\s*·\s*leave\s+\d{1,2}:\d{2}.*$/i, "").trim();
  return s;
}

/* LAW8C1 · no colour-day / dress-up / spirit / clothing prompts anywhere on glass (Dan: no colour or clothing prompts) */
const DRESS_RE = FACE_LAW.DRESS;   /* AWAYONE1 · one dress-up law, shared with the glass (house-face-law.js) */
/* LIVESYNC1 r3 (Alfred 15:07 #2) · services wording is settled at the SOURCE, before any builder: a title whose main text is the
   class (servicesCut == null) drops the whole row here, so faceText can never blank it into an empty-titled kid, Dad, hottest or
   queue row; an aside ("… (no pullouts)") is cut once and every builder, the queue summary, place and detail read the cut title.
   The place is cut the same way. svcDeep (write time) is the last, narrow backstop. Counts only, never the text. */
const SVC_STATS = { src: 0, deep: 0 };
function svcSource(ev) {
  const s0 = String(ev.summary || ev.title || "");
  const sc = FACE_LAW.servicesCut(s0);
  if (sc == null || (s0.trim() && !String(sc).trim())) { SVC_STATS.src++; return null; }
  const loc = typeof ev.location === "string" ? FACE_LAW.servicesCut(ev.location) : ev.location;
  if (sc === s0 && loc === ev.location) return ev;
  SVC_STATS.src++;
  return { ...ev, summary: sc, ...(ev.title !== undefined ? { title: sc } : {}), location: loc == null ? "" : loc };
}
function buildBoardItems(events, now) {
  const items = [];
  for (let ev of events) {
    ev = svcSource(ev); /* LIVESYNC1 r3 */
    if (!ev) continue;
    if (DRESS_RE.test(String(ev.summary || ""))) continue; /* LAW8C1 · colour days stay calendar markers (cal-live), never board rows */
    const marked = DISPLAY && DISPLAY.keepAppointment && DISPLAY.keepAppointment(eventProbe(ev, summaryOf(ev)));
    if (!marked && FACE_LAW.isTherapy(String(ev.summary || ""))) continue; /* LIVEFIX1 · therapy never reaches a board unless the show marker keeps it as Appointment */
    if (ev.status === "cancelled" || ev.status === "canceled") continue;
    /* CANCELGONE1 · title marked canceled = gone from board */
    if (/^\s*[\[(]?\s*(cancel+ed|cxl)\b/i.test(String(ev.summary || ""))) continue;
    /* SOFTGONE1 · TBD / DONE / BACKUP / "cancel if" = no card, no countdown */
    if (ev.status === "tentative" || /(^\s*[\[(]?\s*(cancel+ed|cxl|done|backup|tentative)\b)|\btbd\b|\bcancel if\b/i.test(String(ev.summary || ""))) continue;
    const start = parseEventTime(ev, "start");
    const end = parseEventTime(ev, "end") || start;
    if (!start || !end) continue;
    const cls = classify(ev);
    if (!cls) continue;
    /* HUBCUST1 · custody / house-to-house wording is flagged here and never reaches a kid's own lists (hub kid tiles, kid
       boards); Dad's week and the "Kids with Dan" span rows (homeWeek only, never shown) keep it. */
    const kidCust = cls.kind !== "custody" && FACE_LAW.isKidCustody(String(ev.summary || ""));
    items.push({
      ...cls,
      ...(kidCust ? { kidCust: true } : {}),
      id: ev.id,
      start,
      end,
      startIso: start.toISOString(),
      endIso: end.toISOString(),
      location: cls.kind === "appointment" ? "" : (ev.location || ""),
      free: isFree(ev),
      raw: summaryOf(ev),
      source: eventProbe(ev, summaryOf(ev)),
      allDay: isAllDay(ev),
      wardosShow: cls.wardosShow === true
    });
  }
  items.sort((a, b) => a.start - b.start);
  return items;
}

/* PINSPEC1 2026-09-30 (Dan): today's school specials stay pinned at the top of
   Next Up until morning drop-off is done (8:40 CT), even after their 7:00 stub ends. */
function ctMinutes(date) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit", hourCycle: "h23" });
  const b = {};
  for (const p of f.formatToParts(date)) b[p.type] = p.value;
  return Number(b.hour) * 60 + Number(b.minute);
}
/* STRIPFIX1 r2 2026-10-28 (Atlas ruling 8:08 CT: PINSPEC1 narrowed, not overridden). Today's school specials marker
   is a pinned DAY CHIP until the 8:40 CT drop-off: kid.school row "Today · Special" all morning (before, during and
   after the stub) and gone at 8:41. It is NEVER the boardStrip next-up head, never in the queue on its own day, and
   never a hottest card. Its timed row leaves the kid and Dan today lists at end + 5 min like any finished event.
   The main House board's pinned row is cal-live.upcomingLeaves[] {allDay, pinnedUntil:"8:40"} from cal-from-events.mjs
   (unchanged); this generator does not feed it. */
/* SPECIALSLAW1 (Atlas ruling 8:33 CT) · the marker test, the 8:40 cutoff and the never-lead rule live in specials-law.mjs */
function isSpecialsMarker(item) {
  return !item.allDay && isSpecialTitle(item.raw);
}
function isTodaysSpecial(item, now) {
  return isSpecialsMarker(item) && partsInTZ(item.start).iso === partsInTZ(now).iso;
}
/* PINSPEC1 (narrowed): true while today's specials chip is pinned (today, before 8:40 CT) */
function pinnedSpecials(item, now) {
  if (!isTodaysSpecial(item, now)) return false;
  return ctMinutes(now) < SPECIALS_PIN_UNTIL_MIN;
}
/* STRIPFIX1 · day-chip copy: kid copy law (no $, no dashes, no arrows); colour/dress days never reach here (LAW8C1) */
function specialsChipWhat(raw) {
  let s = kidsSafeWhat(raw, "school");
  const m = s.match(/specials?\s*:\s*(.+)$/i);
  s = "Special" + (m && m[1].trim() ? " · " + m[1].trim() : "");
  s = stripDollars(s).replace(MONEY_SIGN_RE, "");
  s = s.replace(/\s*[\u2012-\u2015\u2212]\s*/g, " · ");
  s = s.replace(/\s*(?:[\u2190-\u21FF\u27F0-\u27FF\u2900-\u297F\u2B00-\u2BFF]|->|=>|<-)\s*/g, " ");
  return s.replace(/\s+/g, " ").trim();
}
function specialsDayChip(it, now) {
  if (!pinnedSpecials(it, now)) return null; /* today only, 00:00 to 8:39 CT (midnight rollover + 8:41 clear it) */
  return { when: "Today · Special", what: specialsChipWhat(it.raw), tone: "act", hint: "", kind: "special" };
}

function stillRelevant(item, now) {
  // Drop when ended (5 min grace so "just ended" clears quickly). STRIPFIX1: no specials exception (the chip carries the pin)
  return item.end.getTime() + 5 * 60 * 1000 > now.getTime();
}

function stripPriority(item) {
  // Lower = better for Next Up
  if (item.kind === "leave") return 0;
  if (item.kind === "school_pickup" || item.kind === "school_drop") return 1;
  if (item.kind === "sport") return 2;
  if (item.kind === "appointment") return 3;
  if (item.kind === "school") return 4;
  if (item.kind === "dad" && item.busy) return 5;
  if (item.kind === "custody") return 9;
  return 6;
}

function pickStripQueue(items, now, homeWeek) {
  /* Next Up = not-yet-started (or started <10m ago). In-progress long dad chores
     must NOT block kids/leaves. Past endIso already dropped by stillRelevant. */
  const leadMs = 10 * 60 * 1000;
  const upcoming = items
    .filter((it) => stillRelevant(it, now) && it.kind !== "custody" && !boyWallHide(it))
    .filter((it) => it.kind !== "generic") // DATA1 P1-4 · household items live on Dad's week, never Next Up
    .filter((it) => it.kind !== "dad") // Dad chores stay on dan.today/week, not Next Up strip
    .filter((it) => !it.allDay) // ALLDAY1: Next Up is timed rows only; all-day notes live on the day lists as "All day"
    .filter((it) => mayLead(it.raw)) // SPECIALSLAW1 · no special on ANY day in the queue (head, nextLeave, Dan hottest = queue[0], kid Next Up readers)
    .filter((it) => it.start.getTime() + leadMs >= now.getTime()) // future / just-started only
    .slice()
    .sort((a, b) => {
      const dt = a.start - b.start;
      if (dt !== 0) return dt;
      return stripPriority(a) - stripPriority(b);
    });

  const queue = upcoming.slice(0, 12).map((it) => {
    const time = fmtTimeShort(it.start);
    let place;
    if (it.kind === "leave") place = it.kidRide ? danWhat(it) : kidsSafeWhat(it.raw, "leave");
    else if (it.kind === "school_pickup") place = it.kid ? `${KID_NAME[it.kid]} ${SCHOOL_WORD} pickup` : `Boys ${SCHOOL_WORD} pickup`;
    else if (it.kind === "school_drop") place = it.kid ? `${KID_NAME[it.kid]} ${SCHOOL_WORD} drop` : `Boys ${SCHOOL_WORD} drop`;
    else if (it.kind === "sport") place = kidsSafeWhat(it.raw, "sport");
    else place = kidsSafeWhat(it.raw, it.kind);
    // Cap length for strip
    if (place.length > 56) place = place.slice(0, 53) + "…";
    const dayPart = partsInTZ(it.start);
    const sameDay = dayPart.iso === partsInTZ(now).iso;
    const whenLabel = sameDay
      ? fmtTime(it.start)
      : `${fmtDowShort(it.start)} ${fmtTime(it.start)}`;
    return {
      label: sameDay ? "Next up · today" : `Next up · ${fmtDowShort(it.start)}`,
      time,
      place,
      detailHtml: detailFor(it, homeWeek, upcoming),
      badge: fmtDowShort(it.start),
      startIso: it.startIso,
      endIso: it.endIso,
      kind: it.kind,
      whenLabel,
      summary: stripDollars(it.raw).replace(MONEY_SIGN_RE, ""), /* STRIPFIX1 · kid copy law: no "$" in kids-week (queue summary was raw) */
      leaveBy: isRealLeave(it), // NEXTLEAVE1
    };
  });

  return queue;
}

function detailFor(it, homeWeek, upcoming) {
  const bits = [];
  /* DATA1 P2-11 · no custody wording in the detail line (was "kids with Dad at home through …" / "kids away") */
  // Add a couple of later same-day anchors
  const sameDay = upcoming.filter(
    (x) => partsInTZ(x.start).iso === partsInTZ(it.start).iso && x.id !== it.id && !x.allDay
  ).slice(0, 2);
  for (const x of sameDay) {
    if (x.kind === "sport") bits.push(`${fmtTime(x.start)} ${kidsSafeWhat(x.raw, "sport").split("·")[0].trim()}`);
    else if (x.kind === "leave") bits.push(`${fmtTime(x.start)} leave`);
    else if (x.kind === "school_pickup") bits.push(`${fmtTime(x.start)} ${x.kid ? KID_NAME[x.kid] : "boys"} pickup`);
  }
  return bits.length ? bits.join(" · ") : `${fmtDayLabel(it.start)} · ${whenTime(it)}`;
}

function custodyFromItems(items, now) {
  const custody = items.filter((it) => it.kind === "custody").slice().sort((a, b) => a.start - b.start);
  // Active Dad span: start <= now < end
  const active = custody.find((it) => it.start <= now && now < it.end);
  if (active) {
    const endP = partsInTZ(active.end);
    const startP = partsInTZ(active.start);
    const through = `${endP.weekday} ${endP.month} ${endP.day} · ${fmtTime(active.end)}`;
    return {
      with: "Dad",
      place: "Home",
      through,
      throughLabel: through, /* DATA1 P2-11 · a date, never a computed custody label */
      endIso: active.endIso,
    };
  }
  // Outside the week windows: away. Never name the co-parent on glass (CALENDAR LAW).
  const nextDad = custody.find((it) => it.start > now);
  const lastEnded = [...custody].filter((it) => it.end <= now).sort((a, b) => b.end - a.end)[0];
  if (nextDad) {
    const endP = partsInTZ(nextDad.start);
    const through = `${endP.weekday} ${endP.month} ${endP.day} · ${fmtTime(nextDad.start)}`;
    return {
      with: "away",
      place: "",
      through,
      throughLabel: through,
      endIso: nextDad.startIso,
    };
  }
  if (lastEnded) {
    return {
      with: "away",
      place: "",
      through: "",
      throughLabel: "",
      endIso: lastEnded.endIso,
    };
  }
  return {
    with: "Dad",
    place: "Home",
    through: "",
    throughLabel: "",
  };
}

/* WALLFIX1 #2 (Alfred 12:22) · every kid / Dad today row and every hottest card carries its real span, so the glass keeps a row
   until it ENDS (the "Sun · 12:05" label has no date the glass can trust once the law trims it to the clock). An all-day row says so. */
function spanOf(it) {
  const o = {};
  const s = it && it.start instanceof Date ? it.start : null, e = it && it.end instanceof Date ? it.end : null;
  if (s && isFinite(s.getTime())) o.startIso = s.toISOString();
  if (e && isFinite(e.getTime()) && (!s || e > s)) o.endIso = e.toISOString();
  if (it && it.allDay) o.allDay = true;
  return o;
}

function rowWhen(it, now) {
  const same = partsInTZ(it.start).iso === partsInTZ(now).iso;
  const day = same ? partsInTZ(now).weekday.slice(0, 3) : fmtDayLabel(it.start);
  return `${day} · ${whenTime(it)}`;
}

function boyWallHide(it) {
  const s = String((it && (it.raw || it.summary)) || "");
  if (!/\b(?:hayes|harris)\b/i.test(s)) return false;
  return /\b(?:dentist|doctors?|drs?|therap\w*|counsel\w*|psychiatr\w*|psycholog\w*|custody|legal|attorney|court|checkup|ortho)\b/i.test(s);
}

function buildKidToday(kidId, items, now, homeWeek) {
  const todayIso = partsInTZ(now).iso;
  const rows = [];
  for (const it of items) {
    if (!stillRelevant(it, now)) continue;
    if (partsInTZ(it.start).iso !== todayIso && it.kind !== "custody") continue;
    const kids = kidMentions(it.raw);
    const mine =
      (kidId === "ainsley" && (it.kid === "ainsley" || kids.ainsley)) ||
      (kidId === "hayes" && (it.kid === "hayes" || kids.hayes || isBoysRun(it, "hayes"))) ||
      (kidId === "harris" && (it.kid === "harris" || kids.harris || isBoysRun(it, "harris")));
    if (!mine && it.kind !== "custody") continue;
    if (it.kind === "custody") continue;
    if (boyWallHide(it)) continue;
    if (isAdminNoise(it.raw)) continue;
    let what = kidsSafeWhat(it.raw, it.kind);
    if (!what) continue;
    let tone = "act";
    let kind = "event";
    if (it.kind === "sport" || it.kind === "appointment") tone = "hot";
    if (it.kind === "leave" && !isKidRide(it, kidId)) continue; // leaves are Dad strip / dan box, not kid glass (KIDRIDE1: own ride stays)
    if (isKidRide(it, kidId) && !rows.some((r) => r.ride)) { rows.unshift({ kind, when: rowWhen(it, now), what, hint: "", tone: "hot", ride: true, ...spanOf(it) }); continue; }
    const row = {
      kind,
      when: rowWhen(it, now),
      what,
      hint: it.kind === "sport" ? "YOUR board" : "",
      tone,
      ...spanOf(it),
    };
    row.summary = what;
    row.title = what;
    if (it.wardosShow === true && what === "Appointment") row.wardosShow = true;
    rows.push(row);
  }
  /* DATA1 P2-11 · no custody note row on a kid's today (was "YOUR BASE with Dad" / "Kids away") */
  if (!rows.length) rows.push({ kind: "note", when: "Today", what: "Nothing else on the calendar today", hint: "", tone: "act" });
  return rows.slice(0, 6).map(({ ride, ...r }) => r);
}

function buildKidSports(kidId, items, now) {
  const out = [];
  for (const it of items) {
    if (it.kind !== "sport") continue;
    if (!stillRelevant(it, now)) continue;
    if (it.kid && it.kid !== kidId) continue;
    const kids = kidMentions(it.raw);
    if (it.kid !== kidId && !(kids[kidId])) continue;
    const leaveHint = it.allDay ? "All day" : `leave ${fmtTime(it.start)}`;
    out.push({
      when: `${fmtDayLabel(it.start)} · ${leaveHint}`,
      what: kidsSafeWhat(it.raw, "sport"),
      hint: "YOUR board",
      tone: "hot",
    });
  }
  return out;
}

function buildKidSchool(kidId, items, now) {
  const out = [];
  for (const it of items) {
    if (!["school", "school_drop", "school_pickup"].includes(it.kind)) continue;
    const kids = kidMentions(it.raw);
    const mine =
      it.kid === kidId ||
      kids[kidId] ||
      (isBoysRun(it, kidId) && (kidId === "hayes" || kidId === "harris"));
    if (!mine) continue;
    if (kidId === "ainsley" && (it.kind === "school_drop" || it.kind === "school_pickup")) continue;
    if (isTodaysSpecial(it, now)) {
      /* STRIPFIX1 r2 · today's special = ONE day chip on top until 8:40 CT (running or finished), never a timed row; gone at 8:41 */
      const chip = specialsDayChip(it, now);
      if (chip && !out.some((r) => r.kind === "special" && r.what === chip.what)) {
        const at = out.filter((r) => r.kind === "special").length;
        out.splice(at, 0, chip);
      }
      continue;
    }
    if (!stillRelevant(it, now)) continue;
    out.push({
      when: `${fmtDayLabel(it.start)} · ${whenTime(it)}`,
      what: kidsSafeWhat(it.raw, "school"),
      tone: "act",
      hint: "",
    });
  }
  return out;
}

function buildKidAppointments(kidId, items, now) {
  const out = [];
  for (const it of items) {
    if (it.kind !== "appointment" || it.wardosShow !== true || boyWallHide(it)) continue;
    if (!stillRelevant(it, now)) continue;
    if (it.kid && it.kid !== kidId) continue;
    const row = {
      when: `${fmtDayLabel(it.start)} · ${whenTime(it)}`,
      what: "Appointment",
      summary: "Appointment",
      hint: "",
      tone: "hot",
    };
    if (it.wardosShow === true) row.wardosShow = true;
    if (it.herSpace) row.herSpace = true;
    out.push(row);
  }
  return out;
}

/* DATA1 P1-4 · every kid gets an "upcoming" list: his own future rows across the week (no Dad-only leaves) */
function buildKidUpcoming(kidId, items, now) {
  const out = [];
  const seen = new Set();
  for (const it of items) {
    if (!stillRelevant(it, now)) continue;
    if (["custody", "dad", "generic"].includes(it.kind) || boyWallHide(it)) continue;
    if (it.kind === "leave" && !isKidRide(it, kidId)) continue;
    if (kidId === "ainsley" && (it.kind === "school_drop" || it.kind === "school_pickup")) continue;
    const kids = kidMentions(it.raw);
    const mine = it.kid === kidId || kids[kidId] || (isBoysRun(it, kidId) && (kidId === "hayes" || kidId === "harris"));
    if (!mine) continue;
    const row = { when: `${fmtDayLabel(it.start)} · ${whenTime(it)}`, what: kidsSafeWhat(it.raw, it.kind), tone: it.kind === "sport" || it.kind === "appointment" ? "hot" : "act" };
    const key = `${row.when}|${row.what}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

function hottestFor(kidId, items, now, homeWeek) {
  const upcoming = items.filter((it) => stillRelevant(it, now) && mayLead(it.raw)); /* SPECIALSLAW1 · no special on any day is a hottest card */
  const mine = upcoming.filter((it) => {
    if (boyWallHide(it)) return false;
    if (isKidRide(it, kidId)) return true;
    if (it.kind === "leave" || it.kind === "dad" || it.kind === "custody") return false;
    if (it.kid === kidId) return true;
    const kids = kidMentions(it.raw);
    if (kids[kidId]) return true;
    if (isBoysRun(it, kidId) && (kidId === "hayes" || kidId === "harris")) return true;
    return false;
  });
  /* TOPDAY1 · a note that spans days (started before today, runs >20h) sinks below real timed items */
  const longNote = (x) => x.start < now && (x.end - x.start) > 20 * 3600 * 1000;
  mine.sort((a, b) => (longNote(a) - longNote(b)) || a.start - b.start || stripPriority(a) - stripPriority(b));
  /* KIDRIDE1: on a day with his own pickup/drop-off, that ride is the top card */
  const first = mine[0];
  const firstIso = first ? partsInTZ(first.start < now ? now : first.start).iso : "";
  const ride = first && mine.find((x) => x.kidRide && x.start >= now && partsInTZ(x.start).iso === firstIso); /* DADSPAN1 · same day as the real next thing */
  const hit = ride || first;
  /* DATA1 P2-11 · no custody fallback or "where" text (was KIDS AWAY / YOUR BASE WITH DAD / DAD WEEK) */
  if (!hit) {
    return { when: partsInTZ(now).weekday.toUpperCase(), what: "NOTHING NEXT ON THE CALENDAR", where: "", badges: [partsInTZ(now).weekday.toUpperCase()] };
  }
  return {
    when: `${fmtDowShort(hit.start).toUpperCase()} · ${whenTime(hit)}`,
    what: kidsSafeWhat(hit.raw, hit.kind).toUpperCase().slice(0, 48),
    where: fmtDayLabel(hit.start),
    badges: [fmtDowShort(hit.start).toUpperCase(), whenTime(hit)],
    ...spanOf(hit),
  };
}

function buildDanToday(items, now, homeWeek) {
  /* Full calendar day on Dad Today — do NOT drop past same-day (night void bug). */
  const todayIso = partsInTZ(now).iso;
  const rows = [];
  const seen = new Set();
  for (const it of items) {
    if (partsInTZ(it.start).iso !== todayIso) continue;
    if (it.kind === "custody") continue;
    if (isAdminNoise(it.raw)) continue;
    if (isSpecialsMarker(it) && !stillRelevant(it, now)) continue; /* STRIPFIX1 r2 · a finished specials stub leaves Dad today at end + 5 */
    // Dad box: leaves, school logistics, sports, appointments, notable dad
    if (!["leave", "school_drop", "school_pickup", "sport", "appointment", "school", "dad", "generic", "other"].includes(it.kind)) continue; /* DATA1 P1-4 */
    const when = `${partsInTZ(now).weekday.slice(0, 3)} · ${whenTime(it)}`;
    const view = DISPLAY && DISPLAY.summarize ? DISPLAY.summarize(Object.assign({}, it.source || {}, { summary: it.raw, title: it.raw, what: it.raw, wardosShow: it.wardosShow === true }), "shared") : null;
    const what = view && view.title ? view.title : "";
    if (!String(what || "").trim()) continue; /* LIVESYNC1 r2 (Alfred 14:16 #3) · a title the law emptied drops the row; never a blank-titled row */
    const key = `${when}|${what}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const dadRow = {
      when,
      what,
      summary: what,
      title: what,
      tone: it.kind === "leave" || it.kind === "sport" || it.kind === "appointment" || it.kind === "dad" ? "hot" : "act",
      ...spanOf(it),
    };
    if (what === "Appointment" && it.wardosShow === true) dadRow.wardosShow = true;
    rows.push(dadRow);
  }
  /* DATA1 P2-11 · no custody closing row (was "Kids with Dad at home through …") */
  if (!rows.length) rows.push({ when: partsInTZ(now).weekday.slice(0, 3), what: "Nothing else on the calendar today", tone: "act" });
  return rows.slice(0, 10);
}

function buildDanWeek(items, now, homeWeek) {
  const rows = [];
  const seen = new Set();
  for (const it of items) {
    if (!stillRelevant(it, now)) continue;
    if (isAdminNoise(it.raw)) continue;
    if (!["leave", "school_drop", "school_pickup", "sport", "appointment", "school", "dad", "generic", "other"].includes(it.kind)) continue; /* DATA1 P1-4 · Dad + household items too */
    const when = `${fmtDayLabel(it.start)} · ${whenTime(it)}`;
    const what = danWhat(it);
    if (!String(what || "").trim()) continue; /* LIVESYNC1 r2 (Alfred 14:16 #3) · a title the law emptied (services, dress) drops the row; never a blank-titled row */
    const key = `${when}|${what}`.toLowerCase();
    if (seen.has(key)) continue; /* Harris+Hayes PE → one card */
    seen.add(key);
    rows.push({
      when,
      what,
      tone: it.kind === "leave" || it.kind === "sport" || it.kind === "dad" ? "hot" : "act",
    });
  }
  /* DATA1 P1-3 · no row cap (slice(0,24) cut Fri 10/30 off) and always one neutral closing row */
  rows.push({ when: "Later", what: "More on the month calendar", tone: "act", closing: true });
  return rows;
}

function rebuildEmbed(kidsDataPath, weekObj) {
  const src = fs.readFileSync(kidsDataPath, "utf8");
  const json = JSON.stringify(weekObj);
  const next = src.replace(
    /var EMBEDDED = \{[\s\S]*?\};/,
    "var EMBEDDED = " + json + ";"
  );
  if (next === src) die("kids-data.js EMBEDDED replace failed — pattern miss");
  return next;
}

/* HINTFIX1 · missions are preserved verbatim from the last kids-week.json, so the refresh is where they get cleaned.
   Known old hints get fixed kid wording; any other '$' or money amount in a mission hint or what is cut out. */
const MISSION_HINT_FIX = new Map([
  ["ALL musts to jar $10 + $10 payday", "Clear ALL musts to fill your jar for payday \u00b7 ask Dad"], // privacy-scan:allow calendar_string
  ["ALL musts \u2192 jar $10 + $10 payday", "Clear ALL musts to fill your jar for payday \u00b7 ask Dad"], // privacy-scan:allow calendar_string
]);
function kidSafeLine(s) {
  if (typeof s !== "string" || !hasMoneySign(s)) return s;
  const fixed = MISSION_HINT_FIX.get(s.trim());
  if (fixed) return fixed;
  return noMoney(s) /* CALLIVE-NODOLLAR r3 */
    .replace(/\s*\+\s*(?=\+|\u00b7|$)/g, " ").replace(/\s{2,}/g, " ").replace(/^[\s+\u00b7]+|[\s+\u00b7]+$/g, "").trim();
}
function kidSafeMission(m) {
  if (!m || typeof m !== "object") return m;
  const out = { ...m };
  for (const f of ["hint", "what", "when"]) if (typeof out[f] === "string") out[f] = kidSafeLine(out[f]);
  return out;
}

/* CALLIVE-NODOLLAR r2 (Alfred 8:49 CT) · twin of cal-from-events.mjs noDollarDeep, run on the whole kids-week object at write time:
   0 '$' anywhere (every key, every length, URL- and date-led strings). A link value holding a '$' is dropped whole, never rewritten;
   skip-key values (id, start, end, *Iso ...) only lose the '$' character; other text loses amounts whole, then any '$', then empty brackets. */
const NODOLLAR_SKIP_KEY = /^(id|icdId|href|url|link|htmlLink|sourceCalendar|source|tz|status|kind|tone|cadence|theme|.*Iso|start|end|fetchedAt|refreshedAt|updatedAt|windowStart|windowEnd)$/;
const NODOLLAR_URL_KEY = /^(href|url|link|htmlLink|src|icon|image|img|.*Url|.*Href|.*Link)$/;
const NODOLLAR_URL_VAL = /^\s*(https?:|data:|mailto:|tel:|www\.)/i;
const NODOLLAR_TITLE_KEY = /^(summary|what|title|label|l|name|text|line)$/; /* display titles: never an href on any page (rg house-*.js), a row needs one, so a URL-led title is text: amounts and '$' go, the row stays */
const nodollarLink = (k, v) => typeof v === "string" && hasMoneySign(v) && ((k && NODOLLAR_URL_KEY.test(k)) || (NODOLLAR_URL_VAL.test(v) && !(k && NODOLLAR_TITLE_KEY.test(k))));
function noDollarText(s) {
  return noMoney(s).replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").replace(/\s*\(\)/g, "").replace(/\s{2,}/g, " ").trim();
}
function noDollarDeep(o, key) {
  if (Array.isArray(o)) return o.filter((v) => !nodollarLink(key, v)).map((v) => noDollarDeep(v, key));
  if (o && typeof o === "object") {
    const r = {};
    for (const k of Object.keys(o)) { if (nodollarLink(k, o[k])) continue; r[hasMoneySign(k) ? k.replace(MONEY_SIGN_RE, "") : k] = noDollarDeep(o[k], k); }
    return r;
  }
  if (typeof o === "string" && hasMoneySign(o)) return key && NODOLLAR_SKIP_KEY.test(key) ? o.replace(MONEY_SIGN_RE, "") : noDollarText(o);
  return o;
}

/* LIVESYNC1 r3 (Alfred 15:07 #2) · write-time backstop over the whole kids-week object (queue summary, place, detailHtml, every
   list): a row object whose title-like field is the services class leaves its list, a string list item with it leaves its list, and
   any other string loses the aside or goes empty. svcSource makes this a no-op on real input; its red is the unit case. */
const SVC_ROW_KEYS = ["summary", "title", "what", "place", "label", "l", "text", "name", "line"];
const svcGone = (s) => typeof s === "string" && FACE_LAW.isServices(s) && FACE_LAW.servicesCut(s) == null;
function svcDeep(o) {
  if (Array.isArray(o)) {
    return o.filter((v) => {
      const out = svcGone(v) || (v && typeof v === "object" && !Array.isArray(v) && SVC_ROW_KEYS.some((k) => svcGone(v[k])));
      if (out) SVC_STATS.deep++;
      return !out;
    }).map(svcDeep);
  }
  if (o && typeof o === "object") { const r = {}; for (const k of Object.keys(o)) r[k] = svcDeep(o[k]); return r; }
  if (typeof o === "string" && FACE_LAW.isServices(o)) { SVC_STATS.deep++; const c = FACE_LAW.servicesCut(o); return c == null ? "" : c; }
  return o;
}

function writeWeekTree(weekPath, weekObj, _kidsDataPath, dryRun) {
  /* PRIVFEED1 · kids-week lives only in the private folder: no data/ twin, no kids-data.js EMBEDDED rebuild */
  const text = JSON.stringify(apptMark(noDollarDeep(svcDeep(weekObj))), null, 2) + "\n"; /* APPT1 */ /* CALLIVE-NODOLLAR r2 · LIVESYNC1 r3 svcDeep */
  if (dryRun) {
    console.log("dry-run: would write", weekPath);
    return;
  }
  assertPrivateOut(weekPath, "kids-week");
  const tmp = weekPath + ".tmp";
  fs.writeFileSync(tmp, text, { mode: 0o600 });
  fs.renameSync(tmp, weekPath);
}

function mirrorToBoardOs(mirrorDir) {
  /* PRIVFEED1 · board-os mirror retired: it copied private data into another work tree */
  if (mirrorDir) console.log("calendar-refresh: mirror retired (PRIVFEED1) · skip", mirrorDir);
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help || !args.eventsPath) {
    console.log(`Usage: node scripts/calendar-refresh.mjs --events <file.json> [--deploy [note]] [--dry-run]`);
    process.exit(args.help ? 0 : 2);
  }
  if (!fs.existsSync(args.eventsPath)) die("events file missing: " + args.eventsPath);

  const now = chicagoNow(args.nowIso);
  const nowP = partsInTZ(now);
  const events = loadEvents(args.eventsPath);
  /* DADSPAN1 · kid/strip/ride logistics only inside a "Kids with Dan" span. */
  const allItems = buildBoardItems(events, now);
  const spans = allItems.filter((it) => it.kind === "custody");
  const isKidLogistics = (it) => {
    if (it.kind === "custody") return false;
    /* SCHOOLALWAYS1 · school awareness (specials, dress-up days, conferences, no-school)
       stays on kid boards every week and on trips (standing "Kids school info on boards"). */
    if (it.kind === "school") return false;
    if (it.kid || it.kidRide || it.ride || it.kind === "school_drop" || it.kind === "school_pickup" || it.kind === "sport") return true;
    const m = kidMentions(it.raw || it.summary || "");
    return !!(m.hayes || m.harris || m.ainsley);
  };
  /* DATA1 P0-1 · an all-day item that OVERLAPS Dad's span stays (start-only check dropped the 10/23 raffle note) */
  const inDadSpan = (it) => spans.some((c) => (it.allDay ? (it.start < c.end && it.end > c.start) : (it.start >= c.start && it.start < c.end)));
  const nowInSpan = spans.some((c) => now >= c.start && now < c.end);
  /* an all-day kid note that started in Dad's span doesn't carry into the kids-away days */
  const items = allItems.filter((it) => !isKidLogistics(it) || (inDadSpan(it) && (nowInSpan || it.start >= now)));
  const homeWeek = custodyFromItems(items, now);
  const queue = pickStripQueue(items, now, homeWeek);
  const head = queue[0] || {
    label: "Next up · today",
    time: "",
    place: "House day at home",
    detailHtml: "", /* DATA1 P2-11 · no custody fallback text */
    badge: nowP.weekday,
    startIso: now.toISOString(),
    endIso: new Date(now.getTime() + 3600000).toISOString(),
    kind: "fallback",
  };

  const weekPath = args.weekPath;
  if (!fs.existsSync(weekPath)) die("kids-week.json missing: " + weekPath);
  const prev = JSON.parse(fs.readFileSync(weekPath, "utf8"));

  const next = {
    asOf: nowP.asOf,
    asOfIso: nowP.iso,
    refreshedAt: now.toISOString(),
    sourceCalendar: "primary", /* PRIVFEED1 · no address in data */
    leaveBys: prev.leaveBys || {
      school_drop: "leave 8:10 for 8:25",
      school_pickup: "leave 3:15 for 3:40",
      note: "sports: event START = leave-by",
    },
    homeWeek,
    boardStrip: {
      label: head.label,
      time: head.time,
      place: head.place,
      detailHtml: head.detailHtml,
      badge: head.badge,
      startIso: head.startIso,
      endIso: head.endIso,
      kind: head.kind,
      nextLeave: queue.find((q) => q.leaveBy) || null, // NEXTLEAVE1: Dad card "Next leave" (never specials / all-day)
      queue,
    },
    kids: {},
  };

  const kidItems = items.filter((it) => !it.kidCust); /* HUBCUST1 */
  for (const kidId of ["harris", "hayes", "ainsley"]) {
    const prevKid = (prev.kids && prev.kids[kidId]) || {};
    const kept = {};
    for (const k of PRESERVE_KID) {
      if (prevKid[k] !== undefined) kept[k] = prevKid[k];
    }
    next.kids[kidId] = {
      ...kept,
      hottest: hottestFor(kidId, kidItems, now, homeWeek),
      today: buildKidToday(kidId, kidItems, now, homeWeek),
      sports: buildKidSports(kidId, kidItems, now),
      school: buildKidSchool(kidId, kidItems, now),
      appointments: buildKidAppointments(kidId, kidItems, now),
      upcoming: buildKidUpcoming(kidId, kidItems, now),
    };
    /* DATA1 P2-10 · Ainsley sees no stars, star counts, dollar amounts, rates or streaks; the builder strips them */
    if (kidId === "ainsley") {
      for (const k of ["streakLabel", "currency", "bankGoal"]) delete next.kids[kidId][k];
      if (next.kids[kidId].goal && typeof next.kids[kidId].goal === "object") for (const g of Object.keys(next.kids[kidId].goal)) if (typeof next.kids[kidId].goal[g] === "string") next.kids[kidId].goal[g] = FACE_LAW.ainsleyText(noMoney(next.kids[kidId].goal[g]) /* CALLIVE-NODOLLAR r3b · the one law runs BEFORE Ainsley's digit strip, so 'US\x2450' leaves no 'US' */).replace(/\bstreaks?\b|\bstars?\b/gi, "").trim();
      const MONEYISH = new RegExp("[\\u2605\\u2606\\u2b50]|(?:" + MONEY_SRC + ")|\\/\\s*hr\\b|\\bstreaks?\\b|\\bstars?\\b", "i"); /* CALLIVE-NODOLLAR r3 · one money law */
      const scrub = (v) => {
        if (Array.isArray(v)) return v.map(scrub);
        if (!v || typeof v !== "object") return typeof v === "string" && MONEYISH.test(v) && !NODOLLAR_URL_VAL.test(v) /* CALLIVE-NODOLLAR r2 · a '$' link is left whole for noDollarDeep to drop, never bent */ ? FACE_LAW.ainsleyText(noMoney(v) /* CALLIVE-NODOLLAR r3b · one law first (US/USD forms go whole) */).replace(/\bstreaks?\b|\bstars?\b/gi, "").replace(/\s{2,}/g, " ").trim() : v;
        for (const k of Object.keys(v)) { if (/rate|stars?|streak|dollar|price|amount|reward|earn|pay/i.test(k)) delete v[k]; else if (!nodollarLink(k, v[k])) v[k] = scrub(v[k]); }
        return v;
      };
      for (const k of ["quests", "missions", "fun", "rides", "goal"]) if (next.kids[kidId][k] !== undefined) next.kids[kidId][k] = scrub(next.kids[kidId][k]);
      FACE_LAW.cleanAinsley(next.kids[kidId]);
    }
    // Ensure empty-state strings remain
    if (!next.kids[kidId].appointmentsEmpty && Array.isArray(next.kids[kidId].appointments) && next.kids[kidId].appointments.length === 0) {
      next.kids[kidId].appointmentsEmpty = prevKid.appointmentsEmpty || "No appointments on your board.";
    }
  }

  const prevDan = (prev.kids && prev.kids.dan) || {};
  const danKept = {};
  for (const k of PRESERVE_DAN) {
    if (prevDan[k] !== undefined) danKept[k] = prevDan[k];
  }
  /* BAGHINT1 · bag hint follows the live week end, never a frozen date; no kid-$ placeholder */
  for (const kidId of ["harris", "hayes", "ainsley"]) {
    const k = next.kids[kidId];
    if (!k) continue;
    /* HINTFIX1 · kid law: no '$' and no amounts in any mission line, for every kid (missions ride along from the last feed) */
    if (Array.isArray(k.missions)) k.missions = k.missions.map(kidSafeMission);
    if (k.bag) {
      k.bag.hint = "Pack the night before"; /* DATA1 P2-11 · no custody wording in the bag hint */
    }
    if (k.goal && typeof k.goal.placeholder === "string") k.goal.placeholder = noMoney(k.goal.placeholder.replace(new RegExp("\\s*·?\\s*(?:" + MONEY_SRC + ")", "gi"), "")).trim();
  }
  next.kids.dan = {
    ...danKept,
    /* DATA1 P2-11 · Dad's hottest is his real next thing, never "Dad week live" / "Kids away" */
    hottest: queue[0]
      ? { when: queue[0].whenLabel, what: queue[0].place, where: "", badges: [queue[0].badge, queue[0].time].filter(Boolean), ...(queue[0].startIso ? { startIso: queue[0].startIso } : {}), ...(queue[0].endIso ? { endIso: queue[0].endIso } : {}) }
      : { when: nowP.asOf, what: "Nothing next on the calendar", where: "", badges: [] },
    today: buildDanToday(items, now, homeWeek),
    week: buildDanWeek(items, now, homeWeek),
  };

  // HARD GATE: never ship stale asOf
  if (next.asOfIso !== nowP.iso) die("internal asOfIso mismatch");

  const kidsDataPath = path.join(path.dirname(weekPath), "kids-data.js");
  writeWeekTree(weekPath, next, kidsDataPath, args.dryRun);
  mirrorToBoardOs(args.mirrorDir, next, args.dryRun);

  // Receipt
  const receipt = {
    asOf: next.asOf,
    asOfIso: next.asOfIso,
    boardStrip: { time: next.boardStrip.time, place: next.boardStrip.place, startIso: next.boardStrip.startIso },
    queueLen: queue.length,
    pastDropped: items.filter((it) => !stillRelevant(it, now)).length,
    upcoming: queue.slice(0, 5).map((q) => `${q.whenLabel || q.time} · ${q.place}`),
    homeWeek,
  };
  console.log("calendar-refresh: OK", JSON.stringify(noDollarDeep(receipt), null, 2));   /* R3-HUNK-C · run log money-clean */
  console.error("calendar-refresh: services rows cut at source " + SVC_STATS.src + ", write backstop " + SVC_STATS.deep); /* LIVESYNC1 r3 · counts only */

  if (args.deployNote && !args.dryRun) {
    /* PRIVFEED1 · nothing private is committed or pushed any more. The hub serves the private folder;
       --deploy is accepted for old callers and does nothing. */
    console.log("calendar-refresh: --deploy is a no-op (PRIVFEED1) · data stays in " + path.dirname(weekPath));
  }
}

/* DATA1 · importable for tests; runs only as a script */
export { svcDeep, svcSource, SVC_STATS, noDollarDeep, stripDollars, kidSafeMission, kidSafeLine, MISSION_HINT_FIX, classify, kidRideTarget, storePrefixedErrandPickup, buildBoardItems, buildDanWeek, buildDanToday, buildKidUpcoming, buildKidToday, hottestFor, detailFor, custodyFromItems, kidsSafeWhat, danWhat, pickStripQueue, pinnedSpecials, stillRelevant, specialsDayChip, buildKidSchool, isTodaysSpecial };
if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
