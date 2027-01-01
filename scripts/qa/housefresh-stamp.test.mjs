/* House-fresh stamp reload. node --test scripts/qa/housefresh-stamp.test.mjs
   The wall and phones pick up an install when the served file carries a ?v= stamp the current DOM does not have.
   A real new build must reload exactly once. Unchanged stamps must never reload.
   The mutant disables that stamp reload and must go RED.
   Real house-fresh.js, faked clock, no browser. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = fs.readFileSync(path.join(ROOT, "house-fresh.js"), "utf8");

function page(src, domStamps, servedStamps) {
  const clock = { t: Date.parse("2026-12-31T18:00:00Z") }; /* noon CT, same Chicago day */
  class FakeDate extends Date {
    constructor(...a) { if (a.length === 0) super(clock.t); else super(...a); }
    static now() { return clock.t; }
  }
  const timers = [];
  const replaced = [];
  const ss = {};
  const els = domStamps.map((v) => ({
    getAttribute(name) {
      if (name === "src" || name === "href") return "app.js?v=" + v;
      return null;
    },
  }));
  const served = servedStamps.map((v) => '<script src="app.js?v=' + v + '"></script>').join("");
  const ctx = vm.createContext({
    Intl, Date: FakeDate, console,
    fetch: () => Promise.resolve({ ok: true, text: async () => served, json: async () => ({}) }),
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    setInterval: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout() {},
    sessionStorage: { getItem: (k) => (k in ss ? ss[k] : null), setItem: (k, v) => { ss[k] = String(v); } },
    location: { pathname: "/wall.html", search: "", hash: "", replace: (u) => replaced.push(u) },
    document: {
      readyState: "complete",
      hidden: false,
      addEventListener() {},
      querySelector: () => null,
      querySelectorAll: () => els,
    },
  });
  ctx.window = ctx;
  ctx.window.addEventListener = () => {};
  vm.runInContext(src, ctx, { filename: "house-fresh.js" });
  async function tick(ms) {
    clock.t += ms;
    const due = timers.splice(0, timers.length);
    for (const fn of due) fn();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  }
  return { tick, replaced, els };
}

test("a served file with a stamp the current DOM does not have reloads exactly once", async () => {
  const p = page(SRC, ["OLD1"], ["OLD1", "NEWBUILD"]);
  await p.tick(1500);
  assert.equal(p.replaced.length, 1, "new build reloads once");
  assert.match(p.replaced[0], /^\/wall\.html\?fresh=\d+$/);
  p.els.push({ getAttribute: (name) => (name === "src" || name === "href" ? "app.js?v=NEWBUILD" : null) });
  await p.tick(60 * 1000);
  await p.tick(60 * 1000);
  assert.equal(p.replaced.length, 1, "no second reload after the new build is in the DOM");
});

test("unchanged stamps never reload", async () => {
  const p = page(SRC, ["OLD1", "OLD2"], ["OLD1", "OLD2"]);
  await p.tick(1500);
  await p.tick(60 * 1000);
  await p.tick(5 * 60 * 1000);
  assert.equal(p.replaced.length, 0, "unchanged stamps stay put");
});

test("mutant: stamp reload disabled goes RED", async () => {
  const anchor = "if (newer) reloadFresh();";
  assert.equal(SRC.split(anchor).length - 1, 1, "stamp reload call present once");
  const mutant = SRC.replace(anchor, "if (false) reloadFresh();");
  const p = page(mutant, ["OLD1"], ["OLD1", "NEWBUILD"]);
  await p.tick(1500);
  assert.equal(p.replaced.length, 0, "mutant does not reload for a new build");
  assert.notEqual(p.replaced.length, 1, "mutant is RED against the positive check");
});
