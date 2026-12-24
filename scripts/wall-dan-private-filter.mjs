#!/usr/bin/env node
/* WALLTRAVEL1 (Dan, Dec 10 2026 6:10 PM CT: "Take off that Dan flies home shit. Absolutely not with my kids.")
 * Dan's own travel (flights, trips, Nashville / partner stays, leave-for-airport rows) and Dan's private medical items
 * (Ramirez, prescriptions / refills / scripts, drug names, labs / blood draws, Wilner therapy, CVS Rx) never reach the
 * house wall or any kids' board. One filter, run by scripts/house-board-calendar-refresh.sh on the scrubbed week dump
 * and the scrubbed wide month dump BEFORE the feed builders, plus a backstop over the three built feeds
 * (cal-live, kids-week, cal-months) BEFORE they are published.
 *
 *   node scripts/wall-dan-private-filter.mjs --events <dump.json>     drop matching source events in place; scrub flight
 *                                                                     wording from kids' pack titles
 *   node scripts/wall-dan-private-filter.mjs --feeds <dir>            backstop: scrub the built feeds in <dir> in place
 *   node scripts/wall-dan-private-filter.mjs --check <dir>            exit 1 if any built feed in <dir> still leaks
 *
 * Never dropped: "Kids with Dan" custody blocks, the kids' own events (a title led by Ainsley / Hayes / Harris / Kids /
 * Boys / Ward Kids, e.g. "Ainsley · Japan trip info meeting"), school field trips, kids' sports "(away)" games,
 * deliveries to the partner's place.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { kidRideTarget, storePrefixedErrandPickup } from "./calendar-refresh.mjs";   /* CALFILTER1 r3 · the one shared kid-ride rule */
import { namesRe } from "./private-dir.mjs";
import { wallTerms, termHit, errandPrivate, kidPickupWords, STORE_NAME } from "./wall-terms.mjs";
const SchoolNames = createRequire(import.meta.url)("../school-names.js");

const KID_LED = /^\s*(?:SKIP\s*[—–:-]?\s*)?(?:Ainsley|Hayes|Harris|Kids|Boys|Ward Kids)\b/i;
const CUSTODY = /^\s*Kids with Dan\b/i;
const KID_WORD = /\b(?:Ainsley|Hayes|Harris|Kids|Boys)\b/i;

/* travel: hard markers are Dan's travel whatever else the title says */
const TRAVEL_HARD = [
  /\u2708/u,                                             // ✈️
  /\bWN\s?\d{2,4}\b/i,                                   // airline code + digits
  /\bsouthwest\b/i,
  /\b(?:MCI|BNA|MCO|MDW|CLE|DFW|ORD|DEN|ATL|LAS|PHX|IAH|HOU|DAL)\s*(?:\u2192|->|\bto\b)\s*(?:MCI|BNA|MCO|MDW|CLE|DFW|ORD|DEN|ATL|LAS|PHX|IAH|HOU|DAL)\b/i,
  /\bflies\b|\bfly(?:ing)? (?:home|out|to)\b/i,
  /\bin-air\b/i,
  /\bflight\b(?!\s+(?:info|details))/i,                  // a flight itself (not "flight info")
];
/* travel: stay / trip markers, only when the title is not a kid's own row */
const TRAVEL_SOFT = [
  /^\s*(?:Dad|Dan)\s*(?::|\u00b7|\+|-|\u2014|\u2013)?\s*(?:[^\u00b7]*\s)?(?:Nashville|Avon Lake|Port St\.? Lucie|Cleveland|Old Hickory)\b/i,
  /^\s*(?:Dad|Dan)\b.*\b(?:trip|travel|vacation|cruise)\b/i,
  /^\s*Dad:\s/i,                                         // SHAREDLAW2 "Dad: <trip>"
  /\bdrive\b.*(?:\u2192|->)\s*(?:Nashville|OP|Old Hickory)\b/i,
  /\b(?:lands|departs) @/i,
  /* CALFILTER1 r3 · Dan's lodging and trip-cutoff rows without a Dan / Dad lead. Kid-led rows and any title naming a kid, school,
     class or a field trip are never matched (DAN_LODGING_KEEP below). Private place names live in the private terms file. */
  /\b(?:hotels?|motels?|lodging|airbnb|vrbo|resorts?|marriott|hilton|hampton inn|hyatt|courtyard|holiday inn)\b|\b(?:refund(?:able)?|reservation|booking|cancellation|rate)[\s.\-\u2010-\u2015]*(?:cut[\s.\-\u2010-\u2015]*off|deadline)\b|\bfree[\s\-\u2010-\u2015]+cancell?ation\b|\bcancel(?:l?ation)? by\b|\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?[\s\-\u2010-\u2015]*trips?\b/i,
];
const DAN_LODGING_KEEP = /\b(?:Ainsley|Hayes|Harris|Kids?|Boys|school|class|field[\s-]*trip)\b/i;
/* Dan-private medical */
const MEDICAL = [
  /\bramirez\b/i,
  /\b(?:lisdexamfetamine|vyvanse|escitalopram|lexapro|atenolol|losartan|sumatriptan|adderall|methylphenidate|concerta)\b/i,
  /\brefill|\bprescriptions?\b|\b(?:new|old) scripts?\b|\bscripts? (?:for|from)\b/i,
  /\bblood\s*(?:draw|work|lab|test)|\blab (?:order|work|results?|draw)|\blabs\b/i,
  /\bwilner\b/i,
  /\bCVS\b.*\b(?:Rx|prescription|refill|pharmacy pickup)\b|\bRx pickup\b/i,
  /^\s*Dan\b.*\b(?:pharmacy|doctor|therapy|therapist|session with|telehealth visit)\b/i,
];

