/* WALLFIX1 r4 · Alfred 14:16 Dec 6 2026 (WALLFIX1 FAIL).
   #1 a kid row that is ON (feed ISO span) holds the kid board's Next Up until it ends; a row with no end keeps start + 10 min.
   #2 the services class folds first (NFKD, marks and format chars out, look-alikes mapped) and covers the 9 neighbour forms.
   #3 a services row in an array drops whole; no blank-titled row is ever left behind.
   Neutral fixtures only (Qz* names). Can-fail: on base 56a2f292 the kid row is gone at 12:16 (#1), the folded and
   neighbour forms survive cleanFeed (#2) and the array branch blanks the row instead of dropping it (#3).
   r5 (Alfred 15:07): #1b a feed regenerated MID-GAME (queue lacks the ON row, a later same-day row leads it) still holds the game
   NOW to its end, and goes red when the live pick in consumePickNext is off; #3 dotted letters; #4 the replay counts with the
   independent counter scripts/qa/svc-indep-check.js, never the law under test, and that counter agrees with the law on every form.
   A missing browser or python is a FAIL, never a skip. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
const LAW = require(path.join(ROOT, "house-face-law.js"));
const HFL = LAW.cleanFeed ? LAW : (globalThis.HouseFaceLaw || LAW);

const FORMS = [
  "IEPs due", "I.E.P. review", "\uFF29\uFF25\uFF30 meeting", "\u0406\u0415\u0420 meeting", "pull\u00ADouts today",
  "resource\u00AD room", "SPED services", "special ed block", "push-in services",
  /* r5 (Alfred 15:07 #3): dotted, spaced and in-word-hyphen letters */
  "S.P.E.D. block", "s p e d", "pul-louts", "I.E.P.s due",
];
const OLD = ["pull-outs", "pull outs", "interventions", "special services", "support services", "related services", "resource room", "IEP"];
const KEEP = ["service day", "speed drills", "pie day", "IEEE club", "recipe swap", "special edition", "pushing carts", "Pushkin reading", "Spedini night"];

test("WALLFIX1 r4 #2 isServices: the 9 neighbour forms and the old forms hit; ordinary words do not", () => {
  assert.equal(typeof HFL.isServices, "function");
  for (const s of FORMS.concat(OLD)) assert.equal(HFL.isServices(s), true, "hit form " + FORMS.concat(OLD).indexOf(s));
  for (const s of KEEP) assert.equal(HFL.isServices(s), false, "keep " + KEEP.indexOf(s));
});

test("WALLFIX1 r4 #2 servicesCut: a folded-only hit drops the string; an aside is still cut", () => {
  for (const s of FORMS) assert.equal(HFL.servicesCut(s), null, "drop form " + FORMS.indexOf(s));
  assert.equal(HFL.servicesCut("Northside school day (no pull\u00ADouts)"), "Northside school day"); /* the class itself spans the soft hyphen */
  assert.equal(HFL.servicesCut("Northside school day (no \uFF29\uFF25\uFF30)"), null); /* fold-only hit: the whole string drops */
  assert.equal(HFL.servicesCut("Northside school day (no pullouts)"), "Northside school day");
});

function kidsWeek(rows) {
  return { boardStrip: { queue: rows.map((what, i) => ({ place: what, summary: what, startIso: "2026-12-09T0" + (i % 9) + ":00:00Z", kind: "other" })) },
    kids: { hayes: { id: "hayes", today: rows.map((what) => ({ kind: "event", when: "Sun · 12:05", what, hint: "" })), school: rows.map((what) => ({ when: "Mon", what })) },
      dan: { id: "dan", week: rows.map((what) => ({ when: "Mon · 9:00", what })) } } };
}
function strings(o) { const out = []; JSON.stringify(o, (k, v) => { if (typeof v === "string") out.push(v); return v; }); return out; }
function blankRows(o) {
  let n = 0;
  const walk = (v) => { if (Array.isArray(v)) v.forEach((r) => { if (r && typeof r === "object" && !Array.isArray(r)) { const t = ["what", "place", "summary", "title"].filter((k) => k in r); if (t.length && t.every((k) => !String(r[k] || "").trim())) n++; } walk(r); });
    else if (v && typeof v === "object") Object.values(v).forEach(walk); };
  walk(o); return n;
}

test("WALLFIX1 r4 #2 #3 cleanFeed: 0 services strings on every feed, the fact rows stay, 0 blank-titled rows", () => {
  const rows = FORMS.concat(["Qzala school day", "Northside picture day"]);
  for (const feed of ["kids-week", "cal-live", "cal-months"]) {
    const out = HFL.cleanFeed(feed, kidsWeek(rows));
    const hits = strings(out).filter((s) => HFL.isServices(s));
    assert.equal(hits.length, 0, feed + ": services strings " + hits.length);
    assert.equal(blankRows(out), 0, feed + ": blank-titled rows");
    assert.ok(strings(out).includes("Qzala school day"), feed + ": the fact row stays");
  }
});

