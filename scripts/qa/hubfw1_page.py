"""HUBFW1 T6/T9 · house-tapsync.js in a real page against the loopback mock (hubfw1.test.mjs serves it). Prints one JSON line.
argv: base (http://127.0.0.1:PORT), steps JSON file. Chromium over a pipe, own temp profile, no debugging port.
Clock: an init script freezes Date.now at a value the steps set (kept in localStorage, so it survives a reload)."""
import sys as _s, os as _o, json, time, urllib.request
_s.path.insert(0, _o.path.dirname(_o.path.abspath(__file__))); from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

base, steps = _s.argv[1], json.load(open(_s.argv[2]))
INIT = """(function(){var R=Date.now.bind(Date);Date.now=function(){var f=null;try{f=localStorage.getItem('__qa_clock')}catch(e){}return f!==null&&f!==''?Number(f):R()};})();
if(!localStorage.getItem('wardos-lights-proxy-token'))localStorage.setItem('wardos-lights-proxy-token','qa'.repeat(10));"""
out = {"steps": [], "warns": [], "errors": []}
Q = "house-tapsync:queue"; D = "house-tapsync:fwdead:v1"

def settle(pg):
    try: pg.wait_for_load_state("load", timeout=15000)
    except Exception: pass
    for _ in range(40):
        try:
            if pg.evaluate("() => !!window.HouseTapSync"): return
        except Exception: pass
        pg.wait_for_timeout(250)

def ev(pg, js, arg=None):
    for _ in range(6):
        try: return pg.evaluate(js, arg)
        except Exception as e:
            if "destroyed" in str(e) or "navigat" in str(e): settle(pg); continue
            raise
    raise RuntimeError("evaluate kept failing")

with sync_playwright() as p:
    b = p.chromium.launch(**launch_kw(p, args=["--disable-gpu"]))
    try:
        ctx = b.new_context(); ctx.add_init_script(INIT)
        pg = ctx.new_page()
        pg.on("console", lambda m: out["warns"].append(m.text) if m.type == "warning" else None)
        pg.on("pageerror", lambda e: out["errors"].append(str(e)[:200]))
        pg.goto(base + "/blank", wait_until="load")
        for st in steps:
            op = st["op"]; r = None
            if op == "clock": ev(pg, "(v) => localStorage.setItem('__qa_clock', String(v))", st["v"])
            elif op == "raw": ev(pg, "([k, v]) => localStorage.setItem(k, v)", [st["k"], st["v"]])
            elif op == "goto": pg.goto(base + "/page", wait_until="load"); settle(pg)
            elif op == "reload":
                try: pg.reload(wait_until="load")
                except Exception: pass
                settle(pg)
            elif op == "tap": ev(pg, "([k, id, v]) => { const o = JSON.parse(localStorage.getItem(k) || '{}'); o[id] = v; localStorage.setItem(k, JSON.stringify(o)); }", [st["k"], st["id"], st["v"]])
            elif op == "push":
                try: pg.evaluate("() => HouseTapSync.push()")
                except Exception: settle(pg)
                pg.wait_for_timeout(st.get("wait", 150))
            elif op == "ctl":
                req = urllib.request.Request(base + "/ctl", data=json.dumps(st["v"]).encode(), method="POST", headers={"content-type": "application/json"})
                urllib.request.urlopen(req, timeout=10).read()
            elif op == "wait": pg.wait_for_timeout(st["ms"])
            elif op == "snap":
                r = ev(pg, "([q, d, ks]) => ({ queue: JSON.parse(localStorage.getItem(q) || '[]'), dead: JSON.parse(localStorage.getItem(d) || '{}'), vals: Object.fromEntries(ks.map(k => [k, JSON.parse(localStorage.getItem(k) || '{}')])) })", [Q, D, st.get("keys", [])])
            out["steps"].append({"op": op, "tag": st.get("tag"), "r": r})
    finally:
        b.close()
print(json.dumps(out))
