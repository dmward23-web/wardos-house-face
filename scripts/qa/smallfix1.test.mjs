// SMALLFIX1 · static checks (no browser): Ainsley tutoring on every Thursday (Dan, 10:02 AM CT Dec 30 2026),
// cancelled tutoring rows dropped (TUTORFEED1 r2 follow-up), the static kid crawler, and the January contrast decoder.
import { assertSealed } from "./temp-home.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const require = createRequire(import.meta.url);
assertSealed();

/* ---- item 6: away rule skips only Ainsley's tutoring ---- */
function loadAway(file) {
  const src = fs.readFileSync(file, "utf8");
  const mod = { exports: {} };
  new Function("module", "exports", "globalThis", src)(mod, mod.exports, {});
  return mod.exports;
}
const AWAY = process.env.SMALLFIX1_AWAY || path.join(ROOT, "away-filter.js");
// January 2027: Dan's weeks Jan 3-10 and Jan 17-24 (withDan true); mom's weeks Jan 10-17 and Jan 24-31 (withDan false).
function jan2027() {
  const days = {};
  for (let d = 1; d <= 31; d++) {
    const iso = "2027-01-" + String(d).padStart(2, "0");
    const dan = (d >= 3 && d <= 9) || (d >= 17 && d <= 23);
    days[iso] = { withDan: dan, items: [] };
  }
  days["2027-01-02"] = { withDan: false, items: [] };
  days["2027-01-10"] = { withDan: false, items: [] };
  const tutor = (t) => ({ c: "ain", l: "Ainsley \u00b7 Tutor tutoring \u00b7 " + t });
  days["2027-01-07"].items.push(tutor("4:00"));
  days["2027-01-14"].items.push(tutor("4:00"), { c: "ain", l: "Ainsley \u00b7 Piano \u00b7 5:00" });
  days["2027-01-21"].items.push(tutor("4:00"));
  days["2027-01-28"].items.push(tutor("4:00"), { c: "hay", l: "Hayes \u00b7 Swim \u00b7 4:00" }, { c: "har", l: "Harris \u00b7 Futsal \u00b7 6:00" });
  return { changeMin: 900, days };
}
const labels = (j, iso) => (j.days[iso].items || []).map((i) => i.l);

test("away: Ainsley's tutoring stays on Thu Jan 14 and Thu Jan 28 (mom's weeks)", () => {
  const A = loadAway(AWAY);
  const j = A.filterCalMonths(jan2027());
  assert.ok(labels(j, "2027-01-14").some((l) => /tutoring/i.test(l)), "Jan 14 tutoring hidden: " + JSON.stringify(labels(j, "2027-01-14")));
  assert.ok(labels(j, "2027-01-28").some((l) => /tutoring/i.test(l)), "Jan 28 tutoring hidden: " + JSON.stringify(labels(j, "2027-01-28")));
  assert.ok(labels(j, "2027-01-07").some((l) => /tutoring/i.test(l)), "Jan 7 tutoring hidden");
  assert.ok(labels(j, "2027-01-21").some((l) => /tutoring/i.test(l)), "Jan 21 tutoring hidden");
});

test("away control: other kid rows on those away Thursdays are still filtered", () => {
  const A = loadAway(AWAY);
  const j = A.filterCalMonths(jan2027());
  assert.ok(!labels(j, "2027-01-14").some((l) => /Piano/.test(l)), "Jan 14 piano not filtered: " + JSON.stringify(labels(j, "2027-01-14")));
  assert.ok(!labels(j, "2027-01-28").some((l) => /Swim|Futsal/.test(l)), "Jan 28 kid rows not filtered: " + JSON.stringify(labels(j, "2027-01-28")));
  assert.equal(A.keepItem({ c: "ain", l: "Ainsley \u00b7 Piano \u00b7 5:00", _day: "2027-01-14", when: "" }, Date.parse("2027-01-14T12:00:00-06:00")), false);
  assert.equal(A.keepItem({ c: "hay", l: "Hayes \u00b7 Tutor tutoring \u00b7 4:00", _day: "2027-01-28", when: "" }, Date.parse("2027-01-28T12:00:00-06:00")), false, "only Ainsley's tutoring is skipped");
});

