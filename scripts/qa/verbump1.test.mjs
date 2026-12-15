/* VERBUMP1 + FRESH1 (IL-003, IL-021, IL-044) · a ship moves the stamp, and a Pages board never asks its own origin for /wx.
   IL-003/IL-044: HOTFIX1 r3-r7 reused one ?v= token and version.json / the house-build meta sat on one value, so the wall (house-fresh.js
   reloads only on a NEW token) never took r7. scripts/release-stamp.mjs is the release step; scripts/release-manifest.json records the
   previous and the current ship. This test fails when: the tree is not the recorded ship, version.json or any house-build meta is not
   the shipped token, the token did not change since the previous ship (or was used before), or an asset whose bytes changed still
   carries a ?v= it carried before. Static and git-free (runs in a git-archive tree); no browser, no network, no skips. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { scan, ship, verify, init, pages, versionToken } from "../release-stamp.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("VERBUMP1 · the tree is the recorded ship: version.json, every house-build meta, every asset and its ?v= stamp", () => {
  assert.deepEqual(verify(ROOT), []);
});

test("VERBUMP1 · the ship moved the stamp: new token, never used before, and the wall meta equals version.json", () => {
  const m = JSON.parse(rd("scripts/release-manifest.json"));
  assert.notEqual(m.cur.token, m.prev.token, "token changed since the previous ship");
  assert.ok(!m.prev.assets || !Object.values(m.prev.assets).some((e) => e.tags.includes(m.cur.token)), "token is not a ?v= any asset carried at the previous ship");
  assert.ok(m.used.includes(m.prev.token) && m.used.filter((t) => t === m.cur.token).length === 1);
  assert.equal(versionToken(ROOT), m.cur.token);
  assert.ok(rd("sheet-index.html").includes('<meta name="house-build" content="' + m.cur.token + '"'), "wall page meta");
  assert.ok(!/[@]/.test(m.cur.token) && !/\d{3}[-.]\d{3}/.test(m.cur.token), "token is not an address or a phone");
});

test("VERBUMP1 · every asset that changed since the previous ship carries a ?v= it never carried (FRESH1 on the touched set)", () => {
  const m = JSON.parse(rd("scripts/release-manifest.json"));
  const moved = Object.keys(m.cur.assets).filter((a) => !m.prev.assets[a] || m.prev.assets[a].sha !== m.cur.assets[a].sha || (m.cur.retoken || []).includes(a));
  for (const a of moved) if (m.prev.assets[a]) assert.deepEqual(m.prev.assets[a].tags.filter((t) => m.cur.assets[a].tags.includes(t)), [], a);
});

/* the release step itself, on a small throw-away tree */
function fixture() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "verbump1-"));
  fs.mkdirSync(path.join(d, "scripts"));
  fs.mkdirSync(path.join(d, "sub"));
  fs.writeFileSync(path.join(d, "a.js"), "var a=1;\n");
  fs.writeFileSync(path.join(d, "b.js"), "var b=1;\n");
  fs.writeFileSync(path.join(d, "c.css"), "p{}\n");
  fs.writeFileSync(path.join(d, "version.json"), '{"token":"t0"}\n');
  fs.writeFileSync(path.join(d, "index.html"), '<meta name="house-build" content="t0" />\n<script src="a.js?v=A0"><\/script>\n<script src="b.js?v=B0"><\/script>\n<link rel="stylesheet" href="c.css?v=C0">\n');
  fs.writeFileSync(path.join(d, "sub", "p.html"), '<script src="../a.js?v=A0"><\/script><script src="../b.js?v=B0"><\/script>\n');
  init(d);
  return d;
}
const bump = (d, f) => fs.appendFileSync(path.join(d, f), "//x\n");

test("VERBUMP1 release step · the first ship record is not a ship: the stamp has not moved", () => {
  const d = fixture();
  assert.ok(verify(d).some((l) => /stamp did not change/.test(l)));
});

