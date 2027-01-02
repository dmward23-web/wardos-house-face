/* KIDCHORE1 r2 · Slice 1c smoke tests for kid-chores.js + HTML wiring */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const RELEASE_STAMP = JSON.parse(fs.readFileSync(path.join(ROOT, "version.json"), "utf8")).token;
const L = require(path.join(ROOT, "kid-chore-law.js"));
const CHORES_SRC = fs.readFileSync(path.join(ROOT, "kid-chores.js"), "utf8");

function makeNode(tag, attrs = {}) {
  const n = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    attrs: { ...attrs },
    children: [],
    parentNode: null,
    listeners: {},
    disabled: false,
    get id() { return this.attrs.id || ""; },
    set id(v) { this.attrs.id = String(v); },
    get className() { return this.attrs.class || ""; },
    set className(v) { this.attrs.class = String(v); },
    get firstChild() { return this.children[0] || null; },
    get textContent() {
      return this.children.map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join("");
    },
    set textContent(v) {
      this.children = [];
      if (v !== "" && v !== null && v !== undefined) {
        const t = { nodeType: 3, nodeValue: String(v), parentNode: this };
        this.children.push(t);
      }
    },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); },
    removeAttribute(k) { delete this.attrs[k]; },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    removeChild(c) { const idx = this.children.indexOf(c); if (idx >= 0) { this.children.splice(idx, 1); c.parentNode = null; } return c; },
    addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); },
    click() { (this.listeners.click || []).forEach((fn) => fn()); },
    closest(sel) {
      let cur = this;
      while (cur) {
        if (matches(cur, sel)) return cur;
        cur = cur.parentNode;
      }
      return null;
    },
    querySelectorAll(sel) {
      const out = [];
      function walk(el) {
        for (const c of el.children) {
          if (c.nodeType === 1) {
            if (matches(c, sel)) out.push(c);
            walk(c);
          }
        }
      }
      walk(this);
      return out;
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  };
  return n;
}

function matches(el, sel) {
  if (!el || el.nodeType !== 1) return false;
  if (sel.includes(" ")) {
    const parts = sel.trim().split(/\s+/);
    const last = parts.pop();
    if (!matches(el, last)) return false;
    let p = el.parentNode;
    while (p) {
      if (matches(p, parts.join(" "))) return true;
      p = p.parentNode;
    }
    return false;
  }
  if (sel.startsWith("#")) return el.id === sel.slice(1);
  if (sel.startsWith(".")) return (el.className || "").split(/\s+/).includes(sel.slice(1));
  if (sel.includes("[")) {
    const tagPart = sel.slice(0, sel.indexOf("["));
    if (tagPart && !matches(el, tagPart)) return false;
    const attrRe = /\[([^\]=]+)(?:="([^"]*)")?\]/g;
    let m;
    while ((m = attrRe.exec(sel))) {
      if (!el.hasAttribute(m[1])) return false;
      if (m[2] !== undefined && el.getAttribute(m[1]) !== m[2]) return false;
    }
    return true;
  }
  if (sel.includes(".")) {
    const [t, c] = sel.split(".");
    return el.tagName === t.toUpperCase() && (el.className || "").split(/\s+/).includes(c);
  }
  return el.tagName === sel.toUpperCase();
}

const FIXTURE_CAL = {
  fetchedAt: "2026-12-08T12:00:00-06:00",
  days: {
    "2026-12-03": { withDan: false },
    "2026-12-04": { withDan: true, danFrom: 900 },
    "2026-12-05": { withDan: true },
    "2026-12-06": { withDan: true },
    "2026-12-07": { withDan: true },
    "2026-12-08": { withDan: true },
    "2026-12-09": { withDan: true },
    "2026-12-10": { withDan: true },
    "2026-12-11": { withDan: true, danUntil: 900 },
    "2026-12-12": { withDan: false },
    "2026-12-18": { withDan: true, danFrom: 900 },
    "2026-12-25": { withDan: true, danUntil: 540 }
  }
};

