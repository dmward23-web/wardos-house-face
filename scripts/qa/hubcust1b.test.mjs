/* HUBCUST1 r2b (Atlas 7:02 CT, Dec 6 2026, item 3, no carry) · cleanFeed("kids-week") never drops a kid's whole record.
   Before: a kid record (kids.harris) was tested as one row; a therapy word in its own appointmentsEmpty placeholder made
   rowTherapy true and the whole Harris object was dropped, so his board painted no week strip and no schedule on the live feed.
   Now a kid record is walked field by field. Rule B still holds on a boy's own record: a health word in a free line blanks
   that line (the board then shows its own neutral fallback). A plain object under the kid that is not a kid record still drops.
   Each layer has its own red. Fixtures are neutral (Qz*, Qh##). */
import { assertSealed, TEMP_HOME } from "./temp-home.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
assertSealed();
const LAW_SRC = fs.readFileSync(path.join(ROOT, "house-face-law.js"), "utf8");
const DISPLAY_SRC = fs.readFileSync(path.join(ROOT, "house-event-display.js"), "utf8");
const KEEP_KID = "if (!(KID && childSlot && kidContainer(v[k])) && (rowDress(v[k])";
const CONT_OFF = (s) => s.replace(KEEP_KID, "if ((rowDress(v[k])");
const BH_OFF = (s) => s.replace('KIDHEALTH_ON && kidOn(slot) && boyHealthText(v)) return "";', 'KIDHEALTH_ON && kidOn(slot) && false) return "";');
/* HUBCUST1 r2c reds (Alfred 8:48 finding 4): r2b's boy-only health blank, r2b's health class without clinic, and no dress blank */
const R2B_BOYONLY = (s) => s.replace('KIDHEALTH_ON && kidOn(slot) && boyHealthText(v)) return "";', 'KIDHEALTH_ON && KID && slot === "boy" && boyHealthText(v)) return "";');
const NO_CLINIC = (s) => s.replace("|clinical|\\bclinics?\\b|speech|", "|clinical|speech|");
const DRESS_OFF = (s) => s.replace("var KIDHEALTH_ON = true, KIDDRESS_ON = true;", "var KIDHEALTH_ON = true, KIDDRESS_ON = false;");

function law(edit, names) {
  const src = edit ? edit(LAW_SRC) : LAW_SRC;
  if (edit) assert.notEqual(src, LAW_SRC, "red edit did not apply");
  const ctx = { window: {}, console };
  ctx.globalThis = ctx;
  if (names) ctx.window.WARDOS_PRIVATE_NAMES = { coparent: ["Qzcopa"] };
  vm.createContext(ctx);
  vm.runInContext(DISPLAY_SRC, ctx);
  vm.runInContext(src, ctx);
  return ctx.window.HouseFaceLaw;
}
const HEALTH_EMPTY = "No doctor stuff on your board \u00b7 Qh02 play time!!! More play time.";
function kid(id, extra) {
  return Object.assign({ id, name: "Qz" + id, theme: "block", today: [{ when: "Today \u00b7 4:00 PM", what: "Qzkid soccer Qh01", kind: "sport", tone: "act", hint: "Northside field" }],
    quests: [{ id: id.slice(0, 3) + "-bed", what: "Qh05 make bed", stars: 1, cadence: "daily" }, { id: id.slice(0, 3) + "-pack", what: "Qh06 pack bag", stars: 1, cadence: "daily" }],
    school: [], sports: [], fun: [], missions: [], appointments: [], streakLabel: "Qh03 streak" }, extra || {});
}
export function fixture() {
  return { status: "live", kids: {
    harris: kid("harris", { appointmentsEmpty: HEALTH_EMPTY }),
    hayes: kid("hayes", { appointmentsEmpty: "No appointments. Qh07 go play." }),
    ainsley: kid("ainsley", { appointmentsEmpty: "No appointments on your board." }),
    dan: { week: [{ when: "Thu \u00b7 6:00 PM", what: "Qzteam dinner Qd01" }] } } };
}
const clean = (L, f) => L.cleanFeed("kids-week", f || fixture());