test("WALLFIX1 r4 #3 cleanFeed array branch: a row whose only services text is in place drops whole", () => {
  const out = HFL.cleanFeed("kids-week", { boardStrip: { queue: [{ place: "IEPs due", summary: "Qzala day", time: "9:00", startIso: "2026-12-09T15:00:00Z", kind: "other" }, { place: "Qzala game", summary: "Qzala game", time: "1:00", startIso: "2026-12-09T19:00:00Z", kind: "sport" }] } });
  const q = (out && out.boardStrip && out.boardStrip.queue) || [];
  assert.equal(q.length, 1, "one row left");
  assert.equal(q[0].place, "Qzala game");
});

/* ---- #1 browser: kid board Next Up on a pinned clock ---- */
function feedsDir() {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "wf1r4-"));
  const kw = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts/qa/fixtures/private/kids-week.synthetic.json"), "utf8"));
  const z = (hm) => "2026-12-06T" + hm + ":00.000Z";
  kw.asOfIso = "2026-12-06T12:00:00-06:00"; kw.refreshedAt = z("18:00");
  /* the strip queue (as the generator builds it after the start) holds only a later row */
  kw.boardStrip = Object.assign({}, kw.boardStrip, { startIso: z("23:59"), queue: [{ label: "Next", time: "6:50", place: "Qzrow later", badge: "Wed", startIso: "2026-12-10T00:50:00.000Z", endIso: "2026-12-10T02:15:00.000Z", kind: "other", summary: "Qzrow later" }] });
  kw.kids.hayes.today = [{ kind: "event", when: "Sun · 12:05", what: "Qzala game", hint: "", tone: "act", startIso: z("18:05"), endIso: z("20:25") }];
  kw.kids.harris.today = [{ kind: "event", when: "Sun · 1:00", what: "Qzbee recital", hint: "", tone: "act", startIso: z("19:00") }];
  fs.writeFileSync(path.join(dir, "kids-week.json"), JSON.stringify(kw));
  fs.writeFileSync(path.join(dir, "cues.json"), JSON.stringify(["Qzala game", "Qzbee recital"]));
  return dir;
}

