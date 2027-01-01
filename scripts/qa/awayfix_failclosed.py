#!/usr/bin/env python3
"""AWAYFIX fail-closed QA test + restamp mutant check.
Proves that a live away kids-week stamped yesterday (no rows for today):
  (a) fails closed on every hub outage / fetch failure (503, 530, network, timeout, all-down),
  (b) fails closed on revoke (cal-months 404, revokeAll, kids-week 403),
  (c) fails closed on in-flight drop or revoke,
  (d) stays live on fresh 200 while preserving its real yesterday refreshedAt (never restamped),
  (e) drops across CT midnight via ageRule(),
  (f) clears cleanly when a fresh today-stamped 6 AM refresh arrives.
Pass --with-mutant to also verify that re-introducing the restamp makes the suite go RED.
Synthetic feeds only; loopback 127.0.0.1."""
import datetime as dt, json, mimetypes, os, shutil, subprocess, sys, tempfile, threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

CT = dt.timezone(dt.timedelta(hours=-6))
NOW = dt.datetime.now(CT)
TODAY = NOW.date()
YDAY = TODAY - dt.timedelta(days=1)

def z(d):
    return d.astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z")

def build_feeds():
    fri = TODAY
    while fri.weekday() != 4:
        fri += dt.timedelta(days=1)
    if fri == TODAY and NOW.hour >= 15:
        fri += dt.timedelta(days=7)
    end_dt = dt.datetime(fri.year, fri.month, fri.day, 15, 0, tzinfo=CT)
    days = {}
    d = TODAY - dt.timedelta(days=3)
    while d <= fri + dt.timedelta(days=2):
        days[d.isoformat()] = {"withDan": d >= fri, "items": []}
        d += dt.timedelta(days=1)
    months = {"status": "live", "generatedAt": z(NOW), "tz": "America/Chicago", "days": days}
    yday_stamp = z(dt.datetime(YDAY.year, YDAY.month, YDAY.day, 22, 0, tzinfo=CT))
    later = (TODAY + dt.timedelta(days=4)).isoformat()
    yrow = {
        "what": "QzYesterdayPrivateRow",
        "title": "QzYesterdayPrivateRow",
        "startIso": z(dt.datetime(YDAY.year, YDAY.month, YDAY.day, 16, 0, tzinfo=CT)),
        "endIso": z(dt.datetime(YDAY.year, YDAY.month, YDAY.day, 17, 0, tzinfo=CT)),
    }
    week = {
        "asOf": YDAY.strftime("%a %b %-d %Y"),
        "asOfIso": YDAY.isoformat(),
        "refreshedAt": yday_stamp,
        "homeWeek": {"with": "away", "place": "", "through": "Fri", "throughLabel": "Fri", "endIso": z(end_dt)},
        "boardStrip": {
            "label": "Next up", "time": "2:40", "place": "",
            "startIso": later + "T20:40:00.000Z", "endIso": later + "T22:20:00.000Z",
            "kind": "appointment",
            "queue": [{"startIso": later + "T20:40:00.000Z", "endIso": later + "T22:20:00.000Z", "what": "Qzaway later practice"}],
        },
        "leaveBys": {},
        "kids": {
            "ainsley": {"id": "ainsley", "name": "Ainsley", "today": [yrow], "upcoming": [], "school": [], "sports": [], "appointments": []},
            "hayes": {"id": "hayes", "name": "Hayes", "today": [yrow], "upcoming": [], "school": [], "sports": [], "appointments": []},
            "harris": {"id": "harris", "name": "Harris", "today": [yrow], "upcoming": [], "school": [], "sports": [], "appointments": []},
        },
        "awayMarker": "QzAwayRetainedMarker",
    }
    fresh_week = json.loads(json.dumps(week))
    fresh_week["asOf"] = TODAY.strftime("%a %b %-d %Y")
    fresh_week["asOfIso"] = TODAY.isoformat()
    fresh_week["refreshedAt"] = z(NOW)
    for kid in fresh_week["kids"].values():
        kid["today"] = []
    live = {"status": "live", "asOfIso": TODAY.isoformat(), "fetchedAt": z(NOW), "upcomingLeaves": []}
    return {"kids-week": week, "kids-week-fresh": fresh_week, "cal-months": months, "cal-live": live}, yday_stamp

