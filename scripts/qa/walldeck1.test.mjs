/* WALLDECK1 · Dec 5 2026 static checks (no browser). The browser gate is scripts/qa/walldeck1_gate.py.
   The hub loads the deck layer last, the scene loop is pinned and muted/looping/inline, reduced motion keeps the still,
   and the deck never hides data: it only restyles existing nodes. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const RELEASE_STAMP = JSON.parse(fs.readFileSync(path.join(ROOT, "version.json"), "utf8")).token;
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, f))).digest("hex");
const DIR = "art/cinema/xmas-2026/";
const require = createRequire(import.meta.url);
const Pins = require(path.join(ROOT, DIR, "pins.js"));
const ENC = Object.fromEntries(["xmas-hero-loop-1920x1080-25s-wall-snowin1.mp4"] /* SNOWIN1 · the hub deck plays the clean room plate */.map((f) => { const p = Pins.pins.find((x) => x.file === f); return [f, p && p.state === "verified" ? p.sha256 : "unpinned"]; }));

test("sheet-index loads the deck css after every other stylesheet and the deck js in head", () => {
  const html = read("sheet-index.html");
  const css = html.lastIndexOf('href="wardos-deck.css?v=HOTFIX1"'); /* HOTFIX1 r5 · token-only expectation refresh (Alfred r4 gate #1): wardos-deck.css re-tokened HOTFIX1, was WALLDECK1 */
  assert.ok(css > 0, "deck css linked");
  const later = html.slice(css).match(/<link[^>]+rel="stylesheet"/g) || [];
  assert.equal(later.length, 0, "no stylesheet after the deck css");
  const js = html.indexOf('src="wardos-deck.js?v=' + RELEASE_STAMP + '"'); /* SNOWIN1 · token-only expectation refresh: wardos-deck.js re-tokened SNOWIN1 */ /* HOLD1 · token-only expectation refresh (Atlas 12:16 PM Dec 9, IL-043): wardos-deck.js re-tokened HOLD1 */
  assert.ok(js > 0 && js < html.indexOf("</head>"), "deck js in head");
});

test("the one scene encode (wall 1920x1080) ships and matches its verified pin in pins.js (the only hash list)", () => {
  for (const [f, h] of Object.entries(ENC)) assert.equal(sha(DIR + f), h, f);
  const js = read("wardos-deck.js");
  for (const f of Object.keys(ENC)) assert.ok(js.includes(f), "deck js uses " + f);
  const allow = read("scripts/privacy-art-allowlist.txt").split("\n");
  for (const f of Object.keys(ENC)) assert.ok(allow.includes(DIR + f), "allow-listed " + f);
});

test("locked spec: no phone variant and no upscaled backdrop (Alfred NO-GO 3)", () => {
  const js = read("wardos-deck.js"), css = read("wardos-deck.css");
  const mp4s = fs.readdirSync(path.join(ROOT, DIR)).filter((f) => f.endsWith(".mp4")).sort();
  assert.deepEqual(mp4s, ["xmas-hero-loop-1920x1080-25s-wall-snowin1.mp4", "xmas-hero-loop-1920x1080-25s-wall.mp4", "xmas-hero-loop-1920x1080-25s.mp4"], "only the 1920x1080 encodes ship"); /* SNOWIN1 · + the clean room plate */
  assert.ok(!/960x540|phone\.mp4|innerWidth[^;]*<\s*1200/.test(js), "deck js picks no phone encode");
  assert.ok(!/wd1-ext/.test(js + css), "no #wd1-ext backdrop");
  assert.ok(!/inset:\s*-\d/.test(css), "no negative-inset (upscaled) layer");
  assert.ok(!Pins.pins.some((x) => /960x540|phone/i.test(x.file)), "no phone pin");
});

/* r2 (Alfred NO-GO 1: "reposition only, don't hide"): every display:none / visibility:hidden in the deck css is on this exact list,
   each with its ruling. A new hide anywhere fails here until it is ruled and listed. */
