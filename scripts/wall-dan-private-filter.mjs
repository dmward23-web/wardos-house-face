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
  /^\s*(?:Dad|Dan)\s*(?::|\u00b7|\+|-|\u2014|\u2013)?\s*(?:[^\u00b7]*\s)?(?:Nashville|Belize|Avon Lake|Port St\.? Lucie|Cleveland|Old Hickory)\b/i,
  /^\s*(?:Dad|Dan)\b.*\b(?:trip|travel|vacation|cruise)\b/i,
  /^\s*Dad:\s/i,                                         // SHAREDLAW2 "Dad: <trip>"
  /\bdrive\b.*(?:\u2192|->)\s*(?:Nashville|OP|Old Hickory)\b/i,
  /\b(?:lands|departs) @/i,
];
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

export function classifyTitle(t) {
  const s = String(t == null ? "" : t);
  if (!s.trim() || CUSTODY.test(s)) return null;
  if (isPackReminder(s)) {   // kids' pack reminder: never dropped, only its flight wording is scrubbed
    return MEDICAL.some((r) => r.test(s)) ? "medical" : null;
  }
  if (TRAVEL_HARD.some((r) => r.test(s))) return KID_LED.test(s) && !/\u2708|\bWN\s?\d/u.test(s) ? null : "travel";
  if (MEDICAL.some((r) => r.test(s))) return "medical";
  if (!KID_LED.test(s) && TRAVEL_SOFT.some((r) => r.test(s))) return "travel";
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
  if (mode === "--events") {
    const f = argv[1];
    const d = readJson(f);
    const key = Array.isArray(d) ? null : (Array.isArray(d.events) ? "events" : Array.isArray(d.items) ? "items" : null);
    const evs = key ? d[key] : d;
    if (!Array.isArray(evs)) { console.error("WALLTRAVEL1 HARD FAIL: dump has no events array"); process.exit(9); }
    const kept = [];
    const n = { travel: 0, medical: 0, scrubbed: 0 };
    for (const e of evs) {
      const c = e && typeof e === "object" ? classifyEvent(e) : null;
      if (c) { n[c]++; continue; }
      if (e && typeof e === "object") for (const k of ["summary", "title"]) if (typeof e[k] === "string") { const s = scrubPackText(e[k]); if (s !== e[k]) { e[k] = s; n.scrubbed++; } }
      kept.push(e);
    }
    if (key) d[key] = kept;
    writeJson(f, key ? d : kept);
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
