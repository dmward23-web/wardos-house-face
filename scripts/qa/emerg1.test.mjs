/* EMERG1 Part B (Dan Dec 23 2026) · node proofs. No browser here; the browser walk is emerg1.py. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
/* never_public phrases picked at run time from the private terms file (by path only), matched by sha256 prefix. */
const npTerm = (sha8) => {
  const real = path.join(process.env.HOME || "", ".config", "wardos", "wall-private-terms.json");
  const w = JSON.parse(fs.readFileSync(real, "utf8")).never_public.find((x) => crypto.createHash("sha256").update(x.toLowerCase()).digest("hex").startsWith(sha8));
  if (!w) throw new Error("private terms file has no never_public phrase " + sha8);
  return w;
};
const NP_RE = new RegExp([npTerm("01aa028b"), npTerm("12ad75e6")].map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "i");
const N = require(path.join(ROOT, "emerg1-next.js"));
const B = require(path.join(ROOT, "emerg1-back.js"));
const cut = (src, a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return src.slice(i, j); };

test("kids-data.js keeps the locked hash", () => {
  assert.ok(crypto.createHash("sha256").update(rd("kids-data.js")).digest("hex").startsWith("d2bb2c322296498b"));
});

test("after the midnight re-cut the held copy follows HOLD1: the new day's rows show, later days leave until the hub returns", () => {
  /* Atlas ruling (b), Dec 24 2026 6:44 AM, reword approved 6:46 AM */
  const src = rd("private-feed.js");
  const held = new Function("stampMs", "ctDay", cut(src, "  var VIEW_FEEDS =", "  function dropFeed") + "; return { heldView, spanCovers, dateRow };")(
    (d) => { const v = d && (d.fetchedAt || d.updatedAt || d.refreshedAt); const t = v ? Date.parse(v) : 0; return Number.isFinite(t) ? t : 0; },
    (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/Chicago" }));
  const now = Date.parse("2026-12-24T00:05:00-06:00");
  const row = (summary, start, end) => ({ summary, start, end: end || start });
  const copy = (extra) => ({ data: { fetchedAt: "2026-12-23T22:00:00-06:00", ...extra }, at: 0 });
  const yesterday = row("alpha", "2026-12-23T23:00:00-06:00", "2026-12-23T23:30:00-06:00");
  const newDay = row("gamma", "2026-12-24T09:00:00-06:00", "2026-12-24T10:00:00-06:00");
  const laterDay = row("omega", "2026-12-25T09:00:00-06:00", "2026-12-25T10:00:00-06:00");
  /* fixture: the held copy covers the new day, so the new day's row still shows after the re-cut */
  const v = held.heldView("cal-live", copy({ upcomingLeaves: [yesterday, newDay, laterDay] }), now);
  assert.ok(v, "held copy handed out");
  assert.deepEqual(v.data.upcomingLeaves.map((r) => r.summary), ["gamma"], "new day shows; yesterday and later days leave");
  assert.equal(v.day, "2026-12-24");
  /* a held copy whose only rows cover the new day is never dropped or blanked */
  const only = held.heldView("cal-live", copy({ upcomingLeaves: [newDay] }), now);
  assert.ok(only && only.data, "never dropped");
  assert.deepEqual(only.data.upcomingLeaves.map((r) => r.summary), ["gamma"], "never blanked");
  /* HOLD1: kids-week text with no machine date is blanked at the re-cut (T7b-3, T7k); a dated queue row for the new day stays */
  const kw = held.heldView("kids-week", copy({ today: [{ when: "Thu 24 \u00b7 4:25 PM", what: "Swim" }], boardStrip: { queue: [{ summary: "kq", startIso: "2026-12-24T08:00:00-06:00", endIso: "2026-12-24T09:00:00-06:00" }] } }), now);
  assert.ok(kw && kw.data, "kids-week kept by its dated new-day queue row");
  assert.equal(kw.data.today.length, 0, "pre-rendered today list blanked");
  assert.equal(kw.data.boardStrip.queue.length, 1, "dated new-day queue row kept");
  const kwOld = held.heldView("kids-week", copy({ today: [{ when: "Thu 24 \u00b7 4:25 PM", what: "Swim" }] }), now);
  assert.equal(kwOld, null, "kids-week with only pre-rendered text drops at midnight (T7k)");
  /* a day map keeps only the new day's key */
  const cm = held.heldView("cal-months", copy({ days: { "2026-12-23": { items: [1] }, "2026-12-24": { items: [1, 2] }, "2026-12-25": { items: [3] } } }), now);
  assert.deepEqual(Object.keys(cm.data.days), ["2026-12-24"]);
  /* span rule: covers today only; yesterday and later days leave */
  assert.equal(held.spanCovers("2026-12-24T09:00:00-06:00", "2026-12-24T10:00:00-06:00", "2026-12-24"), true, "new day stays");
  assert.equal(held.spanCovers("2026-12-25T09:00:00-06:00", "2026-12-25T10:00:00-06:00", "2026-12-24"), false, "later day leaves until the hub returns");
  assert.equal(held.spanCovers("2026-12-23T09:00:00-06:00", "2026-12-23T10:00:00-06:00", "2026-12-24"), false, "yesterday leaves");
  const dr = held.dateRow({ when: "Thu 24 \u00b7 All day", what: "x" }, "2026-12-23");
  assert.equal(dr.allDay, true); assert.equal(dr.startIso, "2026-12-24T06:00:00.000Z");
  assert.equal(held.dateRow({ when: "Today", what: "x" }, "2026-12-23"), null);
});

test("all-day rows never read 12:00 AM or a same start and end time", () => {
  assert.equal(N.clockText("12:00 AM"), "All day");
  assert.equal(N.clockText("Thu 12:00 AM"), "Thu All day");
  assert.equal(N.clockText("10:00 AM \u2013 10:00 AM No school"), "All day No school");
  assert.equal(N.clockText("10:00 AM - 10:00 AM"), "All day");
  for (const s of ["12:00 PM", "12:30 AM", "10:00 AM \u2013 11:00 AM", "4:25 PM Swim", "112:00 AM"]) assert.equal(N.clockText(s), s);
});

test("next-item rows: a kid's own, never Dad's, never travel", () => {
  const now = Date.parse("2026-12-23T18:00:00Z"), ev = (summary, day) => ({ summary, startIso: day + "T15:00:00-06:00" });
  const cal = { upcomingLeaves: [ev("Dad \u00b7 dentist", "2026-12-24"), ev("Hayes flight", "2026-12-24"), ev("Ainsley swim", "2026-12-23"), ev("Hayes + Harris lunch", "2026-12-26"), ev("Hayes old", "2026-12-20")] };
  assert.deepEqual(N.kidRows(cal, "ainsley", now).map((e) => e.summary), ["Ainsley swim"]);
  assert.deepEqual(N.kidRows(cal, "hayes", now).map((e) => e.summary), ["Hayes + Harris lunch"]);
});

test("Trips: only a kid-only trip opens the link; Dad's travel never does", () => {
  for (const s of ["Dad flight to the coast", "Dan + Hayes flight", "Flight 1234", "Daniel and the kids flight", ""]) assert.equal(N.kidTrip(s), false, s);
  assert.equal(N.kidTrip("Kids flight with Nonna"), true);
  const bind = rd("house-trips-bind.js");
  const re = bind.split("\n").find((l) => l.includes('it.c === "flight"'));
  const keep = (l) => { const out = []; new Function("it", "out", "iso", "face", re.trim().replace(/^.*?forEach\(function \(it\) \{/, "").replace(/\}\);\s*$/, ""))({ c: "flight", l }, out, "d", (x) => x); return out.length; };
  assert.equal(keep("Dan flight"), 0); assert.equal(keep("Dan + kids flight"), 0); assert.equal(keep("Kids flight"), 1);
  assert.match(rd("emerg1.css"), /html:not\(\[data-kid-trips\]\) a\[href\^="sheet-win\.html"\][^{]*\{display:none !important\}/);
  assert.doesNotMatch(rd("emerg1-next.js"), NP_RE, "no destination name in a public file");
});

test("the Dad tile never takes a kid's row from Dad's calendar", () => {
  const src = rd("hub-compose.js");
  const f = new Function(cut(src, "  function rowKidOnly", "  function calNextForDad") + "; return rowKidOnly;")();
  assert.equal(f({ what: "Ainsley swim \u00b7 Coach" }), true);
  assert.equal(f({ summary: "Boys haircut" }), true);
  assert.equal(f({ summary: "Dad + Ainsley lunch" }), false);
  assert.equal(f({ summary: "Standup" }), false);
  assert.match(src, /if \(skip && rowKidOnly\(row\)\) return;/);
});

test("the hub draws no Clear placeholder row", () => {
  assert.doesNotMatch(rd("house-board-strip.js"), /lb-day-tchip">Clear</);
});

test("back button: allowlist only, no open redirect", () => {
  const here = "https://x.test/kid-hayes.html";
  for (const bad of ["https://evil.test/", "//evil.test", "javascript:alert(1)", "../x.html", "sheet-us.html", "__proto__", "constructor"])
    assert.equal(B.pick("?from=" + encodeURIComponent(bad), "", here, ""), "", bad);
  assert.equal(B.pick("?from=sheet-dan.html", "", here, ""), "");
  assert.equal(B.pick("?from=wall", "", here, ""), "");
  assert.doesNotMatch(rd("emerg1-back.js"), /sheet-(?:dan|allowance)\.html|wall\.html/);
  assert.equal(B.pick("", "https://x.test/kid-ainsley.html", here, ""), "kid-ainsley.html");
  assert.equal(B.pick("", "https://evil.test/sheet-dan.html", here, ""), "");
});

test("Dad board -> kid board -> kid sheet -> back keeps the way to the Dad board", () => {
  const here = "https://x.test/kid-hayes.html";
  assert.equal(B.up("kid-hayes.html", "?from=sheet-today.html", "", here, ""), "sheet-today.html");
  assert.equal(B.up("kid-hayes.html", "", "https://x.test/sheet-chores.html", here, "sheet-today.html"), "sheet-today.html");
  assert.equal(B.up("kid-hayes.html", "", "https://x.test/sheet-index.html", here, "sheet-today.html"), "", "from Home the memory clears");
  assert.equal(B.up("sheet-chores.html", "?from=sheet-today.html", "", here, ""), "");
});

test("every page with a Home control carries the back script", () => {
  const pages = fs.readdirSync(ROOT).filter((f) => /^(sheet|kid)-.*\.html$|^(month|month-chat|mercury-run)\.html$/.test(f) && f !== "sheet-index.html" && f !== "sheet-allowance.html");   /* allowance: URL-only Dad page, never opened from a board */
  for (const p of pages) { const h = rd(p); if (!/http-equiv="refresh"/i.test(h)) assert.match(h, /emerg1-back\.js\?v=/, p); }
});

test("one chore count: the Chores sheet drops the old row tally and reads the same stars as the boards", () => {
  const s = rd("kid-chores.js");
  assert.match(s, /querySelector\("\.col-count"\);\s*if \(oldCount && oldCount\.parentNode\) oldCount\.parentNode\.removeChild\(oldCount\);/);
});
