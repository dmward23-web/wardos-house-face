/* CHROMETMP1 (Atlas 7:06 CT, Dec 6 2026) · a headless Chrome started without --user-data-dir makes its own profile folder
   (scoped_dir*) under $HOME/.config/google-chrome-headless and only removes it on a clean shutdown. The cdp launchers stop
   Chrome with SIGKILL, so every run left one behind (399 folders, about 31 GB on the box). Each launch now gets its own
   temp profile, removed by its exact path when that Chrome exits, on a failed launch, and in a last sweep at process exit
   (never a glob, never anything this process did not create). */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const OWN = new Set();
/* HUBCUST1 r2c (Alfred 7:49 P3) · a SIGKILL of the Node parent skips the exit sweep, so its profile stayed. Every profile now
   carries an owner stamp (pid + that process's start tick), and every launcher sweeps at startup: a wardos-chrome-XXXXXX dir
   in the temp dir is removed only if it is a real dir (not a link) owned by this user, its stamp is a plain small file, and
   the stamped process is gone (dead pid, or the pid now belongs to a newer process). No stamp, a live owner, a link, another
   user, or any odd shape: left alone. Names are matched exactly from one readdir, never a glob. */
const STAMP = ".wardos-owner";
const NAME = /^wardos-chrome-[A-Za-z0-9]{6}$/;
var SWEEP_ON = true;
function startTick(pid) {
  try { const st = fs.readFileSync("/proc/" + pid + "/stat", "utf8"); return st.slice(st.lastIndexOf(")") + 2).split(" ")[19] || "0"; }
  catch { return null; }
}
function alive(pid, tick) {
  try { process.kill(pid, 0); } catch (e) { if (e.code === "ESRCH") return false; }
  const now = startTick(pid);
  return now === null || tick === "0" || now === tick;   /* can't tell: treat as alive (keep) */
}
export function sweepStale(root = os.tmpdir()) {
  const gone = [];
  if (!SWEEP_ON) return gone;
  let names = [];
  try { names = fs.readdirSync(root); } catch { return gone; }
  const uid = typeof process.getuid === "function" ? process.getuid() : -1;
  for (const n of names) {
    if (!NAME.test(n)) continue;
    const dir = path.join(root, n);
    try {
      const st = fs.lstatSync(dir);
      if (!st.isDirectory() || st.isSymbolicLink() || st.uid !== uid) continue;
      const sp = path.join(dir, STAMP), ss = fs.lstatSync(sp);
      if (!ss.isFile() || ss.isSymbolicLink() || ss.size > 64) continue;
      const m = /^(\d+) (\d+)\n?$/.exec(fs.readFileSync(sp, "utf8"));
      if (!m) continue;
      const pid = +m[1];
      if (pid === process.pid || OWN.has(dir) || alive(pid, m[2])) continue;
      fs.rmSync(dir, { recursive: true, force: true });
      if (!fs.existsSync(dir)) gone.push(dir);
    } catch { /* missing stamp or a race: leave it */ }
  }
  return gone;
}
export function chromeProfile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wardos-chrome-"));
  OWN.add(dir);
  fs.writeFileSync(path.join(dir, STAMP), process.pid + " " + (startTick(process.pid) || "0") + "\n", { mode: 0o600 });
  return dir;
}
export function dropProfile(dir) {
  if (!dir || !OWN.has(dir)) return;
  for (let i = 0; i < 5; i++) {
    try { fs.rmSync(dir, { recursive: true, force: true }); break; } catch { /* Chrome may still be closing files; retry */ }
  }
  if (!fs.existsSync(dir)) OWN.delete(dir);
}
/** remove the profile once this Chrome process has exited (however it was stopped) */
export function dropOnExit(proc, dir) {
  if (proc.exitCode !== null || proc.signalCode !== null) dropProfile(dir);
  else proc.once("exit", () => dropProfile(dir));
}
export function ownProfiles() { return [...OWN]; }
process.on("exit", () => { for (const d of [...OWN]) dropProfile(d); });
sweepStale();   /* HUBCUST1 r2c · at startup, before any launch */
