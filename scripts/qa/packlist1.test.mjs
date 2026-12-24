/* PACKLIST1 · "Pack for Mom's": window, fail-closed feed, publish validator, hub route, kid-surface locks, 1080p render. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import vm from "node:vm";
import { spawnSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { validatePack, publishPack, VINYL_UNTIL } from "../kids-pack-publish.mjs";
import { handlePrivate, FEEDS } from "../private-feed.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const ctx = { Intl, Date, Number, Array, Object, JSON };
ctx.globalThis = ctx;
vm.runInNewContext(rd("kids-pack.js"), ctx);
const KP = ctx.KidsPack;
const items = (...a) => Array.from(KP.itemsFor(...a));
const at = (s) => Date.parse(s);
const DROP = "2026-12-25T09:00:00-06:00";
const EVE = at("2026-12-24T18:00:00-06:00");
const LATE = at("2026-12-24T20:00:00-06:00");
const good = () => ({ dropoff: DROP, kids: {
  ainsley: ["Phone + charger", "Clothes and PJs from Dad's", "Toothbrush + hair stuff", "Coat, hat, gloves", "Shoes and boots", "Water bottle", "Favorite new present"],
  hayes: ["Tablet + charger", "Clothes and PJs from Dad's", "Favorite new present"],
  harris: ["Tablet + charger", "Shoes and boots", "Water bottle"] } });
const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "packlist1-")); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

test("window: 16:59 hidden, 17:00 the evening before shown, shown to 08:59, hidden at dropoff", () => {
  const f = good();
  assert.deepEqual(items(f, "hayes", at("2026-12-24T16:59:59-06:00")), []);
  assert.deepEqual(items(f, "hayes", at("2026-12-24T17:00:00-06:00")), f.kids.hayes);
  assert.deepEqual(items(f, "hayes", at("2026-12-25T08:59:59-06:00")), f.kids.hayes);
  assert.deepEqual(items(f, "hayes", at(DROP)), []);
  /* the offset the file is written in does not move the window */
  const z = { ...f, dropoff: "2026-12-25T15:00:00Z" };
  assert.deepEqual(items(z, "hayes", at("2026-12-24T16:59:59-06:00")), []);
  assert.equal(items(z, "hayes", at("2026-12-24T17:00:00-06:00")).length, 3);
  /* across the DST change the start is still 5 PM on the wall clock */
  assert.equal(KP.windowFor("2027-03-14T09:00:00-05:00").start, at("2027-03-13T17:00:00-06:00"));
});

test("missing, broken, stale or empty feed: hidden; nothing is ever invented", () => {
  for (const f of [null, undefined, {}, { dropoff: DROP }, { dropoff: "Friday 9", kids: good().kids }, { dropoff: DROP, kids: {} }, { dropoff: DROP, kids: { hayes: "socks" } }])
    assert.deepEqual(items(f, "hayes", EVE), []);
  assert.deepEqual(items(good(), "hayes", at("2026-12-31T18:00:00-06:00")), [], "last week's file");
  assert.deepEqual(items({ dropoff: DROP, kids: { hayes: [] } }, "hayes", EVE), []);
  assert.deepEqual(items(good(), "dad", EVE), []);
  for (const k of ["ainsley", "hayes", "harris"]) assert.deepEqual(items(good(), k, EVE), good().kids[k]);
  assert.deepEqual(items({ dropoff: DROP, kids: { hayes: ["Socks", 7, "", "$5", "x".repeat(41), "Socks", "Hat"] } }, "hayes", EVE), ["Socks", "Hat"]);
});

test("board side holds vinyl wording off Ainsley until Thu 8 PM CT", () => {
  const f = { dropoff: DROP, kids: { ainsley: ["Victrola needles", "Hat"], hayes: ["Record sheet"] } };
  assert.equal(VINYL_UNTIL, LATE);
  assert.deepEqual(items(f, "ainsley", LATE - 1), ["Hat"]);
  assert.deepEqual(items(f, "ainsley", LATE), ["Victrola needles", "Hat"]);
  assert.deepEqual(items(f, "hayes", EVE), ["Record sheet"]);
});

test("publish: the generic list passes, 'Favorite new present' included, items unchanged", () => {
  const r = validatePack(good(), EVE);
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(r.feed, good());
});

