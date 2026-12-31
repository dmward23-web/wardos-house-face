#!/usr/bin/env python3
"""Build cal-months.json (month view) from calendar dump pages into the box-only private folder (PRIVFEED1).

Usage: cal-months.py --private PAGE.json [PAGE.json ...]   (writes $WARDOS_PRIVATE_DIR/cal-months.json)
       cal-months.py OUT.json PAGE.json [...]             (OUT must be outside any git work tree)
Pages: Google Calendar MCP search output ({"events":[...]}) or Google API
shape ({"items":[...]} / list). Only start/end/summary are used; descriptions
and locations never leave this script. Summaries are scrubbed with
~/.config/wardos/privacy-scrub.tsv (missing file = hard fail).
"""
import json, os, re, sys, unicodedata, datetime as dt
from zoneinfo import ZoneInfo

TZ = ZoneInfo("America/Chicago")
# CALMA1 r3 (Alfred F1b): fold before every regex: NFKD, zero-width and combining marks out, Cyrillic/Greek look-alikes to Latin
_ZW = re.compile("[\u00ad\u034f\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]")
_LOOK = str.maketrans("\u0430\u0435\u043e\u0440\u0441\u0443\u0445\u0456\u0458\u0455\u0501\u04bb\u04cf\u043a\u043c\u0442\u0432\u043d\u0410\u0412\u0415\u041a\u041c\u041d\u041e\u0420\u0421\u0422\u0425\u0405\u0406\u0408\u03b1\u03bf\u03c1\u03bd\u03b9\u03ba\u03c4\u03c5\u03b5\u0391\u0392\u0395\u0396\u0397\u0399\u039a\u039c\u039d\u039f\u03a1\u03a4\u03a5\u03a7",
                     "aeopcyxijsdhlkmtbhABEKMHOPCTXSIJaopvikiueABEZHIKMNOPTYX")
def fold(x):
    x = unicodedata.normalize("NFKD", str(x or ""))
    x = "".join(c for c in x if unicodedata.category(c) != "Mn")
    return _ZW.sub("", x).translate(_LOOK)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from private_dir import priv_path, assert_private_out
from ext_roles import EXT_ROLES   # EXTNAMES1 · shared role constant
from text_law import clean_text, names_path, external_filter, external_drop   # EXTFILTER1 · NAMESDIR1 names_path · PRIVFEED3 · TEXTLAW2: one shared rules file (scripts/text-law.json) with cal-from-events.mjs
# PRIVFEED3 · LAW8C1: colour-day / dress-up rows never reach the month view (same regex as house-face-law.js / calendar-refresh.mjs)
DRESS = re.compile(r"\b(?:orange|red|blue|green|pink|purple|yellow|black|white|gold|maroon|colou?r|crazy hair|pajamas?|pj|twin|hat|jersey|spirit|outsiders)\s+day\b|dress[- ]?up|spirit\s+week|\bwear\b|\bcostume|\bpajama", re.I)
out, pages = sys.argv[1], sys.argv[2:]
if out == "--private": out = priv_path("cal-months.json")
if out not in ("--reclean-private", "--flag-raw"): assert_private_out(out, "cal-months")

fp = os.path.expanduser("~/.config/wardos/privacy-scrub.tsv")
if not os.path.exists(fp):
    sys.exit("HARD FAIL: privacy-scrub.tsv missing — refusing to publish")
RULES = []
for line in open(fp):
    line = line.rstrip("\n")
    if not line or line.startswith("#"): continue
    rx, _, rep = line.partition("\t")
    RULES.append((re.compile(rx, re.I), rep))
# PRIVFEED1 · provider / person names live in ~/.config/wardos/privacy-block.txt (one regex per line, never in git)
_bf = os.path.expanduser("~/.config/wardos/privacy-block.txt")
_bx = [l.strip() for l in open(_bf) if l.strip() and not l.startswith("#")] if os.path.exists(_bf) else []
BLOCK = re.compile("|".join(_bx + [r"therap", r"counsel", r"\bpsycholog", r"\bpsychiatr", r"\banxiety\b"]), re.I)   # LIVEFIX1 · same words as house-face-law.js THERAPY

def _names_early(role):
    fp2 = names_path()
    if not os.path.exists(fp2): return []
    return [l.rstrip("\n").split("\t", 1)[1].strip() for l in open(fp2, encoding="utf-8")
            if "\t" in l and not l.startswith("#") and l.split("\t", 1)[0].strip().lower() == role and l.split("\t", 1)[1].strip()]
_CP = "|".join(re.escape(n) for n in _names_early("coparent"))
# THEIRMOM1 on the box (PRIVFEED1): the co-parent's name never reaches any label; the client no longer carries it.
COPARENT_RULES = [(re.compile(rf"pickup at (?:{_CP})'s", re.I), "pickup at their mom's"), (re.compile(rf"\bto (?:{_CP})\b", re.I), "to their mom"),
                  (re.compile(rf"\b(?:{_CP})'s", re.I), "their mom's"), (re.compile(rf"\b(?:{_CP})\b", re.I), "their mom")] if _CP else []

# CALMA1 r3 (Alfred F1, Atlas 12/5 #1): a title the co-parent rules rewrite never reaches the month board (drop, never relabel).
_SCRUB_MOM = [rx for rx, rep_ in RULES if re.search(r"\bmom\b", rep_, re.I)]
def coparent_rewrote(t):
    t = fold(t)
    return any(rx.search(t) for rx, _ in COPARENT_RULES) or any(rx.search(t) for rx in _SCRUB_MOM)

# CALMA1 r3b (Alfred r3 #2/#4, Atlas ruling #1): one word list, used by Python and injected into the JS law.
# ACT = an activity a kid or Dad does (a titled activity row may carry a custody word in its description: Atlas #1).
# LOGI = a logistics move (pickup / drop-off): never relaxes custody, but counts as a known word for the raw light read.
ACT_SRC = (r"\b(?:school|specials?|practice|games?|scrimmage|tournament|tourney|basketball|soccer|baseball|softball|football|volleyball|"
           r"swim\w*|dive|diving|dance|ballet|gymnastics|karate|taekwondo|lessons?|tutor\w*|recital|concert|symphony|orchestra|band|choir|"
           r"rehearsal|camp|party|birthday|dinner|lunch|brunch|breakfast|date\s+night|movies?|cleaning|cleaners|church|haircut|club|scouts?|"
           r"meet|match|playdate|sleepover|field\s+trip|class|piano|guitar|violin|art|chess|robotics|track|tennis|golf|hockey|lacrosse|"
           r"wrestling|cheer|volunteer|testing|conferences?|tryouts?|bowling|skating|ski|trip|flight|zoo|museum|library)\b")   # r3e (Alfred r3c #3): carpool moved to LOGI
# r3e (Alfred r3c #3): rides, runs, buses and collecting / getting the kids are logistics (their description is read for custody)
LOGI_SRC = r"\b(?:pick\s*-?\s*ups?|drop\s*-?\s*offs?|errands?|chain\s+step|carpool\w*|rides?|run|bus|collect\w*|get\s+(?:the\s+)?kids)\b"
_ACT, _LOGI = re.compile(ACT_SRC, re.I), re.compile(LOGI_SRC, re.I)
def _light(t):
    """r3b default-deny: the raw law reads only title + location when the title names a known activity or logistics move
    (ACT / LOGI). Anything else (a nickname, one unknown token, a bare name, "Ainsley w/ Dad 4:00") reads the WHOLE raw row,
    strict. Place and school names stay unknown words on purpose (they never live in git), so "Hayes + Harris · <school> pickup"
    is light on its pickup word, not on its place."""
    return bool(_ACT.search(fold(t)) or _LOGI.search(fold(t)))

_MONEY_RAW = re.compile(r"\$\s*\d|\b\d+\s*dollars?\b|\b(?:venmo|zelle|paypal|cash\s*app)\b", re.I)

