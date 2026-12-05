/* CALX1 · PFCACHE1 v3 amendment (Atlas 12/5, STALEOK1 Q1 (B) hardened). One stored calendar copy: a money-free extract of
   cal-live (upcomingLeaves summary/start/end/allDay/busy/us + fetchedAt + status) under "wardos-calx:v1", 14 days, adult and
   hub pages only. Kid paths never write, read or remove it. A money, therapy or denied match REFUSES the write. Purged on
   unpair and on a key-version mismatch. Every check here has a red control that must fail. Synthetic neutral fixtures only. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rd = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const KEY = "wardos-calx:v1";
const NOW = Date.parse("2026-12-05T09:40:00-06:00");
const row = (id, summary, h) => ({ id, summary, start: new Date(NOW + h * 3600e3).toISOString(), end: new Date(NOW + (h + 1) * 3600e3).toISOString(),
  location: "Bluefield Library", busy: true, allDay: false, us: false });
const CLEAN = { status: "live", fetchedAt: new Date(NOW - 600e3).toISOString(), upcomingLeaves: [row("a1", "Ainsley · Northside Pool swim", 2), row("a2", "Ainsley · Bluefield library", 25)] };

function box({ store = {}, page = "/sheet-index.html", kidWorld = false, token = true, fetchImpl, src = rd("private-feed.js") } = {}) {
  const log = { set: [], get: [], del: [] };
  const ls = {
    getItem: (k) => { log.get.push(k); return k in store ? store[k] : null; },
    setItem: (k, v) => { log.set.push(k); store[k] = String(v); },
    removeItem: (k) => { log.del.push(k); delete store[k]; },
    key: (i) => Object.keys(store)[i] ?? null,
    get length() { return Object.keys(store).length; }
  };
  if (token) store["wardos-private-feed-token"] = "wall-key-wall-key-01";
  const node = () => ({ appendChild() {}, setAttribute() {}, removeAttribute() {}, getAttribute() { return null; }, hasAttribute: () => false, textContent: "", style: {}, classList: { toggle() {}, add() {}, remove() {} }, addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) });
  const body = node(); body.hasAttribute = (a) => kidWorld && a === "data-kid-world";
  const document = { readyState: "complete", head: node(), body, addEventListener() {}, write() {}, createElement: node, documentElement: node(), querySelector: () => null, querySelectorAll: () => [] };
  const D = class extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
  const ctx = vm.createContext({
    Intl, Date: D, URL, Promise, JSON, WeakSet, decodeURIComponent, console: { log() {}, warn() {}, error() {} },
    setTimeout: () => 1, clearTimeout() {}, localStorage: ls, document,
    location: { href: "https://house.test" + page, origin: "https://house.test", pathname: page, search: "" },
    HouseHub: { lights: () => "https://hub.test", okForKey: () => true },
    fetch: fetchImpl || (() => Promise.reject(new Error("offline"))), CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
    addEventListener() {}
  });
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.runInContext(rd("house-face-law.js"), ctx, { filename: "house-face-law.js" });
  vm.runInContext(src, ctx, { filename: "private-feed.js" });
  log.set.length = 0; log.get.length = 0; log.del.length = 0;   /* count only what get() does; boot is checked separately */
  return { ctx, store, log };
}
const ok = (b) => () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(JSON.stringify(b))) });

async function reloadCase(src) {
  const store = {};
  const live = box({ store, fetchImpl: ok(CLEAN), src });
  await live.ctx.PrivateFeed.get("cal-live");
  const bad = [];
  const ex = store[KEY] ? JSON.parse(store[KEY]) : null;
  if (!ex) bad.push("adult page stored no extract");
  else {
    const keys = [...new Set(ex.upcomingLeaves.flatMap((r) => Object.keys(r)))].sort().join(",");
    if (keys !== "allDay,busy,end,start,summary,us") bad.push("extract fields " + keys);
    if (Object.keys(ex).sort().join(",") !== "at,fetchedAt,status,upcomingLeaves,v") bad.push("extract top keys");
  }
  const again = box({ store, src });   /* reload while the hub is down */
  const r = await again.ctx.PrivateFeed.get("cal-live");
  const got = (r && r.data && r.data.upcomingLeaves) || [];
  if (!(r && r.status === "stale")) bad.push("reload status " + (r && r.status));
  if (!got.some((x) => /Bluefield library/.test(x.summary))) bad.push("reload lost the leaves");
  return bad;
}
const OFF = (s) => s.replace('    lsSet(CALX_KEY, json); return "ok";', '    return "ok";');   /* storage layer off */

test("CALX1: an adult/hub page stores the extract (allowed fields only) and a reload during a hub outage serves it as stale", async () => {
  const bad = await reloadCase(rd("private-feed.js"));
  assert.deepEqual(bad, [], bad.join("\n"));
});
test("CALX1 RED control: storage layer off, the outage reload must fail", async () => {
  const src = rd("private-feed.js"); assert.equal(src.split('    lsSet(CALX_KEY, json); return "ok";').length, 2, "red anchor");
  assert.ok((await reloadCase(OFF(src))).length > 0, "red control passed: the test cannot fail");
});

