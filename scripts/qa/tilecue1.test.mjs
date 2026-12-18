/* TILECUE1 · Alfred 16:22 Dec 6 2026 (post-install wall photo FAIL).
   P1 a hub kid tile whose next row starts on a later Chicago day leads with that weekday (the house-hub-tiles-bind.js mtFor rule:
      today shows the time only, any other day shows the day and the time). Replayed through the real fetch path at
      Sun 2026-12-06 16:16 (tomorrow and 6-days-out rows show MON / SAT) and Mon 2026-12-07 08:00 (today's row has no weekday).
   P3 the hub Day layout files all-day rows under their own "All day" part, never under Morning, and with 4 drawn parts every row stays inside the Day card above y=1032 (the wall stacks the parts).
   Neutral fixtures only (Qz* titles). Can-fail: on base 9bb2ac3d the tiles paint a bare clock at 16:16 and the all-day row sits
   under Morning. A missing browser or python is a FAIL, never a skip. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FX = path.join(ROOT, "scripts/qa/fixtures/private");
const SUN = "2026-12-06T16:16:00-06:00", MON = "2026-12-07T08:00:00-06:00";

function feedsDir(asOfDay) {   /* cal-live is fresh only on its own as-of day and for 6 h, so each replay time gets its own feed */
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "tilecue1-"));
  const kw = JSON.parse(fs.readFileSync(path.join(FX, "kids-week.synthetic.json"), "utf8"));
  kw.asOfIso = SUN; kw.refreshedAt = new Date(Date.now() - 5 * 60 * 1000).toISOString();   /* IL-037 · cache stamps age on the real clock (wallfix1_replay.py also restamps at serve) */
  const c = (iso) => iso;
  const rows = {
    hayes: { when: "Mon · 8:10", what: "Qzcl drop", startIso: c("2026-12-07T08:10:00-06:00"), endIso: c("2026-12-07T08:40:00-06:00") },   /* tomorrow from Sunday */
    harris: { when: "Sat · 9:00", what: "Qzala game", startIso: c("2026-12-12T09:00:00-06:00"), endIso: c("2026-12-12T10:00:00-06:00") },   /* 6 days out */
    ainsley: { when: "Wed · 4:25", what: "Qzrow practice", startIso: c("2026-12-09T16:25:00-06:00"), endIso: c("2026-12-09T17:25:00-06:00") },
  };
  for (const id of Object.keys(rows)) {
    const k = kw.kids[id];
    for (const l of ["today", "upcoming", "school", "sports", "week", "appointments"]) if (Array.isArray(k[l])) k[l] = [];
    k.today = [];   /* the 16:16 photo: today lists are empty, the tile reads hottest */
    k.hottest = Object.assign({ badges: [] }, rows[id]);
  }
  fs.writeFileSync(path.join(dir, "kids-week.json"), JSON.stringify(kw));
  const cal = JSON.parse(fs.readFileSync(path.join(FX, "cal-live.synthetic.json"), "utf8"));
  const ev = (id, s, e, allDay, t) => ({ id, summary: t, start: s, end: e, location: "Northside", busy: false, allDay });
  cal.fetchedAt = new Date(Date.now() - 5 * 60 * 1000).toISOString();   /* IL-037 r2 · no positional literal stamp; served on the real clock like refreshedAt */ cal.asOfIso = asOfDay; cal.windowStart = "2026-12-05"; cal.windowEnd = "2026-12-20";
  cal.upcomingLeaves = [
    ev("qa0", "2026-12-06T00:00:00-06:00", "2026-12-07T00:00:00-06:00", true, "Qzala fair"),   /* the 16:16 photo: an all-day row today */
    ev("qa5", "2026-12-06T18:00:00-06:00", "2026-12-06T18:30:00-06:00", false, "Qzrow supper"),
    ev("qa1", "2026-12-07T00:00:00-06:00", "2026-12-08T00:00:00-06:00", true, "Qzv day"),
    ev("qa2", "2026-12-07T09:30:00-06:00", "2026-12-07T10:00:00-06:00", false, "Qzloc stop"),
    ev("qa3", "2026-12-07T13:30:00-06:00", "2026-12-07T14:00:00-06:00", false, "Qzgym stop"),
    ev("qa4", "2026-12-07T18:30:00-06:00", "2026-12-07T19:00:00-06:00", false, "Qzala dinner"),
  ];
  if (cal.nextLeave) cal.nextLeave = null;
  fs.writeFileSync(path.join(dir, "cal-live.json"), JSON.stringify(cal));
  /* the house is home all week in this fixture (cal-months withDan true), so no away fold hides a tile or the Day card */
  const months = JSON.parse(fs.readFileSync(path.join(FX, "cal-months.synthetic.json"), "utf8"));
  for (let d = 1; d <= 20; d++) { const k = "2026-12-" + String(d).padStart(2, "0"); months.days[k] = Object.assign({}, months.days[k] || {}, { withDan: true }); }
  fs.writeFileSync(path.join(dir, "cal-months.json"), JSON.stringify(months));
  fs.writeFileSync(path.join(dir, "cues.json"), JSON.stringify(["Qzcl drop", "Qzala game", "Qzrow practice", "Qzv day"]));
  return dir;
}

