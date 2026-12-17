/* HUBID1 · the hub accepts the kid record ids, one strict regex per form (node --test scripts/qa/hubid1.test.mjs).
   Spec SPEC-HUBID1-v2 (17ebb51d) + erratum N1-N4 (323f0fd0) + Alfred notes E1-E3. Law pin 1f82c45f.
   No live hub, no real config: the proxy runs under a temp HOME (700 dir) with a test token; the mock is the loopback
   mockApplyTaps. The mock file comes from HUBID1_MOCK (default the installed /workspace/prooflib/hub.mjs). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { spawnSync, spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnListening } from "./free-port.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PROXY = path.join(ROOT, "scripts/lights-write-proxy.mjs");
const MOCK = process.env.HUBID1_MOCK || "/workspace/prooflib/hub.mjs";
const SCRATCH = os.tmpdir();
const BASE_RE = /^(hay|har|ain)-[a-z0-9-]{2,24}$/; /* base l.120, pasted as the oracle */

/* temp HOME in a 700 dir, fresh, no link to the real config */
const TMP = fs.mkdtempSync(path.join(SCRATCH, "hubid1-"));
fs.chmodSync(TMP, 0o700);
const CFG = path.join(TMP, ".config", "wardos");
fs.mkdirSync(CFG, { recursive: true, mode: 0o700 });
const TOKEN = crypto.randomBytes(24).toString("base64url").slice(0, 32);
const TOKFILE = path.join(TMP, "tok");
fs.writeFileSync(TOKFILE, TOKEN, { mode: 0o600 });
fs.writeFileSync(path.join(CFG, "kasa.user"), "qzuser\n", { mode: 0o600 });
fs.writeFileSync(path.join(CFG, "kasa.password"), "qzpass\n", { mode: 0o600 });
test.after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* */ } });

/* N2 · switch HOME before the dynamic import; the proxy is imported only here */
const REAL_HOME = process.env.HOME;
process.env.HOME = TMP;
const P = await import(pathToFileURL(PROXY).href);
const M = await import(pathToFileURL(MOCK).href);

/* ---------- id samples ---------- */
const MIN = {
  check: "kc-hay-am1", lock: "kc-lock", kcfz: "kcfz-0000000000000-0000-0-0",
  kcpay: "kcpay-20261211-0-0-0000000000000-0000-0-0", kcfzx: "kcfzx-20260101",
  "kcwr-px": "kcwr-1-0-1000000000-p", "kcwr-ad": "kcwr-1-0-1000000000-a-1000000000-0000",
};
const MAX = {
  check: "kc-ain-wk9", lock: "kc-lock", kcfz: "kcfz-fffffffffffff-ffff-999-999",
  kcpay: "kcpay-20261231-999999-999999-fffffffffffff-ffff-999-999", kcfzx: "kcfzx-20991231",
  "kcwr-px": "kcwr-999999-9-9999999999-x", "kcwr-ad": "kcwr-999999-9-9999999999-d-9999999999-ffff",
};
const LEN = { check: [10, 10], lock: [7, 7], kcfz: [27, 31], kcpay: [41, 55], kcfzx: [14, 14], "kcwr-px": [21, 26], "kcwr-ad": [37, 42] };
const OVER = { /* one char over max, per form */
  check: "kc-ain-wk99", lock: "kc-lockk", kcfz: "kcfz-fffffffffffff-ffff-999-9999",
  kcpay: "kcpay-20261231-999999-999999-fffffffffffff-ffff-999-9999", kcfzx: "kcfzx-209912311",
  "kcwr-px": "kcwr-999999-9-99999999999-x", "kcwr-ad": "kcwr-999999-9-9999999999-d-9999999999-fffff",
  "kcwr-c": "kcwr-9999999-9-9999999999-x", "kcpay-cents": "kcpay-20261211-1000000-0-0000000000000-0000-0-0",
};
const ALL_CHECKS = [];
for (const k of ["hay", "har", "ain"]) for (const g of ["am", "pm", "wk"]) for (let i = 1; i <= 9; i++) ALL_CHECKS.push(`kc-${k}-${g}${i}`);
const REJECT = [
  ...Object.values(OVER),
  "kcfz-000000000000A-0000-0-0", "kcfz-0000000000000-0000-01-0", "kcpay-20261211-01-0-0000000000000-0000-0-0",
  "kcfzx-20261311", "kcfzx-20261211000000", "kc-hay-am0", "kc-hay-am10", "kc-har-pm0", "kc-hay-xx1", "kc-zzz-am1",
  "kcfzy-0000000000000-0000-0-0", "kcpayx-20261211-0-0-0000000000000-0000-0-0", "kc-locks", "kc-lock\n", "kc-lock ",
  "kcfz-0000000000000-0000-0-0\n", "kcfz-0000000000000-0000-0\n-0", "kcdrop-har-20261211-hay",
  "kcwr-1-0-1000000000-q", "kcwr-1-10-1000000000-p", "kcwr-1-0-1000000000-a-1000000000-ABCD",
  "kcwr-1-0-1000000000-a-1000000000-00g0", "kcwr-1-0-1000000000-p-1000000000-0000", "kcwr-01-0-1000000000-p",
  "KC-LOCK", "kc-hay-AM1", "kcfz-0000000000000-0000-0-0".toUpperCase(),
];
const KEY = (d) => `house-checkoffs:hayes:${d}`;

