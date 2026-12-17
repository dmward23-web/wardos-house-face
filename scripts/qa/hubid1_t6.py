"""HUBID1 T6 · house-tapsync.js in a real page against the loopback mock hub (mockApplyTaps). Prints one JSON line.
argv: base (http://127.0.0.1:PORT), key, ids joined by ','. Chromium over a pipe, own temp profile, no debugging port."""
import sys as _s, os as _o, json; _s.path.insert(0, _o.path.dirname(_o.path.abspath(__file__))); from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

base, key, ids = _s.argv[1], _s.argv[2], _s.argv[3].split(",")
INIT = "localStorage.setItem('wardos-lights-proxy-token','qa'.repeat(10));localStorage.setItem('house-tapsync:seeded','1');"
out = {"pushed": False, "queued": -1, "readback": {}}
with sync_playwright() as p:
    b = p.chromium.launch(**launch_kw(p, args=["--disable-gpu"]))
    try:
        a = b.new_context(); a.add_init_script(INIT)
        pa = a.new_page(); pa.goto(base + "/page", wait_until="load")
        pa.evaluate("([k, ids]) => { const o = {}; ids.forEach(i => o[i] = true); localStorage.setItem(k, JSON.stringify(o)); }", [key, ids])
        pa.wait_for_function("() => window.HouseTapSync && HouseTapSync.state().queued === 0", timeout=20000)
        out["pushed"] = True
        out["queued"] = pa.evaluate("() => HouseTapSync.state().queued")
        c = b.new_context(); c.add_init_script(INIT)
        pc = c.new_page(); pc.goto(base + "/page", wait_until="load")
        st = {}
        for _ in range(60):  # the page pulls on load by itself; afterPull may reload the page once, so poll
            try:
                st = json.loads(pc.evaluate("(k) => localStorage.getItem(k)", key) or "{}")
                if all(st.get(i) is True for i in ids): break
            except Exception:
                pass
            pc.wait_for_timeout(500)
        out["readback"] = {i: st.get(i) is True for i in ids}
    finally:
        b.close()
print(json.dumps(out))
