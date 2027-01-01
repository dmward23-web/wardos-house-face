#!/usr/bin/env python3
"""IL-198 deterministic stale-request race test.
Makes kids-week request #1 hang, triggers cal-months HTTP 404 (which bumps ep['kids-week'] via revokeAll),
lets kids-week request #2 succeed 200 (rendering 18 rows live), and then releases stale request #1 200.
Pass: html has no pf-off-kids-week, PrivateFeed.state().feeds['kids-week'].status == 'live', and shown >= 3.
"""
import json, os, sys, threading
from http.server import ThreadingHTTPServer

TREE = os.path.realpath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(TREE, "scripts", "qa"))
import p1fj
import fixture_clock
import hotfix1_r7 as hr7
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), p1fj.H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    raw = json.loads((p1fj.FEED / "feed-kids-week.json").read_text())
    names = (hr7.nm(raw, hr7.B1), hr7.nm(raw, hr7.B2))
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
        kw_n = [0]
        held_req1 = []
        held_cm = []
        def hk(route):
            kw_n[0] += 1
            n = kw_n[0]
            if n == 1:
                body = json.loads((p1fj.FEED / "feed-kids-week.json").read_text())
                hr7.edit_kw(body)
                held_req1.append((route, None, json.dumps(body)))
                while held_cm:
                    held_cm.pop(0).fulfill(status=404, body='{"status":"missing"}', content_type="application/json")
                return
            r = route.fetch()
            body = r.json(); hr7.edit_kw(body)
            route.fulfill(response=r, body=json.dumps(body))
        def hc(route):
            r = route.fetch()
            body = r.json(); hr7.edit_cal(body, names, fixture_clock.fresh_iso(pin=hr7.T07))
            route.fulfill(response=r, body=json.dumps(body))
        def hcm(route):
            if not held_req1:
                held_cm.append(route)
                return
            route.fulfill(status=404, body='{"status":"missing"}', content_type="application/json")
        ctx.route("**/api/private/kids-week.json*", hk)
        ctx.route("**/api/private/cal-live.json*", hc)
        ctx.route("**/api/private/cal-months.json*", hcm)
        pg = ctx.new_page()
        pg.clock.install(time=hr7.T07)
        pg.goto(base + "/kid-" + hr7.B1 + ".html?pfBase=%s&now=%s&freeze=1" % (base, hr7.T07.replace("+", "%2B")), wait_until="domcontentloaded", timeout=30000)
        pg.wait_for_timeout(1800)
        try: pg.clock.run_for(1500)
        except Exception: pass
        pg.wait_for_timeout(200)
        # Now release stale request #1 (which started in epoch 0 before cal-months 404)
        for route, r, payload in held_req1:
            route.fulfill(status=200, body=payload, content_type='application/json')
        pg.wait_for_timeout(500)
        st = pg.evaluate("""() => {
          const pf = window.PrivateFeed.state();
          const s = (""" + hr7.STRIP + """)();
          return { htmlClass: document.documentElement.className, kw: pf.feeds['kids-week'], strip: s };
        }""")
        ctx.close()
        br.close()
    httpd.shutdown()
    kw = st.get("kw") or {}
    s = st.get("strip") or {}
    ok = (
        len(held_req1) == 1
        and "pf-off-kids-week" not in st.get("htmlClass", "")
        and kw.get("status") == "live"
        and s.get("shown", 0) >= 3
    )
    print(json.dumps({"ok": ok, "held": len(held_req1), "htmlClass": st.get("htmlClass"), "kw": kw, "built": s.get("built"), "shown": s.get("shown")}))
    return 0 if ok else 1

if __name__ == "__main__":
    sys.exit(main())