test("r2b: the boy's record survives a health word in its own placeholder; its rows and quests are kept", () => {
  const o = clean(law());
  assert.ok(o.kids.harris, "kids.harris dropped whole");
  assert.equal(o.kids.harris.today.length, 1);
  assert.match(o.kids.harris.today[0].what, /Qh01/);
  assert.deepEqual(JSON.parse(JSON.stringify(o.kids.harris.quests.map((q) => q.what))), ["Qh05 make bed", "Qh06 pack bag"]);
  assert.deepEqual(Object.keys(o.kids).sort(), ["ainsley", "dan", "harris", "hayes"]);
});
test("r2b RED: with the kid-record walk off, the same feed drops Harris whole (the live bug)", () => {
  const o = clean(law(CONT_OFF));
  assert.equal(o.kids.harris, undefined, "red must reproduce the drop");
  assert.ok(o.kids.hayes, "Hayes (no health word) stayed, as on the live feed");
});
test("r2b Rule B: the health placeholder line blanks on a boy's record; soft lines and other kids keep theirs", () => {
  const o = clean(law());
  assert.equal(o.kids.harris.appointmentsEmpty, "");
  assert.doesNotMatch(JSON.stringify(o.kids.harris), /doctor/i);
  assert.match(o.kids.hayes.appointmentsEmpty, /Qh07 go play/);
  assert.match(o.kids.ainsley.appointmentsEmpty, /No appointments/);
});
test("r2b Rule B RED: with the boy health line check off, the placeholder health word reaches Harris's record", () => {
  const o = clean(law(BH_OFF));
  assert.match(String(o.kids.harris.appointmentsEmpty), /doctor/i);
});
test("r2b: a custody line inside a kid record blanks; the record and its rows stay", () => {
  for (const id of ["harris", "hayes"]) {
    const f = fixture(); f.kids[id].streakLabel = "Qzkid at Qzcopa's house";
    const o = clean(law(null, true), f);
    assert.ok(o.kids[id], id + " dropped whole on a custody line");
    assert.equal(o.kids[id].streakLabel, "", id + " custody line shows");
    assert.equal(o.kids[id].today.length, 1);
  }
});
test("r2b control: a plain object (not a kid record) under a kid with a therapy line still drops", () => {
  const f = fixture(); f.kids.harris.card = { label: "Qzkid speech check Qh09" };
  const o = clean(law(), f);
  assert.ok(o.kids.harris);
  assert.equal(o.kids.harris.card, undefined);
  assert.doesNotMatch(JSON.stringify(o), /Qh09/);
});

/* HUBCUST1 r2c (Alfred 8:48 finding 4, Atlas 8:50) · the walked kid record's free lines: Rule B health lines blank on EVERY kid
   (Ainsley too), the soft words plus a clinic blank, and colour-day / Wear lines blank. Each class has its own red; the record,
   its rows and quests stay, and the controls keep showing. Fixtures are neutral (Qz*, Qh##, Northside). */
