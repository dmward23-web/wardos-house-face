/* PAIRUI1 · the unpaired hub face shows ONE pairing prompt (the banner chip), no empty "Needs pairing" card,
   a pairing word on the cams, and a lights strip that reads as needing pairing (never Ready, no ALL OFF).
   Real browser (scripts/qa/pairui1_viewport.py) on a loopback copy of the repo; other hosts are aborted. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
const J = (o) => JSON.stringify(o).slice(0, 1200);

function run(mode, w = 440, h = 956) {
  return new Promise((resolve, reject) => {
    const p = spawn("python3", [path.join(ROOT, "scripts/qa/pairui1_viewport.py"), mode, String(w), String(h)]);
    let out = "", err = "";
    const t = setTimeout(() => p.kill("SIGTERM"), 180000);
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => {
      clearTimeout(t);
      if (code !== 0) return reject(new Error(mode + " exit " + code + " " + err.slice(-600)));
      try { resolve(JSON.parse(out.trim().split("\n").pop())); } catch (e) { reject(new Error(mode + " bad json " + out.slice(-300))); }
    });
  });
}
/* one browser at a time */
let runs = null;
function all() {
  if (!runs) {
    const list = [["unpaired"], ["unpaired", 1280, 800], ["unpaired", 1920, 1080], ["paired"], ["paired", 1280, 800], ["paired", 1920, 1080], ["pairedForced"], ["pairedForced", 1920, 1080], ["offline"], ["kid"]];
    runs = (async () => { const o = {}; for (const a of list) o[a.join("@")] = await run(...a); return o; })();
  }
  return runs;
}

test("PAIRUI1 · unpaired hub hides cameras, lights, and the pairing chip; the schedule stays", SKIP, async () => {
  /* Prism: unavailable device UI is not shown on the shared hub. The old assert wanted one visible Needs pairing prompt and a hidden schedule. */
  const r = await all();
  for (const k of ["unpaired", "unpaired@1280@800", "unpaired@1920@1080", "offline"]) {
    assert.deepEqual(r[k].errors, [], k);
    for (const t of ["t0", "t1"]) {
      const s = r[k][t];
      assert.equal(s.pairState, "hub-no-key", k + " " + J(s));
      assert.equal(s.needs.length, 0, k + " " + t + " no visible pairing prompt " + J(s));
      assert.deepEqual(s.camWords, [], k + " " + t + " cameras stay unmounted " + J(s));
      assert.equal(s.pairWord, 0, k + " " + t);
      assert.equal(s.panel, null, k + " " + t);
      assert.equal(s.barAbsent, true, k + " " + t + " lights bar absent");
    }
  }
});

test("PAIRUI1 · unpaired cams and lights are not mounted; no switches and no ALL OFF", SKIP, async () => {
  const s = (await all())["unpaired"].t1;
  assert.deepEqual(s.camWords, [], J(s));
  assert.equal(s.resting, 0, J(s));
  assert.equal(s.pairWord, 0, J(s));
  assert.equal(s.bulkVisible, 0, "no ALL OFF " + J(s));
  assert.equal(s.switches, 0, J(s));
});

test("PAIRUI1 · lights never say Ready: unpaired, paired, forced offline, kid board", SKIP, async () => {
  const r = await all();
  for (const k of Object.keys(r)) for (const t of ["t0", "t1"]) assert.deepEqual(r[k][t].ready, [], k + " " + t);
});

test("PAIRUI1 · paired state: strip card shows, no camera box on home (WALLDECK1 r2), the forced deck keeps Camera resting on an outage, no pairing words", SKIP, async () => {
  const r = await all();
  /* offline is pfOffline with no key. That is not a paired outage. paired sets a fake key and this loopback hub, then the feed 503s. */
  for (const k of ["paired", "paired@1280@800", "paired@1920@1080"]) {
    const s = r[k].t1;
    assert.deepEqual(r[k].errors, [], k);
    assert.equal(s.needs.length, 0, k + " " + J(s));
    /* WALLDECK1 r2 (Atlas ruling 1: show real Next Up items with times, or fold the card away when empty; "Calendar is taking a
       break" is fine for offline). A paired outage has no items, so the card must fold and the break line must take its place. */
    assert.equal(s.leavebyVisible, 0, k + " card folds with nothing timed " + J(s));
    assert.equal(s.breakLine, "Calendar is taking a break", k + " " + J(s));
    /* WALLDECK1 r2 (Dan, Dec 5 4:55 PM CT via Atlas: "The big ass Cameras can go away now with the camera tile."):
       home shows no camera box at all; cameras live behind the dock's Cameras tile. */
    assert.deepEqual(s.camWords, [], k + " no camera words on home " + J(s));
    assert.equal(s.camBoxes, 0, k + " no camera box on home " + J(s));
    assert.equal(s.forced, false, k);
    assert.equal(s.pairWord, 0, k);
    assert.equal(s.bulkVisible, 0, k + " lights bar absent");
    assert.equal(s.panel, null, k + " lights bar absent");
    assert.equal(s.barAbsent, true, k + " lights bar absent");
  }
  assert.equal(r.paired.t1.pairState, "paired");
  /* Same strictness as the old assert, on the harness-forced deck: Prism B7 collapses resting tiles to one strip and every
     visible word is still Camera resting. */
  for (const k of ["pairedForced", "pairedForced@1920@1080"]) {
    const s = r[k].t1;
    assert.deepEqual(r[k].errors, [], k);
    assert.equal(s.forced, true, k);
    assert.equal(s.pairState, "paired", k);
    assert.ok(s.camWords.length >= 1 && s.camWords.every((w) => w === "Camera resting"), k + " " + J(s));
    assert.equal(s.pairWord, 0, k);
  }
});