test("VERBUMP1 release step · a ship bumps version.json, every house-build meta and the ?v= of exactly the changed assets", () => {
  const d = fixture();
  bump(d, "a.js");
  assert.ok(verify(d).some((l) => /a\.js changed after the ship record/.test(l)), "an edit with no release step is red");
  const r = ship(d, "t1");
  assert.deepEqual(r.touched, ["a.js"]);
  assert.equal(versionToken(d), "t1");
  assert.equal(JSON.parse(fs.readFileSync(path.join(d, "version.json"), "utf8")).token, "t1");
  const idx = fs.readFileSync(path.join(d, "index.html"), "utf8"), sub = fs.readFileSync(path.join(d, "sub", "p.html"), "utf8");
  assert.ok(idx.includes('content="t1"'), "meta bumped");
  assert.ok(idx.includes("a.js?v=t1") && sub.includes("../a.js?v=t1"), "touched asset re-tokened on every page");
  assert.ok(idx.includes("b.js?v=B0") && idx.includes("c.css?v=C0") && sub.includes("../b.js?v=B0"), "untouched assets keep their token");
  assert.deepEqual(verify(d), []);
  const m = JSON.parse(fs.readFileSync(path.join(d, "scripts/release-manifest.json"), "utf8"));
  assert.equal(m.prev.token, "t0");
  assert.equal(m.cur.token, "t1");
});

test("VERBUMP1 release step · a ship with no asset change still moves version.json and the meta; --retoken forces an asset", () => {
  const d = fixture();
  const r = ship(d, "t1", ["c.css"]);
  assert.deepEqual(r.touched, ["c.css"]);
  assert.ok(fs.readFileSync(path.join(d, "index.html"), "utf8").includes("c.css?v=t1"));
  assert.deepEqual(verify(d), []);
  const r2 = ship(d, "t2");
  assert.deepEqual(r2.touched, []);
  assert.equal(versionToken(d), "t2");
  assert.deepEqual(verify(d), []);
});

test("VERBUMP1 release step · a token that was used before (or is the current one) is refused and nothing is written", () => {
  const d = fixture();
  bump(d, "a.js");
  const before = fs.readFileSync(path.join(d, "index.html"), "utf8");
  for (const t of ["t0", "A0", "B0"]) assert.throws(() => ship(d, t), /already used/, t);
  assert.throws(() => ship(d, "x@y.z"), /token must be/);
  assert.throws(() => ship(d, "t9", ["nope.js"]), /not an asset/);
  assert.equal(fs.readFileSync(path.join(d, "index.html"), "utf8"), before);
  assert.equal(versionToken(d), "t0");
  ship(d, "t1");
  assert.throws(() => ship(d, "t1"), /already used/, "the same token twice in a row");
  assert.throws(() => ship(d, "t0"), /already used/, "an older token again");
});

test("VERBUMP1 release step · each skipped bump is red: version.json, a meta, a re-token, a token reuse, an unrecorded edit", () => {
  const sh = () => { const d = fixture(); bump(d, "a.js"); ship(d, "t1"); assert.deepEqual(verify(d), []); return d; };
  let d = sh();
  fs.writeFileSync(path.join(d, "version.json"), '{"token":"t0"}\n');
  assert.ok(verify(d).some((l) => /version\.json token/.test(l)), "version.json not bumped");
  d = sh();
  fs.writeFileSync(path.join(d, "index.html"), fs.readFileSync(path.join(d, "index.html"), "utf8").replace('content="t1"', 'content="t0"'));
  assert.ok(verify(d).some((l) => /house-build meta/.test(l)), "meta not bumped");
  d = sh();
  fs.writeFileSync(path.join(d, "index.html"), fs.readFileSync(path.join(d, "index.html"), "utf8").replace("a.js?v=t1", "a.js?v=A0"));
  fs.writeFileSync(path.join(d, "sub", "p.html"), fs.readFileSync(path.join(d, "sub", "p.html"), "utf8").replace("a.js?v=t1", "a.js?v=A0"));
  assert.ok(verify(d).some((l) => /a\.js \?v= A0 is not the shipped t1/.test(l)), "?v= not bumped");
  d = sh();
  bump(d, "b.js");
  assert.ok(verify(d).some((l) => /b\.js changed after the ship record/.test(l)), "edit after the ship");
  /* a record that claims a changed asset kept its old ?v= (the HOTFIX1 r3-r7 reuse) */
  d = sh();
  const mp = path.join(d, "scripts/release-manifest.json"), m = JSON.parse(fs.readFileSync(mp, "utf8"));
  m.cur.assets["a.js"].tags = ["A0"];
  for (const f of ["index.html", "sub/p.html"]) fs.writeFileSync(path.join(d, f), fs.readFileSync(path.join(d, f), "utf8").replace(/a\.js\?v=t1/g, "a.js?v=A0"));
  fs.writeFileSync(mp, JSON.stringify(m));
  assert.ok(verify(d).some((l) => /a\.js changed \(or was re-tokened\) but still carries a \?v= it shipped with before: A0/.test(l)), "touched asset kept its old token");
  /* same token as the previous ship */
  d = sh();
  const m2 = JSON.parse(fs.readFileSync(mp.replace(/.*/, path.join(d, "scripts/release-manifest.json")), "utf8"));
  m2.cur.token = "t0";
  fs.writeFileSync(path.join(d, "scripts/release-manifest.json"), JSON.stringify(m2));
  assert.ok(verify(d).some((l) => /stamp did not change/.test(l)), "same stamp as the previous ship");
});

