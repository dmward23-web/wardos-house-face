#!/usr/bin/env python3
"""EMERG2 phone audit. Serves ROOT locally, mocks /api JSON, fixed clock.
Usage: emerg2_phone.py <outdir> [--root DIR] [--base DIR] [--sizes 390x844,430x932,1920x1080]
Phone checks (<=500 wide, portrait): no sideways scroll, stage no wider than the viewport, text >= 16px,
taps >= 44px, home button <= 64px, jars visible on kid boards, January welcome not clipped when present.
1920 check: screenshot diff against --base, 0 changed pixels required.
Run under flock /workspace/wright-scratch2/pw-heavy.lock."""
import json, os, sys, threading, datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ARGS = sys.argv[1:]
OUT = Path(ARGS[0] if ARGS and not ARGS[0].startswith("--") else "/workspace/wardos-work/EMERG2/audit")
def opt(name, default=None):
    return ARGS[ARGS.index(name) + 1] if name in ARGS else default
ROOT = Path(opt("--root", Path(__file__).resolve().parents[2])).resolve()
BASE = opt("--base")
SIZES = [tuple(map(int, s.split("x"))) for s in opt("--sizes", "390x844,430x932,1920x1080").split(",")]
PAGES = ["sheet-index.html", "wall.html", "sheet-dan.html", "kid-ainsley.html", "kid-hayes.html", "kid-harris.html", "sheet-spotify.html"]
KIDS = {"kid-ainsley.html", "kid-hayes.html", "kid-harris.html"}
OUT.mkdir(parents=True, exist_ok=True)
CLOCK = datetime.datetime.fromisoformat("2026-12-30T12:00:00-06:00")

def serve(root):
    class H(SimpleHTTPRequestHandler):
        def __init__(self, *a, **k):
            super().__init__(*a, directory=str(root), **k)
        def log_message(self, *a):
            pass
    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, "http://127.0.0.1:%d" % srv.server_address[1]

FREEZE = """
(() => {
  let seed = 1234567;
  Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const css = '*{animation-play-state:paused !important;transition:none !important;caret-color:transparent !important}';
  const add = () => { const s = document.createElement('style'); s.id = 'emerg2-freeze'; s.textContent = css; (document.head || document.documentElement).appendChild(s); };
  if (document.head) add(); else document.addEventListener('DOMContentLoaded', add);
  const stop = () => {
    document.querySelectorAll('video').forEach(v => { try { v.pause(); v.currentTime = 0; } catch (e) {} });
    document.querySelectorAll('svg').forEach(s => { try { s.pauseAnimations(); s.setCurrentTime(0); } catch (e) {} });
  };
  document.addEventListener('DOMContentLoaded', stop);
  window.addEventListener('load', stop);
})();
"""

AUDIT = r"""
() => {
  const iw = innerWidth;
  const de = document.documentElement;
  const vis = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5;
  };
  const textEls = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    if (!n.textContent.trim()) continue;
    const el = n.parentElement;
    if (!el || el.closest('script,style,noscript,svg,title')) continue;
    if (!vis(el)) continue;
    textEls.push(el);
  }
  const small = [];
  for (const el of new Set(textEls)) {
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < 15.5) small.push((el.tagName + '.' + String(el.className).slice(0, 40) + (el.id ? '#' + el.id : '')) + ' ' + fs.toFixed(1));
  }
  const taps = [];
  for (const el of document.querySelectorAll('a,button,[role=button],input,select,summary')) {
    if (!vis(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight * 3) continue;
    if (r.width < 43.5 || r.height < 43.5) taps.push((el.tagName + (el.id ? '#' + el.id : '') + '.' + String(el.className).slice(0, 30)) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
  }
  const wide = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (!vis(el)) continue;
    const r = el.getBoundingClientRect();
    let clipped = false;
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) { const o = getComputedStyle(a); if (o.overflowX !== 'visible' || o.overflow !== 'visible') { clipped = true; break; } }
    if (!clipped && document.documentElement.scrollWidth <= iw + 1 && document.body.scrollWidth <= iw + 1) clipped = true;
    if (!clipped && r.right > iw + 1.5 && r.left < iw && r.width > 4 && getComputedStyle(el).position !== 'fixed') {
      wide.push((el.tagName + (el.id ? '#' + el.id : '') + '.' + String(el.className).slice(0, 30)) + ' right=' + Math.round(r.right) + ' w=' + Math.round(r.width));
    }
  }
  const home = document.querySelector('a.wardos-home, a.kw-home, a.hub-home, .wardos-home');
  const hr = home && vis(home) ? home.getBoundingClientRect() : null;
  const jar = document.querySelector('.kw-jar-host');
  const jr = jar ? jar.getBoundingClientRect() : null;
  const stage = document.querySelector('.wardos-stage');
  const sr = stage ? stage.getBoundingClientRect() : null;
  const welcome = document.getElementById('jr-attract');
  let welcomeClip = null;
  if (welcome && vis(welcome)) {
    const clipped = [];
    for (const el of welcome.querySelectorAll('*')) {
      if (!vis(el) || !el.textContent.trim()) continue;
      if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== 'visible') clipped.push(String(el.className).slice(0, 30));
      const r = el.getBoundingClientRect();
      if (r.left < -1 || r.right > iw + 1) clipped.push(String(el.className).slice(0, 30) + ' offscreen');
    }
    welcomeClip = clipped;
  }
  return {
    iw, ih: innerHeight,
    phone: de.getAttribute('data-emerg2-phone'),
    scrollW: de.scrollWidth, bodyScrollW: document.body.scrollWidth,
    stageW: sr ? Math.round(sr.width) : null,
    stageTransform: stage ? stage.style.transform : null,
    small: small.slice(0, 12), smallN: small.length,
    taps: taps.slice(0, 12), tapsN: taps.length,
    wide: wide.slice(0, 12), wideN: wide.length,
    home: hr ? { w: Math.round(hr.width), h: Math.round(hr.height) } : null,
    jar: jar ? { display: getComputedStyle(jar).display, vis: getComputedStyle(jar).visibility, w: Math.round(jr.width), h: Math.round(jr.height) } : null,
    welcomeClip,
    textLen: (document.body.innerText || '').trim().length,
  };
}
"""

