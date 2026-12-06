/* CHROMETMP1 (Atlas 7:06 CT, Dec 6 2026) · the cdp launchers (cdp-lite, cinema-launch-guard) leave no Chrome profile behind.
   Before: a SIGKILLed headless Chrome with no --user-data-dir left a scoped_dir* profile in $HOME/.config/google-chrome-headless
   (399 of them, about 31 GB). RED control: the old launch (no --user-data-dir, SIGKILL) must leave one, or this check proves nothing. */
import { assertSealed, TEMP_HOME } from "./temp-home.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { launchChrome as cdpLaunch } from "./cdp-lite.mjs";
import { launchChrome as guardLaunch, CHROME } from "./cinema-launch-guard.mjs";
import { ownProfiles } from "./chrome-profile.mjs";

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
