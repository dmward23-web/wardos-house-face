#!/usr/bin/env python3
"""JANROLL1 render checks at 1920x1080. Prints one JSON line. Frame PNGs are analysed with ffmpeg (signalstats + raw RGB)."""
import json, os, subprocess, sys, threading, time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
# M1 r4: never a fixed shared dir. The install guard keeps everything but the run dir read-only, and the old
# default /workspace/wright-scratch2/janroll1-shots failed there (Errno 30). JANROLL1_SHOTS still wins when set;
# otherwise a fresh dir under TMPDIR (the guard sets TMPDIR to RUN/tmp), else the system temp dir.
import tempfile
if os.environ.get("JANROLL1_SHOTS"):
    SHOTS = Path(os.environ["JANROLL1_SHOTS"])
    SHOTS.mkdir(parents=True, exist_ok=True)
else:
    SHOTS = Path(tempfile.mkdtemp(prefix="janroll1-shots-", dir=os.environ.get("TMPDIR") or None))
PERF_S = float(os.environ.get("JANROLL1_PERF_S", "30"))

class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)
    def log_message(self, *a):
        pass


def wait_january_scene(pg, iso, base_wait):
    """Preparation of the opening phase is spread across frames, so a page opened in January
    can still be showing December for a few seconds. Wait the old time, then until the scene is on,
    capped at 8 s after the old wait. December clocks keep the old wait."""
    pg.wait_for_timeout(base_wait)
    if "janroll=0" in (pg.url or ""):
        return
    if not iso.startswith("2027-01-"):
        return
    try:
        pg.wait_for_function("""() => {
          const a = document.documentElement.getAttribute('data-janroll');
          if (a !== 'jan') return true;
          return !!document.querySelector('.jr-scene.jr-on');
        }""", timeout=8000)
    except Exception:
        pass

