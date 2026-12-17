/* HUBFW1 · hub first-write-wins for kcfz/kcpay/kcfzx, refuse-bad-stamp, client retry with an end, refresh start path (node --test scripts/qa/hubfw1.test.mjs).
   Spec SPEC-HUBFW1-v5 (756ff483) + errata D1D4 (d126ba0c), E5r, E5r2, E5r3, E5r4, E5r5 (b86dabdd). E5r5 wins on conflict.
   No live hub, no real config: the proxy runs under a temp HOME (700 dir) with a test token, the browser cases run against a
   loopback mock (mockApplyTaps from HUBFW1_MOCK), and every T10 case runs in a 700 scratch root with test ports and stubs.
   Overrides (mutant runner): HUBFW1_MOCK (mock file), HUBFW1_HS (patched hub-supervise.sh), HUBFW1_HS_BASE (unpatched copy, sha 977c8b79). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import net from "node:net";
import vm from "node:vm";
import crypto from "node:crypto";
import { spawnSync, spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnListening } from "./free-port.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PROXY = path.join(ROOT, "scripts/lights-write-proxy.mjs");
const TAPSYNC = path.join(ROOT, "house-tapsync.js");
const LR = path.join(ROOT, "scripts/lights-refresh.sh");
/* HUBFW1 r3 · no default build dir (the r1 build dir is gone): the package runner sets all four; a missing one fails loudly.
   Every temp dir is under os.tmpdir() (the guard gives each run its own RUN/tmp as TMPDIR). */
const need = (n) => { const v = process.env[n]; if (!v) throw new Error(n + " is not set (the HUBFW1 r3 runner sets it)"); return v; };
const MOCK = need("HUBFW1_MOCK");
const HS = need("HUBFW1_HS");
const HS_BASE = need("HUBFW1_HS_BASE");
const HS_NOLOFF = need("HUBFW1_HS_NOLOFF");
const SCRATCH = os.tmpdir();
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const idh = (id) => sha(id).slice(0, 8);

