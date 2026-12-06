/* HUBCUST1 · the hub kid tiles and kid boards (kids-week: kids.hayes / harris / ainsley) never show custody or
   house-to-house wording (Alfred WALLDECK1 probe: 37 of 51 phrasings reached the Hayes tile on main).
   Two layers, each with its own red:
   (1) generator: calendar-refresh.mjs flags kid-custody rows (isKidCustody) and keeps them out of every kid list,
       while Dad's week and the "Kids with Dan" span keep working;
   (2) glass: house-face-law.js cleanFeed("kids-week") runs the wider kid class on a kid's own subtree only, so a row
       that reaches kids-week any other way is still dropped; Dad's subtree keeps isCustody.
   Fixtures are neutral: Qzcopa stands in for the co-parent, sentinels are Qs##. */
import { assertSealed, TEMP_HOME } from "./temp-home.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
assertSealed();
const LAW_SRC = fs.readFileSync(path.join(ROOT, "house-face-law.js"), "utf8");

/* custody phrasings: plain, possessive, hyphen, all caps, curly quote, spaced letters, look-alike letters, zero-width,
   combining marks, non-ASCII digits, and co-parent name forms (Qzcopa) */
export const DROP = [
  "Hayes to Mom's for the weekend", "Hayes at Mom's", "Drop Hayes at mom's", "Hayes back from Mom's", "Hayes Mom's weekend",
  "Hayes exchange at school", "Hayes drop-off at Mom's", "Hayes to Dad's", "Exchange kids at school", "Hayes court date",
  "Hayes switch weekends", "Hayes Mom's house", "Kids w Mom", "Kids w/ Mom", "Exchange @ 5", "Hayes visitation weekend",
  "HAYES AT MOM'S", "Hayes at M o m's", "Hayes at M\u043em's", "Hayes at Mo\u200bm's", "Hayes at Mo\u0301m's",
  "Hayes overnight Mom", "Mom picks up Hayes", "Hayes with Mom", "Hayes parenting time", "Hayes swap weekend",
  "Hayes trade days", "Kids exchange 5:00", "Exchange \u0665:00", "Hayes custody exchange", "Hayes co-parent pickup",
  "Hayes guardian ad litem", "Hayes mediation", "Boys go back Sunday", "Back to Mom Sunday", "Hayes Dad-week weekend",
  "Hayes at Mom\u2019s", "HAYES AT MOM\u2019S", "Hayes to Qzcopa's", "Hayes at Qzcopa's house", "Hayes Qzcopa weekend", "Hayes Qzcopa's",
];
const NAME_FORMS = DROP.filter((t) => /Qzcopa/.test(t));
const FOLD_FORMS = ["Hayes at M\u043em's", "Hayes at Mo\u200bm's", "Hayes at Mo\u0301m's", "Exchange \u0665:00"];
export const SHOW = [
  "Hayes swim practice", "Hayes basketball \u00b7 Team Blue @ Bluefield (away)", "School picture day", "Harris soccer at Northside",
  "Hayes tennis lesson", "Ainsley piano lesson", "Hayes lunch with Dad", "Team Blue game at Lake field",
];
const DAD_ROW = "Dinner with the Lake family and their mom";   /* Dad's own row: kid-only arms never touch Dad's subtree */

function law(edit, names) {
  const src = edit ? edit(LAW_SRC) : LAW_SRC;
  if (edit) assert.notEqual(src, LAW_SRC, "red edit did not apply");
  const ctx = { window: {}, console };
  ctx.globalThis = ctx;
  if (names) ctx.window.WARDOS_PRIVATE_NAMES = { coparent: ["Qzcopa"] };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return ctx.window.HouseFaceLaw;
}
const FOLD_OFF = (s) => s.replace("var KC_FOLD_ON = true;", "var KC_FOLD_ON = false;");
const CLASS_OFF = (s) => s.replace("var KIDCUST_ON = true;", "var KIDCUST_ON = false;");
const SLOT_OFF = (s) => s.replace('function kidOn(slot) { return KID && (slot === "boy" || slot === "ainsley"); }', "function kidOn(slot) { return false; }");
const SLOT_ALL = (s) => s.replace('function kidOn(slot) { return KID && (slot === "boy" || slot === "ainsley"); }', "function kidOn(slot) { return KID; }");

