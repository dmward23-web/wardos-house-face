/* PRIVFEED1 · the one box-only folder that holds every private runtime file (calendar, kids-week, cam stills,
 * Ledger QA contract). Never inside a git work tree, never served by Pages. The house hub serves it with a token.
 *   WARDOS_PRIVATE_DIR overrides (tests point it at a temp dir). Default ~/.local/share/wardos-private (mode 700). */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PRIVATE_DIR = path.resolve(process.env.WARDOS_PRIVATE_DIR || path.join(os.homedir(), ".local", "share", "wardos-private"));

export function privPath(...parts) {
  return path.join(PRIVATE_DIR, ...parts);
}

/** true when p sits inside this repo checkout (or any git work tree we can see). */
export function insideRepo(p) {
  const abs = path.resolve(p);
  if (abs === ROOT || abs.startsWith(ROOT + path.sep)) return true;
  let d = path.dirname(abs);
  while (d && d !== path.dirname(d)) {
    if (fs.existsSync(path.join(d, ".git"))) return true;
    d = path.dirname(d);
  }
  return false;
}

/** Producers call this before writing private data. Fail closed: private data never lands in a work tree. */
export function assertPrivateOut(p, what = "private data") {
  if (insideRepo(p)) {
    console.error(`PRIVFEED1 HARD FAIL: refusing to write ${what} inside a git work tree: ${p}\n` +
      `  private files live in ${PRIVATE_DIR} (set WARDOS_PRIVATE_DIR to move it).`);
    process.exit(9);
  }
  fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 });
  return p;
}

/** NAMESDIR1 · where private-names.tsv lives: WARDOS_PRIVATE_NAMES=<path>, else the private data dir
 *  (~/.local/share/wardos-private/private-names.tsv, mode 600), else the old ~/.config/wardos/private-names.tsv (fallback). */
export function privateNamesPath() {
  if (process.env.WARDOS_PRIVATE_NAMES) return process.env.WARDOS_PRIVATE_NAMES;
  const primary = path.join(PRIVATE_DIR, "private-names.tsv");
  if (fs.existsSync(primary)) return primary;
  return path.join(os.homedir(), ".config", "wardos", "private-names.tsv");
}
/** PRIVNAME1 roles (partner / coparent / …) from private-names.tsv (privateNamesPath()), WARDOS_PRIVATE_NAMES=<path>,
 *  or WARDOS_NAMES="partner=X;coparent=Y" (tests). Never in git. Missing = empty lists (callers decide). */
export function privateNames() {
  const out = {};
  const add = (role, name) => {
    role = String(role || "").trim().toLowerCase(); name = String(name || "").trim();
    if (role && name) (out[role] = out[role] || []).push(name);
  };
  if (process.env.WARDOS_NAMES) {
    for (const kv of process.env.WARDOS_NAMES.split(";")) { const i = kv.indexOf("="); if (i > 0) add(kv.slice(0, i), kv.slice(i + 1)); }
    return out;
  }
  const fp = privateNamesPath();
  if (!fs.existsSync(fp)) return out;
  for (const ln of fs.readFileSync(fp, "utf8").split("\n")) {
    if (!ln.trim() || ln.startsWith("#") || !ln.includes("\t")) continue;
    const i = ln.indexOf("\t"); add(ln.slice(0, i), ln.slice(i + 1));
  }
  return out;
}
export function namesRe(role, flags = "i") {
  const list = (privateNames()[role] || []).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return list.length ? new RegExp("\\b(?:" + list.join("|") + ")\\b", flags) : /(?!)/;
}

/* EXTFILTER1 · twin of scripts/text_law.py external_filter(): external calendar rows are filtered (terms from
   privateNames(), never in git). A matching row is dropped; any other match is replaced by the placeholder. Case-insensitive. */
/* EXTNAMES1 · the only roles ever filtered (partner, coparent, household and school never are); calendar-refresh.mjs
   imports this, scripts/text_law.py carries the Python twin. */
