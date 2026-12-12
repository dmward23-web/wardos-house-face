/* HOLD1 v8 (IL-043 hub-outage-fold, IL-022 pf-offline-folds-schedule, IL-045, IL-059) · spec SPEC-HOLD1-v8 T1-T8 + erratum E1 (T7, T7b-1, T7b-2, T7c, T7d, T7k).
   Drives scripts/qa/hub_outage_hold.py (fixture hub on loopback, Qzhold rows, stamps from the page clock) and asserts on its
   counts and booleans. HOLD1_ROOT points the run at a mutant copy; HOLD1_ONLY limits the groups (comma list). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.HOLD1_ROOT || path.resolve(here, "../..");
const noBrowser = !!process.env.QA_NO_BROWSER;
let R = null;
function run() {
  if (R) return R;
  const py = process.env.HOLD1_PY || "python3";
  const r = spawnSync(py, [path.join(here, "hub_outage_hold.py"), ROOT, process.env.HOLD1_ONLY || ""], { encoding: "utf8", timeout: 3600000, maxBuffer: 64 << 20 });
  const line = (r.stdout || "").trim().split("\n").pop();
  try { R = JSON.parse(line); } catch (e) { throw new Error("harness: no JSON (exit " + r.status + "): " + String(r.stderr || "").slice(-600)); }
  return R;
}
const opt = { skip: noBrowser ? "QA_NO_BROWSER" : false, timeout: 3700000 };
const ANCHORED = (s) => s !== "wall";            /* wall.html has no schedule rows and no cue anchor */
const KIDB = (s) => /^k\d$/.test(s);
const ROWS = (s, p) => s === "hub" || s === "phone" ? p.timed : s === "dad" ? p.qz : KIDB(s) ? p.mountsFull : 0;
const clean = (p, m) => { assert.equal(p.storeHits, 0, m + " storage"); assert.equal(p.caches, 0, m + " caches"); assert.equal(p.idb, 0, m + " indexedDB"); if (p.navs !== undefined) assert.equal(p.navs, 1, m + " same document (no reload)"); };
const AS_OF = /^As of \d{1,2}:\d{2} (AM|PM)$/;
const AINS_ASOF = "Schedule may be out of date";   /* LIVEFIX3 Ainsley law: no digit or time in her schedule section; p.ains is a boolean from the page */
const asOfN = (p) => p.asOfText + p.offText + (p.ainsText || 0);
const ONLY = process.env.HOLD1_ONLY ? process.env.HOLD1_ONLY.split(",") : null;
/* a mutant run may limit the groups; a test whose groups were not run is skipped there (the full gate run sets no limit) */
function need(t, groups) { if (!ONLY || groups.some((g) => ONLY.includes(g))) return true; t.skip("group not in HOLD1_ONLY"); return false; }
function pick(key) { const r = run(); if (!(key in r)) throw new Error("missing " + key); return r[key]; }
function surfaces() { return run().surfaces; }

