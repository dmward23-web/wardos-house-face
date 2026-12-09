"""HOTFIX1 (c) (Atlas 4:13 PM Dec 8 2026; dedicated red asked by Alfred pre-review 5:52 PM). Real browser, hub (sheet-index) at
1920x1080 DPR 1, on neutral synthetic feeds the test writes (Qz* titles). With a long evening the hub left list never hides a row
behind "+N more", never cuts a row below the hub upper card, never ellipsis-cuts a row, and never drops under the 16 px wall floor.
Usage: python3 scripts/qa/hotfix1_c.py FEEDS_DIR NOW_ISO -> one JSON line (counts only)."""
import sys, json, os, threading
from pathlib import Path
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
ROOT = Path(HERE).parent.parent.resolve()
FEEDS = {}

class H(BaseHTTPRequestHandler):
    def log_message(self, *x):
        pass
    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path in FEEDS:
            body = FEEDS[path]
            self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body); return
        f = (ROOT / (path.lstrip("/") or "index.html")).resolve()
        if not str(f).startswith(str(ROOT)) or not f.is_file():
            self.send_error(404); return
        data = f.read_bytes()
        kind = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml"}.get(f.suffix, "application/octet-stream")
        self.send_response(200); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)

PROBE = """() => {
  const up = document.querySelector('.hub-upper');
  if (!up) return { hub: false };
  const vis = e => { for (let a = e; a && a !== document.documentElement; a = a.parentElement) { const c = getComputedStyle(a);
    if (c.display === 'none' || c.visibility === 'hidden' || a.hidden) return false; } const r = e.getBoundingClientRect(); return r.width >= 1 && r.height >= 1; };
  const ub = up.getBoundingClientRect();
  const more = [...document.querySelectorAll('.lb-more')].filter(vis).filter(e => /\\+\\s?\\d+\\s+more/.test(e.textContent || '')).length
    + [...up.querySelectorAll('*')].filter(e => !e.children.length && vis(e) && /^\\+\\s?\\d+\\s+more$/.test((e.textContent || '').trim())).length;
  const rowsAll = [...up.querySelectorAll('.lb-day-stop, .lb-day-tchip, .lb-list-row')];
  const hidden = rowsAll.filter(e => e.style.display === 'none').length;
  const rows = rowsAll.filter(vis);
  const clipped = rows.filter(e => e.getBoundingClientRect().bottom > ub.bottom + 1).length;
  const cut = [...up.querySelectorAll('.lb-day-what, .lb-day-t, .lb-day-part, .lb-day-tchip, .lb-list-row')].filter(vis)
    .filter(e => getComputedStyle(e).textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 1).length;
  const small = [...up.querySelectorAll('.lb-day-what, .lb-day-t, .lb-day-part, .lb-day-tchip, .lb-list-row')].filter(vis)
    .filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).length;
  const qz = rows.filter(e => /Qzstop/.test(e.textContent || '')).length;
  return { hub: true, rows: rows.length, qz, more, hidden, clipped, cut, small };
}"""

def main():
    feeds, now = sys.argv[1], sys.argv[2]
    for n in ("kids-week", "cal-live", "cal-months"):
        p = Path(feeds) / (n + ".json")
        if p.is_file(): FEEDS["/api/private/%s.json" % n] = p.read_bytes()
    FEEDS["/api/private/private-names.json"] = b'{"school":[]}'
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','hf1c-fixture-key')}catch(e){}")
        pg = ctx.new_page()
        errs = []; pg.on("pageerror", lambda e: errs.append(1))
        pg.goto(base + "/sheet-index.html?pfBase=%s&now=%s&freeze=1&spook=0" % (base, now.replace("+", "%2B")), wait_until="load", timeout=30000)
        pg.wait_for_timeout(3500)
        r = pg.evaluate(PROBE); r["errors"] = len(errs)
        ctx.close(); br.close()
    httpd.shutdown()
    print(json.dumps(r))

if __name__ == "__main__":
    main()