ISOLATED = """<!doctype html><html><head><meta charset="utf-8">
<script src="/house-hub.js"></script><script src="/private-feed.js"></script>
<script src="/house-nomoney.js"></script><script src="/house-face-law.js"></script>
</head><body data-kid="ainsley"><div data-mount-today-events id="mount">retained kid row</div></body></html>"""

INIT = r"""
(() => {
 const local = %s;
 try {
   localStorage.setItem('wardos-lights-proxy', local);
   localStorage.setItem('wardos-lights-proxy-token', 'awayfix-fixture-token-123456');
   localStorage.setItem('wardos-private-feed-token', 'awayfix-fixture-token-123456');
 } catch(e) {}
 const feeds = %s;
 const orig = window.fetch.bind(window);
 window.T = {modes:{}, pending:[], requests:[], events:[], freshKw:false};
 window.addEventListener('wardos:feed', e => T.events.push(JSON.parse(JSON.stringify(e.detail))));
 window.addEventListener('privatefeed:drop', e => T.events.push({drop:e.detail}));
 const json = (d, status=200) => new Response(JSON.stringify(d), {status, headers:{'Content-Type':'application/json'}});
 window.fetch = function(input, init) {
   let u;
   try { u = new URL(typeof input === 'string' ? input : input.url, location.href); } catch(e) { return orig(input, init); }
   const m = u.pathname.match(new RegExp("^/api/private/(.+)[.]json$"));
   if (!m) {
     if (u.origin !== local) return Promise.reject(new TypeError('external request blocked by fixture'));
     return orig(input, init);
   }
   const name = m[1];
   let mode = T.modes[name] || T.modes['*'] || 'ok';
   if (Array.isArray(mode)) mode = mode.length > 1 ? mode.shift() : mode[0];
   T.requests.push({name, mode});
   const key = (name === 'kids-week' && T.freshKw) ? 'kids-week-fresh' : name;
   const data = () => JSON.parse(JSON.stringify(feeds[key] || {status:'live'}));
   if (mode === 'ok') return Promise.resolve(json(data()));
   if (mode === 'network') return Promise.reject(new TypeError('Failed to fetch'));
   if (/^[0-9]+$/.test(mode)) return Promise.resolve(json({status:'offline'}, Number(mode)));
   if (mode === 'delay' || mode === 'timeout') {
     return new Promise((resolve, reject) => {
       T.pending.push({name,
         release: () => resolve(json(data())),
         fail: () => reject(new TypeError('Failed to fetch'))});
       if (init && init.signal) init.signal.addEventListener('abort', () => reject(new DOMException('Aborted','AbortError')));
     });
   }
   return Promise.reject(new Error('unknown mode '+mode));
 };
})();
"""

SNAP = r"""() => {
 const root=document.documentElement, pf=window.PrivateFeed;
 const vis=e=>!!e && !!e.getClientRects().length && getComputedStyle(e).visibility!=='hidden';
 const mounts=[...document.querySelectorAll('[data-mount-today-events]')];
 return {
   kidsWeek: JSON.parse(JSON.stringify(pf.state().feeds['kids-week'] || null)),
   revoked: pf.revoked(), dropped: pf.dropped('kids-week'),
   offlineFlag: root.classList.contains('pf-off-kids-week'),
   asOf: JSON.parse(JSON.stringify(pf.asOf())),
   memory: JSON.parse(JSON.stringify(window.AwayFixTest.memory())),
   visibleTodayMounts: mounts.filter(vis).length,
 };
}"""

def closed(s):
    return bool(s and s.get("kidsWeek") and s["kidsWeek"].get("status") == "offline"
                and s.get("offlineFlag") and not s.get("memory") and s.get("visibleTodayMounts", 0) == 0)

def instrument(b):
    s = b.decode()
    anchor = "  g.PrivateFeed = {"
    assert s.count(anchor) == 1
    hook = """  g.AwayFixTest = {revokeAll: revokeAll, dropFeed: dropFeed, ageRule: ageRule,
    memory: function () { return memLast['kids-week'] || null; }};
"""
    return s.replace(anchor, hook + anchor, 1).encode()