test("VERBUMP1 · every page that carries a house-build meta is found (the wall page has one)", () => {
  const s = scan(ROOT);
  assert.ok(s.metas.some((x) => x.page === "sheet-index.html"));
  assert.ok(pages(ROOT).length > 20);
});

/* IL-021 · /wx on a Pages host */
async function asked(host, hub) {
  const urls = [];
  const win = { location: { hostname: host, origin: "https://" + host }, HouseHub: hub ? { cams: () => hub } : undefined };
  const ctx = vm.createContext({ Math, JSON, Date, console, setTimeout, clearTimeout, AbortController, Promise });
  ctx.window = ctx; ctx.self = ctx;
  ctx.fetch = (u) => { urls.push(String(u)); return Promise.reject(new Error("down")); };
  vm.runInContext(rd("livewx-core.js"), ctx);
  await ctx.LiveWxCore.fetchWx(win, 50).catch(() => {});
  return urls;
}
test("IL-021 · a *.github.io board never fetches its own /wx (no 404 on a Pages load), and still asks the pinned hub", async () => {
  for (const host of ["dmward23-web.github.io", "QZUSER.GITHUB.IO", "github.io"]) {
    const u = await asked(host, "https://qzhub.invalid-not:8787");
    assert.deepEqual(u, ["https://qzhub.invalid-not:8787/wx"], host);
    assert.deepEqual(await asked(host, ""), [], host + " with no hub pin asks nothing");
  }
});
test("IL-021 · every other host still asks its own /wx first (the hub origin serves the boards)", async () => {
  assert.deepEqual(await asked("127.0.0.1", "https://qzhub.invalid-not:8787"), ["/wx", "https://qzhub.invalid-not:8787/wx"]);
  assert.deepEqual(await asked("qzhub.example", ""), ["/wx"]);
  assert.deepEqual(await asked("notgithub.io.example.com", ""), ["/wx"], "only a real github.io host skips");
});
test("IL-021 · no other client code asks same-origin /wx: the one bare fetch is the house-weather fallback, and every page that loads it loads livewx-core.js first", () => {
  const hits = [];
  const walk = (d) => { for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
    const rel = path.join(d, e.name);
    if (e.isDirectory()) { if (!/^(scripts|plates|plates-receipt|vendor|node_modules|\.git)$/.test(e.name)) walk(rel); }
    else if (/\.(js|html)$/.test(e.name) && /fetch\(\s*["']\/wx/.test(fs.readFileSync(path.join(ROOT, rel), "utf8"))) hits.push(rel);
  } };
  walk(".");
  assert.deepEqual(hits, ["house-weather.js"]);
  const wp = pages(ROOT).filter((f) => /house-weather\.js/.test(fs.readFileSync(f, "utf8")));
  assert.ok(wp.length >= 5);
  for (const f of wp) {
    const s = fs.readFileSync(f, "utf8");
    assert.ok(s.search(/livewx-core\.js/) >= 0 && s.search(/livewx-core\.js/) < s.search(/house-weather\.js/), path.relative(ROOT, f) + " loads livewx-core.js before house-weather.js");
  }
});
