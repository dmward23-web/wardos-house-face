#!/usr/bin/env python3
"""EMERG1 browser walk: every sheet link on every board opens and its Back button returns to that board; Dad board -> kid board ->
Home returns to the Dad board; no page errors. Run under pw-heavy.lock. usage: emerg1.py [root] [shots-dir]

Harness (Part B on CALFILTER1 r3, Dec 23 2026): the pages read the calendar from the private hub feed, so this server also
answers /api/private/<feed>.json with a synthetic fixture, and every fresh context gets the box fixture token plus the
loopback hub in localStorage (the hub survives link navigation, unlike ?pfBase=). Without that every kid board sat on
"Calendar updating" with an empty 0x0 hero. A kid board opened from Home (sheet-index) shows no Back button by design
(emerg1-back.js: Home is not a back target), so that case checks the board opened and has no Back button. A same-page
hash link (#sec-musts) is not a navigation and is skipped. Kid pages are scanned for Dad, private, travel and errand rows,
including four planted probe rows."""
import asyncio, datetime, re, functools, http.server, json, os, socketserver, sys, threading, urllib.parse
from playwright.async_api import async_playwright

ROOT = sys.argv[1] if len(sys.argv) > 1 else os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SHOTS = sys.argv[2] if len(sys.argv) > 2 else ""
BOARDS = ["sheet-index", "sheet-today", "kid-ainsley", "kid-hayes", "kid-harris"]
NO_BUTTON = {"sheet-index.html"}


def np_term(sha8):
    """never_public phrase picked at run time from the private terms file (by path only), matched by sha256 prefix."""
    import hashlib
    with open(os.path.join(os.path.expanduser('~'), '.config', 'wardos', 'wall-private-terms.json'), encoding='utf-8') as fh:
        for w in json.load(fh)['never_public']:
            if hashlib.sha256(w.lower().encode()).hexdigest()[:8] == sha8:
                return w
    raise SystemExit('private terms file has no never_public phrase ' + sha8)


NP0, NP1, NP2 = np_term('12ad75e6'), np_term('01aa028b'), np_term('18b6922e')


NOW = datetime.datetime.fromisoformat("2026-12-23T12:30:00-06:00")
TODAY = NOW.date()
PROBES = ["Call to confirm pickups · UPS Store + " + NP2, "errand run",
          NP1 + ": last full day to book " + NP0, NP0 + " refund cutoff"]
KID_ROWS = ["Hayes basketball practice at the community gym", "Harris futsal with the whole team", "Ainsley swim lesson and practice"]
PRIV = re.compile(r"(dan|daniel|dad|daddy)|private|travel|flight|trip|hotel|errand|pickup|UPS Store|Engravers|", re.I)
PRIV_NP = re.compile("|".join(re.escape(w) for w in (NP1, NP0)), re.I)


def day(n):
    return (TODAY + datetime.timedelta(days=n)).isoformat()


def ev(summary, n, hhmm):
    s = "%sT%s:00-06:00" % (day(n), hhmm)
    return {"summary": summary, "title": summary, "what": summary, "start": s, "startIso": s,
            "end": "%sT23:00:00-06:00" % day(n), "allDay": False}


def feeds():
    rows = KID_ROWS + PROBES + ["Kids · bake cookies and decorate"]
    evs = [ev(rows[(n + i) % len(rows)], n, "%02d:%02d" % (9 + i, 30)) for n in range(7) for i in range(4)]
    stamp = NOW.isoformat()
    cal = {"status": "ok", "source": "synthetic", "fetchedAt": stamp, "asOfIso": stamp, "tz": "America/Chicago",
           "windowStart": day(-5), "windowEnd": day(8), "upcomingLeaves": evs}
    week = {"asOfIso": stamp, "refreshedAt": stamp, "kids": {"dan": {"id": "dan", "name": "Dan", "week": [], "today": []}}}
    # cal-months fixture (Dec 24 2026): the month view reads cal-months, which used to 404 in this walk, so the privacy
    # scan of the month views saw no rows at all. Same synthetic rows as cal-live, in the cal-months shape (days -> items [{c, l}]),
    # with the four probe rows on every day so a leak would show.
    days = {}
    for n in range(-5, 40):
        items = [{"c": "aware", "l": KID_ROWS[(n + i) % len(KID_ROWS)]} for i in range(3)]
        items += [{"c": "aware", "l": q} for q in PROBES] + [{"c": "aware", "l": "Kids · bake cookies and decorate"}]
        days[day(n)] = {"withDan": True, "items": items}
    months = {"status": "live", "generatedAt": stamp, "tz": "America/Chicago", "rangeStart": day(-5), "rangeEnd": day(39),
              "days": days, "houseAwayIso": []}
    return {"cal-live": cal, "kids-week": week, "cal-months": months}


