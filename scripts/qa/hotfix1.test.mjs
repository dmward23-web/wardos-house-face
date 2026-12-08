/* HOTFIX1 · Atlas wall audit (4:13 PM Dec 8 2026) + NO-LOGO LOCK (Dan Dec 6 2026, Atlas 5:03 PM Dec 8 2026).
   node --test scripts/qa/hotfix1.test.mjs (static, no browser). Each law has a red: the base code or an injected mutant fails it.
   Fixture names are neutral (Qz*); no private words. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const J = (v) => JSON.parse(JSON.stringify(v));   /* vm realm arrays → this realm */

function faceLaw(src) {
  const ctx = vm.createContext({ Intl, Date, Math, JSON, console, location: { pathname: "/sheet-index.html" } });
  ctx.window = ctx;
  vm.runInContext(rd("house-event-display.js"), ctx);
  vm.runInContext(src == null ? rd("house-face-law.js") : src, ctx);
  return ctx.HouseFaceLaw;
}
const CAL = () => ({ events: [
  { summary: "School specials", start: "2026-12-09", end: "2026-12-10", allDay: true },
  { summary: "Qzrow game", start: "2026-12-09T18:50:00-06:00", end: "2026-12-09T20:00:00-06:00" }
] });

/* (d) root · the face law blanked a bare all-day date, so tomorrow's specials day line had no day and fell off every board */
test("HOTFIX1 (d) · face law keeps a bare all-day date on a rebuilt row", () => {
  const ev = faceLaw().cleanFeed("cal-live", CAL()).events;
  assert.equal(ev[0].start, "2026-12-09");
  assert.equal(ev[0].startIso, "2026-12-09");
  assert.equal(ev[0].end, "2026-12-10");
  assert.equal(ev[0].allDay, true);
  assert.equal(ev[1].start, "2026-12-09T18:50:00-06:00");
});

test("HOTFIX1 (d) · red: the old isoOnly (timestamps only) blanks the date", () => {
  const src = rd("house-face-law.js").replace(/if \(typeof s === "string" && \/\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$\/\.test\(s\)\) return s;/, "");
  assert.notEqual(src, rd("house-face-law.js"), "mutant applied");
  const ev = faceLaw(src).cleanFeed("cal-live", CAL()).events;
  assert.equal(ev[0].start, "", "mutant must lose the date");
});

test("HOTFIX1 (d) · face law still blanks a start that is not a date or a timestamp", () => {
  for (const bad of ["tomorrow", "2026-12-09 junk", "12/09/2026", "2026-12-9"]) {
    const ev = faceLaw().cleanFeed("cal-live", { events: [{ summary: "School specials", start: bad, allDay: true }] }).events;
    assert.equal(ev[0].start, "", bad);
  }
});

/* (d) kid boards · the face law cuts when to its clock and moves the weekday to row.dow, so the kid week drawer read every
   future day as "Nothing on the schedule"; a specials row is a day line, not a 7:00 item */
function kidsCtx() {
  const doc = { readyState: "complete", querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, dispatchEvent() {},
    body: { getAttribute: () => null, classList: { add() {}, remove() {}, toggle() {} } }, documentElement: { classList: { add() {} } } };
  const ctx = vm.createContext({ document: doc, localStorage: { getItem: () => null, setItem() {} }, Intl, Date, Math, JSON, console,
    setTimeout: () => 0, setInterval: () => 0, CustomEvent: function () {}, location: { search: "", href: "http://x/", pathname: "/kid-x.html" }, performance: { now: () => 0 } });
  ctx.window = ctx;
  vm.runInContext(rd("house-event-display.js"), ctx);
  vm.runInContext(rd("house-face-law.js"), ctx);
  vm.runInContext(rd("kids-data.js"), ctx);
  return ctx;
}
const KID = "hayes";
const FACED = () => ({ kids: { [KID]: { school: [
  { when: "All day", what: "Qz testing day", dow: "Wed" },
  { when: "7:00", what: "School specials", dow: "Wed" },
  { when: "8:10", what: "Qz drop", dow: "Wed" },
  { when: "3:15", what: "Qz pickup", startIso: "2026-12-10T15:15:00-06:00" }
] } } });

test("HOTFIX1 (d) · kid week drawer places face-law rows on their own day", () => {
  const W = kidsCtx().WardKids;
  const wed = W.eventsForIso(KID, FACED(), "2026-12-09");
  assert.deepEqual(J(wed.map((r) => r.what)), ["Qz testing day", "School specials", "Qz drop"]);
  const thu = W.eventsForIso(KID, FACED(), "2026-12-10");
  assert.deepEqual(J(thu.map((r) => r.what)), ["Qz pickup"]);
  assert.deepEqual(J(W.eventsForIso(KID, FACED(), "2026-12-11")), []);
});

