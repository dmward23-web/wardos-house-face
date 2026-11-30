/* DECCOVER1 · December stage pages request the December plate, never a November wall. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";

test("DECCOVER1 December boards paint the December plate", { skip: browser ? false : "SKIP no playwright", timeout: 300000 }, () => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/deccover1.py")], { encoding: "utf8", timeout: 280000 });
  assert.equal(r.status, 0, (r.stderr || "").slice(-800) + (r.stdout || "").slice(-400));
  const o = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.ok(o.rows && o.rows.length >= 30, "expected every beta route at three clocks");
  for (const row of o.rows) {
    const tag = row.route + " " + row.iso;
    assert.equal(row.november, false, tag + " requested a November wall");
    assert.equal(row.december, true, tag + " did not request bg-wall-dec-" + row.phase);
    assert.ok(row.pixels && row.novPixels, tag + " missing cover pixels");
    assert.notDeepEqual(row.pixels, row.novPixels, tag + " cover matches the November plate");
  }
});
