"""Unpaired banner, the 1920x1080 board canvas (letterbox scoped to 1920, Dan Nov 11), and a sub-page Home tap."""
import json
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]

def choose_artifact_dir():
    import tempfile
    env = os.environ.get("WARDOS_ARTIFACT_DIR", "").strip()
    candidates = []
    if env:
        candidates.append(Path(env))
    candidates.append(Path("/opt/cursor/artifacts/r53b-board"))
    for path in candidates:
        try:
            path.mkdir(parents=True, exist_ok=True)
            probe = path / ".wardos-write-probe"
            probe.write_text("ok", encoding="utf-8")
            probe.unlink()
            return path
        except OSError:
            continue
    return Path(tempfile.mkdtemp(prefix="wardos-r53b-board-"))

OUT = choose_artifact_dir()

class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def do_GET(self):
        rel = self.path.split("?", 1)[0].lstrip("/") or "index.html"
        if rel == "wx":
            self.send_response(404)
            self.end_headers()
            return
        file = (ROOT / rel).resolve()
        if not str(file).startswith(str(ROOT)) or not file.is_file():
            self.send_error(404)
            return
        data = file.read_bytes()
        kind = "text/html"
        if file.suffix == ".js":
            kind = "text/javascript"
        elif file.suffix == ".css":
            kind = "text/css"
        elif file.suffix == ".json":
            kind = "application/json"
        elif file.suffix == ".svg":
            kind = "image/svg+xml"
        elif file.suffix == ".png":
            kind = "image/png"
        elif file.suffix == ".webp":
            kind = "image/webp"
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except Exception:
            return

httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=httpd.serve_forever, daemon=True).start()
base = "http://127.0.0.1:%d/" % httpd.server_address[1]
SEL = [".hub-home", ".hub-window", ".tile.ainsley", ".tile.hayes", ".tile.harris", ".tile.dan", "#house-wx", "#hub-spotify-tile"]
BOXES = """(sel) => {
  const out = {};
  for (const s of sel) {
    const el = document.querySelector(s);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    out[s] = { x: r.x, y: r.y, w: r.width, h: r.height };
  }
  return out;
}"""

def banner_state(page):
    return page.evaluate("""() => {
      const b = document.getElementById('wardos-pair-banner');
      const cs = b ? getComputedStyle(b) : null;
      return { text: b ? b.textContent : '', shown: !!(cs && cs.display !== 'none' && cs.visibility !== 'hidden') };
    }""")

def visible_text(page):
    return page.evaluate("() => document.body.innerText || ''")

OFFLINE = "Calendar is taking a break"  # r53 re-point (Atlas ruling A, Dec 3): tests follow the product line