const HIDES = [
  ["nav.hub-launch > a::before", "decoration pseudo (glass recipe)"],
  ["nav.hub-launch > a::after", "decoration pseudo (glass recipe)"],
  ...["ainsley", "hayes", "harris", "dan"].flatMap((k) => [["a.tile." + k + "::before", "decoration pseudo"], ["a.tile." + k + "::after", "decoration pseudo"]]),
  ["figure.hub-window", "duplicate hero picture: the scene is the window"],
  ["#hub-cam-deck", "Dan 4:55 PM: cameras only behind the Cameras tile"],
  ["#hub-spotify-tile .sp-aura", "decoration glow behind art"],
  ["#acer-cover", "still cover goes while the scene plays (wd1-scene)"],
  [".leaveby::before", "decoration pseudo"],
  ["[data-live='leaveby-mode']", "Atlas ruling 1: no view-name label on the wall"],
  [".hub-upper", "Atlas ruling 1: fold when nothing timed (html.wd1-nextup-empty)"],
  /* WALLDECK1 r2 · live person strips: the locked grid (Alfred NO-GO 3) makes each person a 438x110 strip, so a live kid-flip shows
     the name and ONE next-up line (time + title, ellipsis); everything else in the card face hides. Pinned per tile class. */
  ...["a.tile.tile.kid-flip", "a.tile.tile.dan"].flatMap((q) => [" > .tile-top .tile-icon", " > .tile-top .tile-sub", " > .tile-top .kf-dots", " > .tile-foot",
    " .kf-face > .kf-kicker", " .kf-face > .kf-loud", " .kf-face > .kf-title", " .kf-rows > .kf-row ~ .kf-row"].map((t) => [q + t, "locked 438x110 strip: name + one next-up line"])),
  /* WALLDECK1 r2 · H1P2D3: a kid strip whose live face HAS a row drops its empty-plate stand-in (never Dad's live plate). */
  ["a.tile.tile.kid-flip:has(> .kf-stage .kf-row) > .roster-plate.roster-empty:not([data-dad-stage])", "H1P2D3: empty plate yields to a live next-up row"],
  /* WALLFIX1 · Alfred 12:22 #3: the playing Spotify card keeps the title + controls inside the 48px safe area at 64px touch; kicker, artist and device hide. */
  ...[".sp-kick", ".sp-artist", ".sp-dev"].map((c) => ["#hub-spotify-tile " + c, "WALLFIX1 #3: playing card is title + controls only"]),
];
test("the deck css hides only ruled nodes (exact list)", () => {
  const css = read("wardos-deck.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const found = [];
  for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    if (!/(?<![-\w])(display:\s*none|visibility:\s*hidden)/.test(m[2])) continue;
    for (const sel of m[1].split(",")) found.push(sel.trim());
  }
  const tail = (sel) => HIDES.find(([t]) => sel.endsWith(t) || sel.endsWith(t.replace("[data-live='leaveby-mode']", "[data-live='leaveby-switch']")));
  for (const sel of found) assert.ok(tail(sel), "unruled hide: " + sel);
  assert.ok(found.some((s) => /wd1-nextup-empty/.test(s) && s.endsWith(".hub-upper")), "the card fold is scoped to wd1-nextup-empty");
  assert.ok(!found.some((s) => s.endsWith(".hub-upper") && !/wd1-nextup-empty/.test(s)), "the card never hides outside the empty state");
  /* WALLDECK1 r2 red proof (R3): the strip hides are REQUIRED, not just allowed. Each person strip must hide every face part except the
     name and ONE next-up line, so a second row (or kicker, title, foot) coming back can't pass as "nothing unruled is hidden". */
  /* the plate drop is REQUIRED and only ever keyed on a live row, never on Dad's plate */
  assert.ok(found.some((s) => s.endsWith(":has(> .kf-stage .kf-row) > .roster-plate.roster-empty:not([data-dad-stage])")), "required H1P2D3 plate drop missing");
  assert.ok(!found.some((s) => /roster-plate/.test(s) && !/:has\(> \.kf-stage \.kf-row\)/.test(s)), "a roster plate hides without a live row");
  for (const [t] of HIDES.filter(([, why]) => why === "locked 438x110 strip: name + one next-up line")) assert.ok(found.some((s) => s.endsWith(t)), "required strip hide missing: " + t);
});