function feed(rows) {
  return { kids: { hayes: { id: "hayes", today: rows.map((t, i) => ({ when: "Today \u00b7 " + (8 + (i % 9)) + ":00 AM", what: t + " Qs" + String(i).padStart(2, "0") })) },
    dan: { week: [{ when: "Thu \u00b7 6:00 PM", what: DAD_ROW + " Qd01" }] } } };
}
function shown(L, rows) {
  const out = L.cleanFeed("kids-week", feed(rows));
  const kid = JSON.stringify(out.kids.hayes);
  return { kid: rows.filter((t, i) => kid.includes("Qs" + String(i).padStart(2, "0"))), dad: JSON.stringify(out.kids.dan).includes("Qd01") };
}

test("isKidCustody: every custody phrasing (names mode) is caught, every control passes; isCustody alone misses most", () => {
  const L = law(null, true);
  assert.deepEqual(DROP.filter((t) => !L.isKidCustody(t)), []);
  assert.deepEqual(SHOW.filter((t) => L.isKidCustody(t)), []);
  assert.equal(L.isKidCustody(DAD_ROW), true, "the bare-mom arm is kid-only by slot, not by phrase");
  const narrow = DROP.filter((t) => L.isCustody(t)).length;
  assert.ok(narrow <= 12, "isCustody alone should miss most phrasings (got " + narrow + ")");
  const noNames = law(null, false);
  assert.deepEqual(DROP.filter((t) => !noNames.isKidCustody(t)), NAME_FORMS, "without names only the name forms pass (the generator drops those by name)");
});

test("glass: cleanFeed(kids-week) drops every phrasing from a kid's subtree, keeps controls and Dad's own row", () => {
  const r = shown(law(null, true), DROP.concat(SHOW));
  assert.deepEqual(r.kid, SHOW);
  assert.equal(r.dad, true, "Dad's week row must stay");
});

test("RED glass: class off, fold off, slot scope off or widened each fails", () => {
  const L0 = law(null, true);
  const classOnly = DROP.filter((t) => !L0.isCustody(t) && !L0.isCustody(t.toLowerCase()));
  const c = shown(law(CLASS_OFF, true), DROP);
  assert.equal(c.kid.length, 33, "class off must leak 33 of the " + classOnly.length + " class-only phrasings (2 more ride isCustody on the folded form)");
  const f = shown(law(FOLD_OFF, true), DROP);
  assert.deepEqual(f.kid, FOLD_FORMS, "fold off must leak exactly the folded forms");
  const s = shown(law(SLOT_OFF, true), DROP);
  assert.equal(s.kid.length, 33, "slot scope off must leak the same 33");
  assert.equal(shown(law(SLOT_ALL, true), DROP).dad, false, "kid class on Dad's subtree must blank Dad's row (scope red)");
});

