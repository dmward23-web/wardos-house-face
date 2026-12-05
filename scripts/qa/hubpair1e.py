"""HUBPAIR1e (0012/0013) · the pairing chip treats shown images as occupied space.
Real wall.html at 1080x1920 (portrait, where the WardOS mark sat under the chip on v1) and 1920x1080, unpaired, with the
public no-chip hide lifted by a test-only style tag (as pfchip1.py does). Three reads per size:
  natural : the chip as placed by the page; every shown <img> under the chip box (+8 px) is listed
  block   : a test <img> is dropped exactly over the chip's landed box, then resize; the chip must move off it
  ctrl    : the same box as an empty <div> (no text, no image), then resize; the chip must stay put (the image is the cause)
  plate   : HUBPAIR1f (0014) · two loads of wall.html?look=classic at 1920x1080, read after the full-bleed plate is complete:
            the plate is a backdrop, not occupied space, so both loads land the chip on the same band and no control is under it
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

CTRLS = """() => { const c = document.querySelector('.pf-flag--pair'); if (!c) return null; const r = c.getBoundingClientRect(); const G = 8;
  const sel = 'button,a[href],[role=button],[role=link],input,select,textarea,summary,[onclick],[tabindex]:not([tabindex="-1"])'; const hit = [];
  for (const el of document.body.querySelectorAll(sel)) { if (c.contains(el)) continue; const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0 || el.type === 'hidden') continue; const q = el.getBoundingClientRect();
    if (q.width && q.height && Math.min(q.right + G, r.right) > Math.max(q.left - G, r.left) && Math.min(q.bottom + G, r.bottom) > Math.max(q.top - G, r.top))
      hit.push((el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 24)); }
  const va = innerWidth * innerHeight; const big = [...document.body.getElementsByTagName('img')].filter(im => { const q = im.getBoundingClientRect(); return q.width * q.height >= va * 0.5 && im.complete && im.naturalWidth > 0; }).length;
  return {box: [r.left, r.top, r.width, r.height].map(v => Math.round(v)), display: getComputedStyle(c).display, ctrls: hit, plates: big}; }"""
PLATE_READY = "() => [...document.body.getElementsByTagName('img')].some(im => { const q = im.getBoundingClientRect(); return q.width * q.height >= innerWidth * innerHeight * 0.5 && im.complete && im.naturalWidth > 0; })"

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
        plate = []
        for rep in range(2):
            ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1, reduced_motion="reduce")
            ctx.add_init_script("try{localStorage.removeItem('wardos-private-feed-token')}catch(e){}")
            pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
            pg.goto(base + "/wall.html?look=classic", wait_until="load", timeout=60000)
            try:
                pg.wait_for_function(PLATE_READY, timeout=15000, polling=50); ready = True
            except Exception:
                ready = False
            pg.add_style_tag(content=SHOW)
            pg.wait_for_timeout(1500)
            o = pg.evaluate(CTRLS) or {}
            o["ready"] = ready; o["errors"] = errs
            plate.append(o)
            ctx.close()
        out["plate@1920x1080"] = plate
        br.close()
    httpd.shutdown()
    print(json.dumps(out))

if __name__ == "__main__":
    main()
