"""AINSJAR1920 · real Dec 4 fixture, kid-ainsley at 1920x1080 DPR 1: her jar shows its state line at real size and no number.
Usage: python3 scripts/qa/ainsjar1920.py [iso]   Prints one JSON line."""
import sys, json, os, threading
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import p1fj
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer
iso = sys.argv[1] if len(sys.argv) > 1 else "2026-12-04T21:30:00-06:00"
httpd = ThreadingHTTPServer(("127.0.0.1", 0), p1fj.H); threading.Thread(target=httpd.serve_forever, daemon=True).start()
base = "http://127.0.0.1:%d" % httpd.server_address[1]
JS = r"""() => { const j = document.querySelector('#sec-jar'), st = j && j.querySelector('[data-jar-state]');
  const vis = el => { for (let a = el; a; a = a.parentElement) { const c = getComputedStyle(a); if (c.display === 'none' || c.visibility === 'hidden') return false; } return true; };
  const box = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; };
  const digits = []; if (j) { const w = document.createTreeWalker(j, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const el = n.parentElement, r = el.getBoundingClientRect(); if (/\d/.test(n.nodeValue) && vis(el) && r.width >= 4 && r.height >= 4) digits.push(n.nodeValue.trim()); } }
  let onTop = false; if (st) { const pe = st.style.getPropertyValue("pointer-events"), pp = st.style.getPropertyPriority("pointer-events"); st.style.setProperty("pointer-events", "auto", "important"); /* paint-order probe: the line is pointer-events none on purpose so the jar tap stays whole */ const r = st.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); onTop = !!e && (e === st || st.contains(e)); st.style.setProperty("pointer-events", pe, pp); }
  const bt = j && j.querySelector(".bank-top"); window.__bt = bt ? getComputedStyle(bt).position + "/" + getComputedStyle(bt).zIndex : null;
  const hitEl = st ? document.elementFromPoint(st.getBoundingClientRect().left + 60, st.getBoundingClientRect().top + 14) : null;
  return { bt: window.__bt, hit: hitEl ? hitEl.tagName + "." + String(hitEl.className) + " z=" + getComputedStyle(hitEl).zIndex : null, vw: innerWidth, vh: innerHeight, state: st ? st.textContent.trim() : null, box: st ? box(st) : null, sw: st ? st.scrollWidth : 0, cw: st ? st.clientWidth : 0,
    fs: st ? parseFloat(getComputedStyle(st).fontSize) : 0, shown: !!st && vis(st), onTop, jar: j ? box(j) : null, digits }; }"""
with sync_playwright() as p:
    br = p.chromium.launch(**launch_kw(p, headless=True))
    ctx, pg = p1fj.open_page(br, base, "/kid-ainsley.html?pfBase=%s&now=%s&freeze=1" % (base, iso), iso)
    pg.wait_for_timeout(3500)
    print(json.dumps(pg.evaluate(JS)))
    br.close()
httpd.shutdown()
