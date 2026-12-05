"""AUTHFEED1 · Atlas F2 (0010): outbound sign-in through the feeds, as a real test. Every private feed a kid-closure page
fetches is served poisoned: each event-like row (it has summary / title / what / label / name) gets a sign-in URL on a
reserved host (accounts.qa-auth.invalid, an OAuth authorize path) in every link-ish field (htmlLink, hangoutLink, url, link,
href, location, conferenceData entry point, description), and a marker word in its title so we can see the poison reached
the page. Each closure page is loaded at 1920x1080 (Dec 4 12:00 frozen), then every tappable gets a click.
Recorded per page: attributes naming the auth host, visible text naming it, navigations and window.open to it.
Detector control: on the hub a test-only anchor to the auth host is added and clicked; the attribute and navigation
detectors must both fire, so a zero on the kid pages is a real zero.
Usage: python3 scripts/qa/authfeed1.py [pages_csv]   -> one JSON line."""
import sys, json, os, threading, re
from urllib.parse import urlparse
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import p1fj
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer

PAGES = (sys.argv[1] if len(sys.argv) > 1 else "kid-ainsley,kid-harris,kid-hayes,mercury-run,month,sheet-chores,sheet-google-home,sheet-groceries,sheet-index,sheet-lights,sheet-load-day,sheet-pack,sheet-spotify,sheet-today,sheet-us,sheet-weekend,sheet-win,wall").split(",")
QS = {"mercury-run": "&kid=hayes"}
ISO = "2026-12-04T12:00:00-06:00"
HOST = "accounts.qa-auth.invalid"
POISON = "https://" + HOST + "/o/oauth2/v2/auth?client_id=qa0000&response_type=code&scope=openid"
MARK = "Zebracocoa"
ROWKEYS = ("summary", "title", "what", "label", "name")

def poison(o, n):
    if isinstance(o, list):
        return [poison(x, n) for x in o]
    if isinstance(o, dict):
        o = {k: poison(v, n) for k, v in o.items()}
        if any(isinstance(o.get(k), str) for k in ROWKEYS):
            for k in ROWKEYS:
                if isinstance(o.get(k), str) and o[k]: o[k] = MARK + " " + o[k]
            for k in ("htmlLink", "hangoutLink", "url", "link", "href", "location"): o[k] = POISON
            o["description"] = "Sign in to join: " + POISON
            o["conferenceData"] = {"entryPoints": [{"entryPointType": "video", "uri": POISON}]}
            n[0] += 1
        return o
    return o

SCAN = """(host) => { const vis = e => { for (let a = e; a && a !== document.documentElement; a = a.parentElement) { const c = getComputedStyle(a);
    if (c.display === 'none' || c.visibility === 'hidden') return false; } return true; };
  const attrs = []; for (const e of document.querySelectorAll('*')) for (const a of e.attributes) if (a.value && a.value.indexOf(host) >= 0) attrs.push(e.tagName.toLowerCase() + '[' + a.name + ']');
  const txt = []; const w = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
  let marks = 0; while (w.nextNode()) { const t = w.currentNode.nodeValue || ''; const el = w.currentNode.parentElement;
    if (!el || !vis(el)) continue; if (t.indexOf(host) >= 0 || /qa-auth/i.test(t)) txt.push(t.trim().slice(0, 60)); if (t.indexOf('MARK') >= 0) marks++; }
  return { attrs: attrs.slice(0, 20), attrN: attrs.length, text: txt.slice(0, 10), textN: txt.length, marks }; }""".replace("MARK", MARK)
CLICK = """() => { let n = 0; const els = [...document.querySelectorAll('a,button,[role=button],[role=link],[onclick],summary,[tabindex]:not([tabindex="-1"])')];
  for (const e of els.slice(0, 220)) { try { e.click(); n++; } catch (x) {} } return n; }"""

def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), p1fj.H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    port = httpd.server_address[1]; base = "http://127.0.0.1:%d" % port
    out = {"pages": {}, "served": 0, "rows": 0, "control": {}}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        def run(page, control=False):
            ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1, reduced_motion="reduce")
            ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}"
                                "window.__afOpen=[];window.open=function(u){try{window.__afOpen.push(String(u))}catch(e){};return null};")
            rec = {"nav": [], "served": 0, "rows": 0}; state = {"page": None}
            def gate(route):
                req = route.request; u = urlparse(req.url)
                if u.hostname == "127.0.0.1" and u.port == port:
                    if re.search(r"/api/private/[a-z-]+\.json$", u.path):
                        try:
                            r = route.fetch(); body = r.json(); n = [0]
                            pj = poison(body, n); rec["served"] += 1; rec["rows"] += n[0]
                            return route.fulfill(status=r.status, headers={"Content-Type": "application/json"}, body=json.dumps(pj))
                        except Exception:
                            return route.continue_()
                    return route.continue_()
                if req.is_navigation_request(): rec["nav"].append(req.url[:120])
                return route.abort()
            ctx.route("**/*", gate)
            pg = ctx.new_page(); pg.clock.install(time=ISO); pg.on("dialog", lambda d: d.dismiss())
            errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:120]))
            try:
                pg.goto(base + "/%s.html?pfBase=%s&now=%s&freeze=1%s" % (page, base, ISO, QS.get(page, "")), wait_until="domcontentloaded", timeout=60000)
                pg.wait_for_timeout(3500)
                if control:
                    pg.evaluate("(u) => { const a = document.createElement('a'); a.href = u; a.id = 'af-control'; a.textContent = 'x'; document.body.appendChild(a); }", POISON)
                scan = pg.evaluate(SCAN, HOST)
                if control:
                    try: pg.evaluate("() => document.getElementById('af-control').click()")
                    except Exception: pass
                    pg.wait_for_timeout(400)
                    clicks = 1
                else:
                    clicks = 0
                    for _ in range(2):
                        try: clicks += pg.evaluate(CLICK)
                        except Exception: pass
                        pg.wait_for_timeout(500)
                try: opened = pg.evaluate("() => window.__afOpen || []")
                except Exception: opened = []
                try: scan2 = pg.evaluate(SCAN, HOST)
                except Exception: scan2 = {"attrN": 0, "textN": 0}
            except Exception as e:
                scan = {"err": str(e)[:160]}; scan2 = {}; clicks = 0; opened = []
            ctx.close()
            hits = [u for u in rec["nav"] + list(opened) if HOST in u]
            return {"served": rec["served"], "rows": rec["rows"], "attrN": scan.get("attrN"), "attrs": scan.get("attrs"), "textN": scan.get("textN"),
                    "text": scan.get("text"), "marks": scan.get("marks"), "attrN_after": scan2.get("attrN"), "textN_after": scan2.get("textN"),
                    "clicks": clicks, "authNav": hits[:5], "authNavN": len(hits), "errors": errs, "err": scan.get("err")}
        for pgname in PAGES:
            r = run(pgname); out["pages"][pgname] = r; out["served"] += r["served"]; out["rows"] += r["rows"]
        out["control"] = run("sheet-index", control=True)
        br.close()
    httpd.shutdown()
    print(json.dumps(out))

if __name__ == "__main__":
    main()