/* ---- item 2: cancelled tutoring rows ---- */
const NOTES = "Weekly math tutoring. Sessions are at the middle school.";
let n = 0;
const ev = (summary, date, description = "", status = "confirmed") => ({ id: "sf" + (n += 1), summary, description, status, start: { dateTime: date + "T16:00:00-06:00" }, end: { dateTime: date + "T17:00:00-06:00" } });
function build(events) {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), "sf1-"));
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
test("feed: a confirmed tutoring row whose notes say cancelled or canceled is dropped", () => {
  const rows = build([
    ev("Ainsley \u2014 Tutor tutoring", "2027-01-07", NOTES),
    ev("Ainsley \u2014 Tutor tutoring", "2027-01-14", NOTES + " Cancelled this week."),
    ev("Ainsley \u2014 Tutor tutoring", "2027-01-21", NOTES),
    ev("Ainsley \u2014 Tutor tutoring", "2027-01-28", "Canceled - holiday."),
  ]);
  const tut = rows.filter((r) => /tutoring/i.test(r.l)).map((r) => r.d);
  assert.deepEqual(tut, ["2027-01-07", "2027-01-21"], JSON.stringify(rows));
});

/* ---- item 4: static crawler ---- */
test("crawler: janroll1.js no longer reads as a kid link to wall.html, and a real link is still found", () => {
  const js = fs.readFileSync(path.join(ROOT, "janroll1/janroll1.js"), "utf8");
  const re = /["'`]((?:\.\.?\/)?[a-z0-9\/-]*[a-z0-9-]+\.html)(?:[?#][^"'`]*)?["'`]/g;
  const hits = [...js.matchAll(re)].map((m) => m[1]);
  assert.ok(!hits.includes("wall.html"), "janroll1.js still carries a quoted wall.html: " + hits.join(","));
  const planted = 'location.href = "wall.html";';
  assert.deepEqual([...planted.matchAll(re)].map((m) => m[1]), ["wall.html"], "control: a real quoted link is still extracted");
  const kid = fs.readFileSync(path.join(ROOT, "kid-hayes.html"), "utf8");
  assert.match(kid, /janroll1\/janroll1\.js/, "kid board loads janroll1.js");
});

/* ---- item 2: Dad seat as-of cue (source check; the browser proof is still owed) ---- */
test("Dad seat: a never-arrived calendar adds an as-of cue outside [data-ds-next] and keeps the next-boot text", () => {
  const s = fs.readFileSync(path.join(ROOT, "dad-seat.js"), "utf8");
  assert.match(s, /function neverArrivedCue\(\)/);
  assert.match(s, /neverArrivedCue\(\); \/\* r5: keep "Reading your calendar"/);
  assert.match(s, /Reading your calendar/);
  const fn = s.slice(s.indexOf("function neverArrivedCue"), s.indexOf("function clearNeverCue"));
  assert.doesNotMatch(fn, /data-ds-next/, "cue must sit outside [data-ds-next]");
  assert.match(fn, /data-ds-foot/, "cue is placed beside the foot row");
  assert.match(fn, /Hub offline/);
});

/* ---- item 3: IL-195 ---- */
test("IL-195: queuePhase records preparedBeforeMidnight when the night phase becomes ready before T0", () => {
  const s = fs.readFileSync(path.join(ROOT, "janroll1/janroll1.js"), "utf8");
  const a = s.indexOf("function queuePhase");
  const b = s.indexOf("function runPrep()", a);
  const q = s.slice(a, b);
  assert.match(q, /prep\.phaseDone\[p\] = "ready";\s*\/\* IL-195[\s\S]*?if \(p === "night" && nowMs\(\) < T0\) prep\.preparedBeforeMidnight = true;/);
});

test("Dad seat as-of cue is scoped to a reachable hub (HOLD1 wins)", () => {
  const s = fs.readFileSync(path.join(ROOT, "dad-seat.js"), "utf8");
  assert.match(s, /function hubReachable\(\)/);
  const fn = s.slice(s.indexOf("function neverArrivedCue"), s.indexOf("function clearNeverCue"));
  assert.match(fn, /if \(!hubReachable\(\)\) \{ clearNeverCue\(\); return; \}/, "cue is suppressed unless the hub answered live");
  const hr = s.slice(s.indexOf("function hubReachable"), s.indexOf("function neverArrivedCue"));
  assert.match(hr, /status === "live"/);
  assert.match(hr, /data-pf-dropped/);
  assert.match(hr, /data-pf-revoked/);
  assert.match(s, /clearNeverCue\(\);\n\s*blankSeat\(\);/, "a drop clears the cue");
});