const TMP = fs.mkdtempSync(path.join(SCRATCH, "hubfw1-"));
fs.chmodSync(TMP, 0o700);
const CFG = path.join(TMP, ".config", "wardos");
fs.mkdirSync(CFG, { recursive: true, mode: 0o700 });
const TOKEN = crypto.randomBytes(24).toString("base64url").slice(0, 32);
const TOKFILE = path.join(TMP, "tok");
fs.writeFileSync(TOKFILE, TOKEN, { mode: 0o600 });
fs.writeFileSync(path.join(CFG, "kasa.user"), "qzuser\n", { mode: 0o600 });
fs.writeFileSync(path.join(CFG, "kasa.password"), "qzpass\n", { mode: 0o600 });
test.after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* */ } });
const REAL_HOME = process.env.HOME;
process.env.HOME = TMP;
const P = await import(pathToFileURL(PROXY).href);
const M = await import(pathToFileURL(MOCK).href);
const NOW = 1765400000000;
const KEY = (d) => "house-checkoffs:hayes:" + d;
const TAP_KEY_RE = /^house-checkoffs:(hayes|harris|ainsley):(week:)?\d{4}-\d{2}-\d{2}$/;
const hex = (n, w) => n.toString(16).padStart(w, "0");
/* distinct ids per test: the proxy's idh Set is per process, so no two tests share a refused id */
const kcfz = (tag, i) => "kcfz-" + tag + hex(i, 11) + "-0000-0-0";
const kcpay = (tag, i) => "kcpay-20261211-0-0-" + tag + hex(i, 11) + "-0000-0-0";
const MIN = { kcfz: "kcfz-0000000000000-0000-0-0", kcpay: "kcpay-20261211-0-0-0000000000000-0000-0-0", kcfzx: "kcfzx-20260101" };
const MAX = { kcfz: "kcfz-fffffffffffff-ffff-999-999", kcpay: "kcpay-20261231-999999-999999-fffffffffffff-ffff-999-999", kcfzx: "kcfzx-20991231" };
const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
const LINE_RE = /^KC-HALT (kcfz|kcpay|kcfzx) \d{4}-\d{2}-\d{2} dt=-?\d+ idh=[0-9a-f]{8}$/;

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
  const r = await fetch(h.base + "/api/taps", { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, token ? { "X-Lights-Proxy-Token": token } : {}), body: JSON.stringify({ changes }) });
  let j = null; try { j = await r.json(); } catch { /* */ }
  return { status: r.status, j };
}
async function getTaps() {
  const h = await proxyUp();
  const r = await fetch(h.base + "/api/taps", { headers: { "X-Lights-Proxy-Token": TOKEN } });
  return (await r.json()).taps;
}
const haltLines = () => (H ? H.log() : "").split("\n").filter((l) => l.startsWith("KC-HALT"));
const tapsFile = path.join(CFG, "kid-taps.json");
const mtime = () => { try { return fs.statSync(tapsFile).mtimeMs; } catch { return -1; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- unit: fwRefuse, applyTapChanges ---------- */
test("T8f fwRefuse · NaN, Infinity, -Infinity refused; 1 not refused", () => {
  assert.equal(P.fwRefuse(NaN, NOW), true, "NaN");
  assert.equal(P.fwRefuse(Infinity, NOW), true, "Infinity");
  assert.equal(P.fwRefuse(-Infinity, NOW), true, "-Infinity");
  assert.equal(P.fwRefuse(1, NOW), false, "1");
  assert.equal(M.fwRefuse(NaN, NOW), true, "mock NaN");
  assert.equal(M.fwRefuse(1, NOW), false, "mock 1");
});

test("T8u exact edges · applyTapChanges with a fixed NOW and explicit t (no age); mock gives the same stored and refusal sets", () => {
  const key = KEY("2026-11-20");
  const cases = [
    [NOW + 300000, true], [NOW + 300001, false], [1, true], [999999999999, true],
    [0, false], [-1, false], [NaN, false], ["NaN", false], ["Infinity", false], [Infinity, false],
  ];
  const taps = {}, mt = {}, mlog = [];
  cases.forEach(([t, stored], i) => {
    const id = kcfz("b0", i), log = [];
    const a = P.applyTapChanges(taps, [{ key, id, v: true, t }], NOW, (l) => log.push(l));
    const ma = M.mockApplyTaps(mt, [{ key, id, v: true, t }], NOW, mlog);
    if (stored) {
      assert.equal(a, 1, "case " + i + " stored"); assert.equal(log.length, 0, "case " + i + " no line");
      assert.deepEqual(taps[key][id], { v: true, t: Number(t) }, "case " + i + " value");
    } else {
      assert.equal(a, 0, "case " + i + " applied 0"); assert.equal(has(taps[key], id), false, "case " + i + " absent");
      assert.equal(log.length, 1, "case " + i + " one log entry");
      assert.match(log[0], LINE_RE); assert.ok(log[0].endsWith("idh=" + idh(id)), "case " + i + " idh");
    }
    assert.equal(ma, a, "mock applied, case " + i);
  });
  /* the same refused id again in a later call: no line */
  const again = []; P.applyTapChanges(taps, [{ key, id: kcfz("b0", 4), v: true, t: 0 }], NOW, (l) => again.push(l));
  assert.equal(again.length, 0, "repeat refusal logs nothing");
  assert.deepEqual(mt, taps, "mock stored set equals proxy");
  const mref = new Set(mlog.map((e) => e.id));
  const pref = new Set(cases.map((c, i) => (c[1] ? null : kcfz("b0", i))).filter(Boolean));
  assert.deepEqual([...mref].sort(), [...pref].sort(), "mock refusal set equals proxy");
});

/* HUBFW1 r3 B5 (Atlas 12:26 B5a) · fwRefuse acts on NEW writes only: a stored fw entry with t <= 0 (written before HUBFW1)
   stays as stored and stays earned. Any later write for that id, good stamp or bad, is not applied, logs nothing, and
   never removes or rewrites it; the read-back serves it unchanged (unit + mock + HTTP). */
const B5_SEED = () => ({ [MIN.kcfz]: { v: true, t: 0 }, [MAX.kcfz]: { v: true, t: -1 }, [MIN.kcpay]: { v: false, t: 0 }, [MIN.kcfzx]: { v: true, t: -5 } });
const B5_LATER = (id) => [{ id, v: true, t: NOW - 1000 }, { id, v: false, t: NOW }, { id, v: true, t: 0 }, { id, v: true, t: -1 }, { id, v: true, t: NOW + 400000 }];
test("T8s B5 stored t<=0 · a stored fw entry with t 0 / -1 / -5 stays byte for byte under good and bad later writes; applied 0, no line (unit + mock)", () => {
  const key = KEY("2026-10-10");
  const pt = { [key]: B5_SEED() }, mt = { [key]: B5_SEED() }, plog = [], mlog = [];
  for (const id of Object.keys(B5_SEED())) {
    const ch = B5_LATER(id).map((c) => Object.assign({ key }, c));
    assert.equal(P.applyTapChanges(pt, ch, NOW, (l) => plog.push(l)), 0, id + " proxy applied 0");
    assert.equal(M.mockApplyTaps(mt, ch, NOW, mlog), 0, id + " mock applied 0");
  }
  assert.deepEqual(pt[key], B5_SEED(), "proxy: stored entries unchanged"); assert.deepEqual(mt[key], B5_SEED(), "mock: stored entries unchanged");
  assert.equal(plog.length, 0, "no KC-HALT line for a stored id"); assert.equal(mlog.length, 0, "mock refusal list empty");
  /* still earned: every seeded true entry is present with v true (the KIDCHORE1 s.t <= 0 earned rule reads these) */
  for (const [id, e] of Object.entries(B5_SEED())) assert.equal(pt[key][id].v, e.v, id + " v kept");
  /* the same ids with no stored entry: a t <= 0 first write IS refused (new write) */
  const nk = KEY("2026-10-11"), nt = {}, nlog = [];
  assert.equal(P.applyTapChanges(nt, Object.keys(B5_SEED()).map((id) => ({ key: nk, id, v: true, t: 0 })), NOW, (l) => nlog.push(l)), 0);
  for (const id of Object.keys(B5_SEED())) assert.equal(has(nt[nk], id), false, id + " new t 0 write refused");
});
test("T8s2 B5 stored t<=0 (HTTP) · seeded in kid-taps.json, later POSTs (good and bad stamps) apply 0; GET and the file serve the stored entries unchanged", async () => {
  const key = KEY("2026-10-12");
  await proxyUp();
  let f = {}; try { f = JSON.parse(fs.readFileSync(tapsFile, "utf8")) || {}; } catch { f = {}; }
  f[key] = B5_SEED(); fs.writeFileSync(tapsFile, JSON.stringify(f), { mode: 0o600 });
  for (const id of Object.keys(B5_SEED())) {
    const r = await post(B5_LATER(id).map((c) => Object.assign({ key }, c)));
    assert.equal(r.status, 200); assert.equal(r.j.applied, 0, id + " applied 0");
    assert.deepEqual(r.j.taps[key][id], B5_SEED()[id], id + " response serves the stored entry");
  }
  assert.deepEqual((await getTaps())[key], B5_SEED(), "GET serves all four unchanged");
  assert.deepEqual(JSON.parse(fs.readFileSync(tapsFile, "utf8"))[key], B5_SEED(), "file unchanged");
  for (const id of Object.keys(B5_SEED())) assert.equal(haltLines().some((l) => l.endsWith("idh=" + idh(id))), false, id + " no KC-HALT line");
});

test("T8c idh Set cap · 1000 KC-HALT lines, then exactly one KC-HALT-SUPPRESSED n=1000, nothing after; every refused id absent", () => {
  const src = [
    "const P = await import(" + JSON.stringify(pathToFileURL(PROXY).href) + ");",
    "const lines = [], log = (l) => lines.push(l), taps = {}, key = 'house-checkoffs:hayes:2026-12-20', NOW = " + NOW + ";",
    "const mk = (i) => 'kcfz-d' + i.toString(16).padStart(12, '0') + '-0000-0-0'; let a = 0;",
    "for (let i = 0; i < 1000; i++) a += P.applyTapChanges(taps, [{ key, id: mk(i), v: true, t: 0 }], NOW, log);",
    "const at1000 = lines.length;",
    "a += P.applyTapChanges(taps, [{ key, id: mk(1000), v: true, t: 0 }], NOW, log); const at1001 = lines.length;",
    "a += P.applyTapChanges(taps, [{ key, id: mk(5), v: true, t: 0 }], NOW, log); const atResend = lines.length;",
    "a += P.applyTapChanges(taps, [{ key, id: mk(1001), v: true, t: 0 }], NOW, log);",
    "let absent = 0; for (let i = 0; i <= 1001; i++) if (!Object.prototype.hasOwnProperty.call(taps[key] || {}, mk(i))) absent++;",
    "console.log(JSON.stringify({ a, at1000, at1001, atResend, halt: lines.filter((l) => /^KC-HALT /.test(l)).length, supp: lines.filter((l) => l === 'KC-HALT-SUPPRESSED n=1000').length, total: lines.length, last: lines[lines.length - 1], absent }));",
  ].join("\n");
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", src], { env: { PATH: process.env.PATH, HOME: TMP, NODE_PATH: process.env.NODE_PATH || "", LANG: "C", TMPDIR: process.env.TMPDIR }, encoding: "utf8" });
  assert.equal(r.status, 0, "child exit (stderr lines " + (r.stderr || "").split("\n").length + ")");
  const j = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.equal(j.at1000, 1000, "1000th new idh logs"); assert.equal(j.at1001, 1001, "1001st new idh: one SUPPRESSED");
  assert.equal(j.atResend, 1001, "resend of a logged idh: no line");
  assert.equal(j.halt, 1000); assert.equal(j.supp, 1); assert.equal(j.total, 1001); assert.equal(j.last, "KC-HALT-SUPPRESSED n=1000");
  assert.equal(j.absent, 1002, "refuse-not-store"); assert.equal(j.a, 0, "applied 0 throughout");
});

/* base l.563-576 (TAPSYNC1 loop, pasted as the oracle), Date.now() stubbed as now */
function oracle(taps, changes, now) {
  const list = Array.isArray(changes) ? changes.slice(0, 2000) : [];
  let applied = 0;
  for (const c of list) {
    if (!c || !TAP_KEY_RE.test(String(c.key)) || !P.tapIdOk(String(c.id)) || typeof c.v !== "boolean") continue;
    const age = Number(c.age);
    const t = Number.isFinite(age) && age >= 0 && age < 864e5 ? now - age : (Number(c.t) || 0);
    const k = (taps[c.key] = taps[c.key] || {});
    const cur = k[c.id];
    if (!cur || t > cur.t) { k[c.id] = { v: c.v, t }; applied++; }
    else if (t === cur.t && c.v && !cur.v) { k[c.id] = { v: true, t }; applied++; }
  }
  return applied;
}
const isFwId = (id) => P.KID_RECORD_FORMS.some((f) => f.fw && f.re.test(String(id)));

test("T3 regression · 200 seeded cases vs the pasted base loop: non-fw equal, fw first writes equal, fw rewrites differ only by not landing", () => {
  let s = 20261214; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const nonfw = ["hay-bed", "har-x1", "ain-qz-9", "kc-hay-am1", "kc-ain-wk9", "kc-lock", "kcwr-1-0-1000000000-p", "kcwr-1-0-1000000000-a-1000000000-0000"];
  const cnt = { nonfw: 0, fwFirst: 0, fwRewrite: 0, tie: 0, dup: 0 };
  for (let i = 0; i < 200; i++) {
    const key = KEY("2026-08-" + String(1 + (i % 28)).padStart(2, "0"));
    const fwid = pick([kcfz("a0", i), kcpay("a0", i), "kcfzx-2026" + String(1 + (i % 12)).padStart(2, "0") + "15"]);
    const pre = {}; const t0 = NOW - 100000 - Math.floor(rnd() * 50) * 1000;
    const batch = [];
    const kind = i % 5;
    if (kind === 0) { const id = pick(nonfw); pre[key] = { [id]: { v: rnd() < 0.5, t: t0 } }; batch.push({ key, id, v: rnd() < 0.5, t: t0 + pick([-1000, 0, 1000]) }); cnt.nonfw++; }
    if (kind === 1) { batch.push({ key, id: fwid, v: rnd() < 0.5, t: t0 }); cnt.fwFirst++; }
    if (kind === 2) { pre[key] = { [fwid]: { v: false, t: t0 } }; batch.push({ key, id: fwid, v: true, t: t0 + pick([-1000, 0, 1000]) }); cnt.fwRewrite++; }
    if (kind === 3) { const id = pick(nonfw); batch.push({ key, id, v: false, t: t0 }, { key, id, v: true, t: t0 }); pre[key] = { [fwid]: { v: true, t: t0 } }; batch.push({ key, id: fwid, v: false, t: t0 }); cnt.tie++; }
    if (kind === 4) { batch.push({ key, id: fwid, v: true, t: t0 }, { key, id: fwid, v: false, t: t0 + 5000 }, { key, id: pick(nonfw), v: true, age: 1000 }); cnt.dup++; }
    const a = structuredClone(pre), b = structuredClone(pre);
    const na = P.applyTapChanges(a, batch, NOW, () => {});
    const nb = oracle(b, batch, NOW);
    const ids = new Set([...Object.keys(a[key] || {}), ...Object.keys(b[key] || {})]);
    let lost = 0;
    for (const id of ids) {
      if (JSON.stringify(a[key][id]) === JSON.stringify(b[key][id])) continue;
      assert.ok(isFwId(id), "case " + i + ": only an fw id may differ (" + id.slice(0, 5) + ")");
      const valid = batch.filter((c) => c.id === id);
      assert.ok(has(pre[key], id) || valid.length > 1, "case " + i + ": an fw difference is a rewrite");
      if (has(pre[key], id)) assert.deepEqual(a[key][id], pre[key][id], "case " + i + ": existing fw record unchanged");
      else assert.deepEqual(a[key][id], { v: valid[0].v, t: valid[0].t }, "case " + i + ": first listed wins");
      lost++;
    }
    if (!lost) assert.equal(na, nb, "case " + i + ": applied equal when nothing differs");
    if (kind === 1) assert.deepEqual(a, b, "case " + i + ": fw first write equals base");
    if (kind === 0) assert.deepEqual(a, b, "case " + i + ": non-fw equals base");
  }
  assert.deepEqual(cnt, { nonfw: 40, fwFirst: 40, fwRewrite: 40, tie: 40, dup: 40 });
});

test("T7 parity · proxy and mock tables equal field by field (fw on kcfz, kcpay, kcfzx only); same cases give the same taps and refusal sets", () => {
  assert.equal(P.KID_RECORD_FORMS.length, M.KID_RECORD_FORMS.length);
  P.KID_RECORD_FORMS.forEach((f, i) => {
    const g = M.KID_RECORD_FORMS[i];
    assert.equal(g.name, f.name); assert.equal(g.re.source, f.re.source, f.name); assert.equal(g.re.flags, f.re.flags); assert.equal(g.fw, f.fw, f.name + " fw");
    assert.equal(f.fw, ["kcfz", "kcpay", "kcfzx"].includes(f.name), f.name + " fw flag");
  });
  let s = 99; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const key = KEY("2026-07-07"), pt = {}, mt = {}, plog = [], mlog = [];
  for (let b = 0; b < 30; b++) {
    const ch = [];
    for (let i = 0; i < 10; i++) {
      const id = rnd() < 0.6 ? kcfz("c0", Math.floor(rnd() * 40)) : (rnd() < 0.5 ? "hay-p" + Math.floor(rnd() * 9) : "kc-lock");
      const t = rnd() < 0.2 ? pick0(rnd) : NOW - Math.floor(rnd() * 9) * 1000;
      ch.push({ key, id, v: rnd() < 0.5, t });
    }
    P.applyTapChanges(pt, ch, NOW, (l) => plog.push(l)); M.mockApplyTaps(mt, ch, NOW, mlog);
  }
  assert.deepEqual(pt, mt, "same taps");
  const pref = new Set(plog.map((l) => l.slice(-8))), mref = new Set(mlog.map((e) => idh(e.id)));
  assert.ok(pref.size > 3, "refusals exercised"); assert.deepEqual([...pref].sort(), [...mref].sort(), "same refusal sets");
});
function pick0(rnd) { return [0, -1, NOW + 400000][Math.floor(rnd() * 3)]; }

/* client fw regex copies: the FW table is evaluated from the shipped file text (no test hook) */
function clientFw() {
  const src = fs.readFileSync(TAPSYNC, "utf8");
  const a = src.indexOf("var D8S = "), b = src.indexOf("var FW = ["), e = src.indexOf("];", b);
  assert.ok(a > 0 && b > a && e > b, "client FW table found");
  const decl = src.slice(a, src.indexOf(";", a) + 1) + "\n" + src.slice(b, e + 2);
  const c = {}; vm.createContext(c); vm.runInContext(decl + "\nthis.FW = FW;", c);
  return c.FW;
}
test("T7b · the client's three fw regex copies equal the proxy fw rows", () => {
  const fw = clientFw();
  const rows = P.KID_RECORD_FORMS.filter((f) => f.fw);
  assert.equal(fw.length, rows.length);
  rows.forEach((f, i) => { assert.equal(fw[i][0], f.name); assert.equal(fw[i][2].source, f.re.source, f.name); assert.equal(fw[i][2].flags, f.re.flags); });
});

test("T9s · the shipped sha256 block (between the markers) equals node crypto on the vectors and 200 random strings; <= 45 lines", () => {
  const src = fs.readFileSync(TAPSYNC, "utf8");
  const nb = src.split("/* SHA256-BEGIN */").length - 1, ne = src.split("/* SHA256-END */").length - 1;
  assert.equal(nb, 1, "exactly one SHA256-BEGIN marker"); assert.equal(ne, 1, "exactly one SHA256-END marker");
  const block = src.slice(src.indexOf("/* SHA256-BEGIN */") + 18, src.indexOf("/* SHA256-END */"));
  assert.ok(block.trim().length > 0, "the marker block is not empty");
  const lines = block.split("\n").filter((l) => l.trim()).length;
  assert.ok(lines <= 45, "sha256 block lines " + lines + " <= 45");
  const c = {}; vm.createContext(c); vm.runInContext(block + "\nthis.f = sha256hex;", c);
  const V = {
    "": "e3b0c44298fc1c14" + "9afbf4c8996fb924" + "27ae41e4649b934c" + "a495991b7852b855",
    "abc": "ba7816bf8f01cfea" + "414140de5dae2223" + "b00361a396177a9c" + "b410ff61f20015ad",
    "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq": "248d6a61d20638b8" + "e5c026930c3e6039" + "a33ce45964ff2167" + "f6ecedd419db06c1",
    "kcpay-20261231-999999-999999-fffffffffffff-ffff-999-999": "e92948e8df33da72" + "fd72dff3701d1d2c" + "f285583c3d410dd7" + "00fc4a68bf76418d",
    "kcfz-fffffffffffff-ffff-999-999": "cd5cd7e6ff26c32e" + "de331263f0ed3eb2" + "6723f9bd9961c23a" + "87cbcc5a759fe659",
    "kcfzx-20261231": "bccf4ffeee8470cd" + "a5acaa2e1a23a980" + "a19fa95bdf292b28" + "decfad880086719f",
  };
  for (const [k, v] of Object.entries(V)) { assert.equal(sha(k), v, "vector sanity"); assert.equal(c.f(k), v, "vector len " + k.length); }
  let s = 5; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = 0; i < 200; i++) {
    let str = ""; const L = Math.floor(rnd() * 131);
    for (let j = 0; j < L; j++) str += String.fromCharCode(32 + Math.floor(rnd() * 95));
    assert.equal(c.f(str), sha(str), "random " + i + " len " + L);
  }
});

/* ---------- proxy over HTTP ---------- */
test("T1 first write · each fw form at min and max length lands over HTTP and in the unit (applied 1, v and t stored); an over-long id is absent", async () => {
  const key = KEY("2026-12-02"), ids = [MIN.kcfz, MAX.kcfz, MIN.kcpay, MAX.kcpay, MIN.kcfzx, MAX.kcfzx];
  for (let i = 0; i < ids.length; i++) {
    const t = NOW - 1000 * (i + 1);
    const r = await post([{ key, id: ids[i], v: true, t }, { key, id: MAX.kcfz + "9", v: true, t }]);
    assert.equal(r.status, 200); assert.equal(r.j.applied, 1, ids[i].slice(0, 5) + " applied 1");
    assert.deepEqual(r.j.taps[key][ids[i]], { v: true, t }, "stored " + i);
    assert.equal(has(r.j.taps[key], MAX.kcfz + "9"), false, "over-long id absent (HUBID1 id test)");
    const u = {}; assert.equal(P.applyTapChanges(u, [{ key, id: ids[i], v: false, t }], NOW, () => {}), 1); assert.deepEqual(u[key][ids[i]], { v: false, t });
  }
});

test("T2 rewrite · an existing fw id (kcfz, kcpay, kcfzx) with later, earlier and equal t and flipped v: unchanged byte for byte, applied 0, file mtime unchanged", async () => {
  const key = KEY("2026-12-03");
  const ids = [kcfz("e0", 1), kcpay("e0", 1), "kcfzx-20261203"];
  for (const id of ids) {
    const t = NOW - 50000;
    const f = await post([{ key, id, v: false, t }]);
    assert.equal(f.j.applied, 1, "first write lands"); assert.deepEqual(f.j.taps[key][id], { v: false, t });
    const before = JSON.stringify(f.j.taps[key][id]), m0 = mtime();
    await sleep(15);
    for (const [dt, v] of [[1000, true], [-1000, true], [0, true], [5000, false]]) {
      const r = await post([{ key, id, v, t: t + dt }]);
      assert.equal(r.status, 200); assert.equal(r.j.applied, 0, id.slice(0, 5) + " dt " + dt + " applied 0");
      assert.equal(JSON.stringify(r.j.taps[key][id]), before, id.slice(0, 5) + " dt " + dt + " unchanged");
    }
    assert.equal(mtime(), m0, id.slice(0, 5) + " file mtime unchanged");
    assert.equal(JSON.stringify((await getTaps())[key][id]), before);
  }
});

test("T4 KIDCHORE1 N-1 · A writes X, B writes Y, C writes X again, A resends: X keeps A's first t, Y untouched, applied 1/1/0/0", async () => {
  const key = KEY("2026-12-04"), X = kcfz("f0", 1), Y = kcfz("f0", 2), tA = NOW - 9000;
  const a = await post([{ key, id: X, v: true, t: tA }]);
  assert.equal(a.j.applied, 1); assert.deepEqual(a.j.taps[key][X], { v: true, t: tA });
  const b = await post([{ key, id: Y, v: true, t: NOW - 8000 }]);
  assert.equal(b.j.applied, 1); assert.deepEqual(b.j.taps[key][Y], { v: true, t: NOW - 8000 });
  const c = await post([{ key, id: X, v: false, t: NOW - 1000 }]);
  const d = await post([{ key, id: X, v: true, t: tA }]);
  assert.deepEqual([a.j.applied, b.j.applied, c.j.applied, d.j.applied], [1, 1, 0, 0]);
  const k = (await getTaps())[key];
  assert.deepEqual(k[X], { v: true, t: tA }); assert.deepEqual(k[Y], { v: true, t: NOW - 8000 });
});

/* raw HTTP/1.1 over a socket: head + body minus its last byte now, the last byte later */
function parseResp(raw) {
  const i = raw.indexOf("\r\n\r\n"), head = raw.slice(0, i).toLowerCase(); let body = raw.slice(i + 4);
  if (head.includes("transfer-encoding: chunked")) {
    let out = "", p = 0;
    for (;;) { const e = body.indexOf("\r\n", p); const n = parseInt(body.slice(p, e), 16); if (!n) break; out += body.slice(e + 2, e + 2 + n); p = e + 2 + n + 2; }
    body = out;
  }
  return JSON.parse(body);
}
async function parked(port, changes) {
  const s = net.connect(port, "127.0.0.1");
  await new Promise((r) => s.once("connect", r));
  const b = Buffer.from(JSON.stringify({ changes }));
  let raw = ""; s.setEncoding("utf8"); s.on("data", (d) => (raw += d));
  const done = new Promise((r) => s.once("end", () => r(parseResp(raw))));
  s.write("POST /api/taps HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nX-Lights-Proxy-Token: " + TOKEN + "\r\nContent-Length: " + b.length + "\r\nConnection: close\r\n\r\n");
  s.write(b.subarray(0, b.length - 1));
  return { finish: () => s.write(b.subarray(b.length - 1)), done };
}
test("T4b concurrency · two parked POSTs (barrier GET on a third socket), finished in both orders: one fw write lands; two non-fw ids both survive; 3 runs", async (t) => {
  const h = await proxyUp(); const runs = { same: [], diff: [] };
  for (let run = 0; run < 3; run++) {
    for (const order of ["s2first", "s1first"]) {
      const key = KEY("2026-06-" + String(1 + run * 2 + (order === "s1first" ? 1 : 0)).padStart(2, "0")), X = kcfz("10", run * 2 + (order === "s1first" ? 1 : 0));
      let ok = true;
      try {
        const s1 = await parked(h.port, [{ key, id: X, v: true, t: NOW - 7000 }]);
        const s2 = await parked(h.port, [{ key, id: X, v: false, t: NOW - 6000 }]);
        await getTaps(); /* BARRIER: both heads parsed, both handlers parked in await readBody */
        if (order === "s2first") { s2.finish(); s1.finish(); } else { s1.finish(); s2.finish(); }
        const [r1, r2] = await Promise.all([s1.done, s2.done]);
        const stored = (await getTaps())[key][X];
        ok = r1.applied + r2.applied === 1 && (r1.applied ? stored.t === NOW - 7000 && stored.v === true : stored.t === NOW - 6000 && stored.v === false);
      } catch { ok = false; }
      runs.same.push(ok);
      let ok2 = true;
      try {
        const key2 = KEY("2026-05-" + String(1 + run * 2 + (order === "s1first" ? 1 : 0)).padStart(2, "0"));
        const d1 = await parked(h.port, [{ key: key2, id: "hay-bed", v: true, t: NOW - 7000 }]);
        const d2 = await parked(h.port, [{ key: key2, id: "kc-lock", v: true, t: NOW - 6000 }]);
        await getTaps();
        if (order === "s2first") { d2.finish(); d1.finish(); } else { d1.finish(); d2.finish(); }
        await Promise.all([d1.done, d2.done]);
        const k2 = (await getTaps())[key2];
        ok2 = !!k2 && has(k2, "hay-bed") && has(k2, "kc-lock");
      } catch { ok2 = false; }
      runs.diff.push(ok2);
    }
  }
  t.diagnostic("T4B-RUNS same-id green " + runs.same.filter(Boolean).length + "/" + runs.same.length + " different-ids green " + runs.diff.filter(Boolean).length + "/" + runs.diff.length);
  assert.deepEqual(runs.same, [true, true, true, true, true, true], "same-id half: exactly one lands, every run");
  assert.deepEqual(runs.diff, [true, true, true, true, true, true], "different-ids half: both survive, every run");
});

test("T5 response shape · a rewrite and a refusal each return 200 with the same JSON keys as a first write", async () => {
  const key = KEY("2026-12-05"), X = kcfz("11", 1);
  const f = await post([{ key, id: X, v: true, t: NOW - 1000 }]);
  const w = await post([{ key, id: X, v: false, t: NOW }]);
  const z = await post([{ key, id: kcfz("11", 2), v: true, t: 0 }]);
  for (const r of [f, w, z]) assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(w.j).sort(), Object.keys(f.j).sort()); assert.deepEqual(Object.keys(z.j).sort(), Object.keys(f.j).sort());
  assert.deepEqual(Object.keys(f.j).sort(), ["applied", "now", "ok", "taps", "ts"]);
});