def allow_labels(pairs):
    """CALMA1 r2 (Alfred F1): the page's own law decides every label. For each real event (every string field, recursively):
    house-event-display.js summarize(ev,'shared') null -> drop; HouseFaceLaw.isCustody on any field -> drop; the boy+health and
    therapy/custody word checks run on every field, not just the title; the label is moneyFree(title) (or 'Appointment' when the
    page would show it that way); a label left empty or time-only drops. Any node failure -> every label '' (fail closed)."""
    import subprocess
    from pathlib import Path
    if not pairs:
        return []
    root = Path(__file__).resolve().parents[1]
    payload = json.dumps([{"event": p[0], "summary": p[1], "strict": bool(p[2]) if len(p) > 2 else False} for p in pairs])
    script = r"""
import fs from 'node:fs'; import vm from 'node:vm'; import { pathToFileURL } from 'node:url';
const { privateNames } = await import(pathToFileURL(process.cwd() + '/scripts/private-dir.mjs').href);
const body = JSON.parse(fs.readFileSync(0, 'utf8'));
const ctx = { Intl, Date, decodeURIComponent, WeakSet, document: { readyState: 'complete', write(){}, documentElement: { getAttribute(){return null}, setAttribute(){} } } };
ctx.window = ctx; vm.createContext(ctx);
ctx.WARDOS_PRIVATE_NAMES = privateNames();
vm.runInContext(fs.readFileSync('house-face-law.js', 'utf8'), ctx);
vm.runInContext(fs.readFileSync('house-event-display.js', 'utf8'), ctx);
const HED = ctx.HouseEventDisplay, HFL = ctx.HouseFaceLaw;
if (!HED || typeof HED.summarize !== 'function' || !HFL || typeof HFL.isCustody !== 'function' || typeof HFL.moneyFree !== 'function' || typeof HFL.servicesCut !== 'function') throw new Error('law not loaded');   /* WALLFIX1 · servicesCut is required (fail closed) */
const strs = (o, out = []) => { if (typeof o === 'string') out.push(o); else if (Array.isArray(o)) o.forEach((x) => strs(x, out)); else if (o && typeof o === 'object') for (const k of Object.keys(o)) strs(o[k], out); return out; };
const ZW = /[\u00ad\u034f\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g;
const LOOK = { '\u0430': 'a', '\u0435': 'e', '\u043e': 'o', '\u0440': 'p', '\u0441': 'c', '\u0443': 'y', '\u0445': 'x', '\u0456': 'i', '\u0458': 'j', '\u0455': 's', '\u0501': 'd', '\u04bb': 'h', '\u04cf': 'l', '\u043a': 'k', '\u043c': 'm', '\u0442': 't', '\u0432': 'b', '\u043d': 'h',
  '\u0410': 'A', '\u0412': 'B', '\u0415': 'E', '\u041a': 'K', '\u041c': 'M', '\u041d': 'H', '\u041e': 'O', '\u0420': 'P', '\u0421': 'C', '\u0422': 'T', '\u0425': 'X', '\u0405': 'S', '\u0406': 'I', '\u0408': 'J',
  '\u03b1': 'a', '\u03bf': 'o', '\u03c1': 'p', '\u03bd': 'v', '\u03b9': 'i', '\u03ba': 'k', '\u03c4': 't', '\u03c5': 'u', '\u03b5': 'e',
  '\u0391': 'A', '\u0392': 'B', '\u0395': 'E', '\u0396': 'Z', '\u0397': 'H', '\u0399': 'I', '\u039a': 'K', '\u039c': 'M', '\u039d': 'N', '\u039f': 'O', '\u03a1': 'P', '\u03a4': 'T', '\u03a5': 'Y', '\u03a7': 'X' };
/* CALMA1 r3 (Alfred F1b): every string is folded before any regex sees it (NFKD, zero-width and combining marks out, look-alikes to Latin) */
/* CALMA1 r3l (Alfred r3k2 #1): every Unicode decimal digit (Nd: Arabic-Indic, Persian, Devanagari, Bengali ...) becomes its ASCII digit before any
   regex runs, so '\u0665\u0660\u0664' is 504 to every rule. Nd digits always sit in runs of ten from 0, so the value is the offset from the run start. */
const ndA = (c) => { if (c >= '0' && c <= '9') return c; const cp = c.codePointAt(0); let z = cp; while (z > 0 && /\p{Nd}/u.test(String.fromCodePoint(z - 1))) z--; return String((cp - z) % 10); };
const fold = (x) => String(x == null ? '' : x).normalize('NFKD').replace(/\p{Mn}/gu, '').replace(ZW, '').replace(/\p{Nd}/gu, ndA).replace(/[\u0370-\u03ff\u0400-\u04ff]/g, (c) => LOOK[c] || c);
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CPN = ((ctx.WARDOS_PRIVATE_NAMES || {}).coparent || []).map((n) => fold(n).trim()).filter(Boolean).map(esc);
const BOY = /\b(?:hayes|harris)\b/i;
/* CALMA1 r3b: the activity list is Python's ACT_SRC, injected (one list) */
const ACT = new RegExp(__ACT_SRC__, 'i');
const LOGI_JS = new RegExp(__LOGI_SRC__, 'i');   /* r3c: Python's LOGI_SRC, injected (one list) */
const HEALTH = /\b(?:dentist\w*|dental|doctors?|drs?|pediatric\w*|therap\w*|counsel\w*|psychiatr\w*|psycholog\w*|custody|legal|attorney|court|checkup|ortho\w*|clinic|telehealth|appt|appointment)\b/i;
const HARD = /\b(?:therap\w*|psychiatr\w*|psycholog\w*|counsel\w*|custody)\b/i;
/* Alfred F1: health stems on any row (any kid, Dad, or a location/description), custody phrases the law misses, money words */
const HEALTH_ANY = /\b(?:dermatolog\w*|specialist|allergist|optometr\w*|ophthalmolog\w*|audiolog\w*|cardiolog\w*|neurolog\w*|urgent\s*care|pediatric\w*|dentist\w*|dentistry|dental|orthodont\w*|ortho|checkup|check-up|physical\s+exam|clinic|telehealth|doctors?|dds|md|pediatrician|surg\w*|ob\s*\/?\s*gyn\w*|gyn\w*|braces|tonsil\w*|adenoid\w*|stitches|sutures?|sleep\s+study|acne|vision\s+(?:screen\w*|test\w*|check\w*)|hearing\s+(?:screen\w*|test\w*)|eye\s+exam|mri|ct\s+scan|cat\s+scan|x-?rays?|ultrasound|colonoscop\w*|endoscop\w*|biops\w*|blood\s*work|bloodwork|blood\s+draw|labs?\s+work|lab\s+draw|mammogra\w*|vaccin\w*|immuniz\w*|flu\s+shot|allerg\w*|asthma|inhaler|physicals?(?!\s+ed)|hospitals?|er\s+visit|infusion|chiropract\w*|podiatr\w*|endocrin\w*|gastroenterolog\w*|oncolog\w*|radiolog\w*|dermatolog\w*|urolog\w*|nephrolog\w*|rheumatolog\w*|pulmonolog\w*|ophthalm\w*|lasik|cavit\w*|filling|root\s+canal|crown\s+prep|extraction|wisdom\s+teeth|retainer|aligners?|invisalign|speech\s+(?:eval\w*|session)|occupational|gad\s*-?\s*7|phq\s*-?\s*9|iep|504\s+plan|safety\s+plan|ear\s+infection|strep|booster(?!\s+club)|lice|concussion|broken\s+(?:arm|leg|wrist|ankle|bone|finger|toe|nose|collarbone)|rehab\w*|eczema|pink\s*eye|tubes|growth\s+hormone|epi\s*-?\s*pens?|migraines?|flu|pap(?:\s+smear)?|vasectom\w*|pcos|iud|adhd|mental\s+health|behaviou?ral\s+health|(?:drs?|doctor)\.?\s+[a-z]\w*|dbt|cbt|ocd|lpc|lcsw|depress\w*|autis\w*|dyslex\w*|psych\w*|neuropsych\w*|peds|panic|self[\s-]*harm\w*|trauma\w*|bed[\s-]*wetting|meds?|medications?|birth\s+control|eating\s+disorders?|grief|rx|pharmac\w*|prescriptions?|cvs|feeding|sleep\s+class\w*|wellness)\b/i;   /* r3c (Alfred r3b #1): mental-health, pharmacy and med stems in any field, titles included */
const HEALTH_CS = /\b(?:ENT|OT|PT|OB|ER|EKG|ECG|EEG|ADHD|ADD|IEP\s+eval)\b/;   /* r3e: 504 moved to R504 (one rule, every path) */   /* r3c (Alfred r3b #3): 504 only as "504 plan/meeting" (a bare 504 is a flight, seat or code); RAWX keeps \b504\b on the strict read. ADD stays case-sensitive so "add" passes */   /* short clinic codes, case-sensitive so "at", "pt" and "er" in plain words pass */
const CUST = [/\bparenting\s+time\b/i, /\bGAL\b/, /\bguardian\s+ad\s+litem\b/i, /\bswap\s+(?:weekend|week|days?)\b/i, /\b(?:custody|kids?|boys)\s+exchange\b/i,
  /\bexchange\s+(?:at|@|\d)/i, /\bvisitation\b/i, /\bw\/\s*(?:their\s+)?mom\b/i, /\b(?:at|to)\s+(?:their\s+)?mom'?s\b/i, /\bwith\s+(?:their\s+)?mom\b/i, /\b(?:their\s+)?mom(?:'?s)?\s+(?:weekend|week|house|night|time)\b/i];
/* Google bookkeeping keys (ids, links, stamps) carry no words a person wrote; base64 ids would trip short stems like md */
const TECH = new Set(['summary', 'id', 'iCalUID', 'etag', 'htmlLink', 'kind', 'sequence', 'created', 'updated', 'start', 'end', 'recurringEventId', 'originalStartTime', 'colorId', 'eventType', 'status', 'transparency', 'visibility', 'reminders', 'recurrence']);
/* a street address ending in Dr (house number first, up to 4 words, then Dr) is Drive, not a doctor; "Dr Lee" with no house number stays a doctor (DRTITLE1 P3 #1) */
/* CALMA1 r3 (Alfred F5): the house number is not a clock time (no ':' or digit before it), and Dr ends the field or comes before a comma, period, digit or state code */
const addrDr = (f) => f.replace(/(?<![:\d.])(\b\d{1,6}\s+(?:[A-Za-z][A-Za-z0-9.'\u2019-]*\s+){1,4}?)Drs?\b\.?(?=\s*$|\s*[,.]|\s+\d|\s+[A-Z]{2}\b)/g, '$1Drive');
/* CALMA1 r3 (Alfred F1d/F2c, Atlas #1/#2): "at (their) mom's" is NOT a week marker (it is a hand-off place); "kids with <the named co-parent>" is */
const WEEKTAG = new RegExp("\\b(?:the )?(?:kids|boys) (?:are )?(?:with (?:dad|dan|you|(?:their )?mom" + CPN.map((n) => "|" + n).join("") + ")|at (?:dad|dan)(?:['\u2019]?s)?)\\b|\\b(?:dad|dan|mom|their mom)(?:['\u2019]?s)? weeks?\\b|\\b(?:home|away) week\\b", "gi");
/* CALMA1 r3 (Alfred F1a): a TITLE that names mom or the co-parent as a party drops, whatever the verb ("Boys back to their mom", "Mom has the boys") */
const MOM_TITLE = new RegExp("\\b(?:mom|moms|mommy|mother|momma)\\b" + CPN.map((n) => "|\\b" + n + "\\b").join(""), "i");
/* CALMA1 r3b (Alfred r3 #3): custody words read case-blind and punctuation-blind: lower case, dots / dashes / underscores to spaces,
   spaced single letters joined ("G.A.L." and "G A L" read "gal") */
const cf = (x) => String(x).toLowerCase().replace(/[.\-\u2010-\u2015_]+/g, ' ').replace(/\b([a-z]) (?=[a-z]\b)/g, '$1').replace(/\s+/g, ' ');
const CPX = CPN.map((n) => cf(n.replace(/\\/g, ''))).filter(Boolean).map(esc);
const CUST2 = [/\bgal\b/, /\bguardian ad litem\b/, /\bparenting (?:time|plan|class)\b/, /\bco ?parent\w*/, /\bex ?(?:wife|husband|spouse)\b/,
  /\bex (?:has|have|picks?|drops?|gets?|takes?)\b/, /\b(?:mom|mama|momma|mommy|mum|mother) (?:picks?|drops?|has|gets?|takes?)\b/, /\bother parent\b/,
  /(?:^|[^a-z'])[a-ce-z] picks? up (?:the )?(?:boys|kids)\b/, /\bswitch (?:weekend|week|days?)\b/, /\bmediat(?:or|ion)\w*/,
  /\bdrop (?:off )?(?:the )?(?:boys|kids) at (?:\d|their\b|mom\b)/, /\b(?:boys|kids) (?:go|goes|going|went) back\b/, /\bback to (?:their )?mom\b/,
  /\b(?:at|to|with) (?:their )?mom(?:'?s)?\b/, /\bcourthouse\b/, /\blaw offices?\b/]
  .concat(CPX.length ? [new RegExp("\\b(?:to|at|with|from|by) (?:" + CPX.join("|") + ")(?:'?s)?\\b")] : []);
const custodyIn = (fs) => fs.some((f) => { const c = cf(f); return CUST.some((rx) => rx.test(f)) || CUST2.some((rx) => rx.test(c)) || HFL.isCustody(f); });
/* CALMA1 r3b (Alfred r3 #2b): on the raw strict read (a title with no word of its own), a description naming a session, intake,
   provider or a screening drops the row too (the scrub may have washed the clinic name out of the built row) */
/* CALMA1 r3e (Alfred r3c #2): ONE 504 rule on every path (light and strict): 504 beside plan / meeting / mtg / review / team /
   accommodation / eval / IEP / section, glued forms too ("504plan"). A bare 504 (a house number, seat, order or dial-in) is not health. */
const R504 = /\b504\s*-?\s*(?:plans?|meetings?|mtgs?|reviews?|teams?|accom\w*|eval\w*|iep)\b|\b(?:plans?|meetings?|mtgs?|reviews?|teams?|accom\w*|eval\w*|iep|section|sec\.?)\s*-?\s*504\b|\b(?:s|sec)[\s.\-\/:()\[\]{}\u2010-\u2015\u2212]*504\b|§\s*504|\b(?:ainsley|hayes|harris|kids?|boys?)(?:['’]s)?[\s.,\-\/:#()\[\]{}\u2010-\u2015\u2212]*504\b|\b504[\s.,\-\/:#()\[\]{}\u2010-\u2015\u2212]*(?:ainsley|hayes|harris|kids?|boys?)\b/i;   /* r3f (Alfred r3e #3): "504 accomm." and the short "accom" forms, both orders. r3h (Alfred r3g #1): S-504, S.504, S. 504, S/504, sec/504 and §504 too (s is a joiner word, so the list never stops them). r3h (Atlas 12:50 AM policy): a kid word right beside 504 ("Hayes 504", "Harris's 504", "504 Ainsley", "kids 504") is a hard line too; Suite / Flight / Seat 504 and a number-first place ("504 Main") stay controls. r3i (Alfred r3h #1/#2): parentheses, colon, en/em dash and the other dash forms join a kid word or s/sec to 504 ("Harris (504)", "Hayes S—504", "Hayes S:504"); fullwidth digits and zero-width marks are already folded out before R504 runs. r3j (Alfred r3i #1/#2, Atlas "504 on every row, kid-named or not"): a standalone 504 drops too, except right after flight / suite / ste / seat / room / rm / bus / unit / apt / gate / order / code / confirmation / confirm / ref / booking / pin or "#", or as a number-first place ("504 Main," or a street-suffixed one); [] and {} join the kid and s classes. r3k (Alfred r3j #1/#2): the r3j standalone arm moved out of R504 into r504Bad below (inverted); a comma joins the kid class too */
/* CALMA1 r3k2 (Atlas 3:05 AM ruling, Alfred 3:06): FLAT standalone rule. Any row with a standalone 504 in ANY field
   (title, description, location, every other string field; folded) drops. No flight / gate / unit / order / address or other
   exceptions. Real-pull cost 0 rows. (Replaces the r3k inverted rule, which was never gated.) */
const R504_SA = /\b504\b/;
/* CALMA1 r3l (Alfred r3k2 #2): a spaced or dotted 504 ('5 0 4', '5.0.4', '5-0-4', '50 4', '5 04') is a standalone 504 too. Bounded by no letter or digit
   on either side; the unspaced form stays with R504_SA, so 504A / 5041 / 1504 still show.
   r3m (Alfred r3l #1): the separator is ANY one non-letter, non-digit char except ':' (en/em dash, slash, NBSP, thin space ...), so 5:04 still shows. */
const R504_SP = /(?<![\p{L}\p{N}])(?:5[^\p{L}\p{N}:]{1,3}0[^\p{L}\p{N}:]{0,3}4|50[^\p{L}\p{N}:]{1,3}4)(?![\p{L}\p{N}])/u;   /* r3n (Alfred r3m #1): one to three separator chars per gap, so '5 / 0 / 4' and '5--0-4' drop; a colon still breaks it (5:04, '5 : 04' show) */
const r504Bad = (fs) => fs.some((f) => R504_SA.test(f) || R504_SP.test(f));
const RAWX = /\b(?:anxiety|sessions?|intake|mental|behaviou?ral|providers?|gad|phq|iep|evaluations?|assessments?|screenings?)\b/i;
const MONEY = /\$\s*\d|\b\d+\s*dollars?\b|\b(?:venmo|zelle|paypal|cash\s*app)\b/i;
const TUTOR_RE = /^\s*Ainsley\s*(?:[\u2014\u2013\u00b7:-]\s*)?(?:[A-Z][a-z]+\s+)?(?:math\s+)?tutoring\s*$/;
const out = body.map((row) => {
  /* WALLFIX1 #5 (Atlas 12:11, Alfred 12:22) · the services aside is cut before any label is built (the school-day fact stays);
     the phrase in the main title drops the row. Same law as the glass and the kids-week generator (house-face-law.js servicesCut). */
  const s = HFL.servicesCut(fold(row.summary || ''));
  if (s == null) return '';
  /* page shape: Google start/end objects become startIso/endIso strings (the page never sees the objects); every other real field stays */
  const raw = row.event || {}; const st = raw.start, en = raw.end;
  const iso = (x) => (x && typeof x === 'object') ? String(x.dateTime || x.date || '') : (typeof x === 'string' ? x : '');
  /* page shape = the feed shape the page summarizes (id, title, place, times); every raw field still goes through the backstops below */
  const loc = addrDr(fold(raw.location || ''));
  const ev = { id: String(raw.id || ''), status: String(raw.status || ''), summary: s, title: s, what: s, location: loc,
    startIso: iso(st), endIso: iso(en), allDay: !!(st && typeof st === 'object' && st.date && !st.dateTime) };
  const rawTitle = HFL.servicesCut(fold(raw.summary || ''));
  if (rawTitle == null) return '';   /* the unscrubbed title is checked too: a scrub must never turn a custody row into a fragment */
  const titles = [s, rawTitle];
  /* TUTORFIX1 (Atlas Dec 23, Dan's Dec 5 ruling) · Ainsley's own weekly tutoring stays on Month. Exact title shape only; every other
     check below still runs, and the word list still has to admit each word of the title. */
  const TUTOR = titles.every((t) => TUTOR_RE.test(t));
  const others = strs(Object.fromEntries(Object.entries(raw).filter(([k]) => !TECH.has(k)))).map(fold).map(addrDr);   /* description, location, organizer, conferenceData ... every other raw string */
  /* Dan's own week markers in a description ("kids with Dan", "mom's week") say whose week it is, not that the row is a hand-off; they are cut from non-title fields before the custody checks only */
  const othersCust = others.map((f) => f.replace(WEEKTAG, ' '));
  const fields = titles.concat(others);
  const all = fields.join(' \n ');
  /* CALMA1 r3 (Alfred F2b, Atlas #2): boy + health reads only what the wall shows (title, location); health stems read every field */
  const shown = titles.concat([loc]).join(' \n ');
  if (BOY.test(shown) && HEALTH.test(shown)) return '';
  if (HARD.test(all) || HEALTH_ANY.test(all) || HEALTH_CS.test(all) || R504.test(all) || r504Bad(fields)) return '';
  if (titles.some((t) => MOM_TITLE.test(t))) return '';
  /* TUTORFIX1 · the tutoring event's own notes say "session"; that one word is not read for that one title */
  if (row.strict && RAWX.test(TUTOR ? all.replace(/\bsessions?\b/gi, ' ') : all)) return '';
  if (custodyIn(titles)) return '';
  /* CALMA1 r3b (Atlas ruling #1): a titled ACTIVITY row (practice, game, school specials ...) whose custody word sits only in its
     description shows; its title and location are still read. Any other row reads every field for custody. */
  const act = ACT.test(s) && ACT.test(rawTitle) && !LOGI_JS.test(s);   /* r3c (Alfred r3b #2): "<activity> pickup / drop-off" is logistics, so its description is read for custody */
  if (custodyIn(act ? [loc] : othersCust)) return '';
  /* CALMA1 r3 (Alfred F2a, Atlas #2): money only in the raw title or location drops the row (the label never carries the description) */
  const moneyF = titles.concat([fold(raw.location || '')]);
  if (MONEY.test(moneyF.join(' \n ')) || moneyF.some((f) => HFL.moneyFree(f) !== f)) return '';   /* money rows drop whole, never a stripped "Pay rent" */
  /* TUTORFIX1 · the page law reads "tutoring" as an appointment, so this one title skips that read; the locked health and custody words still apply */
  /* SMALLFIX1 · TUTORFEED1 r2 follow-up (Alfred DA): drop a tutoring row whose title or notes say cancelled / canceled,
     even when the calendar leaves the event confirmed. */
  if (TUTOR && /\bcancel+ed\b/i.test(all)) return '';
  if (TUTOR && typeof HED.lockedHide === 'function' && !HED.lockedHide(ev, 'shared') && !HFL.isCustody(s)) return s.replace(/\s{2,}/g, ' ').trim();
  const r = HED.summarize(ev, 'shared'), r0 = HED.summarize(Object.assign({}, ev, { summary: rawTitle, title: rawTitle, what: rawTitle }), 'shared');
  if (!r || typeof r.title !== 'string' || !r.title.trim() || !r0) return '';
  let lab = r.title === 'Appointment' ? 'Appointment' : s;
  lab = lab.replace(/\s{2,}/g, ' ').trim();
  if (!lab || HFL.isCustody(lab)) return '';   /* time-only labels: the narrow Python backstop after DRESS drops them */
  return lab;
});
process.stdout.write(JSON.stringify(out));
""".replace("__ACT_SRC__", json.dumps(ACT_SRC)).replace("__LOGI_SRC__", json.dumps(LOGI_SRC))
    try:
        proc = subprocess.run(["node", "--input-type=module", "-e", script], input=payload, text=True, capture_output=True, cwd=str(root),
                              timeout=float(os.environ.get("CAL_LAW_TIMEOUT") or 60))   # CALMA1 r3: the env knob exists only so tests can hit the timeout path
    except Exception as exc:   # node missing, timeout: every label dropped (fail closed); the wrapper's no-rows guard keeps last-good
        sys.stderr.write(f"WARN cal-months: page law could not run ({type(exc).__name__}), every label dropped (fail closed)\n")
        return [""] * len(pairs)
    if proc.returncode != 0:
        sys.stderr.write("WARN cal-months: page law failed in node, every label dropped (fail closed)\n")
        return [""] * len(pairs)
    try:
        out = json.loads(proc.stdout or "[]")
    except Exception:
        return [""] * len(pairs)
    if not isinstance(out, list) or len(out) != len(pairs):
        return [""] * len(pairs)
    return [str(x or "") for x in out]

