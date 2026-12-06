"""PAIRUI1 · real-browser checks for the unpaired hub face. Usage:
  python3 scripts/qa/pairui1_viewport.py <unpaired|paired|offline|kid> [width] [height]
Serves the repo on a loopback port. Every request to another host is aborted, so nothing reaches a real hub,
camera proxy or Google. The paired scenario uses a fake key and points the hub at this loopback server, so its
feeds fail and the screen is paired but offline. Prints one JSON line."""
import json, os, sys, threading, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw_chrome import launch_kw
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
scenario = sys.argv[1]
w = int(sys.argv[2]) if len(sys.argv) > 2 else 440
h = int(sys.argv[3]) if len(sys.argv) > 3 else 956
class Q(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if urlparse(self.path).path.startswith("/api/"):
            body = b"{}"
            self.send_response(503); self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body); return
        return super().do_GET()
srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = "http://127.0.0.1:%d/" % srv.server_address[1]
page_name = {"kid": "kid-harris.html", "offline": "sheet-index.html?pfOffline=1"}.get(scenario, "sheet-index.html")
SNAP = """() => {
  const vis = e => { if (!e) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width>0 && r.height>0 && cs.display!=='none' && cs.visibility!=='hidden' && +cs.opacity>0 && !e.closest('[hidden]'); };
  const textEls = re => [...document.querySelectorAll('body *')].filter(e => vis(e) && [...e.childNodes].some(c => c.nodeType===3 && re.test(c.textContent)));
  const tag = e => String(e.className || e.tagName).split(' ')[0];
  const lb = [...document.querySelectorAll('.leaveby')];
  const cams = [...document.querySelectorAll('.hub-cam-rest-word')].filter(vis).map(e => e.textContent.trim());
  return {
    pairState: document.documentElement.getAttribute('data-pair-state'),
    needs: textEls(/needs pairing/i).map(tag),
    ready: textEls(/\\bready\\b/i).map(e => tag(e) + ':' + e.textContent.trim().slice(0, 40)),
    resting: textEls(/camera resting/i).length,
    leavebyVisible: lb.filter(vis).length,
    leavebyText: lb.filter(vis).map(e => e.textContent.replace(/\\s+/g, ' ').trim().slice(0, 60)),
    camWords: cams,
    breakLine: (() => { const l = document.getElementById('hub-offline-line'); return l && vis(l) ? l.textContent.trim() : null; })(),
    camBoxes: [...document.querySelectorAll('#hub-cam-deck, .hub-cam, img.hub-cam-media, .hub-cam-rest-pill')].filter(vis).length,
    forced: document.documentElement.hasAttribute('data-qa-forced-deck'),
    pairWord: [...document.querySelectorAll('.hub-lights-pairword')].filter(vis).length,
    bulkVisible: [...document.querySelectorAll('.hub-lights-bulk')].filter(vis).length,
    switches: [...document.querySelectorAll('#hub-lights-grid button, #hub-lights-grid [role=switch]')].filter(vis).length,
    kidPad: [...document.querySelectorAll('.kid-light-pad .light-pad-state')].map(e => e.textContent.trim()),
    pill: (() => { const l = document.querySelector('.hub-lights-pairword'), c = document.querySelector('.hub-cam-rest-pill');
      /* CAMREST4 · compare box to box (glow, fill, border, weight 400) and word to word (colour, weight) */
      const f = (e, wsel) => { if (!e || !vis(e)) return null; const cs = getComputedStyle(e), wd = e.querySelector(wsel) || e, ws = getComputedStyle(wd);
        return { shadow: cs.boxShadow, bg: cs.backgroundColor, border: cs.borderTopColor + ' ' + cs.borderTopWidth, boxWeight: cs.fontWeight, color: ws.color, weight: ws.fontWeight }; };
      return { lights: f(l, '.hub-lights-pairword-word'), cam: f(c, '.hub-cam-rest-word') }; })(),
    barAbsent: (() => { const P = document.getElementById('hub-lights-panel'); return !(P && vis(P)); })(),
    panel: (() => { const P = document.getElementById('hub-lights-panel'), g = document.querySelector('.hub-lights-pairword');
      if (!P || !vis(P)) return null; const r = P.getBoundingClientRect(); const q = g && vis(g) ? g.getBoundingClientRect() : null;
      return { w: Math.round(r.width), h: Math.round(r.height), pillH: q ? Math.round(q.height) : 0, pillW: q ? Math.round(q.width) : 0 }; })(),
    lightsText: [...document.querySelectorAll('#hub-lights-panel, .lights-gate, #lights-gate')].filter(vis).map(e => e.textContent.replace(/\\s+/g, ' ').trim().slice(0, 120))
  };
}"""
out = {"scenario": scenario, "errors": []}
with sync_playwright() as p:
    b = p.chromium.launch(**launch_kw(p, args=["--disable-gpu"]))
    ctx = b.new_context(viewport={"width": w, "height": h})
    def guard(route):
        host = urlparse(route.request.url).hostname
        if host in ("127.0.0.1",): return route.continue_()
        return route.abort()
    ctx.route("**/*", guard)
    if scenario in ("paired", "pairedForced"):
        ctx.add_init_script("try{localStorage.setItem('wardos-lights-proxy-token','qa-fake-key-0123456789abcdef');localStorage.setItem('wardos-lights-proxy','%s');}catch(e){}" % base.rstrip("/"))
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: out["errors"].append(str(e)[:200]))
    pg.goto(base + page_name, wait_until="load")
    if scenario == "pairedForced":
        # WALLDECK1 r2 (Dan Dec 5 4:55 PM: no camera box on home). The rest-word logic still runs in the hidden deck, so this
        # harness-only scenario pins the deck visible with an inline !important (beats the stylesheet) to keep proving the words.
        pg.evaluate("(()=>{const d=document.getElementById('hub-cam-deck');if(d)d.style.setProperty('display','grid','important');document.documentElement.setAttribute('data-qa-forced-deck','')})()")
    pg.wait_for_timeout(4500)
    out["t0"] = pg.evaluate(SNAP)
    pg.wait_for_timeout(2500)  # a later repaint must not bring the card or the switches back
    out["t1"] = pg.evaluate(SNAP)
    ctx.close(); b.close()
srv.shutdown()
print(json.dumps(out))
