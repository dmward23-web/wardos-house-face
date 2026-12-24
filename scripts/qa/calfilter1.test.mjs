/* CALFILTER1 · IL-160 store-prefixed errand pickups (WALLERRAND1 widened across calendar-refresh.mjs, cal-from-events.mjs, cal-months.py)
   + IL-162 lawn / landscaping / leaf-removal contractor class (cal-from-events.mjs isContractorWork). Synthetic data only.
   Run: node --test scripts/qa/calfilter1.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
process.env.WARDOS_WALL_TERMS = new URL("./wall-terms-synthetic.json", import.meta.url).pathname;   /* CALFILTER1 r3 · made-up terms only */

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const C = await import(pathToFileURL(join(root, "scripts/calendar-refresh.mjs")).href);
const E = await import(pathToFileURL(join(root, "scripts/cal-from-events.mjs")).href);

const CT = "-06:00";
function ctDay(offset) {
  const d = new Date(Date.now() + offset * 86400000);
  return d.toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
}
const custody = () => ({ id: "cust", summary: "Kids with Dan", status: "confirmed",
  start: { dateTime: ctDay(0) + "T00:00:00" + CT, timeZone: "America/Chicago" }, end: { dateTime: ctDay(6) + "T23:00:00" + CT, timeZone: "America/Chicago" } });
const ev = (id, summary, day, hm, extra = {}) => ({ id, summary, status: "confirmed",
  start: { dateTime: day + "T" + hm + ":00" + CT, timeZone: "America/Chicago" },
  end: { dateTime: day + "T" + hm.slice(0, 3) + String(Math.min(59, +hm.slice(3) + 30)).padStart(2, "0") + ":00" + CT, timeZone: "America/Chicago" }, ...extra });

const STORE = ["Storeco grocery pickup (#10000001)", "Storeco grocery pickup (#10000001) · 10:30–11:00a", "Target drive up pickup",
  "CVS pharmacy pickup", "Storeco grocery pickup", "Target order pickup", "CVS Rx pickup", "Walgreens prescription pickup", "Costco curbside pickup",
  "Storeco grocery pick-up", "Amazon order pickup", "The Storeco Store #1111 — Print Pickup (4 items)", "Storeco Engraving — 2026 Keepsake Pickup"];
const KID = ["Pick up Ainsley from swim", "Harris soccer pickup", "Kids school pickup", "Pick up kids at their mom's", "Harris basketball pickup",
  "Pick up Hayes", "Hayes basketball pickup", "Ainsley swim pickup", "Kids carpool pickup", "Drop Harris at practice", "Pick up the kiddos",
  "Soccer practice pickup", "School pickup", "Pickup", "Swim order pickup", "A + H grocery pickup",
  "Library hold pickup", "– pickup order"];

function runWrapper(events, wide) {
  const dir = mkdtempSync(join(tmpdir(), "calfilter1-w-"));
  const priv = join(dir, "priv"); mkdirSync(priv, { mode: 0o700 });
  writeFileSync(join(priv, "kids-week.json"), JSON.stringify({ kids: {} }));
  const dump = join(dir, "week.json"); writeFileSync(dump, JSON.stringify({ events }));
  const args = [join(root, "scripts/house-board-calendar-refresh.sh"), dump];
  if (wide) { const w = join(dir, "wide.json"); writeFileSync(w, JSON.stringify(wide)); args.push("--months", w); }
  const r = spawnSync("bash", args, { encoding: "utf8", env: { ...process.env, WARDOS_PRIVATE_DIR: priv } });
  return { rc: r.status, out: r.stdout + r.stderr, priv, dir };
}

test("IL-160 table: store-prefixed pickups are Dan errands in calendar-refresh.mjs (classify null, storePrefixedErrandPickup true)", () => {
  assert.equal(typeof C.storePrefixedErrandPickup, "function");
  for (const s of STORE) {
    assert.equal(C.storePrefixedErrandPickup(s), true, "store errand: " + s);
    assert.equal(C.classify({ summary: s }), null, "not a board item: " + s);
  }
});

test("IL-160 negative controls: kid / school / practice / swim / soccer / basketball / carpool pickups are never store errands", () => {
  for (const s of KID) assert.equal(C.storePrefixedErrandPickup(s), false, "not a store errand: " + s);
  for (const s of ["Pick up Ainsley from swim", "Pick up kids at their mom's", "Pick up Hayes", "Drop Harris at practice", "Pick up the kiddos"]) {
    const c = C.classify({ summary: s });
    assert.ok(c && c.kind === "leave" && c.ride === true, "ride kept: " + s + " -> " + JSON.stringify(c));
  }
  for (const s of ["Harris soccer pickup", "Kids school pickup", "Harris basketball pickup"]) assert.ok(C.classify({ summary: s }), "kid row kept: " + s);
  /* a store-prefixed title that also names a kid stays a kid row */
  assert.equal(C.storePrefixedErrandPickup("Harris grocery pickup"), false);
  /* the existing "Pick up" / "Drop"-led WALLERRAND1 rule is unchanged */
  assert.equal(C.classify({ summary: "Pick up dry cleaning" }), null);
  assert.equal(C.storePrefixedErrandPickup("Pick up Boulevard tees · order #258890"), false, "led titles stay on the old rule");
});