const FREE = ["note", "hint", "nextLabel", "appointmentsEmpty"];
const AINS_HEALTH = ["sessions with Dr Qzdoc", "appointments with your provider", "OT appointments", "Qh11 speech check", "No doctor visits Qh12"];
const CLINIC = ["appointments at Northside Clinic", "sessions at the clinic", "Qh13 clinic visit appointments"];
const DRESSL = ["Red Day", "Orange Day", "Wear navy", "wear your Qh14 shirt", "Color Day"];
const KEEP = ["PJ Day Qh15", "Spirit Day Qh16", "Appointment", "No appointments on your board.", "Qh17 handball", "Qh18 handstand"];
function freeRun(L, slot, line) {
  const f = fixture(); for (const k of FREE) f.kids[slot][k] = line;
  const o = clean(L, f), r = o.kids[slot];
  assert.ok(r, slot + " dropped whole");
  assert.equal(r.today.length, 1, slot + " lost its row");
  assert.equal(r.quests.length, 2, slot + " lost its quests");
  return FREE.map((k) => String(r[k] == null ? "" : r[k]));
}
const blank = (vals) => vals.every((v) => v === "");
test("r2c: health lines blank on all three kids' records (Ainsley too); the records and their rows stay", () => {
  const L = law();
  for (const slot of ["ainsley", "harris", "hayes"]) for (const line of AINS_HEALTH.concat(CLINIC)) assert.ok(blank(freeRun(L, slot, line)), slot + " shows a health line #" + line.length);
});
test("r2c RED: with r2b's boy-only health blank, the health lines reach Ainsley's record and only hers", () => {
  const L = law(R2B_BOYONLY);
  for (const line of AINS_HEALTH) assert.ok(!blank(freeRun(L, "ainsley", line)), "red did not fire #" + line.length);
  for (const line of AINS_HEALTH) assert.ok(blank(freeRun(L, "harris", line)));
});
test("r2c RED: without clinic in the health class, 'appointments/sessions + clinic' reaches the boys' records", () => {
  const L = law(NO_CLINIC);
  for (const slot of ["harris", "hayes"]) for (const line of CLINIC) assert.ok(!blank(freeRun(L, slot, line)), "red did not fire " + slot);
});
test("r2c: colour-day and Wear lines blank on every kid's record; RED with the kid dress blank off they show", () => {
  const L = law(), R = law(DRESS_OFF);
  for (const slot of ["ainsley", "harris", "hayes"]) for (const line of DRESSL) {
    assert.ok(blank(freeRun(L, slot, line)), slot + " shows a dress line #" + line.length);
    assert.ok(!blank(freeRun(R, slot, line)), "dress red did not fire " + slot + " #" + line.length);
  }
});
test("r2c controls: PJ / spirit days, a bare Appointment, a no-appointments line, handball and handstand still show on every kid", () => {
  const L = law();
  for (const slot of ["ainsley", "harris", "hayes"]) for (const line of KEEP) assert.deepEqual(freeRun(L, slot, line), FREE.map(() => line), slot + " lost a control #" + line.length);
});
test("r2c: Dad's own record is not a kid slot (his lines keep isCustody only, as on base)", () => {
  const L = law(), f = fixture();
  f.kids.dan = { today: [{ when: "Thu \u00b7 6:00 PM", what: "Qzteam dinner Qd01" }], note: "Qh19 sessions with Dr Qzdoc", hint: "Red Day Qh20" };
  const o = clean(L, f);
  assert.ok(o.kids.dan, "dan dropped whole");
  assert.equal(o.kids.dan.today.length, 1);
  assert.equal(o.kids.dan.note, "Qh19 sessions with Dr Qzdoc"); assert.equal(o.kids.dan.hint, "Red Day Qh20");
});

