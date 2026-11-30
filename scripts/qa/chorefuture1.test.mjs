/* CHOREFUTURE1 · Friday afternoon cannot mark a future day, and Thursday today still toggles. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";

test("CHOREFUTURE1 future days do not complete", { skip: browser ? false : "SKIP no playwright", timeout: 120000 }, () => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/chorefuture1.py")], { encoding: "utf8", timeout: 110000 });
  assert.equal(r.status, 0, (r.stderr || "").slice(-800) + (r.stdout || "").slice(-400));
  const o = JSON.parse(r.stdout.trim().split("\n").pop());
  const fri = o.fri;
  assert.equal(fri.after.line, true, "Friday afternoon did not say the new week starts Saturday " + JSON.stringify(fri.after.taps).slice(0, 400));
  assert.equal(fri.after.store, fri.before.store, "a future tap wrote storage");
  for (const tap of fri.after.taps) {
    if (tap.iso > "2026-12-04") assert.equal(/\bdone\b/.test(tap.cls), false, "future day went done " + JSON.stringify(tap));
  }
  const today = (o.thu.taps || []).find((t) => t.iso === "2026-12-03");
  assert.ok(today, "Thursday has no today button " + JSON.stringify(o.thu.taps).slice(0, 400));
  assert.match(today.cls, /\bdone\b/, "tapping today did not toggle " + JSON.stringify(today));
});