def stats(png):
    """mean luma, luma spread (high-low), and share of near-white / near-black pixels."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(png), "-vf", "scale=480:270", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                         capture_output=True).stdout
    n = len(raw) // 3
    if not n:
        return {"mean": -1, "spread": 0, "white": 0, "black": 0}
    lum = []
    white = black = 0
    for i in range(0, n * 3, 3):
        y = 0.2126 * raw[i] + 0.7152 * raw[i + 1] + 0.0722 * raw[i + 2]
        lum.append(y)
        if raw[i] > 235 and raw[i + 1] > 235 and raw[i + 2] > 235: white += 1
        if raw[i] < 12 and raw[i + 1] < 12 and raw[i + 2] < 12: black += 1
    lum.sort()
    lo = lum[int(n * 0.02)]; hi = lum[int(n * 0.98)]
    return {"mean": round(sum(lum) / n, 1), "spread": round(hi - lo, 1), "white": round(white / n, 3), "black": round(black / n, 3)}

def flashy(s):
    return s["white"] > 0.9 or (s["black"] > 0.985) or s["spread"] < 6

STATE = """() => {
  const J = window.JanRoll1;
  const st = J ? J.state() : null;
  const de = document.documentElement;
  return {
    engine: !!J, attr: de.getAttribute('data-janroll'), st,
    scenes: document.querySelectorAll('.jr-scene:not(.jr-attract .jr-scene)').length,
    attract: !!document.getElementById('jr-attract'),
    attractText: (document.getElementById('jr-attract') || {}).textContent || '',
    attractHost: (document.getElementById('jr-attract') || {getAttribute: () => null}).getAttribute('data-jr-attract-host'),
    attractNames: [...document.querySelectorAll('#jr-attract .jr-attract-name')].map(e => e.textContent.trim()),
    hdr: document.querySelectorAll('.jr-hdr').length,
    hdrBg: (document.querySelector('.jr-hdr') || {className: ''}).className,
    sw: de.scrollWidth, sh: de.scrollHeight, iw: innerWidth, ih: innerHeight,
    wordmark: /wardos/i.test((document.getElementById('jr-attract') || {textContent: ''}).textContent || ''),
    dollar: ((document.getElementById('jr-attract') || {textContent: ''}).textContent || '').includes('$'),
  };
}"""

def url(base, page, iso, extra=""):
    return f"{base}/{page}?janroll=1&now={iso.replace('+', '%2B')}&freeze=1{extra}"

def new_page(br, reduced=False):
    ctx = br.new_context(viewport={"width": 1920, "height": 1080}, reduced_motion="reduce" if reduced else "no-preference")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append("console:" + m.text + " <" + str((m.location or {}).get("url", "")) + ">") if m.type == "error" else None)
    reqs = []
    bad = []
    pg.on("request", lambda r: reqs.append(r.url))
    pg.on("response", lambda r: bad.append(f"http{r.status}:{r.url}") if r.status >= 400 else None)
    errs_reqs[id(pg)] = reqs
    http_bad[id(pg)] = bad
    return ctx, pg, errs

errs_reqs = {}
http_bad = {}

JR_NODES = """() => ({
  nodes: document.querySelectorAll('.jr-scene, .jr-layer, .jr-bg, .jr-sprite, .jr-hdr, .jr-attract, .jr-light, [data-jr-disc]').length,
  disc: document.querySelectorAll('[data-jr-disc]').length,
  attr: document.documentElement.getAttribute('data-janroll'),
  engine: !!window.JanRoll1
})"""

STACK = """() => {
  const jr = (e) => !!(e && e.closest && e.closest('.jr-scene, .jr-attract, .jr-hdr'));
  const sels = ['#ui', '.wardos-stage', '.kb3-header', '#sec-kc .kc-lbl', '#sec-kc .kc-block', 'button', 'a'];
  const seen = new Set(); const covered = []; let checked = 0;
  for (const sel of sels) for (const el of document.querySelectorAll(sel)) {
    if (seen.has(el) || jr(el)) continue; seen.add(el);
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0 || r.width < 4 || r.height < 4) continue;
    const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
    if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
    const top = document.elementFromPoint(x, y); checked++;
    if (jr(top)) covered.push(sel + ' @' + Math.round(x) + ',' + Math.round(y) + ' under ' + top.tagName + '.' + String(top.className).slice(0, 30));
  }
  const sc = document.querySelector('.jr-scene:not(.jr-attract .jr-scene)');
  return { checked, covered, scene: !!sc, sceneParent: sc ? (sc.parentNode.className || sc.parentNode.tagName) + '' : null,
           sceneZ: sc ? getComputedStyle(sc).zIndex : null };
}"""

def jr_requests(pg):
    return [u for u in errs_reqs.get(id(pg), []) if ("month-theme/january" in u or "/janroll1/" in u and not u.endswith((".js", ".css")) and ".js?" not in u and ".css?" not in u)]

def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{httpd.server_address[1]}"
    out = {"cases": {}, "errors": {}, "flash": {}, "perf": {}}
    pages = ["wall.html", "sheet-index.html", "kid-ainsley.html", "kid-hayes.html", "kid-harris.html"]
    ONLY = set(x for x in os.environ.get("JANROLL1_SECTIONS", "").split(",") if x)
    def want(name):
        return not ONLY or name in ONLY
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True, args=["--no-sandbox"]))
        if want("flagoff"):
            # 1. flag off = inert
            ctx, pg, errs = new_page(br)
            pg.goto(f"{base}/wall.html?janroll=0&now=2027-01-01T15:00:00-06:00&freeze=1", wait_until="load"); pg.wait_for_timeout(1500)
            out["cases"]["flag_off_wall"] = pg.evaluate("() => ({engine: !!window.JanRoll1, nodes: document.querySelectorAll('[class^=jr-], .jr-scene, .jr-attract').length, attr: document.documentElement.getAttribute('data-janroll')})")
            out["errors"]["flag_off_wall"] = errs[:]
            ctx.close()
        if want("time"):
            # 2. time cases on every page
            for iso, tag in [("2026-12-31T23:59:00-06:00", "dec31_2359"), ("2027-01-01T00:00:00-06:00", "jan1_0000"),
                             ("2026-12-31T14:00:00-06:00", "dec31_1400"), ("2027-01-01T15:00:00-06:00", "jan1_1500"),
                             ("2027-01-01T14:30:00-06:00", "jan1_1430"), ("2027-01-01T14:59:00-06:00", "jan1_1459"), ("2027-01-01T18:30:00-06:00", "jan1_1830")]:
                for page in pages:
                    ctx, pg, errs = new_page(br)
                    pg.goto(url(base, page, iso), wait_until="load"); wait_january_scene(pg, iso, 2600)
                    st = pg.evaluate(STATE)
                    key = f"{tag}:{page}"
                    out["cases"][key] = st
                    out["errors"][key] = errs[:]
                    if tag in ("dec31_2359", "jan1_0000", "jan1_1500"):
                        f = SHOTS / f"{tag}-{page.replace('.html','')}.png"
                        pg.screenshot(path=str(f)); st["shot"] = str(f)
                    ctx.close()
        if want("tap"):
            # 3. tap dismiss
            ctx, pg, errs = new_page(br)
            pg.goto(url(base, "sheet-index.html", "2027-01-01T15:00:00-06:00"), wait_until="load"); pg.wait_for_timeout(3000)
            before = pg.evaluate(STATE)
            pg.mouse.click(960, 1000); pg.wait_for_timeout(1600)
            after = pg.evaluate(STATE)
            pg.reload(wait_until="load"); pg.wait_for_timeout(2500)
            reload_ = pg.evaluate(STATE)
            pg.screenshot(path=str(SHOTS / "jan1-1500-after-tap-sheet-index.png"))
            out["cases"]["tap_dismiss"] = {"before": before["attract"], "after": after["attract"], "after_reload": reload_["attract"], "active_after": after["st"]["active"], "dismissed_before": bool(before["st"] and before["st"].get("attractDismissed")), "dismissed_after": bool(after["st"] and after["st"].get("attractDismissed"))}
            out["errors"]["tap_dismiss"] = errs[:]
            ctx.close()
        if want("swaps"):
            # 4. live swap across midnight while open: sample frames through the crossfade
            ctx, pg, errs = new_page(br)
            pg.goto(url(base, "wall.html", "2026-12-31T23:59:30-06:00"), wait_until="load"); pg.wait_for_timeout(2500)
            frames = []
            pg.evaluate("() => window.JanRoll1.setNow('2027-01-01T00:00:00-06:00')")
            for i in range(10):
                f = SHOTS / f"swap-midnight-{i:02d}.png"
                pg.screenshot(path=str(f)); frames.append(stats(f)); pg.wait_for_timeout(180)
            out["flash"]["midnight_swap_wall"] = frames
            out["cases"]["midnight_swap_wall"] = pg.evaluate(STATE)
            # phase crossfade day -> afterschool at 15:00
            pg.evaluate("() => window.JanRoll1.setNow('2027-01-01T14:59:59-06:00')"); pg.wait_for_timeout(2000)
            ph0 = pg.evaluate("() => window.JanRoll1.state().phase")
            pg.evaluate("() => window.JanRoll1.setNow('2027-01-01T15:00:00-06:00')")
            pf = []
            for i in range(8):
                f = SHOTS / f"swap-phase-{i:02d}.png"
                pg.screenshot(path=str(f)); pf.append(stats(f)); pg.wait_for_timeout(220)
            out["flash"]["phase_swap_wall"] = pf
            out["cases"]["phase_swap_wall"] = {"before": ph0, "after": pg.evaluate("() => window.JanRoll1.state().phase")}
            out["errors"]["swaps"] = errs[:]
            ctx.close()
        if want("phases"):
            # 5. phases + weeks + reduced motion
            for iso, tag in [("2027-01-03T07:30:00-06:00", "morning"), ("2027-01-03T12:00:00-06:00", "day"),
                             ("2027-01-03T15:30:00-06:00", "afterschool"), ("2027-01-03T18:30:00-06:00", "evening"),
                             ("2027-01-03T22:00:00-06:00", "night"), ("2027-01-03T03:00:00-06:00", "night_early"),
                             ("2027-01-05T12:00:00-06:00", "week1"), ("2027-01-10T12:00:00-06:00", "week2"),
                             ("2027-01-17T12:00:00-06:00", "week3"), ("2027-01-25T12:00:00-06:00", "week4"),
                             ("2027-01-31T12:00:00-06:00", "week4b"), ("2027-02-01T00:00:00-06:00", "feb1")]:
                ctx, pg, errs = new_page(br)
                pg.goto(url(base, "wall.html", iso), wait_until="load"); wait_january_scene(pg, iso, 2200)
                out["cases"][f"{tag}:wall.html"] = pg.evaluate(STATE)
                out["errors"][f"{tag}:wall.html"] = errs[:]
                ctx.close()
            ctx, pg, errs = new_page(br, reduced=True)
            pg.goto(url(base, "wall.html", "2027-01-03T12:00:00-06:00"), wait_until="load"); wait_january_scene(pg, "2027-01-03T12:00:00-06:00", 1500)
            t1 = pg.evaluate("() => [...document.querySelectorAll('.jr-scene .jr-layer:not(.jr-flat), .jr-scene .jr-sprite-art')].map(e => e.style.transform || getComputedStyle(e).transform)")
            pg.wait_for_timeout(1500)
            t2 = pg.evaluate("() => [...document.querySelectorAll('.jr-scene .jr-layer:not(.jr-flat), .jr-scene .jr-sprite-art')].map(e => e.style.transform || getComputedStyle(e).transform)")
            out["cases"]["reduced_motion"] = {"reduced": pg.evaluate("() => window.JanRoll1.state().reduced"), "still": t1 == t2, "transforms": t2}
            out["errors"]["reduced_motion"] = errs[:]
            ctx.close()
            # Sprite art blocked: a current-week sprite must stay hidden until its art is decoded.
            ctx, pg, errs = new_page(br)
            pg.route("**/month-theme/january/sprites/**", lambda route: route.abort())
            pg.goto(url(base, "wall.html", "2027-01-05T12:00:00-06:00"), wait_until="load"); wait_january_scene(pg, "2027-01-05T12:00:00-06:00", 2200)
            out["cases"]["sprites_blocked:wall.html"] = pg.evaluate(STATE)
            out["errors"]["sprites_blocked:wall.html"] = [e for e in errs if not ("month-theme/january/sprites/" in e and "ERR_FAILED" in e)]
            ctx.close()
        if want("chore"):
            # 6. chore check-off hook on each kid board
            for kid in ["ainsley", "hayes", "harris"]:
                ctx, pg, errs = new_page(br)
                pg.goto(url(base, f"kid-{kid}.html", "2027-01-03T12:00:00-06:00"), wait_until="load"); pg.wait_for_timeout(3500)
                pg.evaluate("() => { window.__jrEv = []; window.addEventListener('wardos:chore-done', e => window.__jrEv.push(e.detail)); }")
                pre = pg.evaluate("() => window.JanRoll1.state().chore")
                btn = pg.locator(".kc-row:not(.is-done) button[data-kc-id]:not([disabled])").first
                clicked = False
                if btn.count():
                    try:
                        btn.click(timeout=4000); clicked = True
                    except Exception as e:
                        out["cases"][f"chore_click_err:{kid}"] = str(e)[:200]
                pg.wait_for_timeout(1200)
                post = pg.evaluate("() => window.JanRoll1.state().chore")
                ev = pg.evaluate("() => window.__jrEv")
                scale = pg.evaluate("() => { const w = document.querySelector('.jr-chore'); return w ? getComputedStyle(w).transform : null }")
                rows = pg.evaluate("() => { const b=[...document.querySelectorAll('.kc-block .kc-block-title')].map(e=>e.textContent.trim()); return b }")
                out["cases"][f"chore:{kid}"] = {"clicked": clicked, "pre": pre, "post": post, "events": ev, "choreTransform": scale, "blocks": rows}
                pg.screenshot(path=str(SHOTS / f"jan3-chore-{kid}.png"))
                out["errors"][f"chore:{kid}"] = errs[:]
                ctx.close()
        if want("perf"):
            # 7. perf: 30 s of rAF frame deltas, January wall + attract, and a flag-off baseline
            for label, u in [("jan_wall", url(base, "wall.html", "2027-01-03T12:00:00-06:00")),
                             ("jan_attract", url(base, "sheet-index.html", "2027-01-01T15:00:00-06:00")),
                             ("baseline_flag_off_wall", f"{base}/wall.html?janroll=0&now=2027-01-03T12%3A00%3A00-06%3A00&freeze=1")]:
                ctx, pg, errs = new_page(br)
                pg.goto(u, wait_until="load"); pg.wait_for_timeout(3000)
                d = pg.evaluate("""(secs) => new Promise(res => { const a = []; let last = performance.now(); const t0 = last;
                  function f(t) { a.push(t - last); last = t; if (t - t0 < secs * 1000) requestAnimationFrame(f); else {
                    a.shift(); const s = a.slice().sort((x, y) => x - y); const q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))];
                    res({ frames: a.length, p50: q(.5), p95: q(.95), p99: q(.99), max: s[s.length - 1],
                          dropped_over_20ms: a.filter(x => x > 20).length, dropped_over_34ms: a.filter(x => x > 34).length,
                          fps: a.length / secs }); } }
                  requestAnimationFrame(f); })""", PERF_S)
                d = {k: (round(v, 2) if isinstance(v, float) else v) for k, v in d.items()}
                out["perf"][label] = d
                out["errors"]["perf_" + label] = errs[:]
                ctx.close()
        if want("stack"):
            # 9. stacking: January scene must sit behind the UI on all 5 pages (UI centres are not hit by a jr-* element)
            out["stack"] = {}
            for page in pages:
                for iso, tag in [("2027-01-03T12:00:00-06:00", "jan3"), ("2027-01-01T00:00:00-06:00", "jan1_0000")]:
                    ctx, pg, errs = new_page(br)
                    pg.goto(url(base, page, iso), wait_until="load"); wait_january_scene(pg, iso, 3000)
                    st = pg.evaluate(STACK)
                    pg.screenshot(path=str(SHOTS / f"stack-{tag}-{page.replace('.html','')}.png"))
                    out["stack"][f"{tag}:{page}"] = st
                    out["errors"][f"stack:{tag}:{page}"] = errs[:]
                    ctx.close()
        if want("welcome"):
            # 10. welcome-home: runs once, settles by itself (~11 s), kid boards show only their own name
            out["welcome"] = {}
            for page in pages:
                ctx, pg, errs = new_page(br)
                pg.goto(url(base, page, "2027-01-01T15:00:00-06:00"), wait_until="load"); pg.wait_for_timeout(3000)
                a0 = pg.evaluate(STATE)
                pg.screenshot(path=str(SHOTS / f"welcome-{page.replace('.html','')}.png"))
                pg.wait_for_timeout(11000)   # 3 s + 11 s = 14 s after load; settle timer is 11 s from reveal start
                a1 = pg.evaluate(STATE)
                pg.reload(wait_until="load"); pg.wait_for_timeout(3000)
                a2 = pg.evaluate(STATE)
                out["welcome"][page] = {"shown": a0["attract"], "names": a0["attractNames"], "host": a0["attractHost"],
                                        "text": a0["attractText"], "after_settle": a1["attract"], "after_reload": a2["attract"],
                                        "active_after": a1["st"]["active"] if a1["st"] else None}
                out["errors"][f"welcome:{page}"] = errs[:]
                ctx.close()
            # reduced motion: welcome still shows its text (no stepped reveal needed)
            ctx, pg, errs = new_page(br, reduced=True)
            pg.goto(url(base, "wall.html", "2027-01-01T15:00:00-06:00"), wait_until="load"); pg.wait_for_timeout(2500)
            out["welcome"]["reduced_wall"] = pg.evaluate("""() => { const a = document.getElementById('jr-attract'); if (!a) return {shown: false};
                const els = [...a.querySelectorAll('.jr-attract-line, .jr-attract-name, .jr-attract-sub')];
                return { shown: true, revealed: els.every(e => +getComputedStyle(e).opacity > 0.95), n: els.length }; }""")
            out["errors"]["welcome:reduced_wall"] = errs[:]
            ctx.close()
            out["gpu"] = "headless Chrome on the box (software raster / SwiftShader unless GPU flags say otherwise)"
        if want("gate"):
            # 8. date gate: switch ON before Jan 1 00:00 CT -> no janroll node, disc or art request; switch OFF at any January time -> none ever
            gate = {}
            for label, u in [("on_dec24_1200", url(base, "kid-ainsley.html", "2026-12-24T12:00:00-06:00")),
                             ("on_dec31_2359", url(base, "kid-ainsley.html", "2026-12-31T23:59:00-06:00")),
                             ("on_dec31_2359_wall", url(base, "wall.html", "2026-12-31T23:59:00-06:00")),
                             ("on_dec31_2359_home", url(base, "sheet-index.html", "2026-12-31T23:59:00-06:00")),
                             ("off_jan03_ainsley", f"{base}/kid-ainsley.html?janroll=0&now=2027-01-03T15:00:00-06:00&freeze=1"),
                             ("off_jan01_1500_wall", f"{base}/wall.html?janroll=0&now=2027-01-01T15:00:00-06:00&freeze=1"),
                             ("off_jan01_1500_home", f"{base}/sheet-index.html?janroll=0&now=2027-01-01T15:00:00-06:00&freeze=1"),
                             ("off_jan10_hayes", f"{base}/kid-hayes.html?janroll=0&now=2027-01-10T12:00:00-06:00&freeze=1")]:
                ctx, pg, errs = new_page(br)
                pg.goto(u, wait_until="load"); pg.wait_for_timeout(2500)
                st = pg.evaluate(JR_NODES); st["art_requests"] = jr_requests(pg)
                gate[label] = st
                ctx.close()
            # switch ON in January on Ainsley: scene exists (positive control for the gate check)
            ctx, pg, errs = new_page(br)
            pg.goto(url(base, "kid-ainsley.html", "2027-01-03T15:00:00-06:00"), wait_until="load"); pg.wait_for_timeout(2500)
            st = pg.evaluate(JR_NODES); st["art_requests"] = jr_requests(pg)
            gate["on_jan03_ainsley_control"] = st
            ctx.close()
            out["gate"] = gate

        if want("backdrop"):
            # 10. wall December backdrop hold (speed fix): hidden only while January covers the wall; back on Feb 1;
            #     never hidden while January art is missing; midnight swap never shows a blank frame.
            BD = """() => { const ids = ['bg','gl','fx','poster']; const v = {}; ids.forEach(i => { const e = document.getElementById(i); v[i] = e ? getComputedStyle(e).visibility : null; });
              const sc = document.querySelector('.jr-scene'); const bg = document.querySelector('.jr-bg.jr-vis');
              const decIds = ['wardos-poster', 'wardos-gl'];
              const heldInline = ['bg', 'poster'].some(i => { const e = document.getElementById(i); return !!(e && e.style.visibility === 'hidden'); });
              const decVis = decIds.filter(i => { const e = document.getElementById(i); if (!e) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; });
              return { vis: v, hidden: ids.filter(i => v[i] === 'hidden'), decVisible: decVis, sceneOn: !!(sc && sc.classList.contains('jr-on')),
                       sceneOpacity: sc ? +getComputedStyle(sc).opacity : null, heldInline, bgPainted: !!(bg && !bg.hasAttribute('data-jr-standin') && (getComputedStyle(bg).backgroundImage.includes('url(') || (bg.querySelector('canvas.jr-bg-cv') && getComputedStyle(bg.querySelector('canvas.jr-bg-cv')).display !== 'none'))),
                       mode: document.documentElement.getAttribute('data-scene-mode'), videoPaused: (document.getElementById('bg') || {}).paused }; }"""
            bd = {}
            # M1 r4: Dec 31 23:59 prep decodes 12 bitmaps + composites 9 canvas steps across rAF (~3.3 s+ under load),
            # so a fixed 3000 ms wait raced prep completion. Wait on rAF for night === 'ready' (bounded at 20 s) and read
            # prepState on that exact frame so IL-195 (setting preparedBeforeMidnight in queuePhase, before the 1 s tick) stays tested.
            WAIT_NIGHT_PREP = """() => new Promise((resolve) => {
              const deadline = performance.now() + 20000;
              const check = () => {
                const p = window.JanRoll1 && JanRoll1.prepState ? JanRoll1.prepState() : null;
                if ((p && p.night === 'ready') || performance.now() >= deadline) return resolve(p);
                requestAnimationFrame(check);
              };
              requestAnimationFrame(check);
            })"""
            for label, iso, wait in [("dec31_2359", "2026-12-31T23:59:00-06:00", 3000), ("jan03", "2027-01-03T12:00:00-06:00", 5000)]:
                ctx, pg, errs = new_page(br)
                pg.goto(url(base, "wall.html", iso), wait_until="load")
                if label == "dec31_2359":
                    prep_now = pg.evaluate(WAIT_NIGHT_PREP)
                    bd[label] = pg.evaluate(BD)
                    bd[label]["prep"] = prep_now
                else:
                    pg.wait_for_timeout(wait)
                    bd[label] = pg.evaluate(BD)
                ctx.close()
            # Feb 1: hold the backdrop in January first, then move the engine clock to Feb 1 00:00 CT and check it returns
            ctx, pg, errs = new_page(br)
            pg.goto(url(base, "wall.html", "2027-01-31T23:00:00-06:00"), wait_until="load"); pg.wait_for_timeout(5000)
            bd["jan31_before_feb"] = pg.evaluate(BD)
            pg.evaluate("() => window.JanRoll1.setNow('2027-02-01T00:00:00-06:00')"); pg.wait_for_timeout(2500)
            bd["feb01"] = pg.evaluate(BD)
            bd["feb01"]["attr"] = pg.evaluate("() => document.documentElement.getAttribute('data-janroll')")
            ctx.close()
            # January bg art blocked: the backdrop must stay visible (stand-in is not a reason to hide December)
            ctx, pg, errs = new_page(br)
            pg.route("**/month-theme/january/bg/**", lambda route: route.abort())
            pg.goto(url(base, "wall.html", "2027-01-03T12:00:00-06:00"), wait_until="load"); pg.wait_for_timeout(5000)
            bd["jan03_bg_blocked"] = pg.evaluate(BD)
            ctx.close()
            # open across midnight Dec 31 -> Jan 1, unfrozen clock: sample every 200 ms; a blank frame is one where
            # neither the December backdrop nor a faded-in January scene is visible
            ctx, pg, errs = new_page(br)
            pg.goto(f"{base}/wall.html?now=2026-12-31T23%3A59%3A50-06%3A00", wait_until="load")
            blanks = 0; samples = 0; seen_jan = False; held_before_cover = False
            for i in range(110):
                st = pg.evaluate(BD); samples += 1
                jan_visible = st["sceneOn"] and (st["sceneOpacity"] or 0) > 0.05
                dec_visible = bool(st["decVisible"])
                if jan_visible: seen_jan = True
                if not jan_visible and not dec_visible: blanks += 1
                # The hold marks #bg and #poster hidden. That must not happen while January is still fading in.
                if st.get("heldInline") and (st["sceneOpacity"] is None or st["sceneOpacity"] < 0.99):
                    held_before_cover = True
                pg.wait_for_timeout(200)
            bd["midnight"] = {"samples": samples, "blank_frames": blanks, "january_seen": seen_jan, "held_before_cover": held_before_cover, "end": pg.evaluate(BD)}
            ctx.close()
            out["backdrop"] = bd

        br.close()
    out["http_errors"] = sorted({u for b in http_bad.values() for u in b})
    print(json.dumps(out))

if __name__ == "__main__":
    main()