/* browser: kid-harris.html at 1920x1080 DPR 1 paints Harris's week strip and feed quests from the private kids-week route */
const NO_BROWSER = process.env.QA_NO_BROWSER === "1";
let pp = null; if (!NO_BROWSER) for (const base of [import.meta.url, (process.env.WARDOS_DEPS || "/nonexistent") + "/"]) { try { pp = createRequire(base)("puppeteer-core"); break; } catch (_) {} }
const CHROME = NO_BROWSER ? null : (process.env.CHROME_PATH || (fs.existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : null));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".jpg": "image/jpeg" };
async function serve(lawSrc) {
  const srv = http.createServer((q, r) => {
    const rel = decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/^\/+/, "");
    if (rel === "api/private/kids-week.json") { r.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }); return r.end(JSON.stringify(fixture())); }
    if (rel.startsWith("api/private/") || rel.startsWith("data/") || rel === "kids-week.json") { r.writeHead(404); return r.end(); }
    if (rel === "house-face-law.js") { r.writeHead(200, { "content-type": "text/javascript" }); return r.end(lawSrc); }
    const f = path.join(ROOT, path.normalize(rel || "index.html").replace(/^(\.\.(\/|\\|$))+/, ""));
    fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); r.end(b); });
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok)); return { srv, base: "http://127.0.0.1:" + srv.address().port };
}
async function paint(lawSrc) {
  const { srv, base } = await serve(lawSrc);
  const ud = fs.mkdtempSync(path.join(TEMP_HOME, "hc1b-chrome-"));
  const b = await pp.launch({ executablePath: CHROME, args: ["--no-sandbox"], userDataDir: ud });
  try {
    const g = await b.newPage(); await g.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
    await g.evaluateOnNewDocument(() => { try { localStorage.setItem("wardos-private-feed-token", "test-token-0123456789abcdef"); } catch (e) {} });
    await g.goto(`${base}/kid-harris.html?now=${encodeURIComponent("2026-12-06T09:00:00-06:00")}&freeze=1&pfBase=${encodeURIComponent(base)}`, { waitUntil: "domcontentloaded", timeout: 90000 });
    try { await g.waitForFunction(() => /Qh05/.test(document.body.innerText), { timeout: 15000 }); } catch (_) { /* red path: measured below */ }
    return await g.evaluate(() => ({ text: document.body.innerText, quests: (document.querySelector("[data-mount-quests]") || {}).innerText || "",
      days: [...document.querySelectorAll(".sec-schedule.consume-sched *")].filter((el) => !el.children.length && /^\s*\d{1,2}\s*$/.test(el.textContent)).length }));
  } finally { await b.close(); srv.close(); fs.rmSync(ud, { recursive: true, force: true }); }
}
test("r2b browser: puppeteer-core and Chrome are present (a skip here is a red)", { skip: NO_BROWSER && "QA_NO_BROWSER=1" }, () => {
  assert.ok(pp, "puppeteer-core missing"); assert.ok(CHROME, "Chrome missing");
});
test("r2b browser: Harris's board paints his week strip and feed quests; RED with the kid-record walk off", { skip: (NO_BROWSER || !pp || !CHROME) && "no browser (the presence test above is the red)", timeout: 180000 }, async () => {
  const on = await paint(LAW_SRC);
  assert.match(on.quests, /Qh05 make bed/, "feed quests painted");
  console.log("# HUBCUST1b days on", on.days);
  assert.ok(on.days >= 7, "week strip painted (" + on.days + " day cells)");
  assert.doesNotMatch(on.text, /doctor/i);
  const red = await paint(CONT_OFF(LAW_SRC));
  console.log("# HUBCUST1b days red", red.days);
  assert.doesNotMatch(red.quests, /Qh05/, "red must show the dropped record (no feed quests)");
  assert.ok(red.days < 7, "red: no week strip without the record");
});

/* HUBCUST1 r2d (Alfred 9:52, F1) · on the kids-week walk, a verb + object + off/over row never paints on any kid's board; the
   r2c arm (RED) paints them; hand-word controls keep painting. Rows are neutral (Qh2x sentinels). */
