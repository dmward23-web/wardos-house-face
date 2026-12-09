"""DECHUB1: in December the hub window and the four person tiles use Prism's December snow-village slots in every phase,
   never November art; November keeps its own art. Real page at 1920x1080 DPR 1, neutral fixture feed. Prints one JSON object."""
import json, os, re, sys, threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw_chrome import launch_kw
import fixture_clock  # IL-037 · cache stamps on the real clock
ROOT = Path(__file__).resolve().parents[2]
FEED = ROOT / "scripts/qa/fixtures/day0-dec4"
T = {".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".jpg": "image/jpeg"}
class H(BaseHTTPRequestHandler):
    def log_message(s, *a): pass
    def do_GET(s):
        p = s.path.split("?", 1)[0].lstrip("/") or "index.html"
        m = re.match(r"api/private/([a-z-]+)\.json$", p)
        f = (FEED / ("feed-%s.json" % m.group(1))) if m else (ROOT / p).resolve()
        if not f.is_file(): s.send_error(404); return
        d = fixture_clock.restamp_bytes(f.read_bytes()) if m else f.read_bytes(); s.send_response(200);  # IL-037
        s.send_header("Content-Type", T.get(f.suffix, "application/octet-stream")); s.send_header("Content-Length", str(len(d))); s.end_headers()
        try: s.wfile.write(d)
        except Exception: pass
httpd = ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=httpd.serve_forever, daemon=True).start()
base = "http://127.0.0.1:%d" % httpd.server_address[1]
CASES = [("dec-morning", "2026-12-04T07:30:00-06:00"), ("dec-dusk", "2026-12-04T16:50:00-06:00"),
         ("dec-night", "2026-12-04T20:30:00-06:00"), ("nov-morning", "2026-11-20T09:00:00-06:00")]
PROBE = """() => {
  const fig = document.querySelector('.hub-window'), img = fig && fig.querySelector('img');
  const tiles = {};
  for (const k of ['ainsley', 'hayes', 'harris', 'dan']) { const t = document.querySelector('.tile.' + k); tiles[k] = t ? getComputedStyle(t).backgroundImage : null; }
  const novBg = [...document.querySelectorAll('*')].filter(e => /month-theme\\/november/.test(getComputedStyle(e).backgroundImage)).length;
  const novImg = [...document.images].filter(i => /month-theme\\/november/.test(i.currentSrc || i.src)).length;
  return { theme: document.documentElement.getAttribute('data-month-theme'), phase: document.documentElement.getAttribute('data-nov-phase'),
    hub: img ? img.getAttribute('src') : null, hubW: img ? img.naturalWidth : 0, tiles, novBg, novImg };
}"""
res = {}
with sync_playwright() as p:
    br = p.chromium.launch(**launch_kw(p, headless=True))
    for name, iso in CASES:
        ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1, has_touch=True)
        ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
        ctx.clock.install(time=iso)
        pg = ctx.new_page()
        nov_net = []
        pg.on("request", lambda r, L=nov_net: L.append(r.url.split("/")[-1]) if "november/" in r.url else None)
        pg.goto(base + "/sheet-index.html?pfBase=" + base + "&now=" + iso.replace("+", "%2B"), wait_until="load", timeout=60000)
        pg.wait_for_timeout(4000)
        res[name] = pg.evaluate(PROBE)
        res[name]["novNet"] = len(nov_net)
        res[name]["novNetFiles"] = sorted(set(nov_net))[:12]
        if os.environ.get("DECHUB1_SHOTS"): pg.screenshot(path=os.path.join(os.environ["DECHUB1_SHOTS"], "dechub1-%s.png" % name))
        ctx.close()
    br.close()
httpd.shutdown()
print(json.dumps(res))
