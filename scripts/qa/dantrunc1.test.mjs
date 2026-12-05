/* DANTRUNC1 · Dad's 4-day cards at 1920 must show the title, not a 35px ellipsis.
   Tap still opens the day, and a closed card still says '+N more'. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";

test("DANTRUNC1 Dad 4-day titles are readable and +N more still opens", { skip: browser ? false : "SKIP no playwright" }, () => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/dantrunc1.py")], { encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, (r.stderr || "") + (r.stdout || ""));
  const o = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.ok(o.closed.rows >= 1, JSON.stringify(o));
  assert.equal(o.closed.narrow, 0, "a 4-day title is still a sliver " + JSON.stringify(o.closed));
  assert.equal(o.closed.cut, 0, "a 4-day title is still ellipsis-cut " + JSON.stringify(o.closed));
  assert.equal(o.closed.timeAbove, true, "the time is not above the title " + JSON.stringify(o.closed));
  assert.match(o.closed.more, /^\+\d+ more/, "closed card lost +N more " + JSON.stringify(o.closed));
  assert.equal(o.opened.opened, true, "tap did not open the day " + JSON.stringify(o.opened));
  assert.equal(o.opened.more, "", "opened day still hides rows behind +N more " + JSON.stringify(o.opened));
  assert.equal(o.opened.cut, 0, "opened title is ellipsis-cut " + JSON.stringify(o.opened));
  assert.equal(o.opened.long, true, "the long-title fixture did not open " + JSON.stringify(o.opened));
  assert.equal(o.opened.clipped, 0, "opened title is still clipped " + JSON.stringify(o.opened));
  assert.ok(o.opened.n > o.closed.rows / 8, "opened day did not reveal its rows " + JSON.stringify(o));
});