/* CALFILTER1 r3b · IL-176: therapy and medical rows leave every surface, whoever the row names. No provider names here (public repo). */
const KID_MEDICAL = /\b(?:therap(?:y|ies|ist|ists)|psychiatr\w*|psycholog\w*|psychotherap\w*|counsel(?:l?ing)|counsell?or\s+(?:appt|appointment|session|visit)|medical|medications?|medicines?|prescriptions?|doctor(?:['’]s)?|pediatric\w*|dentist(?:['’]s)?|dental|orthodont\w*|ortho|vaccin\w*|flu shot|allergy shot|check[\s-]?up)\b/i;

export function classifyTitle(t) {
  const s = String(t == null ? "" : t);
  if (!s.trim() || CUSTODY.test(s)) return null;
  if (SURPRISE_WORDS.test(s)) return "surprise";   /* CALFILTER1 r3b */
  if (errandPrivate(s)) return "errand";      /* CALFILTER1 r3 · --events, --feeds, --check and the gate share this */
  if (termHit("travel", s) && !DAN_LODGING_KEEP.test(s)) return "travel";   /* private place / lodging names */
  if (termHit("drop", s)) return "private";   /* the private list beats everything but custody */
  if (isPackReminder(s)) {   // kids' pack reminder: never dropped, only its flight wording is scrubbed
    return MEDICAL.some((r) => r.test(s)) || /\btherap(?:y|ist)\b/i.test(s) ? "medical" : null;
  }
  if (KID_MEDICAL.test(s)) return "medical";   /* CALFILTER1 r3b */
  if (TRAVEL_HARD.some((r) => r.test(s))) return KID_LED.test(s) && !/\u2708|\bWN\s?\d/u.test(s) ? null : "travel";
  if (MEDICAL.some((r) => r.test(s))) return "medical";
  if (!KID_LED.test(s) && TRAVEL_SOFT.some((r) => r.test(s))) {
    if (TRAVEL_SOFT[TRAVEL_SOFT.length - 1].test(s) && DAN_LODGING_KEEP.test(s) && !TRAVEL_SOFT.slice(0, -1).some((r) => r.test(s))) return null;
    return "travel";
  }
  return null;
}
/* source event: title decides; a Dan-owned title whose LOCATION is the doctor's office is medical too */
export function classifyEvent(ev) {
  const t = String((ev && (ev.summary || ev.title)) || "");
  const c = classifyTitle(t);
  if (c) return c;
  if (/^\s*Dan\b/.test(t) && !KID_WORD.test(t) && /\bramirez\b/i.test(String((ev && ev.location) || ""))) return "medical";
  return null;
}

/* ---------------------------------------------------------------------------------------------------------------------
 * CALFILTER1 r3 · DEFAULT-DENY for the wall (Dan approved, Dec 23 2026). Every source row comes off Dan's primary calendar, so a
 * row is Dan's unless its TITLE ties it to a kid, school, custody, the family or the house. An unattributed row is dropped.
 * Atlas may mark one wall-safe: the whole token "#wall" in the event description (any case), or
 * extendedProperties.private.wall = "1". The mark never renders, and never beats travel / medical / money / legal / partner /
 * surprise rows. Descriptions are read for the mark only, never for attribution (a Dan errand's notes often name a kid).
 * ------------------------------------------------------------------------------------------------------------------- */