test("WALLFIX1 r4 #1 kid boards: an ON row holds Next Up to its end (12:05-14:25); no end keeps start + 10 min", () => {
  const dir = feedsDir();
  try {
    const times = ["12:10", "13:00", "13:09", "13:10", "14:24", "14:25"].map((t) => "2026-12-06T" + t + ":00-06:00");
    const args = [path.join(ROOT, "scripts/qa/wallfix1_replay.py"), "--feeds", dir, "--cues", path.join(dir, "cues.json"), "--pages", "kid-hayes.html,kid-harris.html", "--out", path.join(dir, "out.json")];
    for (const t of times) args.push("--now", t);
    execFileSync("python3", args, { stdio: "pipe", timeout: 240000 });
    const r = JSON.parse(fs.readFileSync(path.join(dir, "out.json"), "utf8"));
    const hero = (t, p) => { const x = r["2026-12-06T" + t + ":00-06:00"][p]; assert.ok(x && !x.error, p + " " + t + " rendered"); return x.hero || {}; };
    for (const t of ["12:10", "13:00", "14:24"]) {
      assert.equal(hero(t, "kid-hayes.html").cue[0], true, "hayes game on at " + t);
      assert.equal(hero(t, "kid-hayes.html").countdown, "NOW", "hayes reads NOW at " + t);
    }
    assert.equal(hero("14:25", "kid-hayes.html").cue[0], false, "hayes game off at its end 14:25");
    assert.equal(hero("13:00", "kid-harris.html").cue[1], true, "harris no-end row on at its start");
    assert.equal(hero("13:09", "kid-harris.html").cue[1], true, "harris no-end row on at start + 9");
    assert.equal(hero("13:10", "kid-harris.html").cue[1], false, "harris no-end row off at start + 10");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

/* ---- r5 (Alfred 15:07) ---- */
function indep() {
  const box = {};
  new Function("window", fs.readFileSync(path.join(ROOT, "scripts/qa/svc-indep-check.js"), "utf8"))(box);
  return box.SvcIndep;
}

test("WALLFIX1 r5 #3 #4 the independent counter: every form hits, ordinary words do not, and the law agrees on each", () => {
  const C = indep();
  assert.equal(C && C.kind, "indep");
  for (const s of FORMS.concat(OLD)) {
    assert.equal(C.isServices(s), true, "counter form " + FORMS.concat(OLD).indexOf(s));
    assert.equal(HFL.isServices(s), true, "law form " + FORMS.concat(OLD).indexOf(s));
  }
  for (const s of KEEP) { assert.equal(C.isServices(s), false, "counter keep " + KEEP.indexOf(s)); assert.equal(HFL.isServices(s), false, "law keep " + KEEP.indexOf(s)); }
  assert.equal(C.isServices("Northside school day"), false);
  /* r6 (Alfred 15:50 #1): his 3 counter blind spots; the law drops each, the counter must agree; their ordinary neighbours stay 0 */
  const R6 = ["IE P", "Special-ed", "resource\u2011room"], R6KEEP = ["ie pick up", "special edition", "resource rooms open", "pie p", "Special-edition", "resource\u2011roomy"];
  for (const s of R6) { assert.equal(HFL.isServices(s), true, "law r6 form " + R6.indexOf(s)); assert.equal(C.isServices(s), true, "counter r6 form " + R6.indexOf(s)); }
  for (const s of R6KEEP) assert.equal(C.isServices(s), false, "counter r6 keep " + R6KEEP.indexOf(s));
  assert.equal(C.countDeep({ a: ["S.P.E.D. block", { b: "Qzala game" }], c: "pul-louts" }), 2);
  assert.ok(!/HouseFaceLaw|SVC_SRC|servicesCut/.test(fs.readFileSync(path.join(ROOT, "scripts/qa/svc-indep-check.js"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")), "the counter shares no code with the law");
});

function midGameDir() {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "wf1r5-"));
  const kw = JSON.parse(fs.readFileSync(path.join(ROOT, "scripts/qa/fixtures/private/kids-week.synthetic.json"), "utf8"));
  const z = (hm) => "2026-12-06T" + hm + ":00.000Z";
  /* generated at 14:49, 20 min into the 14:29-16:29 game: the queue (not-started or started < 10 min) no longer carries it and
     leads with the 4:49 PM practice the same day; only kids.hayes.today and hottest still hold the game with its ISO span */
  kw.asOfIso = "2026-12-06T14:49:00-06:00"; kw.refreshedAt = z("20:49");
  const nm = String((kw.kids.hayes && kw.kids.hayes.name) || "hayes");   /* the queue row is the kid's own (consumeQueueForKid keys on the name) */
  kw.boardStrip = Object.assign({}, kw.boardStrip, { label: "Next up · today", time: "4:49", place: nm + " \u2014 Qzrow practice", startIso: z("22:49"), endIso: z("23:49"), kind: "sport",
    queue: [{ label: "Next up · today", time: "4:49", place: "Qzrow practice", badge: "Sun", startIso: z("22:49"), endIso: z("23:49"), kind: "sport", summary: nm + " \u2014 Qzrow practice", whenLabel: "4:49 PM" }] });
  kw.kids.hayes.today = [
    { kind: "event", when: "Sun · 2:29", what: "Qzala game", hint: "", tone: "act", startIso: z("20:29"), endIso: z("22:29") },
    { kind: "event", when: "Sun · 4:49", what: "Qzrow practice", hint: "", tone: "act", startIso: z("22:49"), endIso: z("23:49") }];
  kw.kids.hayes.hottest = { when: "Sun · 4:49", what: "Qzrow practice" };   /* the generator's hottest is the next row, not the ON one */
  fs.writeFileSync(path.join(dir, "kids-week.json"), JSON.stringify(kw));
  fs.writeFileSync(path.join(dir, "cues.json"), JSON.stringify(["Qzala game", "Qzrow practice"]));
  return dir;
}

test("WALLFIX1 r5 #1b mid-game feed: the queue lacks the ON row, the kid board still holds it NOW to its end", () => {
  const dir = midGameDir();
  try {
    const times = ["15:20", "16:28", "16:30"].map((t) => "2026-12-06T" + t + ":00-06:00");
    const args = [path.join(ROOT, "scripts/qa/wallfix1_replay.py"), "--feeds", dir, "--cues", path.join(dir, "cues.json"), "--pages", "kid-hayes.html", "--out", path.join(dir, "out.json")];
    for (const t of times) args.push("--now", t);
    execFileSync("python3", args, { stdio: "pipe", timeout: 240000 });
    const r = JSON.parse(fs.readFileSync(path.join(dir, "out.json"), "utf8"));
    const at = (t) => { const x = r["2026-12-06T" + t + ":00-06:00"]["kid-hayes.html"]; assert.ok(x && !x.error, "kid-hayes " + t + " rendered"); return x; };
    for (const t of ["15:20", "16:28"]) {
      assert.equal(at(t).hero.cue[0], true, "game is the hero at " + t);
      assert.equal(at(t).hero.cue[1], false, "the later practice is not the hero at " + t);
      assert.equal(at(t).hero.countdown, "NOW", "reads NOW at " + t);
    }
    assert.equal(at("16:30").hero.cue[0], false, "game off after its end");
    assert.match(String(at("16:30").hero.when || ""), /4:49/, "the 4:49 PM practice leads after the game");
    assert.equal(at("15:20").checker, "indep", "the replay counts with the independent counter by default");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