function cueOk(p, m) {
  assert.equal(p.cues, 1, m + " one cue node");
  assert.equal(p.cueVis, 1, m + " cue shows");
  assert.equal(asOfN(p), 1, m + " one as-of text on the page");
  if (p.ains) assert.doesNotMatch(p.cueText, /\d/, m + " no digit in the cue on her board");
  if (p.ains) { assert.ok(p.cueSeenEver > 0, m + " cue watcher saw the cue"); assert.equal(p.cueDigitEver, 0, m + " no digit ever painted in her cue (pre-boot included)"); }
  assert.ok(p.cuePx >= 16, m + " cue px " + p.cuePx);
  assert.equal(p.cueOverlap, 0, m + " cue overlaps text");
  assert.equal(p.cueInView, true, m + " cue in view");
  assert.equal(p.cueCut, false, m + " cue cut");
  assert.equal(p.cueAria, true, m + " aria-label = text");
}
function noCue(p, m) {
  assert.equal(p.cueVis, 0, m + " cue hidden");
  assert.equal(asOfN(p), 0, m + " no as-of text");
  assert.equal(p.flag, false, m + " data-pf-asof-on clear");
}
function gone(p, s, m) {
  assert.equal(p.qz, 0, m + " Qzhold rows gone");
  assert.equal(p.mountsFull, 0, m + " private mounts empty");
  noCue(p, m);
  if (s === "hub" || s === "phone") { assert.equal(p.folded, true, m + " hub card folded"); assert.equal(p.timed, 0, m + " timed"); assert.equal(p.layDomQz, 0, m + " strip DOM cleared"); }
}
function dadGeo(p, m, wall) {
  const d = p.dad; assert.ok(d, m + " dad seat");
  assert.equal(d.cueHitsFoot, false, m + " cue hits foot");
  assert.equal(d.cueHitsWeek, false, m + " cue hits week grid");
  assert.equal(d.glyphClear, true, m + " foot glyphs left of the cue");
  assert.equal(String(d.cueZ), "2", m + " cue z-index");
  assert.equal(p.asofW, p.cueW + "px", m + " --pf-asof-w = cue width");
  if (d.footVis) { assert.equal(d.footFitsX, true, m + " foot clips x"); assert.equal(d.footFitsY, true, m + " foot clips y"); assert.ok(d.footPx >= 16, m + " foot px"); }
  if (wall) {
    assert.equal(d.cueRightSafe, true, m + " cue inside the 48 px safe area");
    assert.ok(d.bottom <= 1080, m + " seat bottom " + d.bottom);
    assert.ok(Math.abs(d.seat.w - 1824) <= 1, m + " seat row 1824");
    if (d.footVis) {
      const fc = (d.foot.t + d.foot.b) / 2, cc = (p.cueR.t + p.cueR.b) / 2;
      assert.ok(Math.abs(fc - cc) <= d.foot.h / 2 + 2, m + " cue on the foot row");
      assert.ok(Math.abs(p.cueR.r - d.seat.r) <= 2, m + " cue at the right end of the row");
    }
  } else if (d.footVis) {
    assert.ok(d.foot.r <= p.cueR.l + 0.5, m + " portrait: foot column 1, cue column 2");
  } else if (!d.pairVis && d.musicB > 0) {
    assert.ok(p.cueR.t >= d.musicB - 1, m + " portrait: cue stays in cue row below music when pair and foot are hidden");
  }
}

test("T1 · all 7 surfaces at 7:00 AM and 5:10 PM hold their rows through 530 (3 min), the 6 s timeout and a dropped connection, with one quiet cue", opt, (t) => {
  if (!need(t, ["t1"])) return;
  for (const s of surfaces()) for (const sk of ["am", "pm"]) {
    const o = pick("t1." + s + "." + sk), m = s + "." + sk;
    assert.ok(ROWS(s, o.up) > 0 || s === "wall", m + " rows at boot");
    noCue(o.up, m + " up"); clean(o.up, m + " up");
    const want = "As of " + (sk === "am" ? "6:53 AM" : "5:03 PM");
    for (const h of ["h530", "h530r", "hTo", "hDrop"]) {
      const p = o[h], mm = m + " " + h;
      assert.equal(ROWS(s, p), ROWS(s, o.up), mm + " rows kept");
      assert.equal(p.qz, o.up.qz, mm + " Qzhold text kept");
      assert.equal(p.folded, false, mm + " folded"); assert.equal(p.pfOffline, false, mm + " pf-offline");
      clean(p, mm);
      if (ANCHORED(s) && p.ains) { cueOk(p, mm); assert.equal(p.cueText, AINS_ASOF, mm + " her label"); assert.equal(p.cueSrc, "payload", mm + " src"); }
      else if (ANCHORED(s)) { cueOk(p, mm); assert.match(p.cueText, AS_OF, mm); assert.equal(p.cueSrc, "payload", mm + " src"); if (h !== "hTo" && h !== "hDrop") assert.equal(p.cueText, want, mm + " label"); }
      else assert.equal(p.cues + p.asOfText, 0, mm + " wall has no cue");
      if (s === "dad") { assert.equal(p.flag, true, mm + " flag"); dadGeo(p, mm, true); assert.ok(p.dad.footVis && p.dad.footLen >= 193, mm + " live-length foot"); assert.ok(p.dad.footPx >= 18, mm + " foot 18 px under the cue (Alfred v8 note 1)"); }
    }
    for (const b of ["b1", "b2", "b3"]) { const p = o[b]; noCue(p, m + " " + b); assert.equal(ROWS(s, p), ROWS(s, o.up), m + " " + b + " rows"); assert.equal(p.asofW, "", m + " " + b + " width var cleared"); }
  }
});

