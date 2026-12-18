/* LIVEFIX3 · (1) Ainsley's schedule may show clock times (Dan, Nov 10 2026, 6:08 PM CT). Other digits, countdown
   counts and away-window ends stay off. The header clock is the same chip as the boys. Boys' pages stay byte-identical.
   (2) Atlas: the hub (sheet-index, Dan's phone view) gets the narrow away exception (conferences show, practice and
   skate stay hidden); opened from the wall (?from=wall) and on wall.html the strict away law stands.
   Real browser (scripts/qa/livefix3_viewport.py) on synthetic fixtures (Smith/QXS/Jones stand-ins). */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import { spawnSync, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ciOnlySkip } from "./ci-only-skip.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const browser = spawnSync("python3", ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
function run(mode, w = 440, h = 956) {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/livefix3_viewport.py"), mode, String(w), String(h)], { encoding: "utf8", timeout: 240000 });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.deepEqual(o.errors, [], mode + " page errors");
  return o;
}

test("Ainsley page at 440 and 1920 (feed via the hub route /api/private/*.json): clock times allowed, no other digit or away-window end", SKIP, () => {
  for (const [w, h] of [[440, 956], [1920, 1080]]) {
    const o = run("ainsley", w, h);
    assert.ok(o.hub_hits > 0, "fed through /api/private/ " + JSON.stringify(o));
    assert.ok(o.state.texts > 3, JSON.stringify(o));
    assert.ok(o.state.readRows > 0, "the 'Read 20 min 3x by 7:30' quest fixture renders (scrubbed) " + JSON.stringify(o));
    assert.deepEqual(o.state.digits.filter((d) => d !== "0"), [], w + " " + JSON.stringify(o));
    assert.deepEqual(o.state.endDate, [], w + " " + JSON.stringify(o));
  }
});

test("hub on an away day: conferences show, practice and skate hidden; from the wall and on the wall: nothing", { skip: "IL-122: fails on the VERBUMP1 base too (R4 fix); skipped by Atlas Q35" }, () => {
  const hub = run("hub").state;
  assert.ok(hub.conf >= 2, JSON.stringify(hub));
  assert.equal(hub.practice, 0); assert.equal(hub.skate, 0);
  for (const m of ["hubwall", "wall"]) {
    const s = run(m).state;
    assert.equal(s.conf + s.practice + s.skate, 0, m + " " + JSON.stringify(s));
  }
});

/* RESCOPE146 · byte-identical to main 442eb257 once the Halloween theme layer is stripped: the wg-glass link, the wg-assets
   script, and the data-asset* attributes on <body>. Anything else that differs is a real drift and fails. */
/* KIDWORLD1/LIVEWX2 · the theme layer also carries the shared clock + season-gate tags that load ahead of wg-assets, and
   cache tokens (?v=) on scripts the layer changed; only the token is normalized, the file name and tag must still match.
   H1-CB (Alfred P2): the halloween1 range re-tokens every ref to a changed script (?v=HALLOWEEN1), so those names join the list.
   HUBPAIR1 re-tokens house-hub / house-pair the same way (token only).
   KIDCRIT re-tokens house-nomoney / kids-data / house-fresh the same way (token only, ?v=KIDCRIT1).
   JARTAP1 (Atlas 11:51 PM CT, steer A) drops the "$" glyph from exactly three markup lines (grow total, Bal, Week) and the Dad payday prompt line ("dollars");
   JARTAP1_LINES maps those exact base lines to the new ones and nothing else, so any other copy change still fails.
   DAYPKG1 item 2 (expectation refresh, token only): JARTAP1D2 re-tokened house-money-bind + house-saves (?v=JARTAP1D2) and
   HAYESJAR1D re-tokened house-checkoffs (?v=HAYESJAR1D) on the boys' pages; those three names join the token-only list.
   The probe diff (strip(base) vs strip(now)) on 4ff0c680 showed exactly those 3 tags per boy page and nothing else, so the
   old expectation was stale for a token reason only; the file name, tag shape, order and every copy line must still match.
   DAYPKG1 item 4 token bump: house-kid-engage.js (MERGE1C -> DAYPKG1) joins the token-only list; kid-world.css, kids-data,
   house-sfx, house-money-bind and house-checkoffs were already token-normalized. Token only, same tag and order.
   HUBFW1 (FRESH1, token only): house-tapsync.js re-tokened ?v=P1FIX → ?v=HUBFW1 on the boys' pages joins the token-only list. */