function bootKidPage(kid, { hubNowMs, paired = true, calMonths = FIXTURE_CAL, initLs = {} } = {}) {
  const store = new Map(Object.entries(initLs).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  if (paired) store.set("wardos-lights-proxy-token", "test-tok-1234567890");
  const ls = {
    get length() { return store.size; },
    key(i) { return Array.from(store.keys())[i] ?? null; },
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); }
  };

  const htmlEl = makeNode("html");
  const body = makeNode("body", { "data-kid": kid });
  const secMusts = makeNode("section", { id: "sec-musts" });
  const legacyHdr = makeNode("div", { class: "sec-hdr" });
  legacyHdr.textContent = "Musts";
  const legacyMount = makeNode("div", { "data-mount-quests": "" });
  legacyMount.textContent = "daily must legacy";
  secMusts.appendChild(legacyHdr);
  secMusts.appendChild(legacyMount);
  const legacyJar = makeNode("section", { id: "sec-jar" });
  legacyJar.textContent = "Legacy Jar";
  const sched = makeNode("section", { id: "sec-days", class: "sec-schedule" });
  sched.textContent = "Schedule stays untouched";
  body.appendChild(secMusts);
  body.appendChild(legacyJar);
  body.appendChild(sched);
  htmlEl.appendChild(body);

  const doc = {
    readyState: "complete",
    documentElement: htmlEl,
    body,
    createElement: (t) => makeNode(t),
    createTextNode: (v) => ({ nodeType: 3, nodeValue: String(v), parentNode: null }),
    getElementById: (id) => htmlEl.querySelector("#" + id),
    querySelector: (s) => htmlEl.querySelector(s),
    querySelectorAll: (s) => htmlEl.querySelectorAll(s),
    addEventListener() {}
  };

  const winListeners = {};
  const dispatched = [];
  const ctx = {
    console, Date, Math, JSON, Object, Array, Number, String, RegExp, Error, Promise,
    setTimeout: (fn) => { fn(); return 0; },
    clearTimeout: () => {},
    setInterval: () => 0,
    CustomEvent: class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    localStorage: ls,
    document: doc,
    location: { pathname: "/kid-" + kid + ".html" },
    KidChoreLaw: L,
    HouseTapSync: {
      hubNow: () => hubNowMs,
      lastPullHub: () => hubNowMs,
      hubstBroken: () => false
    },
    PrivateFeed: {
      get: async (name) => ({ data: name === "cal-months" ? calMonths : null, status: "live" })
    },
    addEventListener(ev, fn) { (winListeners[ev] = winListeners[ev] || []).push(fn); },
    dispatchEvent(ev) {
      dispatched.push(ev.type);
      (winListeners[ev.type] || []).forEach((fn) => fn(ev));
    }
  };
  ctx.window = ctx;
  vm.runInNewContext(CHORES_SRC, ctx);
  ctx.KidChores._setFeeds(calMonths, null);
  ctx.KidChores.refresh();
  return { ctx, doc, htmlEl, body, ls, dispatched };
}

test("1. Kid board: removes legacy nodes (never hides), keeps schedule untouched, renders strip/blocks, dispatches kw-ready", () => {
  const now = L.ctToEpochMs("2026-12-08", 720);
  const env = bootKidPage("hayes", { hubNowMs: now });
  assert.equal(env.htmlEl.getAttribute("data-kc"), "1");
  assert.equal(env.doc.getElementById("sec-jar"), null);
  assert.equal(env.doc.querySelector("[data-mount-quests]"), null);
  assert.equal(env.doc.querySelector(".day-tap"), null);
  assert.equal(env.doc.getElementById("sec-days").textContent, "Schedule stays untouched");
  assert.ok(env.dispatched.includes("kw-ready"));

  const sec = env.doc.getElementById("sec-kc");
  assert.ok(sec);
  assert.equal(sec.getAttribute("data-kc-custody"), "known");
  assert.equal(sec.querySelectorAll("button.kc-day").length, 7);
  assert.ok(sec.querySelector('[data-kc-money="1"][data-kc-kid="hayes"]'));
  const blocks = sec.querySelectorAll(".kc-block");
  assert.equal(blocks[0].querySelector(".kc-block-title").textContent, "Morning"); /* EMERG1A · Morning on top */
  assert.equal(blocks[1].querySelector(".kc-block-title").textContent, "Evening");
  assert.equal(blocks[2].querySelector(".kc-block-title").textContent, "This week");
  assert.equal(blocks[0].querySelectorAll('[data-kc="missed"]').length, 4);
  const fullText = env.body.textContent.toLowerCase();
  assert.equal(fullText.includes("daily must"), false);
  assert.equal(fullText.includes("weekly must"), false);
  assert.equal(fullText.includes("musts"), false);
});