async function kidCase(src) {
  const bad = [];
  for (const [page, kidWorld] of [["/kid-ainsley.html", false], ["/kid-hayes", false], ["/mercury-run.html", false], ["/sheet-chores.html", true]]) {
    const store = { [KEY]: JSON.stringify({ v: 1, at: NOW - 1000, fetchedAt: null, status: "live", upcomingLeaves: [{ summary: "Planted row" }] }) };
    const before = store[KEY];
    const live = box({ store, page, kidWorld, fetchImpl: ok(CLEAN), src });
    await live.ctx.PrivateFeed.get("cal-live");
    const down = box({ store, page, kidWorld, src });
    const r = await down.ctx.PrivateFeed.get("cal-live");
    const touched = [...live.log.set, ...live.log.get, ...live.log.del, ...down.log.set, ...down.log.get, ...down.log.del].filter((k) => String(k).startsWith("wardos-calx:"));
    if (touched.length) bad.push(page + " touched the key " + touched.join(","));
    if (store[KEY] !== before) bad.push(page + " changed the key");
    if (r && r.data && JSON.stringify(r.data).includes("Planted row")) bad.push(page + " served the extract");
  }
  return bad;
}
const KID_OFF = (s) => s.split("if (!ls || kidBoard() || !token()").join("if (!ls || !token()");
test("CALX1: a kid path or kid board never writes, reads or removes the key (live and outage)", async () => {
  const bad = await kidCase(rd("private-feed.js"));
  assert.deepEqual(bad, [], bad.join("\n"));
});
test("CALX1 RED control: kid guard removed, the kid check must fail", async () => {
  const src = rd("private-feed.js"); assert.equal(src.split("if (!ls || kidBoard() || !token()").length, 3, "red anchors");
  assert.ok((await kidCase(KID_OFF(src))).length > 0, "red control passed: the test cannot fail");
});
test("CALX1: boot on a kid path never touches the key either (no purge, no read)", () => {
  const store = { [KEY]: "x", "wardos-calx:v0": "y" };
  box({ store, page: "/kid-harris.html", token: false });
  assert.equal(store[KEY], "x"); assert.equal(store["wardos-calx:v0"], "y");
});

async function moneyCase(src, summary) {
  const store = {};
  const b = box({ store, fetchImpl: ok({ ...CLEAN, upcomingLeaves: [...CLEAN.upcomingLeaves, row("m1", summary, 30)] }), src });
  await b.ctx.PrivateFeed.get("cal-live");
  return store[KEY] ? ["stored: " + summary] : [];
}
const MONEY_OFF = (s) => s.replace('    if (MONEY_RE.test(json) || json.indexOf("$") >= 0) return "money";', "").replace('    if (L.MONEY_RE) {', "    if (false) {");
test("CALX1: a money string refuses the write (nothing stored, nothing stripped)", async () => {
  for (const s of ["Ainsley · pay $40 fee", "Ainsley · Team Blue dues 40 dollars $"]) assert.deepEqual(await moneyCase(rd("private-feed.js"), s), []);
});
test("CALX1 RED control: money check removed, the money write must be caught", async () => {
  const src = rd("private-feed.js");
  assert.notEqual(MONEY_OFF(src), src, "red anchor");
  assert.ok((await moneyCase(MONEY_OFF(src), "Ainsley · pay $40 fee")).length > 0, "red control passed: the test cannot fail");
});
test("CALX1: a therapy row refuses the write, and refusal drops an older copy", async () => {
  const store = { [KEY]: JSON.stringify({ v: 1, at: NOW - 1000, fetchedAt: null, status: "live", upcomingLeaves: [{ summary: "Old row" }] }) };
  const b = box({ store, fetchImpl: ok({ ...CLEAN, upcomingLeaves: [...CLEAN.upcomingLeaves, row("t1", "Dan · counseling session", 5)] }) });
  await b.ctx.PrivateFeed.get("cal-live");
  assert.equal(store[KEY], undefined);
});
test("CALX1: no law loaded refuses the write", async () => {
  const store = {};
  const b = box({ store, fetchImpl: ok(CLEAN) });
  vm.runInContext("delete window.HouseFaceLaw; delete globalThis.HouseFaceLaw;", b.ctx);
  assert.equal(vm.runInContext("typeof window.HouseFaceLaw", b.ctx), "undefined", "law really gone");
  await b.ctx.PrivateFeed.get("cal-live");
  assert.equal(store[KEY], undefined);
});
test("CALX1: unpair (no device key) and key-version mismatch purge at boot; a copy older than 14 days is never served", async () => {
  const s1 = { [KEY]: "{}", "wardos-calx:v0": "{}" };
  box({ store: s1, token: false });
  assert.deepEqual(Object.keys(s1).filter((k) => k.startsWith("wardos-calx:")), [], "unpaired screen keeps no extract");
  const s2 = { [KEY]: JSON.stringify({ v: 1, at: NOW - 1000, upcomingLeaves: [] }), "wardos-calx:v0": "{}" };
  box({ store: s2 });
  assert.deepEqual(Object.keys(s2).filter((k) => k.startsWith("wardos-calx:")), [KEY], "old version purged, current kept");
  const s3 = { [KEY]: JSON.stringify({ v: 1, at: NOW - 15 * 864e5, fetchedAt: null, status: "live", upcomingLeaves: [{ summary: "Ainsley · Bluefield library" }] }) };
  const r = await box({ store: s3 }).ctx.PrivateFeed.get("cal-live");
  assert.ok(!(r && r.data && JSON.stringify(r.data).includes("Bluefield")), "expired copy served");
  assert.equal(s3[KEY], undefined, "expired copy dropped");
});