test("publish: every reject", () => {
  const bad = (patch, re, now = EVE) => {
    const f = good(); patch(f);
    const r = validatePack(f, now);
    assert.equal(r.ok, false, JSON.stringify(f.kids.hayes)); assert.match(r.reason, re); assert.equal(r.reason.includes("\n"), false);
  };
  const one = (s, re) => bad((f) => { f.kids.hayes = [s]; }, re);
  for (const s of ["$5 for book fair", "Lunch money $", "Five dollars", "20 bucks"]) one(s, /money/);
  for (const s of ["Dad flight snacks", "Passport", "Bel" + "ize swimsuit", "Hotel key", "Stuff for the trip", "\u2708 pillow"]) one(s, /travel|private filter/);
  for (const s of ["Vyvanse", "Medicine bag", "Refill from CVS", "Inhaler", "Doctor note", "Therapy folder"]) one(s, /medical|private filter/);
  one("x".repeat(41), /longer than 40/);
  one("", /non-empty/);
  one(3, /non-empty/);
  bad((f) => { f.kids.harris = Array.from({ length: 9 }, (_, i) => "Sock " + i); }, /9 items, the limit is 8/);
  bad((f) => { f.kids.harris = ["Hat", "Hat"]; }, /duplicate/);
  bad((f) => { delete f.kids.harris; }, /schema/);
  bad((f) => { f.kids.dad = []; }, /schema/);
  bad((f) => { f.note = "x"; }, /schema/);
  bad((f) => { f.dropoff = "2026-12-25 09:00"; }, /dropoff/);
  bad((f) => { f.kids.hayes = "Hat"; }, /must be a list/);
  for (const s of ["Vinyl sleeves", "Record player", "Victrola", "Turntable cover", "turn table"])
    bad((f) => { f.kids.ainsley = [s]; }, /Christmas surprise/, LATE - 1);
});

test("publish: Ainsley's words are allowed from Thu 8 PM CT, and for the boys any time", () => {
  const f = good(); f.kids.ainsley = ["Vinyl sleeves", "Record player"];
  assert.equal(validatePack(f, LATE).ok, true);
  const h = good(); h.kids.hayes = ["Record sheet"];
  assert.equal(validatePack(h, EVE).ok, true);
});

test("publish: atomic write; a reject leaves the old file byte for byte and no temp file", (t) => {
  const d = tmp(t), src = path.join(d, "src.json"), priv = path.join(d, "priv");
  fs.mkdirSync(priv);
  const target = path.join(priv, "kids-pack.json");
  fs.writeFileSync(src, JSON.stringify(good()));
  assert.equal(publishPack(src, priv, EVE).ok, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(target, "utf8")), good());
  assert.equal(fs.statSync(target).mode & 0o777, 0o600);
  const before = fs.readFileSync(target, "utf8");
  const f = good(); f.kids.harris = ["$1"];
  for (const body of [JSON.stringify(f), "{not json"]) {
    fs.writeFileSync(src, body);
    const r = spawnSync(process.execPath, [path.join(ROOT, "scripts/kids-pack-publish.mjs"), src, priv], { encoding: "utf8" });
    assert.equal(r.status, 1);
    assert.equal(r.stderr.trim().split("\n").length, 1, r.stderr);
    assert.match(r.stderr, /^kids-pack rejected: /);
    assert.equal(fs.readFileSync(target, "utf8"), before);
    assert.deepEqual(fs.readdirSync(priv), ["kids-pack.json"]);
  }
  assert.equal(publishPack(src, path.join(d, "nope"), EVE).ok, false);
});

test("hub route: kids-pack needs the token, like the other private feeds", async (t) => {
  const d = tmp(t);
  fs.writeFileSync(path.join(d, "kids-pack.json"), JSON.stringify(good()));
  assert.equal(FEEDS["kids-pack"], "kids-pack.json");
  const tok = "packlist1-route-token-123456";
  const s = http.createServer((q, r) => { if (!handlePrivate(q, r, { tokens: [tok], origins: new Set(), dir: d })) { r.writeHead(404); r.end(); } });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  t.after(() => s.close());
  const url = "http://127.0.0.1:" + s.address().port + "/api/private/kids-pack.json";
  assert.equal((await fetch(url)).status, 401);
  const r = await fetch(url, { headers: { "X-Private-Feed-Token": tok } });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), good());
});