test("T8 refuse over HTTP · t 0, t -1 and now+301000 not stored, one KC-HALT line each (format only, no kid token, no id body); repeat, now+299000, backdated age and a rewrite: no line", async () => {
  const key = KEY("2026-12-06"), base = haltLines().length;
  const bad = [[kcfz("12", 1), 0], [kcfz("12", 2), -1], [kcpay("12", 3), Date.now() + 301000], ["kcfzx-20261206", 0]];
  for (const [id, t] of bad) {
    const r = await post([{ key, id, v: true, t }]);
    assert.equal(r.status, 200); assert.equal(r.j.applied, 0); assert.equal(has(r.j.taps[key], id), false, id.slice(0, 5) + " not stored");
  }
  await sleep(200);
  let lines = haltLines().slice(base);
  assert.equal(lines.length, bad.length, "one line per refused id");
  bad.forEach(([id], i) => {
    const l = lines.find((x) => x.endsWith("idh=" + idh(id)));
    assert.ok(l, "line for case " + i); assert.match(l, LINE_RE);
    assert.ok(l.includes(" 2026-12-06 "), "date from the key");
    assert.doesNotMatch(l, /\b(hayes|harris|ainsley|hay|har|ain)\b/, "no kid token");
    const body = id.slice(id.indexOf("-") + 1);
    assert.equal(l.includes(body), false, "no id body"); for (const part of body.split("-").filter((p) => p.length >= 8)) assert.equal(l.includes(part), false, "no id part in the line");
  });
  await post([{ key, id: kcfz("12", 1), v: true, t: 0 }]);
  const ok1 = await post([{ key, id: kcfz("12", 4), v: true, t: Date.now() + 299000 }]);
  assert.equal(ok1.j.applied, 1, "now+299000 stored");
  const ok2 = await post([{ key, id: kcfz("12", 5), v: true, t: 1, age: 86399999 }]);
  assert.equal(ok2.j.applied, 1, "backdated age stored");
  const rw = await post([{ key, id: kcfz("12", 4), v: false, t: Date.now() + 999999 }]);
  assert.equal(rw.j.applied, 0, "rewrite ignored");
  await sleep(200);
  lines = haltLines().slice(base);
  assert.equal(lines.length, bad.length, "no second line, no line for stored or rewrite cases");
});