test("B2/B3 seam · a page-wide pf-offline set by another reader never folds the hub card or hides kid mounts that have data", opt, (t) => {
  if (!need(t, ["t1"])) return;
  const h = pick("t1.hub.am"); assert.equal(h.seamOff.folded, false, "hub folded on pf-offline"); assert.equal(h.seamOff.timed, h.up.timed, "hub rows");
  const k = pick("t1.k1.am"); assert.equal(k.seamOff.mountsFull, k.up.mountsFull, "kid mounts hidden on pf-offline");
});

test("T5 · a row that passes while held drops on the 60 s tick; later rows stay", opt, (t) => {
  if (!need(t, ["t1"])) return;
  for (const s of ["hub", "phone"]) { const q = pick("t1." + s + ".am").h530; assert.equal(q.alpha, true, s + " row seen before it passes"); assert.equal(q.omega, true, s + " later row seen while held"); const p = pick("t1." + s + ".am").t5; assert.equal(p.alpha, false, s + " passed row"); assert.equal(p.omega, true, s + " later row"); cueOk(p, s + " t5"); }
});

test("T1b · mixed: cal-live held, kids-week never answered: rows with data stay, kids-week mounts stay hidden", opt, (t) => {
  if (!need(t, ["t1b"])) return;
  const h = pick("t1b.hub"); assert.equal(h.held.timed, h.up.timed, "hub rows"); assert.equal(h.held.offKw, true, "pf-off-kids-week"); assert.equal(h.held.folded, false, "hub not folded"); cueOk(h.held, "hub");
  const d = pick("t1b.dad"); assert.equal(d.held.qz, d.up.qz, "dad rows"); assert.ok(d.held.qz > 0, "dad rows > 0"); cueOk(d.held, "dad");
  const k = pick("t1b.k1"); assert.equal(k.held.mountsFull, 0, "kid mounts hidden"); assert.equal(k.held.offKw, true, "kid pf-off-kids-week");
  /* the kids-week mounts are hidden by their own feed's flag (display none), not by a page-wide pf-offline the page never sets here */
  assert.equal(k.held.mountsShown, 0, "kid mounts display none"); assert.ok(k.held.mountsAll > 0, "kid mounts exist");
  clean(h.held, "t1b hub"); clean(d.held, "t1b dad"); clean(k.held, "t1b k1");
});

test("T1c · each calendar feed held alone shows its own stamp", opt, (t) => {
  if (!need(t, ["t1c"])) return;
  for (const n of ["cal-live", "kids-week", "cal-months"]) { const p = pick("t1c." + n); cueOk(p, n); assert.equal(p.cueText, "As of " + p.want, n); }
});

test("T1d · oldest held stamp wins (9:23 vs 11:31)", opt, (t) => {
  if (!need(t, ["t1d"])) return;
  noCue(pick("t1d.up"), "137 min live");
  const p = pick("t1d.held"); cueOk(p, "held"); assert.equal(p.cueText, "As of 9:23 AM");
});

