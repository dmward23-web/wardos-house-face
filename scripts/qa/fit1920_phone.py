"""FIT1920PHONE (Atlas ruling Dec 3 2026, Nov 9 single-1920-canvas lock) . Playwright, synthetic offline hub, loopback only.
Loads sheet-index.html at the wall size (1920x1080 DPR1) and at phone sizes (440x956@3x mobile, 390x844 mobile) and prints,
per size, the stage box, document scroll and every visible text leaf inside the stage (text + rect + clipped flag).
The node test (fit1920.mjs) asserts: the stage stays 1920x1080 and scales to fit the phone, no horizontal or vertical scroll, the stage
sits inside the viewport, every visible word and tile-micro word sits inside the scaled stage (canvas px), nothing is clipped,
the word count is fixed, and every word is >= 14 px at the 1920 wall."""
import sys, json, http.server, threading, functools
from playwright.sync_api import sync_playwright
sys.path.insert(0, __import__("os").path.dirname(__file__)); from pw_chrome import launch_kw
ROOT = sys.argv[1]
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:%d" % srv.server_address[1]
SIZES = [("wall", 1920, 1080, 1, False), ("p440", 440, 956, 3, True), ("p390", 390, 844, 1, True), ("ipad1180", 1180, 820, 2, True)]
MEASURE = """() => {
  const st = document.querySelector('.wardos-stage'); if (!st) return { stage: null };
  const r = st.getBoundingClientRect(), de = document.documentElement;
  const vis = (e) => { for (let x = e; x && x !== document.body; x = x.parentElement) { const c = getComputedStyle(x);
    if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) === 0) return false; } return e.getClientRects().length > 0; };
  const leaves = [];
  for (const e of st.querySelectorAll('*')) {
    if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|svg)$/i.test(e.tagName)) continue;
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\\s+/g, ' ').trim();
    if (!own || !vis(e)) continue;
    const b = e.getBoundingClientRect(); if (b.width < 0.5 || b.height < 0.5) continue;
    const cs = getComputedStyle(e);
    leaves.push({ t: own, x: b.left, y: b.top, r: b.right, b: b.bottom, fs: parseFloat(cs.fontSize), clip: (e.scrollWidth > e.clientWidth + 1 && cs.overflowX !== 'visible') || (e.scrollHeight > e.clientHeight + 1 && cs.overflowY !== 'visible') });
  }
  const micro = [...st.querySelectorAll('.tile-micro span.md')].filter(vis).map((e) => { const b = e.getBoundingClientRect(); return { t: e.textContent.trim(), x: b.left, y: b.top, r: b.right, b: b.bottom }; });
  const sw = st.querySelector('.leaveby .leaveby-switch');
  const swChips = sw && vis(sw) ? [...sw.querySelectorAll('*')].filter((e) => vis(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => e.textContent.trim()) : [];
  const lt = [...st.querySelectorAll('section.hub-lights')].filter(vis).map((e) => e.innerText.replace(/\\s+/g, ' ').trim());
  return { micro, sw: { present: !!sw, vis: !!(sw && vis(sw)), chips: swChips }, lights: lt, wm: document.documentElement.getAttribute('data-wallmedia'), stage: { w: st.offsetWidth, h: st.offsetHeight, x: r.left, y: r.top, r: r.right, b: r.bottom, rw: r.width, rh: r.height },
    inner: [innerWidth, innerHeight], scroll: [de.scrollWidth, de.scrollHeight], leaves };
}"""
out = {}
with sync_playwright() as p:
    b = p.chromium.launch(**launch_kw(p, headless=True))
    try:
        for name, w, h, dpr, mob in SIZES:
            c = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr, is_mobile=mob, has_touch=mob, reduced_motion="reduce")
            g = c.new_page()
            g.goto(BASE + "/sheet-index.html?pfOffline=1&spook=0&now=2026-12-04T07:30:00-06:00", wait_until="load", timeout=90000)
            g.wait_for_function("() => document.querySelector('.wardos-stage') && document.fonts.status === 'loaded'", timeout=30000)
            g.wait_for_timeout(2500)
            out[name] = g.evaluate(MEASURE)
            c.close()
    finally:
        b.close(); srv.shutdown()
print(json.dumps(out))