test("IL-160 feeds: store-prefixed pickups never reach kids-week.json (kids.dan.today) or cal-live.json; kid pickups stay; wrapper rc 0", () => {
  const d = ctDay(0), d2 = ctDay(2);
  const evs = [custody(), ev("s1", "Storeco grocery pickup (#10000001)", d, "10:30"), ev("s2", "Target order pickup", d2, "11:00"),
    ev("s3", "CVS Rx pickup", d2, "12:00"), ev("s4", "Target drive up pickup", d2, "13:00"), ev("s5", "CVS pharmacy pickup", d2, "14:00"),
    ev("s6", "The Storeco Store #1111 — Print Pickup (4 items)", d2, "13:30"), ev("s7", "Storeco Engraving — 2026 Keepsake Pickup", d2, "14:00"),
    ev("k1", "Pick up Hayes", d2, "15:30"), ev("k2", "Ainsley watching the boys", d2, "17:00")];
  /* CALFILTER1 r3: every row is marked wall-safe, so default-deny lets it through and only the errand vetoes can drop it */
  for (const e of evs.slice(1)) e.description = "#wall";
  const w = runWrapper(evs);
  assert.equal(w.rc, 0, w.out);
  const kw = readFileSync(join(w.priv, "kids-week.json"), "utf8");
  const cl = readFileSync(join(w.priv, "cal-live.json"), "utf8");
  for (const re of [/Hy-Vee/i, /Target order/i, /CVS Rx/i, /drive up/i, /pharmacy/i, /10000001/, /Storeco Store/i, /Print Pickup/i, /Storeco Engraving/i, /Keepsake Pickup/i, /pickup \(\)/i]) {
    assert.doesNotMatch(kw, re, "kids-week clean of " + re);
    assert.doesNotMatch(cl, re, "cal-live clean of " + re);
  }
  assert.doesNotMatch(w.out, /calgate drop|left [1-9]/, "the source filters drop them; the last gate has nothing left to do");
  assert.match(kw, /Pick up Hayes/, "kid ride stays in kids-week");
  assert.match(cl, /Pick up Hayes/, "kid ride stays on cal-live");
});