def scrub(s):
    for rx, rep in RULES + COPARENT_RULES: s = rx.sub(rep, s)
    return re.sub(r"\s{2,}", " ", s).strip()

# APPT1 (Dan, Dec 6 2026 4:51 PM via Atlas) · twin of scripts/private-dir.mjs apptNeutral(): Ainsley's timed therapy-titled rows
# become a bare neutral "Ainsley · appt" event (id, status, start, end, title, show marker); every other field is dropped.
APPT_TITLE = "Ainsley \u00b7 appt"
APPT_FORMS = re.compile(r"\b(?:gad|phq|forms?|questionnaires?|intake|portal|paperwork)\b", re.I)
# APPT1 r2 (Alfred 5:29 #1-#3) · one therapy-only selector, byte-for-byte the same list in private-dir.mjs APPT_THERAPY_WORDS
# (privacy-block lines first, then these five), read on the cal-months fold. A doctor / OT / dentist / "appointment" row is NOT it.
APPT_THERAPY_WORDS = [r"therap", r"counsel", r"\bpsycholog", r"\bpsychiatr", r"\banxiety\b"]
APPT_THERAPY = re.compile("|".join(_bx + APPT_THERAPY_WORDS), re.I)
# boy test on the fold plus a digit/symbol look-alike map, letters only: a look-alike or "H4 yes" spelling is still a boy.
_APPT_LEET = str.maketrans("4@31!05$7", "aaeiiosst")
# APPT1 r2b (Alfred 6:19 #1) · enclosed letters NFKD leaves alone, same map as private-dir.mjs apptEnc: regional indicators
# (U+1F1E6-1F1FF) to a-z, negative circled (U+1F150-1F169) and negative squared (U+1F170-1F189) capitals to a-z.
def _appt_enc(s):
    o = []
    for c in s:
        p = ord(c)
        if 0x1F1E6 <= p <= 0x1F1FF: o.append(chr(97 + p - 0x1F1E6))
        elif 0x1F150 <= p <= 0x1F169: o.append(chr(97 + p - 0x1F150))
        elif 0x1F170 <= p <= 0x1F189: o.append(chr(97 + p - 0x1F170))
        else: o.append(c)
    return "".join(o)