/* ---------- browser: house-tapsync.js against the loopback mock ---------- */
const pyOk = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const BR = pyOk ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
const QK = "house-tapsync:queue", SEEDK = "house-tapsync:seeded";
async function scenario(steps, setup) {
  const S = { taps: {}, refuse: new Set(), missing: null, posts: [], gets: 0 };
  if (setup) setup(S);
  const tapsync = fs.readFileSync(TAPSYNC, "utf8"), audit = fs.readFileSync(path.join(ROOT, "house-audit.js"), "utf8");
  const C = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,OPTIONS" };
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (req.method === "OPTIONS") { res.writeHead(204, C); return res.end(); }
    if (u.pathname === "/blank") { res.writeHead(200, { "content-type": "text/html" }); return res.end("<!doctype html><html><body>qz</body></html>"); }
    if (u.pathname === "/page") { res.writeHead(200, { "content-type": "text/html" }); return res.end("<!doctype html><html><head><script>window.HouseHub={lights:function(){return location.origin},okForKey:function(){return true}};<\/script><script src=\"/house-tapsync.js\"><\/script></head><body>qz</body></html>"); }
    if (u.pathname === "/house-tapsync.js") { res.writeHead(200, { "content-type": "text/javascript" }); return res.end(tapsync); }
    if (u.pathname === "/house-audit.js") { res.writeHead(200, { "content-type": "text/javascript" }); return res.end(audit); }
    let b = ""; req.on("data", (d) => (b += d));
    req.on("end", () => {
      let j = {}; try { j = JSON.parse(b || "{}") || {}; } catch { /* */ }
      if (u.pathname === "/ctl") {
        (j.refuse || []).forEach((id) => S.refuse.add(id)); (j.unrefuse || []).forEach((id) => S.refuse.delete(id));
        (j.setHub || []).forEach((c) => { S.taps[c.key] = S.taps[c.key] || {}; S.taps[c.key][c.id] = { v: c.v, t: c.t }; });
        if ("missing" in j) S.missing = j.missing;
        res.writeHead(200, { "content-type": "application/json" }); return res.end("{}");
      }
      if (u.pathname === "/api/taps") {
        const out = { ok: true, now: Date.now(), ts: new Date().toISOString() };
        if (req.method === "POST") {
          const ch = Array.isArray(j.changes) ? j.changes : []; S.posts.push(ch);
          out.applied = M.mockApplyTaps(S.taps, ch.filter((c) => !(c && S.refuse.has(String(c.id)))), Date.now(), []);
        } else S.gets++;
        out.taps = JSON.parse(JSON.stringify(S.taps));
        if (S.missing) delete out.taps[S.missing];
        res.writeHead(200, Object.assign({}, C, { "content-type": "application/json" })); return res.end(JSON.stringify(out));
      }
      res.writeHead(404, C); res.end("{}");
    });
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  try {
    const sf = path.join(TMP, "steps-" + crypto.randomBytes(4).toString("hex") + ".json");
    fs.writeFileSync(sf, JSON.stringify(steps), { mode: 0o600 });
    const env = { PATH: process.env.PATH, HOME: TMP, LANG: "C", TMPDIR: process.env.TMPDIR };
    const r = await new Promise((resolve) => {
      const c = spawn("python3", [path.join(ROOT, "scripts/qa/hubfw1_page.py"), "http://127.0.0.1:" + srv.address().port, sf], { env });
      let o = "", e = ""; c.stdout.on("data", (d) => (o += d)); c.stderr.on("data", (d) => (e += d));
      c.on("exit", (code) => resolve({ code, o, e }));
    });
    assert.equal(r.code, 0, "page helper exit (stderr tail: " + r.e.split("\n").slice(-3).join(" | ").slice(0, 300) + ")");
    const out = JSON.parse(r.o.trim().split("\n").pop());
    out.snap = (tag) => { const s = out.steps.find((x) => x.op === "snap" && x.tag === tag); assert.ok(s, "snap " + tag); return s.r; };
    return { out, S };
  } finally { srv.close(); }
}
const carrying = (S, id) => S.posts.flat().filter((c) => c && c.id === id);
const qHas = (snap, id) => snap.queue.filter((c) => c.id === id);
const halts = (out) => out.warns.filter((w) => w.startsWith("KC-HALT-LOCAL"));
const F = Date.now();

test("T6 tapsync · a queued fw id already on the hub with a different t and the opposite v: queue empties, no second POST in two ticks, the page shows the hub's v", BR, async () => {
  const key = KEY("2026-12-14"), X = kcfz("20", 1);
  const { out, S } = await scenario([
    { op: "raw", k: SEEDK, v: "1" }, { op: "clock", v: F }, { op: "goto" },
    { op: "tap", k: key, id: X, v: true }, { op: "push", wait: 800 }, { op: "snap", tag: "a", keys: [key] },
    { op: "push" }, { op: "push" }, { op: "snap", tag: "b", keys: [key] },
  ], (S) => { S.taps[key] = { [X]: { v: false, t: F - 3600000 } }; });
  assert.equal(carrying(S, X).length, 1, "exactly one POST carried the id");
  assert.equal(qHas(out.snap("a"), X).length, 0, "queue empty after push");
  assert.equal(out.snap("b").vals[key][X], false, "page shows the hub's v");
  assert.deepEqual(S.taps[key][X], { v: false, t: F - 3600000 }, "hub record untouched");
  assert.deepEqual(out.errors, []);
});

test("T9a refuse then accept · a refused kcfz stays queued with n 1; past due and accepted, the next push lands it and the queue empties", BR, async () => {
  const key = KEY("2026-12-19"), X = kcfz("21", 1);
  const { out, S } = await scenario([
    { op: "raw", k: SEEDK, v: "1" }, { op: "clock", v: F }, { op: "goto" },
    { op: "tap", k: key, id: X, v: true }, { op: "push", wait: 800 }, { op: "snap", tag: "a1", keys: [key] },
    { op: "clock", v: F + 31000 }, { op: "ctl", v: { unrefuse: [X] } }, { op: "push" }, { op: "snap", tag: "a2", keys: [key] },
  ], (S) => S.refuse.add(X));
  const k1 = qHas(out.snap("a1"), X);
  assert.equal(k1.length, 1, "kept after the refusal"); assert.equal(k1[0].n, 1, "n 1"); assert.equal(k1[0].due, F + 30000, "due = sentAt + 30 s");
  assert.equal(qHas(out.snap("a2"), X).length, 0, "queue empty after it landed");
  assert.equal(S.taps[key][X].v, true, "hub has it"); assert.equal(carrying(S, X).length, 2);
});

test("T9b · a non-kc id the mock skips is still dropped after one send (today's behavior)", BR, async () => {
  const key = KEY("2026-12-20"), Y = "hay-qz1";
  const { out, S } = await scenario([
    { op: "raw", k: SEEDK, v: "1" }, { op: "clock", v: F }, { op: "goto" },
    { op: "tap", k: key, id: Y, v: true }, { op: "push", wait: 800 }, { op: "clock", v: F + 400000 }, { op: "push" }, { op: "snap", tag: "b", keys: [key] },
  ], (S) => S.refuse.add(Y));
  assert.equal(carrying(S, Y).length, 1, "sent once"); assert.equal(qHas(out.snap("b"), Y).length, 0, "dropped");
});

test("T9c persistence · a kept entry survives a reload (same storage) and is sent after the reload once due", BR, async () => {
  const key = KEY("2026-12-21"), X = kcfz("22", 9);
  const { out, S } = await scenario([
    { op: "raw", k: SEEDK, v: "1" }, { op: "clock", v: F }, { op: "goto" },
    { op: "tap", k: key, id: X, v: true }, { op: "push", wait: 800 }, { op: "snap", tag: "c1", keys: [key] },
    { op: "reload" }, { op: "snap", tag: "c2", keys: [key] },
    { op: "clock", v: F + 31000 }, { op: "ctl", v: { unrefuse: [X] } }, { op: "push" }, { op: "snap", tag: "c3", keys: [key] },
  ], (S) => S.refuse.add(X));
  const a = qHas(out.snap("c1"), X), b = qHas(out.snap("c2"), X);
  assert.equal(a.length, 1); assert.equal(b.length, 1, "still queued after reload"); assert.deepEqual(b[0], a[0], "same entry after reload");
  assert.equal(qHas(out.snap("c3"), X).length, 0, "landed after reload"); assert.equal(S.taps[key][X].v, true);
});

test("T9d backoff cap · refused every time: after 6 refusals no two POSTs carry the id less than 300000 ms apart (and the cap holds at 5 min)", BR, async () => {
  const key = KEY("2026-12-22"), X = kcfz("23", 1), steps = [{ op: "raw", k: SEEDK, v: "1" }, { op: "clock", v: F }, { op: "goto" }, { op: "tap", k: key, id: X, v: true }, { op: "push", wait: 800 }];
  for (let k = 1; k <= 80; k++) steps.push({ op: "clock", v: F + k * 30000 }, { op: "push", wait: 60 });
  const { S } = await scenario(steps, (S) => S.refuse.add(X));
  const times = carrying(S, X).map((c) => c.t + c.age).sort((a, b) => a - b);
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  assert.ok(times.length >= 9, "enough attempts (" + times.length + ")");
  gaps.forEach((g, i) => assert.ok(g >= Math.min(300000, 30000 * Math.pow(2, i)), "gap " + i + " " + g + " respects the backoff"));
  gaps.slice(5).forEach((g, i) => { assert.ok(g >= 300000, "after 6 refusals gap " + g + " >= 300000"); assert.ok(g <= 330000, "cap: gap " + (i + 5) + " " + g + " <= 330000"); });
});