const TAG = /(?<![\p{L}\p{N}_#-])#wall(?![\p{L}\p{N}_-])/iu;
const TAG_ALL = /\s*(?<![\p{L}\p{N}_#-])#wall(?![\p{L}\p{N}_-])/giu;
export function hasWallTag(ev) {
  if (!ev || typeof ev !== "object") return false;
  const x = ev.extendedProperties && ev.extendedProperties.private;
  if (x && String(x.wall) === "1") return true;
  return ["summary", "title", "description"].some((k) => typeof ev[k] === "string" && TAG.test(ev[k].replace(/<[^>]*>/g, " ")));
}
export function stripWallTag(s) { return typeof s === "string" && TAG.test(s) ? s.replace(TAG_ALL, "").replace(/\s{2,}/g, " ").trim() : s; }

const HOUSE_AWAY = /^\s*Atlas:\s*House away\b/i;
const DAN_LED = /^\s*(?:\u2708\uFE0F?\s*)?(?:SKIP\s*[\u2014\u2013:-]?\s*)?(?:Dan|Dad)\b/iu;
const KID_NAMED = /\b(?:Ainsley|Hayes|Harris|Kids?|Kiddos?|Boys)\b/i;
const THE_KID = /\bthe\s+(?:Ainsley|Hayes|Harris)\b/gi;   /* a business named like a kid */
const SCHOOL_WORDS = /\b(?:school|field[\s-]*trip|classroom|(?:\d{1,2}(?:st|nd|rd|th)|first|second)[\s-]+grade)\b/i;
const RIDE_WORD = /\b(?:pick\s*-?\s*up|drop(?:\s*-?\s*off)?|carpool)\b/i;
/* CALFILTER1 r3b · a Dad pickup worded another way is still a ride: "picking up" / "picks up", "pick <kid> up", grab / get <kid>, carline.
   grab / get / pick need a kid object, so "Dad - grab lunch" stays Dan's. A store name keeps it Dan's (as before). */
const KID_OBJ = "(?:Ainsley|Ains|Hayes|Harris|(?:the\\s+)?(?:girls|boys|kids|kiddos))";
const RIDE_PHRASE = new RegExp("\\b(?:(?:picks|picking)\\s*-?\\s*up|(?:pick(?:s|ing)?|grab(?:s|bing)?|get(?:s|ting)?)\\s+" + KID_OBJ + "|car[\\s-]*line)\\b", "i");
/* CALFILTER1 r3b · the code drop list: a surprise or a secret leaves every surface, whoever the row names */
const SURPRISE_WORDS = /\b(?:surprises?|secrets?)\b/i;
const MONEY_WORDS = /\$|\b(?:venmo|zelle|paypal|invoice|payments?|pay|bills?|billing|mortgage|loan|tax(?:es)?|bank|statement|auto[\s-]*pay|budget|paycheck|payroll|refunds?|401k|insurance|tuition)\b/i;
const LEGAL_WORDS = /\b(?:lawyer|attorney|court(?:house)?|mediat\w*|custody (?:case|hearing)|guardian ad litem|divorce)\b/i;
const SECRET_WORDS = /\b(?:surprise|secret|gifts?|presents?|santa|stockings?)\b/i;   /* the tag never un-hides a surprise */
const SHOP_WORDS = /\b(?:gifts?|presents?|surprise|secret|stockings?|santa|wrap(?:ping)?|buy|order(?:s|ed)?|shop(?:ping)?|return|engrav\w*|flowers|jewelry|ring)\b/i;
/* family rows that belong on the wall without a kid's name; named family traditions come from the private keep list */
const KIDS_OPEN = /\b(?:kids|boys)\s+open\s+(?:all\s+)?(?:(?:the|their)\s+)?(?:presents|gifts)\b/i;
const FAMILY = /\b(?:birthday|family|grandma|grandpa|house day|trick[\s-]*or[\s-]*treat)\b/i;
const HOUSEHOLD = /\b(?:house|home)[\s-]*(?:clean(?:ing|ers?)?|projects?)\b|\bleaf[\s-]*removal\b|\blawn(?:starter)?\b|\bmow(?:ing)?\b|\btrash\b|\brecycling\b|\bplumb(?:er|ers|ing)\b|\belectricians?\b|\bhvac\b|\broof(?:er|ers|ing)\b|\bpest[\s-]*control\b|\bcontractors?\b|\bhandy(?:man|men)\b|\bappliance[\s-]*repair\b|\byard[\s-]*work\b|\blandscap\w*/i;
const CONTRACTOR_MARK = /#contractor\b|\[contractor\]/i;
function schoolNamed(t) {
  if (SCHOOL_WORDS.test(t)) return true;
  const alt = String(SchoolNames.alt() || "");
  return !!alt && new RegExp("\\b(?:" + alt + ")\\b", "i").test(t);
}

const SHADOW_ALLOW = new Set(["custody", "house-away-flag", "kid-pack", "kid-led", "kid", "school", "kid-ride", "family"]);
export function wallDecision(ev) {
  const t = stripWallTag(String((ev && (ev.summary || ev.title)) || "")).trim();
  const yes = (why) => ({ allow: true, why }), no = (why) => ({ allow: false, why });
  if (!t) return no("blank");
  if (CUSTODY.test(t)) return yes("custody");
  if (HOUSE_AWAY.test(t)) return yes("house-away-flag");
  const hard = classifyEvent({ summary: t, location: ev.location });
  if (hard) return no(hard);
  const strict = wallTerms().strict;
  if (isPackReminder(t)) return yes("kid-pack");
  if (KID_LED.test(t)) return yes("kid-led");
  const kid = KID_NAMED.test(t.replace(THE_KID, " "));
  if (!strict && hasWallTag(ev) && !(MONEY_WORDS.test(t) || LEGAL_WORDS.test(t) || SECRET_WORDS.test(t) || namesRe("partner").test(t))) return yes("tag");   /* a vetoed mark is ignored: the normal rules decide */
  if (LEGAL_WORDS.test(t)) return no("legal");
  if (MONEY_WORDS.test(t) && !kid) return no("money");
  if (!kid && namesRe("partner").test(t)) return no("partner");
  const danLed = DAN_LED.test(t);
  if (!danLed && KIDS_OPEN.test(t)) return yes("family");
  if (!danLed && termHit("keep", t)) return yes("tradition");
  if (SHOP_WORDS.test(t)) return no("shopping-or-surprise");
  const tied = kid ? "kid" : schoolNamed(t) ? "school" : (RIDE_WORD.test(t) || RIDE_PHRASE.test(t)) && (kidRideTarget(t) || (kidPickupWords(t) && !STORE_NAME.test(t))) ? "kid-ride" : "";
  if (tied) return yes(tied);
  if (danLed) return /^\s*(?:Dan|Dad)(?:['\u2019]s)? birthday\b/i.test(t) ? yes("family") : no("dan-row");
  if (FAMILY.test(t)) return yes("family");
  if (strict) return no("strict");
  if (HOUSEHOLD.test(t) || CONTRACTOR_MARK.test(t + "\n" + String(ev.description || ""))) return yes("household");
  return no("unattributed");
}

/* CALFILTER1 r3 · publish gate scan of the STAGED feeds: private terms, the wall mark, and every title this run denied */
const norm = (s) => String(s).replace(/<[^>]*>/g, " ").toLowerCase().replace(/\+/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function strings(v, p = "", out = []) {
  if (typeof v === "string") { if (!/^\s*https?:\/\/\S*\s*$/i.test(v)) out.push([p, v]); }
  else if (Array.isArray(v)) v.forEach((x, i) => strings(x, p + "[" + i + "]", out));
  else if (v && typeof v === "object") Object.keys(v).forEach((k) => strings(v[k], p + "." + k, out));
  return out;
}
/* counts plus the JSON paths that hit (never the text). A denied title under 12 characters is not scanned for: short words
   ("Home", "Dad") are also board chrome, and a false hit would hold the wall on last-good for good. */
export function gateScan(feed, denied = [], allowed = []) {
  const n = { known: 0, tag: 0, denied: 0, at: [] };
  const ok = allowed.map(norm);
  const bad = [...new Set(denied.map(norm))].filter((d) => d.length >= 12 && !ok.some((a) => a.includes(d)));
  for (const [p, raw] of strings(feed)) {
    const s = norm(raw);
    let hit = false;
    const bare = raw.replace(/<[^>]*>/g, " ").replace(/^\s*\d{1,2}(?::\d\d)?\s*(?:[ap]\.?m\.?)?\s*(?:\u00b7|-)?\s*/i, "");
    if (SURPRISE_WORDS.test(s) || KID_MEDICAL.test(s) || termHit("drop", s) || (termHit("travel", s) && !DAN_LODGING_KEEP.test(bare)) || errandPrivate(bare) || storePrefixedErrandPickup(bare)) { n.known++; hit = true; }
    if (TAG.test(raw)) { n.tag++; hit = true; }
    if (bad.some((d) => s.includes(d))) { n.denied++; hit = true; }
    if (hit) n.at.push(p);
  }
  return n;
}

/* CALFILTER1 r3 · PER-ROW DROP: a staged row that hits the scan is removed (logged by path), the rest publishes. A strip or
   next-leave hit is emptied to the law's own "Clear" state; a hit in a detail / note / loose string blanks that string. */
const SIDE_TEXT = new Set(["detailHtml", "hint", "note"]);
export function pruneHits(feed, denied = [], allowed = []) {
  const at = [];
  const hit = (s) => { const n = gateScan(s, denied, allowed); return n.known + n.tag + n.denied > 0; };
  const rowHit = (o) => isRow(o) && (rowLeak(o) !== null) || isRow(o) && Object.keys(o).some((k) => !SIDE_TEXT.has(k) && typeof o[k] === "string" && hit(o[k]));
  const walk = (v, key, p) => {
    if (typeof v === "string") { if (hit(v)) { at.push(p); return ""; } return v; }
    if (Array.isArray(v)) {
      const out = [];
      v.forEach((x, i) => {
        if ((typeof x === "string" && hit(x)) || (x && typeof x === "object" && rowHit(x))) { at.push(p + "[" + i + "]"); return; }
        out.push(walk(x, key, p + "[" + i + "]"));
      });
      return out;
    }
    if (!v || typeof v !== "object") return v;
    if (key === "boardStrip" && rowHit(v)) {
      at.push(p);
      const next = Array.isArray(v.queue) ? v.queue.find((x) => x && !rowHit(x)) : null;
      const r = { ...v };
      for (const k of ["label", "time", "place", "badge", "startIso", "endIso", "kind", "whenLabel", "summary"]) if (next && next[k] !== undefined) r[k] = next[k]; else delete r[k];
      if (!next) { r.time = ""; r.place = "Clear"; }
      r.detailHtml = "";
      return walk(r, "", p);
    }
    const r = {};
    for (const k of Object.keys(v)) {
      if (k === "nextLeave" && v[k] && typeof v[k] === "object" && rowHit(v[k])) { at.push(p + "." + k); r[k] = null; continue; }
      r[k] = walk(v[k], k, p + "." + k);
    }
    return r;
  };
  return { out: walk(feed, "", ""), at };
}

/* a kids' pack reminder ("Kids · pack sports + clothes (Thu night, before Fri flight)", kids-week drops the "Kids ·" lead) */
function isPackReminder(s) {
  return /\bpack\b/i.test(s) && !/\u2708|\bWN\s?\d/u.test(s) && (KID_LED.test(s) || /^\s*pack\b/i.test(s));
}
/* kids' pack item: "Kids · pack sports + clothes (Thu night, before Fri flight)" -> "Kids · pack sports + clothes" */
const PACK_FLIGHT = /\s*\((?=[^)]*\bflight\b)[^)]*\)/gi;
export function scrubPackText(s) {
  if (typeof s !== "string" || !/\bpack\b/i.test(s) || !/\bflight\b/i.test(s)) return s;
  if (!isPackReminder(s)) return s;
  return s.replace(PACK_FLIGHT, "").replace(/\s{2,}/g, " ").trim();
}

let LEAK_TIMES = new Set();
const TEXT_KEYS = /^(?:summary|title|what|place|detailHtml|label|l|text|hint|where|note|name)$/;
const SKIP_KEYS = /^(?:id|icdId|href|url|link|htmlLink|sourceCalendar|source|tz|status|kind|tone|cadence|theme|c|.*Iso|start|end|fetchedAt|refreshedAt|updatedAt|generatedAt|windowStart|windowEnd|withDan)$/;

function rowTexts(o) {
  const out = [];
  for (const k of Object.keys(o)) if (TEXT_KEYS.test(k) && typeof o[k] === "string") out.push(o[k].replace(/<[^>]+>/g, " "));
  return out;
}
function isRow(o) {
  return o && typeof o === "object" && !Array.isArray(o) && ["summary", "what", "l", "title", "place"].some((k) => typeof o[k] === "string");
}
function rowLeak(o) {
  for (const t of rowTexts(o)) { const c = classifyTitle(t.replace(/^\s*\d{1,2}:\d\d\s*/, "")); if (c) return c; }
  if (/^\s*Dan\b/.test(String(o.summary || o.what || "")) && /\bramirez\b/i.test(String(o.location || ""))) return "medical";
  return null;
}

/* queue / strip entries carry the hero in place/summary; a leaked queue entry is removed, a leaked strip head moves to the next kept entry */
function cleanFeedObject(root) {
  const stats = { dropped: 0, scrubbed: 0, leaks: [] };
  function walk(v, key, p) {
    if (Array.isArray(v)) {
      const out = [];
      v.forEach((x, i) => {
        if (isRow(x) && rowLeak(x)) { stats.dropped++; return; }
        out.push(walk(x, key, `${p}[${i}]`));
      });
      return out;
    }
    if (v && typeof v === "object") {
      const r = {};
      for (const k of Object.keys(v)) {
        if (k === "nextLeave" && isRow(v[k]) && rowLeak(v[k])) { r[k] = null; stats.dropped++; continue; }
        r[k] = walk(v[k], k, `${p}.${k}`);
      }
      if (key === "boardStrip" || p.endsWith(".nextLeave")) fixStrip(r, p);
      return r;
    }
    if (typeof v === "string" && !(key && SKIP_KEYS.test(key))) {
      const s = scrubPackText(v);
      if (s !== v) stats.scrubbed++;
      return s;
    }
    return v;
  }
  function stripLeaks(s) {
    if (!s || typeof s !== "object") return false;
    return ["place", "detailHtml", "summary", "label"].some((k) => typeof s[k] === "string" && classifyTitle(s[k].replace(/<[^>]+>/g, " ").replace(/^\s*\d{1,2}(?::\d\d)?\s*/, "")));
  }
  function clearLeaveDetail(o) {
    if (o && typeof o === "object" && typeof o.detailHtml === "string") {
      const m = o.detailHtml.match(/^\s*(\d{1,2}:\d\d)\s*leave\s*$/i);
      if (m && LEAK_TIMES.has(m[1]) && !collision(o, m[1])) { o.detailHtml = ""; stats.dropped++; }
    }
  }
  /* WALLERRAND1 (Alfred 10:06 PM CT #2) · collision: a leaked travel leave time t that a kept, non-travel kind "leave" row in the
     same boardStrip.queue on the same CT day also carries. The detail is NOT cleared then, so the backstop fails closed (rc 4). */
  let ROOT = null;
  function collision(o, t) {
    let hit = false;
    (function f(v) {
      if (hit || !v || typeof v !== "object") return;
      if (Array.isArray(v)) return v.forEach(f);
      for (const k of Object.keys(v)) {
        const bs = v[k];
        if (k === "boardStrip" && bs && typeof bs === "object" && Array.isArray(bs.queue)
            ) {
          const day = ctDay(o);
          // walk() copies objects, so o may be a copy: it belongs to this strip if it is the strip, or shares startIso + time with one of its rows
          const same = (x) => x === o || (x && typeof x === "object" && typeof o.startIso === "string" && x.startIso === o.startIso && x.time === o.time);
          if (!(same(bs) || bs.queue.some(same) || same(bs.nextLeave))) continue;
          if (day && bs.queue.some((q) => q && typeof q === "object" && q.kind === "leave" && typeof q.time === "string"
              && normT(q.time.trim()) === normT(t) && ctDay(q) === day && rowLeak(q) === null)) hit = true;
        }
        f(bs);
      }
    })(ROOT);
    return hit;
  }
  function fixStrip(bs, p) {
    if (!bs || typeof bs !== "object") return;
    if (p.endsWith(".nextLeave")) { clearLeaveDetail(bs); return; }
    const q = Array.isArray(bs.queue) ? bs.queue : null;
    if (stripLeaks(bs)) {
      const nx = q && q.length ? q[0] : null;
      if (nx && !stripLeaks(nx)) {
        for (const k of ["label", "time", "place", "badge", "startIso", "endIso", "kind", "whenLabel", "summary"]) if (nx[k] !== undefined) bs[k] = nx[k]; else delete bs[k];
        bs.detailHtml = "";
      } else {
        bs.time = ""; bs.place = "Clear"; bs.detailHtml = ""; delete bs.summary;
      }
      stats.dropped++;
    } else if (typeof bs.detailHtml === "string") {
      /* "11:15 leave" beside the drop-off = the flight's leave-by: clear a detail that names a leaked leave time */
      const m = bs.detailHtml.match(/^\s*(\d{1,2}:\d\d)\s*leave\s*$/i);
      if (m && LEAK_TIMES.has(m[1]) && !collision(bs, m[1])) { bs.detailHtml = ""; stats.dropped++; }
    }
    if (Array.isArray(bs.queue)) bs.queue.forEach(clearLeaveDetail);
    if (bs.nextLeave && stripLeaks(bs.nextLeave)) { bs.nextLeave = (q && q.find((x) => x && x.leaveBy && !stripLeaks(x))) || null; stats.dropped++; }
  }
  /* remember leave times of leaked travel rows so a "<time> leave" detail can be cleared */
  const leakTimes = new Set();
  (function scan(v) {
    if (Array.isArray(v)) return v.forEach(scan);
    if (v && typeof v === "object") {
      if (isRow(v) && rowLeak(v) === "travel") {
        for (const t of rowTexts(v)) { const m = t.match(/\bleave\s+(\d{1,2}:\d\d)/i); if (m) leakTimes.add(m[1]); }
        for (const k of ["when", "time"]) if (typeof v[k] === "string") { const m = v[k].match(/(\d{1,2}:\d\d)/); if (m) leakTimes.add(m[1]); }
        if (typeof v.startIso === "string") { const d = new Date(v.startIso); if (!isNaN(d)) { const ct = new Date(d.toLocaleString("en-US", { timeZone: "America/Chicago" })); leakTimes.add(`${ct.getHours() % 12 || 12}:${String(ct.getMinutes()).padStart(2, "0")}`); } }
        if (typeof v.start === "string") { const m = v.start.match(/T(\d\d):(\d\d)/); if (m) leakTimes.add(`${(+m[1]) % 12 || 12}:${m[2]}`); }
      }
      Object.values(v).forEach(scan);
    }
  })(root);
  LEAK_TIMES = leakTimes;
  ROOT = root;
  const out = walk(root, "", "");
  return { out, stats, leakTimes };
}

export function cleanFeed(obj) { return cleanFeedObject(obj); }

const LEAVE_DETAIL = /^\s*(\d{1,2}:\d\d)\s*leave\s*$/i;
const normT = (t) => String(t).replace(/^0/, "");
/* CT calendar date of a strip / queue row (its startIso); null when it has none */
function ctDay(o) {
  if (!o || typeof o !== "object" || typeof o.startIso !== "string") return null;
  const d = new Date(o.startIso);
  if (isNaN(d)) return null;
  return d.toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
}
/* WALLERRAND1 (Alfred 10:06 PM CT Dec 16) · a "<t> leave" detailHtml is legitimate only when a KEPT row in the same
   boardStrip.queue, on the same CT calendar date as the row that owns the detailHtml, has kind "leave", the same time t,
   and is not itself a leak (rowLeak null). A time match anywhere else in the feed never counts. Fail closed: a t that is
   one of the leaked travel rows' leave times (leakTimes, from cleanFeed) stays a leak even if a kept leave shares it,
   and with no leakTimes known (a bare --check) every "<t> leave" detail stays a leak. */
function leaveDetailOk(detail, owner, bs, leakTimes) {
  if (!(leakTimes instanceof Set)) return false;
  const t = normT(detail.match(LEAVE_DETAIL)[1]);
  if ([...leakTimes].some((x) => normT(x) === t)) return false;
  const day = ctDay(owner);
  if (!day || !bs || !Array.isArray(bs.queue)) return false;
  return bs.queue.some((q) => q && typeof q === "object" && q.kind === "leave" && typeof q.time === "string"
    && normT(q.time.trim()) === t && ctDay(q) === day && rowLeak(q) === null);
}

export function findLeaks(obj, p = "", leakTimes = null) {
  const leaks = [];
  const excused = new Set();   // objects whose detailHtml was judged legitimate inside its own boardStrip context
  (function strips(v) {
    if (Array.isArray(v)) return v.forEach(strips);
    if (!v || typeof v !== "object") return;
    for (const k of Object.keys(v)) {
      const bs = v[k];
      if (k === "boardStrip" && bs && typeof bs === "object" && !Array.isArray(bs)) {
        const judge = (o) => {
          if (o && typeof o === "object" && typeof o.detailHtml === "string" && LEAVE_DETAIL.test(o.detailHtml) && leaveDetailOk(o.detailHtml, o, bs, leakTimes)) excused.add(o);
        };
        judge(bs);
        if (Array.isArray(bs.queue)) bs.queue.forEach(judge);
        judge(bs.nextLeave);   // nextLeave is a copy of a queue row (same startIso), judged against the same queue
      }
      strips(bs);
    }
  })(obj);
  (function w(v, p, key) {
    if (Array.isArray(v)) return v.forEach((x, i) => w(x, `${p}[${i}]`, key));
    if (v && typeof v === "object") {
      if (isRow(v)) { const c = rowLeak(v); if (c) leaks.push(`${p} [${c}] ${rowTexts(v)[0]}`); }
      for (const k of Object.keys(v)) w(v[k], `${p}.${k}`, k);
      return;
    }
    if (typeof v === "string" && !(key && SKIP_KEYS.test(key))) {
      if (scrubPackText(v) !== v) leaks.push(`${p} [pack-flight] ${v}`);
      else if (key !== "location" && classifyTitle(v.replace(/<[^>]+>/g, " ").replace(/^\s*\d{1,2}:\d\d\s*/, ""))) leaks.push(`${p} [text] ${v}`);
      else if (LEAVE_DETAIL.test(v) && /detailHtml/.test(key || "")) leaks.push(`${p} [leave-detail?] ${v}`);
    }
  })(obj, p, "");
  if (!excused.size) return leaks;
  /* drop only the [leave-detail?] entries whose owning object was excused in its own boardStrip context */
  const ok = new Set();
  (function loc(v, p) {
    if (Array.isArray(v)) return v.forEach((x, i) => loc(x, `${p}[${i}]`));
    if (v && typeof v === "object") {
      if (excused.has(v)) ok.add(`${p}.detailHtml [leave-detail?] ${v.detailHtml}`);
      for (const k of Object.keys(v)) loc(v[k], `${p}.${k}`);
    }
  })(obj, p);
  return leaks.filter((l) => !ok.has(l));
}

function readJson(f) { return JSON.parse(fs.readFileSync(f, "utf8")); }
function writeJson(f, o) { const tmp = f + ".walltravel1.tmp"; fs.writeFileSync(tmp, JSON.stringify(o, null, 2) + "\n", { mode: 0o600 }); fs.renameSync(tmp, f); }

function main(argv) {
  const mode = argv[0];
  if (mode === "--judge") {   /* CALFILTER1 r3 · one law for cal-months.py and the month guard: JSON events on stdin, verdicts on stdout */
    const rows = JSON.parse(fs.readFileSync(0, "utf8"));
    process.stdout.write(JSON.stringify(rows.map((e) => ({ ...wallDecision(e || {}), tag: hasWallTag(e) }))));
    return;
  }
  if (mode === "--gate") {
    const dir = argv[1];
    const lists = argv.slice(2).filter((p) => fs.existsSync(p)).map((p) => readJson(p));
    const denied = lists.flatMap((l) => l.denied || []), allowed = lists.flatMap((l) => l.allowed || []);
    let bad = 0;
    for (const name of ["cal-live.json", "kids-week.json", "cal-months.json"]) {
      const f = path.join(dir, name);
      if (!fs.existsSync(f)) continue;
      const c = cleanFeedObject(readJson(f));
      const { out, at } = pruneHits(c.out, denied, allowed);
      if (at.length || c.stats.dropped || c.stats.scrubbed) writeJson(f, out);
      at.forEach((p) => console.log(`calgate drop ${name} ${p}`));
      const n = gateScan(out, denied, allowed);
      console.log(`calgate ${name}: dropped ${at.length}, known ${n.known}, tag ${n.tag}, denied ${n.denied}`);
      n.at.slice(0, 10).forEach((p) => console.log(`calgate hit ${name} ${p}`));
      const left = findLeaks(out, "", c.leakTimes);   /* what cannot be pruned keeps last-good */
      left.slice(0, 10).forEach((l) => console.log(`calgate left ${name}`));
      bad += n.known + n.tag + n.denied + left.length;
    }
    if (bad) process.exit(1);
    return;
  }
  if (mode === "--events") {
    const f = argv[1];
    const d = readJson(f);
    const key = Array.isArray(d) ? null : (Array.isArray(d.events) ? "events" : Array.isArray(d.items) ? "items" : null);
    const evs = key ? d[key] : d;
    if (!Array.isArray(evs)) { console.error("WALLTRAVEL1 HARD FAIL: dump has no events array"); process.exit(9); }
    const kept = [];
    const n = { travel: 0, medical: 0, errand: 0, private: 0, scrubbed: 0 };
    let unattributed = 0;
    const shadow = [];
    const denied = [], allowed = [];
    for (const e of evs) {
      const c = e && typeof e === "object" ? classifyEvent(e) : null;
      const title = e && typeof e === "object" ? String(e.summary || e.title || "") : "";
      if (c) { n[c]++; denied.push(title); continue; }
      if (e && typeof e === "object") {
        const d = wallDecision(e);
        if (!d.allow) { unattributed++; denied.push(title); continue; }
        for (const k of ["summary", "title"]) if (typeof e[k] === "string") e[k] = stripWallTag(e[k]);
        allowed.push(stripWallTag(title));
        if (!SHADOW_ALLOW.has(d.why)) shadow.push({ title, why: d.why });
      }
      if (e && typeof e === "object") for (const k of ["summary", "title"]) if (typeof e[k] === "string") { const s = scrubPackText(e[k]); if (s !== e[k]) { e[k] = s; n.scrubbed++; } }
      kept.push(e);
    }
    if (key) d[key] = kept;
    writeJson(f, key ? d : kept);
    const listOut = argv[2] === "--list-out" ? argv[3] : "";
    if (listOut) writeJson(listOut, { denied, allowed });
    if (process.env.WARDOS_SHADOW_OUT) {
      fs.writeFileSync(process.env.WARDOS_SHADOW_OUT, JSON.stringify({ mode: "shadow", wouldDrop: shadow }, null, 1), { mode: 0o600 });
      console.log(`calfilter shadow allow-list: would also drop ${shadow.length} row(s); output unchanged`);
    }
    console.log(`calfilter events: default-deny dropped ${unattributed}, errand ${n.errand}, private-term ${n.private}`);
    console.log(`walltravel1 events: dropped travel ${n.travel}, medical ${n.medical}; pack titles scrubbed ${n.scrubbed}; kept ${kept.length}`);
    return;
  }
  if (mode === "--feeds" || mode === "--check") {
    const dir = argv[1];
    let bad = 0;
    for (const name of ["cal-live.json", "kids-week.json", "cal-months.json"]) {
      const f = path.join(dir, name);
      if (!fs.existsSync(f)) continue;
      if (mode === "--feeds") {
        const { out, stats, leakTimes } = cleanFeedObject(readJson(f));
        if (stats.dropped || stats.scrubbed) writeJson(f, out);
        const left = findLeaks(out, "", leakTimes);
        console.log(`walltravel1 ${name}: dropped ${stats.dropped}, scrubbed ${stats.scrubbed}, left ${left.length}`);
        if (left.length) { bad++; left.forEach((l) => console.error("WALLTRAVEL1 LEAK " + name + " " + l)); }
      } else {
        const left = findLeaks(readJson(f));
        console.log(`walltravel1 check ${name}: ${left.length} leak(s)`);
        left.forEach((l) => console.log("  " + l));
        if (left.length) bad++;
      }
    }
    if (bad) process.exit(1);
    return;
  }
  console.error("usage: wall-dan-private-filter.mjs --events <dump> | --feeds <dir> | --check <dir>");
  process.exit(2);
}
if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2));
