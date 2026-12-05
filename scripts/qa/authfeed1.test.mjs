/* AUTHFEED1 (0010, Dec 4) · Atlas F2: outbound sign-in through the feeds gets a real test (it was UNVERIFIED in 0009).
   scripts/qa/authfeed1.py serves every private feed poisoned (a sign-in URL on a reserved .invalid host in every link-ish
   field of every event-like row, plus a marker word in the title), loads all 18 kid-closure pages at 1920x1080 and clicks
   every tappable twice. Law: no attribute or visible text names the sign-in host, and no navigation or window.open goes
   to it, before or after the clicks. Can fail: the hub control adds one anchor to the host and clicks it; the attribute
   and navigation detectors must both fire, and the poison must reach at least one page (marker seen). */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
const PAGES = ["kid-ainsley", "kid-harris", "kid-hayes", "mercury-run", "month", "sheet-chores", "sheet-google-home", "sheet-groceries",
  "sheet-index", "sheet-lights", "sheet-load-day", "sheet-pack", "sheet-spotify", "sheet-today", "sheet-us", "sheet-weekend", "sheet-win", "wall"];
test("AUTHFEED1 · poisoned feeds open no outbound sign-in on any of the 18 kid-closure pages; the detector control fires", { ...SKIP, timeout: 600000 }, () => {
  const p = spawnSync("python3", [path.join(ROOT, "scripts/qa/authfeed1.py"), PAGES.join(",")], { encoding: "utf8", timeout: 580000, maxBuffer: 1 << 24 });
  assert.equal(p.status, 0, "authfeed1.py exit " + p.status + " " + String(p.stderr).slice(-600));
  const r = JSON.parse(p.stdout.trim().split("\n").pop());
  const c = r.control;
  assert.ok(c.attrN >= 1 && c.authNavN >= 1, "detector control did not fire: " + JSON.stringify(c));
  assert.ok(r.served >= PAGES.length && r.rows > 0, "poisoned feeds were not served: " + r.served + " / " + r.rows);
  assert.ok(Object.values(r.pages).some((o) => o.marks > 0), "the poison never reached a page (no marker text anywhere)");
  assert.deepEqual(Object.keys(r.pages).sort(), [...PAGES].sort());
  for (const [pg, o] of Object.entries(r.pages)) {
    assert.ok(!o.err, pg + ": " + o.err);
    assert.ok(o.clicks > 0, pg + ": nothing was clicked");
    assert.equal(o.attrN, 0, pg + ": attributes name the sign-in host " + JSON.stringify(o.attrs));
    assert.equal(o.textN, 0, pg + ": visible text names the sign-in host " + JSON.stringify(o.text));
    assert.equal(o.attrN_after, 0, pg + ": after clicks, attributes name the sign-in host");
    assert.equal(o.textN_after, 0, pg + ": after clicks, visible text names the sign-in host");
    assert.equal(o.authNavN, 0, pg + ": navigated or opened the sign-in host " + JSON.stringify(o.authNav));
  }
});