test("T2b/T2c · live 149 min shows no cue, 151 min does; a held copy with no stamp reads Hub offline", opt, (t) => {
  if (!need(t, ["t2b", "t2c"])) return;
  noCue(pick("t2b.149"), "149"); const p = pick("t2b.151"); cueOk(p, "151"); assert.equal(p.cueText, "As of 4:29 AM");
  const c = pick("t2c"); cueOk(c, "t2c"); assert.equal(c.cueText, "Hub offline"); assert.equal(c.cueSrc, "none");
});

test("T8 · clock skew ±10 min: rows hold and the label is the payload stamp", opt, (t) => {
  if (!need(t, ["t8"])) return;
  for (const k of ["ahead", "behind"]) { const p = pick("t8." + k); cueOk(p, k); assert.equal(p.cueText, "As of " + p.want, k); assert.ok(p.timed > 0, k + " rows"); assert.equal(p.folded, false, k); }
});

test("T1e · Dad on the wall and in portrait: foot hidden and full, label flip re-measures, recover and old-live-to-fresh clear the flag", opt, (t) => {
  if (!need(t, ["t1e"])) return;
  for (const vk of ["wall", "port"]) {
    for (const fk of ["none", "long"]) {
      const o = pick("t1e." + vk + "." + fk), m = vk + "." + fk;
      noCue(o.up, m + " up");
      cueOk(o.held, m + " held"); assert.equal(o.held.flag, true, m + " flag"); dadGeo(o.held, m + " held", vk === "wall");
      assert.equal(o.held.dad.footVis, fk === "long", m + " foot shown");
      cueOk(o.flip, m + " flip"); assert.equal(o.flip.cueText, "Hub offline", m + " flip label"); dadGeo(o.flip, m + " flip", vk === "wall");
      noCue(o.back, m + " back"); assert.equal(o.back.asofW, "", m + " back width");
    }
    const o = pick("t1e." + vk + ".old"); cueOk(o.old, vk + " old live"); assert.equal(o.old.flag, true); dadGeo(o.old, vk + " old", vk === "wall");
    noCue(o.fresh, vk + " fresh");
    if (vk === "wall") assert.ok(o.fresh.dad.foot.w > o.old.dad.foot.w + 40, "foot takes the full row back");
  }
  const ph = pick("t1e.phone.none");
  noCue(ph.up, "phone.none up");
  assert.equal(ph.held.dad.pairVis, false, "phone.none pair hidden");
  assert.equal(ph.held.dad.footVis, false, "phone.none foot hidden");
  assert.ok(ph.held.dad.musicB > 0, "phone.none music visible");
  assert.ok(ph.held.cueR && ph.held.cueR.t >= ph.held.dad.musicB - 1, "phone.none cue stays in cue row below music (kills M17)");
});

test("T3 · cold boot with the hub down fails closed on all 7, and an unpaired device shows nothing", opt, (t) => {
  if (!need(t, ["t3", "unpaired"])) return;
  for (const s of surfaces()) { gone(pick("t3." + s), s, "t3 " + s); gone(pick("unp." + s), s, "unpaired " + s); }
});

test("T3b · 401, 403 and a 401 with loads in flight clear every surface at once; a later 200 brings rows back", opt, (t) => {
  if (!need(t, ["t3b"])) return;
  for (const s of surfaces()) {
    const o = pick("t3b." + s);
    for (const k of ["r401", "r403", "inflight"]) { gone(o[k], s, s + " " + k); assert.equal(o[k].revokedAttr, true, s + " " + k + " data-pf-revoked"); assert.equal(o[k].kidData, false, s + " " + k + " kid data"); if (s === "dad") assert.equal(o[k].dad.nextBoot, true, s + " " + k + " boot markup"); }
    assert.equal(o.f401["cal-live"], "503:offline", s + " feed refused while revoked");
    for (const k of ["back", "back2"]) { assert.equal(o[k].revokedAttr, false, s + " " + k); assert.equal(ROWS(s, o[k]), ROWS(s, o.up), s + " " + k + " rows"); }
  }
});

