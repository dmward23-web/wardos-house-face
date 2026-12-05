#!/usr/bin/env python3
"""DEC4ROUTE1 · a wall session returns to the cinema. A direct hub session does not."""
import json, threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)
    def log_message(self, *a):
        pass


def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    out = {}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        page = ctx.new_page()
        page.clock.install(time="2026-12-04T15:30:00-06:00")
        page.goto(base + "/wall.html", wait_until="domcontentloaded", timeout=30000)
        page.click("#chip-family")
        page.wait_for_url("**/sheet-index.html**", timeout=20000)
        page.wait_for_timeout(800)
        page.clock.fast_forward(125000)
        page.wait_for_url("**/wall.html**", timeout=15000)
        out["idle"] = page.evaluate("""() => ({
          file: location.pathname.split('/').pop(),
          look: document.documentElement.getAttribute('data-look')
        })""")
        page.goto(base + "/kid-hayes.html", wait_until="domcontentloaded", timeout=30000)
        page.wait_for_selector("a.wardos-home", timeout=15000)
        page.click("a.wardos-home")
        page.wait_for_url("**/wall.html**", timeout=15000)
        out["home"] = page.evaluate("() => location.pathname.split('/').pop()")
        ctx.close()
        ctx2 = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        page2 = ctx2.new_page()
        page2.clock.install(time="2026-12-04T15:30:00-06:00")
        page2.goto(base + "/sheet-index.html", wait_until="domcontentloaded", timeout=30000)
        page2.goto(base + "/kid-hayes.html", wait_until="domcontentloaded", timeout=30000)
        page2.wait_for_selector("a.wardos-home", timeout=15000)
        page2.click("a.wardos-home")
        page2.wait_for_timeout(1500)
        out["direct"] = page2.evaluate("() => location.pathname.split('/').pop()")
        br.close()
    httpd.shutdown()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
