/* KIDCHORE1 r2 · Slice 1b Node unit tests for house-tapsync.js (hubNow + hubst) & house-nomoney.js (L8 exemption) */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const L = require(path.join(ROOT, "kid-chore-law.js"));
const TAPSYNC_SRC = fs.readFileSync(path.join(ROOT, "house-tapsync.js"), "utf8");
const NOMONEY_SRC = fs.readFileSync(path.join(ROOT, "house-nomoney.js"), "utf8");

function makeEnv({ fetchImpl, failHubstSet = false, corruptHubstReadback = false } = {}) {
  const store = new Map();
  let hubstWrites = 0;
  const ls = {
    get length() { return store.size; },
    key(i) { return Array.from(store.keys())[i] ?? null; },
    getItem(k) {
      if (corruptHubstReadback && k === "house-tapsync:hubst:v1") return "{corrupt";
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      if (k === "house-tapsync:hubst:v1") {
        hubstWrites++;
        if (failHubstSet) throw new Error("QuotaExceededError");
      }
      store.set(k, String(v));
    },
    removeItem(k) { store.delete(k); }
  };
  const ss = new Map();
  const events = [];
  const doc = {
    readyState: "complete",
    visibilityState: "hidden", /* prevents auto tick() on boot */
    documentElement: { setAttribute() {} },
    body: null,
    getElementById() { return null; },
    querySelector() { return null; },
    addEventListener() {}
  };
  const ctx = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    Number,
    String,
    RegExp,
    Error,
    Promise,
    URL,
    encodeURIComponent,
    decodeURIComponent,
    unescape,
    setTimeout: (fn) => { return 0; },
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    CustomEvent: class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    localStorage: ls,
    sessionStorage: {
      getItem: (k) => (ss.has(k) ? ss.get(k) : null),
      setItem: (k, v) => ss.set(k, String(v))
    },
    location: { href: "http://127.0.0.1/kid-hayes.html", pathname: "/kid-hayes.html", search: "", hash: "", reload() {} },
    history: { state: null, replaceState() {} },
    document: doc,
    HouseHub: { lights: () => "http://127.0.0.1:8788", okForKey: () => true },
    KidChoreLaw: L,
    fetch: fetchImpl || (() => Promise.reject(new Error("no fetch"))),
    addEventListener() {},
    dispatchEvent(ev) { events.push(ev); }
  };
  ctx.window = ctx;
  ls.setItem("wardos-lights-proxy-token", "test-token-1234567890");
  vm.runInNewContext(TAPSYNC_SRC, ctx);
  return { ctx, ls, store, events, getHubstWrites: () => hubstWrites };
}

test("1. house-tapsync: hubNow() is null before pull with res.now, then tracks offset; lastPullHub updated", async () => {
  const hubTime = Date.now() + 120000; /* hub 2 min ahead */
  const env = makeEnv({
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ now: hubTime, taps: {} })
    })
  });
  const ts = env.ctx.HouseTapSync;
  assert.equal(ts.hubNow(), null);
  assert.equal(ts.lastPullHub(), null);
  assert.equal(ts.hubstBroken(), false);

  await ts.pull();
  assert.ok(ts.hubNow() !== null);
  assert.ok(Math.abs(ts.hubNow() - hubTime) < 2000);
  assert.ok(ts.lastPullHub() !== null);
  assert.ok(env.events.some((e) => e.type === "tapsync:pull"));
});

test("2. house-tapsync: hubst stores raw s.t (incl. 0 and negative) and writes ONLY on change (M70/M71)", async () => {
  const k = "house-checkoffs:hayes:2026-12-04";
  const payload = {
    now: 1765500000000,
    taps: {
      [k]: {
        "kc-hay-pm1": { v: true, t: 1765499999000 },
        "kc-hay-pm2": { v: true, t: 0 },
        "kc-hay-pm3": { v: true, t: -1 }
      }
    }
  };
  const env = makeEnv({
    fetchImpl: async () => ({ ok: true, json: async () => payload })
  });
  await env.ctx.HouseTapSync.pull();
  assert.equal(env.getHubstWrites(), 1);
  const saved = JSON.parse(env.ls.getItem("house-tapsync:hubst:v1"));
  assert.equal(saved[k + "|kc-hay-pm1"], 1765499999000);
  assert.equal(saved[k + "|kc-hay-pm2"], 0);
  assert.equal(saved[k + "|kc-hay-pm3"], -1);

  /* Second identical pull -> 0 additional writes (M71) */
  await env.ctx.HouseTapSync.pull();
  assert.equal(env.getHubstWrites(), 1);
});

test("3. house-tapsync: quota-full or read-back mismatch marks hubstBroken=true (§0n N-2, M70)", async () => {
  const payload = {
    now: 1765500000000,
    taps: { "house-checkoffs:hayes:2026-12-04": { "kc-hay-pm1": { v: true, t: 1765499999000 } } }
  };
  const envQuota = makeEnv({ failHubstSet: true, fetchImpl: async () => ({ ok: true, json: async () => payload }) });
  await envQuota.ctx.HouseTapSync.pull();
  assert.equal(envQuota.ctx.HouseTapSync.hubstBroken(), true);

  const envCorrupt = makeEnv({ corruptHubstReadback: true, fetchImpl: async () => ({ ok: true, json: async () => payload }) });
  await envCorrupt.ctx.HouseTapSync.pull();
  assert.equal(envCorrupt.ctx.HouseTapSync.hubstBroken(), true);
});