test("kid surface: three boards load it, locked colors, sizes, contrast, no money / logo / camo / art / tap keys", () => {
  for (const k of ["ainsley", "hayes", "harris"]) {
    const h = rd("kid-" + k + ".html");
    assert.match(h, /<link rel="stylesheet" href="kids-pack\.css\?v=/); assert.match(h, /<script src="kids-pack\.js\?v=/);
  }
  const css = rd("kids-pack.css"), js = rd("kids-pack.js");
  for (const [k, c] of [["ainsley", "#8a6394"], ["hayes", "#3f8b71"], ["harris", "#42679a"]])
    assert.ok(css.includes('.pk-card[data-kid="' + k + '"] { --pk-kid: ' + c + "; }"), k);
  assert.match(css, /min-height: 64px/);
  for (const m of css.matchAll(/font(?:-size)?:[^;]*?(\d+)px/g)) assert.ok(+m[1] >= 22, m[0]);
  const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  for (const bg of ["#101118", "#1a1c26"]) { assert.ok(css.includes(bg)); assert.ok((lum("#ffffff") + 0.05) / (lum(bg) + 0.05) >= 5.11); }
  assert.doesNotMatch(css, /animation|transition|url\(|camo|opacity/);
  assert.doesNotMatch(css + js, /wardos-mark|wordmark|logo|camo|<img|<svg/i);
  assert.deepEqual(js.match(/"[^"\n]*\$[^"\n]*"/g), ['"$"'], "the only dollar string is the reject");
  assert.doesNotMatch(js, /house-checkoffs|HouseTapSync\.(?!hubNow)|kid-taps|method:\s*"POST"/);
});

test("render: three kid boards at 1080p with a fixture pack feed and a pinned clock", async (t) => {
  if (process.env.QA_NO_BROWSER === "1") return t.skip("QA_NO_BROWSER");
  const shots = process.env.PACKLIST1_SHOTS || "-";
  const res = await new Promise((ok) => {
    const c = spawn("python3", [path.join(ROOT, "scripts/qa/packlist1_render.py"), ROOT, shots], { env: process.env });
    let out = "", err = "";
    c.stdout.on("data", (d) => { out += d; }); c.stderr.on("data", (d) => { err += d; });
    const kill = setTimeout(() => c.kill("SIGKILL"), 1300000);
    c.on("close", (code) => { clearTimeout(kill); ok({ code, out, err }); });
  });
  assert.equal(res.code, 0, res.err.slice(-2000));
  const o = JSON.parse(res.out);
  const RGB = { ainsley: "rgb(138, 99, 148)", hayes: "rgb(63, 139, 113)", harris: "rgb(66, 103, 154)" };
  const sound = (s, where) => {
    assert.equal(s.shown, true, where);
    assert.equal(s.inView, true, where + " " + s.rect);
    assert.deepEqual(s.clipped, [], where);
    assert.deepEqual(s.hit, [], where + " overlaps");
    assert.equal(s.onTop, true, where + " every item is tappable");
    assert.ok(s.minH >= 64 && s.minFont >= 22, where + " " + s.minH + " " + s.minFont);
    assert.equal(s.imgs, 0, where);
    if (s.two) assert.ok(s.boxW <= 24.5, where + " two-column check box " + s.boxW + " px (the Harris 8x40 fit needs 24 px)");
    assert.doesNotMatch(s.text, /\$/, where);
    const am = Object.fromEntries(s.am);
    assert.ok(am.Morning < am.Evening, where + " morning on top " + JSON.stringify(s.am));
  };
  for (const [kid, b] of Object.entries(o.boards)) {
    sound(b.open, kid);
    assert.deepEqual(b.open.items, o.feed.kids[kid], kid + " items are the feed's, none invented");
    assert.equal(b.open.color, RGB[kid], kid);
    assert.equal(b.open.checked, 0, kid);
    sound(b.done, kid + " packed");
    assert.equal(b.done.count, "All packed!", kid);
    assert.equal(b.party, 1, kid);
    assert.equal(b.partyAgain, 1, kid + " one celebration per dropoff");
    assert.equal(b.reload.checked, o.feed.kids[kid].length, kid + " checks persist");
    assert.deepEqual(b.keys, ["wardos-packlist:v1:" + kid + ":" + o.feed.dropoff], kid + " local key only, feed not stored");
    assert.deepEqual(b.errors, [], kid);
  }
  assert.equal(o.before.shown, false);
  assert.equal(o.at1700.shown, true, "appears at 5 PM without a reload");
  assert.equal(o.atDropoff.shown, false);
  assert.equal(o.missing.shown, false);
  for (const [kid, s] of Object.entries(o.worst)) { sound(s, kid + " 8x40"); assert.equal(s.items.length, 8, kid); }
});