test("HOTFIX1 (d) · a specials row reads Specials, never its 7:00 clock", () => {
  const wed = kidsCtx().WardKids.eventsForIso(KID, FACED(), "2026-12-09");
  const sp = wed.find((r) => /specials/i.test(r.what));
  assert.equal(sp.time, "Specials");
  assert.equal(wed.some((r) => r.time === "7:00"), false);
});

test("HOTFIX1 (d) · red: a when-only parse loses the day", () => {
  const src = rd("kids-data.js");
  const mut = src.replace("      var p = consumeParseRow(e);\n      var d = consumeIsoForParsed(p, wk);", "      var p = consumeParseWhen(e.when);\n      var d = consumeIsoForParsed(p, wk);");
  assert.notEqual(mut, src, "mutant applied");
  const ctx = kidsCtx();
  vm.runInContext(mut, ctx);
  assert.deepEqual(J(ctx.WardKids.eventsForIso(KID, FACED(), "2026-12-09")), []);
});

/* /wx · a GitHub Pages host has no /wx; asking it was a 404 on every Pages load */
function wx(host) {
  const ctx = vm.createContext({ Math, JSON, Date, console });
  ctx.window = ctx; ctx.self = ctx;
  vm.runInContext(rd("livewx-core.js"), ctx);
  const api = ctx.LiveWxCore || ctx.window.LiveWxCore || Object.values(ctx).find((v) => v && typeof v.wxUrls === "function");
  return api.wxUrls({ location: { hostname: host, origin: "https://" + host }, HouseHub: { cams: () => "https://qzhub.invalid-not:8787" } });
}
test("HOTFIX1 /wx · a Pages board never asks its own origin", () => {
  assert.equal(wx("qzuser.github.io").includes("/wx"), false);
  assert.ok(wx("qzuser.github.io").some((u) => /qzhub/.test(u)), "pinned hub still asked");
  assert.equal(wx("qzhub.example")[0], "/wx", "the hub origin still asks itself first");
});

/* (b) NO-LOGO LOCK · the WardOS mark or wordmark on no surface, and it must not come back */
const PAGE_DIRS = [".", "night"];
function pages() {
  const out = [];
  for (const d of PAGE_DIRS) for (const f of fs.readdirSync(path.join(ROOT, d))) if (f.endsWith(".html")) out.push(path.join(d, f));
  return out;
}
function logoHits(name, html) {
  const hits = [];
  const body = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<title>[\s\S]*?<\/title>/gi, "");
  if (/<img[^>]*(wardos-mark|wardos-logo|wordmark)/i.test(body)) hits.push(name + " img mark");
  if (/aria-label="WardOS"|alt="WardOS"/i.test(body)) hits.push(name + " WardOS label");
  const svg = body.match(/<svg[^>]*id="mark"[\s\S]*?<\/svg>/i);
  if (svg && (/<(path|use|text|image)\b/i.test(svg[0]) || !/display:none!important/.test(svg[0]))) hits.push(name + " svg mark");
  if (/createElement\(["']img["']\)[\s\S]{0,200}wardos-mark/i.test(body)) hits.push(name + " injected mark");
  return hits;
}
test("HOTFIX1 (b) · NO-LOGO: no page carries the WardOS mark or wordmark", () => {
  const hits = [];
  for (const p of pages()) hits.push(...logoHits(p, rd(p)));
  for (const js of ["wardos-scene.js", "wardos-deck.js", "prism-face.js"]) if (fs.existsSync(path.join(ROOT, js))) hits.push(...logoHits(js, rd(js)));
  assert.deepEqual(hits, []);
  assert.equal(/img#wardos-mark/.test(rd("wardos-deck.js").replace(/\/\*[\s\S]*?\*\//g, "")), false, "deck pins no mark");
});
test("HOTFIX1 (b) · red: each old mark form is caught", () => {
  assert.ok(logoHits("m", '<img id="wardos-mark" class="wardos-mark-chrome" src="wardos-mark-256x64.png" alt="WardOS">').length > 0);
  assert.ok(logoHits("m", '<svg id="mark" viewBox="0 0 200 200" aria-label="WardOS"><use href="#wpath"/></svg>').length > 0);
  assert.ok(logoHits("m", 'var mark = document.createElement("img"); mark.id = "wardos-mark"; mark.src = "wardos-mark.png";').length > 0);
  assert.ok(logoHits("m", '<svg id="mark" hidden><path d="M0 0"/></svg>').length > 0, "a hidden stub with art is still a mark");
});
