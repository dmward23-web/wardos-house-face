#!/usr/bin/env python3
"""DECSYNC1 · December noon and 9pm must not share one November cover.
Prints one JSON line: Dec 4 12:00, Dec 4 21:00, Nov 30 12:00, Nov 30 21:00."""
import json, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
PROBE = r"""() => {
  const c = document.getElementById('acer-cover');
  let rgb = null;
  if (c && c.width) {
    try {
      const x = Math.floor(c.width / 2), y = Math.floor(c.height * 0.35);
      const p = c.getContext('2d').getImageData(x, y, 1, 1).data;
      rgb = [p[0], p[1], p[2]];
    } catch (e) { rgb = null; }
  }
  const tiles = [...document.querySelectorAll('.tile.ainsley, .tile.hayes, .tile.harris, .tile.dan')].map(el => getComputedStyle(el).backgroundImage);
  const win = document.querySelector('.hub-window img');
  const root = document.documentElement;
  return {
    rgb: rgb,
    tiles: tiles,
    window: win ? (win.getAttribute('src') || '') : '',
    scene: root.getAttribute('data-scene-phase'),
    nov: root.getAttribute('data-nov-phase'),
    bg: (getComputedStyle(root).getPropertyValue('--wg-hubbg') || '').trim()
  };
}"""


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)
    def log_message(self, *a):
        pass


def shoot(page, base, iso):
    page.goto(base + "/sheet-index.html?now=" + iso.replace("+", "%2B") + "&freeze=1", wait_until="domcontentloaded", timeout=60000)
    try:
        page.wait_for_function("() => document.documentElement.getAttribute('data-nov-phase') && document.querySelector('.tile.ainsley')", timeout=12000)
    except Exception:
        pass
    page.wait_for_timeout(1200)
    return page.evaluate(PROBE)


def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    out = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(**launch_kw(p, headless=True))
        ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1, screen={"width": 1920, "height": 1080})
        page = ctx.new_page()
        out["decNoon"] = shoot(page, base, "2026-12-04T12:00:00-06:00")
        out["decNight"] = shoot(page, base, "2026-12-04T21:00:00-06:00")
        out["novNoon"] = shoot(page, base, "2026-11-30T12:00:00-06:00")
        out["novNight"] = shoot(page, base, "2026-11-30T21:00:00-06:00")
        browser.close()
    httpd.shutdown()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