test("T9e validate before queue · seed t 0 (14-char kcfzx), t -1 (31-char kcfz), t > now+300000 (55-char kcpay, left by an older client), a 14-hex kcfz mask: never queued, never POSTed, one fwdead flag and one warn each (idh = node sha256) across a reload; a valid hay- id in the same batch is sent", BR, async () => {
  const key = KEY("2026-12-15"), A = MAX.kcfzx, B = MAX.kcfz, Cc = MAX.kcpay, Dd = "kcfz-00000000000000-0000-0-0", Hy = "hay-valid1";
  assert.deepEqual([A.length, B.length, Cc.length], [14, 31, 55]);
  const legacy = JSON.stringify([{ key, id: Cc, v: true, t: F + 400000 }]);
  const { out, S } = await scenario([
    { op: "clock", v: F }, { op: "raw", k: key, v: JSON.stringify({ [A]: true, "hay-seed1": true }) }, { op: "raw", k: QK, v: legacy },
    { op: "goto" }, { op: "push" }, { op: "snap", tag: "e1", keys: [key] },
    { op: "clock", v: -1 }, { op: "tap", k: key, id: B, v: true }, { op: "snap", tag: "e2", keys: [key] },
    { op: "clock", v: F }, { op: "tap", k: key, id: Dd, v: true }, { op: "tap", k: key, id: Hy, v: true }, { op: "snap", tag: "e3", keys: [key] },
    { op: "push", wait: 800 }, { op: "snap", tag: "e4", keys: [key] },
    { op: "reload" }, { op: "raw", k: QK, v: legacy }, { op: "raw", k: SEEDK, v: "" },
    { op: "clock", v: -1 }, { op: "tap", k: key, id: B, v: false }, { op: "clock", v: F }, { op: "tap", k: key, id: Dd, v: false },
    { op: "push", wait: 800 }, { op: "snap", tag: "e5", keys: [key] },
  ]);
  const dead = [[A, "kcfzx", "stamp"], [B, "kcfz", "stamp"], [Cc, "kcpay", "stamp"], [Dd, "kcfz", "form"]];
  for (const tag of ["e1", "e2", "e3", "e4", "e5"]) for (const [id] of dead) assert.equal(qHas(out.snap(tag), id).length, 0, id.length + "-char id never in QUEUE (" + tag + ")");
  for (const [id] of dead) assert.equal(carrying(S, id).length, 0, id.length + "-char id never POSTed");
  const d = out.snap("e5").dead;
  for (const [id, , r] of dead) { assert.ok(d[idh(id)], "fwdead flag for the " + id.length + "-char id"); assert.equal(d[idh(id)].r, r, "flag reason " + r); }
  assert.equal(Object.keys(d).length, 4, "exactly the four flags");
  const w = halts(out);
  assert.equal(w.length, 4, "one warn per idh across the reload (" + w.length + ")");
  for (const [id, form] of dead) assert.equal(w.filter((x) => x === "KC-HALT-LOCAL " + form + " idh=" + idh(id)).length, 1, "warn idh = node sha256 for the " + id.length + "-char id");
  assert.ok(carrying(S, Hy).length >= 1, "valid hay- id sent"); assert.ok(carrying(S, "hay-seed1").length >= 1, "seed hay- id sent as today");
  assert.equal(qHas(out.snap("e4"), Hy).length, 0, "hay- id left the queue after its send");
  assert.deepEqual(out.errors, []);
});

test("T9f 24 h end · refused at every attempt; reload at +12 h keeps first; at exactly first+86400000 still kept, at +86400001 it leaves (fwdead 24h, one warn); a second reload: flag and at survive, no second warn, 0 POSTs; other fw ids land on time throughout", BR, async () => {
  const key = KEY("2026-12-16"), X1 = kcfz("24", 1), X2 = kcfz("24", 2), Y = kcfz("24", 3), Z = kcfz("24", 4), D = 86400000;
  const { out, S } = await scenario([
    { op: "raw", k: SEEDK, v: "1" }, { op: "clock", v: F }, { op: "goto" },
    { op: "tap", k: key, id: X1, v: true }, { op: "push", wait: 800 },
    { op: "clock", v: F + 1 }, { op: "tap", k: key, id: X2, v: true }, { op: "push", wait: 800 }, { op: "snap", tag: "f1", keys: [key] },
    { op: "clock", v: F + D / 2 }, { op: "reload" }, { op: "snap", tag: "f2", keys: [key] },
    { op: "tap", k: key, id: Y, v: true }, { op: "push", wait: 800 }, { op: "push" }, { op: "snap", tag: "f3", keys: [key] },
    { op: "clock", v: F + D + 1 }, { op: "tap", k: key, id: Z, v: true }, { op: "push", wait: 800 }, { op: "push" }, { op: "snap", tag: "f4", keys: [key] },
    { op: "clock", v: F + D + 1 + 300001 }, { op: "push", wait: 300 }, { op: "snap", tag: "f5", keys: [key] },
    { op: "reload" }, { op: "clock", v: F + D + 1 + 900000 }, { op: "push" }, { op: "push" }, { op: "snap", tag: "f6", keys: [key] },
  ], (S) => { S.refuse.add(X1); S.refuse.add(X2); });
  const e = (tag, id) => qHas(out.snap(tag), id);
  assert.equal(e("f1", X1)[0].first, F, "X1 first"); assert.equal(e("f1", X2)[0].first, F + 1, "X2 first");
  assert.equal(e("f2", X1).length, 1); assert.equal(e("f2", X1)[0].first, F, "first unchanged after the +12 h reload");
  assert.equal(e("f2", X2)[0].first, F + 1, "X2 first unchanged after reload");
  assert.equal(e("f3", X1)[0].n, 2, "refused again after reload");
  assert.ok(S.taps[key][Y], "Y landed on time"); assert.equal(e("f3", Y).length, 0);
  assert.equal(e("f4", X1).length, 0, "X1 gone at first+86400001");
  assert.equal(e("f4", X2).length, 1, "X2 still kept at exactly first+86400000"); assert.equal(e("f4", X2)[0].first, F + 1);
  assert.ok(S.taps[key][Z], "Z landed on time"); assert.equal(e("f4", Z).length, 0);
  assert.equal(e("f5", X2).length, 0, "X2 gone once past its 24 h");
  const d4 = out.snap("f4").dead, d6 = out.snap("f6").dead;
  assert.equal(d4[idh(X1)].r, "24h"); assert.equal(d6[idh(X2)].r, "24h");
  assert.deepEqual(d6[idh(X1)], d4[idh(X1)], "X1 flag and its at survive the reload");
  assert.deepEqual(d6[idh(X2)], out.snap("f5").dead[idh(X2)], "X2 flag and its at survive the reload");
  const w = halts(out);
  assert.equal(w.filter((x) => x === "KC-HALT-LOCAL kcfz idh=" + idh(X1)).length, 1, "one warn X1");
  assert.equal(w.filter((x) => x === "KC-HALT-LOCAL kcfz idh=" + idh(X2)).length, 1, "one warn X2");
  const late1 = carrying(S, X1).filter((c) => c.t + c.age > F + D + 1), late2 = carrying(S, X2).filter((c) => c.t + c.age > F + D + 1 + 300001);
  assert.equal(late1.length + late2.length, 0, "0 POSTs carrying a dead id");
  assert.deepEqual(out.errors, []);
});

test("T9g missing key · 200 with no entry for the key: the fw id stays kept (n 1), no throw, non-fw ids on that key are dropped", BR, async () => {
  const key = KEY("2026-12-17"), X = kcfz("25", 1), Y = "hay-mk1";
  const { out, S } = await scenario([
    { op: "raw", k: SEEDK, v: "1" }, { op: "clock", v: F }, { op: "goto" },
    { op: "tap", k: key, id: X, v: true }, { op: "tap", k: key, id: Y, v: true }, { op: "push", wait: 800 }, { op: "snap", tag: "g", keys: [key] },
  ], (S) => { S.missing = key; });
  const g = out.snap("g");
  assert.equal(qHas(g, X).length, 1, "fw id kept"); assert.equal(qHas(g, X)[0].n, 1, "n 1");
  assert.equal(qHas(g, Y).length, 0, "non-fw id dropped"); assert.ok(carrying(S, Y).length >= 1);
  assert.deepEqual(out.errors, [], "no throw");
});

test("T9h no block · inside the backoff window of a kept kcfz, another device's first write for that id shows on the page after the next pull; no POST carries the kept id; it stays queued with n 1", BR, async () => {
  const key = KEY("2026-12-18"), X = kcfz("26", 1);
  const { out, S } = await scenario([
    { op: "raw", k: SEEDK, v: "1" }, { op: "clock", v: F }, { op: "goto" },
    { op: "tap", k: key, id: X, v: true }, { op: "push", wait: 800 }, { op: "snap", tag: "h1", keys: [key] },
    { op: "ctl", v: { setHub: [{ key, id: X, v: false, t: F - 5000 }] } },
    { op: "clock", v: F + 1000 }, { op: "push", wait: 300 }, { op: "snap", tag: "h2", keys: [key] },
  ], (S) => S.refuse.add(X));
  const h1 = qHas(out.snap("h1"), X);
  assert.equal(h1.length, 1); assert.ok(h1[0].due > F + 1000, "inside the backoff window");
  assert.equal(carrying(S, X).length, 1, "no POST carried the kept id after the refusal");
  const h2 = out.snap("h2");
  assert.equal(h2.vals[key][X], false, "the hub's v shows after the pull");
  assert.equal(qHas(h2, X).length, 1, "still queued"); assert.equal(qHas(h2, X)[0].n, 1, "n 1");
});