def run_suite(root: Path, json_out: Path | None = None):
    feeds, yday_stamp = build_feeds()
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a): pass
        def send(self, code, body, ct):
            self.send_response(code)
            self.send_header("Content-Type", ct)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            try: self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError): pass
        def do_GET(self):
            parts = urlsplit(self.path)
            path = parts.path
            if path.startswith("/api/private/"):
                stem = path.rsplit("/", 1)[-1].removesuffix(".json")
                return self.send(200, json.dumps(feeds.get(stem, {"status": "live"})).encode(), "application/json")
            if path == "/kid-ainsley.html" and "isolated=1" in parts.query:
                return self.send(200, ISOLATED.encode(), "text/html")
            rel = path.lstrip("/") or "kid-ainsley.html"
            f = (root / rel).resolve()
            if not str(f).startswith(str(root.resolve())) or not f.is_file():
                return self.send(404, b"", "text/plain")
            body = f.read_bytes()
            if rel == "private-feed.js":
                body = instrument(body)
            return self.send(200, body, mimetypes.guess_type(rel)[0] or "application/octet-stream")

    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    baseurl = "http://127.0.0.1:%d" % srv.server_address[1]
    cases = [
        "a-cold-503", "a-cold-network",
        "a-retained-503", "a-retained-530", "a-retained-network", "a-retained-timeout", "a-retained-all-down",
        "b-cal-months-404", "b-revokeAll", "b-kids-week-403",
        "c-drop-inflight", "c-retained-drop-inflight", "c-revoke-inflight", "c-revoke-inflight-failure",
        "d-control", "e-midnight-drop", "f-6am-refresh",
    ]
    results = []
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        for name in cases:
            ctx = br.new_context(viewport={"width":1920,"height":1080}, timezone_id="America/Chicago", service_workers="block")
            ctx.add_init_script(INIT % (json.dumps(baseurl), json.dumps(feeds)))
            ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith(baseurl + "/") else route.abort())
            pg = ctx.new_page()
            try:
                pg.goto(baseurl + "/kid-ainsley.html?pfBase=" + baseurl + "&isolated=1", wait_until="load", timeout=60000)
                d = pg.evaluate("""async (name) => {
                  const get = async n => JSON.parse(JSON.stringify((await PrivateFeed.get(n)) || null));
                  const snap = () => (""" + SNAP + r""")();
                  const sleep = ms => new Promise(r=>setTimeout(r,ms));
                  const waitPending = async () => {
                    for(let i=0;i<100;i++){if(T.pending.length)return; await sleep(10);}
                    throw new Error('request did not remain in flight');
                  };
                  let initial=null, before=null, result=null;
                  await get('cal-months');
                  if(name.startsWith('a-cold')){
                    T.modes['kids-week']=name.endsWith('503')?'503':'network';
                    result=await get('kids-week');
                  } else if(name==='c-drop-inflight'){
                    T.modes['kids-week']='delay';
                    const pending=get('kids-week');
                    await waitPending();
                    AwayFixTest.dropFeed('kids-week','revoked');
                    T.pending.shift().release();
                    result=await pending;
                  } else {
                    initial=await get('kids-week');
                    before=snap();
                    if(name==='d-control'){
                      result=initial;
                    } else if(name==='e-midnight-drop'){
                      const real=Date.now;
                      Date.now=()=>real()+86400000;
                      try { AwayFixTest.ageRule(); } finally { Date.now=real; }
                    } else if(name==='f-6am-refresh'){
                      T.freshKw=true;
                      result=await get('kids-week');
                    } else if(name.startsWith('a-retained')){
                      const map={'a-retained-503':'503','a-retained-530':'530','a-retained-network':'network','a-retained-timeout':'timeout','a-retained-all-down':'network'};
                      if(name==='a-retained-all-down') T.modes['*']='network';
                      else T.modes['kids-week']=map[name];
                      result=await get('kids-week');
                    } else if(name==='b-cal-months-404'){
                      T.modes['cal-months']='404'; await get('cal-months');
                    } else if(name==='b-revokeAll'){
                      AwayFixTest.revokeAll('test revoke');
                    } else if(name==='b-kids-week-403'){
                      T.modes['kids-week']='403'; result=await get('kids-week');
                    } else if(name.startsWith('c-')){
                      T.modes['kids-week']='delay';
                      const pending=get('kids-week');
                      await waitPending();
                      if(name==='c-retained-drop-inflight') AwayFixTest.dropFeed('kids-week','revoked');
                      else { T.modes['cal-months']='404'; await get('cal-months'); }
                      const req=T.pending.shift();
                      if(name==='c-revoke-inflight-failure') req.fail(); else req.release();
                      result=await pending;
                    }
                  }
                  await sleep(50);
                  return {initial, before, result, after: snap()};
                }""", name)
            finally:
                ctx.close()
            a = d["after"]
            r = d["result"] or {}
            issues = []
            if name == "d-control":
                if r.get("status") != "live" or not r.get("data"):
                    issues.append("control not live")
                if (r.get("data") or {}).get("refreshedAt") != yday_stamp:
                    issues.append("control restamped refreshedAt")
                if not (a.get("asOf") or {}).get("show"):
                    issues.append("control hid real age asOf")
                if a.get("offlineFlag") or not a.get("memory"):
                    issues.append("control offline or missing mem")
            elif name == "f-6am-refresh":
                if r.get("status") != "live" or not r.get("data"):
                    issues.append("6am refresh not live")
                if (a.get("memory") or {}).get("awayEmpty"):
                    issues.append("6am refresh did not clear awayEmpty")
                if (a.get("asOf") or {}).get("show"):
                    issues.append("6am refresh did not clear asOf cue")
                if a.get("offlineFlag"):
                    issues.append("6am refresh offline")
            else:
                if not name.startswith("a-cold") and name != "c-drop-inflight":
                    b = d.get("before") or {}
                    if not b.get("memory") or (b.get("kidsWeek") or {}).get("status") != "live":
                        issues.append("precondition failed: away copy not retained live")
                if not closed(a):
                    issues.append("did not fail closed")
                if r and r.get("data") is not None:
                    issues.append("response returned data")
            results.append({"case": name, "pass": not issues, "issues": issues,
                            "kwStatus": (a.get("kidsWeek") or {}).get("status"),
                            "respStatus": r.get("status"), "offlineFlag": a.get("offlineFlag"),
                            "hasMem": bool(a.get("memory"))})
        br.close()
    srv.shutdown()
    ok = all(x["pass"] for x in results)
    if json_out:
        json_out.write_text(json.dumps({"root": str(root), "pass": ok, "passed": sum(x["pass"] for x in results), "total": len(results), "results": results}, indent=2) + "\n")
    return ok, results

