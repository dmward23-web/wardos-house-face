"""WALLSCALE1 · Atlas 6:58 PM Dec 3 2026 (Alfred final-aa23 #1, media scope): every kid board and the Dad page below
1920 is exactly the 1920 wall, scaled. Real browser, Dec 4 fixture (p1fj), day 12:00 and night 21:30 frozen clocks.
For each route and size: the stage crop is compared with the 1920 render downscaled to the same box, and DOM asserts
check the day keys, banner and clock inside the canvas, the canvas centred, and Home clear of the clock.
Motion is held still in both renders (animations and transitions off, live canvases hidden) so only layout and art count;
the live layers (every visible canvas, iframe and video) are listed before that and must match the 1920 list.
Usage: python3 scripts/qa/wallscale1.py [shot_dir] [routes_csv] [sizes_csv]   -> one JSON line."""
import sys, json, os, io, threading
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import p1fj
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer
from PIL import Image, ImageChops, ImageStat

SHOTS = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] != "-" else None
ROUTES = (sys.argv[2] if len(sys.argv) > 2 else "kid-harris,kid-hayes,kid-ainsley,sheet-dan").split(",")
SIZE_ALL = [("1536", 1536, 864, 1, False), ("1280", 1280, 800, 1, False), ("ipad1180", 1180, 820, 2, True), ("p440", 440, 956, 3, True), ("p390", 390, 844, 3, True)]
SIZES = [s for s in SIZE_ALL if len(sys.argv) <= 3 or s[0] in sys.argv[3].split(",")]
TIMES = [("day", "2026-12-04T12:00:00-06:00"), ("night", "2026-12-04T21:30:00-06:00")]
STILL = ("*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}"
         "canvas{visibility:hidden!important}a.wardos-home,a.kw-home,a.hub-home{visibility:hidden!important}")
DOM = """() => {
  const vis = e => { for (let a = e; a && a !== document.documentElement; a = a.parentElement) { const c = getComputedStyle(a);
    if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) === 0 || a.hidden) return false; }
    const r = e.getBoundingClientRect(); return r.width >= 1 && r.height >= 1; };
  const st = document.querySelector('.wardos-stage'); if (!st) return { stage: null };
  const s = st.getBoundingClientRect(), R = r => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
  const inside = e => { const r = e.getBoundingClientRect(); return r.left >= s.left - 1 && r.top >= s.top - 1 && r.right <= s.right + 1 && r.bottom <= s.bottom + 1; };
  const days = [...document.querySelectorAll('.kw-week .kw-day')].filter(vis);
  const banner = [...document.querySelectorAll('.week-ahead')].filter(vis);
  const clock = [...document.querySelectorAll('.live-clock-host, [data-kw-clock]')].filter(vis);
  const home = [...document.querySelectorAll('a.wardos-home,a.kw-home,a.hub-home')].filter(vis)[0] || null;
  const ov = (a, b) => { const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return x.left < y.right - 0.5 && y.left < x.right - 0.5 && x.top < y.bottom - 0.5 && y.top < x.bottom - 0.5; };
  return { stage: [s.left, s.top, s.width, s.height].map(v => Math.round(v * 100) / 100), vw: document.documentElement.clientWidth, vh: innerHeight,
    centredX: Math.abs(s.left - (document.documentElement.clientWidth - s.width) / 2) <= 1, centredY: Math.abs(s.top - (innerHeight - s.height) / 2) <= 1,
    scaleOk: Math.abs(s.width / 1920 - Math.min(document.documentElement.clientWidth / 1920, innerHeight / 1080)) < 0.002,
    days: days.length, daysIn: days.filter(inside).length, banner: banner.length, bannerIn: banner.filter(inside).length,
    clock: clock.length, clockIn: clock.filter(inside).length, homeShown: !!home, homeOverClock: !!home && clock.some(c => ov(home, c)),
    scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight };
}"""

LAYERS = """() => {
  const vis = e => { for (let a = e; a && a !== document.documentElement; a = a.parentElement) { const c = getComputedStyle(a);
    if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) === 0 || a.hidden) return false; }
    const r = e.getBoundingClientRect(); return r.width >= 1 && r.height >= 1; };
  return [...document.querySelectorAll('canvas, iframe, video')].filter(vis).map(e => e.tagName.toLowerCase() + '.' + (String(e.className).trim().split(/\\s+/)[0] || e.id || '-')).sort();
}"""

def shot(pg):
    return Image.open(io.BytesIO(pg.screenshot(scale="css"))).convert("RGB")

def page(br, base, route, iso, w, h, d, mob):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=d, is_mobile=mob, has_touch=mob, reduced_motion="reduce")
    ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
    pg = ctx.new_page(); pg.clock.install(time=iso)
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.goto(base + "/%s.html?pfBase=%s&now=%s&freeze=1" % (route, base, iso), wait_until="domcontentloaded", timeout=60000)
    pg.wait_for_timeout(4000)
    # SETTLE1: month-overlay paints its coat canvas (km-paint) only once the scene host is up; under load that can land after 4 s.
    # Wait for it on every size (1920 included) so the layer set is compared settled; a coat that never shows times out loud.
    pg.wait_for_function("() => !document.querySelector('script[src*=\"month-overlay.js\"]') || !!document.getElementById('km-coat')", timeout=20000)
    pg.wait_for_timeout(300)
    layers = pg.evaluate(LAYERS)
    pg.add_style_tag(content=STILL); pg.wait_for_timeout(600)
    return ctx, pg, errs, layers

def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), p1fj.H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    out = {}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        for route in ROUTES:
            for tn, iso in TIMES:
                ctx, pg, errs, layers = page(br, base, route, iso, 1920, 1080, 1, False)
                ref = shot(pg); refdom = pg.evaluate(DOM); refdom["layers"] = layers; ctx.close()
                if SHOTS: ref.save(os.path.join(SHOTS, "ws-%s-%s-1920.png" % (route, tn)))
                out["%s@1920@%s" % (route, tn)] = dict(refdom, errors=errs)
                for name, w, h, d, mob in SIZES:
                    ctx, pg, errs, layers = page(br, base, route, iso, w, h, d, mob)
                    dom = pg.evaluate(DOM); img = shot(pg); ctx.close()
                    r = dict(dom, errors=errs, layers=layers)
                    if dom.get("stage"):
                        L, T, W, H = dom["stage"]
                        box = (round(L), round(T), round(L) + max(1, round(W)), round(T) + max(1, round(H)))
                        crop = img.crop(box); scaled = ref.resize(crop.size, Image.LANCZOS)
                        diff = ImageChops.difference(crop, scaled).convert("L")
                        hist = diff.histogram(); n = sum(hist)
                        r["meanDiff"] = round(ImageStat.Stat(diff).mean[0], 3)
                        r["pctOver48"] = round(100.0 * sum(hist[49:]) / n, 3)
                        if SHOTS:
                            crop.save(os.path.join(SHOTS, "ws-%s-%s-%s.png" % (route, tn, name)))
                    out["%s@%s@%s" % (route, name, tn)] = r
        br.close()
    httpd.shutdown()
    print(json.dumps(out))

if __name__ == "__main__":
    main()
