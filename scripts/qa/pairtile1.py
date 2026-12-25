#!/usr/bin/env python3
"""PAIRTILE1 browser check: the real wall page on a Pages-like host (https://qa-page.invalid, no sibling hub) served from
this tree, with a fake hub at https://hub.qa.invalid. A standalone tile is emulated with navigator.standalone.
Every key, code and hub is synthetic; nothing leaves the box. PAIRTILE1_SHOTS=<dir> saves renders."""
import json, mimetypes, os, sys
from urllib.parse import urlsplit, unquote, quote

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from pw_chrome import launch_kw  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
PAGE, HUB = "https://qa-page.invalid", "https://hub.qa.invalid"
CODE, KEY = "QaCode_0123456789abcde", "qa-fake-device-key-0000"
LINK = PAGE + "/sheet-index.html#pair=" + CODE + "&hub=" + quote(HUB, safe="")
SHOTS = os.environ.get("PAIRTILE1_SHOTS", "")
TILE = "Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true });"
SIZES = {"phone390": (390, 844), "phone430": (430, 932), "phone390-land": (844, 390), "wall1920": (1920, 1080)}
N, BAD = [0], []


def chk(name, cond, detail=""):
    N[0] += 1
    print(("ok   " if cond else "FAIL ") + name + ("" if cond else " " + str(detail)))
    if not cond:
        BAD.append(name)


def run(browser, size, tile=True, store=None, used=False):
    w, h = SIZES[size]
    phone = size.startswith("phone")
    ctx = browser.new_context(viewport={"width": w, "height": h}, screen={"width": w, "height": h}, is_mobile=phone, has_touch=phone,
                              device_scale_factor=1, timezone_id="America/Chicago", service_workers="block")
    st = {"pair": [], "errors": [], "used": used}

    def route(r):
        req = r.request
        u = urlsplit(req.url)
        cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, X-Private-Feed-Token, X-Lights-Proxy-Token, X-Nest-Proxy-Token"}
        if u.scheme + "://" + u.netloc == PAGE:
            f = os.path.normpath(os.path.join(ROOT, unquote(u.path).lstrip("/") or "index.html"))
            if f.startswith(ROOT + os.sep) and os.path.isfile(f):
                return r.fulfill(status=200, path=f, content_type=mimetypes.guess_type(f)[0] or "application/octet-stream")
            return r.fulfill(status=404, body="")
        if u.scheme + "://" + u.netloc == HUB:
            if req.method == "OPTIONS":
                return r.fulfill(status=204, headers=cors)
            if u.path == "/api/pair" and req.method == "POST":
                st["pair"].append(req.post_data_json)
                if st["used"] or req.post_data_json.get("code") != CODE:
                    return r.fulfill(status=401, headers=cors, content_type="application/json", body='{"ok":false}')
                st["used"] = True
                return r.fulfill(status=200, headers=cors, content_type="application/json", body=json.dumps({"ok": True, "key": KEY}))
            return r.fulfill(status=503, headers=cors, content_type="application/json", body='{"status":"offline"}')
        return r.abort()

    ctx.route("**/*", route)
    if tile:
        ctx.add_init_script(TILE)
    if store:
        ctx.add_init_script("(() => { if (location.hostname === 'qa-page.invalid' && !sessionStorage.getItem('qa-seeded')) { sessionStorage.setItem('qa-seeded','1'); const s = %s; for (const k in s) localStorage.setItem(k, s[k]); } })();" % json.dumps(store))
    page = ctx.new_page()
    page.on("pageerror", lambda e: st["errors"].append(str(e)[:200]))
    page.goto(PAGE + "/sheet-index.html", wait_until="load")
    page.wait_for_timeout(2500)
    return ctx, page, st


def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        page.screenshot(path=os.path.join(SHOTS, name + ".png"))


def box_ok(page, sel, w, h):
    b = page.locator(sel).bounding_box()
    top = page.evaluate("s => { const e = document.querySelector(s), r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t === e; }", sel)
    return bool(b and b["height"] >= 44 and b["width"] >= 44 and b["x"] >= 0 and b["y"] >= 0 and b["x"] + b["width"] <= w and b["y"] + b["height"] <= h and top), b


def attr(page, a):
    return page.evaluate("a => document.documentElement.getAttribute(a)", a)


