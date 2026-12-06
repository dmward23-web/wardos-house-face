/* CHROMETMP1 (Atlas 7:06 CT, Dec 6 2026) · the cdp launchers (cdp-lite, cinema-launch-guard) leave no Chrome profile behind.
   Before: a SIGKILLed headless Chrome with no --user-data-dir left a scoped_dir* profile in $HOME/.config/google-chrome-headless
   (399 of them, about 31 GB). RED control: the old launch (no --user-data-dir, SIGKILL) must leave one, or this check proves nothing. */
import { assertSealed, TEMP_HOME } from "./temp-home.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { launchChrome as cdpLaunch } from "./cdp-lite.mjs";
import { launchChrome as guardLaunch, CHROME } from "./cinema-launch-guard.mjs";
import { ownProfiles, chromeProfile, dropProfile } from "./chrome-profile.mjs";

assertSealed();
const SCOPED = path.join(TEMP_HOME, ".config", "google-chrome-headless");
const scoped = () => { try { return fs.readdirSync(SCOPED).filter((n) => n.startsWith("scoped_dir")).length; } catch { return 0; } };
const exited = (proc) => (proc.exitCode !== null || proc.signalCode !== null) ? Promise.resolve() : new Promise((r) => proc.once("exit", r));
const settle = () => new Promise((r) => setTimeout(r, 300));

test("CHROMETMP1: Chrome is installed (a skip here is a red)", () => { assert.ok(CHROME, "no Chrome on this runner"); });

test("RED control: the old launch (no --user-data-dir) killed with SIGKILL leaves a scoped_dir profile", async () => {
  const before = scoped();
  const proc = spawn(CHROME, ["--headless=new", "--no-sandbox", "--disable-dev-shm-usage", "--remote-debugging-port=0", "about:blank"], { stdio: ["ignore", "pipe", "pipe"] });
  await new Promise((res, rej) => { let b = ""; const t = setTimeout(() => rej(new Error("no devtools port")), 20000);
    const on = (c) => { b += c; if (/DevTools listening/.test(b)) { clearTimeout(t); res(); } }; proc.stdout.on("data", on); proc.stderr.on("data", on); });
  proc.kill("SIGKILL"); await exited(proc); await settle();
  assert.ok(scoped() > before, "the old launch must leave a scoped_dir (else this suite cannot see the leak)");
  fs.rmSync(SCOPED, { recursive: true, force: true });   /* inside our own temp HOME only */
});

test("cdp-lite: close() kills Chrome and removes its own profile; nothing lands in google-chrome-headless", async () => {
  const before = scoped();
  const b = await cdpLaunch(CHROME);
  const had = !!(b.dir && fs.existsSync(b.dir));
  await b.close(); await settle();   /* close first, so a red never leaves Chrome running */
  assert.ok(had, "launch must use its own profile dir");
  assert.equal(fs.existsSync(b.dir), false, "profile left behind");
  assert.equal(scoped(), before, "a scoped_dir appeared");
});

test("cinema-launch-guard: a SIGKILLed Chrome's profile is removed when it exits; a failed launch removes its profile too", async () => {
  const before = scoped();
  const c = await guardLaunch(CHROME);
  const had = !!(c.dir && fs.existsSync(c.dir));
  c.proc.kill("SIGKILL"); await exited(c.proc); await settle();   /* kill first, so a red never leaves Chrome running */
  assert.ok(had, "launch must use its own profile dir");
  assert.equal(fs.existsSync(c.dir), false, "profile left behind");
  assert.equal(scoped(), before, "a scoped_dir appeared");
  const n = ownProfiles().length;
  await guardLaunch("/bin/true").then(() => assert.fail("launch returned"), () => {});
  await settle();
  assert.equal(ownProfiles().length, n, "failed launch left its profile");
});

/* HUBCUST1 r2f (Alfred 10:40, PR #29) · a helper that keeps writing into the profile for ~300 ms after the kill. A separate process
   writes, because rmSync is synchronous and an in-process writer could never interleave. RED: the r2e dropProfile (5 tight tries,
   errors swallowed) must leave the dir; the r2f one must remove it and report success. */
