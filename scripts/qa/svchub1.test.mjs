/* SVCHUB1 · Alfred WALLLOOK1 r4 gate, finding 1 (P0, pre-existing on main): services wording painted on a hub strip because
   hub-compose soonest() ran no services check (rowsOf pushes each list's hottest row). Atlas call Dec 8 2026 4:46 AM: ship the
   minimal re-apply as a standalone hotfix ahead of WALLLOOK1 r5.
   Fixture: Alfred's path is an all-day kids-week row in a list's hottest slot. Every services form he named (the bare initials,
   dotted, plural, pulled-out, pushed-in, fullwidth) rides that slot. The rows ride Dad's list, never a kid's, under the standing law
   that a kid name is never paired with a services word in a fixture; soonest() runs the same code for every tile.
   Pass: 0 services on every shared page (the independent checker, scripts/qa/svc-indep-check.js), each form alone and all
   together; Dad's tile is at his 8:10 drop or paints a cut title. Red: the copied tree with the check and the cut removed paints the
   all-day row and the checker counts it. A missing browser or python is a FAIL, never a skip. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FX = path.join(ROOT, "scripts/qa/fixtures/private");
const MON = "2026-12-07T08:00:00-06:00";
const SHARED = ["sheet-index.html", "sheet-dan.html", "sheet-today.html", "month.html"];
const fw = (s) => [...s].map((c) => /[A-Za-z]/.test(c) ? String.fromCharCode(c.charCodeAt(0) + 0xfee0) : c).join("");
const FORMS = ["Qzv IEP night at the qzgym", "Qzv I.E.P. night", "Qzv IEPs night", "Qzv pullouts night", "Qzv push-in night", "Qzv " + fw("IEP") + " night"];
const allDay = (t) => ({ when: "Mon \u00b7 All day", what: t, startIso: "2026-12-07T00:00:00-06:00", endIso: "2026-12-08T00:00:00-06:00", allDay: true, badges: [] });
const DROP = { when: "Mon \u00b7 8:10", what: "Qzcl drop", startIso: "2026-12-07T08:10:00-06:00", endIso: "2026-12-07T08:40:00-06:00", badges: [] };

function feedsDir(forms, opts = {}) {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "svchub1-"));
  fs.chmodSync(dir, 0o700);
  const kw = JSON.parse(fs.readFileSync(path.join(FX, "kids-week.synthetic.json"), "utf8"));
  kw.asOfIso = MON; kw.refreshedAt = new Date(Date.now() - 5 * 60 * 1000).toISOString();   /* IL-037 · cache stamps age on the real clock (wallfix1_replay.py also restamps at serve) */
  assert.ok(kw.kids.dan, "Dad's list in the fixture");
  const k = kw.kids.dan;
  for (const l of ["today", "upcoming", "school", "sports", "week", "appointments"]) if (Array.isArray(k[l])) k[l] = [];
  k.upcoming = forms.slice(1).map(allDay).concat(opts.noDrop ? [] : [DROP]);
  k.hottest = allDay(forms[0]);
  fs.writeFileSync(path.join(dir, "kids-week.json"), JSON.stringify(kw));
  const cal = JSON.parse(fs.readFileSync(path.join(FX, "cal-live.synthetic.json"), "utf8"));
  cal.fetchedAt = new Date(Date.now() - 5 * 60 * 1000).toISOString();   /* IL-037 · cache stamps age on the real clock (wallfix1_replay.py also restamps at serve) */ cal.asOfIso = "2026-12-07"; cal.windowStart = "2026-12-05"; cal.windowEnd = "2026-12-20";
  cal.upcomingLeaves = [];
  if (cal.nextLeave) cal.nextLeave = null;
  fs.writeFileSync(path.join(dir, "cal-live.json"), JSON.stringify(cal));
  const months = JSON.parse(fs.readFileSync(path.join(FX, "cal-months.synthetic.json"), "utf8"));
  for (let d = 1; d <= 20; d++) { const key = "2026-12-" + String(d).padStart(2, "0"); months.days[key] = Object.assign({}, months.days[key] || {}, { withDan: true }); }
  fs.writeFileSync(path.join(dir, "cal-months.json"), JSON.stringify(months));
  fs.writeFileSync(path.join(dir, "cues.json"), JSON.stringify(["Qzcl drop"]));
  return dir;
}
function replay(dir, pages, root) {
  const out = path.join(dir, "out-" + Math.random().toString(36).slice(2, 8) + ".json");
  execFileSync("python3", [path.join(root || ROOT, "scripts/qa/wallfix1_replay.py"), "--feeds", dir, "--cues", path.join(dir, "cues.json"),
    "--pages", pages.join(","), "--out", out, "--now", MON], { stdio: "pipe", timeout: 600000 });
  const r = JSON.parse(fs.readFileSync(out, "utf8"));
  return (pg) => { const x = r[MON] && r[MON][pg]; assert.ok(x && !x.error, pg + " rendered" + (x && x.error ? " " + x.error : "")); return x; };
}
/* the served tree copied into a 700 temp dir with one file patched; the copied probe serves the tree it sits in */
function mutTree(file, edits) {
  const dst = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "svchub1m-"));
  fs.chmodSync(dst, 0o700);
  const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8" }).split("\n")
    .filter((f) => f && !/^(wt-[^/]*|node_modules)\//.test(f));
  for (const f of files) {
    const s = path.join(ROOT, f);
    if (!fs.existsSync(s) || !fs.statSync(s).isFile()) continue;
    fs.mkdirSync(path.dirname(path.join(dst, f)), { recursive: true });
    fs.copyFileSync(s, path.join(dst, f));
  }
  const p = path.join(dst, file);
  let src = fs.readFileSync(p, "utf8");
  for (const [from, to] of edits) { assert.equal(src.split(from).length, 2, "mutant anchor found once in " + file); src = src.replace(from, to); }
  fs.writeFileSync(p, src);
  return dst;
}
const dadTime = (x) => String((x.rosterTimes || {}).dan || "");