test("T3b seams · Dad and kids-data never store an answer that lands while the key is refused", opt, (t) => {
  if (!need(t, ["seam"])) return;
  const d = pick("seam.dad"); assert.ok(d.up.dad.weekRows > 0, "dad rows first"); assert.equal(d.blank.dad.weekRows, 0, "blank"); assert.equal(d.after.dad.weekRows, 0, "dad stored a refused answer"); assert.equal(d.after.dad.nextBoot, true);
  const k = pick("seam.k1"); assert.ok(k.up.mountsFull > 0, "kid mounts first"); assert.equal(k.blank.mountsFull, 0, "kid blank"); assert.equal(k.got, false, "kids-data handed back a refused answer");
  assert.equal(k.got2, false, "kids-data race path handed back its copy while refused");
  assert.equal(k.viewCleared, true, "kids-data privatefeed:view listener clears and reboots");
});

test("T1f · 530 for 10 minutes then 200 across all 7 surfaces: the card stays painted every minute, cue while down, gone after", opt, (t) => {
  if (!need(t, ["t1f"])) return;
  for (const s of surfaces()) {
    const o = pick("t1f." + s);
    if (ANCHORED(s)) assert.ok(ROWS(s, o.up) > 0, s + " rows at boot");
    noCue(o.up, s + " up");
    assert.equal(o.each.length, 10, s + " ten minutes probed");
    o.each.forEach((p, i) => {
      const m = s + " min " + (i + 1);
      assert.equal(ROWS(s, p), ROWS(s, o.up), m + " rows"); assert.equal(p.qz, o.up.qz, m + " Qzhold text"); assert.equal(p.folded, false, m + " folded"); clean(p, m);
      if (ANCHORED(s)) cueOk(p, m); else { assert.equal(p.cues, 0, m + " wall no cue"); assert.equal(p.fs["cal-live"], "held", m + " wall cal-live held"); }
    });
    assert.equal(ROWS(s, o.back), ROWS(s, o.up), s + " back rows"); noCue(o.back, s + " back");
    assert.equal(o.back.fs["cal-live"], "live", s + " back cal-live live");
  }
});

test("T1frz · 9-minute hub freeze (hung polls hitting 6 s abort) then 200 across all 7 surfaces: rows stay painted with cue, recover on 200", opt, (t) => {
  if (!need(t, ["t1frz"])) return;
  for (const s of surfaces()) {
    const o = pick("t1frz." + s);
    if (ANCHORED(s)) assert.ok(ROWS(s, o.up) > 0, s + " rows at boot");
    noCue(o.up, s + " up");
    assert.equal(o.each.length, 3, s + " freeze probes (1m, 5m, 9m)");
    o.each.forEach((p, i) => {
      const m = s + " frz#" + (i + 1);
      assert.equal(ROWS(s, p), ROWS(s, o.up), m + " rows"); assert.equal(p.qz, o.up.qz, m + " Qzhold text"); assert.equal(p.folded, false, m + " folded"); clean(p, m);
      if (ANCHORED(s)) cueOk(p, m); else { assert.equal(p.cues, 0, m + " wall no cue"); assert.equal(p.fs["cal-live"], "held", m + " wall cal-live held"); }
    });
    assert.equal(ROWS(s, o.back), ROWS(s, o.up), s + " back rows"); noCue(o.back, s + " back");
    assert.equal(o.back.fs["cal-live"], "live", s + " back cal-live live");
  }
});

