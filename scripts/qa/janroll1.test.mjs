/* JANROLL1 · node --test scripts/qa/janroll1.test.mjs
   January 2027 rollover engine: flag off = inert; Dec 31 23:59 December, Jan 1 00:00 January; welcome-home attract at
   3 PM Jan 1 only; tap dismiss; no blank/flash frames across the midnight swap; phases, week unlocks, reduced motion;
   chore-done event; 0 JS errors; no overflow at 1920x1080; frame-time perf (printed). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PY = fs.existsSync("/workspace/pwenv/bin/python3") ? "/workspace/pwenv/bin/python3" : "python3";
const browser = spawnSync(PY, ["-c", "import playwright.sync_api"], { encoding: "utf8" }).status === 0 && process.env.QA_NO_BROWSER !== "1";
const SKIP = browser ? {} : { skip: "SKIP no playwright (QA_NO_BROWSER)" };
const PAGES = ["wall.html", "sheet-index.html", "kid-ainsley.html", "kid-hayes.html", "kid-harris.html"];
const KIDS = ["kid-ainsley.html", "kid-hayes.html", "kid-harris.html"];

let R = null;
function run() {
  if (R) return R;
  // M1 r4: shots go to a fresh dir under TMPDIR (RUN/tmp under the install guard), never the fixed shared janroll1-shots dir.
  const shots = process.env.JANROLL1_SHOTS || fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "janroll1-shots-"));
  const merged = process.env.JANROLL1_MERGED;
  let r;
  if (merged) {
    const data = fs.readFileSync(merged, "utf8");
    r = { status: 0, stdout: data, stderr: "" };
  } else {
    r = spawnSync(PY, [path.join(ROOT, "scripts/qa/janroll1_render.py")], { encoding: "utf8", timeout: 600000, cwd: ROOT, env: { ...process.env, JANROLL1_SHOTS: shots } });
  }
  assert.equal(r.status, 0, (r.stderr || "").slice(-1500));
  R = JSON.parse(r.stdout.trim().split("\n").pop());
  fs.mkdirSync(shots, { recursive: true });
  fs.writeFileSync(path.join(shots, "janroll1-render.json"), JSON.stringify(R, null, 1));
  console.log("JANROLL1 perf", JSON.stringify(R.perf));
  return R;
}
const flashy = (s) => s.white > 0.9 || s.black > 0.985 || s.spread < 6;

test("hooks: 5 pages load the engine; manifest flag ships ON (date gate holds January until Jan 1 00:00 CT); no WardOS mark in janroll1 files", () => {
  for (const p of PAGES) {
    const s = fs.readFileSync(path.join(ROOT, p), "utf8");
    assert.ok(s.includes("janroll1/janroll1.js"), p + " missing engine hook");
    assert.ok(s.includes("janroll1/janroll1-config.js"), p + " missing config hook");
  }
  const cfg = fs.readFileSync(path.join(ROOT, "janroll1/janroll1-config.js"), "utf8");
  assert.match(cfg, /enabled:\s*true/);
  for (const f of ["janroll1-config.js", "janroll1.js", "janroll1.css"]) {
    const s = fs.readFileSync(path.join(ROOT, "janroll1", f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.ok(!/ward\s*os/i.test(s.replace(/janroll1/gi, "").replace(/wardos:chore-done/g, "").replace(/wardos-(scene|stage)/g, "").replace(/["']\.wardos-stage["']/g, "")), f + " mentions WardOS");
    assert.ok(!/camo/i.test(s), f + " mentions camo");
  }
  for (const c of ["#8a6394", "#3f8b71", "#42679a", "#c4b49a"]) assert.ok(cfg.includes(c), "locked color " + c);
});

test("manifest: Prism's 5 phases and 4 weeks; bg base; sprite slots; delivered headers and welcome scene", () => {
  const src = fs.readFileSync(path.join(ROOT, "janroll1/janroll1-config.js"), "utf8");
  const g = {};
  new Function("window", src)(g);
  const C = g.JANROLL1;
  assert.equal(C.enabled, true);
  assert.deepEqual([...new Set(C.phases.map((p) => p.id))].sort(), ["afterschool", "day", "evening", "morning", "night"]);
  assert.deepEqual(C.weekStarts, [1, 8, 15, 22]);
  for (const n of ["wall", "home", "ainsley", "hayes", "harris"]) {
    const sc = C.scenes[n];
    assert.equal(sc.base, "bg", n);
    for (const p of ["morning", "day", "afterschool", "evening", "night"]) assert.ok(sc.bg[p] && sc.bg[p].src, n + " bg " + p);
    assert.ok(sc.sprites.length >= 4, n + " sprites");
    for (const sp of sc.sprites) assert.ok(sp.type === "sprite" && typeof sp.x === "number" && typeof sp.y === "number", n + " sprite geom");
    const scene = sc.layers.filter((l) => l.kind === "scene").length;
    assert.ok(scene >= 3 && scene <= 5, n + " 3-5 scene layers");
  }
  for (const k of ["ainsley", "hayes", "harris"]) {
    assert.equal(C.headers[k].ready, true, "header delivered " + k);
    assert.ok(fs.existsSync(path.join(ROOT, C.headers[k].src)), "header file " + k);
  }
  assert.equal(C.scenes.attract.base, "layers");
  for (const l of C.scenes.attract.layers) { assert.equal(l.ready, true, "welcome layer " + l.id); assert.ok(fs.existsSync(path.join(ROOT, l.src)), l.src); }
  assert.ok(C.attract.settleMs >= 10000 && C.attract.settleMs <= 12000, "welcome settles in ~10-12 s");
  assert.ok(C.scenes.attract.layers.length >= 3);
});

test("switch off (?janroll=0): engine inert on the wall", SKIP, () => {
  const c = run().cases.flag_off_wall;
  assert.equal(c.engine, false, JSON.stringify(c));
  assert.equal(c.nodes, 0, JSON.stringify(c));
  assert.equal(c.attr, null, JSON.stringify(c));
});

test("Dec 31 11:59 PM CT shows December; Jan 1 12:00 AM CT shows January (wall, home, 3 kid boards)", SKIP, () => {
  const R = run();
  for (const p of PAGES) {
    const d = R.cases["dec31_2359:" + p];
    assert.equal(d.attr, "dec", p + " " + JSON.stringify(d));
    assert.equal(d.scenes, 0, p);
    assert.equal(d.hdr, 0, p);
    assert.equal(d.attract, false, p);
    const j = R.cases["jan1_0000:" + p];
    assert.equal(j.attr, "jan", p + " " + JSON.stringify(j));
    assert.equal(j.scenes, 1, p);
    assert.ok(j.st.layers.filter((l) => l.kind === "scene").length >= 3 && j.st.layers.filter((l) => l.kind === "scene").length <= 5, p + " 3-5 scene layers");
    if (KIDS.includes(p)) assert.equal(j.hdr, 1, p + " header art slot");
  }
  assert.equal(R.cases["feb1:wall.html"].attr, "dec", "Feb 1 returns to base");
});

test("welcome-home attract shows 3:00 PM Jan 1 on wall + home (all three names) and on each kid board (own name only); not 2 PM Dec 31, not 2:30 PM, not 2:59 PM, or 6:30 PM Jan 1", SKIP, () => {
  const R = run();
  for (const p of ["wall.html", "sheet-index.html"]) {
    const a = R.cases["jan1_1500:" + p];
    assert.equal(a.attract, true, p + " " + JSON.stringify(a.st));
    assert.match(a.attractText, /Welcome home/);
    for (const n of ["Ainsley", "Hayes", "Harris"]) assert.ok(a.attractText.includes(n), n);
    assert.equal(a.wordmark, false);
    assert.equal(a.dollar, false);
    assert.equal(R.cases["dec31_1400:" + p].attract, false, p + " dec31 2pm");
    assert.equal(R.cases["jan1_1430:" + p].attract, false, p + " jan1 2:30pm");
    assert.equal(R.cases["jan1_1459:" + p].attract, false, p + " jan1 2:59pm");
    assert.equal(R.cases["jan1_1830:" + p].attract, false, p + " jan1 6:30pm");
  }
  for (const p of KIDS) {
    const a = R.cases["jan1_1500:" + p];
    const own = p.replace("kid-", "").replace(".html", "");
    const Own = own[0].toUpperCase() + own.slice(1);
    assert.equal(a.attract, true, p + " kid welcome " + JSON.stringify(a.st));
    assert.match(a.attractText, /Welcome home/);
    assert.deepEqual(a.attractNames, [Own], p + " own name only");
    assert.equal(a.dollar, false);
    assert.equal(R.cases["jan1_1430:" + p].attract, false, p + " jan1 2:30pm");
    assert.equal(R.cases["jan1_1459:" + p].attract, false, p + " jan1 2:59pm");
    assert.equal(R.cases["jan1_1830:" + p].attract, false, p + " jan1 6:30pm");
  }
});

test("tap dismisses attract mode and it stays dismissed on reload; January board remains", SKIP, () => {
  const t = run().cases.tap_dismiss;
  assert.deepEqual([t.before, t.after, t.after_reload, t.active_after], [true, false, false, true], JSON.stringify(t));
  // The overlay is removed on tap either way, and the once-per-session played flag keeps it from replaying on reload.
  // So those checks stay green even if the tap never records a dismissal. The tap itself must set attractDismissed.
  assert.equal(t.dismissed_before, false, "dismissed before tap " + JSON.stringify(t));
  assert.equal(t.dismissed_after, true, "tap did not record dismissal " + JSON.stringify(t));
});

test("no blank or near-uniform black/white frames across the midnight swap and the day->afterschool bg swap", SKIP, () => {
  const R = run();
  for (const k of ["midnight_swap_wall", "phase_swap_wall"]) {
    const fr = R.flash[k];
    assert.ok(fr.length >= 8, k);
    fr.forEach((s, i) => assert.ok(!flashy(s), k + " frame " + i + " " + JSON.stringify(s)));
  }
  assert.equal(R.cases.midnight_swap_wall.attr, "jan");
  assert.deepEqual(R.cases.phase_swap_wall, { before: "day", after: "afterschool" });
});

test("Prism's 5 time-of-day states and 4 January weeks; week sprites follow the week", SKIP, () => {
  const R = run();
  assert.equal(R.cases["morning:wall.html"].st.phase, "morning");
  assert.equal(R.cases["day:wall.html"].st.phase, "day");
  assert.equal(R.cases["afterschool:wall.html"].st.phase, "afterschool");
  assert.equal(R.cases["evening:wall.html"].st.phase, "evening");
  assert.equal(R.cases["night:wall.html"].st.phase, "night");
  assert.equal(R.cases["night_early:wall.html"].st.phase, "night");
  const wk = { "week1:wall.html": 1, "week2:wall.html": 2, "week3:wall.html": 3, "week4:wall.html": 4, "week4b:wall.html": 4 };
  for (const [k, w] of Object.entries(wk)) {
    const st = R.cases[k].st;
    assert.equal(st.week, w, k);
    const weekSprites = st.sprites.filter((x) => x.week);
    assert.ok(weekSprites.length >= 4, k + " week sprites present");
    // delivered art (1c91e4d9): the current week's sprites show, the other weeks' stay hidden
    for (const x of weekSprites) {
      assert.equal(x.vis, x.week === w, k + " " + x.id + " visible only in its own week");
      assert.equal(x.want, x.week === w, k + " " + x.id + " week " + x.week + " want");
    }
    const bgOn = st.bgs.filter((b) => b.vis).map((b) => b.phase);
    assert.deepEqual(bgOn, ["day"], k + " one bg phase visible");
  }
  // Blocked sprite art: the current week's sprites are wanted but not decoded, and must not be shown.
  const blocked = R.cases["sprites_blocked:wall.html"].st;
  const blockedWeek = blocked.sprites.filter((x) => x.week === blocked.week);
  assert.ok(blockedWeek.length >= 1, "blocked case has current-week sprites " + JSON.stringify(blocked.sprites));
  assert.ok(blockedWeek.every((x) => x.ready === false), "blocked sprite art still decoded " + JSON.stringify(blockedWeek));
  for (const x of blockedWeek) assert.equal(x.vis, false, "undecoded sprite shown " + x.id + " " + JSON.stringify(x));
});

test("date gate: switch on before Jan 1 00:00 CT renders no janroll1 node, disc or art; switch off renders none at any time", SKIP, () => {
  const G = run().gate;
  for (const k of ["on_dec24_1200", "on_dec31_2359", "on_dec31_2359_wall", "on_dec31_2359_home", "off_jan03_ainsley", "off_jan01_1500_wall", "off_jan01_1500_home", "off_jan10_hayes"]) {
    const g = G[k];
    assert.equal(g.nodes, 0, k + " " + JSON.stringify(g));
    assert.equal(g.disc, 0, k);
    // the engine preloads January art in the last 10 min of December (no flash at midnight); nothing may be requested earlier
    if (!k.startsWith("on_dec31_2359")) assert.deepEqual(g.art_requests, [], k);
    assert.notEqual(g.attr, "jan", k);
  }
  assert.ok(G.on_jan03_ainsley_control.nodes > 0, "control: January with switch on renders the scene");
});

test("prefers-reduced-motion: parallax layers hold still", SKIP, () => {
  const r = run().cases.reduced_motion;
  assert.equal(r.reduced, true);
  assert.equal(r.still, true, JSON.stringify(r));
});

test("chore check-off fires wardos:chore-done {kid,count,total} and moves the kid progress layer", SKIP, () => {
  const R = run();
  for (const k of ["ainsley", "hayes", "harris"]) {
    const c = R.cases["chore:" + k];
    assert.ok(c.clicked, k + " could not click a chore " + JSON.stringify(c));
    assert.equal(c.post.count, c.pre.count + 1, k + " " + JSON.stringify(c));
    assert.ok(c.events.length >= 1, k + " no event");
    const e = c.events[c.events.length - 1];
    assert.equal(e.kid, k);
    assert.equal(e.count, c.post.count);
    assert.equal(e.total, c.post.total);
  }
});

test("0 JS errors and no overflow at 1920x1080", SKIP, () => {
  const R = run();
  // the static QA server has no hub /wx endpoint (LIVEWX2 weather), so its 404 is not a JANROLL1 error; every other error counts
  const wxOnly = (x) => /^console:Failed to load resource: the server responded with a status of 404 \(File not found\) <[^>]*\/wx>$/.test(x);
  for (const [k, e] of Object.entries(R.errors)) assert.deepEqual(e.filter((x) => !wxOnly(x)), [], k + " " + JSON.stringify(e));
  for (const [k, c] of Object.entries(R.cases)) {
    if (c && typeof c.sw === "number") {
      assert.ok(c.sw <= c.iw, k + " horizontal overflow " + c.sw);
      assert.ok(c.sh <= c.ih, k + " vertical overflow " + c.sh);
    }
  }
});

test("delivered art: all 108 manifest slots are ready and every referenced file exists", () => {
  const src = fs.readFileSync(path.join(ROOT, "janroll1/janroll1-config.js"), "utf8");
  const g = {};
  new Function("window", src)(g);
  const C = g.JANROLL1;
  let slots = 0; const files = new Set(); const bad = [];
  const walk = (o) => {
    if (!o || typeof o !== "object") return;
    if (typeof o.src === "string" && o.src.includes("month-theme/january/")) {
      slots++; files.add(o.src);
      if (o.ready !== true) bad.push("not ready " + o.src);
      if (!fs.existsSync(path.join(ROOT, o.src))) bad.push("missing " + o.src);
    }
    for (const v of Object.values(o)) walk(v);
  };
  for (const sc of Object.values(C.scenes)) {
    const { lights, ...rest } = sc;
    walk(rest);
    if (sc.lightGrades) walk(lights);   // optional light grades: only slots where the scene uses them (welcome scene)
  }
  walk(C.headers);
  assert.deepEqual(bad, []);
  assert.equal(slots, 108, "slot count " + slots);
  const onDisk = fs.readdirSync(path.join(ROOT, "assets/month-theme/january"), { recursive: true }).filter((f) => /\.webp$/.test(f));
  assert.equal(onDisk.length, 69, "unique art files " + onDisk.length);
  assert.equal(files.size, 69);
});

test("chore-text contrast over every kid phase bg and week is >= 4.5:1 (composited, non-browser)", (t) => {
  const r = spawnSync("python3", [path.join(ROOT, "scripts/qa/janroll1_contrast.py")], { encoding: "utf8", timeout: 600000 });
  /* SMALLFIX1: CI has no ffmpeg. The script decodes with Pillow instead; only when neither decoder exists does it exit 77,
     and then this test is SKIPPED with that reason, never passed. */
  if (r.status === 77) { t.skip("janroll1 contrast not run: " + String(r.stderr || "").trim().slice(-300)); return; }
  let j = null; try { j = JSON.parse(r.stdout); } catch (e) { /* */ }
  assert.equal(r.status, 0, "contrast rc " + r.status + " " + (j ? JSON.stringify({ worst: j.worst_min, fails: j.fails }) : r.stderr.slice(-800)));
  assert.equal(j.cases, 60);
  assert.ok(j.worst_min >= 4.5, "worst " + j.worst_min);
});

