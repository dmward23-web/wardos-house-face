/* HOTFIX1 · Atlas wall audit (4:13 PM Dec 8 2026) + NO-LOGO LOCK (Dan Dec 6 2026, Atlas 5:03 PM Dec 8 2026).
   node --test scripts/qa/hotfix1.test.mjs (static, no browser). Each law has a red: the base code or an injected mutant fails it.
   Fixture names are neutral (Qz*); no private words. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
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

/* HOTFIX1 r4 (Alfred r3 #5, WHO_SEG unit red) · a strip-queue title that leads with who it is for ("<Kid> · Qzmusic program",
   the 5:35 PM Atlas row shape) keeps the program, never the name. The title helper is private, so the test adds a test-only
   export to its own copy of the source (the shipped file is unchanged). Red: drop the WHO_SEG shift (Me2) and the title is
   the name. */
const WHO_EXPORT = ["    eventsForIso: consumeEventsForIso,", "    eventsForIso: consumeEventsForIso, _shortTitle: shortConsumeTitle,"];
const SHIFT = "    while (segs.length > 1 && WHO_SEG.test(segs[0])) segs.shift();";
function whoCtx(src) {
  const ctx = kidsCtx();
  const mut = src.replace(WHO_EXPORT[0], WHO_EXPORT[1]);
  assert.notEqual(mut, src, "test export added");
  vm.runInContext(mut, ctx);
  return ctx.WardKids._shortTitle;
}
const NAME = KID.charAt(0).toUpperCase() + KID.slice(1);
test("HOTFIX1 r4 · WHO_SEG: '<Kid> · Qzmusic program' titles as the program; 'Boys · Qzart · 7:00' as Qzart; a lone name stays", () => {
  const t = whoCtx(rd("kids-data.js"));
  assert.equal(t(NAME + " · Qzmusic program"), "Qzmusic program");
  assert.equal(t("Boys · Qzart · 7:00"), "Qzart");
  assert.equal(t(NAME), NAME);
});
test("HOTFIX1 r4 · red (Me2): without the WHO_SEG shift the title is the name", () => {
  const src = rd("kids-data.js");
  assert.equal(src.split(SHIFT).length, 2, "shift line present once");
  const t = whoCtx(src.replace(SHIFT, ""));
  assert.equal(t(NAME + " · Qzmusic program"), NAME);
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
const PAGE_DIRS = [".", "night", "livinghouse"];  /* r3: livinghouse too (Alfred pre-review 5:52 PM) */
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
  /* r2 (Alfred pre-review 5:52 PM): any mark element at all is a hit, art or not, hidden or not (no stub left behind) */
  if (/<[a-z]+\b[^>]*\bid="(mark|wardos-mark|wardos-logo)"/i.test(body)) hits.push(name + " mark element");
  /* r2: the wordmark as on-surface text (markup text outside script, style, head tags, comments and title) */
  const text = body.replace(/<script\b[\s\S]*?<\/script>/gi, "").replace(/<style\b[\s\S]*?<\/style>/gi, "").replace(/<(meta|link)\b[^>]*>/gi, "");
  if (/>[^<]*\bWardOS\b[^<]*</.test(text)) hits.push(name + " text wordmark");
  if (/\.textContent\s*=\s*["'`][^"'`]*\bWardOS\b/.test(body)) hits.push(name + " script wordmark");
  if (/createElement\(["']img["']\)[\s\S]{0,200}wardos-mark/i.test(body)) hits.push(name + " injected mark");
  /* r3 (Atlas 5:55 PM Dec 8 2026 via Alfred): mark CSS, mark class, WardOS in title or meta, icons, home-screen title */
  if (/url\([^)]*wardos-(mark|logo)/i.test(body)) hits.push(name + " css url mark");
  if (/wardos-mark-chrome/i.test(body)) hits.push(name + " mark class");
  const t = html.match(/<title>([\s\S]*?)<\/title>/i);
  if (t && /wardos/i.test(t[1])) hits.push(name + " title wordmark");
  for (const m of body.matchAll(/<meta\b[^>]*>/gi)) if (/wardos/i.test(m[0])) hits.push(name + " meta wordmark");
  for (const m of body.matchAll(/<link\b[^>]*>/gi)) {
    const rel = (m[0].match(/rel="([^"]*)"/i) || [])[1] || "", href = (m[0].match(/href="([^"]*)"/i) || [])[1] || "";
    if (/icon/i.test(rel) && !NEUTRAL_ICONS[href.split("?")[0].split("/").pop()]) hits.push(name + " icon not neutral");
  }
  if (/\.html$/.test(name)) {
    const at = body.match(/<meta[^>]*name="apple-mobile-web-app-title"[^>]*content="([^"]*)"/i);
    if (!at || at[1] !== "House board") hits.push(name + " home-screen title");
  }
  return hits;
}
/* r3: the only icon art pages may link, each a neutral house glyph (no W, no mark); sha256 prefix pins the bytes */
const NEUTRAL_ICONS = { "icon-192-hf1.png": "31d0595049d09e96", "icon-512-hf1.png": "041ffa739b4a48eb", "apple-touch-icon-hf1.png": "ee7f23b758671614" };
const sha16 = (f) => createHash("sha256").update(fs.readFileSync(path.join(ROOT, f))).digest("hex").slice(0, 16);
test("HOTFIX1 (b) · NO-LOGO: no page carries the WardOS mark or wordmark", () => {
  const hits = [];
  for (const p of pages()) hits.push(...logoHits(p, rd(p)));
  for (const js of ["wardos-scene.js", "wardos-deck.js", "prism-face.js"]) if (fs.existsSync(path.join(ROOT, js))) hits.push(...logoHits(js, rd(js)));
  for (const css of fs.readdirSync(ROOT).filter((f) => f.endsWith(".css"))) if (/#wardos-mark|wardos-mark-chrome|url\([^)]*wardos-mark/i.test(rd(css))) hits.push(css + " mark css");
  assert.deepEqual(hits, []);
  for (const [f, want] of Object.entries(NEUTRAL_ICONS)) assert.equal(sha16(f), want, f + " is the neutral glyph");
  const man = JSON.parse(rd("manifest.webmanifest"));
  assert.equal(/wardos/i.test(man.name + " " + man.short_name), false, "manifest names carry no wordmark");
  for (const ic of man.icons) assert.ok(NEUTRAL_ICONS[ic.src.split("/").pop()], "manifest icon " + ic.src.split("/").pop() + " is neutral");
  assert.equal(/img#wardos-mark/.test(rd("wardos-deck.js").replace(/\/\*[\s\S]*?\*\//g, "")), false, "deck pins no mark");
});
test("HOTFIX1 (b) · red: each old mark form is caught", () => {
  assert.ok(logoHits("m", '<img id="wardos-mark" class="wardos-mark-chrome" src="wardos-mark-256x64.png" alt="WardOS">').length > 0);
  assert.ok(logoHits("m", '<svg id="mark" viewBox="0 0 200 200" aria-label="WardOS"><use href="#wpath"/></svg>').length > 0);
  assert.ok(logoHits("m", 'var mark = document.createElement("img"); mark.id = "wardos-mark"; mark.src = "wardos-mark.png";').length > 0);
  assert.ok(logoHits("m", '<svg id="mark" hidden><path d="M0 0"/></svg>').length > 0, "a hidden stub with art is still a mark");
  assert.ok(logoHits("m", '<svg id="mark" hidden aria-hidden="true" width="0" height="0" style="display:none!important"><rect id="sweep"/></svg>').length > 0, "r2: an art-free hidden stub is still a mark");
  assert.ok(logoHits("m", '<div class="brand">WardOS</div>').length > 0, "r2: a text wordmark");
  assert.ok(logoHits("m", 'el.textContent = "WardOS House";').length > 0, "r2: a script-set wordmark");
  assert.ok(logoHits("m.html", '<link rel="apple-touch-icon" href="apple-touch-icon-20260926c.png" />').some((h) => /icon not neutral/.test(h)), "r3: the old W icon");
  assert.ok(logoHits("m.html", '<link rel="icon" href="../icon-192.png">').some((h) => /icon not neutral/.test(h)), "r3: the old W favicon");
  assert.ok(logoHits("m.html", '<title>WardOS · Wall</title>').some((h) => /title wordmark/.test(h)), "r3: a title wordmark");
  assert.ok(logoHits("m.html", '<meta name="description" content="WardOS House face" />').some((h) => /meta wordmark/.test(h)), "r3: a meta wordmark");
  assert.ok(logoHits("m.html", '<meta name="apple-mobile-web-app-title" content="WardOS House" />').some((h) => /home-screen title/.test(h)), "r3: a home-screen wordmark");
  assert.ok(logoHits("m.html", '<head></head>').some((h) => /home-screen title/.test(h)), "r3: a missing home-screen title");
  assert.ok(logoHits("m", '.x{background:url(wardos-mark.png)}').some((h) => /css url mark/.test(h)), "r3: a css mark");
  assert.ok(logoHits("m", '<div class="wardos-mark-chrome"></div>').some((h) => /mark class/.test(h)), "r3: the mark class");
  assert.equal(logoHits("m.html", '<meta name="apple-mobile-web-app-title" content="House board" /><link rel="icon" href="icon-192-hf1.png" />').length, 0, "r3: the neutral head is clean");
  assert.equal(logoHits("m", '<meta name="house-build" content="r1"><script>var k = "wardos-feed";</script><div id="wardos-pair-banner">Setting up</div>').length, 0, "r2: build tags, keys and ids are not a wordmark");  /* r3 ruling inversion (Atlas 5:55 PM): the build meta is house-build now; a wardos-build meta is a meta wordmark hit */
});