# fail closed on the whole class: after the fold and the map, any enclosed form (U+1F100-1F1FF, U+2460-24FF) or any letter
# outside a-z means the name cannot be read, so the row is treated as a boy row (never the neutral row)
def _appt_unread(f):
    for c in f:
        p = ord(c)
        if 0x1F100 <= p <= 0x1F1FF or 0x2460 <= p <= 0x24FF: return True
        if unicodedata.category(c).startswith("L") and not ("a" <= c <= "z"): return True
    return False
def appt_boy(t):
    f = _appt_enc(fold(t)).lower()
    if _appt_unread(f): return True   # APPT1 r2b · fail closed
    return bool(re.search(r"hayes|harris", re.sub(r"[^a-z]", "", f.translate(_APPT_LEET))))
_APPT_SRC_KEYS = ("apptNeutral", "wardosShow")
def appt_in(x):
    """Ingest (APPT1 r2, Alfred 5:29 #3): a SOURCE row carrying a generated marker key is dropped (no real dump row carries one), so
    the Month label exemption and the flag-raw pass (both key on apptNeutral) see only rows appt_neutral built. A typed neutral title
    without markers gets no exemption and meets the Month law as any kid row does. Returns None for a dropped row."""
    if not isinstance(x, dict): return x
    if any(k in x for k in _APPT_SRC_KEYS): return None
    # APPT1 r2b (Alfred 6:19 #3) · the boy+therapy ingest drop lives in JS apptIn only: here the Month Rule B law already drops every
    # boy-named row, so a Python twin could never go red (same call as r2's typed-neutral-title clause)
    return appt_neutral(x)