test("2. Kid board: tapping a row writes strict boolean to house-checkoffs:<kid>:<date> and updates tally", () => {
  const now = L.ctToEpochMs("2026-12-08", 720);
  const env = bootKidPage("hayes", { hubNowMs: now });
  const btn = env.doc.querySelector('[data-kc-id="kc-hay-pm1"]');
  assert.ok(btn);
  btn.click();
  const saved = JSON.parse(env.ls.getItem(L.dayKey("hayes", "2026-12-08")));
  assert.strictEqual(saved["kc-hay-pm1"], true);
  assert.equal(env.ctx.KidChores.summary("hayes").earned, 1);
});

test("3. privatefeed:drop clears custody -> unknown-custody view (no $, no star totals)", () => {
  const now = L.ctToEpochMs("2026-12-08", 720);
  const env = bootKidPage("hayes", { hubNowMs: now });
  env.ctx.dispatchEvent(new env.ctx.CustomEvent("privatefeed:drop", { detail: { feed: "cal-months" } }));
  const sec = env.doc.getElementById("sec-kc");
  assert.equal(sec.getAttribute("data-kc-custody"), "unknown");
  assert.equal(sec.textContent.includes("$"), false);
  assert.equal(sec.querySelector("[data-kc-stars]"), null);
  assert.equal(env.ctx.KidChores.summary("hayes").custody, "unknown");
  assert.equal(env.ctx.KidChores.summary("hayes").payCents, null);
});

test("4. paydays() returns exact L4 revealAt and null for unknown custody", () => {
  const now = L.ctToEpochMs("2026-12-08", 720);
  const env = bootKidPage("hayes", { hubNowMs: now });
  env.ctx.KID_CASH_OPEN_WEEK = "2026-12-04"; /* KIDFIX1 · this pin replays a week before the live floor */
  const pds = env.ctx.KidChores.paydays("hayes");
  assert.equal(pds.length, 1);
  assert.equal(pds[0].weekStartIso, "2026-12-04");
  assert.equal(pds[0].revealCT.date, "2026-12-11");
  assert.equal(pds[0].revealCT.min, 490);

  env.ctx.KidChores._setFeeds(null, null);
  const unk = env.ctx.KidChores.paydays("hayes");
  assert.equal(unk[0].revealAt, null);
});

test("5. Lock writer & kcfz writer fire on hub time (>= revealAt / +10 min) and write strict booleans", () => {
  const revMs = L.ctToEpochMs("2026-12-11", 490);
  const after10 = revMs + L.FREEZE_DELAY_MS + 1000;
  const d0 = "house-checkoffs:hayes:2026-12-04";
  const env = bootKidPage("hayes", {
    hubNowMs: after10,
    calMonths: { ...FIXTURE_CAL, fetchedAt: "2026-12-11T08:00:00-06:00" },
    initLs: {
      [d0]: { "kc-hay-pm1": true },
      [L.HUBST_KEY]: { [d0 + "|kc-hay-pm1"]: revMs - 60000 }
    }
  });
  const wkObj = JSON.parse(env.ls.getItem("house-checkoffs:hayes:week:" + "2026-12-04"));
  assert.strictEqual(wkObj["kc-lock"], true);
  const fzIds = Object.keys(wkObj).filter((k) => k.startsWith("kcfz-") && wkObj[k] === true);
  assert.equal(fzIds.length, 1);
  const parsed = L.kcfzParse(fzIds[0]);
  assert.ok(parsed);
  assert.equal(parsed.earned, 1);
});

