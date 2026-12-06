"""DADFIT1 + ORBSTAGE1 (r15g) · real-browser check of the hub (sheet-index.html, pfOffline=1, loopback static server).
Injects the same synthetic worst-case Dad face H1P2D3 P2 uses (next leave + two rows) into the Dad seat and measures, at
1920x1080 and 2560x1440 (DPR 1): text outside the Dad tile or clipped by an overflow ancestor, horizontal scroll, and the
calm orb's rect against the viewport. Synthetic text only; no feeds, no network beyond loopback. Prints one JSON line."""
import json, os, sys, threading, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw_chrome import launch_kw
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
class H(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.startswith("/night/media/") or self.path.startswith("/api/"):
            self.send_response(404); self.end_headers(); return
        return super().do_GET()
INJECT = """() => {
  const s = document.querySelector('.tile.dan [data-dad-stage]'); if (!s) return false;
  s.innerHTML = '<div class="kf-face kf-day"><div class="kf-kicker">Next leave</div><div class="kf-loud">TODAY · 12:40</div>' +
    '<div class="kf-title">Harris flag · vs Smith (home) · arrive 1:00</div><div class="kf-rows">' +
    '<div class="kf-row"><span class="kf-mt">3:15</span><span class="kf-md">Hayes · Jones 9th birthday party · 4:00</span></div>' +
    '<div class="kf-row"><span class="kf-mt">5:30</span><span class="kf-md">Pumpkin patch</span></div></div></div>';
  return true; }"""
MEASURE = """() => {
  const t = document.querySelector('.tile.dan'), tb = t.getBoundingClientRect(), bad = [];
  const tw = document.createTreeWalker(t, NodeFilter.SHOW_TEXT);
  for (let n; (n = tw.nextNode());) { if (!n.textContent.trim()) continue; const e = n.parentElement, cs = getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue; const rg = document.createRange(); rg.selectNodeContents(n);
    /* WALLDECK1 r2 (locked 438x110 strip): a one-line ellipsis box (nowrap + overflow hidden + text-overflow ellipsis) is judged by its
       box, as the H1P2D4 fit law does; the range of its full text runs past the cut by design. Any other text keeps the range check. */
    const ell = cs.textOverflow === 'ellipsis' && /hidden|clip/.test(cs.overflowX) && /nowrap|pre/.test(cs.whiteSpace);
    for (const b of (ell ? [e.getBoundingClientRect()] : rg.getClientRects())) { if (b.width < 1) continue; const w = n.textContent.trim().slice(0, 40);
      if (Math.max(b.right - tb.right, tb.left - b.left, b.bottom - tb.bottom, tb.top - b.top) > 1) bad.push('outside tile.dan ' + w);
      for (let a = e; a && a !== t.parentElement; a = a.parentElement) { const s = getComputedStyle(a); if (!/hidden|clip/.test(s.overflowY)) continue;
        const ab = a.getBoundingClientRect(); if (Math.max(b.bottom - ab.bottom, ab.top - b.top) > 1) { bad.push('clipped ' + w); break; } } } }
  const lab = t.querySelector('.tile-label'), st = t.querySelector('[data-dad-stage]').getBoundingClientRect();
  if (lab && getComputedStyle(lab).display !== 'none') { const lb = lab.getBoundingClientRect(); if (lb.bottom > st.top + 1 && lb.top < st.bottom && lb.right > st.left + 1 && lb.left < st.right - 1) bad.push('stage covers Dad label'); }   /* WALLDECK1 r2: the strip puts the stage beside the label, so covering is a 2-D overlap (on the old card both spans overlapped, so it reads the same there) */
  const de = document.documentElement, orb = document.querySelector('.ori-calm-orb'), ob = orb && orb.getBoundingClientRect();
  return { bad, hscroll: de.scrollWidth - de.clientWidth, orb: ob && [Math.round(ob.left), Math.round(ob.top), Math.round(ob.right), Math.round(ob.bottom)], vw: innerWidth, vh: innerHeight };
}"""
srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = "http://127.0.0.1:%d" % srv.server_address[1]
out = {}
try:
    with sync_playwright() as p:
        b = p.chromium.launch(**launch_kw(p, headless=True))
        for w, h in ((1920, 1080), (2560, 1440)):
            c = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=1, reduced_motion="reduce")
            g = c.new_page()
            g.goto(base + "/sheet-index.html?pfOffline=1&spook=0", wait_until="load", timeout=90000)
            g.wait_for_function("!!document.querySelector('.tile.dan [data-dad-stage]') && !!document.querySelector('.ori-calm-orb')", timeout=60000)
            g.wait_for_timeout(1500)
            r = {"injected": g.evaluate(INJECT)}
            g.wait_for_timeout(400)
            r.update(g.evaluate(MEASURE))
            out["%dx%d" % (w, h)] = r
            c.close()
        b.close()
finally:
    srv.shutdown()
print(json.dumps(out))