test("the scene video is muted, looping, inline, with the graded poster, and reduced motion loads nothing", () => {
  const js = read("wardos-deck.js");
  for (const k of ["v.muted = true", "v.loop = true", "v.playsInline = true", 'setAttribute("muted"', 'setAttribute("playsinline"', "xmas-hero-fallback-1920x1080-graded-snowin1.png", "prefers-reduced-motion: reduce"] /* SNOWIN1 · clean poster */) assert.ok(js.includes(k), k);
  assert.match(js, /if \(!reduce\) \{ v\.autoplay = true; v\.src =/, "src only set when motion is allowed");
  assert.ok(!/\.controls\s*=\s*true|setAttribute\("controls"/.test(js), "no controls");
});

test("December only: the season follows the house clock in Central time (r2c, Alfred F5 / VIDFAST1 F1)", () => {
  /* run the shipped houseNow/ctMonth/season source from both scene scripts against a pinned house clock while the device
     clock says something else; the old new Date() / getMonth() gate fails every pinned row below */
  for (const f of ["wardos-deck.js", "wardos-video.js"]) {
    const js = read(f);
    const a = js.indexOf("function houseNow()"), b = js.indexOf("function season(now)");
    assert.ok(a > 0 && b > a, f + ": houseNow/ctMonth/season present");
    const src = js.slice(a, js.indexOf("\n", b));
    assert.ok(/if \(!season\(houseNow\(\)\)/.test(js) || /!season\(houseNow\(\)\)/.test(js), f + ": mount gates on the house clock");
    assert.ok(!/season\(new Date\(\)\)/.test(js), f + ": no device-clock season gate");
    const run = (houseIso, deviceIso) => {
      const RealDate = Date, dev = RealDate.parse(deviceIso);
      class D extends RealDate { constructor(...x) { if (x.length) super(...x); else super(dev); } static now() { return dev; } }
      const window = { HouseScene: houseIso ? { now: () => new RealDate(houseIso) } : undefined };
      return new Function("window", "HouseScene", "Date", src + "\nreturn season(houseNow());")(window, window.HouseScene, D);
    };
    assert.equal(run("2026-11-30T23:59:00-06:00", "2026-12-05T12:00:00-06:00"), false, f + ": pinned Nov 30 house on a December device: no loop");
    assert.equal(run("2027-01-01T00:00:30-06:00", "2026-12-31T23:59:00-06:00"), false, f + ": house rolls to Jan 1: no loop");
    assert.equal(run("2026-12-05T15:30:00-06:00", "2026-11-20T12:00:00-06:00"), true, f + ": pinned Dec 5 house on a November device: loop");
    assert.equal(run("2026-12-01T03:00:00Z", "2026-12-01T03:00:00Z"), false, f + ": Dec 1 03:00 UTC is still Nov 30 in Central time");
    assert.equal(run("2026-12-01T00:00:00-06:00", "2026-11-30T12:00:00-06:00"), true, f + ": Dec 1 00:00 CT: loop");
    assert.equal(run(null, "2026-12-05T12:00:00-06:00"), true, f + ": no house clock falls back to the device");
    assert.equal(run(null, "2027-01-02T12:00:00-06:00"), false, f + ": no house clock, January device: no loop");
    assert.ok(/setInterval\(recheck, 60000\)/.test(js), f + ": re-checks every minute (mount is not one-shot)");
  }
});

/* r2d (Alfred WALLDECK1 r2c F2, Atlas 3:05 test-only): the in-process clock test above runs in the runner's own time zone, so on a
   Central runner a mutant that drops timeZone: "America/Chicago" (m3 deck, m4 video) or falls back to getMonth() still passes it.
   Here the same shipped source runs in child processes with TZ pinned to zones that disagree with Central at the pinned instants,
   so the mutants go red on ANY runner (Central included), and each child proves its TZ took effect (no vacuous run). */
const TZ_ROWS = [
  ["2026-11-30T23:59:00-06:00", "2026-12-05T12:00:00-06:00", false],
  ["2027-01-01T00:00:30-06:00", "2026-12-31T23:59:00-06:00", false],
  ["2026-12-05T15:30:00-06:00", "2026-11-20T12:00:00-06:00", true],
  ["2026-12-01T03:00:00Z", "2026-12-01T03:00:00Z", false],
  ["2026-12-01T00:00:00-06:00", "2026-11-30T12:00:00-06:00", true],
  ["2026-12-31T23:30:00-06:00", "2027-01-02T12:00:00-06:00", true],
];
const PINNED_TZ = ["UTC", "Pacific/Kiritimati", "Pacific/Pago_Pago"];
const TZ_CHILD = `const [src, rows] = JSON.parse(process.env.WD1_TZ_CASE); const RealDate = Date; const out = [];
for (const [h, d] of rows) { const dev = RealDate.parse(d);
  class D extends RealDate { constructor(...x) { if (x.length) super(...x); else super(dev); } static now() { return dev; } }
  const window = { HouseScene: h ? { now: () => new RealDate(h) } : undefined };
  out.push(new Function("window", "HouseScene", "Date", src + "\\nreturn season(houseNow());")(window, window.HouseScene, D)); }
process.stdout.write(JSON.stringify({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone, off: new RealDate("2026-12-01T00:00:00Z").getTimezoneOffset(), out }));`;
const runTZ = (src, tz) => {
  const env = { ...process.env, TZ: tz, WD1_TZ_CASE: JSON.stringify([src, TZ_ROWS.map(([h, d]) => [h, d])]) };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, ["-e", TZ_CHILD], { env, encoding: "utf8" });
  assert.equal(r.status, 0, "child " + tz + " rc " + r.status + " " + (r.stderr || "").slice(0, 200));
  return JSON.parse(r.stdout);
};
const sceneSrc = (f) => { const js = read(f); const a = js.indexOf("function houseNow()"), b = js.indexOf("function season(now)"); assert.ok(a > 0 && b > a, f); return js.slice(a, js.indexOf("\n", b)); };
test("December only, pinned time zones: the season is Central on any runner TZ (r2d, Alfred r2c F2)", () => {
  const want = TZ_ROWS.map((r) => r[2]);
  const OFF = { "UTC": 0, "Pacific/Kiritimati": -840, "Pacific/Pago_Pago": 660 };
  for (const f of ["wardos-deck.js", "wardos-video.js"]) {
    const src = sceneSrc(f);
    for (const tz of PINNED_TZ) {
      const r = runTZ(src, tz);
      assert.equal(r.tz, tz, f + ": child runs in " + tz); assert.equal(r.off, OFF[tz], f + ": child clock offset is " + tz);
      assert.deepEqual(r.out, want, f + " under TZ=" + tz);
    }
    /* reds: each mutant must fail in EVERY pinned zone, so no runner TZ can hide it */
    const MUT = {
      m_noTZ: ['timeZone: "America/Chicago", ', ""],
      m_localFallback: ["new Intl.DateTimeFormat(", "new Intl.NoSuchFormat("],
      m_utcTZ: ['timeZone: "America/Chicago"', 'timeZone: "UTC"'],
    };
    for (const [m, [a, b]] of Object.entries(MUT)) {
      assert.ok(src.includes(a), f + ": mutant " + m + " applies");
      const ms = src.split(a).join(b);
      for (const tz of PINNED_TZ) assert.notDeepEqual(runTZ(ms, tz).out, want, f + ": mutant " + m + " must go red under TZ=" + tz);
    }
  }
});

test("the deck css only restyles: no content, no text, no data selectors that inject words", () => {
  const css = read("wardos-deck.css");
  const contents = [...css.matchAll(/(?<![-\w])content:\s*([^;]+);/g)].map((m) => m[1].trim());
  for (const c of contents) assert.ok(/^(""|none)$/.test(c), "content " + c);
  assert.ok(!/@import|url\(\s*["']?https?:/i.test(css), "no remote assets");
  assert.ok(!/(?<![-\w])animation:\s*(?!none)/.test(css), "no new css animation (the loop is the motion)");
});
