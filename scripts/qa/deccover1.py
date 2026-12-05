#!/usr/bin/env python3
"""DECCOVER1 · December boards must request the December plate and never a November wall.
clock.install, no ?now. One JSON line."""
import json, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
ROUTES = ["sheet-index", "sheet-today", "month", "sheet-chores", "sheet-allowance", "sheet-dan",
          "kid-ainsley", "kid-hayes", "kid-harris", "sheet-lights"]
CLOCKS = {
    "2026-12-04T07:30:00-06:00": "morning",
    "2026-12-04T15:30:00-06:00": "morning",
    "2026-12-04T20:30:00-06:00": "night",
}
NOV = "2026-11-15T12:00:00-06:00"
PIXELS = """() => {
  const c = document.getElementById('acer-cover');
  if (!c || !c.width) return null;
  const ctx = c.getContext('2d');
  const pts = [[0.15, 0.2], [0.5, 0.45], [0.82, 0.7]];
  return pts.map(([px, py]) => {
    const x = Math.max(0, Math.min(c.width - 1, Math.floor(c.width * px)));
    const y = Math.max(0, Math.min(c.height - 1, Math.floor(c.height * py)));
    const p = ctx.getImageData(x, y, 1, 1).data;
    return [p[0], p[1], p[2]];
  });
}"""


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)
    def log_message(self, *a):
        pass


def shoot(browser, base, route, iso):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
    ctx.clock.install(time=iso)
    page = ctx.new_page()
    urls = []
    page.on("request", lambda r: urls.append(r.url))
    page.goto(base + "/" + route + ".html", wait_until="domcontentloaded", timeout=30000)
    try:
        page.wait_for_function("() => document.getElementById('acer-cover') && document.getElementById('acer-cover').width > 0", timeout=12000)
    except Exception:
        pass
    page.wait_for_timeout(800)
    pixels = page.evaluate(PIXELS)
    ctx.close()
    return {"urls": urls, "pixels": pixels}


def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    out = {"rows": []}
    with sync_playwright() as p:
        browser = p.chromium.launch(**launch_kw(p, headless=True))
        nov = {}
        for route in ROUTES:
            nov[route] = shoot(browser, base, route, NOV)["pixels"]
        for iso, phase in CLOCKS.items():
            for route in ROUTES:
                shot = shoot(browser, base, route, iso)
                joined = "\n".join(shot["urls"])
                out["rows"].append({
                    "route": route,
                    "iso": iso,
                    "phase": phase,
                    "november": "month-theme/november/wall-" in joined or "month-theme/november/phone-" in joined,
                    "december": ("assets/month-theme/december/bg-wall-dec-%s.webp" % phase) in joined,
                    "pixels": shot["pixels"],
                    "novPixels": nov[route],
                })
        browser.close()
    httpd.shutdown()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
