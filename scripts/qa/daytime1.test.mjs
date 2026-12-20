/* DAYTIME1 P1m · Alfred WALLLOOK1 r5 gate #4, cut onto main alone (Atlas 12:25 PM Dec 8 2026: P1's CSS fix ships by itself today).
   A hub Day card row with a long title keeps its whole time ("10:00 AM" since IL-016, Round 1A): every glyph of the time sits inside its own box and its row,
   on one line, never clipped to "10:". Red: a copied tree with the time rule taken out.
   Neutral fixtures only (Qz* titles). A missing browser or python is a FAIL, never a skip. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FX = path.join(ROOT, "scripts/qa/fixtures/private");
const MON = "2026-12-07T08:00:00-06:00";   /* Monday 08:00, the TILECUE1 Day card time: the card shows the rest of Monday */
const RULE = "html:not(#hf-wall-off) body .lb-day-t { flex: 0 0 auto !important; min-width: max-content !important; white-space: nowrap !important; }";

function tmp700(prefix) {
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), prefix));
  fs.chmodSync(d, 0o700);
  return d;
}
function feedsDir() {
  const dir = tmp700("daytime1-");
  const kw = JSON.parse(fs.readFileSync(path.join(FX, "kids-week.synthetic.json"), "utf8"));
  kw.asOfIso = MON; kw.refreshedAt = new Date(Date.now() - 5 * 60 * 1000).toISOString();   /* IL-037 · cache stamps age on the real clock (wallfix1_replay.py also restamps at serve) */
  fs.writeFileSync(path.join(dir, "kids-week.json"), JSON.stringify(kw));
  const cal = JSON.parse(fs.readFileSync(path.join(FX, "cal-live.synthetic.json"), "utf8"));
  const ev = (id, s, e, t) => ({ id, summary: t, start: s, end: e, location: "Northside", busy: false, allDay: false });
  cal.fetchedAt = new Date(Date.now() - 60000).toISOString();   /* main ages cal-live on the real clock, not the ?now= page clock (the r4 clock fix rides r5), so the feed is stamped fresh in real time */ cal.asOfIso = "2026-12-07"; cal.windowStart = "2026-12-05"; cal.windowEnd = "2026-12-20";
  cal.upcomingLeaves = [
    ev("qa2", "2026-12-07T10:00:00-06:00", "2026-12-07T10:30:00-06:00", "Qzv northside team photos and practice with the whole Qzala group"),   /* longer than its row */
    ev("qa3", "2026-12-07T13:30:00-06:00", "2026-12-07T14:00:00-06:00", "Qzgym stop"),
    ev("qa4", "2026-12-07T18:30:00-06:00", "2026-12-07T19:00:00-06:00", "Qzala dinner"),
  ];
  if (cal.nextLeave) cal.nextLeave = null;
  fs.writeFileSync(path.join(dir, "cal-live.json"), JSON.stringify(cal));
  const months = JSON.parse(fs.readFileSync(path.join(FX, "cal-months.synthetic.json"), "utf8"));
  for (let d = 1; d <= 20; d++) { const k = "2026-12-" + String(d).padStart(2, "0"); months.days[k] = Object.assign({}, months.days[k] || {}, { withDan: true }); }
  fs.writeFileSync(path.join(dir, "cal-months.json"), JSON.stringify(months));
  fs.writeFileSync(path.join(dir, "cues.json"), JSON.stringify(["Qzv northside"]));
  return dir;
}
function replay(root) {
  const dir = feedsDir();
  try {
    const args = [path.join(root, "scripts/qa/wallfix1_replay.py"), "--feeds", dir, "--cues", path.join(dir, "cues.json"), "--pages", "sheet-index.html", "--out", path.join(dir, "out.json"), "--now", MON];
    execFileSync("python3", args, { stdio: "pipe", timeout: 240000 });
    const r = JSON.parse(fs.readFileSync(path.join(dir, "out.json"), "utf8"));
    const x = r[MON] && r[MON]["sheet-index.html"];
    assert.ok(x && !x.error, "hub rendered" + (x && x.error ? " " + x.error : ""));
    return x;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
function mutTree(file, from, to) {
  const dst = tmp700("daytime1m-");
  const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8" }).split("\n")
    .filter((f) => f && !/^(wt-[^/]*|node_modules)\//.test(f));
  for (const f of files) {
    const s = path.join(ROOT, f);
    if (!fs.existsSync(s) || !fs.statSync(s).isFile()) continue;
    fs.mkdirSync(path.dirname(path.join(dst, f)), { recursive: true });
    fs.copyFileSync(s, path.join(dst, f));
  }
  const p = path.join(dst, file), src = fs.readFileSync(p, "utf8");
  assert.equal(src.split(from).length, 2, "mutant anchor found once in " + file);
  fs.writeFileSync(p, src.replace(from, to));
  return dst;
}

test("DAYTIME1 P1m: a long Day card title keeps its whole 10:00 AM time; the time-rule mutant goes red", () => {
  const x = replay(ROOT);
  const t = (x.dayTimes || []).find((d) => /^10:/.test(d.text));
  assert.ok(t, "the 10:00 row paints on the Day card " + JSON.stringify([x.dayTimes, x.dayParts]));
  assert.equal(t.text, "10:00 AM", "the full time label (IL-016 · Round 1B: was 10:00a)");
  /* main fits a Day card title to one line, so the long title squeezes the time chip there (on the r5 stack it wraps instead); the case under test is the squeeze either way */
  assert.ok(t.inside && !t.clip && t.n === 1, "every glyph of the time sits inside its box and row, one line, no clip");
  for (const d of x.dayTimes) assert.ok(/^(?:\d{1,2}:\d{2} (?:AM|PM)|All day|Day)$/.test(d.text) && d.inside && !d.clip, "every Day card time whole: " + d.text);
  const c = mutTree("sheet-index.html", RULE, "/* mutant */");
  try {
    const m = replay(c);
    const mt = (m.dayTimes || []).find((d) => /^10/.test(d.text));
    assert.ok(!mt || mt.text !== "10:00 AM" || !mt.inside || mt.clip || mt.n > 1, "the time-rule mutant goes red " + JSON.stringify(mt || null));
  } finally { fs.rmSync(c, { recursive: true, force: true }); }
});
