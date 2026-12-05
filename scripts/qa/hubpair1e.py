"""HUBPAIR1e (0012/0013) · the pairing chip treats shown images as occupied space.
Real wall.html at 1080x1920 (portrait, where the WardOS mark sat under the chip on v1) and 1920x1080, unpaired, with the
public no-chip hide lifted by a test-only style tag (as pfchip1.py does). Three reads per size:
  natural : the chip as placed by the page; every shown <img> under the chip box (+8 px) is listed
  block   : a test <img> is dropped exactly over the chip's landed box, then resize; the chip must move off it
  ctrl    : the same box as an empty <div> (no text, no image), then resize; the chip must stay put (the image is the cause)
Usage: python3 scripts/qa/hubpair1e.py   -> one JSON line."""
import sys, json, os, threading
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import p1fj
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer

ISO = "2026-12-04T12:00:00-06:00"
SIZES = [("1080x1920", 1080, 1920), ("1920x1080", 1920, 1080)]
SHOW = "html body .pf-flag.pf-flag--pair[data-pair-needed]{display:block!important}"
PX = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg=="
CHIP = """() => { const c = document.querySelector('.pf-flag--pair'); if (!c) return null; const r = c.getBoundingClientRect();
  const g = {l: r.left - 8, t: r.top - 8, r: r.right + 8, b: r.bottom + 8}; const under = [];
  for (const im of document.body.getElementsByTagName('img')) { if (c.contains(im)) continue; const cs = getComputedStyle(im);
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue; const q = im.getBoundingClientRect();
    if (q.width && q.height && Math.min(q.right, g.r) > Math.max(q.left, g.l) && Math.min(q.bottom, g.b) > Math.max(q.top, g.t)) under.push(im.id || im.className || 'img'); }
  return {box: [r.left, r.top, r.width, r.height].map(v => Math.round(v * 10) / 10), display: getComputedStyle(c).display, under: under}; }"""
DROP = """([tag, box, src]) => { const e = document.createElement(tag); e.id = 'hp1e-probe'; if (tag === 'img') { e.src = src; e.alt = ''; }
  e.style.cssText = 'position:fixed;margin:0;padding:0;border:0;z-index:0;opacity:1;pointer-events:none;left:' + box[0] + 'px;top:' + box[1] + 'px;width:' + box[2] + 'px;height:' + box[3] + 'px';
  document.body.appendChild(e); return new Promise(res => { if (tag !== 'img' || e.complete) return res(true); e.onload = () => res(true); e.onerror = () => res(false); }); }"""

def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), p1fj.H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    out = {}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        for name, w, h in SIZES:
            for mode in ("block", "ctrl"):
                ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=1, reduced_motion="reduce")
                ctx.add_init_script("try{localStorage.removeItem('wardos-private-feed-token')}catch(e){}")
                pg = ctx.new_page(); pg.clock.install(time=ISO)
                errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
                pg.goto(base + "/wall.html?now=%s&freeze=1" % ISO, wait_until="domcontentloaded", timeout=60000)
                pg.wait_for_timeout(4000)
                pg.add_style_tag(content=SHOW)
                pg.evaluate("() => window.dispatchEvent(new Event('resize'))")
                pg.wait_for_timeout(1200)
                nat = pg.evaluate(CHIP)
                o = {"natural": nat, "errors": errs}
                if nat:
                    o["loaded"] = pg.evaluate(DROP, ["img" if mode == "block" else "div", nat["box"], PX])
                    pg.evaluate("() => window.dispatchEvent(new Event('resize'))")
                    pg.wait_for_timeout(1200)
                    o["after"] = pg.evaluate(CHIP)
                    o["probeUnder"] = "hp1e-probe" in (o["after"] or {}).get("under", [])
                out["%s@%s" % (mode, name)] = o
                ctx.close()
        br.close()
    httpd.shutdown()
    print(json.dumps(out))

if __name__ == "__main__":
    main()