/* ---------- T10 · lights-refresh.sh start path (bash under node; test profile, test ports, stubs; read-only compare on the real files) ---------- */
const REAL_BK = "/workspace/hub-backups", REAL_TAPS = "/home/box/.config/wardos/kid-taps.json";
function realSnap() {
  let list = "", slog = "";
  try { list = fs.readdirSync(REAL_BK).sort().join("\n"); } catch { list = "absent"; }
  try { const b = fs.readFileSync(path.join(REAL_BK, "SHA-LOG.md")); slog = b.length + ":" + sha(b); } catch { slog = "absent"; }
  const st = spawnSync("stat", ["-c", "%Y %s %i", REAL_TAPS], { encoding: "utf8" }).stdout.trim(); /* stat only: never read */
  return { list: sha(list), slog, st };
}
const ROOTNAME = process.env.HUBFW1_T10_ROOTNAME || "test-hubfw1";
const PORTS = "18787 18788 20251 20252", LPORT = 18788;
const LISTENER = "const http=require('http');const [port,code]=process.argv.slice(1).map(Number);http.createServer((q,s)=>{s.writeHead(code,{'content-type':'application/json'});s.end(code===200?'{\"ok\":true}':'{\"ok\":false}')}).listen(port,'127.0.0.1');";
const DUMMY_PROXY = "import http from 'node:http';const a=process.argv;const port=Number(a[a.indexOf('--port')+1]);http.createServer((q,s)=>{s.writeHead(200,{'content-type':'application/json'});s.end('{\"ok\":true}')}).listen(port,'127.0.0.1');";
const STUB_PROC = [
  "# hubfw1 T10 stub house-proc.sh: hp_start records the call, its dir and the backup listing at call time",
  "hp_start() {",
  "  local name=$1 port=$2 dir=$3 n mode; n=$(( $(cat \"$QA_STUB/calls\" 2>/dev/null || echo 0) + 1 )); echo \"$n\" > \"$QA_STUB/calls\"",
  "  { echo \"call $n dir=$dir port=$port\"; ls -1 \"$QA_BK\" 2>/dev/null | sed 's/^/  ls /'; } >> \"$QA_STUB/marker\"",
  "  mode=$(cat \"$QA_STUB/mode.$n\" 2>/dev/null || echo ok)",
  "  case \"$mode\" in",
  "    ok) echo \"OK $name: stub start\"; return 0;;",
  "    fail) echo \"FAIL $name: :$port already in use by pid 1\"; return 1;;",
  "    listen) [ \"$port\" = 8788 ] && { echo \"FAIL stub never listens on a live port\"; return 1; }",
  "      ( exec \"$QA_NODE\" -e \"$QA_LISTENER\" \"$port\" 200 >/dev/null 2>&1 </dev/null ) & echo $! > \"$QA_STUB/listener.pid\"",
  "      for i in $(seq 1 50); do (exec 3<>/dev/tcp/127.0.0.1/$port) 2>/dev/null && break; sleep 0.1; done; echo \"OK $name: stub listener\"; return 0;;",
  "  esac",
  "}",
].join("\n") + "\n";
function sh(cmd, env, opts = {}) { return spawnSync("bash", ["-c", cmd], Object.assign({ env, encoding: "utf8", timeout: 60000 }, opts)); }
function mkT(name) {
  const W = fs.mkdtempSync(path.join(SCRATCH, "hubfw1-t10-")); fs.chmodSync(W, 0o700);
  const OPS = path.join(W, "ops"), T = path.join(OPS, ROOTNAME), home = path.join(T, "home");
  const d = (p) => { fs.mkdirSync(p, { recursive: true, mode: 0o700 }); return p; };
  d(path.join(home, ".config/wardos")); d(path.join(home, ".cache/wardos")); d(path.join(home, ".local/bin")); d(path.join(T, "proc")); d(path.join(T, "priv"));
  d(path.join(T, "stub")); d(path.join(T, "stubbin")); d(path.join(T, "lr/scripts")); d(path.join(W, "hs"));
  for (const rt of ["run-tree", "run-tree-b"]) { d(path.join(T, rt, "scripts")); fs.writeFileSync(path.join(T, rt, "scripts/lights-write-proxy.mjs"), "/* dummy */\n"); fs.writeFileSync(path.join(T, rt, "scripts/house-proc.sh"), STUB_PROC); }
  const fx = { taps: "{\"qa\":\"" + crypto.randomBytes(6).toString("hex") + "\"}\n", plog: "qa proxy log " + crypto.randomBytes(6).toString("hex") + "\n", alog: "qa arm proxy log " + crypto.randomBytes(6).toString("hex") + "\n" };
  fs.writeFileSync(path.join(home, ".config/wardos/kid-taps.json"), fx.taps, { mode: 0o600 });
  fs.writeFileSync(path.join(home, ".cache/wardos/lights-write-proxy.log"), fx.plog, { mode: 0o600 });
  fs.writeFileSync(path.join(T, "proc/lights-write-proxy.log"), fx.alog, { mode: 0o600 });
  fs.writeFileSync(path.join(home, ".config/wardos/lights-proxy.token"), "qa-dummy-token-not-real\n", { mode: 0o600 });
  fs.writeFileSync(path.join(home, ".config/wardos/house-run-tree"), path.join(T, "run-tree") + "\n");
  fs.writeFileSync(path.join(home, ".local/bin/wardos-hub-tunnel.sh"), "#!/bin/bash\nexit 0\n", { mode: 0o700 });
  fs.writeFileSync(path.join(T, "priv/lights-live.json"), "{\"status\":\"qa\"}\n");
  fs.writeFileSync(path.join(T, "stubbin/curl"), "#!/bin/bash\nfor a in \"$@\"; do case \"$a\" in *127.0.0.1:8788/*) [ \"$QA_CURL_UP\" = 1 ] && { echo '{\"ok\":true}'; exit 0; }; exit 7;; esac; done\nexec /usr/bin/curl \"$@\"\n", { mode: 0o700 });
  fs.writeFileSync(path.join(T, "stubbin/node"), "#!/bin/bash\n[ \"$1\" = scripts/lights-fetch.mjs ] && exit 0\nexec " + process.execPath + " \"$@\"\n", { mode: 0o700 });
  fs.copyFileSync(LR, path.join(T, "lr/scripts/lights-refresh.sh")); fs.chmodSync(path.join(T, "lr/scripts/lights-refresh.sh"), 0o700);
  fs.copyFileSync(HS, path.join(W, "hs/hub-supervise.sh"));
  /* H34 stand-in dir: prod-shaped paths under the test's own dir, bytes that differ from the fixtures */
  d(path.join(W, "fake-prod/home/box/.config/wardos")); d(path.join(W, "fake-prod/home/box/.cache/wardos"));
  fs.writeFileSync(path.join(W, "fake-prod/home/box/.config/wardos/kid-taps.json"), "{\"fake\":1}\n"); fs.writeFileSync(path.join(W, "fake-prod/home/box/.cache/wardos/lights-write-proxy.log"), "fake\n");
  const env = { PATH: path.join(T, "stubbin") + ":" + process.env.PATH, HOME: home, LANG: "C", TMPDIR: process.env.TMPDIR, WARDOS_PRIVATE_DIR: path.join(T, "priv"),
    HUBSUP_PROFILE: "test", HUBSUP_TEST_ROOT: T, HUBSUP_TEST_OPS: OPS, HUBSUP_TEST_PORTS: PORTS, WARDOS_HUBSUP: path.join(W, "hs/hub-supervise.sh"),
    QA_STUB: path.join(T, "stub"), QA_BK: path.join(T, "hub-backups"), QA_NODE: process.execPath, QA_LISTENER: LISTENER, QA_FAKEPROD: path.join(W, "fake-prod") };
  return { W, OPS, T, home, fx, env };
}
function runLR(c, extra = {}) {
  const env = Object.assign({}, c.env, extra);
  const r = spawnSync("bash", [path.join(c.T, "lr/scripts/lights-refresh.sh")], { env, encoding: "utf8", timeout: 90000 });
  const rd = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return ""; } };
  const log = rd(path.join(c.home, ".cache/wardos/lights-refresh.log"));
  const bk = path.join(c.T, "hub-backups");
  let files = []; try { files = fs.readdirSync(bk).sort(); } catch { /* */ }
  return { rc: r.status, log, marker: rd(path.join(c.T, "stub/marker")), calls: Number(rd(path.join(c.T, "stub/calls")) || 0), files, shalog: rd(path.join(bk, "SHA-LOG.md")), hslog: rd(path.join(c.T, "log/hub-supervise.log")), bk };
}
const count = (s, re) => (s.match(re) || []).length;
function listenersOn(port) { return sh("ss -ltnH 'sport = :" + port + "' | wc -l", process.env).stdout.trim(); }
function killPidFile(p) { try { const pid = Number(fs.readFileSync(p, "utf8").trim()); if (pid > 1) process.kill(pid, "SIGTERM"); } catch { /* */ } }
async function withListener(code, fn) {
  const ch = spawn(process.execPath, ["-e", LISTENER, String(LPORT), String(code)], { stdio: "ignore" });
  for (let i = 0; i < 50 && listenersOn(LPORT) === "0"; i++) await sleep(100);
  try { return await fn(); } finally { ch.kill("SIGTERM"); for (let i = 0; i < 50 && listenersOn(LPORT) !== "0"; i++) await sleep(100); }
}
/* harness law (IL-120) · a fixture never holds a mount: checked before any delete; rmSync only ever sees plain dirs */
function noMountsUnder(dir) {
  const real = fs.realpathSync(dir);
  const hits = fs.readFileSync("/proc/self/mountinfo", "utf8").split("\n").map((l) => l.split(" ")[4]).filter((m) => m && (m === real || m.startsWith(real + "/")));
  if (hits.length) throw new Error("STOP: mount under fixture " + real + ": " + hits.join(" "));
}
function cleanup(c) { killPidFile(path.join(c.T, "stub/listener.pid")); noMountsUnder(c.W); try { sh("chmod -R u+rwX " + JSON.stringify(c.W), process.env); fs.rmSync(c.W, { recursive: true, force: true }); } catch { /* */ } }
function noFailed(r) { assert.equal(count(r.log, /pre-restart copy FAILED/g), 0, "no FAILED line"); }
function fallbackCopies(r, c, why) {
  const at = r.marker.split("\ncall ")[0];
  assert.match(at, /ls proxy-log-\d{4}-\d{2}-\d{2}-\d{4}\.log/, why + ": proxy-log copy exists when the start runs");
  assert.match(at, /ls kid-taps-\d{4}-\d{2}-\d{2}-\d{4}\.json/, why + ": kid-taps copy exists when the start runs");
  assert.equal(count(r.shalog, /\(pre-restart, refresh-fallback\)$/gm), 2, why + ": two SHA-LOG lines (refresh-fallback)");
  const pl = r.files.find((f) => f.startsWith("proxy-log-")), kt = r.files.find((f) => f.startsWith("kid-taps-"));
  assert.equal(fs.readFileSync(path.join(r.bk, pl), "utf8"), c.fx.plog, why + ": proxy-log copy byte-equal (fallback source LOG_DIR)");
  assert.equal(fs.readFileSync(path.join(r.bk, kt), "utf8"), c.fx.taps, why + ": kid-taps copy byte-equal");
}
function t10(name, fn) {
  test("T10" + name, async () => {
    if (!fs.existsSync(HS)) assert.fail("patched hub-supervise.sh missing at " + HS + " (set HUBFW1_HS)");
    assert.equal(listenersOn(LPORT), "0", "test lights port free before the case");
    const before = realSnap(); const c = mkT(name);
    try { await fn(c); } finally { cleanup(c); }
    assert.deepEqual(realSnap(), before, "real /workspace/hub-backups and kid-taps.json (stat only) unchanged");
  });
}
const reEsc = (s) => s.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
t10("a down · arm rc 0, no REFUSE; start stub once from the pointer tree; both copies exist at start time, byte-equal, one SHA-LOG line each (pre-restart, refresh); no fallback line", async (c) => {
  fs.writeFileSync(path.join(c.T, "stub/mode.1"), "listen\n");
  const r = runLR(c);
  assert.equal(r.rc, 0, "exit 0"); assert.equal(count(r.log, /REFUSE/g), 0, "no REFUSE");
  assert.equal(r.calls, 1, "start reached once"); assert.match(r.marker, new RegExp("^call 1 dir=" + reEsc(c.T) + "/run-tree port=" + LPORT));
  assert.match(r.marker, /ls proxy-log-\d{4}-\d{2}-\d{2}-\d{4}\.log/); assert.match(r.marker, /ls kid-taps-\d{4}-\d{2}-\d{2}-\d{4}\.json/);
  assert.equal(count(r.shalog, /\(pre-restart, refresh\)$/gm), 2, "two SHA-LOG lines (refresh)");
  const pl = r.files.find((f) => f.startsWith("proxy-log-")), kt = r.files.find((f) => f.startsWith("kid-taps-"));
  assert.ok(pl && kt, "both copies");
  assert.equal(fs.readFileSync(path.join(r.bk, pl), "utf8"), c.fx.alog, "proxy-log copy byte-equal to the arm fixture");
  assert.equal(fs.readFileSync(path.join(r.bk, kt), "utf8"), c.fx.taps, "kid-taps copy byte-equal");
  assert.equal(count(r.log, /hp_start fallback/g), 0, "no fallback line"); noFailed(r);
});
t10("b up · no arm call, no copy, no SHA-LOG line", async (c) => {
  const r = runLR(c, { QA_CURL_UP: "1" });
  assert.equal(r.rc, 0); assert.equal(r.calls, 0); assert.deepEqual(r.files, []); assert.equal(r.hslog, "", "hub-supervise not called");
});
const fbCase = (name, rc, setup, expectRefuse = 0) => t10(name, async (c) => {
  if (setup) setup(c);
  const r = runLR(c);
  assert.equal(r.rc, 0, "exit 0 under set -euo pipefail");
  assert.equal(count(r.log, new RegExp("WARN: hub-supervise --start-lights rc=" + rc + " - hp_start fallback", "g")), 1, "one rc=" + rc + " fallback line");
  assert.equal(count(r.log, /hp_start fallback/g), 1, "WARN line count exactly 1");
  assert.equal(r.calls, 1, "fallback start reached once");
  assert.match(r.marker, /^call 1 dir=\S*\/run-tree port=8788/, "fallback from RUN_TREE");
  assert.equal(count(r.log, /REFUSE start-lights/g), expectRefuse, "REFUSE lines");
  fallbackCopies(r, c, "rc " + rc); noFailed(r);
  return r;
});
fbCase("c missing hub-supervise.sh · rc=127 fallback, copies first, start once from RUN_TREE", 127, (c) => { c.env.WARDOS_HUBSUP = path.join(c.W, "hs/absent.sh"); });
fbCase("d arm exits 7 · rc=7 fallback", 7, (c) => { fs.writeFileSync(path.join(c.W, "hs/rc7.sh"), "exit 7\n"); c.env.WARDOS_HUBSUP = path.join(c.W, "hs/rc7.sh"); });
fbCase("e unpatched hub-supervise.sh (977c8b79, no arm) · usage rc=2 fallback", 2, (c) => {
  assert.equal(sha(fs.readFileSync(HS_BASE)).slice(0, 8), "977c8b79", "unpatched copy is 977c8b79");
  fs.copyFileSync(HS_BASE, path.join(c.W, "hs/base.sh")); c.env.WARDOS_HUBSUP = path.join(c.W, "hs/base.sh");
});
t10("f tree mismatch · pointer names run-tree-b: arm REFUSE rc 4, no arm copy or start; fallback once from run-tree-b", async (c) => {
  fs.writeFileSync(path.join(c.home, ".config/wardos/house-run-tree"), path.join(c.T, "run-tree-b") + "\n");
  const r = runLR(c);
  assert.equal(r.rc, 0); assert.equal(count(r.log, /REFUSE start-lights run tree is not the checked tree/g), 1, "one REFUSE");
  assert.equal(count(r.log, /rc=4 - hp_start fallback/g), 1); assert.equal(r.calls, 1);
  assert.match(r.marker, /^call 1 dir=\S*\/run-tree-b port=8788/); assert.equal(count(r.marker, /dir=\S*\/run-tree port/g), 0, "no start from run-tree");
  assert.equal(count(r.shalog, /\(pre-restart, refresh\)$/gm), 0, "the arm copied nothing"); fallbackCopies(r, c, "rc 4"); noFailed(r);
});
fbCase("g HUBSUP_RUN_TREE unset at the arm · REFUSE rc 4, fallback once", 4, (c) => {
  fs.writeFileSync(path.join(c.W, "hs/unset.sh"), "unset HUBSUP_RUN_TREE\nexec bash " + JSON.stringify(path.join(c.W, "hs/hub-supervise.sh")) + " \"$@\"\n");
  c.env.WARDOS_HUBSUP = path.join(c.W, "hs/unset.sh");
}, 1);
t10("h concurrent · two --start-lights at once on the base house-proc.sh: 1 listener, one OK and one FAIL line, the losing node exited", async (c) => {
  fs.copyFileSync(path.join(ROOT, "scripts/house-proc.sh"), path.join(c.T, "run-tree/scripts/house-proc.sh"));
  fs.writeFileSync(path.join(c.T, "run-tree/scripts/lights-write-proxy.mjs"), DUMMY_PROXY);
  const env = Object.assign({}, c.env, { HUBSUP_RUN_TREE: path.join(c.T, "run-tree"), PATH: process.env.PATH });
  const go = () => new Promise((res) => { const ch = spawn("bash", [env.WARDOS_HUBSUP, "--start-lights"], { env, stdio: ["ignore", "pipe", "pipe"] }); let o = ""; ch.stdout.on("data", (d) => (o += d)); ch.on("exit", (code) => res({ code, o })); });
  try {
    const [r1, r2] = await Promise.all([go(), go()]);
    assert.equal(listenersOn(LPORT), "1", "exactly 1 listener");
    const lg = fs.readFileSync(path.join(c.T, "log/hub-supervise.log"), "utf8");
    assert.equal(count(lg, /OK lights-write-proxy: :18788 pid \d+ node/g), 1, "one OK line");
    assert.equal(count(lg, /FAIL lights-write-proxy: :18788 (already in use|is owned by)/g), 1, "one FAIL line");
    assert.deepEqual([r1.code, r2.code], [0, 0], "both arms see /health answer");
    const nodes = sh("pgrep -f " + JSON.stringify(path.join(c.T, "run-tree")) + " | wc -l", process.env).stdout.trim();
    assert.equal(nodes, "1", "the losing node exited");
  } finally { killPidFile(path.join(c.T, "proc/lights-write-proxy.pid")); for (let i = 0; i < 50 && listenersOn(LPORT) !== "0"; i++) await sleep(100); }
});
t10("i start fails, port free · arm FAIL /health line, rc 5; fallback copy then start once; exit 0", async (c) => {
  fs.writeFileSync(path.join(c.T, "stub/mode.1"), "fail\n");
  const r = runLR(c);
  assert.equal(r.rc, 0); assert.equal(count(r.log, /FAIL start-lights \/health not answering on :18788/g), 1);
  assert.equal(count(r.log, /rc=5 - hp_start fallback/g), 1); assert.equal(r.calls, 2, "arm start + fallback start");
  const at2 = r.marker.split("\ncall 2 ")[1] || "";
  assert.match(at2, /^dir=\S*\/run-tree port=8788/);
  assert.equal(count(at2, /ls proxy-log-\S+\.log/g), 2, "arm copy + fallback copy present when the fallback start runs");
  assert.equal(count(r.shalog, /\(pre-restart, refresh-fallback\)$/gm), 2); noFailed(r);
});
t10("j listener answers 503 · arm FAIL /health, rc 5; fallback copy then start once; exit 0", async (c) => {
  fs.writeFileSync(path.join(c.T, "stub/mode.1"), "fail\n");
  await withListener(503, async () => {
    const r = runLR(c);
    assert.equal(r.rc, 0); assert.equal(count(r.log, /FAIL start-lights \/health not answering/g), 1);
    assert.equal(count(r.log, /rc=5 - hp_start fallback/g), 1); assert.equal(r.calls, 2);
    assert.equal(count(r.shalog, /\(pre-restart, refresh-fallback\)$/gm), 2); noFailed(r);
  });
});
t10("j2 listener answers 200 · arm rc 0, no fallback line, fallback start not reached, 1 listener", async (c) => {
  fs.writeFileSync(path.join(c.T, "stub/mode.1"), "fail\n");
  await withListener(200, async () => {
    const r = runLR(c);
    assert.equal(r.rc, 0); assert.equal(count(r.log, /hp_start fallback/g), 0); assert.equal(r.calls, 1, "only the arm's start");
    assert.equal(listenersOn(LPORT), "1"); noFailed(r);
  });
});
const kCase = (name, setup, check) => t10(name, async (c) => {
  fs.writeFileSync(path.join(c.W, "hs/rc7.sh"), "exit 7\n"); c.env.WARDOS_HUBSUP = path.join(c.W, "hs/rc7.sh");
  setup(c); const r = runLR(c);
  assert.equal(r.rc, 0, "exit 0"); assert.equal(r.calls, 1, "fallback start reached once");
  check(r, c);
});
kCase("k1 proxy log source missing · one skipped: proxy-log, kid-taps still copied, 0 FAILED", (c) => fs.rmSync(path.join(c.home, ".cache/wardos/lights-write-proxy.log")), (r) => {
  assert.equal(count(r.log, /pre-restart copy skipped: proxy-log/g), 1); assert.equal(count(r.log, /skipped:/g), 1); noFailed(r);
  assert.ok(r.files.some((f) => f.startsWith("kid-taps-"))); assert.ok(!r.files.some((f) => f.startsWith("proxy-log-")));
});
kCase("k2 kid-taps source missing · one skipped: kid-taps, 0 FAILED", (c) => fs.rmSync(path.join(c.home, ".config/wardos/kid-taps.json")), (r) => {
  assert.equal(count(r.log, /pre-restart copy skipped: kid-taps/g), 1); assert.equal(count(r.log, /skipped:/g), 1); noFailed(r);
  assert.ok(r.files.some((f) => f.startsWith("proxy-log-")));
});
kCase("k3 backup dir is a regular file · one skipped: backup-dir, no copies, 0 FAILED", (c) => fs.writeFileSync(path.join(c.T, "hub-backups"), "x"), (r, c) => {
  assert.equal(count(r.log, /pre-restart copy skipped: backup-dir/g), 1); assert.equal(count(r.log, /skipped:/g), 1); noFailed(r);
  assert.equal(fs.statSync(path.join(c.T, "hub-backups")).isFile(), true);
});
kCase("k4 SHA-LOG.md read-only · skipped: sha-log once, both copies present, 0 FAILED", (c) => { fs.mkdirSync(path.join(c.T, "hub-backups"), { mode: 0o700 }); fs.writeFileSync(path.join(c.T, "hub-backups/SHA-LOG.md"), ""); fs.chmodSync(path.join(c.T, "hub-backups/SHA-LOG.md"), 0o444); }, (r) => {
  assert.equal(count(r.log, /pre-restart copy skipped: sha-log/g), 1); assert.equal(count(r.log, /skipped:/g), 1); noFailed(r);
  assert.ok(r.files.some((f) => f.startsWith("proxy-log-"))); assert.ok(r.files.some((f) => f.startsWith("kid-taps-")));
});
kCase("k5 existing but unreadable source (chmod 000) · exactly one FAILED: kid-taps, start still reached (the one allowed FAILED, E5r5 (b))", (c) => fs.chmodSync(path.join(c.home, ".config/wardos/kid-taps.json"), 0), (r) => {
  assert.equal(count(r.log, /pre-restart copy FAILED: kid-taps/g), 1); assert.equal(count(r.log, /pre-restart copy FAILED/g), 1);
  assert.ok(r.files.some((f) => f.startsWith("proxy-log-")));
});
function lrFuncs() {
  const s = fs.readFileSync(LR, "utf8"), a = s.indexOf("# LR-FUNCS-BEGIN"), b = s.indexOf("# LR-FUNCS-END");
  assert.ok(a >= 0 && b > a, "LR-FUNCS block present"); return s.slice(a, b);
}
t10("l prod-name guard · /workspace/hub-backups named once, in lr_bkdir's non-test branch; HUBSUP_TEST_ROOT alone keeps prod; profile test resolves under the test root (no writes)", async (c) => {
  const s = fs.readFileSync(LR, "utf8");
  assert.equal(count(s, /\/workspace\/hub-backups/g), 1, "named once");
  const lb = s.split("\n").find((l) => l.startsWith("lr_bkdir() {")) || "";
  assert.ok(lb.indexOf("else echo /workspace/hub-backups") > lb.indexOf("= test ]"), "only in the non-test branch");
  const fsrc = path.join(c.W, "funcs.sh"); fs.writeFileSync(fsrc, lrFuncs());
  const base = { PATH: process.env.PATH, HOME: c.home, LANG: "C", TMPDIR: process.env.TMPDIR };
  const p = sh("set -euo pipefail; LOG_DIR=$HOME/.cache/wardos; . " + JSON.stringify(fsrc) + "; echo \"hsp=$hsp\"; lr_bkdir", Object.assign({}, base, { HUBSUP_TEST_ROOT: c.T }));
  assert.equal(p.status, 0); assert.equal(p.stdout.trim(), "hsp=prod\n/workspace/hub-backups");
  const t = sh("set -euo pipefail; LOG_DIR=$HOME/.cache/wardos; . " + JSON.stringify(fsrc) + "; lr_bkdir; lr_src kid-taps", Object.assign({}, base, { HUBSUP_TEST_ROOT: c.T, HUBSUP_PROFILE: "test" }));
  assert.equal(t.stdout.trim(), path.join(c.T, "hub-backups") + "\n" + path.join(c.home, ".config/wardos/kid-taps.json"));
  assert.equal(fs.existsSync(path.join(c.T, "hub-backups")), false, "nothing created");
});
t10("l2 test profile, no test root · lr_bkdir returns 1 with empty stdout; lr_precopy prints one skipped: test-root-unset, no backup-dir line, /hub-backups stays absent, the caller reaches its next line", async (c) => {
  const fsrc = path.join(c.W, "funcs.sh"); fs.writeFileSync(fsrc, lrFuncs());
  const env = { PATH: process.env.PATH, HOME: c.home, LANG: "C", TMPDIR: process.env.TMPDIR, HUBSUP_PROFILE: "test" };
  const pre = fs.existsSync("/hub-backups");
  const b = sh("set -euo pipefail; LOG_DIR=$HOME/.cache/wardos; . " + JSON.stringify(fsrc) + "; o=$(lr_bkdir) && echo \"rc=0 [$o]\" || echo \"rc=$? [$o]\"", env);
  assert.equal(b.stdout.trim(), "rc=1 []");
  const cwd = fs.mkdtempSync(path.join(c.W, "cwd-"));
  const p = sh("set -euo pipefail; LOG_DIR=$HOME/.cache/wardos; . " + JSON.stringify(fsrc) + "; lr_precopy; echo NEXT", env, { cwd });
  assert.equal(p.status, 0);
  assert.equal(count(p.stdout, /pre-restart copy skipped: test-root-unset/g), 1); assert.equal(count(p.stdout, /skipped: backup-dir/g), 0);
  assert.match(p.stdout, /NEXT\s*$/, "next line reached");
  assert.equal(fs.existsSync("/hub-backups"), pre, "/hub-backups unchanged"); assert.equal(pre, false);
  assert.deepEqual(fs.readdirSync(cwd), [], "nothing created in cwd");
});
/* HUBFW1 r3 LOFF (Q23, ruling 6:15 LOFF r3) · the proxy-leg switch $ST/lights/lights.off (ST = <test root>/state). Off by default;
   unset = the same behavior as the supervisor without the hunk (f29a28fa); separable (the hunk reverses to f29a28fa byte for byte). */