test("stacking: January scene sits behind the UI on wall, home and kid boards", SKIP, () => {
  const S = run().stack;
  for (const [k, st] of Object.entries(S)) {
    assert.ok(st.scene, k + " scene missing");
    assert.ok(st.checked >= (k.endsWith(":wall.html") ? 2 : 3), k + " too few UI samples " + st.checked);
    assert.deepEqual(st.covered, [], k + " UI covered by scene");
  }
});

test("welcome-home runs once, settles by itself within ~10-12 s, and does not replay on reload", SKIP, () => {
  const W = run().welcome;
  for (const p of PAGES) {
    const w = W[p];
    assert.equal(w.shown, true, p + " welcome shown");
    assert.equal(w.after_settle, false, p + " still showing after settle " + JSON.stringify(w));
    assert.equal(w.after_reload, false, p + " replayed on reload");
    assert.equal(w.active_after, true, p + " January board after settle");
    assert.ok(w.text.includes("Happy New Year"), p);
  }
  for (const p of ["wall.html", "sheet-index.html"]) assert.deepEqual(W[p].names, ["Ainsley", "Hayes", "Harris"], p);
  assert.equal(W.reduced_wall.shown, true, "reduced-motion welcome shows");
  assert.equal(W.reduced_wall.revealed, true, "reduced-motion welcome text fully visible " + JSON.stringify(W.reduced_wall));
});