def appt_neutral(x):
    if not isinstance(x, dict): return x
    t = x.get("summary") if isinstance(x.get("summary"), str) else (x.get("title") if isinstance(x.get("title"), str) else "")
    f = fold(t)
    if not re.search(r"\bainsley\b", f, re.I): return x
    if appt_boy(t): return x
    if isinstance(x.get("title"), str) and appt_boy(x["title"]): return x
    if isinstance(x.get("summary"), str) and appt_boy(x["summary"]): return x
    if not APPT_THERAPY.search(f): return x
    if APPT_FORMS.search(f) or external_drop(f): return x
    if x.get("status") in ("cancelled", "canceled"): return x
    s, e = x.get("start"), x.get("end")
    if isinstance(s, dict):
        if not isinstance(s.get("dateTime"), str) or "date" in s or not isinstance(e, dict) or not isinstance(e.get("dateTime"), str): return x
        out = {"id": x.get("id"), "status": x.get("status") or "confirmed", "start": {"dateTime": s["dateTime"]}, "end": {"dateTime": e["dateTime"]}}
    else:
        st, et = x.get("start_time"), x.get("end_time")
        if not isinstance(st, str) or not isinstance(et, str) or "T" not in st or x.get("all_day"): return x
        out = {"event_id": x.get("event_id"), "id": x.get("id") or x.get("event_id"), "status": x.get("status") or "confirmed", "start_time": st, "end_time": et}
    out.update({"summary": APPT_TITLE, "extendedProperties": {"private": {"wardos.show": "1"}}, "wardosShow": True, "apptNeutral": True})
    return out

_SHOWN = ("id", "status", "summary", "location", "start", "end", "recurringEventId", "eventType", "transparency")
_WITHDAN = re.compile(r"^Kids with Dan\b")   # the same test the main loop uses for withDan (Alfred r3 #1)
if out == "--flag-raw":
    # CALMA1 r3 (Alfred F1/F2a, Atlas #1/#2): run by the wrapper on the RAW wide pull, before its scrub. Writes the ids to drop:
    # money in the raw TITLE or LOCATION (the label never carries the description), a title the co-parent rules rewrite, or a row
    # the page law drops when it reads the UNSCRUBBED fields (a scrub must never wash a therapy / doctor / custody word out of a
    # description before the law reads it). The law failing here flags every row (fail closed).
    _raw, _dst = pages
    _d = json.load(open(_raw)); _ev = _d.get("events", _d.get("items")) if isinstance(_d, dict) else _d
    _ev = [e for e in (_ev or []) if isinstance(e, dict) and e.get("status") != "cancelled"]
    # CALMA1 r3b (Alfred r3 #1): Dan's own "Kids with Dan" week markers are never rows; they only set withDan. Never flag them.
    _ev = [e for e in _ev if not _WITHDAN.match(fold(e.get("summary") or ""))]
    _ev = [y for y in (appt_in(e) for e in _ev) if y is not None]   # APPT1 r2 · the raw read sees the same neutral row the month pass builds (nothing else of it).
    # The page law drops any kid + "appt" label by design (HEALTH); Dan's 12/6 ruling makes this one fixed label the exception, so a
    # neutral row (built only by appt_neutral: id, times, the fixed title, the marker) is not flagged by the law. Money and co-parent
    # checks still read it.
    # The raw law reads what the wall shows (title, location) unscrubbed. r3b default-deny: it reads only title + location
    # when every title word is a name / time / joiner / known activity or logistics word (_light: "Hayes + Harris · Lake
    # pickup"); every other row (a nickname, an unknown token, a bare name: "H 3:00", "Kiddo 3:00") is read WHOLE and
    # strict, so a scrub can never wash its therapy words out first.
    _law = allow_labels([({k: v for k, v in e.items() if k in _SHOWN}, fold(e.get("summary") or ""), False) if _light(e.get("summary") or "")
                         else (e, fold(e.get("summary") or ""), True) for e in _ev])
    _ids = [e.get("event_id") or e.get("id") for e, _lab in zip(_ev, _law) if (not _lab and e.get("apptNeutral") is not True) or
            any(_MONEY_RAW.search(fold(e.get(k) or "")) for k in ("summary", "location")) or coparent_rewrote(e.get("summary") or "")]
    json.dump([i for i in _ids if i], open(_dst, "w"))
    sys.exit(0)