function replay(dir, times) {
  const args = [path.join(ROOT, "scripts/qa/wallfix1_replay.py"), "--feeds", dir, "--cues", path.join(dir, "cues.json"), "--pages", "sheet-index.html", "--out", path.join(dir, "out.json")];
  for (const t of times) args.push("--now", t);
  execFileSync("python3", args, { stdio: "pipe", timeout: 240000 });
  const r = JSON.parse(fs.readFileSync(path.join(dir, "out.json"), "utf8"));
  return (t) => { const x = r[t] && r[t]["sheet-index.html"]; assert.ok(x && !x.error, "hub rendered at " + t + (x && x.error ? " " + x.error : "")); return x; };
}

test("TILECUE1 P1 + P3 replay: later-day tile rows lead with the weekday, today's do not; all-day rows get their own part", () => {
  const dir = feedsDir("2026-12-06"), dirM = feedsDir("2026-12-07");
  try {
    const atS = replay(dir, [SUN]), atM = replay(dirM, [MON]);
    const at = (t) => (t === SUN ? atS : atM)(t);
    const sun = at(SUN).rosterTimes, mon = at(MON).rosterTimes;
    /* P1 · Sunday 16:16: every kid row is on a later day */
    assert.match(String(sun.hayes || ""), /^Mon 8:10\b/, "tomorrow's row shows Mon at Sun 16:16"); /* ROUND1A r1 (IL-016): hub tile weekday in sentence case */
    assert.match(String(sun.harris || ""), /^Sat 9:00\b/, "a row 6 days out shows Sat at Sun 16:16"); /* ROUND1A r1 (IL-016) */
    assert.match(String(sun.ainsley || ""), /^Wed 4:25\b/, "a Wednesday row shows Wed at Sun 16:16"); /* ROUND1A r1 (IL-016) */
    /* Monday 08:00: today's row is time only; the later rows keep their day */
    assert.match(String(mon.hayes || ""), /^8:10\b/, "today's row has no weekday at Mon 08:00");
    assert.ok(!/^(?:SUN|MON|TUE|WED|THU|FRI|SAT)\b/i.test(String(mon.hayes || "")), "no weekday on a today row"); /* ROUND1A r1 (IL-016): also rejects sentence case */
    assert.match(String(mon.harris || ""), /^Sat 9:00\b/, "the Saturday row still shows Sat at Mon 08:00"); /* ROUND1A r1 (IL-016) */
    /* P3 · the all-day row is in its own part, ahead of Morning, and the 4 parts sit on one row inside the card */
    const parts = at(MON).dayParts.map((s) => s.toLowerCase());
    assert.ok(parts.includes("all day"), "an All day part is drawn: " + parts.join("|"));
    assert.ok(parts.indexOf("all day") < parts.indexOf("morning"), "All day leads Morning");
    const cols = at(MON).dayCols;   /* the wall stacks the parts (display:block at 1920); they stay inside the card and its box */
    assert.ok(cols && cols.n === 4 && cols.inside, "4 parts drawn inside the Day card: " + JSON.stringify(cols));
    assert.ok(cols.bottom <= cols.cardBottom && cols.cardBottom <= 1032, "the parts stay inside the Next card, above y=1032: " + JSON.stringify(cols));
    /* Sun 16:16 (the photo): an all-day row and a 6 PM row today, so the card reads All day + Evening and never Morning */
    assert.deepEqual(at(SUN).dayParts.map((s) => s.toLowerCase()), ["all day", "evening"], "Sun 16:16: the all-day row is under All day, never Morning");
    assert.equal(at(MON).svc, 0); assert.equal(at(SUN).svc, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(dirM, { recursive: true, force: true }); }
});

/* TILECUE1 r2 · Alfred 17:01 Dec 6 2026 (FAIL #1, #2, builder-missed clock) + Atlas APPT1 label ruling (Dec 6 2026).
   #1 the kid-board Next Up hero (.consume-hero-when) leads with the Chicago weekday when its row is on a later day, on all three
      kid pages at Sun 16:16 and at Sun 18:00 CT (UTC is already Monday then, so a UTC-day or browser-local compare goes red;
      the 18:00 replay runs the browser with TZ=UTC).
   #2 the hub Day card's All day part says "all day" once (its label), never a second time as a chip.
   APPT1 label: the generator's marked neutral row reads as the neutral label (taken from house-event-display.js at run time, never
      spelled in this file) on the shared surfaces (hub Day card, Dad's board, Month, Today) and as plain Appointment on Ainsley's
      own board; an unmarked copy never paints. The Today sheet's day list paints rows. */
const SUN18 = "2026-12-06T18:00:00-06:00";
function neutralLabel() {
  const box = { location: { pathname: "/sheet-index.html" } };
  new Function("window", "globalThis", fs.readFileSync(path.join(ROOT, "house-event-display.js"), "utf8"))(box, box);
  const n = box.HouseEventDisplay && box.HouseEventDisplay.NEUTRAL_APPT;
  assert.ok(n && n.length > 4, "house-event-display exports the neutral label");
  const D = box.HouseEventDisplay;   /* an unmarked copy never paints; a boy slot drops even when marked */
  assert.equal(D.summarize({ summary: n }, "shared"), null, "unmarked neutral row drops");
  assert.equal(D.summarize({ summary: n, wardosShow: true }, "hayes"), null, "boy slot drops");
  assert.equal(D.summarize({ summary: n + " · 2:20", wardosShow: true }, "shared").title, n + " · 2:20", "Month form keeps its time");
  assert.equal(D.summarize({ summary: n + " · Qzv", wardosShow: true }, "shared").title, "Appointment", "any other tail is not the neutral label");
  return n;
}
function withNeutral(dir, n) {
  const kw = JSON.parse(fs.readFileSync(path.join(dir, "kids-week.json"), "utf8"));
  kw.kids.ainsley.appointments = [{ when: "Mon · 2:20", what: n, tone: "appt", wardosShow: true }];
  kw.kids.dan.week = [{ when: "Mon 7 · 2:20", what: n, tone: "act", wardosShow: true }];
  fs.writeFileSync(path.join(dir, "kids-week.json"), JSON.stringify(kw));
  const cal = JSON.parse(fs.readFileSync(path.join(dir, "cal-live.json"), "utf8"));
  cal.upcomingLeaves.push({ id: "qa6", summary: n, start: "2026-12-07T14:20:00-06:00", end: "2026-12-07T16:20:00-06:00", location: "Northside", busy: true, allDay: false, wardosShow: true });
  cal.upcomingLeaves.push({ id: "qa7", summary: n, start: "2026-12-07T15:00:00-06:00", end: "2026-12-07T15:30:00-06:00", location: "Northside", busy: true, allDay: false });   /* unmarked copy: never paints */
  fs.writeFileSync(path.join(dir, "cal-live.json"), JSON.stringify(cal));
  const m = JSON.parse(fs.readFileSync(path.join(dir, "cal-months.json"), "utf8"));
  const d = m.days["2026-12-07"]; d.items = [{ c: "ain", l: n + " · 2:20", wardosShow: true }].concat((d.items || []).slice(0, 2));   /* a wall cell shows 3 rows */
  fs.writeFileSync(path.join(dir, "cal-months.json"), JSON.stringify(m));
  fs.writeFileSync(path.join(dir, "cues.json"), JSON.stringify([n, "Appointment"]));
}
function replayPages(dir, times, pages, env) {
  const out = path.join(dir, "out2.json");
  const args = [path.join(ROOT, "scripts/qa/wallfix1_replay.py"), "--feeds", dir, "--cues", path.join(dir, "cues.json"), "--pages", pages.join(","), "--out", out];
  for (const t of times) args.push("--now", t);
  execFileSync("python3", args, { stdio: "pipe", timeout: 600000, env: Object.assign({}, process.env, env || {}) });
  const r = JSON.parse(fs.readFileSync(out, "utf8"));
  return (t, pg) => { const x = r[t] && r[t][pg]; assert.ok(x && !x.error, pg + " rendered at " + t + (x && x.error ? " " + x.error : "")); return x; };
}
const KIDS = ["kid-hayes.html", "kid-harris.html", "kid-ainsley.html"];
const DOW = /^(?:SUN|MON|TUE|WED|THU|FRI|SAT)\b/;

test("TILECUE1 r2: kid hero leads with the weekday at Sun 16:16 and 18:00 CT (browser in UTC); one All day; neutral label on shared glass", () => {
  const n = neutralLabel();
  const dirS = feedsDir("2026-12-06"), dirE = feedsDir("2026-12-06"), dirM = feedsDir("2026-12-07");
  try {
    for (const d of [dirS, dirE, dirM]) withNeutral(d, n);
    const atS = replayPages(dirS, [SUN], KIDS.concat(["sheet-index.html"]));
    const atE = replayPages(dirE, [SUN18], KIDS.concat(["sheet-index.html"]), { TZ: "UTC" });
    const pagesM = ["sheet-index.html", "sheet-dan.html", "sheet-today.html", "month.html", "kid-ainsley.html"];
    const atM = replayPages(dirM, [MON], pagesM);
    /* #1 · every kid hero names its day at 16:16 and at 18:00 (UTC Monday) */
    for (const [at, t] of [[atS, SUN], [atE, SUN18]]) {
      for (const pg of KIDS) {
        const h = at(t, pg).hero;
        assert.ok(h && !h.empty, pg + " has a Next Up hero at " + t);
        assert.match(String(h.when || ""), DOW, pg + " hero leads with the weekday at " + t + ", got " + JSON.stringify(String(h.when || "").replace(/\p{L}{4,}/gu, "x")));
        /* TILECUE1 r3 · on the boys' boards (hero = hottest) the hottest row's own ISO clock reaches the hero ("MON 8:10 AM"), not only
           the carried weekday ("MON 8:10"); Ainsley's hero here is her ISO-less Monday appointment row */
        if (pg !== "kid-ainsley.html") assert.match(String(h.when || ""), /^(?:SUN|MON|TUE|WED|THU|FRI|SAT) \d{1,2}:\d\d [AP]M$/, pg + " hero shows the hottest ISO clock at " + t);
      }
      assert.equal(at(t, "sheet-index.html").svc, 0);
    }
    /* builder-missed clock · at 18:00 CT with the browser in UTC, the hub tiles still cue Monday and Saturday */
    const r18 = atE(SUN18, "sheet-index.html").rosterTimes;
    assert.match(String(r18.hayes || ""), /^Mon 8:10\b/, "18:00 CT: tomorrow's tile shows Mon (a UTC-day compare drops it)"); /* ROUND1A r1 (IL-016) */
    assert.match(String(r18.harris || ""), /^Sat 9:00\b/, "18:00 CT: the Saturday tile shows Sat"); /* ROUND1A r1 (IL-016) */
    /* #2 · the All day part says it once (Mon 08:00 has an all-day row today) */
    const ad = atM(MON, "sheet-index.html").allDayWords;
    assert.ok(Array.isArray(ad) && ad.length === 1, "one All day part is drawn: " + JSON.stringify(ad));
    assert.equal(ad[0], 1, "the All day part says all day once, not as a second chip");
    /* APPT1 label · shared glass shows the neutral label (exactly once, the marked row only), Ainsley's own board shows Appointment */
    for (const pg of ["sheet-index.html", "sheet-dan.html", "sheet-today.html", "month.html"]) {
      const x = atM(MON, pg);
      assert.equal(x.cues[0], true, pg + " paints the neutral label");
      assert.equal(x.svc, 0, pg + " svc 0");
    }
    const own = atM(MON, "kid-ainsley.html");
    assert.equal(own.cues[0], false, "Ainsley's own board does not show the shared label");
    assert.equal(own.cues[1], true, "Ainsley's own board shows Appointment");
    /* the Today sheet's day list paints rows */
    const td = atM(MON, "sheet-today.html");
    assert.ok(td.todayList && td.todayList.rows > 0, "the Today sheet day list paints rows: " + JSON.stringify(td.todayList && td.todayList.rows));
    assert.equal(td.todayList.cues[0], true, "the neutral row is in the Today day list");
  } finally { for (const d of [dirS, dirE, dirM]) fs.rmSync(d, { recursive: true, force: true }); }
});

/* TILECUE1 r3 · Alfred 18:09 Dec 6 2026 (FAIL #1). On the real feed her hero won with a sports / upcoming copy that has no ISO:
   the glass rebuilds its when as a bare clock, so the hero painted "4:25" for a Wednesday row at Sun 16:16 and Mon 08:00.
   Neutral fixtures in the real feed's shape (hottest has the ISO, sports + upcoming copies do not), one feed per layer so no
   layer rescues another:
   A twin    · a no-ISO copy takes its same-label, same-clock ISO twin: "WED 4:25 PM" at 16:16, 16:40 and Mon 08:00
   B dow     · no ISO copy anywhere: the weekday the glass carried leads ("WED 4:25"), and the row is not dropped at 16:40 by its clock
   C clash   · the carried weekday must match the twin: a Friday copy never borrows Wednesday's ISO
   D two     · no weekday and two ISO twins: no borrow, no guessed day
   F bare    · a no-ISO copy with no weekday at all takes its one ISO twin (the borrow alone, no carried day to lean on)
   G solo    · no list rows at all, only a bare-clock hottest card: the hottest fallback carries its own ISO to the hero ("WED 4:25 PM")
   E today   · a today-weekday row has no day cue and drops by its clock once it is over (Chicago today, browser in UTC at 18:00) */
const SUN40 = "2026-12-06T16:40:00-06:00";
const WED = { s: "2026-12-09T16:25:00-06:00", e: "2026-12-09T17:25:00-06:00" }, FRI = { s: "2026-12-11T16:25:00-06:00", e: "2026-12-11T17:25:00-06:00" };
function heroFeed(shape) {
  const dir = feedsDir("2026-12-06");
  const kw = JSON.parse(fs.readFileSync(path.join(dir, "kids-week.json"), "utf8"));
  const a = kw.kids.ainsley, P = "Qzrow practice";
  a.today = []; a.school = []; a.appointments = []; a.upcoming = []; a.sports = [];
  if (shape === "twin") {
    a.hottest = { when: "Wed · 4:25", what: P, badges: [], startIso: WED.s, endIso: WED.e };
    a.sports = [{ when: "Wed · 4:25", what: P, tone: "act" }];
    a.upcoming = [{ when: "Wed · 4:25", what: P, tone: "act" }, { when: "Thu · 4:00", what: "Qzrow lift", tone: "act" }];
  } else if (shape === "dow") {
    delete a.hottest;
    a.sports = [{ when: "Wed · 4:25", what: P, tone: "act" }];
    a.upcoming = [{ when: "Wed · 4:25", what: P, tone: "act" }];
  } else if (shape === "clash") {
    a.hottest = { when: "Wed · 4:25", what: P, badges: [], startIso: WED.s, endIso: WED.e };
    a.sports = [{ when: "Fri · 4:25", what: P, tone: "act" }];
  } else if (shape === "two") {
    a.hottest = { when: "Wed · 4:25", what: P, badges: [], startIso: WED.s, endIso: WED.e };
    a.upcoming = [{ when: "Fri · 4:25", what: P, tone: "act", startIso: FRI.s, endIso: FRI.e }];
    a.sports = [{ when: "4:25", what: P, tone: "act" }];
  } else if (shape === "bare") {
    a.hottest = { when: "Wed · 4:25", what: P, badges: [], startIso: WED.s, endIso: WED.e };
    a.sports = [{ when: "4:25", what: P, tone: "act" }];
  } else if (shape === "solo") {
    /* real r2 shape: the glass law rebuilds hottest.when as a bare clock and keeps startIso, so the day can only come from the ISO */
    a.hottest = { when: "4:25", what: P, badges: [], startIso: WED.s, endIso: WED.e };
  } else if (shape === "today") {
    delete a.hottest;
    a.sports = [{ when: "Sun · 4:25", what: P, tone: "act" }, { when: "Wed · 6:00", what: "Qzrow lift", tone: "act" }];
  }
  fs.writeFileSync(path.join(dir, "kids-week.json"), JSON.stringify(kw));
  return dir;
}
const shown = (s) => JSON.stringify(String(s || ""));

test("TILECUE1 r3: her hero names the day for a no-ISO sports / upcoming copy (twin ISO, carried weekday, clash, two twins, today, bare)", () => {
  const dirs = {};
  try {
    for (const k of ["twin", "dow", "clash", "two", "today", "bare", "solo"]) dirs[k] = heroFeed(k);
    const run = (k, times, env) => replayPages(dirs[k], times, ["kid-ainsley.html"], env);
    const hero = (at, t) => { const h = at(t, "kid-ainsley.html").hero; assert.ok(h && !h.empty, "her hero paints at " + t); return String(h.when || ""); };
    const A = run("twin", [SUN, SUN40, MON]);
    for (const t of [SUN, SUN40, MON]) assert.equal(hero(A, t), "WED 4:25 PM", "A twin: the copy takes its twin's ISO at " + t + ", got " + shown(hero(A, t)));
    const B = run("dow", [SUN, SUN40, MON]);
    for (const t of [SUN, SUN40, MON]) assert.match(hero(B, t), /^WED 4:25\b/, "B dow: the carried weekday leads at " + t + ", got " + shown(hero(B, t)));
    const C = run("clash", [SUN]);
    assert.match(hero(C, SUN), /^FRI 4:25\b/, "C clash: a Friday copy keeps Friday, got " + shown(hero(C, SUN)));
    const D = run("two", [SUN]);
    assert.ok(!DOW.test(hero(D, SUN)), "D two: two twins and no weekday give no guessed day, got " + shown(hero(D, SUN)));
    const F = run("bare", [SUN, SUN40, MON]);
    for (const t of [SUN, SUN40, MON]) assert.equal(hero(F, t), "WED 4:25 PM", "F bare: a dayless copy takes its one twin's ISO at " + t + ", got " + shown(hero(F, t)));
    const G = run("solo", [SUN, SUN40, MON]);
    for (const t of [SUN, SUN40, MON]) assert.equal(hero(G, t), "WED 4:25 PM", "G solo: the hottest fallback keeps its ISO at " + t + ", got " + shown(hero(G, t)));
    const E = run("today", [SUN]);
    assert.match(hero(E, SUN), /^4:25\b/, "E today: a today row has no day cue at 16:16, got " + shown(hero(E, SUN)));
    const E2 = run("today", [SUN40]);
    assert.match(hero(E2, SUN40), /^WED 6:00\b/, "E today: the over row drops at 16:40 and the Wednesday row leads, got " + shown(hero(E2, SUN40)));
    const E3 = run("today", [SUN18], { TZ: "UTC" });
    assert.match(hero(E3, SUN18), /^WED 6:00\b/, "E today: Chicago day at 18:00 with the browser in UTC, got " + shown(hero(E3, SUN18)));
  } finally { for (const d of Object.values(dirs)) fs.rmSync(d, { recursive: true, force: true }); }
});

/* TILECUE1 r3 · the display adapter's extra-field law admits the law's own weekday tag (dow: exact "Wed" form) and nothing
   else: any other dow string, or any other unknown string key, still hides the row on a locked view. */
test("TILECUE1 r3: a dow tag passes the extra-field law only in its exact weekday form", async () => {
  const vm = await import("node:vm");
  const ctx = { console, Intl, Date, Math, JSON, RegExp, String, Number, Array, Object, WeakSet, Set, Map };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "house-event-display.js"), "utf8"), ctx);
  const D = ctx.HouseEventDisplay;
  const row = (extra) => Object.assign({ what: "Qzrow practice", when: "4:25", tone: "act" }, extra);
  assert.ok(D.summarize(row({}), "shared"), "control: the plain row shows");
  for (const d of ["Wed", "Sun", "Sat"]) assert.ok(D.summarize(row({ dow: d }), "shared"), "dow " + d + " keeps the row");
  for (const d of ["Wed x", "wed", "Wednesday", " Wed", "Qzx"]) assert.equal(D.summarize(row({ dow: d }), "shared"), null, "a non-tag dow string hides the row");
  assert.equal(D.summarize(row({ dowx: "Wed" }), "shared"), null, "another unknown key still hides the row");
});
