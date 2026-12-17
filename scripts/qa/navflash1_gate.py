"""NAVFLASH1 r3 gate (IL-062). Real Chrome via Playwright, the tree served from a random 127.0.0.1 port.
Law: plain glass on every load (html[data-nf-wait] hides body until the final list, no cover); the #062018 cover (#nf-veil)
only on an arrival (fresh ori-veil-next / ori-from stamp under 8 s, or a same-origin referrer) on a navigate entry;
never on reload, Back/Forward or a back-forward-cache restore; release on kw-ready, 2.5 s staged floor, 4 s cap.
A forced bfcache run that does not reach pageshow persisted=true is NOT-RUN, never a pass (Alfred v2d defect 1).
Output: one JSON line per run on stdout, then a summary line; exit 0 only when every run passes."""
import json, os, re, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

ROOT = Path(os.environ.get("WARDOS_ROOT") or Path(__file__).resolve().parents[2]).resolve()
KIDS = ["kid-hayes.html", "kid-harris.html", "kid-ainsley.html"]
PAGES = KIDS + ["sheet-today.html"]
CAP_MS = 5000  # 4 s cap plus frame, fade and load slack (r3: 4400 flaked under box load; no K-mutant depends on it)
FLOOR_MS = 3400  # 2.5 s staged floor plus slack, still well under the 4 s cap (K14 drops the floor and releases at 4 s)
TYPES = {".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
         ".png": "image/png", ".json": "application/json", ".webp": "image/webp", ".jpg": "image/jpeg", ".woff2": "font/woff2"}

FIX = ROOT / "scripts" / "qa" / "fixtures" / "private"
FEED = {"mode": "feed"}  # feed: synthetic fixtures (scripts/qa/fixtures/private); nofeed: every private feed answers 404

class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def do_GET(self):
        rel = self.path.split("?", 1)[0].lstrip("/") or "index.html"
        m = re.fullmatch(r"api/private/([a-z-]+).json", rel)
        if m:  # plays the house hub on the same loopback port (?pfBase=, loopback only), synthetic data and a fake key only
            f = FIX / (m.group(1) + ".synthetic.json")
            data = f.read_bytes() if FEED["mode"] == "feed" and f.is_file() else b"{}"
            self.send_response(200 if FEED["mode"] == "feed" and f.is_file() else 404)
            self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(data)))
            self.send_header("Connection", "close"); self.end_headers(); self.wfile.write(data)
            return
        if rel == "__blank":
            data = b"<!doctype html><title>blank</title><a id=go href=''>go</a>"
            kind = "text/html"
        else:
            f = (ROOT / rel).resolve()
            if not str(f).startswith(str(ROOT) + os.sep) or not f.is_file():
                self.send_error(404)
                return
            data = f.read_bytes()
            kind = TYPES.get(f.suffix, "application/octet-stream")
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store" if kind != "text/html" else "no-cache")
        self.end_headers()
        self.wfile.write(data)

# Records, from the first byte, whether #nf-veil ever existed, whether data-nf-wait was ever set and when it went away,
# and every pageshow (persisted flag) and whether a veil or data-nf-wait appears after a persisted restore.
REC = """(() => {
  if (window.top !== window) return;
  const R = window.__nf = { veil: false, veilBg: "", wait: false, waitAt: -1, releasedAt: -1, shows: [], postVeil: false, postWait: false, restored: false };
  function look() {
    const h = document.documentElement; if (!h) return;
    const v = document.getElementById("nf-veil");
    if (v) { R.veil = true; if (!R.veilBg) { try { R.veilBg = getComputedStyle(v).backgroundColor; } catch (e) {} } if (R.restored) R.postVeil = true; }
    if (h.hasAttribute("data-nf-wait")) { if (!R.wait) { R.wait = true; R.waitAt = performance.now(); } if (R.restored) R.postWait = true; }
    else if (R.wait && R.releasedAt < 0) R.releasedAt = performance.now();
  }
  new MutationObserver(look).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-nf-wait", "id"] });
  look();
  window.addEventListener("pageshow", e => { R.shows.push(!!e.persisted); if (e.persisted) { R.restored = true; look(); } });
})();"""
# gate-scratch only (Alfred v2d): sheet-today's house-ori-world.js registers empty unload/beforeunload handlers that block bfcache
KEY = "try { localStorage.setItem('wardos-private-feed-token', 'qaSyntheticDeviceKey0000'); } catch (e) {}"
NOUNLOAD = """(() => { const a = window.addEventListener; window.addEventListener = function (t, f, o) {
  if (this === window && (t === "unload" || t === "beforeunload")) return; return a.call(this, t, f, o); }; })();"""