with sync_playwright() as p:
    br = p.chromium.launch(**launch_kw(p, args=["--disable-dev-shm-usage"]))
    for size in ("phone390", "phone430", "phone390-land"):
        w, h = SIZES[size]
        ctx, page, st = run(br, size)
        chk(size + " tile, no key: banner is up", attr(page, "data-pair-banner") == "1" and page.locator("#wardos-pair-banner").is_visible())
        chk(size + " viewport is the true width", page.evaluate("window.innerWidth") == w, page.evaluate("window.innerWidth"))
        chk(size + " Pair this screen is tappable, device pixels, on screen", *box_ok(page, "[data-tile-open]", w, h))
        shot(page, "tile-" + size + "-offer")
        page.tap("[data-tile-open]")
        page.wait_for_timeout(300)
        chk(size + " box, button and field are on screen", all(box_ok(page, s, w, h)[0] for s in ("[data-tile-input]", "[data-tile-go]", "[data-tile-close]")))
        fs_, us = page.evaluate("(() => { const s = getComputedStyle(document.querySelector('[data-tile-input]')); return [parseFloat(s.fontSize), s.webkitUserSelect || s.userSelect]; })()")
        chk(size + " field is 16px or more and selectable", fs_ >= 16 and us == "text", (fs_, us))
        shot(page, "tile-" + size + "-entry")
        page.evaluate("document.querySelector('[data-tile-input]').value = %s; document.querySelector('[data-tile-go]').click()" % json.dumps(LINK))
        page.wait_for_timeout(300)
        chk(size + " a scripted click sends nothing", not st["pair"])
        page.fill("[data-tile-input]", CODE)
        page.tap("[data-tile-go]")
        page.wait_for_timeout(300)
        chk(size + " a bare code on the hubless tile asks for the whole link", not st["pair"] and "whole link" in page.inner_text("[data-tile-status]"))
        page.fill("[data-tile-input]", "Tap: " + LINK)
        shot(page, "tile-" + size + "-pasted")
        with page.expect_navigation():
            page.tap("[data-tile-go]")
        page.wait_for_timeout(2500)
        got = page.evaluate("[localStorage.getItem('wardos-lights-proxy-token'), localStorage.getItem('wardos-lights-proxy'), location.href]")
        chk(size + " one redeem, key and hub saved in the tile's own storage", st["pair"] == [{"code": CODE}] and got[0] == KEY and got[1] == HUB, len(st["pair"]))
        chk(size + " the address stays clean", got[2] == PAGE + "/sheet-index.html", "address changed")
        chk(size + " reloaded paired: no banner, no offer, Screen paired", attr(page, "data-pair-banner") == "0" and page.locator("[data-tile-open]").count() == 0 and page.locator("[data-pair-note=ok]").count() == 1,
            (attr(page, "data-pair-banner"), page.locator("[data-tile-open]").count()))
        shot(page, "tile-" + size + "-paired")
        chk(size + " no page errors", not st["errors"], st["errors"])
        ctx.close()

    ctx, page, st = run(br, "phone390", used=True)
    page.tap("[data-tile-open]")
    page.fill("[data-tile-input]", LINK)
    page.tap("[data-tile-go]")
    page.wait_for_timeout(600)
    chk("a used code stores nothing and says so", page.evaluate("localStorage.getItem('wardos-lights-proxy-token')") is None and "already used" in page.inner_text("[data-tile-status]"))
    shot(page, "tile-phone390-used-code")
    page.tap("[data-tile-close]")
    chk("Not now closes the box and keeps the offer", page.locator("[data-tile-card]").count() == 0 and page.locator("[data-tile-open]").count() == 1)
    ctx.close()

    for size in ("phone390", "phone430"):
        ctx, page, st = run(br, size, tile=False)
        chk(size + " Safari tab, no key: nothing added", page.locator("[data-tile-open]").count() == 0 and attr(page, "data-pair-banner") == "1")
        shot(page, "safari-" + size + "-unchanged")
        ctx.close()
        ctx, page, st = run(br, size, store={"wardos-lights-proxy-token": KEY, "wardos-lights-proxy": HUB})
        chk(size + " paired tile: no offer", page.locator("[data-tile-open]").count() == 0 and attr(page, "data-pair-banner") == "0")
        shot(page, "paired-" + size)
        ctx.close()

    ctx, page, st = run(br, "wall1920", tile=False, store={"wardos-lights-proxy-token": KEY, "wardos-lights-proxy": HUB})
    chk("wall 1920 paired: nothing added, no banner", page.locator("[data-tile-open]").count() == 0 and attr(page, "data-pair-banner") == "0")
    shot(page, "wall1920-paired")
    chk("wall 1920: no page errors", not st["errors"], st["errors"])
    ctx.close()
    ctx, page, st = run(br, "wall1920")
    chk("1920 standalone, no key: offer on screen", *box_ok(page, "[data-tile-open]", 1920, 1080))
    shot(page, "wall1920-standalone-nokey")
    ctx.close()
    br.close()

print("PAIRTILE1-BROWSER %s %d/%d" % ("PASS" if not BAD else "FAIL", N[0] - len(BAD), N[0]))
sys.exit(1 if BAD else 0)