if out == "--reclean-private" or (len(sys.argv) > 1 and sys.argv[1] == "--reclean-private"):
    # PRIVFEED1 · re-apply scrub to labels of the private cal-months in place (withDan/order untouched)
    tgt = priv_path("cal-months.json"); doc = json.load(open(tgt, encoding="utf-8")); n = 0
    for day in doc.get("days", {}).values():
        for it in day.get("items", []):
            l = external_filter(clean_text(scrub(it.get("l", ""))))   # EXTFILTER1: None = row filtered out
            n += l != it.get("l"); it["l"] = l
        day["items"] = [it for it in day.get("items", []) if it.get("l") and not DRESS.search(it["l"]) and not BLOCK.search(it["l"])]   # LIVEFIX1
    json.dump(doc, open(tgt, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"cal-months --reclean-private: {n} labels changed"); sys.exit(0)

def norm(x):
    s = x.get("start"); e = x.get("end")
    if isinstance(s, dict):  # Google API shape
        allday = "date" in s
        return x.get("id"), x.get("summary", ""), s.get("dateTime") or s.get("date"), e.get("dateTime") or e.get("date"), allday
    return x.get("event_id"), x.get("summary", ""), x["start_time"], x["end_time"], bool(x.get("all_day")) or "T" not in x["start_time"]

ev = {}
for p in pages:
    d = json.load(open(p))
    items = d.get("events") or d.get("items") or [] if isinstance(d, dict) else d
    for x in items:
        if x.get("status") == "cancelled": continue
        x = appt_in(x)   # APPT1 r2
        if x is None: continue
        i, summ, s, e, allday = norm(x)
        summ = fold(summ)
        if coparent_rewrote(summ): continue   # CALMA1 r3 (Atlas #1): never relabel a co-parent row, drop it
        ev[i] = (x, summ, s, e, allday)
# CALMA1 r2 (Alfred F1): money rows are flagged by id on the RAW wide pull before the scrub strips the amount, and drop whole here
# (never a stripped "Pay rent"). The flag file is set by the wrapper; set but unreadable = fail (the wrapper keeps last-good).
_DROP_P = os.environ.get("CAL_DROP_IDS")
if _DROP_P:
    try: _DROP = set(json.load(open(_DROP_P)))
    except Exception: sys.exit("cal-months: CAL_DROP_IDS unreadable, refusing to build")
    for _i in list(ev):
        if _i in _DROP: del ev[_i]

SKIP = re.compile(r"^(atlas:|get\b|buy\b|backup\b|free\b|kids — pack)", re.I)
def _names(role):
    fp = names_path()
    if not os.path.exists(fp): return []
    return [l.rstrip("\n").split("\t", 1)[1] for l in open(fp, encoding="utf-8")
            if "\t" in l and not l.startswith("#") and l.split("\t", 1)[0].strip().lower() == role]
DAN_KEEP = re.compile("|".join([r"✈", r"\bWN\d", r"#[A-Z0-9]{6}", r"DRIVE", r"Nashville"] + [re.escape(n.strip()) for n in _names("partner") if n.strip()]), re.I)
FLIGHT = re.compile(r"✈|\bWN\d|#[A-Z0-9]{6}|DRIVE\b", re.I)
LOW = re.compile(r"specials|drop-off|pickup|spirit day", re.I)
HAS_TIME = re.compile(r"\b\d{1,2}:\d{2}")

# EXTNAMES1 · private-names.tsv role "external" names people outside the household (never in git). A kid's first name
# followed by one of them is not our kid. ONLY "external" is filtered, plus the old key "otherfamily" during the
# transition (a later commit drops it). partner, coparent, household, school and every other role are never filtered.
# An unknown role gets one count-only warning and stays unfiltered. No external rows at all (and none under the old key)
# = a config error: one count-only warning.
def _all_roles():
    fp = names_path()
    if not os.path.exists(fp): return {}
    out = {}
    for l in open(fp, encoding="utf-8"):
        if "\t" in l and not l.startswith("#"):
            r, n = l.rstrip("\n").split("\t", 1)
            if n.strip(): out.setdefault(r.strip().lower(), []).append(n.strip())
    return out
_ROLES = _all_roles()
_EXT_ROLES = EXT_ROLES   # shared constant (scripts/ext_roles.py)
_KNOWN_ROLES = set(_EXT_ROLES) | {"partner", "coparent", "household", "school"}
_EXT = [re.escape(n) for r in _EXT_ROLES for n in _ROLES.get(r, [])]
_UNKNOWN = sum(1 for r in _ROLES if r not in _KNOWN_ROLES)
if _UNKNOWN: sys.stderr.write(f"WARN private-names: {_UNKNOWN} unknown role(s), not filtered\n")
if not _EXT: sys.stderr.write("WARN private-names: role external has 0 entries (config error)\n")
_EXT_KID = re.compile(r"\b(?:Ainsley|Hayes|Harris)\s+(?:" + "|".join(_EXT) + r")\b", re.I) if _EXT else None
def kid(summ):
    s = _EXT_KID.sub("", summ) if _EXT_KID else summ
    s = re.sub(r"\b(?!Ward\b)[A-Z][a-z]+ Kids\b", "", s)
    names = [k for k, rx in (("ain", r"\bAinsley\b"), ("hay", r"\bHayes\b"), ("har", r"\bHarris\b")) if re.search(rx, s)]
    if len(names) > 1 or re.match(r"^(Kids|Ward Kids)\b", s): return "shr"
    return names[0] if names else None

# WALLERRAND1 r2 · IL-150 (Alfred r1 D3): the month board takes the same errand veto as calendar-refresh.mjs kidRideTarget.
# A "Pick up …" / "Drop …" title is a kid ride only when it names a kid (Ainsley / Hayes / Harris), a group word or nickname
# (kiddos, kids, the boys, boys), a standalone capital initial (A, H, A + H) or a kid place after at / from / to (school,
# practice, the private school names, never in git). An order / gift / present / donation pickup is never a ride (checked
# first, IL-148); another family's kid and a kid name after "the" (a business name) are stripped first. Not a ride = dropped.
_RIDE_LEAD = re.compile(r"^\s*(?:Pick\s*-?\s*up|Drop(?:\s*-?\s*off)?)\b", re.I)
_RIDE_VETO = re.compile(r"\border\b|#\d|\bgift|\bpresent|\bdonation", re.I)
_RIDE_WHO = re.compile(r"\b(?:ainsley|hayes|harris|kiddos|kids|the boys|boys)\b", re.I)
_RIDE_INIT = re.compile(r"(?:^|[\s(,+&])(?:A|H)(?=$|\s*(?:[+&),\u00b7]|and\b|at\b|from\b|to\b))")
_RIDE_THE = re.compile(r"\bthe\s+(?:ainsley|hayes|harris)\b", re.I)
_RIDE_PLACE = re.compile(r"\b(?:at|from|to)\s+(?:the\s+)?(?:" + "|".join(["school", "practice"] + [re.escape(n.strip()) for n in _names("school") if n.strip()]) + r")\b", re.I)
def kid_ride_target(summ):
    s = _RIDE_LEAD.sub(" ", fold(summ), count=1)
    if _RIDE_VETO.search(s): return False
    t = _RIDE_THE.sub(" ", _EXT_KID.sub(" ", s) if _EXT_KID else s)
    return bool(_RIDE_WHO.search(t) or _RIDE_INIT.search(t) or _RIDE_PLACE.search(t))
# CALFILTER1 · IL-160: a store-prefixed errand pickup ("Storeco grocery pickup (#10000001)", "Target order pickup") is a Dan errand too.
_STORE_PICKUP = re.compile(r"\bpick\s*-?\s*ups?\b", re.I)
_STORE_ERRAND = re.compile(r"\b(?:grocer(?:y|ies)|orders?|pharmacy|rx|prescriptions?|drive[\s-]*up|curbside|store|delivery|prints?|ornaments?|engrav(?:er|ers|ing)|gifts?|presents?|dry[\s-]*clean(?:ing|ers?)?|packages?|parcels?|ups|fedex|usps|target|walmart|costco|sam'?s club|best buy|micro center|home depot|lowe'?s|menards|kohl'?s|macy'?s|nordstrom|old navy|dollar (?:general|tree)|aldi|trader joe'?s|whole foods|hobby lobby|michaels|gamestop|apple store|ulta|sephora|petco|petsmart|office depot|staples|fedex office|ups store|post office)\b", re.I)
_PICKUP_KEEP = re.compile(r"\b(?:ainsley|ains|hayes|harris|kiddos?|kids?|boys|girls|school|weekday|dismissal|bus|carpool|car[\s-]?line|custody|mom(?:'s|\u2019s)?|(?:winter|spring|fall) break|practice|rehearsal|lessons?|tutoring|camp|swim|soccer|futsal|basketball|baseball|football|volleyball|wrestling|art club|choir|band)\b", re.I)
def _wall_terms(kind):
    p = os.environ.get("WARDOS_WALL_TERMS") or os.path.expanduser("~/.config/wardos/wall-private-terms.json")
    try: return [str(x) for x in json.load(open(p, encoding="utf-8")).get(kind, []) if str(x).strip()]
    except Exception: return []
_KEEP_WORDS = _wall_terms("keep_pickup") + [n.strip() for n in _names("school") if n.strip()]
_KEEP_EXTRA = re.compile(r"\b(?:" + "|".join(re.escape(w) for w in _KEEP_WORDS) + r")\b", re.I) if _KEEP_WORDS else None
def kid_pickup_words(t): return bool(_PICKUP_KEEP.search(t) or (_KEEP_EXTRA and _KEEP_EXTRA.search(t)))
_STORE_NAME = re.compile(r"\b(?:store|mart|market|depot|outlet|pharmacy|engrav(?:er|ers|ing)|cleaners|post office|ups|fedex|usps|target|walmart|costco|sam'?s club|best buy|micro center|home depot|lowe'?s|menards|kohl'?s|macy'?s|nordstrom|old navy|dollar (?:general|tree)|aldi|trader joe'?s|whole foods|hy[\s-]?vee|price chopper|cosentino'?s|walgreens|cvs|hobby lobby|michaels|gamestop|apple|ulta|sephora|petco|petsmart|office depot|staples|ikea|scheels|dick'?s)\b", re.I)
_DAN_LEAD = re.compile(r"^\s*(?:\u2708\ufe0f?\s*)?(?:SKIP\s*[\u2014\u2013:-]?\s*)?(?:Dan|Dad)\b", re.I)
_KID_FIRST = re.compile(r"^\s*(?:SKIP\s*[\u2014\u2013:-]?\s*)?(?:Ainsley|Hayes|Harris|Kids|Boys|Ward Kids)\b", re.I)
_ERRAND = re.compile(r"\berrands?\b", re.I)
_RUN = re.compile(r"\b(?:run|stops?|loop|trip|drop[\s-]*off|returns?)\b", re.I)
_ARROW = re.compile(r"\u2192|->|\u279c|=>")
def errand_private(summ):   # twin of scripts/wall-terms.mjs errandPrivate
    t = fold(summ); raw = str(summ or "")
    if _KID_FIRST.search(t): return False
    chain = bool(_STORE_NAME.search(t) or _ARROW.search(raw))
    if _ERRAND.search(t): return chain or bool(_DAN_LEAD.search(raw))
    return bool(_DAN_LEAD.search(raw) and _RUN.search(t) and chain)
_LEAD_PU_DROP = re.compile(r"^\s*(?:Pick\s*up|Drop)\b", re.I)
_DAN_LED_PICKUP = re.compile(r"^\s*(?:Dan|Dad)\b", re.I)   # CALFILTER1 r2 · IL-160
def store_prefixed_errand_pickup(summ):
    if errand_private(summ): return True
    t = fold(summ)
    if _LEAD_PU_DROP.search(t): return False
    m = _STORE_PICKUP.search(t)
    if not m or not re.search(r"[A-Za-z0-9]", t[:m.start()]): return False
    if kid_pickup_words(t): return False
    if kid_ride_target("Pick up " + t): return False
    # CALFILTER1 r2 · IL-160 (Alfred r1 FAIL D1): a Dan-led pickup is a Dan errand by default (see calendar-refresh.mjs).
    if _DAN_LED_PICKUP.search(t): return True
    return bool(_STORE_ERRAND.search(t) or _STORE_NAME.search(t))
def errand_pickup(summ):
    if store_prefixed_errand_pickup(summ): return True
    return bool(_RIDE_LEAD.match(fold(summ))) and not kid_ride_target(summ)

def time_only(l):   # CALMA1 r2: strip clock times and am/pm; no letter left = the label is only a time
    x = re.sub(r"\b\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?(?=\W|$)", "", l, flags=re.I)
    x = re.sub(r"\b[ap]\.?m\.?(?=\W|$)", "", x, flags=re.I)
    return not re.search(r"[A-Za-z]", x)
def hm(t):
    h = t.hour % 12 or 12
    return f"{h}:{t.minute:02d}"

# CALMA1 r3e (Alfred r3c #1, Atlas 7:16 PM "the word-list approach is dead"): a row naming a kid (Ainsley, Hayes, Harris, kid(s),
# boy(s)) shows only when EVERY word of its raw title and its label is admitted: an activity or logistics word (ACT / LOGI), a kid
# name, a joiner, a clock time or a bare number, or a word in the private admitted list (kid-title-vocab.txt in the private dir,
# seeded from the words of the rows the board already shows; place and school names never live in git). Any other word drops the
# row and goes into the private queue (kid-title-vocab-queue.txt) for Atlas to admit. No admitted list = every kid row drops.
# CALMA1 r3f (Alfred r3e #1, all-row default-deny): the word rule now runs on EVERY row, not only rows that name a kid. A kid can be
# pointed at in endless ways (a nickname, an initial, "my son", "twins") and a health row can name no kid at all, so the hard line
# must not hang on recognizing a kid. KIDNAMED is gone; the list file keeps its name (kid-title-vocab.txt) so installs don't churn.
_JOIN = {"ainsley", "hayes", "harris", "kid", "kids", "boy", "boys", "dad", "dan", "ward", "and", "the", "a", "to", "from", "at", "for",
         "of", "in", "on", "w", "with", "vs", "s", "am", "pm", "a", "p"}
_TIME = re.compile(r"\b\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m?\.?)?(?![\w])|\b\d+\b", re.I)
import hashlib as _hl
def _h16(w): return "h " + _hl.sha256(w.encode("utf-8")).hexdigest()[:16]
_VOCAB_WHY = []
def _privacy_hashes():
    # CALMA1 r3f (Alfred r3e #2): an "h <sha16>" line is honored only when it hashes a word that is ON the privacy denylist or the
    # private-names list (the only reason to hide a word by hash). Any other h line is ignored with a WARN, so a hash can never
    # smuggle in a word nobody can read (proof: h(zoloft) used to admit "Hayes Zoloft pickup").
    toks = set()
    for fp2, tsv in ((os.path.expanduser("~/.config/wardos/privacy-denylist.txt"), False), (names_path(), True)):
        if not os.path.exists(fp2): continue
        for l in open(fp2, encoding="utf-8", errors="replace"):
            if not l.strip() or l.startswith("#"): continue
            if tsv:
                if "\t" not in l: continue
                l = l.split("\t", 1)[1]
            toks |= set(re.findall(r"[^\W_]+", fold(l).lower()))
    return {_h16(t) for t in toks}
# CALMA1 r3g (Alfred r3f #1): a token mixing letters and digits, 6+ long, is a confirmation or booking code, never a word; it is
# never admitted, in clear or by hash, so a code on the list can't keep a row on the wall (it queues instead).
_CODE = re.compile(r"(?=[^\W_]*[^\W\d_])(?=[^\W_]*\d)[^\W_]{6,}")   # r3h (Alfred r3g #3): the tokenizer's own class, so non-ASCII digits count
def _load_vocab():
    fp = priv_path("kid-title-vocab.txt")
    if not os.path.lexists(fp): _VOCAB_WHY.append("missing"); return None
    # CALMA1 r3f (Alfred r3e #5): a symlinked list or one not at mode 600 is refused (fail closed, WARN), never trusted silently
    if os.path.islink(fp): _VOCAB_WHY.append("a symlink"); return None
    try:
        if (os.stat(fp).st_mode & 0o777) != 0o600: _VOCAB_WHY.append("not mode 600"); return None
        rows = {l.strip().lower() for l in open(fp, encoding="utf-8") if l.strip() and not l.startswith("#")}
    except (OSError, UnicodeDecodeError): _VOCAB_WHY.append("unreadable"); return None
    if not rows: _VOCAB_WHY.append("empty"); return None
    hl = {r for r in rows if re.fullmatch(r"h [0-9a-f]{16}", r)}
    if hl:
        ok = _privacy_hashes(); bad = hl - ok
        if bad: sys.stderr.write(f"WARN cal-months: {len(bad)} hash line(s) in kid-title-vocab.txt ignored (not a privacy-list word)\n")
        rows -= bad
    nc = sum(1 for r in rows if _CODE.fullmatch(r))
    if nc: sys.stderr.write(f"WARN cal-months: {nc} code-shaped line(s) in kid-title-vocab.txt never admitted (letters+digits, 6+)\n")
    return rows
_VOCAB = _load_vocab()
def _admitted(w): return not _CODE.fullmatch(w) and (w in _VOCAB or _h16(w) in _VOCAB)
_QUEUE, _KID_DROPS = {}, [0]
def kid_words(t):
    x = fold(t).lower().replace("\u2019", "").replace("'", "")
    x = _LOGI.sub(" ", x); x = _ACT.sub(" ", x); x = _TIME.sub(" ", x)
    return re.findall(r"[^\W_]+", x)
# WALLFIX1 #5 · the services class (house-face-law.js SVC_SRC; [^\p{L}\p{N}] is [\W_] here). The node law already cut a services
# aside out of the label (or dropped the row), so the raw title's services words are not read against the admitted list: the
# school-day fact keeps showing while the class word itself is never admitted (install.sh takes it off the list).
# r4 (Alfred 14:16 #2): neighbor forms too, and the class is read on the fold, the same class as the law's SVC_SRC.
SVC_PY = re.compile(r"(?:^|(?<=[\W_]))(?:pull[\W_]{0,3}outs?|push[\W_]{0,3}ins?|interventions?|(?:special|support|related|resource|sped)[\W_]{1,3}services?|resource[\W_]{1,3}room|i[\W_]{0,2}e[\W_]{0,2}p[\W_]{0,2}s?|s[\W_]{0,2}p[\W_]{0,3}e[\W_]{0,2}d|special[\W_]{1,3}ed(?:ucation)?)(?![^\W_])", re.I)
_SVC_GLUE = re.compile(r"(?<=[^\W\d_])[-.\u2010\u2011'\u2019_](?=[^\W\d_])")
def _svc_fold(x):   # r2 (Alfred 14:16 #2) · NFKD, strip Mn and every Cf, look-alike map; r5 (15:07 #3) · glue in-word punctuation
    return _SVC_GLUE.sub("", "".join(ch for ch in fold(x) if unicodedata.category(ch) != "Cf"))

def kid_vocab_ok(summ, label):   # r3f: every row (the name is kept for the tests and mutants that key on it)
    if SVC_PY.search(label or "") or SVC_PY.search(_svc_fold(label)):   # WALLFIX1 · a label never carries the class (belt; the node law cut it already). Not queued:
        _KID_DROPS[0] += 1; return False   # the class word must never be offered for admission
    summ = SVC_PY.sub(" ", summ or "")
    if SVC_PY.search(_svc_fold(summ)):   # r2 · a folded-only hit (look-alike, soft hyphen) drops the row unqueued; the vocab read stays on the raw words
        _KID_DROPS[0] += 1; return False
    bad = [w for t in (summ, label) for w in kid_words(t) if w not in _JOIN and (_VOCAB is None or not _admitted(w))]
    if not bad and _VOCAB is not None: return True
    _KID_DROPS[0] += 1
    for w in bad: _QUEUE[w] = _QUEUE.get(w, 0) + 1
    return False

days, withdan = {}, {}
dan_from, dan_until, dan_full = {}, {}, set()   # CALMA1 r3d · partial Dad days
house_away = []   # HOUSEAWAY1 · one timed "Atlas: House away" event on Dan's calendar -> [startIso, endIso]; never a row
HOUSE_AWAY = re.compile(r"^(?:Atlas:\s*)?House away\b", re.I)
_label_of = {}
_WALL_TAG = re.compile(r"\s*(?<![\w#-])#wall(?![\w-])", re.I)   # CALFILTER1 r3 · the mark never renders
for _i, (_r, _s, _a, _b, _c) in list(ev.items()):
    if _WALL_TAG.search(_s):
        _r = dict(_r, description=(str(_r.get("description") or "") + " #wall"))
        ev[_i] = (_r, _WALL_TAG.sub("", _s).strip(), _a, _b, _c)
_label_keys = list(ev.keys())
_label_out = allow_labels([(ev[i][0], scrub(ev[i][1])) for i in _label_keys])
for _k, _lab in zip(_label_keys, _label_out):
    _label_of[_k] = _lab
# CALFILTER1 r3 · default-deny: the SAME law as the week feeds (wall-dan-private-filter.mjs wallDecision), no Python twin.
def _wall_judge(rows):
    import subprocess
    try:
        r = subprocess.run(["node", os.path.join(os.path.dirname(os.path.abspath(__file__)), "wall-dan-private-filter.mjs"), "--judge"],
                           input=json.dumps(rows), capture_output=True, text=True, check=True, timeout=120)
        v = json.loads(r.stdout)
        if len(v) != len(rows): raise ValueError("verdict count")
        return v
    except Exception: sys.exit("cal-months: CALFILTER1 r3 wall law did not run, refusing to build")
def _wall_row(raw, summ):
    return {"summary": summ, "location": str(raw.get("location") or ""), "description": str(raw.get("description") or ""),
            "extendedProperties": raw.get("extendedProperties") or {}}
_wall = dict(zip(_label_keys, _wall_judge([_wall_row(ev[i][0], ev[i][1]) for i in _label_keys])))
_wall_denied, _wall_allowed = [], []
_shadow = []
for i, (raw, summ, s, e, allday) in ev.items():
    if summ and HOUSE_AWAY.match(summ):   # HOUSEAWAY1 · before SKIP: "Atlas:" titles are a stub everywhere else (cal-live drops them too)
        if not allday: house_away.append([dt.datetime.fromisoformat(s).astimezone(TZ).isoformat(timespec="seconds"), dt.datetime.fromisoformat(e).astimezone(TZ).isoformat(timespec="seconds")])
        continue
    if not summ or SKIP.search(summ): continue
    if errand_pickup(summ): continue   # WALLERRAND1 r2 · IL-150: a Dan errand / order pickup never reaches the month board
    if allday:
        d0 = dt.date.fromisoformat(s[:10]); d1 = dt.date.fromisoformat(e[:10])
        if d1 <= d0: d1 = d0 + dt.timedelta(days=1)
        t0 = None
    else:
        t0 = dt.datetime.fromisoformat(s).astimezone(TZ); t1 = dt.datetime.fromisoformat(e).astimezone(TZ)
        d0 = t0.date(); d1 = (t1 - dt.timedelta(minutes=1)).date() + dt.timedelta(days=1)
    if re.match(r"^Kids with Dan\b", summ):
        d = d0
        while d < d1: withdan[d.isoformat()] = 1; d += dt.timedelta(days=1)
        # CALMA1 r3d (Alfred 5:47 PM, Dan's Christmas correction): a timed span that starts or ends inside a day makes that day a
        # PARTIAL Dad day. withDan stays true (every reader keeps working); danFrom / danUntil carry the CT minute (0..1439).
        # A day another span covers whole stays full. All-day spans are whole days.
        m0 = (t0.hour * 60 + t0.minute) if t0 else 0
        m1 = (t1.hour * 60 + t1.minute) if t0 else 0
        last = (t1.date() if m1 else d1 - dt.timedelta(days=1)) if t0 else d1 - dt.timedelta(days=1)
        if m0: dan_from.setdefault(d0.isoformat(), []).append(m0)
        if m1: dan_until.setdefault(last.isoformat(), []).append(m1)
        d = d0
        while d <= last:
            if not ((d == d0 and m0) or (d == last and m1)): dan_full.add(d.isoformat())
            d += dt.timedelta(days=1)
        continue
    # CALFILTER1 r3 · default-deny (custody already flagged above). Travel / medical rows keep their old path (dropped by their
    # own rules here or by the wall filter's backstop); this adds the drop for everything the law cannot attribute.
    if not _wall[i]["allow"]:
        _wall_denied.append(summ)
        if _wall[i]["why"] not in ("travel", "medical"): continue
    else:
        _wall_allowed.append(summ)
        if _wall[i]["why"] not in ("custody", "house-away-flag", "kid-pack", "kid-led", "kid", "school", "kid-ride", "family"): _shadow.append({"title": summ, "why": _wall[i]["why"]})
    if summ.startswith("Dan") and not DAN_KEEP.search(summ) and not _wall[i]["tag"] and not (_STORE_PICKUP.search(summ) and kid_pickup_words(summ)): continue
    if BLOCK.search(summ): continue   # LIVEFIX1 · therapy / provider rows never reach the month board (drop, not fail)
    label = _label_of.get(i) or ""
    if isinstance(raw, dict) and raw.get("apptNeutral") is True and summ == APPT_TITLE: label = APPT_TITLE   # APPT1 · the fixed neutral label (built by appt_neutral only); nothing else of the row survives
    elif label and not kid_vocab_ok(summ, label): label = ""   # CALMA1 r3e/r3f (Alfred r3c #1, r3e #1): every row is default-deny on words
    boy_health = bool(re.search(r"\b(?:hayes|harris)\b", summ, re.I) and re.search(r"\b(?:dentist|doctors?|drs?|therap\w*|counsel\w*|psychiatr\w*|psycholog\w*|legal|attorney|court|checkup|ortho)\b", summ, re.I))
    if not label:
        if boy_health and not allday and "T" in str(s):
            d0 = dt.datetime.fromisoformat(s).astimezone(TZ).date()
            days.setdefault(d0.isoformat(), [])
        continue
    if BLOCK.search(label): sys.exit(f"HARD FAIL: private term survived scrub in: {label!r}")
    if external_drop(summ) or external_drop(label): continue   # EXTFILTER1: filtered rows never reach the month board
    c = kid(label)
    if FLIGHT.search(label) and not allday: c = "flight"
    elif allday or not c: c = c if (c and not allday) else "aware"
    if not allday and (d1 - d0).days <= 1 and not HAS_TIME.search(label) and not LOW.search(label):
        label = f"{label} · {hm(t0)}"
    label = external_filter(clean_text(label))   # EXTFILTER1 (term -> placeholder) · PRIVFEED3 · TEXTLAW2: words only, after the row is classed on the raw title (withDan untouched)
    if not label or DRESS.search(label): continue   # LAW8C1
    if time_only(label): continue   # CALMA1 r2 (Alfred F1): a label that is only a time never reaches the month board
    pri = 0 if c == "flight" else (3 if c == "aware" else (2 if LOW.search(label) else 1))
    sort = (t0.hour * 60 + t0.minute) if t0 else -1
    d = d0
    while d < d1:
        days.setdefault(d.isoformat(), []).append((pri, sort, c, label))
        d += dt.timedelta(days=1)

if os.environ.get("WARDOS_SHADOW_MONTH"):   # CALFILTER1 r3 · shadow allow-list: logs, changes nothing
    with open(os.open(os.environ["WARDOS_SHADOW_MONTH"], os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as _f:
        json.dump({"mode": "shadow", "wouldDrop": _shadow}, _f, indent=1)
if os.environ.get("CAL_LIST_OUT"):   # CALFILTER1 r3 · the publish gate scans for every denied title
    with open(os.open(os.environ["CAL_LIST_OUT"], os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as _f:
        json.dump({"denied": _wall_denied, "allowed": _wall_allowed}, _f)

outdays = {}
for k in sorted(set(days) | set(withdan)):
    seen, items = set(), []
    for pri, sort, c, label in sorted(days.get(k, [])):
        if label in seen: continue
        seen.add(label); items.append({"c": c, "l": label, **({"wardosShow": True} if label.startswith(APPT_TITLE) else {})})   # APPT1
    outdays[k] = {"withDan": bool(withdan.get(k)), "items": items}
    if withdan.get(k) and k not in dan_full:   # CALMA1 r3d · partial Dad day: the span starts and/or ends inside it
        if k in dan_from: outdays[k]["danFrom"] = min(dan_from[k])
        if k in dan_until: outdays[k]["danUntil"] = max(dan_until[k])

THROUGH = os.environ.get("CAL_THROUGH")
if THROUGH: outdays = {k: v for k, v in outdays.items() if k <= THROUGH}
keys = sorted(outdays)
json.dump({
    "status": "live",
    "generatedAt": dt.datetime.now(TZ).isoformat(timespec="seconds"),
    "tz": "America/Chicago",
    "rangeStart": keys[0] if keys else None,
    "rangeEnd": THROUGH or (keys[-1] if keys else None),
    "days": outdays,
    "houseAwayIso": sorted(house_away),
}, open(out, "w"), ensure_ascii=False, separators=(",", ":"))
if _VOCAB is None: sys.stderr.write(f"WARN cal-months: kid-title-vocab.txt {(_VOCAB_WHY or ['missing'])[0]} in the private dir, {_KID_DROPS[0]} row(s) dropped (fail closed)\n")
if _QUEUE:
    _qp = assert_private_out(priv_path("kid-title-vocab-queue.txt"), "kid word queue")
    with open(_qp, "w", encoding="utf-8") as _qf:
        _qf.write("# CALMA1 r3f: words that dropped a row; Atlas admits a word by adding it to kid-title-vocab.txt\n")
        for _w in sorted(_QUEUE): _qf.write(f"{_w}\t{_QUEUE[_w]}\n")
    os.chmod(_qp, 0o600)
    sys.stderr.write(f"WARN cal-months: {_KID_DROPS[0]} row(s) dropped on {len(_QUEUE)} word(s) not admitted (queue: kid-title-vocab-queue.txt in the private dir)\n")
print(f"cal-months: {len(ev)} events -> {len(outdays)} days {keys[0] if keys else ''}..{keys[-1] if keys else ''}")
