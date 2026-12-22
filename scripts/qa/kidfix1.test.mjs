import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(import.meta.url);
const L = require(path.join(ROOT, "kid-chore-law.js"));
const B = require(path.join(ROOT, "kid-bank.js"));
require(path.join(ROOT, "house-face-law.js"));
require(path.join(ROOT, "house-event-display.js"));
const FL = globalThis.HouseFaceLaw;

const NOW = "2026-12-22T08:33:00-06:00";
function withNow(iso, fn) {
  const real = globalThis.LHClock;
  globalThis.LHClock = { now: () => new Date(iso), ms: () => Date.parse(iso) };
  try { return fn(); } finally { globalThis.LHClock = real; }
}
const feed = (extra) => Object.assign({
  asOfIso: "2026-12-22", refreshedAt: "2026-12-22T08:06:55-06:00",
  kids: { hayes: { id: "hayes", name: "Hayes",
    school: [{ when: "Mon 21 \u00b7 All day", what: "No School", tone: "act", hint: "" }],
    week: [{ when: "Mon 21 \u00b7 All day", what: "No School" }],
    today: [{ kind: "note", when: "Today", what: "Nothing else on the calendar today" }] } }
}, extra);

const rows = (d) => d.kids.hayes.school.map((r) => [r.when, r.dow || ""]);
test("multi-day all-day row from yesterday still running reads today (fresh feed)", () => {
  const input = feed();
  const d = withNow(NOW, () => FL.cleanFeed("kids-week", input));
  assert.equal(d.kids.hayes.school.length, 1);
  assert.equal(d.kids.hayes.school[0].when, "All day");
  assert.notEqual(d.kids.hayes.school[0].dow, "Mon");
  assert.equal(input.kids.hayes.school[0].when, "Mon 21 \u00b7 All day", "input (the cached raw feed) is not mutated");
});
test("held, stale or unstamped feed keeps the printed day", () => {
  for (const x of [{ refreshedAt: "2026-12-21T20:00:00-06:00" }, { pfHeldFrom: "2026-12-21" }, { refreshedAt: undefined }, { refreshedAt: "2026-12-22T00:03:00-06:00" }]) {
    const d = withNow(NOW, () => FL.cleanFeed("kids-week", feed(x)));
    assert.equal(d.kids.hayes.school[0].dow, "Mon", JSON.stringify(x));
  }
});
test("a later day all-day row keeps its day", () => {
  const f = feed();
  f.kids.hayes.school = [{ when: "Wed 23 \u00b7 All day", what: "No School" }];
  const d = withNow(NOW, () => FL.cleanFeed("kids-week", f));
  assert.equal(d.kids.hayes.school[0].dow, "Wed", JSON.stringify(rows(d)));
});

const at = (iso) => Date.parse(iso);
const pd = (week, payday) => ({ weekStartIso: week, revealCT: { date: payday, min: 540 }, revealAt: at(payday + "T09:00:00-06:00") });
const opts = (extra) => Object.assign({ keys: {}, hubst: {}, paired: true, pulled: true, hubNow: at(NOW), paydays: [pd("2026-12-04", "2026-12-11"), pd("2026-12-18", "2026-12-25")] }, extra);

test("weeks before OPEN_WEEK never make the balance unknown; opening balance 0", () => {
  assert.equal(L.OPEN_WEEK, "2026-12-18");
  const r = B.reduceBalance("hayes", opts());
  assert.deepEqual([r.status, r.balanceCents], ["known", 0]);
  const locked = B.reduceBalance("hayes", opts({ keys: { [L.weekKey("hayes", "2026-12-04")]: { "kc-lock": true } } }));
  assert.equal(locked.status, "known", "a stray pre-launch kc-lock is ignored too");
});
test("cap-60 still bites on the first real week", () => {
  const r = B.reduceBalance("hayes", opts({ hubNow: at("2026-12-25T10:00:00-06:00") }));
  assert.deepEqual([r.status, r.reason, r.balanceCents], ["unknown", "cap-60", null]);
});
test("unpaired stays without a number", () => {
  const r = B.reduceBalance("hayes", opts({ paired: false, pulled: false, hubNow: null, keys: { [L.weekKey("hayes", "2026-12-18")]: { "kc-lock": true } } }));
  assert.deepEqual([r.status, r.balanceCents], ["unknown", null]);
});
test("KidChores.paydays floors at OPEN_WEEK and the CSS carries the three wall rules", () => {
  assert.match(fs.readFileSync(path.join(ROOT, "kid-chores.js"), "utf8"), /g\.KID_CASH_OPEN_WEEK \|\| L\.OPEN_WEEK/);
  const css = fs.readFileSync(path.join(ROOT, "kids-boards-3layer.css"), "utf8");
  assert.match(css, /\.kb3-board \.kc-stars,/);
  assert.match(css, /\.kw-hud \.kw-id \{ visibility: hidden !important; \}/);
  assert.match(css, /\.kw-stage \.kw-light \{/);
});