/* ---------- proxy over HTTP (port 0, temp HOME, test token) ---------- */
let H = null;
async function proxyUp() {
  if (H) return H;
  const env = { PATH: process.env.PATH, HOME: TMP, NODE_PATH: process.env.NODE_PATH || "", LANG: "C", TMPDIR: process.env.TMPDIR };
  H = spawnListening(process.execPath, [PROXY, "--host", "127.0.0.1", "--port", "0", "--token-file", TOKFILE, "--python", "/usr/bin/python3"], { env });
  assert.equal(await H.ready, true, "proxy did not start (log lines: " + H.log().split("\n").length + ")");
  return H;
}
test.after(() => { if (H) H.child.kill(); });
async function post(changes, token = TOKEN) {
  const h = await proxyUp();
  const r = await fetch(h.base + "/api/taps", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { "X-Lights-Proxy-Token": token } : {}) }, body: JSON.stringify({ changes }) });
  let j = null; try { j = await r.json(); } catch { /* */ }
  return { status: r.status, j };
}
async function getTaps() {
  const h = await proxyUp();
  const r = await fetch(h.base + "/api/taps", { headers: { "X-Lights-Proxy-Token": TOKEN } });
  return (await r.json()).taps;
}

/* ---------- tests ---------- */
test("N2 · the proxy module resolved its taps path under the temp HOME, never the real one", () => {
  assert.equal(os.homedir(), TMP);
  const tp = path.join(os.homedir(), ".config", "wardos", "kid-taps.json");
  assert.ok(tp.startsWith(TMP + path.sep), "taps path under tmp");
  assert.notEqual(TMP, REAL_HOME);
});

test("T1 accept · tapIdOk min/max per form, all 81 checks, one-over false; mock applies the same set", () => {
  for (const f of Object.keys(MIN)) {
    for (const id of [MIN[f], MAX[f]]) assert.equal(P.tapIdOk(id), true, f + " accept");
    assert.equal(MIN[f].length, LEN[f][0], f + " min len"); assert.equal(MAX[f].length, LEN[f][1], f + " max len");
    assert.equal(P.tapIdOk(OVER[f]), false, f + " one over");
    assert.equal(M.tapIdOk(OVER[f]), false, f + " one over (mock)");
  }
  for (const id of ALL_CHECKS) assert.equal(P.tapIdOk(id), true, id);
  assert.equal(ALL_CHECKS.length, 81);
  const ids = [...new Set([...Object.values(MIN), ...Object.values(MAX), ...ALL_CHECKS])];
  const taps = {}, now = 1765400000000;
  const applied = M.mockApplyTaps(taps, ids.map((id, i) => ({ key: KEY("2026-12-01"), id, v: true, t: 1765300000000 + i })), now);
  assert.equal(applied, ids.length);
  ids.forEach((id, i) => assert.deepEqual(taps[KEY("2026-12-01")][id], { v: true, t: 1765300000000 + i }, id));
});

test("T1 accept (HTTP) · the proxy stores every form and all 81 checks", async () => {
  const ids = [...new Set([...Object.values(MIN), ...Object.values(MAX), ...ALL_CHECKS])];
  const r = await post(ids.map((id, i) => ({ key: KEY("2026-12-02"), id, v: true, t: 1765300000000 + i })));
  assert.equal(r.status, 200); assert.equal(r.j.applied, ids.length);
  const k = r.j.taps[KEY("2026-12-02")];
  ids.forEach((id, i) => assert.deepEqual(k[id], { v: true, t: 1765300000000 + i }, id));
});

