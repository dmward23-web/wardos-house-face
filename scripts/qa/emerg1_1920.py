#!/usr/bin/env python3
"""EMERG1 at 1920x1080, synthetic feeds only. (1) Dad week: no column is clipped or off the canvas; a tapped day opens over the
seat with every row and a second tap closes it. (2) month.html with no ?kid= draws the same grid as the base tree.
usage: emerg1_1920.py <head-root> <base-root> [shots-dir] [feeds-dir]   Run under pw-heavy.lock."""
import asyncio, datetime, functools, http.server, json, os, socketserver, sys, threading, urllib.parse
from playwright.async_api import async_playwright

HEAD, BASE = sys.argv[1], sys.argv[2]
SHOTS = sys.argv[3] if len(sys.argv) > 3 else ""
FEEDS = sys.argv[4] if len(sys.argv) > 4 else ""
NOW = datetime.datetime.fromisoformat("2026-12-23T07:00:00-06:00")
TODAY = NOW.date()


def day(n):
    return (TODAY + datetime.timedelta(days=n)).isoformat()


def ev(summary, n, hhmm):
    s = "%sT%s:00-06:00" % (day(n), hhmm)
    return {"summary": summary, "title": summary, "what": summary, "start": s, "startIso": s,
            "end": "%sT23:00:00-06:00" % day(n), "allDay": False}


ROWS = ["Hayes basketball practice at the community gym", "Harris futsal with the whole team", "Ainsley swim lesson and practice",
        "Dan \u00b7 holiday cards, notes and wrapping", "Kids \u00b7 bake cookies and decorate", "Hayes + Harris \u00b7 library visit"]


def feeds():
    evs = [ev(ROWS[(n + i) % len(ROWS)], n, "%02d:%02d" % (9 + i, 30)) for n in range(7) for i in range([2, 11, 6, 5, 3, 4, 6][n])]
    stamp = NOW.isoformat()
    cal = {"status": "ok", "source": "synthetic", "fetchedAt": stamp, "asOfIso": stamp, "tz": "America/Chicago",
           "windowStart": day(-5), "windowEnd": day(8), "upcomingLeaves": evs}
    week = {"asOfIso": stamp, "refreshedAt": stamp, "kids": {"dan": {"id": "dan", "name": "Dan", "week": [], "today": []}}}
    return {"cal-live": cal, "kids-week": week}


class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        p = urllib.parse.urlparse(self.path).path
        if p.startswith("/api/private/"):
            key = p.rsplit("/", 1)[-1][:-5]
            f = os.path.join(FEEDS, key + ".json") if FEEDS else ""
            body = open(f, "rb").read() if f and os.path.isfile(f) else (json.dumps(feeds()[key]).encode() if key in feeds() else None)
            if body is None:
                return self.send_error(404)
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        return super().do_GET()