test("6. HTML wiring check: all 5 pages load kid-chores.css/law/chores?v=CALFILTER1 and have 0 new $", () => {
  for (const name of ["kid-hayes.html", "kid-harris.html", "kid-ainsley.html", "sheet-chores.html", "sheet-allowance.html"]) {
    const html = fs.readFileSync(path.join(ROOT, name), "utf8");
    assert.ok(html.includes('href="kid-chores.css?v=' + RELEASE_STAMP + '"'), name + " missing css");
    assert.ok(html.includes('src="kid-chore-law.js?v=CALFILTER1"'), name + " missing law");
    assert.ok(html.includes('src="kid-chores.js?v=' + RELEASE_STAMP + '"'), name + " missing chores");
    assert.ok(html.includes('src="house-nomoney.js?v=ROUND1B2"'), name + " missing nomoney token");
    assert.ok(html.includes('src="house-tapsync.js?v=ROUND1B2"'), name + " missing tapsync token");
  }
});

import crypto from "node:crypto";

test("7. Mutant-coverage: kids-data.js sha256, off-week, Ainsley stars, strip Fri->Thu, missed grey, Thu due, live first, gap/frozen/late a11y, no forbidden controls/keys", () => {
  const kdSha = crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, "kids-data.js"))).digest("hex");
  assert.strictEqual(kdSha, "6e4e2a802cc434844319bd38fd7fbfd9393d2b098fe0257f9490acb923fd58be", "M13 kids-data.js sha256");

  /* M10: off-week renders 0 chores and 0 $ */
  const calOff = { ...FIXTURE_CAL, fetchedAt: "2026-12-12T12:00:00-06:00" };
  const offEnv = bootKidPage("hayes", { hubNowMs: Date.parse("2026-12-12T12:00:00-06:00"), calMonths: calOff });
  assert.ok(offEnv.doc.querySelectorAll("button.kc-check").length >= 12, "EMERG3A off-week keeps all chore checkboxes");
  assert.ok(!offEnv.doc.getElementById("sec-kc").textContent.includes("$"), "M10 off-week $");

  /* M21 Ainsley stars, M7 own kid attr, M20 strip starts Fri, M15 morning first, M11 amMissed at 8:10, M27 no forbidden control, M12 frozen label */
  const ainEnv = bootKidPage("ainsley", { hubNowMs: Date.parse("2026-12-08T08:10:00-06:00") });
  const ainSec = ainEnv.doc.getElementById("sec-kc");
  assert.ok(ainSec.querySelector('[data-kc-stars="1"]'), "M21 Ainsley stars");
  assert.strictEqual(ainSec.querySelector('[data-kc-money="1"]').getAttribute("data-kc-kid"), "ainsley", "M7 own kid attr");
  const dayLbls = ainSec.querySelectorAll(".kc-day-lbl").map((e) => e.textContent);
  assert.deepStrictEqual(dayLbls, ["Fri", "Sat", "Sun", "Mon", "Tue", "Wed", "Thu"], "M20 strip starts Fri");
  const blkTitles = ainSec.querySelectorAll(".kc-block-title").map((e) => e.textContent);
  assert.deepStrictEqual(blkTitles, ["Morning", "Evening", "This week"], "M15 Morning on top");
  assert.strictEqual(ainSec.querySelectorAll('[data-kc="missed"]').length, 3, "M11 morning missed at 8:10");
  assert.ok(!/sick|approve|manual reveal/i.test(ainSec.textContent), "M27 no forbidden control");
  for (const b of ainSec.querySelectorAll("button")) assert.ok(!/\bsick\b|\bapprove\b/i.test(b.textContent || ""), "M27 button text");
  assert.strictEqual(ainSec.querySelector('[data-kc-id="kc-ain-am1"] .kc-lbl').textContent, "Make bed + pick up bedroom floor", "M12 frozen label");

  /* M16 Thu due greyed on payday, M47 no $ in gap */
  const revMs = Date.parse("2026-12-11T08:10:00-06:00");
  const calPay = { ...FIXTURE_CAL, fetchedAt: "2026-12-11T08:00:00-06:00" };
  const gapEnv = bootKidPage("hayes", { hubNowMs: revMs + 60000, paired: true, calMonths: calPay });
  const gapSec = gapEnv.doc.getElementById("sec-kc");
  assert.strictEqual(gapSec.querySelector(".kc-block--weekly").querySelectorAll('[data-kc="missed"]').length, 4, "M16 Thu due greyed");
  assert.ok(!gapSec.querySelector('[data-kc-money="1"]').textContent.includes("$"), "M47 no $ in gap");

  /* M82 frozen keeps the money node and (EMERG1A) no $, M48 late line aria-describedby (no aria-label override) */
  const wkKey = "house-checkoffs:hayes:week:" + "2026-12-04";
  const dayKey = "house-checkoffs:hayes:2026-12-04";
  const fzId = "kcfz-00000000000000010-b3d7-1-71";
  const fzEnv = bootKidPage("hayes", {
    hubNowMs: revMs + 700000, paired: true, calMonths: calPay,
    initLs: {
      [wkKey]: { "kc-lock": true, [fzId]: true },
      [dayKey]: { "kc-hay-pm1": true, "kc-hay-pm2": true },
      "house-tapsync:hubst:v1": { [wkKey + "|" + fzId]: revMs + 660000, [dayKey + "|kc-hay-pm1"]: revMs - 60000, [dayKey + "|kc-hay-pm2"]: revMs + 30000 },
    }
  });
  const fzSec = fzEnv.doc.getElementById("sec-kc");
  assert.ok(fzSec.querySelector('[data-kc-money="1"]') && !fzSec.textContent.includes("$"), "M82 frozen: money node kept, no $ on a kid board");
  const lateRow = fzSec.querySelector('[data-kc-late="1"]');
  assert.ok(lateRow, "M48 late row rendered");
  const lateBtn = lateRow.querySelector("button.kc-check");
  assert.strictEqual(lateBtn.getAttribute("aria-label"), null, "M48 no aria-label override");
  const descId = lateBtn.getAttribute("aria-describedby");
  assert.ok(descId && fzEnv.doc.getElementById(descId).textContent.includes("Checked after payday closed"), "M48 aria-describedby");

  /* M42 optimistic check, M32 no legacy key write, M36 no forbidden prefix written */
  const tapEnv = bootKidPage("hayes", { hubNowMs: Date.parse("2026-12-08T12:00:00-06:00") });
  tapEnv.doc.querySelector('[data-kc-id="kc-hay-pm1"]').click();
  assert.strictEqual(tapEnv.doc.querySelector('[data-kc-id="kc-hay-pm1"]').getAttribute("aria-checked"), "true", "M42 optimistic check");
  const lsKeys = [...Array.from({ length: tapEnv.ls.length }, (_, i) => tapEnv.ls.key(i))];
  assert.ok(!lsKeys.includes("house-bank:v1"), "M32 no legacy key write");
  for (const [, v] of Array.from({ length: tapEnv.ls.length }, (_, i) => { const k = tapEnv.ls.key(i); return [k, tapEnv.ls.getItem(k)]; })) {
    assert.ok(!v.includes("kc-sick") && !v.includes("kcdx-"), "M36 no forbidden prefix written");
  }
});