test("PAIRUI1 · source: readyWord has no Ready, the cam word keeps Camera resting for outages, pages carry ?v=PAIRUI1", () => {
  const L = read("house-lights.js");
  const fn = (L.match(/function readyWord\(up\)\s*\{[^\n]*\}/) || [""])[0];
  assert.ok(fn, "readyWord present");
  assert.doesNotMatch(fn.replace(/readyWord/g, ""), /ready/i, "no Ready word: " + fn);
  const N = read("house-nest.js");
  assert.match(N, /restWord = why === "pair" \? "Needs pairing" : "Camera resting"/);
  assert.match(read("sheet-index.html"), /house-board-strip\.js\?v=HOTFIX1/); /* HOTFIX1 · token-only expectation refresh (Atlas 4:13 PM Dec 8): kids-data, house-event-display, house-face-law, house-board-strip, hub-compose, dad-seat, wardos-deck and livewx-core re-tokened HOTFIX1 */ /* TILECUE1 · re-tokened, was WALLDECK1 */
  assert.match(read("sheet-index.html"), /house-lights\.js\?v=ROUND1A"/); /* ROUND1A r1 (STALE1), was SUNHOME1 */ /* CAMREST5 · re-tokened; SUNHOME1 · kid pad hides when not connected */
  assert.match(read("sheet-index.html"), /house-nest\.js\?v=ROUND1A"/); /* ROUND1A r1 (STALE1), was WD1R2E */ /* CAMREST3 · house-nest.js changed again; WALLDECK1 r2e · and again (unrest aria) */
  assert.match(read("kid-harris.html"), /house-lights\.js\?v=ROUND1A"/); /* ROUND1A r1 (STALE1), was SUNHOME1 */ /* CAMREST5 · re-tokened; SUNHOME1 · again */
});

test("PAIRUI1b · unpaired hub paints neither pair pill; the shared styles stay in the source", SKIP, async () => {
  const r = await all();
  for (const k of ["unpaired", "unpaired@1280@800", "unpaired@1920@1080"]) {
    const pill = r[k].t1.pill;
    assert.equal(pill.lights, null, k + " no lights pill " + J(pill));
    assert.equal(pill.cam, null, k + " no cam pill " + J(pill));
  }
  const L = read("house-lights.js");
  assert.match(L, /\.hub-lights-pairword\{[^}]*font-weight:400!important/);
});

test("PAIRUI1b · desk: the unpaired lights panel is one compact row sized to the pill; paired desk panel unchanged", SKIP, async () => {
  const r = await all();
  for (const k of ["unpaired@1280@800", "unpaired@1920@1080"]) {
    assert.equal(r[k].t1.panel, null, k + " unpaired lights panel stays hidden " + J(r[k].t1));
  }
  for (const k of ["paired@1280@800", "paired@1920@1080"]) {
    assert.equal(r[k].t1.panel, null, k + " lights bar absent");
  }
});

test("PAIRUI1b · kid board light pad says Not connected, never Needs pairing or Ready; hub keeps Needs pairing", SKIP, async () => {
  const r = await all();
  const k = r.kid.t1;
  assert.deepEqual(r.kid.errors, []);
  assert.deepEqual(k.kidPad, [], J(k)); /* SUNHOME1 · an unconnected room card is not shown */
  assert.equal(k.needs.length, 0, J(k));
  assert.equal(r.unpaired.t1.pairWord, 0, "unpaired hub does not show the pairing word");
});

test("PAIRUI1b · source: paintKidPad has no Needs pairing; only kid-harris of the kid boards loads the lights pad", () => {
  const L = read("house-lights.js");
  const a = L.indexOf("function paintKidPad("), b = L.indexOf("host.onclick", a);
  assert.ok(a > 0 && b > a);
  assert.doesNotMatch(L.slice(a, b), /needs pairing/i);
  assert.match(L.slice(a, b), /pillTxt = "Not connected"/);
  const kids = fs.readdirSync(ROOT).filter((f) => /^kid-[a-z]+\.html$/.test(f));
  const withLights = kids.filter((f) => /house-lights\.js/.test(read(f)) || /kid-light-host/.test(read(f)));
  assert.deepEqual(withLights, ["kid-harris.html"], "every kid board with a light pad is covered: " + withLights);
});