/* generator: a temp copy of the scripts plus root JS, so red edits never touch the tree */
function tree(edit) {
  const dir = fs.mkdtempSync(path.join(TEMP_HOME, "hc1-tree-"));
  for (const f of fs.readdirSync(ROOT)) if (/\.js$/.test(f)) fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
  fs.cpSync(path.join(ROOT, "scripts"), path.join(dir, "scripts"), { recursive: true, filter: (p) => !/[\\/]qa[\\/]/.test(p.slice(ROOT.length)) || /qa$/.test(p) || /qa[\\/]fixtures[\\/]private/.test(p) || /qa[\\/]fixtures$/.test(p) });
  if (edit) {
    const p = path.join(dir, "scripts/calendar-refresh.mjs"), s = fs.readFileSync(p, "utf8"), t = edit(s);
    assert.notEqual(t, s, "red edit did not apply");
    fs.writeFileSync(p, t);
  }
  return dir;
}
const mk = (id, summary, s, e) => ({ id, summary, start: { dateTime: s }, end: { dateTime: e } });
function gen(dir, rows) {
  const work = fs.mkdtempSync(path.join(TEMP_HOME, "hc1-gen-"));
  const priv = path.join(work, "priv"); fs.mkdirSync(priv, { mode: 0o700 });
  const events = [mk("span1", "Kids with Dan", "2026-12-03T15:00:00-06:00", "2026-12-10T15:00:00-06:00"),
    mk("dad1", "Dan \u2014 " + DAD_ROW + " Qd01", "2026-12-04T18:00:00-06:00", "2026-12-04T19:00:00-06:00")];
  rows.forEach((t, i) => {
    const h = 9 + i;
    const title = (/\b(?:hayes|kids|boys)\b/i.test(t) ? t : "Hayes \u00b7 " + t) + " Qs" + String(i).padStart(2, "0");
    events.push(mk("r" + i, title, "2026-12-04T" + String(h).padStart(2, "0") + ":00:00-06:00", "2026-12-04T" + String(h).padStart(2, "0") + ":30:00-06:00"));
  });
  const ev = path.join(work, "events.json"); fs.writeFileSync(ev, JSON.stringify({ events }));
  const wk = path.join(priv, "kids-week.json");
  fs.copyFileSync(path.join(ROOT, "scripts/qa/fixtures/private/kids-week.synthetic.json"), wk);
  const r = spawnSync("node", [path.join(dir, "scripts/calendar-refresh.mjs"), "--events", ev, "--week", wk, "--no-mirror", "--now", "2026-12-04T07:50:00-06:00"],
    { encoding: "utf8", env: { ...process.env, WARDOS_PRIVATE_DIR: priv, WARDOS_NAMES: process.env.WARDOS_NAMES_OVERRIDE || "coparent=Qzcopa;partner=Qzpart" } });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(fs.readFileSync(wk, "utf8"));
  const kid = JSON.stringify(out.kids.hayes);
  return { kid: rows.filter((t, i) => kid.includes("Qs" + String(i).padStart(2, "0"))), dad: JSON.stringify(out.kids.dan).includes("Qd01") };
}
const GEN_OFF = (s) => s.replace('const kidCust = cls.kind !== "custody" && FACE_LAW.isKidCustody(String(ev.summary || ""));', "const kidCust = false;");
const GEN_ALL = (s) => s.replace("const items = allItems.filter((it) =>", "const items = allItems.filter((it) => !it.kidCust).filter((it) =>");
const BATCH = 5;
const batches = (l) => { const o = []; for (let i = 0; i < l.length; i += BATCH) o.push(l.slice(i, i + BATCH)); return o; };

test("generator: no custody phrasing reaches kids.hayes; controls, the span and Dad's row survive; REDs fail", () => {
  const head = tree(null), off = tree(GEN_OFF), all = tree(GEN_ALL);
  let leak = [], redShown = 0;
  for (const b of batches(DROP)) {
    leak = leak.concat(gen(head, b).kid);
    redShown += gen(off, b).kid.length;
  }
  assert.deepEqual(leak, [], "generator leaked");
  assert.equal(redShown, 30, "RED generator off must leak 30 (the other 12 are already dropped by name, health or co-parent laws)");
  const ctl = gen(head, SHOW.filter((t) => /hayes/i.test(t)));
  assert.equal(ctl.kid.length, SHOW.filter((t) => /hayes/i.test(t)).length, "Hayes controls must show");
  assert.equal(ctl.dad, true, "Dad's own row must show");
  assert.equal(gen(head, ["Hayes at Mom's"]).dad, true, "Dad's row stays next to a dropped kid row");
  assert.equal(gen(all, ["Hayes at Mom's"]).dad, false, "RED: dropping kid-custody rows from every list must lose Dad's row");
});

/* HUBCUST1 r2 (Alfred 7:01 NO-GO) · three more classes on kid slots, each with its own red, plus 2 self-picked members per class.
   Fixtures stay neutral (Qs## sentinels, no names). */
