"""PFCHIP1 · Atlas F4 (0010): the pairing chip (the only pf-flag) rendered on a real staged board and measured.
Public surfaces hide it on purpose (house-scroll.css / wall-acer-lock.css: no pairing chip on a wall face), so this
fixture alone lifts that hide rule with a test-only style tag, on an unpaired screen (no device key), and measures where
the chip lands in 1920x1080 canvas px at 1920x1080, 1180x820 (iPad landscape) and 430x932 (phone). Wall-scaled means the
canvas rect is the same at every size and the chip sits inside the stage.
Usage: python3 scripts/qa/pfchip1.py [shot_dir] [routes_csv]   -> one JSON line."""
import sys, json, os, io, threading
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import p1fj
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer
from PIL import Image

SHOTS = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] != "-" else None
ROUTES = (sys.argv[2] if len(sys.argv) > 2 else "sheet-index,sheet-dan").split(",")
SIZES = [("1920", 1920, 1080, 1, False), ("ipad1180", 1180, 820, 2, True), ("p430", 430, 932, 3, True)]
ISO = "2026-12-04T12:00:00-06:00"
SHOW = "html body .pf-flag.pf-flag--pair[data-pair-needed]{display:block!important}"
MEASURE = """() => {
  const c = document.querySelector('.pf-flag--pair'); const st = document.querySelector('.wardos-stage');
  if (!c) return { chip: null, stage: !!st };
  const r = c.getBoundingClientRect(), cs = getComputedStyle(c);
  const o = { chip: true, inStage: !!st && st.contains(c), display: cs.display, w: r.width, h: r.height,
    pairState: document.documentElement.getAttribute('data-pair-state'), stageAttr: document.documentElement.getAttribute('data-wardos-stage') };
  if (st) { const s = st.getBoundingClientRect(), k = s.width / 1920;
    o.scale = Math.round(k * 10000) / 10000;
    o.canvas = [(r.left - s.left) / k, (r.top - s.top) / k, r.width / k, r.height / k].map(v => Math.round(v * 10) / 10);
    o.inside = r.left >= s.left - 1 && r.top >= s.top - 1 && r.right <= s.right + 1 && r.bottom <= s.bottom + 1;
    o.box = [r.left, r.top, r.right, r.bottom].map(Math.round); }
  return o;
}"""

def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), p1fj.H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    out = {}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        for route in ROUTES:
            for name, w, h, d, mob in SIZES:
                ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=d, is_mobile=mob, has_touch=mob, reduced_motion="reduce")
                ctx.add_init_script("try{localStorage.removeItem('wardos-private-feed-token')}catch(e){}")
                pg = ctx.new_page(); pg.clock.install(time=ISO)
                errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
                pg.goto(base + "/%s.html?now=%s&freeze=1" % (route, ISO), wait_until="domcontentloaded", timeout=60000)
                pg.wait_for_timeout(4000)
                hidden = pg.evaluate("() => { const c = document.querySelector('.pf-flag--pair'); return c ? getComputedStyle(c).display : null; }")
                pg.add_style_tag(content=SHOW)
                pg.evaluate("() => window.dispatchEvent(new Event('resize'))")
                pg.wait_for_timeout(1800)
                o = pg.evaluate(MEASURE); o["publicDisplay"] = hidden; o["errors"] = errs
                if SHOTS and o.get("box"):
                    img = Image.open(io.BytesIO(pg.screenshot(scale="css"))).convert("RGB")
                    img.save(os.path.join(SHOTS, "pfchip-%s-%s.png" % (route, name)))
                out["%s@%s" % (route, name)] = o
                ctx.close()
        br.close()
    httpd.shutdown()
    print(json.dumps(out))

if __name__ == "__main__":
    main()
