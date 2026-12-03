// DECHUB1 (Dec 2 2026, Prism ruling via Atlas): in December the hub window and the four person tiles show Prism's December
// snow-village slots (frost by day, dusk, night) from the first settled paint, and no November art is on the hub. November keeps its own.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
test("DECHUB1 December hub window and person tiles use the December slots in every phase, November unchanged", SKIP, () => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/dechub1_probe.py")], { encoding: "utf8", timeout: 240000 });
  assert.equal(r.status, 0, r.stderr);
  const d = JSON.parse(r.stdout.trim());
  const want = { "dec-morning": "frost", "dec-dusk": "dusk", "dec-night": "night" };
  for (const [name, ph] of Object.entries(want)) {
    const c = d[name];
    assert.equal(c.theme, "12", name + " month theme");
    assert.equal(c.hub, "assets/month-theme/december/hub/hub-window-" + ph + "-900x864.webp", name + " hub window");
    assert.equal(c.hubW, 900, name + " hub window image loaded");
    /* HARRISNIGHT1 (Prism, Dec 2): Harris wears his night crop at night only; morning and dusk keep the base tile */
    for (const k of ["ainsley", "hayes", "harris"]) {
      const slot = (k === "harris" && ph === "night") ? "kidtile-harris-night-438x420" : "kidtile-" + k + "-438x420";
      assert.match(c.tiles[k] || "", new RegExp("/assets/month-theme/december/hub/" + slot + "\\.webp\"\\)?$"), name + " " + k + " tile");
    }
    assert.match(c.tiles.dan || "", /\/assets\/month-theme\/december\/hub\/kidtile-dad-438x420\.webp/, name + " dad tile");
    assert.equal(c.novBg, 0, name + " no November background art");
    assert.equal(c.novImg, 0, name + " no November image");
    assert.equal(c.novNet, 0, name + " no November request on the network (" + (c.novNetFiles || []).join(",") + ")");
  }
  const n = d["nov-morning"];
  assert.equal(n.theme, "11");
  assert.equal(n.hub, "month-theme/november/hub-window-day-900x864.webp", "November hub window unchanged");
  assert.match(n.tiles.hayes || "", /\/month-theme\/hub\/kidtile-hayes-day-438x420\.webp/, "November tiles unchanged");
});