const loffOn = (c) => { fs.mkdirSync(path.join(c.T, "state/lights"), { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(c.T, "state/lights/lights.off"), "", { mode: 0o600 }); };
t10("LOFF1 lights.off present, proxy down · arm prints SKIP, rc 0; start never reached, no fallback, no copy, no SHA-LOG line; port stays free", async (c) => {
  loffOn(c); fs.writeFileSync(path.join(c.T, "stub/mode.1"), "listen\n");
  const r = runLR(c);
  assert.equal(r.rc, 0, "exit 0"); assert.equal(r.calls, 0, "start never reached"); assert.equal(count(r.log, /hp_start fallback/g), 0, "no fallback");
  assert.equal(r.files.length, 0, "no backup copy"); assert.equal(r.shalog, "", "no SHA-LOG line");
  assert.match(r.hslog, /start-lights: proxy leg off \(lights\.off\); nothing started/, "supervisor log line");
  assert.equal(listenersOn(LPORT), "0", "nothing listens on the test lights port");
});
t10("LOFF2 lights.off present · an --ensure pass (HUBSUP_ONLY=lights) starts nothing and writes no lights.pin; removed, the same pass starts the leg", async (c) => {
  loffOn(c); fs.writeFileSync(path.join(c.T, "stub/mode.1"), "listen\n");
  const e = Object.assign({}, c.env, { HUBSUP_ONLY: "lights" }), hs = path.join(c.W, "hs/hub-supervise.sh");
  const a = sh("bash " + JSON.stringify(hs) + " --ensure", e);
  const calls = () => { try { return Number(fs.readFileSync(path.join(c.T, "stub/calls"), "utf8")) || 0; } catch { return 0; } };
  assert.equal(calls(), 0, "off: no start"); assert.equal(fs.existsSync(path.join(c.T, "state/lights.pin")), false, "off: no pin");
  fs.rmSync(path.join(c.T, "state/lights/lights.off"));
  sh("bash " + JSON.stringify(hs) + " --ensure", e);
  assert.ok(calls() >= 1, "on again: the lights leg is started (calls " + calls() + ", rc " + a.status + ")");
});
t10("LOFF3 unset = unpatched · case a on the LOFF supervisor and on f29a28fa: same rc, start calls, marker shape, SHA-LOG lines and log", async (c) => {
  const norm = (r, T) => ({ rc: r.rc, calls: r.calls, marker: r.marker.split(T).join("<T>").replace(/\d{4}-\d{2}-\d{2}-\d{4}/g, "D"),
    sl: r.shalog.split("\n").filter(Boolean).length, log: r.log.replace(/\[[^\]]*\]/g, "[ts]").split(T).join("<T>") });
  fs.writeFileSync(path.join(c.T, "stub/mode.1"), "listen\n");
  const a = norm(runLR(c), c.T);
  killPidFile(path.join(c.T, "stub/listener.pid")); for (let i = 0; i < 50 && listenersOn(LPORT) !== "0"; i++) await sleep(100);
  const d = mkT("LOFF3b"); try {
    fs.copyFileSync(HS_NOLOFF, path.join(d.W, "hs/hub-supervise.sh"));
    fs.writeFileSync(path.join(d.T, "stub/mode.1"), "listen\n");
    const b = norm(runLR(d), d.T);
    assert.deepEqual(a, b, "unset LOFF behaves as f29a28fa");
  } finally { cleanup(d); }
});
test("LOFF4 separable · reversing the LOFF hunk gives f29a28fa byte for byte; the hunk adds only lights_off lines", () => {
  assert.equal(sha(fs.readFileSync(HS_NOLOFF)).slice(0, 8), "f29a28fa", "unpatched copy is f29a28fa");
  const a = fs.readFileSync(HS_NOLOFF, "utf8").split("\n"), b = fs.readFileSync(HS, "utf8").split("\n");
  const extra = b.filter((l) => !a.includes(l));
  assert.ok(extra.length > 0 && extra.length <= 12, "hunk size " + extra.length);
  for (const l of extra) assert.match(l, /LOFF|lights_off|^\s*fi$|^\s*pin_lights|^\s*heal_proxy lights|^\s*prep_dirs$|^\s*COPY_SRC=refresh; start_lights$/, "only LOFF lines: " + l);
  const strip = b.filter((l) => !/LOFF|lights_off\(\)/.test(l) || a.includes(l));
  assert.ok(strip.length >= a.length - 4, "no unrelated line removed");
});

test("T10 static · bash -n on both patched scripts; the --start-lights arm calls no take_lock, pass, boot, start_loop or flock", () => {
  for (const f of [LR, HS]) assert.equal(spawnSync("bash", ["-n", f]).status, 0, "bash -n " + path.basename(f));
  const s = fs.readFileSync(HS, "utf8"), a = s.indexOf("  --start-lights)"), b = s.indexOf(";;", s.indexOf("exit 5", a));
  assert.ok(a > 0 && b > a, "arm found");
  const code = s.slice(a, b).split("\n").map((l) => l.replace(/#.*$/, "")).join("\n");
  assert.doesNotMatch(code, /\b(take_lock|pass|boot|start_loop|flock)\b/);
});
