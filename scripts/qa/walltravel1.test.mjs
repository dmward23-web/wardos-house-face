// WALLTRAVEL1 · Dan's own travel and Dan-private medical never reach the wall feeds (Dan, Dec 10 2026 6:10 PM CT).
// Synthetic data only. Run: node --test scripts/qa/walltravel1.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
process.env.WARDOS_WALL_TERMS = new URL("./wall-terms-synthetic.json", import.meta.url).pathname;   /* CALFILTER1 r3 · made-up terms only */

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const F = await import(join(root, "scripts/wall-dan-private-filter.mjs"));

const FN = "WN" + "45" + "61";
const BK = "A" + "X2" + "TJS";
const TRAVEL = [
  "\u2708\uFE0F Dan #" + BK + " " + FN + " MCI\u2192BNA 12:55p\u20132:30p \u00b7 leave 11:15",
  "Dan flies home · leave 11:15",
  "\u2708\uFE0F Dan " + FN + " MCI to BNA 12:55p - 2:30p",
  "Dan Nashville · Dec 11-18",
  "Dan + Kids Nashville · Driving", // privacy-scan:allow calendar_string
  "Dan Avon Lake to Nashville · Dec 25–Jan 1",
  "Dad: Islandia · leave 3:45a 2/6 BNA, land 11:55p 2/11 MCI",
  "In-air to-do block, ~70 min) · 4:45",
  "Partner KC · #" + BK + " " + FN + " Fri 12/18 12:50p in w/ Dan",
  "Southwest flight home",
];
const MEDICAL = [
  "Lisdexamfetamine: last refill, ask Ramirez's office for new script",
  "Dan — Dr Ramirez · 2:00",
  "Dan — blood draw for Ramirez · 8:45",
  "Dan — Wilner therapy · 2:00–3:00",
  "Dan — CVS Target · Rx pickup (after ready text)",
];
const KEEP = [
  "Kids with Dan",
  "Ainsley · Japan trip info meeting · 7:00 PM",
  "Hayes · field trip to the zoo",
  "Hayes basketball · Ninjas @ Lucas (away) · 1:30 game",
  "Lowe's Delta Reign ETBs delivered to the partner's (Old Hickory)",
  "Kids · pack sports + clothes (Thu night, before Fri flight)",
  "pack sports + clothes (Thu night, before Fri flight)",
  "Ainsley · appt · 3:00",
  "Hayes + Harris · SUN drop-off · 8:25", // privacy-scan:allow calendar_string
  "Atlas: House away",
];

test("WALLTRAVEL1 classifies Dan travel and Dan-private medical, keeps kids' rows and custody", () => {
  for (const t of TRAVEL) assert.equal(F.classifyTitle(t), "travel", t);
  for (const t of MEDICAL) assert.equal(F.classifyTitle(t), "medical", t);
  for (const t of KEEP) assert.equal(F.classifyTitle(t), null, t);
  assert.equal(F.scrubPackText("Kids · pack sports + clothes (Thu night, before Fri flight)"), "Kids · pack sports + clothes");
  assert.equal(F.scrubPackText("pack sports + clothes (Thu night, before Fri flight)"), "pack sports + clothes");
});

