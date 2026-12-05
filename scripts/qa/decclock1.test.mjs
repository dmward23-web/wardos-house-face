/* DECCLOCK1 · a frozen --now must paint Dad's page as that date, not the box date. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";

test("DECCLOCK1 Dad's Up next and first day follow --now", { skip: browser ? false : "SKIP no playwright", timeout: 90000 }, () => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/decclock1.py")], { encoding: "utf8", timeout: 80000 });
  assert.equal(r.status, 0, (r.stderr || "").slice(-600) + (r.stdout || "").slice(-400));
  const o = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.equal(o.num, "4", "week grid is not Dec 4 " + JSON.stringify(o));
  assert.equal(o.clock, true, "vistap does not install the browser clock");
  assert.match(o.name, /Today|Fri/, "first day is not Dec 4 " + JSON.stringify(o));
  assert.match(o.kick, /Today|Fri/, "Up next is not Dec 4 " + JSON.stringify(o));
});
