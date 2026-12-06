/* HUBCUST1 r2c · CHROMETMP2 (Alfred 7:49 P3, Atlas 8:12) · a SIGKILL of the Node parent skips its exit sweep and left its own
   wardos-chrome-* profile. The next launcher's startup sweep removes it, and only it: no stamp, a live owner, a link, a stamp that
   is a link, or an odd name all stay. RED: the same run with the startup sweep off keeps the leftover. Everything runs in a temp
   dir of its own (TMPDIR for the children), never the real temp dir. */
import { assertSealed, TEMP_HOME } from "./temp-home.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

assertSealed();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = fs.readFileSync(path.join(HERE, "chrome-profile.mjs"), "utf8");
const WORK = fs.mkdtempSync(path.join(TEMP_HOME, "ct2-"));
const TMP = path.join(WORK, "tmp"); fs.mkdirSync(TMP, { mode: 0o700 });
const HEAD = path.join(WORK, "head.mjs"), RED = path.join(WORK, "red.mjs");
fs.writeFileSync(HEAD, SRC);
assert.equal(SRC.split("var SWEEP_ON = true;").length - 1, 1, "sweep switch present once");
fs.writeFileSync(RED, SRC.replace("var SWEEP_ON = true;", "var SWEEP_ON = false;"));
const node = (code) => spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8", env: { ...process.env, TMPDIR: TMP }, timeout: 30000 });
const tick = (pid) => { const s = fs.readFileSync("/proc/" + pid + "/stat", "utf8"); return s.slice(s.lastIndexOf(")") + 2).split(" ")[19]; };
/* a child that makes its profile and then SIGKILLs itself (no exit handlers run) */
function orphan() {
  const r = node(`import { chromeProfile } from ${JSON.stringify(HEAD)}; const d = chromeProfile(); process.stdout.write(d + "\\n"); process.kill(process.pid, "SIGKILL");`);
  assert.equal(r.signal, "SIGKILL", "child must die by SIGKILL " + r.stderr);
  const dir = r.stdout.trim();
  assert.ok(dir.startsWith(TMP + path.sep) && fs.existsSync(path.join(dir, ".wardos-owner")), "leftover with stamp " + dir);
  return dir;
}
const load = (mod) => { const r = node(`await import(${JSON.stringify(mod)});`); assert.equal(r.status, 0, r.stderr); };

test("CHROMETMP2 RED: with the startup sweep off, the SIGKILLed parent's profile stays", () => {
  const d = orphan(); load(RED);
  assert.equal(fs.existsSync(d), true, "RED must keep the leftover (else this suite cannot see the leak)");
  load(HEAD); assert.equal(fs.existsSync(d), false, "head sweep removes it");
});

test("CHROMETMP2: the next launcher's startup sweep removes the SIGKILLed parent's own profile", () => {
  const d = orphan(); assert.equal(fs.existsSync(d), true);
  load(HEAD);
  assert.equal(fs.existsSync(d), false, "stale own profile left behind");
});

test("CHROMETMP2 controls: only a stamped, unlinked, own dir of a gone process is removed", () => {
  const mk = (n) => { const d = path.join(TMP, n); fs.mkdirSync(d, { mode: 0o700 }); return d; };
  const dead = spawnSync(process.execPath, ["-e", "0"]).pid;   /* a pid that has exited */
  const noStamp = mk("wardos-chrome-Qa0001");
  const live = mk("wardos-chrome-Qa0002"); fs.writeFileSync(path.join(live, ".wardos-owner"), process.pid + " " + tick(process.pid) + "\n");
  const reused = mk("wardos-chrome-Qa0003"); fs.writeFileSync(path.join(reused, ".wardos-owner"), process.pid + " 1\n");   /* pid now a newer process */
  const outside = path.join(WORK, "victim"); fs.mkdirSync(outside); fs.writeFileSync(path.join(outside, ".wardos-owner"), dead + " 1\n"); fs.writeFileSync(path.join(outside, "keep"), "x");
  const link = path.join(TMP, "wardos-chrome-Qa0004"); fs.symlinkSync(outside, link);
  const linkStamp = mk("wardos-chrome-Qa0005"); fs.symlinkSync(path.join(outside, ".wardos-owner"), path.join(linkStamp, ".wardos-owner"));
  const oddName = mk("wardos-chrome-Qa06"); fs.writeFileSync(path.join(oddName, ".wardos-owner"), dead + " 1\n");
  const badStamp = mk("wardos-chrome-Qa0007"); fs.writeFileSync(path.join(badStamp, ".wardos-owner"), "x" + dead + "\n");
  const stale = mk("wardos-chrome-Qa0008"); fs.writeFileSync(path.join(stale, ".wardos-owner"), dead + " 1\n"); fs.symlinkSync(outside, path.join(stale, "lnk"));
  load(HEAD);
  for (const d of [noStamp, live, link, linkStamp, oddName, badStamp]) assert.equal(fs.existsSync(d), true, "must stay " + path.basename(d));
  assert.equal(fs.existsSync(path.join(outside, "keep")), true, "a link target is never touched");
  assert.equal(fs.existsSync(reused), false, "a pid reused by a newer process counts as gone");
  assert.equal(fs.existsSync(stale), false, "a gone owner's profile is removed (its inner link, not the target)");
});

test("CHROMETMP2: every new profile carries the owner stamp of this process", async () => {
  const prev = process.env.TMPDIR; process.env.TMPDIR = TMP;
  try {
    const m = await import(HEAD + "?stamp");
    const d = m.chromeProfile();
    assert.equal(fs.readFileSync(path.join(d, ".wardos-owner"), "utf8"), process.pid + " " + tick(process.pid) + "\n");
    assert.equal(fs.statSync(path.join(d, ".wardos-owner")).mode & 0o777, 0o600);
    m.dropProfile(d); assert.equal(fs.existsSync(d), false);
  } finally { process.env.TMPDIR = prev; }
});