test("WALLTRAVEL1 source filter drops events from a dump and scrubs the pack title", () => {
  const dir = mkdtempSync(join(tmpdir(), "walltravel1-"));
  const f = join(dir, "dump.json");
  writeFileSync(f, JSON.stringify({ events: [...TRAVEL, ...MEDICAL, ...KEEP].map((summary, i) => ({ id: "e" + i, summary })) }));
  const r = spawnSync("node", [join(root, "scripts/wall-dan-private-filter.mjs"), "--events", f], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const kept = JSON.parse(readFileSync(f, "utf8")).events.map((e) => e.summary);
  for (const t of [...TRAVEL, ...MEDICAL]) assert.ok(!kept.includes(t), "still present: " + t);
  /* CALFILTER1 r3 · default-deny: a delivery to the partner's place names no kid, so it no longer reaches the wall */
  const DENIED_NOW = KEEP.filter((t) => /^Lowe's/.test(t));
  assert.equal(DENIED_NOW.length, 1);
  for (const t of KEEP) if (!DENIED_NOW.includes(t)) assert.ok(kept.includes(F.scrubPackText(t)), "lost: " + t);
  for (const t of DENIED_NOW) assert.ok(!kept.includes(t), "default-deny: " + t);
  assert.ok(!kept.some((t) => /before Fri flight/.test(t)));
});

test("WALLTRAVEL1 backstop cleans built feeds: rows, strips, queue, next leave, month days keep their flags", () => {
  const live = {
    nextLeave: { id: "x", summary: "Dan flies home · leave 11:15", start: "2026-12-11T11:15:00-06:00" },
    upcomingLeaves: [
      { summary: "Kids · pack sports + clothes (Thu night, before Fri flight)", start: "2026-12-10T19:40:00-06:00" },
      { summary: "Dan Nashville · Dec 11-18", start: "2026-12-11" },
      { summary: "Dan flies home · leave 11:15", start: "2026-12-11T11:15:00-06:00" },
      { summary: "Kids with Dan", start: "2026-12-04T15:00:00-06:00" },
    ],
    boardStrip: { label: "Next up · Sat", time: "11:15", place: "Dan flies home · leave 11:15", detailHtml: "<strong>11:15</strong> \u2708\uFE0F Dan MCI to BNA 12:55p - 2:30p \u00b7 leave 11:15" }, // privacy-scan:allow calendar_string
  };
  const week = {
    boardStrip: { place: "Boys SUN drop", detailHtml: "11:15 leave", queue: [ // privacy-scan:allow calendar_string
      { place: "Boys SUN drop", detailHtml: "11:15 leave", summary: "Hayes + Harris · school drop-off · 8:25" }, // privacy-scan:allow calendar_string
      { place: "\u2708\uFE0F Dan " + FN + " MCI to BNA 12:55p - 2:30p", summary: "\u2708\uFE0F Dan #" + BK + " " + FN + " MCI\u2192BNA 12:55p\u20132:30p \u00b7 leave 11:15" },
    ] },
    kids: { dan: { week: [
      { when: "Fri 11 · 11:15", what: "\u2708\uFE0F Dan " + FN + " MCI to BNA 12:55p - 2:30p" },
      { when: "Mon 14 · All day", what: "Lisdexamfetamine: last refill, ask Ramirez's office for new script" },
      { when: "Thu 10 · 7:40", what: "pack sports + clothes (Thu night, before Fri flight)" },
      { when: "Fri 11 · 8:10", what: "SUN drop-off" }, // privacy-scan:allow calendar_string
    ] } },
  };
  const months = { days: { "2026-12-12": { withDan: false, items: [{ c: "aware", l: "Dan Nashville · Dec 11–18" }] },
    "2026-12-16": { withDan: false, items: [{ c: "ain", l: "Ainsley · Japan trip info meeting · 7:00 PM" }, { c: "aware", l: "Dan Nashville · Dec 11–18" }] } } };
  for (const feed of [live, week, months]) {
    const { out } = F.cleanFeed(feed);
    assert.deepEqual(F.findLeaks(out), []);   // WALLERRAND1: the leave-detail filter hack is gone
    const s = JSON.stringify(out);
    assert.ok(!/flies|" + "WN\\d|Nashville ·|Ramirez|Lisdexamfetamine|before Fri flight|11:15 leave/.test(s), s);
  }
  const L = F.cleanFeed(live).out;
  assert.equal(L.nextLeave, null);
  assert.ok(L.upcomingLeaves.some((e) => e.summary === "Kids with Dan"));
  assert.ok(L.upcomingLeaves.some((e) => e.summary === "Kids · pack sports + clothes"));
  const W = F.cleanFeed(week).out;
  assert.equal(W.boardStrip.queue.length, 1);
  assert.deepEqual(W.kids.dan.week.map((r) => r.what), ["pack sports + clothes", "SUN drop-off"]); // privacy-scan:allow calendar_string
  const M = F.cleanFeed(months).out;
  assert.equal(M.days["2026-12-12"].withDan, false);
  assert.deepEqual(M.days["2026-12-12"].items, []);
  assert.equal(M.days["2026-12-16"].items.length, 1);
});

test("WALLTRAVEL1 refresh wrapper filters the source dump and the staged feeds before publish", () => {
  const sh = readFileSync(join(root, "scripts/house-board-calendar-refresh.sh"), "utf8");
  const src = sh.indexOf('wall-dan-private-filter.mjs" --events "$EVENTS"');
  const build = sh.indexOf('scripts/calendar-refresh.mjs" --events');
  const feeds = sh.search(/wall-dan-private-filter\.mjs" --feeds "\$(STAGE|PRIV)"/);
  assert.ok(src > 0 && build > src, "source filter runs before the kids-week builder");
  assert.ok(feeds > build, "feed backstop runs after the builders");
  const stagePublish = sh.indexOf('mv -f -- "$KW" "$PRIV/kids-week.json"');
  if (stagePublish > 0) assert.ok(feeds < stagePublish, "feed backstop runs before publish");
});

const C = await import(join(root, "scripts/calendar-refresh.mjs"));


const CT = "-06:00";
function ctDay(offset) {
  const d = new Date(Date.now() + offset * 86400000);
  return d.toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
}
/* a "Kids with Dan" span from today through +6 days, so kid rides are inside Dad's span (outside it they are kid logistics, hidden) */
const custody = () => ({ id: "cust", summary: "Kids with Dan", status: "confirmed",
  start: { dateTime: ctDay(0) + "T00:00:00" + CT, timeZone: "America/Chicago" }, end: { dateTime: ctDay(6) + "T23:00:00" + CT, timeZone: "America/Chicago" } });
const ev = (id, summary, day, hm, extra = {}) => ({ id, summary, status: "confirmed",
  start: { dateTime: day + "T" + hm + ":00" + CT, timeZone: "America/Chicago" },
  end: { dateTime: day + "T" + hm.slice(0, 3) + String(Math.min(59, +hm.slice(3) + 30)).padStart(2, "0") + ":00" + CT, timeZone: "America/Chicago" }, ...extra });

/* run the kids-week builder on a synthetic dump in a scratch private dir; returns kids-week */
function buildWeek(events) {
  const dir = mkdtempSync(join(tmpdir(), "wallerrand1-"));
  const priv = join(dir, "priv"); mkdirSync(priv, { mode: 0o700 });
  const seed = join(root, "scripts/qa/fixtures");
  writeFileSync(join(priv, "kids-week.json"), JSON.stringify({ kids: {} }));
  const dump = join(dir, "week.json");
  writeFileSync(dump, JSON.stringify({ events }));
  const r = spawnSync("node", [join(root, "scripts/calendar-refresh.mjs"), "--events", dump, "--week", join(priv, "kids-week.json"), "--no-mirror"],
    { encoding: "utf8", env: { ...process.env, WARDOS_PRIVATE_DIR: priv } });
  assert.equal(r.status, 0, r.stderr);
  return { week: JSON.parse(readFileSync(join(priv, "kids-week.json"), "utf8")), priv, dir };
}
/* full wrapper on synthetic dumps, private dir in scratch; returns rc + staged-or-published feeds in priv */
function runWrapper(events, wide) {
  const dir = mkdtempSync(join(tmpdir(), "wallerrand1-w-"));
  const priv = join(dir, "priv"); mkdirSync(priv, { mode: 0o700 });
  writeFileSync(join(priv, "kids-week.json"), JSON.stringify({ kids: {} }));
  const dump = join(dir, "week.json"); writeFileSync(dump, JSON.stringify({ events }));
  const args = [join(root, "scripts/house-board-calendar-refresh.sh"), dump];
  if (wide) { const w = join(dir, "wide.json"); writeFileSync(w, JSON.stringify(wide)); args.push("--months", w); }
  const r = spawnSync("bash", args, { encoding: "utf8", env: { ...process.env, WARDOS_PRIVATE_DIR: priv } });
  return { rc: r.status, out: r.stdout + r.stderr, priv };
}

test("WALLERRAND1 (e) narrowing table: kid / kid-place pickups and drops are rides; Dan errand / order pickups are not board items", () => {
  for (const s of ["Pick up Hayes", "Pick up Ainsley + a friend", "Drop Harris at practice", "Drop Hayes at school", "Pick up the boys", "Drop Kids at school"]) {
    const c = C.classify({ summary: s });
    assert.ok(c && c.kind === "leave" && c.ride === true, "ride: " + s + " -> " + JSON.stringify(c));
  }
  for (const s of ["Pick up Boulevard tees · order #258890", "Pick up Boulevard tees", "Pick up order #123456", "Pick up dry cleaning", "Storeco grocery pickup (#10000001)", "The Storeco Store #1111 — Print Pickup (4 items)", "Storeco Engraving — 2026 Keepsake Pickup"]) {
    assert.equal(C.classify({ summary: s }), null, "not a board item: " + s);
  }
});

test("WALLERRAND1 (b) a kid pickup on a day with one other timed event stays a ride, keeps its '<t> leave' detail, and passes findLeaks", () => {
  const d = ctDay(2);
  const { week } = buildWeek([custody(), ev("k1", "Pick up Hayes", d, "15:30"), ev("k2", "Ainsley watching the boys", d, "17:00")]);
  const q = week.boardStrip.queue;
  const ride = q.find((x) => /Pick up Hayes/.test(x.summary || x.place));
  assert.ok(ride, "kid pickup in queue: " + JSON.stringify(q));
  assert.equal(ride.kind, "leave");
  const other = q.find((x) => /Ainsley watching/.test(x.summary || x.place));
  assert.ok(other, "other same-day row in queue");
  assert.equal(other.detailHtml, "3:30 leave");
  const { out, leakTimes } = F.cleanFeed(week);
  assert.deepEqual(F.findLeaks(out, "", leakTimes), []);
  const w = runWrapper([custody(), ev("k1", "Pick up Hayes", d, "15:30"), ev("k2", "Ainsley watching the boys", d, "17:00")]);
  assert.equal(w.rc, 0, w.out);
  const pub = JSON.parse(readFileSync(join(w.priv, "kids-week.json"), "utf8"));
  assert.ok(pub.boardStrip.queue.some((x) => x.detailHtml === "3:30 leave"), "detail kept after publish");
});

test("WALLERRAND1 Boulevard tee pickup (Dan errand) never reaches kids-week.json or cal-live.json; wrapper rc 0", () => {
  const d = ctDay(2);
  const b = ev("b1", "Pick up Boulevard tees · order #258890", d, "16:30", { description: "Leave by: 4:15 PM" });
  const evs = [b, ev("k2", "Ainsley watching the boys", d, "17:00")];
  const { week } = buildWeek(evs);
  assert.ok(!/Boulevard|258890|tees/i.test(JSON.stringify(week)), JSON.stringify(week.boardStrip));
  assert.ok(!week.boardStrip.queue.some((x) => /leave\s*$/.test(x.detailHtml || "")));
  const w = runWrapper(evs);
  assert.equal(w.rc, 0, w.out);
  assert.ok(!/Boulevard|258890|tees/i.test(readFileSync(join(w.priv, "kids-week.json"), "utf8")));
  // Atlas 10:29 PM: also off cal-live.json (the wall is in the kids' sight)
  const cl = readFileSync(join(w.priv, "cal-live.json"), "utf8");
  assert.ok(!/Boulevard|258890|tees/i.test(cl), cl);
  assert.ok(JSON.parse(cl).upcomingLeaves.some((x) => /Ainsley watching/.test(x.summary)), "other event still on cal-live");
});

test("WALLERRAND1 (e) cal-live: kid / kid-place pickups stay on cal-live; Dan errand / order pickups are dropped", () => {
  const d = ctDay(2);
  const evs = [custody(), ev("b1", "Pick up Boulevard tees · order #258890", d, "16:30"), ev("b2", "Pick up order #123456", d, "11:00"),
    ev("b3", "Pick up dry cleaning", d, "12:00"), ev("b4", "The Storeco Store #1111 — Print Pickup (4 items)", d, "13:30"), ev("b5", "Storeco Engraving — 2026 Keepsake Pickup", d, "14:00"), ev("b6", "Storeco grocery pickup (#10000001)", d, "14:30"), ev("k1", "Pick up Hayes", d, "15:30"), ev("k3", "Drop Harris at practice", d, "18:00")];
  const w = runWrapper(evs);
  assert.equal(w.rc, 0, w.out);
  const sums = JSON.parse(readFileSync(join(w.priv, "cal-live.json"), "utf8")).upcomingLeaves.map((x) => x.summary);
  for (const s of ["Pick up Boulevard tees", "Pick up order", "Pick up dry cleaning", "The Storeco Store", "Storeco Engraving", "Hy-Vee"]) assert.ok(!sums.some((x) => x.startsWith(s)), "dropped from cal-live: " + s + " in " + JSON.stringify(sums));
  for (const s of ["Pick up Hayes", "Drop Harris at practice"]) assert.ok(sums.some((x) => x.startsWith(s)), "kept on cal-live: " + s + " in " + JSON.stringify(sums));
  const kw = readFileSync(join(w.priv, "kids-week.json"), "utf8");
  assert.ok(!/Boulevard|258890|dry cleaning|order #123456|Storeco Store|Print Pickup|Storeco Engraving|Keepsake Pickup|Hy-Vee|10000001/i.test(kw));
});

test("WALLERRAND1 (a) an orphan travel '<t> leave' detail (no kept same-day leave row) is flagged and the wrapper fails rc 4", () => {
  const d = ctDay(2);
  const orphan = { boardStrip: { place: "Boys drop", detailHtml: "", startIso: d + "T14:10:00.000Z", queue: [
    { place: "Boys drop", kind: "school_drop", time: "8:10", detailHtml: "11:15 leave", startIso: d + "T14:10:00.000Z", summary: "Hayes + Harris · school drop-off · 8:25" },
    { place: "Ainsley swim", kind: "sport", time: "5:00", detailHtml: "", startIso: d + "T23:00:00.000Z" },
  ] } };
  const { out, leakTimes } = F.cleanFeed(orphan);
  assert.ok(F.findLeaks(out, "", leakTimes).some((l) => /leave-detail/.test(l)), "orphan flagged");
  // same time on a kept leave row, but on ANOTHER CT day: still an orphan
  const otherDay = { boardStrip: { place: "x", startIso: d + "T14:10:00.000Z", queue: [
    { place: "Boys drop", kind: "school_drop", time: "8:10", detailHtml: "3:30 leave", startIso: d + "T14:10:00.000Z" },
    { place: "Pick up Hayes", kind: "leave", time: "3:30", detailHtml: "", startIso: ctDay(3) + "T21:30:00.000Z" },
  ] } };
  const c2 = F.cleanFeed(otherDay);
  assert.ok(F.findLeaks(c2.out, "", c2.leakTimes).some((l) => /leave-detail/.test(l)), "other-day match does not count");
  // same day, same time, but the matching row is not kind leave
  const notLeave = { boardStrip: { startIso: d + "T14:10:00.000Z", queue: [
    { place: "Boys drop", kind: "school_drop", time: "8:10", detailHtml: "5:00 leave", startIso: d + "T14:10:00.000Z" },
    { place: "Ainsley swim", kind: "sport", time: "5:00", startIso: d + "T23:00:00.000Z" },
  ] } };
  const c3 = F.cleanFeed(notLeave);
  assert.ok(F.findLeaks(c3.out, "", c3.leakTimes).some((l) => /leave-detail/.test(l)), "non-leave row does not count");
  // a bare check with no leakTimes fails closed
  const legit = { boardStrip: { startIso: d + "T23:00:00.000Z", queue: [
    { place: "Ainsley watching the boys", kind: "other", time: "5:00", detailHtml: "3:30 leave", startIso: d + "T23:00:00.000Z" },
    { place: "Pick up Hayes", kind: "leave", time: "3:30", startIso: d + "T21:30:00.000Z" },
  ] } };
  assert.ok(F.findLeaks(legit).some((l) => /leave-detail/.test(l)), "no leakTimes = fail closed");
  // the backstop CLI (--feeds) on a staged dir holding the orphan exits 1, which the wrapper turns into rc 4
  const od = mkdtempSync(join(tmpdir(), "wallerrand1-orphan-"));
  writeFileSync(join(od, "kids-week.json"), JSON.stringify(orphan));
  const oc = spawnSync("node", [join(root, "scripts/wall-dan-private-filter.mjs"), "--feeds", od], { encoding: "utf8" });
  assert.equal(oc.status, 1, oc.stdout + oc.stderr);
  assert.match(oc.stderr, /leave-detail/);

  assert.deepEqual(F.findLeaks(legit, "", new Set()), []);
});

test("WALLERRAND1 (c) collision: a kept non-travel leave sharing time t with a leaked travel row's leave time still fails", () => {
  const d = ctDay(2);
  const feed = {
    upcomingLeaves: [{ summary: "Dan flies home · leave 3:30", start: d + "T15:30:00" + CT }],
    boardStrip: { startIso: d + "T23:00:00.000Z", queue: [
      { place: "Ainsley watching the boys", kind: "other", time: "5:00", detailHtml: "3:30 leave", startIso: d + "T23:00:00.000Z" },
      { place: "Pick up Hayes", kind: "leave", time: "3:30", startIso: d + "T21:30:00.000Z" },
    ] },
  };
  const { out, leakTimes } = F.cleanFeed(feed);
  assert.ok(leakTimes.has("3:30"), "travel leave time remembered");
  assert.ok(out.boardStrip.queue.some((x) => x.kind === "leave" && x.time === "3:30"), "kid ride kept");
  assert.ok(F.findLeaks(out, "", leakTimes).some((l) => /leave-detail/.test(l)), "collision fails closed");
  // control: same feed without the travel row passes
  const ctl = structuredClone(feed); delete ctl.upcomingLeaves;
  const c = F.cleanFeed(ctl);
  assert.deepEqual(F.findLeaks(c.out, "", c.leakTimes), []);
});

test("WALLERRAND1 r2 (e) IL-148 / IL-149 table: veto first, place words only after at / from / to, nicknames + initials + group words ride", () => {
  /* IL-149 (Atlas 11:09 PM Dec 16): nicknames, initials and group words are kid rides */
  for (const s of ["Pick up the kiddos", "Pick up kids", "Pick up A + H", "Pick up A", "Pick up H", "Drop A at school", "Pick up H at practice",
    "Drop the boys at school", "Pick up Hayes from practice", "Pick up from school", "Drop off Harris"]) {
    const c = C.classify({ summary: s });
    assert.ok(c && c.kind === "leave" && c.ride === true, "ride: " + s + " -> " + JSON.stringify(c));
  }
  /* IL-148 (Alfred r1 D1): order / gift / present / donation veto runs first; a bare place word is not a ride */
  for (const s of ["Pick up Ainsley's Christmas gift", "Pick up practice jerseys order #4411", "Pick up school supplies", "Drop off toy donation",
    "Pick up Hayes party present", "Pick up kids' gifts", "Drop off at the Hayes Hardware", "Pick up A package", "Pick up practice jerseys"]) {
    const c = C.classify({ summary: s });
    assert.ok(!(c && c.ride === true), "not a ride: " + s + " -> " + JSON.stringify(c));
  }
  assert.equal(C.kidRideTarget("Pick up the kiddos"), true);
  assert.equal(C.kidRideTarget("Pick up Ainsley's Christmas gift"), false, "veto before the kid name");
});

test("WALLERRAND1 r2 IL-150 cal-months: the month board takes the same errand veto (errand / order pickups drop; kid rides stay)", () => {
  const dir = mkdtempSync(join(tmpdir(), "wallerrand1-cm-"));
  const home = join(dir, "home"); mkdirSync(join(home, ".config", "wardos"), { recursive: true });
  writeFileSync(join(home, ".config", "wardos", "privacy-scrub.tsv"), "# stand-in scrub rule\nQXSscrubstandin\tx\n");
  const np = join(dir, "names.tsv"); writeFileSync(np, "external\tSmith\npartner\tQxpartner\ncoparent\tQxcoparent\nschool\tQXS\n", { mode: 0o600 });
  const T = ["Pick up Boulevard tees · order #258890", "Pick up dry cleaning", "Pick up Ainsley's Christmas gift", "Pick up school supplies",
    "Drop off toy donation", "Pick up Hayes", "Pick up the kiddos", "Pick up A + H", "Drop Harris at practice", "Hayes basketball game"];
  const at = (h) => "2026-10-13T" + String(h).padStart(2, "0") + ":00:00-05:00";
  const items = T.map((s, i) => ({ id: "e" + i, summary: s, description: "#wall", status: "confirmed", start: { dateTime: at(8 + i) }, end: { dateTime: at(9 + i) } }));
  writeFileSync(join(dir, "ev.json"), JSON.stringify({ items }));
  /* admit every fixture word, so only the errand veto (never the CALMA1 vocab default-deny) can drop a row */
  const priv = join(home, ".local", "share", "wardos-private"); mkdirSync(priv, { recursive: true, mode: 0o700 });
  writeFileSync(join(priv, "kid-title-vocab.txt"), [...new Set(T.join(" ").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean))].join("\n") + "\n", { mode: 0o600 });
  const run = (src) => {
    const out = join(dir, "out-" + Math.random().toString(36).slice(2) + ".json");
    const r = spawnSync("python3", ["-B", src, out, join(dir, "ev.json")], { encoding: "utf8", cwd: root, env: { ...process.env, HOME: home, WARDOS_PRIVATE_NAMES: np } });
    assert.equal(r.status, 0, r.stderr);
    return Object.values(JSON.parse(readFileSync(out, "utf8")).days || {}).flatMap((d) => d.items || []).map((x) => x.l).join(" | ");
  };
  const got = run(join(root, "scripts/cal-months.py"));
  for (const w of ["Boulevard", "dry cleaning", "Christmas gift", "school supplies", "donation"]) assert.ok(!got.includes(w), "errand off cal-months: " + w + " in " + got);
  for (const w of ["Pick up Hayes", "kiddos", "A + H", "Drop Harris at practice", "basketball"]) assert.ok(got.includes(w), "kept on cal-months: " + w + " in " + got);
  /* RED: the same build without the veto line keeps the errands (proves the veto, not another law, drops them) */
  const src = readFileSync(join(root, "scripts/cal-months.py"), "utf8");
  const red = join(root, "scripts", ".il150-red-" + process.pid + ".py");
  writeFileSync(red, src.replace("    if errand_pickup(summ): continue", "    pass"));
  let gotRed; try { gotRed = run(red); } finally { spawnSync("rm", ["-f", red]); }
  assert.ok(/dry cleaning/.test(gotRed), "RED without the veto keeps the errand: " + gotRed);
});

test("TMPTRAP-CAL1: refresh wrapper honors scoped TMPDIR (never /tmp or read-only HOME) and leaves zero cal-scrubbed/cal-stage leftovers", () => {
  const dir = mkdtempSync(join(tmpdir(), "wallerrand1-tmptrap-"));
  const priv = join(dir, "priv"); mkdirSync(priv, { mode: 0o700 });
  const scopedTmp = join(dir, "tmp"); mkdirSync(scopedTmp, { mode: 0o700 });
  writeFileSync(join(priv, "kids-week.json"), JSON.stringify({ kids: {} }));
  const d = ctDay(2);
  const evs = [custody(), ev("k1", "Pick up Hayes", d, "15:30")];
  const dump = join(dir, "week.json"); writeFileSync(dump, JSON.stringify({ events: evs }));
  const r = spawnSync("bash", [join(root, "scripts/house-board-calendar-refresh.sh"), dump],
    { encoding: "utf8", env: { ...process.env, WARDOS_PRIVATE_DIR: priv, TMPDIR: scopedTmp } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const calTmp = join(scopedTmp, "wardos-cal-tmp");
  const leftovers = existsSync(calTmp) ? readdirSync(calTmp).filter((f) => /^cal-(?:scrubbed|mdrop|stage)-/.test(f)) : [];
  assert.deepEqual(leftovers, [], "zero cal-scrubbed/mdrop/stage leftovers in " + calTmp);
});

/* CALFILTER1 r2 · IL-160 (Alfred r1 FAIL D1): Dan-led pickups drop by default; retailer-named "<store> pickup" drops; kid pickups stay.
   IL-165 (Alfred r1 FAIL D2): "Hotel refundable cutoff — Feb trip" is Dan travel (wall-dan-private-filter.mjs), kid trips stay. */
const R2_ERRAND = ["Dan — Storeco Mart pickup + stamps", "Dan · Storeco Mart pickup + stamps", "Dan · Storeco Store pickup", "Dan — Storeco Store #1111 pickup",
  "Dan · Storeco Engraving pickup", "Dan — Storeco Engraving pickup", "Storeco Mart pickup + stamps", "The Storeco Store #1111 — Print Pickup (4 items)",
  "Storeco Engraving — 2026 Keepsake Pickup", "Storeco grocery pickup (#10000001)"];
const R2_KIDPU = ["Pick up Ainsley from soccer", "Hayes school pickup", "Kids bus pickup", "Dan — Hayes school pickup", "Dan · Kids bus pickup at their mom's"];
const R2_HOTEL = ["Hotel refundable cutoff — Feb trip", "Hotel refundable cutoff · Feb trip"];
const R2_KEEPTRIP = ["Ainsley · Japan trip info meeting", "Hayes field trip", "Kids · pack sports + clothes", "School field trip"];

test("CALFILTER1 r2 IL-160 table: Dan-led and retailer pickups are Dan errands; kid / school / custody pickups are not", async () => {
  for (const s of R2_ERRAND) {
    assert.equal(C.storePrefixedErrandPickup(s), true, "Dan errand: " + s);
    assert.equal(C.classify({ summary: s }), null, "not a board item: " + s);
  }
  for (const s of R2_KIDPU) assert.equal(C.storePrefixedErrandPickup(s), false, "kid pickup kept: " + s);
  for (const s of ["Pick up Ainsley from soccer"]) { const c = C.classify({ summary: s }); assert.ok(c && c.ride === true, "ride kept: " + s); }
  for (const s of ["Hayes school pickup", "Kids bus pickup", "Dan — Hayes school pickup"]) assert.ok(C.classify({ summary: s }), "kid row kept: " + s);
});

test("CALFILTER1 r2 IL-165 table: hotel / lodging / refundable cutoff / <Month> trip rows are Dan travel; kid and school trips are kept", async () => {
  const F = await import(join(root, "scripts/wall-dan-private-filter.mjs"));
  for (const s of [...R2_HOTEL, "Airbnb reservation cutoff", "Resort deposit due", "March trip"]) assert.equal(F.classifyTitle(s), "travel", "Dan travel: " + s);
  for (const s of [...R2_KEEPTRIP, "Hayes · hotel snack for the team", "field trip"]) assert.equal(F.classifyTitle(s), null, "kept: " + s);
});

test("CALFILTER1 r2 feeds: the 7:56 PM titles never reach kids-week, cal-live (nextLeave / boardStrip) or cal-months; kid pickups and kid trips stay", async () => {
  const d = ctDay(0), d1 = ctDay(1), d2 = ctDay(2);
  const evs = [custody(), ev("r1", "Dan — Storeco Mart pickup + stamps", d1, "12:55"), ev("r2", "Dan · Storeco Mart pickup + stamps", d1, "12:56"),
    ev("r3", "Dan — Storeco Store #1111 pickup", d1, "13:30"), ev("r4", "Dan · Storeco Engraving pickup", d1, "14:10"),
    ev("r5", "Hotel refundable cutoff — Feb trip", d2, "06:15"), ev("r6", "Hotel refundable cutoff · Feb trip", d2, "06:20"),
    ev("k1", "Pick up Ainsley from soccer", d2, "15:30"), ev("k2", "Hayes school pickup", d2, "15:15"), ev("k3", "Ainsley · Japan trip info meeting", d2, "19:00"),
    ev("k4", "Hayes field trip", d2, "09:00"), ev("k5", "Ainsley watching the boys", d2, "17:00")];
  const w = runWrapper(evs);
  assert.equal(w.rc, 0, w.out);
  const LEAK = [/Storeco Mart pickup/i, /stamps/i, /Storeco Store/i, /Storeco Engraving/i, /Hotel refundable/i, /Feb trip/i];
  for (const f of ["kids-week.json", "cal-live.json"]) {
    const s = readFileSync(join(w.priv, f), "utf8");
    for (const re of LEAK) assert.doesNotMatch(s, re, f + " clean of " + re);
  }
  const cl = JSON.parse(readFileSync(join(w.priv, "cal-live.json"), "utf8"));
  assert.doesNotMatch(JSON.stringify(cl.nextLeave || {}), /Target|Hotel/i, "nextLeave clean");
  assert.doesNotMatch(JSON.stringify(cl.boardStrip || {}), /Target|Hotel/i, "boardStrip clean");
  const kw = readFileSync(join(w.priv, "kids-week.json"), "utf8");
  const all = kw + JSON.stringify(cl);
  for (const re of [/Pick up Ainsley from soccer/, /Hayes school pickup/, /Japan trip info meeting/, /Hayes field trip/]) assert.match(all, re, "kid row stays: " + re);
});

test("CALFILTER1 r2 cal-months: Dan-led and retailer pickups drop from the month board; kid pickups stay", () => {
  const T = ["Dan — Storeco Mart pickup + stamps", "Dan · Storeco Mart pickup + stamps", "Dan · Storeco Store pickup", "Dan — Storeco Store #1111 pickup",
    "Dan · Storeco Engraving pickup", "Dan — Storeco Engraving pickup", "Storeco Mart pickup + stamps", "Pick up Ainsley from soccer", "Hayes school pickup",
    "Kids bus pickup", "Dan — Hayes school pickup", "Library hold pickup"];
  const run = runMonths(T);
  const got = run(join(root, "scripts/cal-months.py"));
  for (const w of ["Storeco Mart pickup", "stamps", "Storeco Store", "Storeco Engraving"]) assert.ok(!got.includes(w), "Dan errand off cal-months: " + w + " in " + got);
  for (const w of ["Pick up Ainsley from soccer", "Hayes school pickup", "Kids bus pickup", "Hayes school pickup", "Library hold pickup"]) assert.ok(got.includes(w), "kept on cal-months: " + w + " in " + got);
});

function runMonths(T) {
  const dir = mkdtempSync(join(tmpdir(), "calfilter1-cm-"));
  const home = join(dir, "home"); mkdirSync(join(home, ".config", "wardos"), { recursive: true });
  writeFileSync(join(home, ".config", "wardos", "privacy-scrub.tsv"), "# stand-in scrub rule\nQXSscrubstandin\tx\n");
  const np = join(dir, "names.tsv"); writeFileSync(np, "external\tSmith\npartner\tQxpartner\ncoparent\tQxcoparent\nschool\tQXS\n", { mode: 0o600 });
  const priv = join(home, ".local", "share", "wardos-private"); mkdirSync(priv, { recursive: true, mode: 0o700 });
  const at = (h) => "2026-10-13T" + String(h).padStart(2, "0") + ":00:00-05:00";
  const items = T.map((s, i) => ({ id: "e" + i, summary: s, status: "confirmed", description: "#wall", start: { dateTime: at(6 + i) }, end: { dateTime: at(7 + i) } }));
  writeFileSync(join(dir, "ev.json"), JSON.stringify({ items }));
  writeFileSync(join(priv, "kid-title-vocab.txt"), [...new Set(T.join(" ").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean))].join("\n") + "\n", { mode: 0o600 });
  const run = (src) => {
    const out = join(dir, "out-" + Math.random().toString(36).slice(2) + ".json");
    const r = spawnSync("python3", ["-B", src, out, join(dir, "ev.json")], { encoding: "utf8", cwd: root, env: { ...process.env, HOME: home, WARDOS_PRIVATE_NAMES: np } });
    assert.equal(r.status, 0, r.stderr);
    return Object.values(JSON.parse(readFileSync(out, "utf8")).days || {}).flatMap((x) => x.items || []).map((x) => x.l).join(" | ");
  };
  return run;
}

/* CALFILTER1 r2 · 9:54 PM CT dry-run leaks (Atlas ask): "Call to verify pickups — Storeco Store + Storeco Engraving" (Dan errand),
   "Islandia: last full day to book Resort X (if choosing it)" and "Resort X refund cutoff — only if booking it for Feb"
   (Dan travel, wall-dan-private-filter.mjs). Kid / school rows naming a trip or a refund stay. */
const R954_ERRAND = ["Call to verify pickups — Storeco Store + Storeco Engraving", "Call to verify pickups · Storeco Store + Storeco Engraving"];
const R954_TRAVEL = ["Islandia: last full day to book Resort X (if choosing it)", "Resort X refund cutoff — only if booking it for Feb",
  "Resort X refund cutoff · only if booking it for Feb", "Hotel refundable cutoff — Feb trip"];
const R954_KEEP = ["Ainsley · Islandia project for school", "Hayes field trip to Resort X", "Kids · refund cutoff for the book fair", "Ainsley · Japan trip info meeting"];

test("CALFILTER1 r2 9:54 PM table: pickup-confirm errand and Islandia / Resort X refund rows are Dan private; kid / school rows stay", async () => {
  for (const s of R954_ERRAND) {
    assert.equal(C.storePrefixedErrandPickup(s), true, "Dan errand: " + s);
    assert.equal(C.classify({ summary: s }), null, "not a board item: " + s);
  }
  for (const s of R954_TRAVEL) assert.equal(F.classifyTitle(s), "travel", "Dan travel: " + s);
  for (const s of R954_KEEP) assert.equal(F.classifyTitle(s), null, "kept: " + s);
  for (const s of ["Kids — pickup at their mom's · 3:05", "Hayes + Harris — QXS pickup · 3:45"]) assert.equal(C.storePrefixedErrandPickup(s), false, "kid pickup kept: " + s);
});

test("CALFILTER1 r2 9:54 PM feeds: the pickup-confirm, Islandia and Resort X rows never reach kids-week, cal-live (nextLeave / boardStrip) or cal-months; kid rows stay", async () => {
  const d1 = ctDay(1), d2 = ctDay(2);
  const evs = [custody(), ev("n1", "Call to verify pickups — Storeco Store + Storeco Engraving", d1, "09:00"),
    ev("n2", "Dan — Storeco Mart pickup + stamps", d1, "12:55"), ev("n3", "Dan — Storeco Store #1111 pickup", d1, "13:30"), ev("n4", "Dan — Storeco Engraving pickup", d1, "14:10"),
    ev("n5", "Islandia: last full day to book Resort X (if choosing it)", d2, "09:30"), ev("n6", "Resort X refund cutoff — only if booking it for Feb", d2, "06:15"),
    ev("k1", "Pick up Ainsley from soccer", d2, "15:30"), ev("k2", "Hayes school pickup", d2, "15:15"), ev("k3", "Ainsley · Japan trip info meeting", d2, "19:00"),
    ev("k4", "Hayes field trip", d2, "09:00")];
  const w = runWrapper(evs);
  assert.equal(w.rc, 0, w.out);
  const LEAK = [/verify pickups/i, /Storeco Mart pickup/i, /stamps/i, /Storeco Store/i, /Storeco Engraving/i, /Islandia/i, /Resort X/i, /refund cutoff/i];
  for (const f of ["kids-week.json", "cal-live.json"]) {
    const s = readFileSync(join(w.priv, f), "utf8");
    for (const re of LEAK) assert.doesNotMatch(s, re, f + " clean of " + re);
  }
  const cl = JSON.parse(readFileSync(join(w.priv, "cal-live.json"), "utf8"));
  assert.doesNotMatch(JSON.stringify([cl.nextLeave || {}, cl.boardStrip || {}]), /verify pickups|Target|Islandia|Resort X/i, "nextLeave / boardStrip clean");
  const all = readFileSync(join(w.priv, "kids-week.json"), "utf8") + JSON.stringify(cl);
  for (const re of [/Pick up Ainsley from soccer/, /Hayes school pickup/, /Japan trip info meeting/, /Hayes field trip/]) assert.match(all, re, "kid row stays: " + re);
});

test("CALFILTER1 r2 9:54 PM cal-months: the pickup-confirm errand drops from the month board; kid pickups stay", async () => {
  const T = ["Call to verify pickups — Storeco Store + Storeco Engraving", "Pick up Ainsley from soccer", "Hayes school pickup", "Kids bus pickup"];
  const got = runMonths(T)(join(root, "scripts/cal-months.py"));
  for (const w of ["verify pickups", "Storeco Store", "Storeco Engraving"]) assert.ok(!got.includes(w), "errand off cal-months: " + w + " in " + got);
  const MF = F;
  for (const s of ["Islandia: last full day to book Resort X (if choosing it)", "Resort X refund cutoff — only if booking it for Feb"]) assert.equal(MF.classifyTitle(s), "travel", "month backstop drops: " + s);
  for (const w of ["Pick up Ainsley from soccer", "Hayes school pickup", "Kids bus pickup"]) assert.ok(got.includes(w), "kept on cal-months: " + w + " in " + got);
});