const R2D_ARM = "/\\bhand(?:s|ed|ing)?(?:[^\\p{L}\\p{N}:]{1,3}\\p{L}{1,5}(?!\\p{L})){0,2}[^\\p{L}\\p{N}:]{0,3}(?:off|over)s?\\b/u,";
const R2E_ARM = "/\\bhand(?:s|ed|ing)?(?:[^\\p{L}\\p{N}:]{1,3}[\\p{L}\\p{N}']{1,12}(?![\\p{L}\\p{N}'])){0,3}[^\\p{L}\\p{N}:]{0,3}(?:off|over)s?\\b/u,";   /* r2e head arm; TO_R2C/TO_R2D swap it out */
const R2C_ARM = "/\\bhand(?:s|ed|ing)?[^\\p{L}\\p{N}:]{0,3}(?:off|over)s?\\b/u,";
const TO_R2C = (s) => s.replace(R2E_ARM, R2C_ARM);
const TO_R2D = (s) => s.replace(R2E_ARM, R2D_ARM);
const OBJ_ROWS = ["handed it over Qh22", "hand him over Qh23", "hand the kids over Qh24", "handing them off Qh25"];
const OBJ_KEEP = ["handball Qh26", "handstand Qh27", "handwriting Qh28", "hand in homework Qh29", "hand-eye drill Qh30"];
function objFixture() {
  const f = fixture();
  for (const k of ["hayes", "ainsley", "harris"])
    f.kids[k].today = f.kids[k].today.concat(OBJ_ROWS.concat(OBJ_KEEP).map((w) => ({ when: "Today \u00b7 5:00 PM", what: w, kind: "event", tone: "act" })));
  return f;
}
const paints = (o, k) => JSON.stringify(o.kids[k] || {});
test("r2d: verb + object + off/over rows drop on all 3 kid boards; RED: the r2c arm paints them; controls paint", () => {
  assert.equal(LAW_SRC.split(R2E_ARM).length - 1, 1, "head (r2e) arm present once");
  const H = clean(law(), objFixture()), R = clean(law(TO_R2C), objFixture());
  for (const k of ["hayes", "ainsley", "harris"]) {
    assert.ok(H.kids[k], k + " record kept");
    assert.deepEqual(OBJ_ROWS.filter((w) => paints(H, k).includes(w.slice(-4))), [], "head " + k);
    assert.deepEqual(OBJ_ROWS.filter((w) => paints(R, k).includes(w.slice(-4))), OBJ_ROWS, "RED r2c arm " + k);
    assert.deepEqual(OBJ_KEEP.filter((w) => !paints(H, k).includes(w.slice(-4))), [], "controls " + k);
    assert.match(paints(H, k), /Qh01/, k + " real row kept");
  }
});

/* HUBCUST1 r2e (Alfred 10:04, F1) · long objects (synthetic 6- and 7-letter names, "the children", "all three kids") never paint
   on any kid's board; the r2d arm (RED) paints exactly them; controls, incl. "hand in the form", keep painting. */
const OBJ2_ROWS = ["hand Qzoren over Qh31", "handed Qzelina over Qh32", "hand the children over Qh33", "handed all three kids over Qh34"];
const OBJ2_KEEP = OBJ_KEEP.concat(["hand in the form Qh35"]);
function obj2Fixture() {
  const f = fixture();
  for (const k of ["hayes", "ainsley", "harris"])
    f.kids[k].today = f.kids[k].today.concat(OBJ_ROWS.concat(OBJ2_ROWS, OBJ2_KEEP).map((w) => ({ when: "Today \u00b7 5:00 PM", what: w, kind: "event", tone: "act" })));
  return f;
}
test("r2e: long-object rows drop on all 3 kid boards with the r2d rows; RED: the r2d arm paints exactly the long ones; controls paint", () => {
  assert.equal(LAW_SRC.split(R2E_ARM).length - 1, 1, "r2e arm present once");
  const H = clean(law(), obj2Fixture()), R = clean(law(TO_R2D), obj2Fixture());
  for (const k of ["hayes", "ainsley", "harris"]) {
    assert.ok(H.kids[k], k + " record kept");
    assert.deepEqual(OBJ2_ROWS.concat(OBJ_ROWS).filter((w) => paints(H, k).includes(w.slice(-4))), [], "head " + k);
    assert.deepEqual(OBJ2_ROWS.filter((w) => paints(R, k).includes(w.slice(-4))), OBJ2_ROWS, "RED r2d arm " + k);
    assert.deepEqual(OBJ_ROWS.filter((w) => paints(R, k).includes(w.slice(-4))), [], "RED r2d arm still drops the r2d rows " + k);
    assert.deepEqual(OBJ2_KEEP.filter((w) => !paints(H, k).includes(w.slice(-4))), [], "controls " + k);
    assert.match(paints(H, k), /Qh01/, k + " real row kept");
  }
});