def main():
    args = sys.argv[1:]
    with_mutant = "--with-mutant" in args
    args = [a for a in args if a != "--with-mutant"]
    json_out = None
    if "--json" in args:
        i = args.index("--json")
        json_out = Path(args[i + 1])
        args = args[:i] + args[i + 2:]
    root = Path(args[0]).resolve() if args else Path(__file__).resolve().parents[2]
    ok, results = run_suite(root, json_out)
    passed = sum(x["pass"] for x in results)
    for x in results:
        if not x["pass"]:
            print("FAIL", x["case"], x["issues"], flush=True)
    if not ok:
        print(f"AWAYFIX_FAILCLOSED_FAIL {passed}/{len(results)}", flush=True)
        return 1
    print(f"AWAYFIX_FAILCLOSED_PASS {passed}/{len(results)}", flush=True)
    if with_mutant:
        tmp = Path(tempfile.mkdtemp(prefix="awayfix-restamp-mut-", dir=os.environ.get("TMPDIR") or "/tmp"))
        try:
            dst = tmp / "tree"
            shutil.copytree(root, dst, symlinks=True, ignore=shutil.ignore_patterns(".git"))
            pf = dst / "private-feed.js"
            s = pf.read_text()
            anchor = '    v.asOfIso = today;\n    var end = m.data.homeWeek'
            if anchor not in s:
                print("RESTAMP_MUTANT_ANCHOR_MISSING", flush=True)
                return 2
            mutated = s.replace(anchor, '    v.asOfIso = today;\n    v.refreshedAt = new Date(now).toISOString();\n    var end = m.data.homeWeek', 1)
            pf.write_text(mutated)
            mok, mres = run_suite(dst)
            mfailed = [x["case"] for x in mres if not x["pass"]]
            if mok:
                print("AWAYFIX_RESTAMP_MUTANT_NOT_RED", flush=True)
                return 1
            print("AWAYFIX_RESTAMP_MUTANT_RED failed=" + ",".join(mfailed), flush=True)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    return 0

if __name__ == "__main__":
    sys.exit(main())