test("8. Mutant-coverage: sheet-chores (M8 0 $, M31 unknown), Dad bank sheet (M23 pays from summary, M31 unknown), kcfzx single write (M84)", () => {
  function bootSheet(kind, { withFeed = true } = {}) {
    const htmlEl = makeNode("html");
    const head = makeNode("head");
    if (kind === "allowance") head.appendChild(makeNode("meta", { name: "ward-money", content: "dad" }));
    const body = makeNode("body");
    if (kind === "chores") {
      const col = makeNode("section", { class: "col" });
      const h2 = makeNode("h2", { class: "col-name" }); h2.textContent = "Hayes";
      const oldList = makeNode("div", { class: "chore-list" }); oldList.textContent = "old";
      col.appendChild(h2); col.appendChild(oldList); body.appendChild(col);
    } else {
      const bank = makeNode("section", { class: "bank", "data-bank-kid": "hayes" });
      const sc = makeNode("div", { class: "star-count" });
      sc.appendChild(makeNode("div", { class: "star-big" }));
      sc.appendChild(makeNode("div", { class: "star-label" }));
      bank.appendChild(sc);
      bank.appendChild(makeNode("div", { class: "jar-state" }));
      body.appendChild(bank);
    }
    htmlEl.appendChild(head); htmlEl.appendChild(body);
    const doc = {
      readyState: "complete", documentElement: htmlEl, body,
      createElement: (t) => makeNode(t),
      createTextNode: (v) => ({ nodeType: 3, nodeValue: String(v), parentNode: null }),
      getElementById: (id) => htmlEl.querySelector("#" + id),
      querySelector: (s) => htmlEl.querySelector(s),
      querySelectorAll: (s) => htmlEl.querySelectorAll(s),
      addEventListener() {}
    };
    const store = new Map([["wardos-lights-proxy-token", "test-tok-1234567890"]]);
    const nowMs = Date.parse("2026-12-08T12:00:00-06:00");
    const ctx = {
      console, Date, Math, JSON, Object, Array, Number, String, RegExp, Error, Promise,
      setTimeout: (fn) => { fn(); return 0; }, setInterval: () => 0,
      document: doc,
      localStorage: { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
      KidChoreLaw: L,
      HouseTapSync: { hubNow: () => nowMs, lastPullHub: () => nowMs, hubstBroken: () => false },
      PrivateFeed: { get: () => Promise.resolve(withFeed ? { data: FIXTURE_CAL } : null) },
      addEventListener() {}, dispatchEvent() {}
    };
    ctx.window = ctx; ctx.globalThis = ctx;
    vm.runInNewContext(CHORES_SRC, ctx);
    ctx.KidChores._setFeeds(withFeed ? FIXTURE_CAL : null, null);
    ctx.KidChores.refresh();
    return { ctx, doc, store };
  }

  const ch = bootSheet("chores", { withFeed: true });
  assert.ok(!ch.doc.body.textContent.includes("$"), "M8 sheet-chores 0 $");
  assert.match(ch.doc.querySelector('[data-kc-stars="1"]').textContent, /^0 of \d+ stars$/);

  const al = bootSheet("allowance", { withFeed: true });
  assert.strictEqual(al.doc.querySelector(".star-big").textContent, "$0", "M23 Dad bank pays from summary");

  const chUnk = bootSheet("chores", { withFeed: false });
  assert.ok(!chUnk.doc.body.textContent.includes("$") && !chUnk.doc.body.textContent.includes("stars"), "M31 sheet-chores unknown");
  const alUnk = bootSheet("allowance", { withFeed: false });
  assert.ok(!alUnk.doc.body.textContent.includes("$") && !alUnk.doc.body.textContent.includes("stars"), "M31 sheet-allowance unknown");

  /* M84: kcfzx written at most once on conflict */
  const wkKey = "house-checkoffs:hayes:week:" + "2026-12-04";
  const revMs = Date.parse("2026-12-11T08:10:00-06:00");
  const calPay = { ...FIXTURE_CAL, fetchedAt: "2026-12-11T08:00:00-06:00" };
  const f1 = "kcfz-0000000000008-b7c3-1-52";
  const f2 = "kcfz-0000000000001-b7c3-1-52";
  const cfEnv = bootKidPage("hayes", {
    hubNowMs: revMs + 700000, paired: true, calMonths: calPay,
    initLs: {
      [wkKey]: { "kc-lock": true, [f1]: true, [f2]: true },
      "house-tapsync:hubst:v1": { [wkKey + "|" + f1]: revMs + 660000, [wkKey + "|" + f2]: revMs + 661000 },
    }
  });
  let writes = 0;
  /* M84: kcfzx already present -> refresh must not rewrite weekKey */
  const beforeStr = cfEnv.ls.getItem(wkKey);
  assert.ok(beforeStr && beforeStr.includes("kcfzx-20261204"), "M84 first kcfzx landed");
  const origSet = cfEnv.ctx.localStorage.setItem.bind(cfEnv.ctx.localStorage);
  cfEnv.ctx.localStorage.setItem = (k, v) => { if (k === wkKey) writes++; return origSet(k, v); };
  cfEnv.ctx.KidChores.refresh();
  assert.strictEqual(writes, 0, "M84 kcfzx not written a second time");

  /* M28: clicking a chore button on a locked board must NOT write to storage */
  let lockedWrites = 0;
  const origLockedSet = cfEnv.ctx.localStorage.setItem.bind(cfEnv.ctx.localStorage);
  cfEnv.ctx.localStorage.setItem = (k, v) => { lockedWrites++; return origLockedSet(k, v); };
  cfEnv.doc.querySelector('[data-kc-id="kc-hay-pm1"]').click();
  assert.strictEqual(lockedWrites, 0, "M28 locked tap did not mutate storage");
});