test("SVCHUB1: services forms on a hottest all-day row never paint on a hub strip; svc 0 on every shared page; the check-removed mutant goes red", () => {
  let dir = "", mt = "";
  try {
    dir = feedsDir(FORMS);
    const r = replay(dir, SHARED);
    for (const pg of SHARED) assert.equal(r(pg).svc, 0, pg + ": the independent checker counts 0 services");
    assert.notEqual(r("sheet-index.html").checker, "missing", "the independent checker loaded");
    fs.rmSync(dir, { recursive: true, force: true });
    for (const [i, f] of FORMS.entries()) {
      dir = feedsDir([f]);
      const x = replay(dir, ["sheet-index.html"])("sheet-index.html");
      assert.equal(x.svc, 0, "form " + i + ": 0 services on the hub");
      const t = dadTime(x);
      assert.ok(/^8:10\b/.test(t) || /all day/i.test(t) || t === "", "form " + i + ": Dad's tile drops it or paints it cut (" + t.length + ")");
      fs.rmSync(dir, { recursive: true, force: true });
    }
    /* ROUND1B (Round 1A disclosure 4, Atlas 3:10 PM Dec 17): since IL-001 the timed 8:10 drop wins Dad's tile over the all-day row,
       so the mutant fixture carries no timed row: the all-day services row is the only candidate. Control: the real tree still paints 0. */
    dir = feedsDir([FORMS[0]], { noDrop: true });
    const ctl = replay(dir, ["sheet-index.html"])("sheet-index.html");
    assert.equal(ctl.svc, 0, "control (no timed row, real tree): 0 services on the hub");
    mt = mutTree("hub-compose.js", [["if (rowAnyServices(row)) return;", "/* mutant: services check removed */"], ["var cut = FL.servicesCut(view.title);", "var cut = view.title;"]]);
    const m = replay(dir, ["sheet-index.html"], mt)("sheet-index.html");
    assert.ok(m.svc > 0, "check-removed mutant: the checker counts the painted services row " + m.svc);
    assert.ok(!/^8:10\b/.test(dadTime(m)), "check-removed mutant: Dad's tile is on the all-day services row");
  } finally { if (dir) fs.rmSync(dir, { recursive: true, force: true }); if (mt) fs.rmSync(mt, { recursive: true, force: true }); }
});
