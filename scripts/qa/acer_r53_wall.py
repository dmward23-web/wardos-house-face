"""Groceries safe area, first camera tap, Cameras commit, Music slot, offline line."""
import json, os, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]

class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def do_GET(self):
        rel = self.path.split("?", 1)[0].lstrip("/") or "index.html"
        file = (ROOT / rel).resolve()
        if not str(file).startswith(str(ROOT)) or not file.is_file():
            self.send_error(404)
            return
        data = file.read_bytes()
        self.send_response(200)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=httpd.serve_forever, daemon=True).start()
base = "http://127.0.0.1:%d/" % httpd.server_address[1]
out = {}
with sync_playwright() as p:
    browser = p.chromium.launch(**launch_kw(p, headless=True))
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.goto(base + "sheet-groceries.html", wait_until="domcontentloaded", timeout=15000)
    page.wait_for_timeout(400)
    out["groceries"] = page.evaluate("""() => {
      const sel = ".fav, .add-btn, a.treat-kid, .ftr-chip, a.wardos-home";
      const nodes = Array.from(document.querySelectorAll(sel)).map(el => {
        const r = el.getBoundingClientRect();
        return { t: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 24), w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.bottom), x: Math.round(r.left) };
      });
      const panel = document.querySelector(".panel").getBoundingClientRect();
      return { nodes, bottom: Math.round(panel.bottom) };
    }""")
    ctx.close()

    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.add_init_script("localStorage.setItem('wardos-lights-proxy-token','wall-key-wall-key-01');sessionStorage.setItem('janroll1-welcome-dismissed:home','1');")
    page.goto(base + "sheet-index.html", wait_until="domcontentloaded", timeout=15000)
    page.wait_for_function("""() => {
      const line = document.getElementById("hub-offline-line");
      const music = document.getElementById("hub-spotify-tile");
      return line && !line.hidden && music && (music.textContent || "").indexOf("Music offline") >= 0;
    }""", timeout=8000)
    out.update(page.evaluate("""() => {
      const box = (el) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), bottom: Math.round(r.bottom), visible: s.display !== "none" && r.width > 0 && r.height > 0 };
      };
      const musicEl = document.getElementById("hub-spotify-tile");
      const music = box(musicEl);
      music.offline = (musicEl.querySelector(".sp-title") || {}).textContent || "";
      music.buttons = Array.from(musicEl.querySelectorAll(".sp-btn")).filter(b => getComputedStyle(b).display !== "none").map(b => {
        const r = b.getBoundingClientRect();
        return { label: b.getAttribute("aria-label"), x: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height), disabled: b.disabled || b.getAttribute("aria-disabled") === "true" };
      }).sort((a, b) => a.x - b.x);
      music.gaps = [];
      for (var gi = 1; gi < music.buttons.length; gi++) music.gaps.push(music.buttons[gi].x - music.buttons[gi - 1].right);
      const lights = document.getElementById("hub-lights-panel");
      const line = document.getElementById("hub-offline-line");
      return {
        music,
        lights: !!(lights && getComputedStyle(lights).display !== "none" && !lights.hidden),
        offline: line && !line.hidden ? line.textContent : "",
        calendarPlates: Array.from(document.querySelectorAll(".roster-title, .hub-next-title")).filter(el => el.textContent.indexOf("Calendar unavailable") >= 0 && getComputedStyle(el).display !== "none").length,
        launch: box(document.querySelector(".hub-launch"))
      };
    }"""))
    # WALLDECK1 r2 (Dan 4:55 PM CT Dec 5 2026): no camera box on the wall; cameras open only from the dock's Cameras tile.
    # Same 300 ms tap-to-request bar, now on that tile; a visible camera box is its own failure.
    cam_box = page.evaluate("""() => {
      const shown = (e) => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return c.display !== "none" && c.visibility !== "hidden" && r.width > 0 && r.height > 0; };
      const boxes = Array.from(document.querySelectorAll("#hub-cam-deck, a.hub-cam, img.hub-cam-media")).filter(shown).length;
      const a = Array.from(document.querySelectorAll("nav.hub-launch > a")).find((x) => /sheet-google-home\\.html/.test(x.getAttribute("href") || "") && /Cameras/.test(x.textContent));
      if (!a) return { boxes: boxes, tile: false };
      const r = a.getBoundingClientRect();
      return { boxes: boxes, tile: true, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    }""")
    out["camBoxes"] = cam_box["boxes"]
    out["camTile"] = cam_box["tile"]
    if not cam_box["tile"]:
        raise SystemExit("no Cameras tile to sheet-google-home.html in the dock")
    t_cam = time.perf_counter()
    # SPOT1 r53 re-point (Atlas ruling A, Dec 25): Part B emerg1-back.js adds ?from= to the tapped link, so match the
    # Cameras page by path, with or without a query string, then check the Cameras page actually loaded.
    def is_cameras(u):
        from urllib.parse import urlparse
        return urlparse(u).path.endswith("/sheet-google-home.html")
    with page.expect_request(lambda req: is_cameras(req.url), timeout=8000):
        page.mouse.click(cam_box["cx"], cam_box["cy"], delay=0)
    cam_ms = round((time.perf_counter() - t_cam) * 1000)  # IL-191: tap-to-request time, taken before the page-load wait
    page.wait_for_url(lambda u: is_cameras(str(u)), wait_until="domcontentloaded", timeout=8000)
    out["cam"] = {"navigated": is_cameras(page.url), "ms": cam_ms}
    try:
        page.goto("about:blank", wait_until="commit", timeout=2000)
    except Exception:
        pass
    ctx.close()

    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.goto(base + "sheet-google-home.html", wait_until="domcontentloaded", timeout=15000)
    page.wait_for_function("""() => {
      const a = document.getElementById("gh-home");
      if (!a) return false;
      const r = a.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + 8, r.top + 8);
      return !!(hit && (hit === a || a.contains(hit)));
    }""", timeout=8000)
    home_box = page.evaluate("""() => {
      const a = document.getElementById("gh-home");
      const r = a.getBoundingClientRect();
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    }""")
    t0 = time.perf_counter()
    with page.expect_request("**/sheet-index.html", timeout=8000):
        page.mouse.click(home_box["cx"], home_box["cy"], delay=0)
    request_ms = round((time.perf_counter() - t0) * 1000)
    page.wait_for_url("**/sheet-index.html", wait_until="commit", timeout=8000)
    out["home"] = {"request": request_ms, "ms": round((time.perf_counter() - t0) * 1000)}
    print(json.dumps(out), flush=True)
    os._exit(0)