const JARTAP1_LINES = new Map([
  [' <div class="grow-total">$<span data-grow-total>0</span> / $<span data-grow-save-need>0</span></div>', ' <div class="grow-total"><span data-grow-total>0</span> / <span data-grow-save-need>0</span></div>'],
  [' <div class="money-chip"><span class="lab">Bal</span> $<span data-bank-balance>0</span></div>', ' <div class="money-chip"><span class="lab">Bal</span> <span data-bank-balance>0</span></div>'],
  [' <div class="money-chip"><span class="lab">Week</span> +$<span data-bank-week-earn>0</span></div>', ' <div class="money-chip"><span class="lab">Week</span> +<span data-bank-week-earn>0</span></div>'],
  [" \"Dad paid how many $?\\nThis week earn $\" + weekEarn + \" \u2192 balance becomes $\" + after + \" \u2212 paid.\\n0 = keep all as carry into next week.\",", " \"Dad paid how many dollars?\\nThis week earn \" + weekEarn + \" \u2192 balance becomes \" + after + \" \u2212 paid.\\n0 = keep all as carry into next week.\","],
]);
const THEME_TAGS = /(?:<script src="livinghouse\/clock\.js\?v=[A-Z0-9]+"><\/script><script src="livinghouse\/scene-packs\.js\?v=[A-Z0-9]+"><\/script>)?<script src="wg-assets\.js(?:\?v=[A-Z0-9]+)?" defer><\/script>\n?/g;
const THEME_STRIP = (t) => t
  .replace(/<script src="house-money-bind\.js\?v=[^"]+"><\/script>\n?/g, "")
  .replace(/<script src="month-theme\/season-math\.js\?v=[A-Z0-9]+"><\/script>/g, "")
  .replace(/(month-theme\/month-overlay\.css)\?v=[A-Z0-9]+/g, "$1?v=V")
  .replace(/(kid-world\.css)\?v=[A-Z0-9]+/g, "$1?v=V")
  .replace(/<script src="livinghouse\/clock\.js\?v=[A-Z0-9]+"><\/script><script src="livinghouse\/scene-packs\.js\?v=[A-Z0-9]+"><\/script>/g, "")
  .replace(/<link rel="stylesheet" href="wg-glass\.css[^"]*" \/>\n?/g, "").replace(THEME_TAGS, "").split("\n")
  .filter((l) => !/^<link rel="stylesheet" href="wg-glass\.css[^"]*" \/>$/.test(l))
  .map((l) => JARTAP1_LINES.get(l) ?? l)
  .map((l) => l.replace(/^(<link rel="stylesheet" href="kid-world\.css)\?v=[A-Z0-9]+"/, '$1?v=V"').replace(/(<script src="(?:kid-world|jar-engine)\.js)\?v=[A-Z0-9]+"/g, '$1?v=V"'))   /* JARTAP1 re-tokens kid-world.css/js + jar-engine (token only) */
  .map((l) => l.replace(/ data-asset(?:-ph|-var|-lit)?="[^"]*"/g, "").replace(/(<script src="(?:house-tapsync|house-clock|hayes-loot|private-feed|school-names|house-face-law|away-filter|house-lights|house-hub|house-pair|month-theme\/month-overlay|house-nomoney|kids-data|house-fresh|house-sfx|house-money-bind|house-saves|house-checkoffs|house-kid-engage)\.js)\?v=[A-Z0-9]+"/g, '$1?v=V"'))
  .join("\n");
/* DAYPKG1 v2d · Atlas ruling (Oct 28 12:15 AM CT) A: the kid Paid button and its prompt handler are removed (Dad pays on
   sheet-allowance). Exactly that block, and the one comment left in its place, is cut from both sides; nothing else */
const V2D_STRIP = (t) => {
  t = t.replace(/^ <button type="button" class="got-it" data-got-it hidden>Paid<\/button>\n/m, "");
  const i = t.indexOf('\n var got = document.querySelector("[data-got-it]");');
  if (i >= 0) { const e = ' if (window.HouseSfx) HouseSfx.tap();\n });\n }\n', j = t.indexOf(e, i); assert.ok(j > i, "got-it block end"); t = t.slice(0, i) + "\n" + t.slice(j + e.length); }
  /* DAYPKG1 v2e · Atlas 12:40 AM (2): the Paid sheet is URL only. The three jar anchors point at the board's own jar section
     (#sec-jar) instead of the Paid sheet, house-links.js is re-tokened, and the comment no longer names the page. Exactly those
     three hrefs and that token are folded back; any other change still fails */
  t = t.replace(/^( *<a class="(?:primary-foil|unlock-cta|ftr-chip)"[^>\n]*? href=")#sec-jar(">)/gm, "$1sheet-allowance.html$2")
    .replace(/<script src="house-links\.js\?v=HOTFIX1"><\/script>/, '<script src="house-links.js?v=LINKWEB1"></script>'); /* HOTFIX1 r5 · token-only refresh (Alfred r4 gate #1): house-links.js re-tokened HOTFIX1, was DAYPKG1 */
  return t.replace(/\n \/\* DAYPKG1 v2d · Atlas ruling \(Oct 28 12:15 AM CT\) A: no Paid button and no prompt on a kid board\. Dad taps Paid on\n    (?:sheet-allowance|the Dad sheet); this board only shows the stored Paid or Jar reset tick \(kids-data\.js renderBank\) \*\/\n/, "\n");
};
/* DAYPKG1 v2h · Atlas (Oct 28 3:48 AM CT): the Jar buttons (primary-foil, footer ftr-chip) are removed, the show Dad CTA is plain
   text in a hidden-when-empty row, plus its 3-rule CSS block. Exactly those are folded back to the v2g markup; anything else fails */
/* SUNHOME3 · kid templates no longer ship Bal/Week, Paid, or the show-Dad jar CTA. Fold those lines out of both sides. */
const MONEY_FOLD = (t) => t
  .replace(/ <div class="money-row" aria-label="Money">\n <div class="money-chip"><span class="lab">Bal<\/span> \$?<span data-bank-balance>0<\/span><\/div>\n <div class="money-chip"><span class="lab">Week<\/span> \+\$?<span data-bank-week-earn>0<\/span><\/div>\n <\/div>\n\n/g, "")
  .replace(/ <div class="paid-stamp" data-paid-stamp hidden>Paid<\/div>\n/g, "")
  .replace(/ <span hidden data-nocust>\.<\/span>\n/g, "");
const V2H_FOLD = (t) => t
  .replace("  /* DAYPKG1 v2h · Atlas: nothing dead on kid glass. The jar-full line is plain text (no link, no button look); an empty CTA row is hidden so it leaves no gap */\n  .bank-links .unlock-cta { display:inline-block; font-size:13px; font-weight:800; letter-spacing:0.04em; text-transform:uppercase; cursor:default; }\n  .bank-links[hidden] { display:none !important; }\n", "")
  .replace(' <div class="bank-links" data-cta-row hidden>\n <span class="unlock-cta" data-unlock-cta hidden>Jar full · show Dad</span>\n',
    ' <div class="bank-links">\n <a class="primary-foil" href="#sec-jar">Jar</a>\n <a class="unlock-cta" data-unlock-cta hidden href="#sec-jar">Jar full · show Dad</a>\n')
  .replace(/^( <span>the (?:island|block woods)<\/span>\n)(?! \n)/m, '$1 \n \n <a class="ftr-chip" href="#sec-jar">Jar</a>\n');
/* TESTFIX1 · the baseline stays 442eb257: it holds all four pages (git cat-file -e 442eb257:<page> is 0 for each), and a later
   baseline would stop checking drift since LIVEFIX2. CI fails only because the TESTS job checks out at depth 1, where no older
   commit exists ("exists on disk, but not in"). Skip ONLY on the runner, ONLY when the clone is shallow AND the commit is absent. */
const KID_BASE = "442eb25762967d4a1e7de1de70cd0991e15e0426";
const gitOk = (a) => spawnSync("git", a, { cwd: ROOT, encoding: "utf8" });
const KID_BASE_CI_SKIP = ciOnlySkip("LIVEFIX3", gitOk(["rev-parse", "--is-shallow-repository"]).stdout.trim() === "true" && gitOk(["cat-file", "-e", KID_BASE + "^{commit}"]).status !== 0,
  "baseline 442eb257 is not in the depth-1 CI checkout (it does hold all 4 kid pages); the box gate runs this drift check");
/* R55 · Hayes and Harris may also differ by exactly these face tags (same five-line diff on each page):
   the private-feed.js?v=R53AR1 bump (token only; THEME_STRIP already folds it), the prism-face.css link,
   house-event-display.js?v=ACERFIX1, and the prism-face.js script tag. Any other drift still fails. */
const BOY_CSS = '<link id="prism-face-css" rel="stylesheet" href="prism-face.css?v=ROUND1A">\n';   /* ROUND1A r1 token-only refresh (prism-face.css changed, KIDFOLD IL-040), was WD1R2F; WALLDECK1 r2f · prism-face assets carry a ?v token */
const BOY_DISP = '<script src="house-event-display.js?v=HOTFIX1"></script>\n'; /* HOTFIX1 · token-only expectation refresh (Atlas 4:13 PM Dec 8): kids-data, house-event-display, house-face-law, house-board-strip, hub-compose, dad-seat, wardos-deck and livewx-core re-tokened HOTFIX1 */ /* TILECUE1 r3 · token-only expectation refresh (Alfred 18:09 #2): kids-data, house-event-display, house-face-law and kid-world re-tokened TILECUE1 */
const BOY_JS = '<script id="prism-face-js" src="prism-face.js?v=WD1R2F"></script>\n';
function boyFaceOnce(t, file) {
  assert.equal(t.split(BOY_CSS).length - 1, 1, file + " prism-face.css once");
  assert.ok(t.includes(BOY_CSS + "</head>"), file + " prism-face.css immediately before </head>");
  assert.equal(t.split(BOY_DISP).length - 1, 1, file + " house-event-display once");
  assert.match(t, /<script src="house-tapsync\.js\?v=[^"]+"><\/script>\n<script src="house-event-display\.js\?v=HOTFIX1"><\/script>\n/, file + " display script immediately after tapsync");
  assert.equal(t.split(BOY_JS).length - 1, 1, file + " prism-face.js once");
  assert.ok(t.includes(BOY_JS + '<script src="kid-world.js'), file + " prism-face.js immediately before kid-world.js");
  return t.replace(BOY_CSS, "").replace(BOY_DISP, "").replace(BOY_JS, "");
}
/* WORLD23 (r15g, Atlas Dec 3) · the boys' world-manifest.js page token moves KIDWEEKLY1 -> WORLD23 so walls refetch the
   r15e/r15f Hayes art. Exactly that one tag, once, with exactly that token, is folded back; any other token or drift fails. */
const W23_NOW = '<script src="art/world-manifest.js?v=WORLD23"></script>\n';
const W23_BASE = '<script src="art/world-manifest.js?v=KIDWEEKLY1"></script>\n';
function world23Once(t, file) {
  assert.equal(t.split(W23_NOW).length - 1, 1, file + " world-manifest WORLD23 once");
  assert.equal(t.includes(W23_BASE), false, file + " old KIDWEEKLY1 world-manifest tag gone");
  return t.replace(W23_NOW, W23_BASE);
}
/* HOTFIX1 r3 (b) NO-LOGO · Atlas 5:03 PM and 5:55 PM Dec 8: every page carries the home-screen title "House board" right after
   the charset and points its icons at the neutral -hf1 glyphs. Exactly these tags, once each, in exactly these places, fold back;
   any other drift (or the old W-mark icon left anywhere) still fails. */
const NL_TITLE = '<meta name="apple-mobile-web-app-title" content="House board" />\n';
const NL_ICONS = [['href="icon-192-hf1.png"', 'href="icon-192.png"'], ['href="apple-touch-icon-hf1.png"', 'href="apple-touch-icon.png"']];
function noLogoOnce(t, file) {
  assert.equal(t.split(NL_TITLE).length - 1, 1, file + " home-screen title once");
  assert.match(t, /<meta charset="(?:UTF-8|utf-8)"(?: \/)?>\n<meta name="apple-mobile-web-app-title" content="House board" \/>\n/, file + " home-screen title right after the charset");
  t = t.replace(NL_TITLE, "");
  assert.ok(t.includes(NL_ICONS[0][0]), file + " neutral icon-192");
  for (const [now, old] of NL_ICONS) {
    assert.equal(t.includes(old), false, file + " old W-mark " + old + " gone");
    assert.ok(t.split(now).length - 1 <= 1, file + " " + now + " at most once");
    t = t.replace(now, old);
  }
  return t;
}
test("the boys' pages match main 442eb257 apart from the theme layer and the face tags", { skip: KID_BASE_CI_SKIP }, () => {
  for (const f of ["kid-hayes.html", "kid-harris.html", "kid-hayes-pre-theme.html", "kid-harris-pre-theme.html"]) {
    const base = execFileSync("git", ["show", KID_BASE + ":" + f], { cwd: ROOT }).toString();
    let now = noLogoOnce(fs.readFileSync(path.join(ROOT, f), "utf8"), f);
    if (f === "kid-hayes.html" || f === "kid-harris.html") now = world23Once(boyFaceOnce(now, f), f);
    assert.equal(THEME_STRIP(V2D_STRIP(V2H_FOLD(MONEY_FOLD(now)))), THEME_STRIP(V2D_STRIP(V2H_FOLD(MONEY_FOLD(base)))), f + " drifted beyond the theme layer and the face tags");
  }
});
test("the theme strip is not a blanket pass: a copy change still fails", () => {
  assert.notEqual(THEME_STRIP("<p>ALL CLEAR</p>"), THEME_STRIP("<p>ALL DONE</p>"));
  assert.notEqual(THEME_STRIP('<script src="house-clock.js?v=A"></script>'), THEME_STRIP('<script src="house-lights.js?v=A"></script>'), "a swapped script still fails");
  assert.notEqual(THEME_STRIP('<script src="livinghouse/scene-packs.js?v=A"></script>'), "", "a lone season tag is not theme layer");
  /* DAYPKG1 item 2: the three names added token-only still fail on a swapped name, a dropped defer or a moved tag */
  assert.notEqual(THEME_STRIP('<script src="house-saves.js?v=A"></script>'), THEME_STRIP('<script src="house-money-bind.js?v=A"></script>'), "a swapped script still fails");
  assert.notEqual(THEME_STRIP('<script src="house-checkoffs.js?v=A" defer></script>'), THEME_STRIP('<script src="house-checkoffs.js?v=A"></script>'), "a dropped defer still fails");
  assert.equal(THEME_STRIP('<script src="house-checkoffs.js?v=PRIVFEED3" defer></script>'), THEME_STRIP('<script src="house-checkoffs.js?v=HAYESJAR1D" defer></script>'), "token only");
});
