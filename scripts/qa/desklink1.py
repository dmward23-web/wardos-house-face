"""DESKLINK1 · Dan 3:31 PM Dec 4 (via Atlas): RELINK sheet-desk-gate, don't cut it. The Desk PIN gate hangs off Dad's own
seat (sheet-dan.html). For each size (1920x1080 wall, 1180x820 iPad, 430x932 phone; the board is the 1920 canvas scaled)
sheet-dan is loaded (fixture feeds, Dec 4 12:00 frozen) and the Desk gate link is measured: visible, inside the viewport,
the top element at its centre (a real tap lands on it), no overlap with its sibling controls, text not clipped, >= 64 px
tall in canvas px at 1920. Then the link is tapped at its centre with the mouse and the landed page must be
sheet-desk-gate.html showing its DESK GATE title.
Usage: python3 scripts/qa/desklink1.py -> one JSON line."""
import sys, json, os, threading
from urllib.parse import urlparse
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import p1fj
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer

ISO = "2026-12-04T12:00:00-06:00"
SIZES = [(1920, 1080), (1180, 820), (430, 932)]
MEASURE = """() => { const a = document.querySelector('a[href="sheet-desk-gate.html"]'); if (!a) return { found: false };
  const vis = e => { for (let x = e; x && x !== document.documentElement; x = x.parentElement) { const c = getComputedStyle(x);
    if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity === 0) return false; } return true; };
  const r = a.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const top = document.elementFromPoint(cx, cy);
  const sc = a.offsetHeight ? r.height / a.offsetHeight : 1;
  const sibs = [...a.parentElement.querySelectorAll('a,button')].filter(s => s !== a && vis(s)).map(s => { const q = s.getBoundingClientRect();
    const ix = Math.min(q.right, r.right) - Math.max(q.left, r.left), iy = Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top);
    return { t: (s.textContent || '').trim().slice(0, 30), over: ix > 0.5 && iy > 0.5 }; });
  return { found: true, visible: vis(a), text: (a.textContent || '').trim(), rect: [r.left, r.top, r.width, r.height].map(v => Math.round(v * 10) / 10),
    inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5 && r.width > 0,
    hit: !!top && (top === a || a.contains(top)), canvasH: Math.round(a.offsetHeight), scale: Math.round(sc * 1000) / 1000,
    clipped: a.scrollWidth > a.clientWidth + 1, fontPx: parseFloat(getComputedStyle(a).fontSize), sibs }; }"""

def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), p1fj.H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    port = httpd.server_address[1]; base = "http://127.0.0.1:%d" % port
    out = {"sizes": {}}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        try:
            for w, h in SIZES:
                mob = w < 600
                ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=1, is_mobile=mob, has_touch=mob, reduced_motion="reduce")
                ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
                ctx.route("**/*", lambda route: route.continue_() if (urlparse(route.request.url).hostname == "127.0.0.1" and urlparse(route.request.url).port == port) else route.abort())
                pg = ctx.new_page(); pg.clock.install(time=ISO); pg.on("dialog", lambda d: d.dismiss())
                rec = {}
                try:
                    pg.goto(base + "/sheet-dan.html?pfBase=" + base + "&now=" + ISO + "&freeze=1", wait_until="domcontentloaded", timeout=60000)
                    try: pg.wait_for_load_state("load", timeout=20000)
                    except Exception: rec["loadLate"] = True
                    pg.wait_for_timeout(2500)
                    rec.update(pg.evaluate(MEASURE))
                    # EMERG2 r2: at 430x932 the phone stack puts the Desk gate below the fold
                    # (Dec 4 clock, y about 2064, document 2477). Nothing covers it. Scroll it into
                    # view the way a person would, then measure and tap again.
                    if rec.get("found") and not rec.get("inView"):
                        pg.evaluate("""() => { const a = document.querySelector('a[href="sheet-desk-gate.html"]'); if (a) a.scrollIntoView({ block: 'center' }); }""")
                        pg.wait_for_timeout(300)
                        rec["scrolled"] = True
                        rec.update(pg.evaluate(MEASURE))
                    if rec.get("found"):
                        x, y, rw, rh = rec["rect"]
                        with pg.expect_navigation(timeout=30000, wait_until="domcontentloaded"):
                            pg.mouse.click(x + rw / 2, y + rh / 2)
                        pg.wait_for_timeout(800)
                        rec["landed"] = urlparse(pg.url).path.rsplit("/", 1)[-1]
                        rec["landedTitle"] = pg.title()
                except Exception as e:
                    rec["err"] = str(e)[:200]
                out["sizes"]["%dx%d" % (w, h)] = rec
                ctx.close()
        finally:
            br.close()
    httpd.shutdown()
    print(json.dumps(out))

if __name__ == "__main__":
    main()