class S(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


def serve(root):
    srv = S(("127.0.0.1", 0), functools.partial(H, directory=root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return "http://127.0.0.1:%d" % srv.server_port


async def route(r):
    if urllib.parse.urlparse(r.request.url).hostname == "127.0.0.1":
        return await r.continue_()
    return await r.fulfill(status=503, headers={"access-control-allow-origin": "*"}, body="{}")


COLS = """()=>{const g=document.querySelector('.ds-grid'),r=g.getBoundingClientRect(),d=[...g.querySelectorAll('.ds-day')];
 return {n:d.length, grid:[Math.round(r.left),Math.round(r.right)], overflow:g.scrollWidth-g.clientWidth,
 cols:d.map(e=>{const b=e.getBoundingClientRect();return [Math.round(b.left),Math.round(b.right),+e.dataset.dsN]}),
 clipped:d.filter(e=>{const b=e.getBoundingClientRect();return b.left<r.left-1||b.right>Math.min(r.right,1920)+1||b.width<100}).length}}"""
OPEN = """()=>{const e=document.querySelector('.ds-day.is-open');if(!e)return null;const b=e.getBoundingClientRect(),rows=[...e.querySelectorAll('.ds-row')];
 return {w:Math.round(b.width),h:Math.round(b.height),rows:rows.length,shown:rows.filter(x=>{const q=x.getBoundingClientRect();return q.height>10&&q.bottom<=b.bottom+1&&q.right<=b.right+1}).length,
 scroll:e.scrollHeight>e.clientHeight+1, onscreen:b.left>=0&&b.right<=1921&&b.bottom<=1081}}"""
GRID = """()=>{const g=document.querySelector('[data-year][data-month]');return {html:g.innerHTML,
 cells:[...g.children].map(c=>{const b=c.getBoundingClientRect();return [Math.round(b.left),Math.round(b.top),Math.round(b.width),Math.round(b.height)]}),
 title:(document.querySelector('[data-month-title]')||{}).textContent||'', back:!!document.querySelector('[data-e1-back]')}}"""


def fixture():
    days = {}
    for n in range(-22, 9):
        items = [{"c": "shr", "l": "Cal row %d for the family" % n}, {"c": "dan", "l": "Dan \u00b7 errand run to a store"}] if n % 2 == 0 else []
        days[day(n)] = {"items": items}
    return {"days": days, "rangeStart": day(-22), "rangeEnd": day(8), "windowStart": day(-2), "windowEnd": day(6),
            "upcomingLeaves": [ev("Live only row for the kids", 1, "10:00"), ev("Hayes live only practice", 2, "17:00")]}


async def main():
    head, base = serve(HEAD), serve(BASE)
    out = {"cols": None, "open": None, "closed": None, "month_same": None, "errs": [], "fail": []}
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])

        async def fresh(init=None):
            ctx = await br.new_context(viewport={"width": 1920, "height": 1080}, screen={"width": 1920, "height": 1080}, timezone_id="America/Chicago")
            await ctx.route("**/*", route)
            await ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
            if init:
                await ctx.add_init_script(init)
            pg = await ctx.new_page()
            await pg.clock.set_system_time(NOW)
            pg.on("pageerror", lambda e: out["errs"].append(str(e)[:200]))
            return ctx, pg

        ctx, pg = await fresh()
        try:
            await pg.goto("%s/sheet-dan.html?pfBase=%s" % (head, head), wait_until="load")
            await pg.wait_for_function("()=>document.querySelectorAll('.ds-day .ds-row').length>5", timeout=30000)
            await pg.wait_for_timeout(2500)
            out["cols"] = await pg.evaluate(COLS)
            if SHOTS:
                await pg.screenshot(path=SHOTS + "/dan-week-1920.png")
            iso = await pg.evaluate("()=>[...document.querySelectorAll('.ds-day')].sort((a,b)=>b.dataset.dsN-a.dataset.dsN||b.querySelectorAll('.ds-row').length-a.querySelectorAll('.ds-row').length)[0].dataset.dsDay")
            await pg.click('[data-ds-day="%s"]' % iso, timeout=10000)
            await pg.wait_for_timeout(1500)
            out["open"] = await pg.evaluate(OPEN)
            if SHOTS:
                await pg.screenshot(path=SHOTS + "/dan-day-open-1920.png")
            ob = await pg.locator(".ds-day.is-open").bounding_box()   # real mouse click at the corner, no actionability wait
            out["corner_hit"] = await pg.evaluate("([x,y])=>{const t=document.elementFromPoint(x,y);return t?t.tagName+'.'+String(t.className).slice(0,40):null}", [ob["x"] + 20, ob["y"] + 20])
            await pg.mouse.click(ob["x"] + 20, ob["y"] + 20)
            await pg.wait_for_timeout(1500)
            out["closed"] = await pg.evaluate("()=>!document.querySelector('.ds-day.is-open')")
            again = await pg.evaluate(COLS)
            c, o = out["cols"], out["open"]
            if c["n"] != 7 or c["clipped"] or c["overflow"] > 1 or again["clipped"]:
                out["fail"].append("columns")
            if not o or o["w"] < 1500 or o["h"] < 700 or not o["onscreen"] or (o["shown"] < o["rows"] and not o["scroll"]):
                out["fail"].append("open day")
            if not out["closed"]:
                out["fail"].append("close")
        except Exception as e:
            out["fail"].append("dan: " + str(e).split("\n")[0][:200])
        await ctx.close()
        got = []
        for url in (base, head):
            ctx, pg = await fresh("window.__wardosFixture=%s;" % json.dumps(fixture()))
            await pg.goto(url + "/month.html?wardos-test=1", wait_until="load")
            await pg.wait_for_timeout(3500)
            got.append(await pg.evaluate(GRID))
            if SHOTS:
                await pg.screenshot(path="%s/month-1920-%s.png" % (SHOTS, "base" if url == base else "head"))
            await ctx.close()
        b, h = got
        out["month_same"] = {"html": b["html"] == h["html"], "cells": b["cells"] == h["cells"], "title": b["title"] == h["title"],
                             "back_button": [b["back"], h["back"]], "n": len(h["cells"]), "bytes": len(h["html"]), "live_row_on_wall": "live only" in h["html"].lower()}
        m = out["month_same"]
        if not (m["html"] and m["cells"] and m["title"] and not h["back"] and m["n"] >= 28 and "Cal row" in h["html"] and not m["live_row_on_wall"]):
            out["fail"].append("month parity")
        await br.close()
    print(json.dumps(out))
    sys.exit(0 if not out["fail"] and not out["errs"] else 1)


asyncio.run(main())