/* HOLD1 E1 (Atlas 09:45 Dec 10): no 6 h fold while the hub is down; across CT midnight only today's rows; none for today = fold */
test("T7 · a held copy 6 h 1 m old on the same CT day keeps every surface painted with the cue; the feed answers 530", opt, (t) => {
  if (!need(t, ["t7"])) return;
  for (const s of surfaces()) {
    const o = pick("t7." + s);
    for (const k of ["aged", "aged2"]) {
      const p = o[k], m = "t7 " + s + " " + k;
      if (s !== "wall") { assert.ok(ROWS(s, o.held) > 0, m + " held rows"); assert.equal(ROWS(s, p), ROWS(s, o.held), m + " rows kept"); assert.equal(p.qz, o.held.qz, m + " Qzhold text kept"); }
      if (ANCHORED(s)) { cueOk(p, m); if (p.ains) assert.equal(p.cueText, AINS_ASOF, m + " her label"); else assert.equal(p.cueText, "As of 6:53 AM", m + " label"); }
      assert.equal(p.droppedAttr, false, m + " data-pf-dropped"); assert.equal(p.dropped, false, m + " PrivateFeed.dropped()");
      assert.equal(p.folded, false, m + " folded"); clean(p, m);
    }
    /* E1r2: the feed is down (530); a held copy is handed out as 200 with PrivateFeed status "held" (09:45 (a)); a feed this
       page never held answers 503 with status "offline". Never "live": that would mean the hub answered. */
    assert.equal(o.fetch["cal-live"], "200:held", s + " cal-live handed out held, not live");
    for (const n of ["kids-week", "cal-months"]) assert.ok(o.fetch[n] === "200:held" || o.fetch[n] === "503:offline", s + " " + n + " held or offline: " + o.fetch[n]);
  }
});

/* HOLD1 E2 · Q3 ruled (a) (Atlas, Dec 10): DAYROLL1 (house-fresh.js) stays. Hub, phone, Dad and the 3 kid boards reload once at CT
   midnight (a fresh= navigation) and, with the hub down, cold-boot fail-closed blank: nothing held survives a reload (PFCACHE1).
   Only the wall (no house-fresh.js) keeps the held copy, re-cut to today. The re-cut itself is asserted on the wall's shim. */
const DAYROLL = (s) => s !== "wall";
function cleanS(p, m, s) {
  assert.equal(p.storeHits, 0, m + " storage"); assert.equal(p.caches, 0, m + " caches"); assert.equal(p.idb, 0, m + " indexedDB");
  /* navs = new documents + 100 per main-frame navigation event whose URL has fresh=. The Dad sheet's own same-document history
     update keeps fresh= in the URL and fires a second event (202), so: exactly 2 documents (open + one reload), and fresh= seen. */
  if (DAYROLL(s)) assert.ok(p.navs % 100 === 2 && p.navs >= 102, m + " exactly one fresh reload at midnight (navs " + p.navs + ")");
  else assert.equal(p.navs, 1, m + " same document (no reload)");
}
function rolledBlank(o, s, m) {
  for (const k of ["mid", "mid2"]) { const p = o[k], mm = m + " " + k; gone(p, s, mm + " (reloaded, hub down: fail-closed blank)"); cleanS(p, mm, s); }
  assert.equal(o.shim.cal, false, m + " nothing held after the reload"); assert.equal(o.shim.calN, 0, m + " no rows handed out");
}

test("T7b-1 · held across CT midnight with rows for today: the wall keeps only today's row; the 6 reloading surfaces go fail-closed blank", opt, (t) => {
  if (!need(t, ["t7b"])) return;
  for (const s of surfaces()) {
    const o = pick("t7b1." + s), sh = o.shim, m0 = "t7b1 " + s;
    if (ANCHORED(s)) assert.ok(ROWS(s, o.held) > 0, m0 + " held rows before midnight");
    if (DAYROLL(s)) { rolledBlank(o, s, m0); continue; }
    assert.equal(sh.cal, true, m0 + " cal view handed out"); assert.equal(sh.dropCal, false, m0 + " cal-live kept");
    assert.equal(sh.gamma, true, m0 + " view today row"); assert.equal(sh.alpha, false, m0 + " view yesterday row"); assert.equal(sh.omega, false, m0 + " view later-day row"); assert.equal(sh.calN, 1, m0 + " view rows");
    assert.equal(o.mid.dropKw, true, m0 + " kids-week dropped by 60 s ageRule before refetch");
    assert.ok(Array.isArray(o.midViews) && o.midViews.includes("cal-live"), m0 + " privatefeed:view fired for cal-live at midnight");
    assert.equal(sh.dropKw, true, m0 + " kids-week (no row for today) dropped");
    for (const k of ["mid", "mid2"]) cleanS(o[k], m0 + " " + k, s);
  }
});