def mock(route):
    route.fulfill(status=200, content_type="application/json", body="{}")

# EMERG2 r7 · kid pages read the private feeds from ?pfBase= (loopback only). The old route mock
# answered every /api call with {}, so kid strips rendered "Nothing next" and the r6 phone overlap
# never showed. Serve the same live-shaped dump the strip geometry test uses.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import emerg2_phone_strip as _strip

def serve_live(root):
    kw, cal = _strip.build_feeds(Path(root).resolve())
    return _strip.serve(Path(root).resolve(), kw, cal)

def shoot(br, base, page, w, h, tag):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=1, reduced_motion="reduce")
    ctx.add_init_script(FREEZE)
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    if page not in KIDS:
        pg.route("**/api/**", mock)
    else:
        pg.add_init_script(_strip.FREEZE)
    pg.goto(base + "/" + page + "?now=2026-12-30T12:00:00-06:00&freeze=1" + (("&pfBase=" + base) if page in KIDS else ""), wait_until="domcontentloaded", timeout=60000)
    pg.wait_for_timeout(3500)
    pg.evaluate("() => { document.querySelectorAll('video').forEach(v => { try { v.pause(); v.currentTime = 0; } catch (e) {} }); }")
    pg.wait_for_timeout(400)
    shot = OUT / (tag + "-" + page.replace(".html", "") + "-" + str(w) + "x" + str(h) + ".png")
    pg.screenshot(path=str(shot), full_page=False)
    data = pg.evaluate(AUDIT)
    data["errors"] = errs[:5]
    data["shot"] = str(shot)
    ctx.close()
    return data

def raw(png):
    import subprocess
    return subprocess.run(["ffmpeg", "-v", "error", "-i", str(png), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout

def diff(a, b):
    ra, rb = raw(a), raw(b)
    if not ra or len(ra) != len(rb):
        return -1
    if ra == rb:
        return 0
    n = 0
    for i in range(0, len(ra), 3):
        if ra[i:i+3] != rb[i:i+3]:
            n += 1
    return n

def main():
    results = {"root": str(ROOT), "pages": {}}
    fails = []
    srv, base = serve_live(ROOT)
    bsrv = bbase = None
    if BASE:
        bsrv, bbase = serve_live(Path(BASE).resolve())
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        for page in PAGES:
            for (w, h) in SIZES:
                d = shoot(br, base, page, w, h, "after")
                key = page + "@" + str(w) + "x" + str(h)
                if w <= 500 and h > w:
                    probs = []
                    if d["phone"] != "1" and page != "wall.html":
                        probs.append("phone attr missing")
                    if d["scrollW"] > w + 1 or d["bodyScrollW"] > w + 1:
                        probs.append("sideways scroll %s/%s" % (d["scrollW"], d["bodyScrollW"]))
                    if d["stageW"] and d["stageW"] > w + 1:
                        probs.append("stage width %s" % d["stageW"])
                    if d["wideN"]:
                        probs.append("wide %s: " % d["wideN"] + "; ".join(d["wide"][:3]))
                    if d["smallN"]:
                        probs.append("text<16 %s: " % d["smallN"] + "; ".join(d["small"][:3]))
                    if d["tapsN"]:
                        probs.append("tap<44 %s: " % d["tapsN"] + "; ".join(d["taps"][:3]))
                    if d["home"] and (d["home"]["w"] > 64 or d["home"]["h"] > 64):
                        probs.append("home %sx%s" % (d["home"]["w"], d["home"]["h"]))
                    if page in KIDS and d["jar"] and (d["jar"]["display"] == "none" or d["jar"]["vis"] == "hidden" or d["jar"]["w"] < 2):
                        probs.append("jar hidden")
                    if d["welcomeClip"]:
                        probs.append("welcome clip: " + "; ".join(d["welcomeClip"][:3]))
                    if d["textLen"] < 20:
                        probs.append("almost no text")
                    d["problems"] = probs
                    if probs:
                        fails.append(key + " :: " + " | ".join(probs))
                elif w == 1920 and BASE:
                    bd = shoot(br, bbase, page, w, h, "before")
                    d["diff1920"] = diff(bd["shot"], d["shot"])
                    if d["diff1920"] != 0:
                        fails.append(key + " :: 1920 diff " + str(d["diff1920"]))
                results["pages"][key] = d
                print(key, json.dumps({k: d.get(k) for k in ("phone", "scrollW", "stageW", "stageTransform", "home", "jar", "smallN", "tapsN", "wideN", "diff1920", "problems", "errors")}), flush=True)
        br.close()
    srv.shutdown()
    if bsrv:
        bsrv.shutdown()
    results["fails"] = fails
    (OUT / "audit.json").write_text(json.dumps(results, indent=1))
    print("EMERG2_AUDIT_" + ("FAIL " if fails else "PASS ") + str(len(fails)))
    for f in fails:
        print("  " + f)
    return 1 if fails else 0

if __name__ == "__main__":
    sys.exit(main())