test("HTTP errors: record every 4xx/5xx URL seen on the wall and Home board", SKIP, () => {
  const H = run().http_errors || [];
  console.log("JANROLL1 http_errors", JSON.stringify(H));
  const ours = H.filter((u) => /month-theme\/january|\/janroll1\//.test(u));
  assert.deepEqual(ours, [], "JANROLL1 asset 404s");
});

test("wall December backdrop: hidden only while January covers the wall, back on Feb 1, kept when January bg art fails, no blank frame across midnight", SKIP, () => {
  const R = run();
  const b = R.backdrop;
  assert.ok(b, "backdrop checks missing");
  assert.ok(b.dec31_2359.decVisible.length >= 1, "Dec 31 23:59 December picture not visible " + JSON.stringify(b.dec31_2359));
  assert.ok(b.dec31_2359.prep && b.dec31_2359.prep.night === "ready" && b.dec31_2359.prep.preparedBeforeMidnight === true && b.dec31_2359.prep.nodes === 0, "January night phase not prepared before the midnight switch " + JSON.stringify(b.dec31_2359.prep));
  assert.ok(b.jan03.sceneOn && b.jan03.bgPainted, "Jan 3 January scene not covering " + JSON.stringify(b.jan03));
  assert.equal(b.jan03.hidden.length, 4, "Jan 3 backdrop not held " + JSON.stringify(b.jan03));
  assert.equal(b.jan31_before_feb.hidden.length, 4, "Jan 31 backdrop not held before Feb 1 " + JSON.stringify(b.jan31_before_feb));
  assert.equal(b.feb01.attr, "dec", "Feb 1 not back to December");
  assert.ok(b.feb01.decVisible.length >= 1, "Feb 1 December picture not returned " + JSON.stringify(b.feb01));
  // wardos-poster stays visible either way. The hold itself is the inline hide on #bg and #poster, and Feb 1 must release it.
  assert.equal(b.jan31_before_feb.heldInline, true, "Jan 31 backdrop hold not recorded " + JSON.stringify(b.jan31_before_feb));
  assert.equal(b.feb01.heldInline, false, "Feb 1 backdrop hold not released " + JSON.stringify(b.feb01));
  assert.equal(b.jan03_bg_blocked.bgPainted, false, "blocked bg still painted");
  assert.ok(b.jan03_bg_blocked.decVisible.length >= 1, "December picture hidden while January bg art failed " + JSON.stringify(b.jan03_bg_blocked));
  assert.equal(b.midnight.january_seen, true, "January never appeared across midnight");
  assert.equal(b.midnight.blank_frames, 0, "blank frames across midnight " + JSON.stringify(b.midnight));
  assert.equal(b.midnight.held_before_cover, false, "December backdrop held before January covered the wall " + JSON.stringify(b.midnight));
});

test("phone welcome text is not clipped at 390x844 and 430x932 on wall, home and kid boards", SKIP, () => {
  const py = `
import json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
import sys as _sys
_sys.path.insert(0, str(Path(sys.argv[1]) / "scripts/qa"))
from pw_chrome import launch_kw
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import threading, os
ROOT = sys.argv[1]
os.chdir(ROOT)
class H(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass
httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=httpd.serve_forever, daemon=True).start()
base = "http://127.0.0.1:%d" % httpd.server_address[1]
pages = ["wall.html", "sheet-index.html", "kid-ainsley.html", "kid-hayes.html", "kid-harris.html"]
sizes = [(390, 844), (430, 932)]
out = []
JS = """() => {
  const els = [document.querySelector('.jr-attract-line'), ...document.querySelectorAll('.jr-attract-name')].filter(Boolean);
  return els.map(e => {
    const r = e.getBoundingClientRect();
    return {text: e.textContent.trim(), sw: e.scrollWidth, cw: e.clientWidth, left: r.left, right: r.right, top: r.top, bottom: r.bottom, iw: innerWidth, ih: innerHeight};
  });
}"""
with sync_playwright() as p:
    br = p.chromium.launch(**launch_kw(p, headless=True, args=["--no-sandbox"]))
    for w, h in sizes:
        ctx = br.new_context(viewport={"width": w, "height": h})
        for page in pages:
            pg = ctx.new_page()
            pg.goto(f"{base}/{page}?janroll=1&now=2027-01-01T15:05:00-06:00&freeze=1", wait_until="load")
            pg.wait_for_selector("#jr-attract.jr-on", timeout=12000)
            pg.wait_for_timeout(1600)
            rows = pg.evaluate(JS)
            out.append({"page": page, "w": w, "h": h, "rows": rows, "attract": pg.locator("#jr-attract").count()})
            pg.close()
        ctx.close()
    br.close()
print(json.dumps(out))
`;
  const r = spawnSync(PY, ["-c", py, ROOT], { encoding: "utf8", timeout: 180000, cwd: ROOT });
  assert.equal(r.status, 0, (r.stderr || "").slice(-1500));
  const data = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.equal(data.length, 10);
  for (const c of data) {
    assert.ok(c.rows.length >= 2, c.page + " " + c.w + " welcome text missing " + JSON.stringify(c.rows));
    for (const row of c.rows) {
      assert.ok(row.sw <= row.cw + 1, `${c.page} ${c.w} clipped ${row.text} scroll ${row.sw} client ${row.cw}`);
      assert.ok(row.left >= -1 && row.right <= row.iw + 1, `${c.page} ${c.w} outside viewport ${row.text} ${row.left}-${row.right} iw ${row.iw}`);
      assert.ok(row.top >= -1 && row.bottom <= row.ih + 1, `${c.page} ${c.w} outside vertical ${row.text}`);
    }
  }
});