function r2eDrop(dir) {   /* the exact r2e loop, kept here as the RED */
  for (let i = 0; i < 5; i++) {
    try { fs.rmSync(dir, { recursive: true, force: true }); break; } catch { /* swallowed, as in r2e */ }
  }
  return !fs.existsSync(dir);
}
/* the writer is already in its tight loop for 30 ms before it says ready, then keeps writing until 300 ms after that */
const WRITER = "const fs=require('fs'),p=require('path');const d=process.argv[1],t0=Date.now();let i=0,r=0;" +
  "while(Date.now()-t0<330){try{fs.writeFileSync(p.join(d,'w'+(i++%64)),'x');if(!r&&Date.now()-t0>30){r=1;fs.writeFileSync(p.join(d,'ready'),'1')}}catch(e){if(e.code==='ENOENT')process.exit(0)}}";
async function withWriter(dir, drop) {
  const ws = [0, 1].map(() => spawn(process.execPath, ["-e", WRITER, dir], { stdio: "ignore" }));   /* two helpers */
  const t0 = Date.now();
  while (!fs.existsSync(path.join(dir, "ready")) && Date.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 2));
  const ok = drop(dir);
  await Promise.all(ws.map(exited));
  return ok;
}
/* r2g (Alfred 10:55): under a CPU pin the 330 ms writers could finish before this process even saw 'ready', so the r2e drop met an idle
   dir and won. The RED's helpers now keep writing until this test stops them (5 s cap), so they are writing during the r2e drop. Each
   try uses a fresh profile; the r2e drop must lose at least once in 20 tries (in practice the first). Test 6 below is unchanged. */
const HOLDER = "const fs=require('fs'),p=require('path');const d=process.argv[1],t0=Date.now();let i=0,r=0;" +
  "while(Date.now()-t0<5000){try{fs.writeFileSync(p.join(d,'w'+(i++%64)),'x');if(!r&&i>=256){r=1;fs.writeFileSync(p.join(d,'ready'),'1')}}catch(e){if(e.code==='ENOENT')process.exit(0)}}";
/* Helpers run outside any CPU pin this test inherited (taskset over every cpu the machine has), so they are not starved by the
   process that pinned us; without taskset they spawn as before. */
const TASKSET = ["/usr/bin/taskset", "/bin/taskset"].find((f) => fs.existsSync(f));
function spawnHolder(dir) {
  const all = "0-" + (os.cpus().length - 1);
  return TASKSET ? spawn(TASKSET, ["-c", all, process.execPath, "-e", HOLDER, dir], { stdio: "ignore" })
                 : spawn(process.execPath, ["-e", HOLDER, dir], { stdio: "ignore" });
}
async function r2eUnderHolders(dir) {
  const ws = [0, 1].map(() => spawnHolder(dir));
  const t0 = Date.now();
  while (!fs.existsSync(path.join(dir, "ready")) && Date.now() - t0 < 10000) await new Promise((r) => setTimeout(r, 2));
  const ready = fs.existsSync(path.join(dir, "ready"));
  const ok = r2eDrop(dir);
  const left = fs.existsSync(dir);
  for (const w of ws) { try { w.kill("SIGKILL"); } catch { /* already gone */ } }
  await Promise.all(ws.map(exited));
  return { ready, ok, left };
}
test("r2f RED: the r2e dropProfile loses the race to a still-writing helper and leaves the profile", async () => {
  let lost = null, tries = 0;
  for (; tries < 20 && !lost; tries++) {
    const dir = chromeProfile();
    const r = await r2eUnderHolders(dir);
    dropProfile(dir);   /* clean up our own dir (helpers are dead) */
    assert.equal(fs.existsSync(dir), false, "cleanup");
    assert.equal(r.ready, true, "helpers never started writing");
    if (!r.ok && r.left) lost = r;
  }
  assert.ok(lost, "the r2e drop never lost in " + tries + " tries, so this RED cannot see the race");
  assert.equal(lost.ok, false, "the r2e drop must report failure here");
  assert.equal(lost.left, true, "the r2e drop must leave the dir while a helper writes");
});
test("r2f: dropProfile backs off and removes the profile while a helper keeps writing for ~300 ms; it reports success", async () => {
  const dir = chromeProfile();
  const ok = await withWriter(dir, dropProfile);
  assert.equal(ok, true, "dropProfile must report the dir gone");
  assert.equal(fs.existsSync(dir), false, "profile left behind");
  assert.equal(ownProfiles().includes(dir), false, "still tracked as owned");
});