function runMonths(T) {
  const dir = mkdtempSync(join(tmpdir(), "calfilter1-cm-"));
  const home = join(dir, "home"); mkdirSync(join(home, ".config", "wardos"), { recursive: true });
  writeFileSync(join(home, ".config", "wardos", "privacy-scrub.tsv"), "# stand-in scrub rule\nQXSscrubstandin\tx\n");
  const np = join(dir, "names.tsv"); writeFileSync(np, "external\tSmith\npartner\tQxpartner\ncoparent\tQxcoparent\nschool\tQXS\n", { mode: 0o600 });
  const priv = join(home, ".local", "share", "wardos-private"); mkdirSync(priv, { recursive: true, mode: 0o700 });
  const at = (h) => "2026-10-13T" + String(h).padStart(2, "0") + ":00:00-05:00";
  const items = T.map((s, i) => ({ id: "e" + i, summary: s, description: "#wall", status: "confirmed", start: { dateTime: at(6 + i) }, end: { dateTime: at(7 + i) } }));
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

test("IL-160 cal-months: store-prefixed pickups drop from the month board; kid pickups stay", () => {
  const T = ["Storeco grocery pickup (#10000001)", "Target order pickup", "CVS Rx pickup", "Target drive up pickup", "CVS pharmacy pickup",
    "The Storeco Store #1111 — Print Pickup (4 items)", "Storeco Engraving — 2026 Keepsake Pickup",
    "Pick up Hayes", "Pick up the kiddos", "Drop Harris at practice", "Hayes basketball game", "Kids school pickup", "Swim order pickup", "A + H grocery pickup", "Library hold pickup", "– pickup order"];
  const run = runMonths(T);
  const got = run(join(root, "scripts/cal-months.py"));
  for (const w of ["Hy-Vee", "Target order", "CVS Rx", "drive up", "pharmacy", "Storeco Store", "Print Pickup", "Storeco Engraving", "Keepsake Pickup"]) assert.ok(!got.includes(w), "store errand off cal-months: " + w + " in " + got);
  for (const w of ["Pick up Hayes", "kiddos", "Drop Harris at practice", "basketball game", "Kids school pickup", "Swim order pickup", "A + H grocery pickup", "Library hold pickup", "pickup order"]) assert.ok(got.includes(w), "kept on cal-months: " + w + " in " + got);
});

test("IL-162 isContractorWork: leaf removal / landscaping / yard work / lawn care / lawn service are contractor class; Lawrence never is", () => {
  for (const s of ["Leaf removal - K&K Green Grass via LawnStarter", "Leaf removal - K&K Green Grass via LawnStarter (Tue Dec 22)", "Landscaping crew",
    "Yard work", "Lawn care", "Lawn service", "Leaf-removal crew", "LawnStarter visit", "Landscaper"]) {
    assert.equal(E.isContractorWork({ summary: s }), true, "contractor: " + s);
  }
  for (const s of ["Lawrence", "Lawrence soccer game", "Trip to Lawrence", "Lawrenceville trip", "Yard sale", "Leaf pile jump", "Hayes basketball · away",
    "Ainsley painting class", "Dan · Costco run"]) {
    assert.equal(E.isContractorWork({ summary: s }), false, "not contractor: " + s);
  }
  /* MUST-KEEP: a family-led title is never classed by trade word */
  assert.equal(E.isContractorWork({ summary: "Harris — yard work chart" }), false);
});

test("IL-162 Next Up: a leaf-removal row never leads cal-live Next Up but stays in upcomingLeaves", () => {
  const H = 3600e3, now = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  const e2 = (id, summary, ms) => ({ id, summary, status: "confirmed", eventType: "default", start: { dateTime: iso(ms) }, end: { dateTime: iso(ms + H) } });
  const dir = mkdtempSync(join(tmpdir(), "calfilter1-jn-"));
  const evp = join(dir, "events.json"), out = join(dir, "cal-live.json");
  writeFileSync(evp, JSON.stringify({ events: [e2("cf-a", "Leaf removal - K&K Green Grass via LawnStarter", now + 1 * H), e2("cf-b", "Landscaping crew", now + 2 * H),
    e2("cf-c", "Hardware store run", now + 5 * H)] }));
  const r = spawnSync(process.execPath, [join(root, "scripts/cal-from-events.mjs"), "--events", evp, "--out", out], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const cal = JSON.parse(readFileSync(out, "utf8"));
  assert.equal(cal.nextLeave && cal.nextLeave.id, "cf-c", JSON.stringify(cal.nextLeave));
  assert.ok(cal.upcomingLeaves.some((x) => x.id === "cf-a"), "contractor row stays in upcomingLeaves");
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
  const F = await import(pathToFileURL(join(root, "scripts/wall-dan-private-filter.mjs")).href);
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

/* CALFILTER1 r2 · 9:54 PM CT dry-run leaks (Atlas ask): "Call to verify pickups — Storeco Store + Storeco Engraving" (Dan errand),
   "Islandia: last full day to book Resort X (if choosing it)" and "Resort X refund cutoff — only if booking it for Feb"
   (Dan travel, wall-dan-private-filter.mjs). Kid / school rows naming a trip or a refund stay. */
const R954_ERRAND = ["Call to verify pickups — Storeco Store + Storeco Engraving", "Call to verify pickups · Storeco Store + Storeco Engraving"];
const R954_TRAVEL = ["Islandia: last full day to book Resort X (if choosing it)", "Resort X refund cutoff — only if booking it for Feb",
  "Resort X refund cutoff · only if booking it for Feb", "Hotel refundable cutoff — Feb trip"];
const R954_KEEP = ["Ainsley · Islandia project for school", "Hayes field trip to Resort X", "Kids · refund cutoff for the book fair", "Ainsley · Japan trip info meeting"];

test("CALFILTER1 r2 9:54 PM table: pickup-confirm errand and Islandia / Resort X refund rows are Dan private; kid / school rows stay", async () => {
  const F = await import(pathToFileURL(join(root, "scripts/wall-dan-private-filter.mjs")).href);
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
  const MF = await import(pathToFileURL(join(root, "scripts/wall-dan-private-filter.mjs")).href);
  for (const s of ["Islandia: last full day to book Resort X (if choosing it)", "Resort X refund cutoff — only if booking it for Feb"]) assert.equal(MF.classifyTitle(s), "travel", "month backstop drops: " + s);
  for (const w of ["Pick up Ainsley from soccer", "Hayes school pickup", "Kids bus pickup"]) assert.ok(got.includes(w), "kept on cal-months: " + w + " in " + got);
});