FEED_HITS = []


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        if path.startswith("/api/private/"):
            key = path.rsplit("/", 1)[-1][:-5]
            f = feeds()
            if key not in f:
                FEED_HITS.append([self.path, 404])
                return self.send_error(404)
            FEED_HITS.append([self.path, 200])
            body = json.dumps(f[key]).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        return super().do_GET()


class S(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


async def route(r):
    if urllib.parse.urlparse(r.request.url).hostname == "127.0.0.1":
        return await r.continue_()
    return await r.fulfill(status=503, headers={"access-control-allow-origin": "*", "access-control-allow-headers": "*"}, body="{}")


def name(u):
    return urllib.parse.urlparse(u).path.rsplit("/", 1)[-1]


async def main():
    srv = S(("127.0.0.1", 0), functools.partial(Q, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d/" % srv.server_port
    hub = base.rstrip("/")
    out = {"walked": 0, "fail": [], "errs": [], "chain": None}
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])

        async def fresh():
            ctx = await br.new_context(viewport={"width": 1920, "height": 1080}, timezone_id="America/Chicago")
            await ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key');"
                                      "localStorage.setItem('wardos-lights-proxy',%s)}catch(e){}" % json.dumps(hub))
            await ctx.route("**/*", route)
            pg = await ctx.new_page()
            await pg.clock.set_system_time(datetime.datetime.fromisoformat("2026-12-23T12:30:00-06:00"))
            pg.on("pageerror", lambda e: out["errs"].append(str(e)[:200]))
            return ctx, pg

        for b in BOARDS:
            ctx, pg = await fresh()
            await pg.goto(base + b + ".html", wait_until="load")
            await pg.wait_for_timeout(2500)
            if SHOTS:
                await pg.screenshot(path="%s/%s.png" % (SHOTS, b))
            origin = name(pg.url)
            hrefs = await pg.evaluate("""()=>[...new Set([...document.querySelectorAll('a[href]')].filter(a=>a.getClientRects().length
                && !a.hasAttribute('data-kw-home') && !a.hasAttribute('data-e1-back') && a.origin===location.origin && /\\.html$/.test(a.pathname))
                .map(a=>a.getAttribute('href')))]""")
            await ctx.close()
            for h in hrefs:
                t = name(urllib.parse.urljoin(base + origin, h))
                if h.startswith("#") or t == origin or t in NO_BUTTON:
                    continue
                ctx, pg = await fresh()
                try:
                    await pg.goto(base + b + ".html", wait_until="load")
                    await pg.wait_for_timeout(800)
                    await pg.evaluate("h=>[...document.querySelectorAll('a[href]')].find(a=>a.getAttribute('href')===h).click()", h)
                    await pg.wait_for_url(lambda u: name(u) != origin, timeout=8000)
                    if b == "sheet-index" and t.startswith("kid-"):
                        await pg.wait_for_timeout(2500)
                        nb = await pg.evaluate("()=>document.querySelectorAll('[data-e1-back]').length")
                        if nb:
                            out["fail"].append([b, h, name(pg.url), "kid board opened from Home shows a Back button (%d)" % nb])
                        else:
                            out["walked"] += 1
                            out.setdefault("home_to_kid_no_back", []).append(t)
                        await ctx.close()
                        continue
                    await pg.wait_for_selector("[data-e1-back]", timeout=8000)
                    await pg.click("[data-e1-back]", timeout=8000)
                    await pg.wait_for_url(lambda u: name(u) == origin, timeout=8000)
                    out["walked"] += 1
                except Exception as e:
                    out["fail"].append([b, h, name(pg.url), str(e).split("\n")[0][:120]])
                await ctx.close()
        ctx, pg = await fresh()
        try:
            await pg.goto(base + "sheet-today.html", wait_until="load")
            await pg.wait_for_timeout(800)
            await pg.evaluate("()=>document.querySelector('a[href^=\"kid-hayes.html\"]').click()")
            await pg.wait_for_url(lambda u: name(u) == "kid-hayes.html", timeout=8000)
            await pg.wait_for_selector("[data-kw-home]", timeout=8000)
            await pg.click("[data-kw-home]", timeout=8000)
            await pg.wait_for_url(lambda u: name(u) == "sheet-today.html", timeout=8000)
            out["chain"] = True
        except Exception as e:
            out["chain"] = str(e).split("\n")[0][:160]
        await ctx.close()
        out["kid"] = {}
        for k in ("ainsley", "hayes", "harris"):
            ctx, pg = await fresh()
            try:
                await pg.goto(base + "kid-%s.html" % k, wait_until="load")
                await pg.wait_for_timeout(1500)
                await pg.locator(".consume-hero").first.click(timeout=8000, position={"x": 30, "y": 30})
                await pg.wait_for_url(lambda u: name(u) == "month.html", timeout=8000)
                await pg.wait_for_selector("[data-e1-back]", timeout=8000)
                dad = await pg.evaluate("()=>[...document.querySelectorAll('a[href]')].filter(a=>/sheet-(today|dan)/.test(a.getAttribute('href'))&&a.getClientRects().length).length")
                box = await pg.locator("[data-e1-back]").bounding_box()
                if SHOTS:
                    await pg.screenshot(path="%s/month-from-%s.png" % (SHOTS, k))
                out["kid"][k] = "ok" if dad == 0 and box["height"] >= 64 and ("kid=" + k) in pg.url else "dad=%d h=%d %s" % (dad, box["height"], pg.url)
            except Exception as e:
                out["kid"][k] = str(e).split("\n")[0][:160]
            await ctx.close()
        out["privacy"] = {}
        for k in ("ainsley", "hayes", "harris"):
            for label, url in (("board", "kid-%s.html" % k), ("month", "month.html?kid=%s&from=kid-%s.html" % (k, k))):
                ctx, pg = await fresh()
                await pg.goto(base + url, wait_until="load")
                await pg.wait_for_timeout(4000)
                txt = await pg.evaluate("()=>document.body.innerText")
                lines = [l.strip() for l in txt.splitlines() if l.strip()]
                hits = sorted({l[:120] for l in lines if PRIV.search(l) or PRIV_NP.search(l)})
                probes = [q for q in PROBES if q.lower() in txt.lower()]
                # kid boards shorten titles ("Ainsley swim lesson and practice" shows as "Swim"); count those shortened forms too
                kidseen = [q for q in KID_ROWS + ["Swim", "bake cookies and decorate", "library visit"] if q in txt]
                out["privacy"]["%s-%s" % (k, label)] = {"hits": hits, "probes": probes, "kid_rows_seen": len(kidseen),
                                                        "updating": "calendar updating" in txt.lower()}
                if SHOTS:
                    await pg.screenshot(path="%s/privacy-%s-%s.png" % (SHOTS, k, label))
                await ctx.close()
        await br.close()
    srv.shutdown()
    out["feed"] = {"ok": sum(1 for h in FEED_HITS if h[1] == 200), "miss": sorted({h[0] for h in FEED_HITS if h[1] != 200})}
    print(json.dumps(out))
    # strong check: every one of the 6 views must show fixture kid rows, else "no probe seen" proves nothing
    priv_ok = all(not v["hits"] and not v["probes"] and v["kid_rows_seen"] > 0 and not v["updating"] for v in out["privacy"].values())
    out["privacy_ok"] = priv_ok
    sys.exit(0 if not out["fail"] and not out["errs"] and out["chain"] is True and priv_ok and out["feed"]["ok"] > 0
             and all(v == "ok" for v in out["kid"].values()) else 1)


asyncio.run(main())
