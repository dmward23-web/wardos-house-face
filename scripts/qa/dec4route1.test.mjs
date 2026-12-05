/* DEC4ROUTE1 · Family from the cinema idles back to wall.html. A direct hub session stays on the hub. */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";

test("DEC4ROUTE1 a wall session returns to the cinema", { skip: browser ? false : "SKIP no playwright", timeout: 120000 }, () => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/dec4route1.py")], { encoding: "utf8", timeout: 110000 });
  assert.equal(r.status, 0, (r.stderr || "").slice(-800) + (r.stdout || "").slice(-500));
  const o = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.equal(o.idle && o.idle.file, "wall.html", JSON.stringify(o.idle));
  assert.equal(o.idle.look, "cinema", JSON.stringify(o.idle));
  assert.equal(o.home, "wall.html", JSON.stringify(o));
  assert.equal(o.direct, "sheet-index.html", JSON.stringify(o));
});