export const R2 = {
  HAND: ["Hayes handover", "Hayes hand over 6pm", "Harris hand\u2013overs", "Hayes handing over", "Harris handed over", "Hayes hands off at 6"],   /* r2c · verb class */
  HERS: ["Hayes her weekend", "Hayes her wknd", "Hayes her house", "Harris her days", "Hayes her place"],
  SLASH: ["Hayes Dad/week", "Harris dad.wk", "Hayes Dad - wknd"],
};
const R2_ALL = [].concat(R2.HAND, R2.HERS, R2.SLASH);
export const R2_SHOW = ["Hayes swim practice", "Harris soccer at Northside", "School picture day", "Bag list", "Hayes chores", "Hayes bank goal",
  "Hayes handball practice", "Hayes handstand class", "Hayes weekend swim meet", "Ainsley weekday chores", "Harris time trial", "Hayes Dadaist art"];
const ARM = {
  HAND: "/\\bhand(?:s|ed|ing)?(?:[^\\p{L}\\p{N}:]{1,3}[\\p{L}\\p{N}']{1,12}(?![\\p{L}\\p{N}'])){0,3}[^\\p{L}\\p{N}:]{0,3}(?:off|over)s?\\b/u,",
  HERS: "/\\b(?:her|their mom'?s?|mom'?s?)\\s+(?:week(?:end)?s?|wknd|wkend|house|place|time|days?)\\b/,",
  SLASH: "/\\b(?:dad|mom|mum)[^\\p{L}\\p{N}]{0,3}(?:week(?:end)?|wknd|wk)s?\\b/u ",
};
const ARM_OFF = (k) => (s) => s.replace(ARM[k], k === "SLASH" ? "/(?!)/ " : "/(?!)/,");
const LOC_OFF = (s) => s.replace('o.note, o.where, o["loca" + "tion"]]', "o.note, o.where]");

test("r2 isKidCustody: all three classes drop (names on and off); every control shows", () => {
  for (const names of [true, false]) {
    const L = law(null, names);
    assert.deepEqual(R2_ALL.filter((t) => !L.isKidCustody(t)), [], "names=" + names);
    assert.deepEqual(R2_SHOW.filter((t) => L.isKidCustody(t)), [], "names=" + names);
    assert.deepEqual(SHOW.filter((t) => L.isKidCustody(t)), [], "names=" + names);
  }
});

test("r2 glass: kid subtree drops every class member, keeps controls; Dad's row stays", () => {
  const r = shown(law(null, true), R2_ALL.concat(R2_SHOW));
  assert.deepEqual(r.kid, R2_SHOW);
  assert.equal(r.dad, true);
});

test("r2 RED: each class off leaks exactly its own members; the others still drop", () => {
  for (const k of Object.keys(R2)) {
    const r = shown(law(ARM_OFF(k), true), R2_ALL);
    assert.deepEqual(r.kid, R2[k], k + " off must leak exactly its class");
  }
});

test("r2 glass: a kid row's place field is checked (location red)", () => {
  const f = (LL) => LL.cleanFeed("kids-week", { kids: { hayes: { id: "hayes", today: [{ when: "Today \u00b7 9:00 AM", what: "Hayes swim Qs90", ["loca" + "tion"]: "her house" }] } } });
  assert.equal(JSON.stringify(f(law(null, true)).kids.hayes).includes("Qs90"), false, "a custody place on a kid row must drop the row");
  assert.equal(JSON.stringify(f(law(LOC_OFF, true)).kids.hayes).includes("Qs90"), true, "RED: without the place field the row shows");
});

test("r2 generator: class members never reach kids.hayes; controls and Dad's row survive; generator-off leaks them", () => {
  const head = tree(null), off = tree(GEN_OFF);
  let leak = [], red = [];
  for (const b of batches(R2_ALL)) { leak = leak.concat(gen(head, b).kid); red = red.concat(gen(off, b).kid); }
  assert.deepEqual(leak, [], "generator leaked");
  assert.deepEqual(red, R2_ALL, "RED generator off must leak every r2 member");
  const hs = R2_SHOW.filter((t) => /hayes/i.test(t));
  const ctl = gen(head, hs);
  assert.deepEqual(ctl.kid, hs, "Hayes controls must show");
  assert.equal(ctl.dad, true);
});