test("T7b-2 · held across CT midnight with no rows for today: the wall drops it; the 6 reloading surfaces go fail-closed blank", opt, (t) => {
  if (!need(t, ["t7b"])) return;
  for (const s of surfaces()) {
    const o = pick("t7b2." + s), m0 = "t7b2 " + s; if (ANCHORED(s)) assert.ok(ROWS(s, o.held) > 0, m0 + " held rows");
    if (DAYROLL(s)) { rolledBlank(o, s, m0); continue; }
    assert.equal(o.shim.dropCal, true, m0 + " cal-live dropped"); assert.equal(o.shim.cal, false, m0 + " nothing handed out");
    for (const k of ["mid", "mid2"]) { assert.equal(o[k].droppedAttr, true, m0 + " " + k + " data-pf-dropped"); cleanS(o[k], m0 + " " + k, s); }
  }
});

test("T7b-3 · rows that span today (all-day date-only, timed overnight) and a dated kids-week queue row survive midnight on the wall; the 6 reloading surfaces go fail-closed blank", opt, (t) => {
  if (!need(t, ["t7b"])) return;
  for (const s of surfaces()) {
    const o = pick("t7b3." + s), L = pick("t7b3live." + s), sh = o.shim, m0 = "t7b3 " + s;
    assert.equal(L.shim.calN, 3, m0 + " live control rows");
    if (DAYROLL(s)) { rolledBlank(o, s, m0); continue; }
    assert.equal(sh.alpha, true, m0 + " all-day span kept"); assert.equal(sh.gamma, true, m0 + " timed span kept"); assert.equal(sh.omega, false, m0 + " later day gone"); assert.equal(sh.calN, 2, m0 + " view rows");
    assert.equal(sh.dropCal, false, m0 + " cal-live kept"); assert.equal(sh.dropKw, false, m0 + " kids-week kept (queue row today)");
    assert.equal(sh.kwQ, 1, m0 + " queue row kept"); assert.equal(sh.kwToday, 0, m0 + " yesterday's pre-rendered today lists blanked");
    assert.equal(sh.kwHot, 0, m0 + " yesterday's pre-rendered next-up blanked");
    assert.equal(o.mid2.droppedAttr, false, m0 + " data-pf-dropped"); cleanS(o.mid2, m0, s);
  }
});

/* HOLD1 E2 (Atlas ruling, Dec 10): a live 200 payload over 6 h old never folds; it keeps today's rows with the "As of" cue. */
test("T7c · a LIVE payload 6 h 1 m old keeps painting today's rows with the As-of cue (no age fold)", opt, (t) => {
  if (!need(t, ["t7c"])) return;
  for (const s of ["hub", "phone"]) { const p = pick("t7c." + s); assert.ok(p.qz > 0, s + " rows kept"); assert.ok(p.timed > 0, s + " timed"); cueOk(p, s); clean(p, s); }
});