/* Minimal DOM tree to test house-nomoney.js §L8 exemption (K1/K2/K3) */
function makeEl(tag, attrs = {}, children = []) {
  const el = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    id: attrs.id || "",
    attrs: { ...attrs },
    parentNode: null,
    children: [],
    classList: { contains: () => false },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    get firstChild() { return this.children[0] || null; },
    nextSibling: null,
    appendChild(c) {
      c.parentNode = this;
      if (this.children.length) this.children[this.children.length - 1].nextSibling = c;
      c.nextSibling = null;
      this.children.push(c);
      return c;
    }
  };
  for (const c of children) el.appendChild(c);
  return el;
}
function makeText(val) { return { nodeType: 3, nodeValue: val, parentNode: null, nextSibling: null }; }

test("4. house-nomoney.js §L8 exemption: own #sec-kc [data-kc-money][data-kc-kid] exempt; K1/K2/K3 enforced", () => {
  const body = makeEl("body", { "data-kid": "hayes" });
  const secKc = makeEl("section", { id: "sec-kc" });
  const ownMoney = makeEl("div", { "data-kc-money": "1", "data-kc-kid": "hayes" }, [makeText("$10 so far · $5 save")]);
  const otherKidMoney = makeEl("div", { "data-kc-money": "1", "data-kc-kid": "harris" }, [makeText("$10 other kid")]);
  const plantedInsideSecKc = makeEl("div", {}, [makeText("Planted $5 inside sec-kc")]);
  secKc.appendChild(ownMoney);
  secKc.appendChild(otherKidMoney);
  secKc.appendChild(plantedInsideSecKc);

  const outsideMoney = makeEl("div", { "data-kc-money": "1", "data-kc-kid": "hayes" }, [makeText("$20 outside sec-kc")]);
  body.appendChild(secKc);
  body.appendChild(outsideMoney);

  const ctx = {
    document: {
      readyState: "complete",
      body,
      querySelector: () => null,
      addEventListener: () => {}
    },
    location: { pathname: "/kid-hayes.html" },
    setTimeout: () => 0
  };
  ctx.window = ctx;
  vm.runInNewContext(NOMONEY_SRC, ctx);

  /* K2: own money node inside #sec-kc survives */
  assert.equal(ownMoney.children[0].nodeValue, "$10 so far · $5 save");
  /* K3: another kid's data-kc-kid is scrubbed */
  assert.equal(otherKidMoney.children[0].nodeValue.includes("$"), false);
  /* K1: planted $ inside #sec-kc outside [data-kc-money] is scrubbed */
  assert.equal(plantedInsideSecKc.children[0].nodeValue.includes("$"), false);
  /* K1: [data-kc-money] outside #sec-kc is scrubbed */
  assert.equal(outsideMoney.children[0].nodeValue.includes("$"), false);
});

test("5. Mutant-coverage: M18 boolean queue, M39 non-kc passthrough, M40 SEEDED only after hub answer, M72 anchored KEY_RE, M78 refused fw retry, M83 kcfz fwGate", async () => {
  /* M40: SEEDED NOT set before hub responds */
  let posted = [];
  let refuseFirst = true;
  const env = makeEnv({
    fetchImpl: async (url, opts) => {
      if (opts && opts.method === "POST") {
        const body = JSON.parse(opts.body);
        posted.push(body);
        const taps = {};
        for (const c of body.changes) {
          if (refuseFirst && String(c.id).startsWith("kcfz-")) { refuseFirst = false; continue; }
          (taps[c.key] = taps[c.key] || {})[c.id] = { v: c.v, t: 1796998900000 };
        }
        return { ok: true, status: 200, json: async () => ({ ok: true, now: 1796998900000, taps }) };
      }
      return { ok: false, status: 503, json: async () => ({}) };
    },
  });
  env.ls.setItem("wardos-lights-proxy-token", "tok-test-1234567890");
  assert.strictEqual(env.ls.getItem("house-tapsync:seeded"), null, "M40 SEEDED not set before hub answer");

  /* M72: unanchored key NOT queued */
  env.ls.setItem("foo:house-checkoffs:hayes:2026-12-04", JSON.stringify({ "x": true }));
  assert.strictEqual(JSON.parse(env.ls.getItem("house-tapsync:queue") || "[]").length, 0, "M72 unanchored key ignored");

  /* M18: queued value is strict boolean; M39: non-kc id passes through; M78 & M83: kcfz passes fwGate & retries on refusal */
  const dk = "house-checkoffs:hayes:2026-12-04";
  const wk = "house-checkoffs:hayes:week:2026-12-04";
  const fz = "kcfz-0000000000008-b7c3-1-52";
  env.ls.setItem(dk, JSON.stringify({ "legacy-chore": true }));
  env.ls.setItem(wk, JSON.stringify({ [fz]: true }));
  const q1 = JSON.parse(env.ls.getItem("house-tapsync:queue") || "[]");
  assert.ok(q1.some((c) => c.id === "legacy-chore" && typeof c.v === "boolean"), "M18 strict boolean");
  assert.ok(q1.some((c) => c.id === fz), "M83 kcfz passes fwGate");

  await env.ctx.HouseTapSync.push();
  assert.ok(posted.length >= 1 && posted[0].changes.some((c) => c.id === "legacy-chore"), "M39 non-kc sent in POST");
  const qAfter = JSON.parse(env.ls.getItem("house-tapsync:queue") || "[]");
  assert.ok(qAfter.some((c) => c.id === fz && c.n === 1), "M78 refused fw id kept for retry");
});