/* Atlas 5:13 (a) · the co-parent name never goes to the browser, so the generator is the guard for the name forms */
test("generator: all 4 co-parent name forms drop with names set; RED: without the co-parent name they reach the kid tile", () => {
  const head = tree(null);
  assert.equal(NAME_FORMS.length, 4);
  assert.deepEqual(gen(head, NAME_FORMS).kid, [], "name forms leaked");
  const red = genNames(head, NAME_FORMS, "partner=Qzpart").kid;
  assert.ok(red.length >= 1, "RED: without a coparent name at least one name form must show (got " + red.length + ")");
});
function genNames(dir, rows, names) {
  const prev = process.env.WARDOS_NAMES_OVERRIDE;
  process.env.WARDOS_NAMES_OVERRIDE = names;
  try { return gen(dir, rows); } finally { if (prev === undefined) delete process.env.WARDOS_NAMES_OVERRIDE; else process.env.WARDOS_NAMES_OVERRIDE = prev; }
}

/* HUBCUST1 r2c (Alfred 7:49 P1, Atlas 8:12) · KC_HAND covers the whole verb class. RED: the r2 arm (bare hand only) leaks exactly the
   three verb forms; the mom arm still catches the mom form; ball/stand/drill controls behave the same on head as on r2. */
const R2_HAND_ARM = "/\\bhand[^\\p{L}\\p{N}]{0,3}(?:off|over)s?\\b/u,";
const VERB = ["Hayes handing over", "Harris handed over", "Hayes hands off at 6"];
test("r2c KC_HAND verb class: handing / handed / hands forms drop; RED: the r2 arm leaks exactly them", () => {
  const OLD = (s) => { assert.equal(s.split(ARM.HAND).length - 1, 1, "head arm present once"); return s.replace(ARM.HAND, R2_HAND_ARM); };
  for (const names of [true, false]) {
    const L = law(null, names), O = law(OLD, names);
    assert.deepEqual(VERB.filter((t) => !L.isKidCustody(t)), [], "head names=" + names);
    assert.deepEqual(VERB.filter((t) => !O.isKidCustody(t)), VERB, "RED r2 arm names=" + names);
    assert.equal(L.isKidCustody("Hayes hands-off-to-mom"), true);
    assert.deepEqual(["Hayes handball practice", "Hayes handstand class"].filter((t) => L.isKidCustody(t) || O.isKidCustody(t)), []);
    assert.equal(L.isKidCustody("Hayes hand-off drill"), O.isKidCustody("Hayes hand-off drill"), "drill row: same verdict as r2 (the base custody law already drops it)");
  }
  const r = shown(law(null, true), VERB.concat(["Hayes hands-off-to-mom"], R2_SHOW));
  assert.deepEqual(r.kid, R2_SHOW);
  assert.equal(shown(law(OLD, true), VERB).kid.length, 3, "RED glass: r2 arm shows the three verb forms");
});

/* HUBCUST1 r2d (Alfred 9:52 r2c NO-GO, F1) · KC_HAND takes an object between the verb and off/over: up to 2 words of 1-5 letters.
   RED: the r2c arm (verb glued to off/over) leaks exactly these four on every kid. Controls keep showing on head and RED alike. */
