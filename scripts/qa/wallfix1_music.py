#!/usr/bin/env python3
"""WALLFIX1 #3 · the hub music card in its PLAYING state at 1920x1080 DPR 1 (WALLDECK1 only ever shot it offline).
The page's own /api/spotify read is answered in-browser (an init-script fetch shim for that one path) with a neutral now-playing body, so nothing on
:8788 is touched. Checks: every visible control is >=64x64, wholly inside the card and the 48px safe area, and is the top
element at its centre; every visible text line in the card is wholly inside the card (nothing clipped) and >=24px.
Also runs a long-title variant. A nowrap+ellipsis line is judged by its own box (that is the clip the design chose). Prints one JSON line; exit 0 only when every check passes.

  python3 scripts/qa/wallfix1_music.py [--out FILE]
"""
import argparse, json, threading, sys
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fixture_clock import open_context, release_context, stop_httpd
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
ap = argparse.ArgumentParser(); ap.add_argument("--out", default=""); ap.add_argument("--shot", default="")
a = ap.parse_args()

def body(title, artist):
    return {"ok": True, "state": "playing", "player": {"isPlaying": True, "progressMs": 60000,
            "device": {"id": "d1", "name": "Living Room", "volume": 40},
            "item": {"name": title, "artists": artist, "album": "Fields at Dusk", "durationMs": 214000}}}
CASES = {"playing": body("Lantern Season", "The Quiet Ridge"),
         "long": body("Glow in the Pines and the Long Road Home Again", "Northbound Kids and the Lantern Choir")}

PROBE = r"""() => {
  const t = document.getElementById('hub-spotify-tile'); if (!t) return { err: 'no tile' };
  const vis = (e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0 && r.width > 0 && r.height > 0 && !e.closest('[hidden]'); };
  const R = t.getBoundingClientRect(); const bad = [];
  const ins = (r) => r.left >= R.left - 0.5 && r.top >= R.top - 0.5 && r.right <= R.right + 0.5 && r.bottom <= R.bottom + 0.5;
  const btns = [...t.querySelectorAll('.sp-btn')].filter(vis);
  btns.forEach((b) => { const r = b.getBoundingClientRect(); const k = b.getAttribute('data-sp-act') || b.className;
    if (r.width < 64 || r.height < 64) bad.push('touch<64 ' + k + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
    if (!ins(r)) bad.push('control outside card ' + k);
    if (r.left < 48 || r.top < 48 || r.right > 1872 || r.bottom > 1032) bad.push('control outside safe area ' + k);
    const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!h || !(h === b || b.contains(h))) bad.push('control not on top ' + k); });
  const w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT); let n; const lines = [];
  while ((n = w.nextNode())) { if (!n.textContent.trim()) continue; const p = n.parentElement; if (!vis(p)) continue;
    const rg = document.createRange(); rg.selectNodeContents(n); const rs = [...rg.getClientRects()];
    const ps = getComputedStyle(p), ell = ps.textOverflow === 'ellipsis' && ps.whiteSpace === 'nowrap' && ps.overflowX === 'hidden';
    if (ell) { const r = p.getBoundingClientRect(); lines.push(p.className); if (!ins(r)) bad.push('text clipped ' + String(p.className).split(' ')[0]); if (r.height < 24) bad.push('ellipsis box cut ' + String(p.className).split(' ')[0]); }
    else rs.forEach((r) => { if (r.width < 1) return; lines.push(p.className); if (!ins(r)) bad.push('text clipped ' + String(p.className).split(' ')[0]); });
    const fs = parseFloat(getComputedStyle(p).fontSize); if (fs < 24) bad.push('text<24 ' + String(p.className).split(' ')[0] + ' ' + fs); }
  if (R.left < 48 || R.top < 48 || R.right > 1872 || R.bottom > 1032) bad.push('card outside safe area');
  return { phase: t.getAttribute('data-sp-phase'), card: [R.left, R.top, R.width, R.height].map(Math.round), controls: btns.length, lines: lines.length, bad };
}"""

handler = partial(SimpleHTTPRequestHandler, directory=str(ROOT)); handler.log_message = lambda *x: None
httpd = ThreadingHTTPServer(("127.0.0.1", 0), handler); threading.Thread(target=httpd.serve_forever, daemon=True).start()
PORT = httpd.server_address[1]; out = {}
SPY = r"""(function(){var B=%s,f=window.fetch;window.fetch=function(u,o){if(/\/api\/spotify(\?|$)/.test(String(u&&u.url||u)))return Promise.resolve(new Response(JSON.stringify(B),{status:200,headers:{'Content-Type':'application/json'}}));return f.apply(this,arguments);};})();"""
INIT = "localStorage.setItem('wardos-lights-proxy-token','wf1-fixture-key');"
try:
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        try:
            for name, js in CASES.items():
                ctx, page = open_context(br, init=INIT + SPY % json.dumps(js), viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
                try:
                    pass
                    page.goto("http://127.0.0.1:%d/sheet-index.html?pfOffline=1&spook=0&now=2026-12-06T13:00:00-06:00&freeze=1" % PORT, wait_until="load", timeout=15000)
                    try: page.wait_for_selector("#hub-spotify-tile[data-sp-phase=playing]", timeout=8000)
                    except Exception: pass
                    page.wait_for_timeout(800)
                    out[name] = page.evaluate(PROBE)
                    if a.shot: page.screenshot(path=a.shot.replace(".png", "-" + name + ".png"), clip={"x": 0, "y": 600, "width": 560, "height": 320})
                finally:
                    release_context(page, ctx)
        finally:
            br.close()
finally:
    stop_httpd(httpd)
ok = all(v.get("phase") == "playing" and v.get("controls", 0) >= 2 and not v.get("bad") for v in out.values())
out["pass"] = ok
if a.out: Path(a.out).write_text(json.dumps(out, indent=1))
print(json.dumps(out)); sys.exit(0 if ok else 1)
