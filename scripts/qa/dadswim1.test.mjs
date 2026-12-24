/* DADSWIM1 browser regression (scripts/qa/dadswim1.py): the hub Dad tile shows today's 4:25 PM swim, not Wednesday's. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };

test("DADSWIM1: with a swim today, the Dad tile reads today's 4:25 PM even though Ainsley's tile shows it too", SKIP, () => {
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/dadswim1.py")], { encoding: "utf8", timeout: 180000 });
  assert.equal(p.status, 0, "dadswim1.py exit " + p.status + " " + String(p.stderr).slice(-600));
  const r = JSON.parse(p.stdout.trim().split("\n").pop());
  assert.equal(r.today.errors, 0, "page errors");
  assert.equal(r.today.ainsley.time, "4:25 PM", "precondition: Ainsley's tile shows today's swim " + JSON.stringify(r.today));
  assert.equal(r.today.dad.time, "4:25 PM", "Dad tile skipped today: " + JSON.stringify(r.today));
  assert.match(r.today.dad.title, /swim/i);
  assert.equal(r.tomorrow.dad.time, "Wed 4:25 PM", "with no swim today the Dad tile still leads with Wednesday " + JSON.stringify(r.tomorrow));
});