const R2C_HAND_ARM = "/\\bhand(?:s|ed|ing)?[^\\p{L}\\p{N}:]{0,3}(?:off|over)s?\\b/u,";
export const OBJ = ["handed it over", "hand him over", "hand the kids over", "handing them off"];
export const OBJ_SHOW = ["handball", "handstand", "handwriting", "hand in homework", "hand-eye drill"];
const KIDS3 = ["Hayes", "Ainsley", "Harris"];
test("r2d KC_HAND object slot: verb + object + off/over drops on all 3 kids; RED: the r2c arm leaks exactly them; controls show", () => {
  const OLD = (s) => { assert.equal(s.split(ARM.HAND).length - 1, 1, "head arm present once"); return s.replace(ARM.HAND, R2C_HAND_ARM); };
  for (const names of [true, false]) {
    const L = law(null, names), O = law(OLD, names);
    for (const k of KIDS3) {
      const rows = OBJ.map((t) => k + " " + t), ctl = OBJ_SHOW.map((t) => k + " " + t + " Qh21");
      assert.deepEqual(rows.filter((t) => !L.isKidCustody(t)), [], "head " + k + " names=" + names);
      assert.deepEqual(rows.filter((t) => !O.isKidCustody(t)), rows, "RED r2c arm " + k + " names=" + names);
      assert.deepEqual(ctl.filter((t) => L.isKidCustody(t)), [], "controls head " + k);
      assert.deepEqual(ctl.filter((t) => O.isKidCustody(t)), [], "controls RED " + k);
      assert.deepEqual(VERB.map((t) => t.replace(/^\w+/, k)).filter((t) => !L.isKidCustody(t)), [], "r2c verb forms still drop " + k);
    }
  }
  const all = [].concat(...KIDS3.map((k) => OBJ.map((t) => k + " " + t))), ctl = [].concat(...KIDS3.map((k) => OBJ_SHOW.map((t) => k + " " + t + " Qh21")));
  assert.deepEqual(shown(law(null, true), all.concat(ctl)).kid, ctl, "glass head: only the controls paint");
  assert.equal(shown(law(OLD, true), all).kid.length, 12, "RED glass: r2c arm paints all 12 object rows");
});

/* HUBCUST1 r2e (Alfred 10:04 r2d NO-GO, F1) · the object slot takes up to 3 words of 1-12 letters, so real-length names and
   "the children" / "all three kids" drop too. Names here are synthetic (Qz*). RED: the r2d arm (1-5 letters, 2 words) leaks exactly these. */
const R2D_HAND_ARM = "/\\bhand(?:s|ed|ing)?(?:[^\\p{L}\\p{N}:]{1,3}\\p{L}{1,5}(?!\\p{L})){0,2}[^\\p{L}\\p{N}:]{0,3}(?:off|over)s?\\b/u,";
export const OBJ2 = ["hand Qzoren over", "handed Qzelina over", "hand the children over", "handed all three kids over"];
export const OBJ2_SHOW = OBJ_SHOW.concat(["hand in the form"]);
test("r2e KC_HAND long objects: names of 6-7 letters, 'the children', 'all three kids' drop on all 3 kids; RED: the r2d arm leaks exactly them; controls show", () => {
  const OLD = (s) => { assert.equal(s.split(ARM.HAND).length - 1, 1, "head arm present once"); return s.replace(ARM.HAND, R2D_HAND_ARM); };
  for (const names of [true, false]) {
    const L = law(null, names), O = law(OLD, names);
    for (const k of KIDS3) {
      const rows = OBJ2.map((t) => k + " " + t), ctl = OBJ2_SHOW.map((t) => k + " " + t + " Qh21");
      assert.deepEqual(rows.filter((t) => !L.isKidCustody(t)), [], "head " + k + " names=" + names);
      assert.deepEqual(rows.filter((t) => !O.isKidCustody(t)), rows, "RED r2d arm " + k + " names=" + names);
      assert.deepEqual(ctl.filter((t) => L.isKidCustody(t)), [], "controls head " + k);
      assert.deepEqual(ctl.filter((t) => O.isKidCustody(t)), [], "controls RED " + k);
      assert.deepEqual(OBJ.map((t) => k + " " + t).filter((t) => !L.isKidCustody(t)), [], "r2d members still drop " + k);
      assert.deepEqual(VERB.map((t) => t.replace(/^\w+/, k)).filter((t) => !L.isKidCustody(t)), [], "r2c verb forms still drop " + k);
    }
  }
  const all = [].concat(...KIDS3.map((k) => OBJ2.map((t) => k + " " + t))), ctl = [].concat(...KIDS3.map((k) => OBJ2_SHOW.map((t) => k + " " + t + " Qh21")));
  assert.deepEqual(shown(law(null, true), all.concat(ctl)).kid, ctl, "glass head: only the controls paint");
  assert.equal(shown(law(OLD, true), all).kid.length, 12, "RED glass: r2d arm paints all 12 long-object rows");
});
