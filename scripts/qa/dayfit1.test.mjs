/* DAYFIT1 (0015, Dec 5) · Atlas 7:08 AM, Dan "Fix this shit too": on the paired wall the hub Day card showed "1:0", a
   title cut mid-word ("Hayes basketball · Nir"), six round layout chips eating half the card and a TMR header with no
   rows over "+2 more". Real browser, paired-hub fixture with neutral titles (scripts/qa/dayfit1.py) at 1920x1080,
   1080x1920, 1180x820 and 440x932, default and classic look. The card must show the full time and full title (wrap,
   never clip), one compact >=64x64 24px layout pill that cycles all six layouts, no bare TMR header, and never cover
   Family or Kids text.
   Can fail: on main 4b9c4909 (house-board-strip.js before DAYFIT1) the time and title clip and six chips show. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
const LONG = "Team basketball · Northside Recreation Center gym";
const KEYS = ["1920x1080", "1920x1080-classic", "1080x1920", "1080x1920-classic", "1180x820", "1180x820-classic", "440x932", "440x932-classic"];
let data = null;
function load() {
  if (data) return data;
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/dayfit1.py")], { encoding: "utf8", timeout: 280000, maxBuffer: 1 << 22 });
  assert.equal(p.status, 0, "dayfit1.py exit " + p.status + " " + String(p.stderr).slice(-600));
  data = JSON.parse(p.stdout.trim().split("\n").pop());
  return data;
}
test("DAYFIT1 · Day card: full time and full title, nothing clipped, at every size and look", { ...SKIP, timeout: 300000 }, () => {
  const d = load();
  for (const k of KEYS) {
    const o = d[k];
    assert.ok(o && !o.missing, k + ": no Day card");
    assert.deepEqual(o.errors, [], k + ": page errors");
    assert.deepEqual(o.clips, [], k + ": clipped time or title");
    assert.deepEqual(o.outside, [], k + ": time or title runs outside the card");
    assert.ok(o.times.includes("1:05p"), k + ": full time missing " + JSON.stringify(o.times));
    for (const t of o.times) assert.match(t, /^\d{1,2}:\d{2}\s?[ap]/, k + ": time cut " + t);
    assert.ok(o.whats.includes(LONG), k + ": full title missing " + JSON.stringify(o.whats));
    assert.equal(o.bareTmr, 0, k + ": TMR header shown with no rows under it");
  }
});
test("DAYFIT1 · Day card: one compact layout pill (>=64x64, 24px, tappable) and Family/Kids never covered", { ...SKIP, timeout: 300000 }, () => {
  const d = load();
  for (const k of KEYS) {
    const o = d[k];
    assert.deepEqual(o.chipNames.slice().sort(), ["Day", "List", "Peek", "Radar", "Rail", "Who"], k + ": the switch still carries all six layouts");
    assert.equal(o.shown.length, 1, k + ": one visible layout pill, not " + o.shown.length + " " + JSON.stringify(o.shown));
    const c = o.shown[0];
    assert.ok(c.w >= 63.5 && c.h >= 63.5 && c.fs >= 24, k + ": pill under the touch law " + JSON.stringify(c));
    assert.equal(c.hit, true, k + ": pill centre is covered");
    assert.equal(c.inCard, true, k + ": pill outside the card");
    assert.ok(o.checked > 0, k + ": no Family/Kids text measured (vacuous)");
    assert.deepEqual(o.covers, [], k + ": the Day card covers Family/Kids text");
  }
});
test("DAYFIT1 · a tap on the pill cycles all six layouts and comes back to Day", { ...SKIP, timeout: 300000 }, () => {
  const d = load();
  assert.deepEqual(d["1920x1080"].cycle, ["Day", "Rail", "Who", "Peek", "Radar", "List", "Day"]);
});