export const EXT_ROLES = Object.freeze(["external", "otherfamily"]);
export const EXT_PLACEHOLDER = "Friends";
let _exCache = null;
function exRes() {
  if (_exCache) return _exCache;
  /* case-insensitive term */
  const ci = (n) => n.split("").map((c) => (/[a-z]/i.test(c) ? "[" + c.toUpperCase() + c.toLowerCase() + "]" : c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("");
  const pn = privateNames();
  const list = EXT_ROLES.flatMap((r) => pn[r] || []).map(ci);
  if (!list.length) return (_exCache = {});
  const alt = "(?:" + list.join("|") + ")";
  return (_exCache = {
    drop: new RegExp("\\b(?!(?:The|Ward|Kids|Dad|Dan|At)\\b)[A-Z][a-z]+ " + alt + "\\b(?![ \\t]+(?:[Kk]ids|KIDS|[Ff]amily|FAMILY|[Hh]ouse|HOUSE)\\b)"),
    dropRev: new RegExp("\\b" + alt + ",\\s*(?!(?:Kids|Family|House)\\b)[A-Z][a-z]+\\b"),
    poss: new RegExp("\\b" + alt + "['\\u2019][Ss]\\b", "g"),
    word: new RegExp("\\b" + alt + "(?:[Ee]?[Ss])?\\b", "g"),
  });
}
export function externalDrop(s) {
  const r = exRes(); if (!r.drop || typeof s !== "string") return false;
  return r.drop.test(s) || r.dropRev.test(s);
}
export function externalMask(s) {
  const r = exRes(); if (!r.word || typeof s !== "string") return s;
  return s.replace(r.poss, EXT_PLACEHOLDER + "'").replace(r.word, EXT_PLACEHOLDER).replace(/\s{2,}/g, " ").trim();
}
/* LIVEFIX1 · therapy law at ingest: generic words (house-face-law.js THERAPY, shared with the glass) plus provider / person
   names from the box-only ~/.config/wardos/privacy-block.txt (one regex per line, never in git; missing = generic only). */
let _thCache = null;
function therapyRe() {
  if (_thCache) return _thCache;
  const g = (globalThis.HouseFaceLaw && globalThis.HouseFaceLaw.THERAPY) ? globalThis.HouseFaceLaw.THERAPY.source : "\\btherap|\\bcounsel|\\bpsycholog|\\bpsychiatr|\\banxiety\\b";
  let extra = [];
  try {
    extra = fs.readFileSync(path.join(os.homedir(), ".config", "wardos", "privacy-block.txt"), "utf8").split("\n")
      .map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
      .filter((l) => { try { new RegExp(l, "i"); return true; } catch { return false; } });
  } catch { extra = []; }
  return (_thCache = new RegExp([g].concat(extra).join("|"), "i"));
}
export function therapyDrop(s) { return typeof s === "string" && therapyRe().test(s); }
/* APPT1 (Dan, Dec 6 2026 4:51 PM via Atlas: "Yes, show it on the wall as a neutral appt row with just the time.")
   Ainsley ONLY. A timed, not-canceled event whose title names Ainsley and no boy (word or folded skeleton), and whose title
   trips the therapy law, is REPLACED by a bare neutral event before any other filter: id, status, start, end, the title
   "Ainsley · appt" and the show marker. Every other field (place, organizer, notes, links, conference) is gone, so no office,
   person, portal or clinical word can ride along. All-day rows (the forms reminder) and form/portal titles stay dropped.
   Boys' appointments are untouched (still dropped). One rule, twinned in cal-months.py appt_neutral(). */
export const APPT_TITLE = "Ainsley · appt";
const APPT_FORMS = /\b(?:gad|phq|forms?|questionnaires?|intake|portal|paperwork)\b/i;
/* APPT1 r2 (Alfred 5:29 #1-#3) · ONE therapy-only selector, byte-for-byte the same list as cal-months.py APPT_THERAPY_WORDS
   (privacy-block lines first, then these five), read on the cal-months fold. It is NOT the law's wider THERAPY (doctor, OT,
   speech, session, appointment, provider ...): those rows still drop through therapyDrop, they never become the neutral row. */
export const APPT_THERAPY_WORDS = ["therap", "counsel", "\\bpsycholog", "\\bpsychiatr", "\\banxiety\\b"];
let _apCache = null;
export function apptTherapyRe() {
  if (_apCache) return _apCache;
  let extra = [];
  try {
    extra = fs.readFileSync(path.join(os.homedir(), ".config", "wardos", "privacy-block.txt"), "utf8").split("\n")
      .map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
      .filter((l) => { try { new RegExp(l, "i"); return true; } catch { return false; } });
  } catch { extra = []; }
  return (_apCache = new RegExp(extra.concat(APPT_THERAPY_WORDS).join("|"), "i"));
}
/* the cal-months.py fold (NFKD, marks and zero-width out, Cyrillic/Greek look-alikes to Latin), same table */
const APPT_ZW = /[\u00ad\u034f\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g;
const APPT_LOOK_FROM = "\u0430\u0435\u043e\u0440\u0441\u0443\u0445\u0456\u0458\u0455\u0501\u04bb\u04cf\u043a\u043c\u0442\u0432\u043d\u0410\u0412\u0415\u041a\u041c\u041d\u041e\u0420\u0421\u0422\u0425\u0405\u0406\u0408\u03b1\u03bf\u03c1\u03bd\u03b9\u03ba\u03c4\u03c5\u03b5\u0391\u0392\u0395\u0396\u0397\u0399\u039a\u039c\u039d\u039f\u03a1\u03a4\u03a5\u03a7";
const APPT_LOOK_TO = "aeopcyxijsdhlkmtbhABEKMHOPCTXSIJaopvikiueABEZHIKMNOPTYX";
export function apptFold(x) {
  let t = String(x == null ? "" : x);
  try { t = t.normalize("NFKD"); } catch { /* */ }
  t = t.replace(/\p{Mn}/gu, "").replace(APPT_ZW, "");
  let o = ""; for (const c of t) { const i = APPT_LOOK_FROM.indexOf(c); o += i >= 0 ? APPT_LOOK_TO[i] : c; }
  return o;
}
const APPT_LEET = { "4": "a", "@": "a", "3": "e", "1": "i", "!": "i", "0": "o", "5": "s", "$": "s", "7": "t" };
const apptLeet = (s) => s.replace(/[4@31!05$7]/g, (c) => APPT_LEET[c]);
/* APPT1 r2b (Alfred 6:19 #1) · enclosed letters NFKD leaves alone: regional indicators (U+1F1E6-1F1FF) to a-z, negative circled
   (U+1F150-1F169) and negative squared (U+1F170-1F189) capitals to a-z. Same map in cal-months.py _appt_enc. */
function apptEnc(s) {
  let o = "";
  for (const c of s) {
    const p = c.codePointAt(0);
    if (p >= 0x1f1e6 && p <= 0x1f1ff) o += String.fromCharCode(97 + p - 0x1f1e6);
    else if (p >= 0x1f150 && p <= 0x1f169) o += String.fromCharCode(97 + p - 0x1f150);
    else if (p >= 0x1f170 && p <= 0x1f189) o += String.fromCharCode(97 + p - 0x1f170);
    else o += c;
  }
  return o;
}
/* fail closed on the whole class: after the fold and the map, any enclosed form (U+1F100-1F1FF, U+2460-24FF) or any letter outside
   a-z means the name cannot be read, so the row is treated as a boy row (never the neutral row) */
const APPT_UNREAD = /[\u{1F100}-\u{1F1FF}\u{2460}-\u{24FF}]|(?![a-z])\p{L}/u;
/* boy test on the fold plus a digit/symbol look-alike map, letters only: a look-alike or "H4 yes" spelling is still a boy */
export function apptBoy(t) {
  const f = apptEnc(apptFold(t)).toLowerCase();
  if (APPT_UNREAD.test(f)) return true;   /* APPT1 r2b · fail closed */
  return /hayes|harris/.test(apptLeet(f).replace(/[^a-z]/g, ""));
}
/* the neutral title in any case / spacing / punctuation */
export function apptLike(t) {
  if (typeof t !== "string") return false;
  const f = apptLeet(apptFold(t).toLowerCase()).replace(/[^a-z0-9]+/g, " ").trim();
  return f === "ainsley appt" || f.startsWith("ainsley appt ");
}
const APPT_SRC_KEYS = ["apptNeutral", "wardosShow"];
/* ingest (APPT1 r2, Alfred 5:29 #3), one decision per row: a SOURCE row that carries a generated marker key is dropped (no real
   dump row carries one); a source row whose title is already the neutral label is dropped (only apptNeutral may make it, so neither
   the show marker nor the place-free cal-live row can be forged); every other row goes through apptNeutral. */
export function apptIn(e) {
  if (!e || typeof e !== "object") return e;
  if (APPT_SRC_KEYS.some((k) => k in e)) return null;
  /* APPT1 r2b (Alfred 6:19 #3) · a boy-named (or unreadable-name) row with a therapy-class word on the fold is dropped here, so a
     health word the law's own fold misses (one Cyrillic letter) never passes through with its title and place */
  if (["summary", "title"].some((k) => typeof e[k] === "string" && apptBoy(e[k]) && apptTherapyRe().test(apptFold(e[k])))) return null;
  const y = apptNeutral(e);
  if (y === e && (apptLike(e.summary) || apptLike(e.title))) return null;
  return y;
}
export function apptNeutral(e) {
  if (!e || typeof e !== "object") return e;
  const t = typeof e.summary === "string" ? e.summary : (typeof e.title === "string" ? e.title : "");
  const f = apptFold(t);
  if (!/\bainsley\b/i.test(f)) return e;
  if (apptBoy(t)) return e;
  if (typeof e.title === "string" && apptBoy(e.title)) return e;
  if (typeof e.summary === "string" && apptBoy(e.summary)) return e;
  if (!apptTherapyRe().test(f)) return e;
  if (APPT_FORMS.test(f) || externalDrop(f)) return e;
  if (e.status === "cancelled" || e.status === "canceled") return e;
  const s = e.start, en = e.end;
  if (!s || typeof s !== "object" || typeof s.dateTime !== "string" || s.date) return e;
  if (!en || typeof en !== "object" || typeof en.dateTime !== "string") return e;
  const out = { id: e.id, status: e.status || "confirmed", start: { dateTime: s.dateTime }, end: { dateTime: en.dateTime },
    summary: APPT_TITLE, extendedProperties: { private: { "wardos.show": "1" } }, wardosShow: true, apptNeutral: true };
  if (typeof s.timeZone === "string") out.start.timeZone = s.timeZone;
  if (typeof en.timeZone === "string") out.end.timeZone = en.timeZone;
  return out;
}
/** filter any event list: matching rows out, term masked in summary/title. LIVEFIX1: therapy rows out. APPT1: Ainsley's appt rows neutral first. */
/* APPT1 · the neutral row keeps the show marker on every feed object that carries it (kids-week rows, hottest, cal-live
   leaves, the strip), so the glass's marked-appointment path (Rule B: Ainsley / Dad / no-kid slot, no boy) paints it. Only an
   object whose title field is exactly the neutral title is marked (case- and space-blind); nothing else changes. */
const APPT_KEYS = ["what", "title", "summary", "label"];
const apptIs = (v) => typeof v === "string" && v.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase() === APPT_TITLE.toLowerCase();
export function apptMark(o, seen = new WeakSet()) {
  if (!o || typeof o !== "object" || seen.has(o)) return o;
  seen.add(o);
  if (Array.isArray(o)) { o.forEach((x) => apptMark(x, seen)); return o; }
  if (APPT_KEYS.some((k) => apptIs(o[k]))) o.wardosShow = true;
  for (const k of Object.keys(o)) apptMark(o[k], seen);
  return o;
}
export function externalEvents(events) {
  return (events || []).map(apptIn).filter((e) => e !== null).filter((e) => !(e && (externalDrop(e.summary) || externalDrop(e.title) || therapyDrop(e.summary) || therapyDrop(e.title))))
    .map((e) => (e && (typeof e.summary === "string" || typeof e.title === "string"))
      ? { ...e, ...(typeof e.summary === "string" ? { summary: externalMask(e.summary) } : {}), ...(typeof e.title === "string" ? { title: externalMask(e.title) } : {}) }
      : e);
}