/* HUBID1 r2 (Alfred gate D1, IL-082) · law 05:52: the hub never refuses a kid id for 0 < t < 1e12, and the s.t <= 0 earned
   rule needs t <= 0 stored as sent. Both legs store kc-lock t:5 and non-fw kid ids at t:0 and t:-1 (no age).
   HUBFW1 amendment (SPEC-HUBFW1 v5 T8u, fwRefuse): a FIRST write of an fw id (kcfz, kcpay, kcfzx) with t <= 0 is refused,
   never stored; FW_SMALL_T asserts that on both legs. kc-lock and the check ids keep t <= 0 as sent. */
const SMALL_T = () => [{ key: KEY("2026-12-03"), id: MIN.lock, v: true, t: 5 }, { key: KEY("2026-12-03"), id: MIN.check, v: true, t: 0 },
  { key: KEY("2026-12-03"), id: MAX.check, v: true, t: -1 }];
const FW_SMALL_T = () => [{ key: KEY("2026-12-03"), id: MIN.kcfz, v: true, t: 0 }, { key: KEY("2026-12-03"), id: MAX.kcfz, v: true, t: -1 }];
test("T1b small and zero t (mock) · kc-lock t:5, kcfz t:0 and t:-1 are stored as sent", () => {
  const taps = {};
  assert.equal(M.mockApplyTaps(taps, SMALL_T(), 1765400000000), 3);
  for (const c of SMALL_T()) assert.deepEqual(taps[c.key][c.id], { v: true, t: c.t }, c.id + " t=" + c.t);
  assert.equal(M.mockApplyTaps(taps, FW_SMALL_T(), 1765400000000, []), 0, "HUBFW1: fw first write with t <= 0 refused (mock)");
  for (const c of FW_SMALL_T()) assert.equal(Object.prototype.hasOwnProperty.call(taps[c.key], c.id), false, "fw t=" + c.t + " absent (mock)");
});
test("T1b small and zero t (HTTP) · the proxy stores kc-lock t:5, kcfz t:0 and t:-1 as sent", async () => {
  const r = await post(SMALL_T());
  assert.equal(r.status, 200); assert.equal(r.j.applied, 3);
  for (const c of SMALL_T()) assert.deepEqual(r.j.taps[c.key][c.id], { v: true, t: c.t }, c.id + " t=" + c.t);
  const k = await getTaps();
  for (const c of SMALL_T()) assert.deepEqual(k[c.key][c.id], { v: true, t: c.t }, c.id + " read back");
  const f = await post(FW_SMALL_T());
  assert.equal(f.status, 200); assert.equal(f.j.applied, 0, "HUBFW1: fw first write with t <= 0 refused (HTTP)");
  for (const c of FW_SMALL_T()) assert.equal(Object.prototype.hasOwnProperty.call(f.j.taps[c.key], c.id), false, "fw t=" + c.t + " absent (HTTP)");
});

test("T2 reject · each case with its own unique control id on a fresh key date (HTTP + mock)", async () => {
  const now = 1765400000000, mt = {};
  for (let n = 0; n < REJECT.length; n++) {
    const bad = REJECT[n], ctl = "hay-c" + String(n + 1).padStart(3, "0"), t = 1765300000000 + n, key = KEY("2026-11-15");
    const ch = [{ key, id: ctl, v: true, t }, { key, id: bad, v: true, t }];
    const r = await post(ch);
    assert.equal(r.status, 200, "case " + n);
    assert.deepEqual(r.j.taps[key][ctl], { v: true, t }, "control present, case " + n);
    assert.equal(Object.prototype.hasOwnProperty.call(r.j.taps[key], bad), false, "reject absent, case " + n);
    assert.equal(r.j.applied, 1, "applied 1, case " + n);
    const a = M.mockApplyTaps(mt, ch, now);
    assert.deepEqual(mt[key][ctl], { v: true, t }, "mock control, case " + n);
    assert.equal(Object.prototype.hasOwnProperty.call(mt[key], bad), false, "mock reject absent, case " + n);
    assert.equal(a, 1, "mock applied 1, case " + n);
    assert.equal(P.tapIdOk(bad), false, "unit reject, case " + n);
  }
});

