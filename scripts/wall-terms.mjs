/* CALFILTER1 r3 · wall terms and the one errand rule, shared by calendar-refresh.mjs and wall-dan-private-filter.mjs.
 * The repo is public: every real title or private word lives OFF the repo in wall-private-terms.json
 * (~/.config/wardos, mode 600, or WARDOS_WALL_TERMS). One phrase per entry:
 *   travel       trip places and lodging names (a title naming a kid / school is left alone)
 *   drop         a row carrying it never reaches the wall, whoever it names
 *   keep         family traditions that belong on the wall without a kid's name
 *   keep_pickup  places / nicknames that make a Dad pickup a kid pickup
 *   never_public phrases the repo and package must never contain (read by the QA only)
 * No file, or a file that does not parse, = STRICT: only kid, custody, school and family rows pass (never fails open). */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const SchoolNames = createRequire(import.meta.url)("../school-names.js");

export const fold = (s) => String(s == null ? "" : s).normalize("NFKD").replace(/[\p{Mn}\p{Cf}]/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function termsPath() { return process.env.WARDOS_WALL_TERMS || path.join(os.homedir(), ".config", "wardos", "wall-private-terms.json"); }
let CACHE = null, CACHE_PATH = "";
export function wallTerms() {
  const p = termsPath();
  if (CACHE && CACHE_PATH === p) return CACHE;
  const out = { strict: true, travel: [], drop: [], keep: [], keep_pickup: [] };
  try {
    const d = JSON.parse(fs.readFileSync(p, "utf8"));
    if (!d || !Array.isArray(d.drop) || !d.drop.length) throw new Error("no drop list");
    for (const k of ["travel", "drop", "keep", "keep_pickup"]) out[k] = (d[k] || []).map(fold).filter(Boolean);
    out.strict = false;
  } catch { process.stderr.write("WARN wall-terms: private terms file missing or unreadable, strict default-deny\n"); }
  CACHE = out; CACHE_PATH = p;
  return out;
}
export function termHit(kind, s) {
  const list = wallTerms()[kind];
  if (!list.length) return false;
  const t = " " + fold(s) + " ";
  return list.some((w) => t.includes(" " + w + " "));
}

/* who / what makes a pickup a kid pickup: kid names and nicknames, school words and codes, activities */
export const PICKUP_KEEP = /\b(?:ainsley|ains|hayes|harris|kiddos?|kids?|boys|girls|school|weekday|dismissal|bus|carpool|car[\s-]?line|custody|mom(?:'s|\u2019s)?|(?:winter|spring|fall) break|practice|rehearsal|lessons?|tutoring|camp|swim|soccer|futsal|basketball|baseball|football|volleyball|wrestling|art club|choir|band)\b/i;
export function kidPickupWords(t) {
  if (PICKUP_KEEP.test(t) || termHit("keep_pickup", t)) return true;
  const alt = String(SchoolNames.alt() || "");
  return !!alt && new RegExp("\\b(?:" + alt + ")\\b", "i").test(t);
}

export const STORE_NAME = /\b(?:store|mart|market|depot|outlet|pharmacy|engrav(?:er|ers|ing)|cleaners|post office|ups|fedex|usps|target|walmart|costco|sam'?s club|best buy|micro center|home depot|lowe'?s|menards|kohl'?s|macy'?s|nordstrom|old navy|dollar (?:general|tree)|aldi|trader joe'?s|whole foods|hy[\s-]?vee|price chopper|cosentino'?s|walgreens|cvs|hobby lobby|michaels|gamestop|apple|ulta|sephora|petco|petsmart|office depot|staples|ikea|scheels|dick'?s)\b/i;
const DAN_LEAD = /^\s*(?:\u2708\uFE0F?\s*)?(?:SKIP\s*[\u2014\u2013:-]?\s*)?(?:Dan|Dad)\b/iu;
const KID_FIRST = /^\s*(?:SKIP\s*[\u2014\u2013:-]?\s*)?(?:Ainsley|Hayes|Harris|Kids|Boys|Ward Kids)\b/i;
const ERRAND = /\berrands?\b/i;
const RUN = /\b(?:run|stops?|loop|trip|drop[\s-]*off|returns?)\b/i;
const ARROW = /\u2192|->|\u279c|=>/;
/* A Dan / Dad errand or run that names a store (or chains stops with arrows) is Dan's own, with or without "pickup".
   An "errand" row with a store or an arrow chain stays private even after a feed has cut its "Dan" lead. */
export function errandPrivate(title) {
  const t = String(title == null ? "" : title);
  if (KID_FIRST.test(t)) return false;
  const chain = STORE_NAME.test(t) || ARROW.test(t);
  if (ERRAND.test(t)) return chain || DAN_LEAD.test(t);
  return DAN_LEAD.test(t) && RUN.test(t) && chain;
}