/* HOLD1 E2 (Atlas law 8ac1030a, 09:53): a live 200 stamped on the previous CT day gets the same midnight re-cut as a held copy. */
test("T7e · a LIVE answer stamped yesterday at 12:05 AM: only today's rows paint; with none for today it folds (hub, phone, Dad)", opt, (t) => {
  if (!need(t, ["t7e"])) return;
  for (const s of ["hub", "phone", "dad"]) {
    const a = pick("t7e1." + s), p = a.p, m = "t7e1 " + s;
    assert.equal(a.shim.calN, 1, m + " one row handed out"); assert.equal(a.shim.dropCal, false, m + " cal-live kept");
    assert.equal(p.droppedAttr, false, m + " data-pf-dropped"); clean(p, m); noCue(p, m);
    if (s === "dad") { assert.equal(p.gammaB, true, m + " today's row"); assert.equal(p.alphaB, false, m + " yesterday's row"); assert.equal(p.omegaB, false, m + " later day"); }
    else { assert.equal(p.gamma, true, m + " today's row"); assert.equal(p.alphaB, false, m + " yesterday's row"); assert.equal(p.omegaB, false, m + " later day"); }
    if (s === "hub") { const sp = a.sup; assert.equal(sp.status, "live", m + " sup status"); assert.equal(sp.why, "superseded", m + " sup why"); assert.equal(sp.evs, 1, m + " sup re-cut row count"); assert.equal(sp.gamma, true, m + " sup today row"); assert.equal(sp.alpha, false, m + " sup yesterday row stripped"); assert.equal(sp.omega, false, m + " sup later day stripped"); }
    const b = pick("t7e2." + s), q = b.p, n = "t7e2 " + s;
    assert.equal(b.shim.dropCal, true, n + " cal-live dropped"); assert.equal(q.droppedAttr, true, n + " honest fold flagged (data-pf-dropped)"); assert.ok(b.shim.cal === false || b.shim.calN === 0, n + " nothing handed out on a fresh fetch: " + b.shim.calN); assert.equal(q.qz, 0, n + " no Qzhold rows"); noCue(q, n); clean(q, n);
  }
});

test("T7d · after T7b-1 the feed answers 200: the full live payload comes back, cue gone (all 7; the 6 reloaded surfaces repaint without another reload)", opt, (t) => {
  if (!need(t, ["t7b"])) return;
  for (const s of surfaces()) {
    const o = pick("t7b1." + s), p = o.back, sh = o.shimBack, m = "t7d " + s;
    assert.equal(sh.calN, 3, m + " live rows (not the held view)"); assert.equal(sh.omega, true, m + " later-day row back"); assert.equal(sh.dropCal, false, m + " cal-live"); assert.equal(p.fs["cal-live"], "live", m + " cal-live status live");
    noCue(p, m); cleanS(p, m, s);
    if (s === "hub" || s === "phone") assert.equal(p.gamma, true, m + " row");
    if (s === "dad") assert.equal(p.gammaB, true, m + " row");
    if (KIDB(s)) assert.ok(p.mountsFull > 0, m + " kid mounts repainted");
  }
});

test("T7k · kid boards with no refetch: held up to midnight, then the 60 s tick alone drops them; the embedded copy is never used", opt, (t) => {
  if (!need(t, ["t7k"])) return;
  for (const s of surfaces().filter(KIDB)) {
    const o = pick("t7k." + s);
    assert.ok(o.held.mountsFull > 0 && o.pre.mountsFull > 0, s + " held");
    cueOk(o.held, s + " held cue"); cueOk(o.pre, s + " pre cue");
    gone(o.aged, s, "t7k " + s); assert.equal(o.aged.kidData, false, s + " kid data"); assert.equal(o.got, false, s + " embedded used");
  }
  const w = pick("t7k.wall");
  assert.equal(w.pre.dropKw, false, "t7k wall pre-midnight still held");
  assert.equal(w.aged.dropKw, true, "t7k wall 60 s timer alone drops kids-week at midnight");
  clean(w.aged, "t7k wall");
});

test("T6 · one unpinned load on the real clock: rows, no cue; held: one cue", opt, (t) => {
  if (!need(t, ["t6"])) return;
  const p = pick("t6"); assert.ok(p.timed > 0, "rows"); noCue(p, "real");
  cueOk(pick("t6.held"), "real held");
});