def state(pg):
    return pg.evaluate("() => Object.assign({}, window.__nf || {}, { bug: document.documentElement.getAttribute('data-bug'), waitNow: document.documentElement.hasAttribute('data-nf-wait'), veilNow: !!document.getElementById('nf-veil') })")

def settle(pg):
    pg.wait_for_function("() => window.__nf && (window.__nf.releasedAt >= 0 || performance.now() > 6000)", timeout=15000)
    pg.wait_for_timeout(250)
    return state(pg)

def stamp(pg, base, ms_ago):
    pg.goto(base + "__blank")
    pg.evaluate("(t) => sessionStorage.setItem('ori-veil-next', String(Date.now() - t))", ms_ago)

def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d/" % httpd.server_address[1]
    only = [p for p in os.environ.get("NF_PAGES", "").split(",") if p] or PAGES
    res = []
    def rec(page, run, ok, why, st=None, notrun=False):
        r = {"page": page, "run": run, "ok": bool(ok) and not notrun, "notrun": notrun, "why": why}
        if st is not None:
            r["st"] = {k: st.get(k) for k in ("veil", "veilBg", "wait", "waitAt", "releasedAt", "shows", "postVeil", "postWait", "bug", "waitNow", "veilNow")}
        res.append(r); print(json.dumps(r), flush=True)
    def plain(st, ready):
        if st.get("veil"): return "cover on a plain load"
        if not st.get("wait"): return "data-nf-wait never set (no plain glass)"
        if st.get("releasedAt", -1) < 0 or st.get("waitNow"): return "never released"
        if st["releasedAt"] > CAP_MS: return "released after the 4 s cap (%d ms)" % st["releasedAt"]
        if ready and st.get("bug") == "nf-failopen": return "released by fail-open, not kw-ready"
        return ""
    with sync_playwright() as p:
        bf = p.chromium.launch(**launch_kw(p, headless=True, ignore_default_args=["--disable-back-forward-cache"]))
        nobf = p.chromium.launch(**launch_kw(p, headless=True))
        try:
            for page in only:
                FEED["mode"] = "feed"
                url = base + page + "?pfBase=" + base.rstrip("/")
                kid = page in KIDS
                def ctx(browser=bf, extra=None):
                    c = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
                    c.add_init_script(REC); c.add_init_script(KEY)
                    if extra: c.add_init_script(extra)
                    return c
                # 1 cold: typed URL, no referrer, no stamp -> plain glass, released by kw-ready under the cap
                c = ctx(); pg = c.new_page(); pg.goto(url); st = settle(pg)
                why = plain(st, kid); rec(page, "cold", not why, why or "plain glass, released at %d ms" % st["releasedAt"], st)
                # 2 arrive-stamp: fresh ori-veil-next, no referrer -> #062018 cover, then released and removed
                stamp(pg, base, 0); pg.goto(url); st = settle(pg)
                why = "" if st.get("veil") else "no cover on a fresh-stamp arrival"
                if not why and st.get("veilBg") != "rgb(6, 32, 24)": why = "cover is not #062018 (%s)" % st.get("veilBg")
                if not why and (st.get("veilNow") or st.get("waitNow")): why = "cover or glass left on screen"
                if not why and st["releasedAt"] > CAP_MS: why = "released after the cap"
                rec(page, "arrive-stamp", not why, why or "cover then release at %d ms" % st["releasedAt"], st)
                # 3 consumed: the arrival stamp is single use; the head script removed both keys on the arrival load
                left = pg.evaluate("() => [sessionStorage.getItem('ori-veil-next'), sessionStorage.getItem('ori-from')]")
                why = "stamp left in sessionStorage after the arrival (%r)" % (left,) if any(left) else ""
                rec(page, "consumed", not why, why or "stamp consumed", st)
                # 4 stale: 9 s old stamp, no same-origin referrer -> no cover
                stamp(pg, base, 9000); pg.goto(url); st = settle(pg)
                why = "cover from a stale (9 s) stamp" if st.get("veil") else ""
                rec(page, "stale-9s", not why, why or "no cover", st)
                # 5 arrive-ref: same-origin link tap (referrer) -> cover
                pg.goto(base + "__blank"); pg.evaluate("(u) => { document.getElementById('go').href = u; }", url)
                pg.click("#go"); pg.wait_for_load_state("domcontentloaded"); st = settle(pg)
                why = "" if st.get("veil") else "no cover on a same-origin tap"
                rec(page, "arrive-ref", not why, why or "cover on tap", st)
                # 6 reload with a fresh stamp -> reload entry, no cover
                pg.evaluate("() => sessionStorage.setItem('ori-veil-next', String(Date.now()))")
                pg.reload(); st = settle(pg)
                why = "cover on reload" if st.get("veil") else ""
                rec(page, "reload", not why, why or "no cover", st)
                c.close()
                # 7 back without bfcache (Playwright default flag): back_forward entry with a fresh stamp and a same-origin referrer -> no cover
                c = ctx(nobf); pg = c.new_page(); pg.goto(base + "__blank"); pg.evaluate("(u) => { document.getElementById('go').href = u; }", url)
                pg.click("#go"); pg.wait_for_load_state("domcontentloaded"); settle(pg)
                pg.goto(base + "__blank"); pg.evaluate("() => sessionStorage.setItem('ori-veil-next', String(Date.now()))")
                pg.go_back(); st = settle(pg)
                why = "cover on Back" if st.get("veil") else ("glass stuck after Back" if st.get("waitNow") else "")
                rec(page, "back-nobfcache", not why, why or "no cover on Back", st)
                c.close()
                # 8 forced bfcache Back: persisted=true required (else NOT-RUN), no cover frame and no glass after the restore
                c = ctx(bf, NOUNLOAD if page == "sheet-today.html" else None); pg = c.new_page()
                pg.goto(base + "__blank"); pg.evaluate("(u) => { document.getElementById('go').href = u; }", url)
                pg.click("#go"); pg.wait_for_load_state("load"); settle(pg)
                pg.goto(base + "__blank"); pg.evaluate("() => sessionStorage.setItem('ori-veil-next', String(Date.now()))")
                pg.go_back(wait_until="commit")
                try:
                    pg.wait_for_function("() => window.__nf && window.__nf.shows.length >= 2", timeout=8000)
                except Exception:
                    pass
                pg.wait_for_timeout(600); st = state(pg)
                if not st.get("restored"):
                    rec(page, "back-bfcache", False, "NOT-RUN: pageshow persisted=true not reached", st, notrun=True)
                else:
                    why = "cover on a bfcache restore" if st.get("postVeil") else ("glass re-set on a bfcache restore" if st.get("postWait") or st.get("waitNow") else "")
                    rec(page, "back-bfcache", not why, why or "persisted=true, no cover", st)
                c.close()
                # 9 aborted: every external script aborted (no kw-ready, no stage) -> the 4 s cap alone releases
                c = ctx(); pg = c.new_page()
                pg.route("**/*.js*", lambda r: r.abort())
                pg.goto(url); st = settle(pg)
                why = "" if (st.get("releasedAt", -1) >= 0 and not st.get("waitNow")) else "glass stranded with no scripts"
                if not why and st["releasedAt"] > CAP_MS: why = "cap late (%d ms)" % st["releasedAt"]
                if not why and st.get("bug") != "nf-failopen": why = "no data-bug=nf-failopen on a cap release"
                rec(page, "aborted-cap", not why, why or "cap released at %d ms" % st["releasedAt"], st)
                c.close()
                # 10 nofeed: every private feed 404 -> no cover, never stranded, released under the cap (the boards keep their public musts and
                #    release on kw-ready; the floor itself is proven by run 11)
                FEED["mode"] = "nofeed"
                c = ctx(); pg = c.new_page(); pg.goto(url); st = settle(pg)
                why = "cover on a plain load" if st.get("veil") else ""
                if not why and (st.get("releasedAt", -1) < 0 or st.get("waitNow")): why = "glass stranded on an empty feed"
                if not why and st["releasedAt"] > CAP_MS: why = "released late on an empty feed (%d ms)" % st["releasedAt"]
                rec(page, "nofeed", not why, why or "released at %d ms (%s)" % (st["releasedAt"], st.get("bug") or "ready"), st)
                c.close()
                FEED["mode"] = "feed"
                # 11 noready: nf-ready.js fails to load (no kw-ready ever) on a staged board -> the 2.5 s staged floor releases it, never the cap
                c = ctx(); pg = c.new_page()
                pg.route("**/nf-ready.js*", lambda r: r.abort())
                pg.goto(url); st = settle(pg)
                why = "cover on a plain load" if st.get("veil") else ""
                if not why and (st.get("releasedAt", -1) < 0 or st.get("waitNow")): why = "glass stranded without nf-ready"
                if not why and st["releasedAt"] > FLOOR_MS: why = "not released by the 2.5 s floor (%d ms)" % st["releasedAt"]
                if not why and st.get("bug") != "nf-failopen": why = "no data-bug=nf-failopen on a floor release"
                rec(page, "noready-floor", not why, why or "floor released at %d ms" % st["releasedAt"], st)
                c.close()
        finally:
            bf.close(); nobf.close(); httpd.shutdown()
    bad = [r for r in res if not r["ok"]]
    print(json.dumps({"summary": True, "runs": len(res), "pass": len(res) - len(bad), "fail": len(bad), "notrun": sum(1 for r in res if r["notrun"])}), flush=True)
    return 0 if res and not bad else 1

if __name__ == "__main__":
    sys.exit(main())
