// TUTORFIX1: Ainsley's weekly tutoring stays on Month (feed builder and Month page); nothing else gets in through the exception.
// Synthetic rows only. Self-contained: its own HOME and private folder.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const THURSDAYS = ["2027-01-07", "2027-01-14", "2027-01-21", "2027-01-28", "2027-02-04", "2027-02-11", "2027-02-18", "2027-02-25"];
const NOTES = "Weekly math tutoring. Sessions are at the middle school. No drop for this session on a school day.";
let n = 0;
const ev = (summary, date, description = "") => ({ id: "e" + (n += 1), summary, description, start: { dateTime: date + "T16:00:00-06:00" }, end: { dateTime: date + "T17:00:00-06:00" } });

function build(events) {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), "tf1-"));
  const home = path.join(t, "home"), priv = path.join(t, "priv");
  fs.mkdirSync(path.join(home, ".config", "wardos"), { recursive: true });
  fs.mkdirSync(priv, { mode: 0o700 });
  fs.writeFileSync(path.join(home, ".config", "wardos", "privacy-scrub.tsv"), "# none\n");
  fs.writeFileSync(path.join(home, ".config", "wardos", "private-names.tsv"), "coparent\tZzcoparent\npartner\tZzpartner\n");
  fs.writeFileSync(path.join(priv, "kid-title-vocab.txt"), "paula\nstudy\ncall\nabout\n", { mode: 0o600 });
  fs.writeFileSync(path.join(t, "in.json"), JSON.stringify({ events }));
  const r = spawnSync("python3", ["-B", path.join(ROOT, "scripts/cal-months.py"), path.join(t, "out.json"), path.join(t, "in.json")],
    { encoding: "utf8", env: { ...process.env, HOME: home, WARDOS_PRIVATE_DIR: priv, PYTHONDONTWRITEBYTECODE: "1" } });
  assert.equal(r.status, 0, r.stderr);
  const days = JSON.parse(fs.readFileSync(path.join(t, "out.json"), "utf8")).days;
  fs.rmSync(t, { recursive: true, force: true });
  return Object.entries(days).flatMap(([d, v]) => (v.items || []).map((i) => ({ d, ...i })));
}

test("feed: all 8 January and February Thursdays keep the tutoring row", () => {
  const rows = build(THURSDAYS.map((d) => ev("Ainsley \u2014 Tutor tutoring", d, NOTES)));
  assert.deepEqual(rows.filter((r) => /tutoring/.test(r.l) && r.c === "ain").map((r) => r.d), THURSDAYS);
});

const OTHERS = ["Dad \u2014 Tutor tutoring", "Dad: call about Ainsley study session", "Ainsley study session", "Dad errand run", "Dad flies to Nashville",
  "Call to confirm pickups \u00b7 UPS Store + Zzcanary Engravers", "Zzcanary: last full day to book Zzcanary House", "Zzcanary House refund cutoff",
  "Ainsley surprise tutoring", "Hayes \u2014 Tutor tutoring"];
test("feed: the exception admits no other row", () => {
  const rows = build(OTHERS.map((s, i) => ev(s, THURSDAYS[i % 8], NOTES)));
  assert.deepEqual(rows.map((r) => r.d + " " + r.l), []);
});

test("feed: a therapy title stays the fixed neutral appointment label", () => {
  const rows = build([ev("Ainsley therapy tutoring", THURSDAYS[0], NOTES)]);
  assert.ok(rows.every((r) => !/therap|tutor/i.test(r.l)), JSON.stringify(rows));
});

/* the Month page's own label step, cut from month.html and run against the page laws */
function glass() {
  const html = fs.readFileSync(path.join(ROOT, "month.html"), "utf8");
  const a = html.indexOf("  function plainWords("), b = html.indexOf("  function ownerRow(");
  assert.ok(a > 0 && b > a, "plainWords not found");
  const ctx = { Intl, Date, decodeURIComponent, WeakSet, document: { readyState: "complete", write() {}, documentElement: { getAttribute() { return null; }, setAttribute() {} } } };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "house-face-law.js"), "utf8"), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "house-event-display.js"), "utf8"), ctx);
  vm.runInContext("function cleanCal(s){return String(s==null?'':s)} function faceDash(s){return s}\n" + html.slice(a, b), ctx);
  return (l, c) => ctx.plainWords(l, { c, l });
}
test("Month page: the tutoring row paints as a short chip with its time", () => {
  const g = glass();
  assert.equal(g("Ainsley \u00b7 Tutor tutoring \u00b7 4:00", "ain"), "Tutoring \u00b7 4:00");
});
test("Month page: no other appointment-style row gets through", () => {
  const g = glass();
  for (const [l, c] of [["Ainsley study session \u00b7 4:00", "ain"], ["Dad \u00b7 Tutor tutoring \u00b7 4:00", "dan"], ["Hayes \u00b7 Tutor tutoring \u00b7 4:00", "hay"],
    ["Ainsley \u00b7 therapy tutoring \u00b7 4:00", "ain"], ["Ainsley \u00b7 doctor \u00b7 4:00", "ain"], ["Ainsley \u00b7 Tutor tutoring \u00b7 4:00", "shr"]]) assert.equal(g(l, c), "", l);
});