with sync_playwright() as p:
    browser = p.chromium.launch(**launch_kw(p, headless=True))
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.goto(base + "sheet-index.html?now=2026-11-15T12:30:00-06:00", wait_until="domcontentloaded", timeout=20000)
    page.wait_for_timeout(1500)
    page.wait_for_function("""() => {
      const t = document.querySelector('#hub-spotify-tile .sp-title');
      if (!t) return false;
      const s = getComputedStyle(t);
      return t.textContent.indexOf('Music') >= 0 && t.textContent.indexOf('offline') >= 0 && s.display !== 'none' && s.visibility !== 'hidden';
    }""", timeout=8000)
    bare = banner_state(page)
    assert bare["shown"] and bare["text"].strip() == "Setting up this screen", bare  # WALLDECK1 r2: calmer copy (Atlas ruling 2, Alfred rules)
    body = visible_text(page)
    assert "Calendar unavailable" not in body, body[:500]
    assert OFFLINE not in body, "offline line still visible while unpaired"
    music = page.evaluate("""() => {
      const t = document.querySelector('#hub-spotify-tile .sp-title');
      const s = getComputedStyle(t);
      const r = t.getBoundingClientRect();
      return { text: t.textContent, display: s.display, w: r.width, h: r.height };
    }""")
    assert music["text"] == "Music offline", music
    assert music["display"] != "none" and music["w"] > 8 and music["h"] > 8, music
    empty = page.evaluate("""() => Array.from(document.querySelectorAll('.roster-title')).filter(el => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return !(el.textContent || '').trim() && s.display !== 'none' && r.width > 2 && r.height > 2;
    }).length""")
    assert empty == 0, "empty roster chips still showing: %s" % empty
    hero = page.evaluate("() => document.querySelector('.hub-window img').getAttribute('src')")
    assert "hub-window-day-900x864" in hero, hero
    ref = page.evaluate(BOXES, SEL)
    page.screenshot(path=str(OUT / "day-1920.png"))
    page.screenshot(path=str(OUT / "unpaired-1920.png"))
    ctx.close()

    for iso, name in (("2026-11-15T16:55:00-06:00", "dusk-1920.png"), ("2026-11-15T19:30:00-06:00", "night-1920.png")):
        ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        page = ctx.new_page()
        page.goto(base + "sheet-index.html?now=" + iso, wait_until="domcontentloaded", timeout=20000)
        page.wait_for_timeout(1200)
        page.screenshot(path=str(OUT / name))
        if name == "night-1920.png":
            assert OFFLINE not in visible_text(page), "night unpaired still shows the offline line"
        ctx.close()

    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.add_init_script("localStorage.setItem('wardos-lights-proxy-token','wall-key-wall-key-01');")
    page.goto(base + "sheet-index.html?now=2026-11-15T12:30:00-06:00", wait_until="domcontentloaded", timeout=20000)
    page.wait_for_function("""() => {
      const line = document.getElementById('hub-offline-line');
      const text = line && line.querySelector('[data-offline-text]');
      return line && !line.hidden && text && text.textContent.indexOf('Calendar is taking a break') >= 0;
    }""", timeout=8000)
    paired_off = banner_state(page)
    assert not paired_off["shown"], paired_off
    card = page.evaluate("""() => {
      const line = document.getElementById('hub-offline-line');
      const text = line.querySelector('[data-offline-text]');
      const hero = document.querySelector('.hub-window').getBoundingClientRect();
      const cr = line.getBoundingClientRect();
      const tr = text.getBoundingClientRect();
      const bg = getComputedStyle(line).backgroundColor;
      return {
        cx: cr.x, cy: cr.y, cw: cr.width, ch: cr.height, cright: cr.right, cbottom: cr.bottom,
        tx: tr.x, ty: tr.y, tw: tr.width, th: tr.height, tright: tr.right, tbottom: tr.bottom,
        hx: hero.x, bg
      };
    }""")
    assert card["tx"] >= card["cx"] + 8 and card["tright"] <= card["cright"] - 8, card
    assert card["ty"] >= card["cy"] and card["tbottom"] <= card["cbottom"] + 0.5, card
    assert card["cx"] >= 48 and card["cy"] >= 48 and card["cright"] <= 1872 and card["cbottom"] <= 1032, card
    assert card["tx"] >= 48 and card["ty"] >= 48 and card["tright"] <= 1872 and card["tbottom"] <= 1032, card
    assert card["tx"] > card["hx"] + 8, card
    assert card["bg"] not in ("rgba(0, 0, 0, 0)", "transparent"), card
    # Dan Dec 5 4:55 PM (via Atlas): "The big ass Cameras can go away now with the camera tile."
    # The resting-camera row is retired on home: no camera box may render, and the dock's Cameras
    # tile must be on screen, tappable at its centre, clear of the offline line, and open the camera page.
    cams = page.evaluate("""() => {
      const line = document.getElementById('hub-offline-line').getBoundingClientRect();
      const boxes = Array.from(document.querySelectorAll('#hub-cam-deck, #hub-cam-deck .hub-cam, .hub-cam, [data-cam], .cam-tile')).filter(el => {
        const s = getComputedStyle(el), r = el.getBoundingClientRect();
        return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 2 && r.height > 2 && r.right > 0 && r.bottom > 0 && r.left < 1920 && r.top < 1080;
      }).map(el => el.id || el.className);
      const a = Array.from(document.querySelectorAll('nav.hub-launch > a')).find(x => (x.textContent || '').trim() === 'Cameras');
      if (!a) return { boxes, tile: null };
      const r = a.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      const overlap = !(r.right <= line.left || line.right <= r.left || r.bottom <= line.top || line.bottom <= r.top);
      return { boxes, tile: { x: r.x, y: r.y, w: r.width, h: r.height, href: a.getAttribute('href'),
        hit: !!(hit && hit.closest && hit.closest('nav.hub-launch > a') === a), overlap } };
    }""")
    assert cams["boxes"] == [], ("a camera box still renders on home", cams)
    t = cams["tile"]
    assert t is not None, cams
    assert t["href"] == "sheet-google-home.html", cams
    assert t["w"] >= 64 and t["h"] >= 64 and t["x"] >= 48 and t["y"] >= 48 and t["x"] + t["w"] <= 1872 and t["y"] + t["h"] <= 1032, cams
    assert t["hit"] and not t["overlap"], cams
    page.screenshot(path=str(OUT / "paired-offline-1920.png"))
    ctx.close()

    # Atlas Dec 3 ruling 1A: the Home tap is checked on a sub-page at 1920 (the hub is home), and the
    # letterbox check is scoped to 1920x1080 at DPR 1 under Dan's Nov 11 ruling. Both still fail on a break.
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.add_init_script("localStorage.setItem('wardos-lights-proxy-token','wall-key-wall-key-01');")
    page.goto(base + "sheet-pack.html?now=2026-11-15T12:30:00-06:00", wait_until="domcontentloaded", timeout=20000)
    page.wait_for_selector("a.wardos-home, a.hub-home", state="visible", timeout=8000)
    page.wait_for_timeout(800)
    hit = page.evaluate("""() => {
      const a = document.querySelector('a.wardos-home, a.hub-home');
      const r = a.getBoundingClientRect();
      const x = r.x + r.width / 2, y = r.y + r.height / 2;
      const el = document.elementFromPoint(x, y);
      const home = el && el.closest ? el.closest('a.hub-home, a.wardos-home') : null;
      return { ok: !!home, x: x, y: y, w: r.width, h: r.height, href: home ? home.getAttribute('href') : '', tag: el && el.tagName };
    }""")
    assert hit["ok"], ("Home tap is covered on sheet-pack at 1920", hit)
    assert hit["w"] >= 64 and hit["h"] >= 64, ("Home tap target under 64px", hit)
    page.mouse.click(hit["x"], hit["y"])
    page.wait_for_url("**/sheet-index.html*", timeout=8000)
    page.screenshot(path=str(OUT / "home-tap-1920.png"))
    ctx.close()

    bad = []
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.goto(base + "sheet-index.html?now=2026-11-15T12:30:00-06:00", wait_until="domcontentloaded", timeout=20000)
    page.wait_for_timeout(1200)
    lb = page.evaluate("""(sel) => {
      const d = document.documentElement;
      const st = document.querySelector('.wardos-stage');
      const r = st ? st.getBoundingClientRect() : null;
      const out = [];
      for (const s of sel) {
        const el = document.querySelector(s);
        if (!el) { out.push('missing ' + s); continue; }
        const b = el.getBoundingClientRect();
        if (b.width < 1 || b.height < 1) continue; /* hidden on the hub (e.g. .hub-home); presence is checked against the ref below */
        if (b.left < -0.5 || b.top < -0.5 || b.right > 1920.5 || b.bottom > 1080.5) out.push('off-canvas ' + s + ' ' + JSON.stringify([b.left, b.top, b.right, b.bottom]));
      }
      return { sw: d.scrollWidth, sh: d.scrollHeight, cw: d.clientWidth, ch: d.clientHeight,
               stage: r ? [r.x, r.y, r.width, r.height] : null, out: out };
    }""", SEL)
    if lb["sw"] > lb["cw"] + 1 or lb["sh"] > lb["ch"] + 1:
        bad.append("scroll 1920x1080 %s" % json.dumps(lb))
    st = lb["stage"]
    if st is None or any(abs(v - e) > 1 for v, e in zip(st, (0, 0, 1920, 1080))):
        bad.append("stage is not the full 1920x1080 canvas at scale 1: %s" % json.dumps(st))
    bad += lb["out"]
    got = page.evaluate(BOXES, SEL)
    for key, b0 in ref.items():
        b = got.get(key)
        if not b:
            bad.append("missing %s at 1920x1080" % key)
            continue
        for part in ("x", "y", "w", "h"):
            if abs(b[part] - b0[part]) > 1:
                bad.append("%s %s at 1920x1080 got %.1f want %.1f" % (key, part, b[part], b0[part]))
    page.screenshot(path=str(OUT / "letterbox-1920.png"))
    ctx.close()
    if bad:
        raise SystemExit("layout\\n" + "\\n".join(bad[:30]))
os._exit(0)