test("T3 legacy · hay-/har-/ain- ids match base on 200 seeded cases; 24 chars yes, 25 no", () => {
  let s = 20261210; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const CH = "abcdefghijklmnopqrstuvwxyz0123456789-_A. ";
  let pos = 0, neg = 0;
  for (let i = 0; i < 200; i++) {
    const pre = ["hay-", "har-", "ain-", "hay", "haz-"][Math.floor(rnd() * 5)];
    let tail = ""; const L = Math.floor(rnd() * 28);
    for (let j = 0; j < L; j++) tail += rnd() < 0.85 ? CH[Math.floor(rnd() * 37)] : CH[Math.floor(rnd() * CH.length)];
    const id = pre + tail, want = BASE_RE.test(id);
    if (want) pos++; else neg++;
    assert.equal(P.tapIdOk(id), want, "case " + i); assert.equal(M.tapIdOk(id), want, "mock case " + i);
  }
  assert.ok(pos > 20 && neg > 20, "seeded set has both outcomes");
  assert.equal(P.tapIdOk("hay-bed"), true);
  assert.equal(P.tapIdOk("hay-" + "a".repeat(24)), true);
  assert.equal(P.tapIdOk("hay-" + "a".repeat(25)), false);
});

test("T4 parity · tables equal field by field, fw only on kcfz/kcpay/kcfzx (HUBFW1), flags empty; 400 mixed cases store identically", async () => {
  assert.ok(Array.isArray(M.KID_RECORD_FORMS), "mock exports KID_RECORD_FORMS");
  assert.equal(P.KID_RECORD_FORMS.length, 7); assert.equal(M.KID_RECORD_FORMS.length, 7);
  assert.ok(Object.isFrozen(P.KID_RECORD_FORMS)); assert.ok(Object.isFrozen(M.KID_RECORD_FORMS));
  P.KID_RECORD_FORMS.forEach((f, i) => {
    const g = M.KID_RECORD_FORMS[i];
    assert.equal(g.name, f.name); assert.equal(g.re.source, f.re.source, f.name); assert.equal(f.re.flags, ""); assert.equal(g.re.flags, "");
    const fw = ["kcfz", "kcpay", "kcfzx"].includes(f.name); /* HUBFW1 flips these three; every other row stays false */
    assert.equal(f.fw, fw, f.name + " fw flag (proxy)"); assert.equal(g.fw, fw, f.name + " fw flag (mock)");
  });
  assert.equal(M.TAP_ID_RE.source, BASE_RE.source);
  /* 400 cases in batches, explicit t, no age; the HTTP and mock legs see the same sequence */
  let s = 7; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pool = [...Object.values(MIN), ...Object.values(MAX), ...REJECT, "hay-bed", "har-x1", "ain-qz-9", 12345, null];
  const key = KEY("2026-10-05"), batches = [];
  for (let b = 0; b < 20; b++) {
    const ch = [];
    for (let i = 0; i < 20; i++) {
      const x = pool[Math.floor(rnd() * pool.length)], t = 1765000000000 + Math.floor(rnd() * 5) * 1000;
      if (rnd() < 0.05) { ch.push(null); continue; }
      ch.push({ key: rnd() < 0.1 ? "house-checkoffs:qz:2026-10-05" : key, id: x, v: rnd() < 0.5, t });
    }
    batches.push(ch);
  }
  /* equal-t ties: false then true at the same t, and true then false */
  batches.push([{ key, id: "hay-tie1", v: false, t: 1765000009000 }, { key, id: "hay-tie1", v: true, t: 1765000009000 },
    { key, id: "hay-tie2", v: true, t: 1765000009000 }, { key, id: "hay-tie2", v: false, t: 1765000009000 }]);
  /* > 2000 batch: change 2001 must not land */
  const big = []; for (let i = 0; i < 2000; i++) big.push({ key: KEY("2026-10-06"), id: "kc-hay-am1", v: i % 2 === 0, t: 1765000000000 + i });
  big.push({ key: KEY("2026-10-06"), id: "kc-hay-am2", v: true, t: 1765000099999 });
  batches.push(big);
  const mt = {};
  for (const ch of batches) { const r = await post(ch); assert.equal(r.status, 200); M.mockApplyTaps(mt, ch, 1765400000000); }
  const ht = await getTaps();
  const strip = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => /2026-10-0[56]$/.test(k)));
  assert.deepEqual(strip(ht), strip(mt));
  assert.deepEqual(ht[key]["hay-tie1"], { v: true, t: 1765000009000 });
  assert.deepEqual(ht[key]["hay-tie2"], { v: true, t: 1765000009000 });
  assert.equal(Object.prototype.hasOwnProperty.call(ht[KEY("2026-10-06")], "kc-hay-am2"), false, "2001st change dropped");
  assert.equal(ht["house-checkoffs:qz:2026-10-05"], undefined);
});

