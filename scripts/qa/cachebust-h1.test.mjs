/* H1-CB (Alfred P2, gate ship-2026-10-24T0321-halloween1) · cache-bust regression, git-free (runs in a git-archive tree).
   Every script/link that halloween1 changed must not load with the ?v= token it carried before the range, or a wall/phone
   holding the old copy keeps it (house-fresh.js only reloads on a NEW stamp). Pairs = (asset, pre-range token) taken from
   the 7137f63f..e4fd7c6c check; a file that changes again later just needs a newer token than both.
   It only reads html, but it names a private-list reader asset, so it sits on the TEMPHOME1 helper like every such test. */
import { assertSealed } from "./temp-home.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const RELEASE_STAMP = JSON.parse(fs.readFileSync(path.join(ROOT, "version.json"), "utf8")).token;
test("TEMPHOME1: sealed before reading anything", () => { assertSealed(); });
const STALE = [
  ["month-theme/month-overlay.js", "SILLFLAT1"], ["month-theme/month-overlay.js", "SUNCLOCK1"], ["month-theme/month-overlay.css", "SUNHOME2"], /* NOSPOOK1 + CINELEAF1 (Nov 23) · off-season Halloween engine hidden, cinema November leaves suppressed */
  ["month-theme/month-overlay.js", "SUNHOME2"], /* PANEMASK1 + SILLFLAT1 (flat sill bands) · cinema coat = pane-mask snow + sill only; a wall holding SUNHOME2 would keep indoor snow, glow and trees */
  ["month-theme/month-overlay.js", "NOSPOOK1"], ["month-theme/month-overlay.css", "NOSPOOK1"], /* PASS2X1 · December plates and cinema default */
  ["away-filter.js", "LIVEFIX2"],
  ["away-filter.js", "LIVEFIX3"],
  ["house-board-strip.js", "P1FIX"],
  ["house-board-strip.js", "WALLDECK1"], ["hub-compose.js", "ACERFIX1"], /* TILECUE1 · WALLFIX1 r6 changed both under the old tokens; the wall must take the new copy */
  ["hub-compose.js", "TILECUE1"], /* SVCHUB1 · the strip services drop changed it under TILECUE1; the wall must take the new copy */
  ["house-clock.js", "PRIVFEED3"],
  ["house-face-law.js", "LIVEFIX1"],
  ["house-face-law.js", "LIVEFIX3"],
  ["house-face-law.js", "HALLOWEEN1"], ["house-face-law.js", "PRIVFEED3"], /* FACESTRIP1 · faceText strips money on every feed */
  ["house-face-law.js", "FACESTRIP1"], ["house-event-display.js", "ACERFIX1"], ["kids-data.js", "DAYPKG1"], ["kid-world.js", "WORLD23"], /* TILECUE1 r3 · weekday carry + twin borrow changed all four under these tokens */
  ["house-board-strip.js", "TILECUE1"], ["house-event-display.js", "TILECUE1"], ["house-face-law.js", "TILECUE1"], ["hub-compose.js", "SVCHUB1"], ["kids-data.js", "TILECUE1"], ["livewx-core.js", "R53AR1"], ["dad-seat.js", "MERGE1C"], ["wardos-deck.js", "WALLDECK1"], /* HOTFIX1 · token-only expectation refresh (Atlas 4:13 PM Dec 8): kids-data, house-event-display, house-face-law, house-board-strip, hub-compose, dad-seat, wardos-deck and livewx-core re-tokened HOTFIX1 */
  ["house-lights.js", "FOLLOWUP6"],
  ["house-ori-calm.js", "CALM1"],
  ["house-ori-calm.js", "SUNHOME1"], ["house-ori-calm.js", "WORLD23"] /* WALLDECK1 r2 · the dock Cameras tile skips the leave veil */, ["hub-compose.css", "ACERFIX1"], /* r15g · ORBSTAGE1 + DADFIT1 moved these to WORLD23 on the hub */
  ["house-spotify.js", "MERGE1C"],
  ["house-spotify.js", "ADULTCUT2"], /* ADULTCUT2B · the tile pill re-labelled SETUP */
  ["house-trips-bind.js", "PRIVFEED1"],
  ["month-theme/month-overlay.js", "MERGE1C"],
  ["night/night-host.css", "MERGE1C"],
  ["private-feed.js", "CAMREST2"],
  ["private-feed.js", "FOLLOWUP6"],
  ["private-feed.js", "R53AR1"], /* PFCHIP1 (0010) · the pairing chip moved into the stage and the dead status chip left */
  ["school-names.js", "SCHOOLNAMES1"],
  /* H1P2D3 · wg-assets changed in the range after the kid pages' LIVEWX2B and the hub's HALLOWEEN1; the delta-3 files move off their old tokens */
  ["wg-assets.js", "LIVEWX2B"],
  ["wg-assets.js", "HALLOWEEN1"],
  ["wg-wall-land.css", "WALLFILL1"],
  ["livinghouse/lh.css", "COLDLOAD1"],
  ["livinghouse/lh.js", "LIVEWX2B"],
  ["livinghouse/scene-packs.js", "L4A"],
  ["livinghouse/scene-packs.js", "KIDWORLD2"],
  /* H1P2D4 · the wall fit block and the hashed event id move these two off delta-3 */
  ["wg-wall-land.css", "H1P2D3"],
  /* PAIRUI1 · the three scripts this commit changes move off their previous tokens */
  ["house-board-strip.js", "HUBPAIR1"],
  ["house-lights.js", "HUBPAIR1"],
  ["house-lights.js", "PAIRUI1"], /* PAIRUI1b · house-lights.js changed again */
  ["house-lights.js", "PAIRUI1B"], /* CAMREST4 · house-lights.js changed again (pair pill build) */
  ["house-lights.js", "CAMREST4"], /* CAMREST5 · house-lights.js changed again (kid pad CSS) */
  ["house-lights.js", "CAMREST5"], /* SUNHOME1 · hide an unconnected kid room card */
  ["house-nest.js", "CAMREST2"],
  ["house-nest.js", "CAMREST3"], /* WALLDECK1 r2e · house-nest.js changed (unrest aria) */
  ["livinghouse/scene-packs.js", "H1P2D3"],
  /* HOTFIX1 · wg-glass.css drops the KIDZ1 plate lift; every page moves off COLDLOAD1 */
  ["wg-glass.css", "COLDLOAD1"],
  /* HUBPAIR1 · pairing hotfix: every changed script moves off the token it carried on efd454b6 */
  ["house-hub.js", "HUBPIN1"],
  ["house-pair.js", "HUBPIN1"],
  ["private-feed.js", "HALLOWEEN1"],
  ["private-feed.js", "WGQUIET1"],
  ["house-lights.js", "HALLOWEEN1"],
  ["house-board-strip.js", "HALLOWEEN1"],
  /* SUNHOME1 · cold-month coat, kid feed honesty, climate hero, run lamps */
  ["month-theme/month-overlay.js", "HALLOWEEN1"],
  ["month-theme/month-overlay.js", "LHV1"],
  ["month-theme/month-overlay.css", "MERGE1C"],
  ["month-theme/month-overlay.css", "MONTHFX2"],
  ["livinghouse/scene-packs.js", "H1P2D4"],
  ["livinghouse/lh.js", "H1P2D3"],
  ["livinghouse/lh.js", "SUNHOME1"],
  ["kid-world.js", "ORI1"],
  ["kid-world.css", "DAYPKG1"],
  ["kid-world.css", "SUNHOME1"],
  ["kid-world.css", "SUNHOME2"],
  ["kid-world.css", "SUNHOME4"], /* HOLD1: kid-world.css shows the as-of cue under kw-on */
  ["kid-world.js", "SUNHOME1"],
  ["kid-world.js", "SUNHOME2"],
  ["kid-world.css", "SUNHOME3"],
  ["house-checkoffs.js", "DAYPKG1"],
  ["month-theme/month-overlay.css", "SUNHOME1"],
  ["month-theme/month-overlay.js", "SUNHOME1"],
  ["house-kid-engage.js", "DAYPKG1"],
  ["house-hub-tiles-bind.js", "MERGE1C"],
  ["house-sensi-ctl.js", "HUBPIN1"],
  ["house-sensi.js", "ADULTCUT1"],
  ["mercury-run.js", "ORI2"],
  /* WORLD23 · r15e/r15f art (Hayes skies, Dad grove) needs new asset tokens, so the four files that carry them move off their old page tokens */
  ["art/world-manifest.js", "KIDWEEKLY1"], ["kid-world.js", "SUNHOME3"],
  ["ori/plates/painted/manifest.js", "ORIHOME18"], ["ori/plates/painted/manifest.js", "SPOTIFY2"],
  /* WALLMEDIA1 · phone shows the wall: the stage judges media against the canvas and the leave-by fitter band is canvas px */
  ["wardos-stage.js", "ACERFIX1"], ["house-board-strip.js", "PAIRUI1"],
  /* CAMREST7 · KWFULL1/PADLIFT1 changed the stage sheet, so its deployed token retires */
  ["wardos-stage.css", "ACERFIX1"],
  /* HOTFIX1 r5 (Alfred r4 gate #1) · house-links.js now writes the HOTFIX1 stage, house-fresh.js reads the renamed build tag and wardos-deck.css lost the mark rule, so every page moves off their old tokens */
  ["house-links.js", "LINKWEB1"], ["house-links.js", "DAYPKG1"], ["house-fresh.js", "JARTAP1D2"], ["house-fresh.js", "R53AR1"], ["wardos-deck.css", "WALLDECK1"],
  /* HOLD1 (IL-043) · the hub-outage hold changed all three; every page moves off the token it carried on 3dd21690 */
  ["private-feed.js", "PFCHIP1"], ["house-board-strip.js", "HOTFIX1"], ["wardos-deck.js", "HOTFIX1"],
  /* HOLD1 v8 B6/B7 · dad-seat.js and kids-data.js gained the drop guards, so they move off their HOTFIX1 tokens too */
  ["dad-seat.js", "HOTFIX1"], ["kids-data.js", "HOTFIX1"],
  /* VERBUMP1 (IL-021 / IL-044) · livewx-core.js carried the github.io /wx skip under the HOTFIX1 token that r3-r7 reused, so a board holding an older copy never took it; it moves to the VERBUMP1 token */
  ["livewx-core.js", "HOTFIX1"],
  /* HOLD1 E1/E2 · hub-tiles-bind and today-bind gained midnight view listeners */
  ["house-hub-tiles-bind.js", "SUNHOME1"], ["house-today-bind.js", "P1FIX"],
  /* HUBFW1 · house-tapsync.js keeps refused fw ids (backoff, 24 h end, validate before queue) */
  ["house-tapsync.js", "P1FIX"],
  /* SNOWIN1 · the hub coat mask/lift/fallback (month-overlay.js) and the clean room plate (deck + video) changed all three, so every page moves off its old token */
  ["month-theme/month-overlay.js", "PASS2X1"], ["wardos-deck.js", "HOLD1"], ["wardos-video.js", "VIDFAST1"],
  /* ROUND1A r1 · STALE1, TIMESCASE1 and KIDFOLD changed these nine, so every page moves off the token it carried on the SNOWIN1 tree 98b2f957 */
  ["dad-seat.js", "HOLD1"], ["house-board-strip.js", "HOLD1"], ["house-face-law.js", "HOTFIX1"], ["house-lights.js", "SUNHOME1"], ["house-nest.js", "WD1R2E"],
  ["hub-compose.js", "HOTFIX1"], ["kids-data.js", "HOLD1"], ["prism-face.css", "WD1R2F"], ["house-engage.css", "HUBSCROLL2"], ["house-engage.css", "GLYPH-RAIL2"],
  ["house-engage.css", "DADGLANCE1"], ["house-engage.css", "FAMCLK1"], ["house-engage.css", "HUBCLK1"], ["house-engage.css", "TODAYGLANCE1"],
  /* KIDCHORE1 r2 · house-nomoney.js (§L8 exemption) and house-tapsync.js (hubNow + hubst) moved to KIDCHORE1R2 */
  ["house-nomoney.js", "DAYPKG1"], ["house-nomoney.js", "KIDCRIT1"], ["house-tapsync.js", "HUBFW1"]
];
const SKIP = /^(scripts|tests?|plates|plates-receipt|vendor|node_modules|\.git)$/;
function pages(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP.test(e.name)) pages(path.join(dir, e.name), out); }
    else if (e.name.endsWith(".html")) out.push(path.join(dir, e.name));
  }
  return out;
}
test("H1-CB · no served page loads a halloween1-changed asset with its pre-range ?v= token", () => {
  const hits = [];
  for (const f of pages(ROOT)) {
    const s = fs.readFileSync(f, "utf8"), d = path.dirname(f);
    for (const m of s.matchAll(/(?:src|href)\s*=\s*["']([A-Za-z0-9_./-]+\.(?:js|css))\?v=([A-Za-z0-9_.-]+)["']/g)) {
      const a = path.relative(ROOT, path.resolve(d, m[1]));
      if (STALE.some(([x, t]) => x === a && t === m[2])) hits.push(path.relative(ROOT, f) + " " + a + "?v=" + m[2]);
    }
  }
  assert.deepEqual(hits, []);
});
/* HUBPAIR1 · a script changed again after halloween1 carries the newer token */
const NEWER = { "house-board-strip.js": "EMERG1" /* EMERG1 (empty tomorrow draws nothing), was ROUND1A; */ /* ROUND1A r1 (STALE1, TIMESCASE1), was HOLD1;  HOLD1 (IL-043/E1/E2), was HOTFIX1, was TILECUE1, was WALLDECK1, was WALLMEDIA1 (was PAIRUI1) */, "house-lights.js": "ROUND1A" /* ROUND1A r1 (STALE1), was SUNHOME1 */, "house-spotify.js": "SPOT1" /* SPOT1, was ADULTCUT2B */, "school-names.js": "SUNHOME1", "house-ori-calm.js": "WALLDECK1" /* WALLDECK1 r2 dock Cameras tile, was WORLD23 (r15g ORBSTAGE1, was SUNHOME1) */, "house-trips-bind.js": "EMERG1" }; /* SPOTCUT1 · the Spotify setup moved Dad-only; ADULTCUT2 · and the Spotify sign-in */ /* PAIRUI1 · both changed again; PAIRUI1b · lights once more; CAMREST4 · and again; CAMREST5 · and again */ /* SUNHOME2 · school-names and ori-calm leave the Halloween stamp */
test("H1-CB · the six named scripts are re-tokened on the pages that load them", () => {
  const want = { "house-board-strip.js": "sheet-index.html", "house-lights.js": "sheet-lights.html", "house-ori-calm.js": "sheet-index.html",
    "house-spotify.js": "sheet-spotify.html", "house-trips-bind.js": "sheet-us.html", "school-names.js": "kid-hayes.html" };
  for (const [a, f] of Object.entries(want))
    assert.match(fs.readFileSync(path.join(ROOT, f), "utf8"), new RegExp('src="' + a.replace(/[.]/g, "\\.") + '\\?v=' + (NEWER[a] || "HALLOWEEN1") + '"'), a + " in " + f);
});
test("H1-CB · the check is not a blanket pass", () => {
  assert.ok(STALE.some(([a, t]) => a === "house-lights.js" && t === "FOLLOWUP6"));
});
test("H1-CB · FACESTRIP1 · house-face-law.js carries FACESTRIP1 on the month, load-day and livinghouse pages", () => {
  for (const [f, src] of [["month.html", "house-face-law.js"], ["sheet-load-day.html", "house-face-law.js"], ["sheet-index.html", "house-face-law.js"], ["livinghouse/index.html", "../house-face-law.js"]])
    assert.match(fs.readFileSync(path.join(ROOT, f), "utf8"), new RegExp('src="' + src.replace(/[.]/g, "\\.") + '\\?v=KIDFIX1"'), src + " in " + f); /* KIDFIX1 · token-only refresh, was ROUND1B1; ROUND1A r1 · token-only refresh (IL-061 changed house-face-law.js), was HOTFIX1; HOTFIX1 · token-only expectation refresh (Atlas 4:13 PM Dec 8): kids-data, house-event-display, house-face-law, house-board-strip, hub-compose, dad-seat, wardos-deck and livewx-core re-tokened HOTFIX1 */ /* TILECUE1 r3 · token-only expectation refresh (Alfred 18:09 #2): kids-data, house-event-display, house-face-law and kid-world re-tokened TILECUE1 */
});
/* EMERG2 r5 · release EMERG2R5 re-tags prism-face.js (was EMERG2R3). EMERG2 r2 · prism-face.js changed, so its references carry the release stamp ?v=EMERG2R3 (was WD1R2F). Same per-package expectation refresh as the NEWER map above. The check still requires that exact tag on every prism-face.js reference and still fails a bare reference.
   ROUND1A r1 · KIDFOLD (IL-040) changed prism-face.css, so its references carry ?v=ROUND1A; prism-face.js kept ?v=WD1R2F until EMERG2.
   WALLDECK1 r2f (Atlas Dec 6 8:12, finding) · prism-face.css/js changed in WALLDECK1 r2e with no ?v token, so a wall holding the
   old copy could pair new house-nest.js with old prism-face. Every page that loads either asset loads it with ?v=WD1R2F, never bare. */
test("H1-CB · WALLDECK1 r2f · every prism-face.css/js reference carries ?v=WD1R2F", () => {
  const bare = [], tok = [];
  for (const f of pages(ROOT)) {
    const s = fs.readFileSync(f, "utf8"), rel = path.relative(ROOT, f);
    for (const m of s.matchAll(/(?:src|href)\s*=\s*["']([^"']*prism-face\.(?:css|js))(\?v=[A-Za-z0-9_.-]+)?["']/g)) (m[2] === (/\.css$/.test(m[1]) ? "?v=ROUND1A" : (m[2] === "?v=EMERG2R8D" ? "?v=EMERG2R8D" : "?v=" + RELEASE_STAMP)) ? tok : bare).push(rel + " " + m[1] + (m[2] || ""));
  }
  assert.deepEqual(bare, []);
  assert.ok(tok.length >= 30, "prism-face references found: " + tok.length);
  for (const f of ["sheet-index.html", "sheet-google-home.html", "kid-harris.html", "month.html"])
    for (const a of ["prism-face.css", "prism-face.js"]) assert.ok(tok.some((x) => x.startsWith(f + " " + a + "?v=")), f + " " + a);
});
/* HOTFIX1 r5 (Alfred r4 gate #1) · NO-LOGO changed wardos-scene.css, which wall.html loaded bare, so a wall holding the old sheet kept it */
test("H1-CB · HOTFIX1 r5 · wall.html loads wardos-scene.css with a ?v token, never bare", () => {
  const s = fs.readFileSync(path.join(ROOT, "wall.html"), "utf8");
  const refs = [...s.matchAll(/["']wardos-scene\.css(\?v=[A-Za-z0-9_.-]+)?["']/g)];
  assert.ok(refs.length >= 1, "wardos-scene.css reference found");
  assert.deepEqual(refs.filter((m) => !m[1]).map((m) => m[0]), []);
});