test("T5 HTTP · mixed POST gives 200 {ok, applied, taps, now, ts}; no token is 401", async () => {
  const key = KEY("2026-09-07");
  const r = await post([{ key, id: "kc-lock", v: true, t: 1765000000001 }, { key, id: "kc-lock ", v: true, t: 1765000000001 }, { key, id: MIN.kcfz, v: true, t: 1765000000002 }]);
  assert.equal(r.status, 200);
  for (const f of ["ok", "applied", "taps", "now", "ts"]) assert.ok(f in r.j, f);
  assert.equal(r.j.ok, true); assert.equal(r.j.applied, 2);
  assert.deepEqual(Object.keys(r.j.taps[key]).sort(), ["kc-lock", MIN.kcfz].sort());
  const n = await post([{ key, id: "kc-hay-am3", v: true, t: 1 }], "");
  assert.equal(n.status, 401, "no token must be refused (auth is live)");
  assert.ok(fs.existsSync(path.join(CFG, "kid-taps.json")), "the proxy wrote under the temp HOME");
});

const pyOk = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
test("T6 tapsync · a page pushes kc-lock, a kcfz and a check to the mock; a second context reads all three back", pyOk ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" }, async () => {
  const state = {}, tapsync = fs.readFileSync(path.join(ROOT, "house-tapsync.js"), "utf8"), audit = fs.readFileSync(path.join(ROOT, "house-audit.js"), "utf8");
  const srv = http.createServer((req, res) => {
    const C = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,OPTIONS" };
    const u = new URL(req.url, "http://x");
    if (req.method === "OPTIONS") { res.writeHead(204, C); return res.end(); }
    if (u.pathname === "/page") { res.writeHead(200, { "content-type": "text/html" }); return res.end(`<!doctype html><html><head><script>window.HouseHub={lights:function(){return location.origin},okForKey:function(){return true}};</script><script src="/house-tapsync.js"></script></head><body>qz</body></html>`); }
    if (u.pathname === "/house-tapsync.js") { res.writeHead(200, { "content-type": "text/javascript" }); return res.end(tapsync); }
    if (u.pathname === "/house-audit.js") { res.writeHead(200, { "content-type": "text/javascript" }); return res.end(audit); }
    if (u.pathname === "/api/taps") {
      let b = ""; req.on("data", (d) => (b += d));
      req.on("end", () => {
        const out = { ok: true, taps: state, now: Date.now(), ts: new Date().toISOString() };
        if (req.method === "POST") { let j = {}; try { j = JSON.parse(b || "{}") || {}; } catch { /* */ } out.applied = M.mockApplyTaps(state, j.changes, Date.now()); }
        res.writeHead(200, { ...C, "content-type": "application/json" }); res.end(JSON.stringify(out));
      });
      return;
    }
    res.writeHead(404, C); res.end("{}");
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  try {
    const key = KEY("2026-12-14"), ids = ["kc-lock", MIN.kcfz, "kc-hay-am1"];
    const env = { PATH: process.env.PATH, HOME: TMP, LANG: "C", TMPDIR: process.env.TMPDIR };
    const r = await new Promise((resolve) => {
      const c = spawn("python3", [path.join(ROOT, "scripts/qa/hubid1_t6.py"), `http://127.0.0.1:${srv.address().port}`, key, ids.join(",")], { env });
      let o = "", e = ""; c.stdout.on("data", (d) => (o += d)); c.stderr.on("data", (d) => (e += d));
      c.on("exit", (code) => resolve({ code, o, e }));
    });
    assert.equal(r.code, 0, "t6 helper exit (stderr lines " + r.e.split("\n").length + ")");
    const j = JSON.parse(r.o.trim().split("\n").pop());
    assert.equal(j.pushed, true); assert.equal(j.queued, 0);
    for (const id of ids) { assert.equal(j.readback[id], true, "read back " + id); assert.equal(state[key][id].v, true, "hub has " + id); }
  } finally { srv.close(); }
});

test("T7 kcpay edges · 55-char and 41-char accepted; 1000000 cents rejected", () => {
  const big = "kcpay-20261231-999999-999999-fffffffffffff-ffff-999-999", small = "kcpay-20261211-0-0-0000000000000-0000-0-0";
  assert.equal(big.length, 55); assert.equal(small.length, 41);
  for (const T of [P, M]) { assert.equal(T.tapIdOk(big), true); assert.equal(T.tapIdOk(small), true); assert.equal(T.tapIdOk(OVER["kcpay-cents"]), false); }
});
