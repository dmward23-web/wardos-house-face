#!/usr/bin/env python3
"""1920x1080@1 boxes for the four round-31 defects. Prints one JSON object."""
import json, threading, sys, time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
import fixture_clock  # IL-037 · cache stamps on the real clock

ROOT = Path(__file__).resolve().parents[2]
DAY = "2026-11-10T12:30:00-06:00"
NIGHT = "2026-11-10T21:00:00-06:00"


def serve():
    class Q(SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), lambda *a, **k: Q(*a, directory=str(ROOT), **k))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, "http://127.0.0.1:%d/" % httpd.server_address[1]


def box(page, sel):
    return page.evaluate("""(sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return {x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom};
    }""", sel)


def text_box(page, sel):
    return page.evaluate("""(sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const range = document.createRange();
      range.selectNodeContents(el);
      const b = range.getBoundingClientRect();
      return {x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom, t: el.textContent};
    }""", sel)


def clock(page):
    return page.evaluate("""() => {
      const clock = document.querySelector('[data-live-clock]');
      const host = document.querySelector('.live-clock-host');
      const rb = (el) => {
        if (!el) return null;
        const b = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return {x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom,
          bg: cs.backgroundColor, bw: cs.borderTopWidth, shadow: cs.boxShadow};
      };
      const range = document.createRange();
      range.selectNodeContents(clock);
      const t = range.getBoundingClientRect();
      const lines = [];
      for (const el of document.querySelectorAll('header.hdr, header.hdr *')) {
        const b = el.getBoundingClientRect();
        if (b.height >= 1 && b.height <= 4 && b.width > 80 && b.top < 160) lines.push({w: b.width, h: b.height, x: b.x, y: b.y});
      }
      return {clock: rb(clock), host: rb(host), text: {x: t.x, y: t.y, w: t.width, h: t.height, r: t.right, b: t.bottom}, lines};
    }""")


def main():
    httpd, base = serve()
    out = {}
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(**launch_kw(p, args=["--no-sandbox", "--disable-dev-shm-usage"]))
            ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)

            def handle(route, _request=None):
                url = route.request.url
                if "sensi-live" in url or url.endswith("/wx") or "/wx?" in url or "kids-week" in url or "weather.gov" in url:
                    body = '{"raw":{"current":{"temperature_2m":16.7,"weather_code":1,"is_day":1,"time":"2026-11-10T12:00","wind_speed_10m":8},"daily":{"temperature_2m_max":[18.3],"temperature_2m_min":[4.4]},"hourly":{"time":[],"precipitation_probability":[],"precipitation":[]}}}'
                    if "sensi-live" in url:
                        body = '{"status":"live","updatedAt":"' + fixture_clock.fresh_iso() + '","writeSupported":false,"thermostat":{"name":"Thermostat","online":true,"ambient":65,"setpoint":68,"heatSetpoint":68,"coolSetpoint":74,"mode":"Heat","fan":"Auto","humidity":40,"hold":false}}'
                    elif "/api/private/kids-week" in url:
                        body = '{"asOfIso":"2026-11-10","kids":{"hayes":{"today":[]},"harris":{"today":[]},"ainsley":{"today":[]},"dan":{"today":[]}}}'
                    elif "kids-week" in url:
                        body = '{"kids":{}}'
                    elif "weather.gov" in url:
                        body = "{}"
                    route.fulfill(status=200, content_type="application/json", body=body)
                    return
                if route.request.method != "GET":
                    route.fulfill(status=403, content_type="application/json", body="{}")
                    return
                route.continue_()

            ctx.route("**/*", handle)
            page = ctx.new_page()
            page.goto(base + "kid-hayes.html?now=%s&freeze=1" % DAY, wait_until="domcontentloaded", timeout=30000)
            page.wait_for_timeout(1000)
            page_home = page.evaluate("""() => {
              const el = document.querySelector('a.wardos-home');
              if (!el) return null;
              const b = el.getBoundingClientRect();
              const img = el.querySelector('img');
              const ib = img ? img.getBoundingClientRect() : {x:0,y:0,width:0,height:0};
              return {x:b.x,y:b.y,w:b.width,h:b.height, imgs: el.querySelectorAll('img').length, ix:ib.x, iy:ib.y, iw:ib.width, ih:ib.height};
            }""")
            page.evaluate("""() => { var b = document.querySelector('.prism-jar-plus, .saves-plus, [data-saves-plus]'); if (b) b.click(); }""")
            page.wait_for_timeout(300)
            out["d1"] = page.evaluate("""(pageHome) => {
              const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return {x:b.x,y:b.y,w:b.width,h:b.height,r:b.right,b:b.bottom, vis:cs.visibility, disp:cs.display}; };
              const homes = [...document.querySelectorAll('.kw-home, .saves-home, .wardos-home')].map(el => Object.assign({c: el.className.toString()}, r(el), {imgs: el.querySelectorAll('img').length}));
              const visible = homes.filter(h => h.vis !== 'hidden' && h.disp !== 'none' && h.w > 1 && h.h > 1);
              const home = document.querySelector('a.wardos-home');
              const img = home && home.querySelector('img');
              let text = null;
              if (home) {
                const range = document.createRange();
                range.selectNodeContents(home);
                const b = range.getBoundingClientRect();
                text = {x:b.x,y:b.y,w:b.width,h:b.height,t:(home.textContent||'').trim()};
              }
              const name = r(document.querySelector('.saves-add-name'));
              const need = r(document.querySelector('.saves-add-need'));
              const save = r(document.querySelector('.saves-add-save'));
              return {pageHome, visible, home: r(home), img: r(img), text, name, need, save};
            }""", page_home)
            clocks = {}
            for label, now in (("day", DAY), ("night", NIGHT)):
                for route in ("sheet-today.html", "month.html"):
                    page.goto(base + route + "?now=%s&freeze=1" % now, wait_until="domcontentloaded", timeout=30000)
                    page.wait_for_timeout(900)
                    clocks["%s-%s" % (route.replace(".html", ""), label)] = clock(page)
            out["d2"] = clocks
            chips = {}
            for route in ("sheet-today.html", "month.html"):
                page.goto(base + route + "?now=%s&freeze=1" % DAY, wait_until="domcontentloaded", timeout=30000)
                page.wait_for_timeout(1500)
                chips[route] = page.evaluate("""() => {
                  const r = (el) => { const b = el.getBoundingClientRect(); return {x:b.x,y:b.y,w:b.width,h:b.height,r:b.right}; };
                  const home = document.querySelector('.wardos-home');
                  const ovals = [...document.querySelectorAll('.hdr-ovals .oval')].filter(el => {
                    const b = el.getBoundingClientRect();
                    return b.width > 8 && b.height > 8 && getComputedStyle(el).display !== 'none';
                  }).map(r);
                  return {home: home && r(home), ovals};
                }""")
            out["chips"] = chips
            page.goto(base + "sheet-today.html?now=%s&freeze=1" % DAY, wait_until="domcontentloaded", timeout=30000)
            page.wait_for_timeout(900)
            out["d3"] = page.evaluate("""() => {
              const r = (el) => { const b = el.getBoundingClientRect(); return {x:b.x,y:b.y,w:b.width,h:b.height}; };
              const boards = document.querySelector('section.sec[aria-label="Boards"]');
              const boxes = [...document.querySelectorAll('section.sec[aria-label="Boards"], section.today-day, .qtile, .kid-card, nav.tap-rail a')].filter(el => {
                const b = el.getBoundingClientRect();
                return b.width > 8 && b.height > 8;
              }).map(el => ({c: (el.getAttribute('aria-label') || el.className || '').toString().slice(0,48), ...r(el)}));
              const pills = [...document.querySelectorAll('.qtile-tap, .kid-tap')].map(el => {
                const b = el.getBoundingClientRect();
                const row = el.closest('a, button');
                const rb = row ? row.getBoundingClientRect() : null;
                const inside = rb && b.left >= rb.left - 1 && b.right <= rb.right + 1 && b.top >= rb.top - 1 && b.bottom <= rb.bottom + 1;
                return {t: (el.textContent||'').trim(), h: b.height, rowH: rb ? rb.height : 0, own: el.matches('a, button'), inside};
              });
              return {boards: boards && r(boards), boxes, pills};
            }""")
            page.goto(base + "sheet-chores.html?now=%s&freeze=1" % DAY, wait_until="domcontentloaded", timeout=30000)
            page.wait_for_timeout(1400)
            def icons():
                return page.evaluate("""() => {
                  const r = (el) => { const b = el.getBoundingClientRect(); return {x:b.x,y:b.y,r:b.right,b:b.bottom,w:b.width,h:b.height}; };
                  return [...document.querySelectorAll('section.col .chore')].filter(el => el.getBoundingClientRect().height > 8).slice(0, 6).map(card => {
                    const ico = card.querySelector('.chore-ico');
                    const svg = card.querySelector('.chore-ico svg');
                    const icon = svg || ico;
                    return {card: r(card), icon: icon && r(icon)};
                  });
                }""")
            folded = icons()
            page.evaluate("""() => {
              document.querySelectorAll('section.col').forEach(function (col) { col.setAttribute('data-show-all', '1'); });
              if (window.fitChoreColumns) window.fitChoreColumns();
            }""")
            page.wait_for_timeout(300)
            out["d4"] = {"folded": folded, "more": icons()}
            def chores(label):
                return page.evaluate("""() => {
                  const r = (el) => { const b = el.getBoundingClientRect(); return {x:b.x,y:b.y,r:b.right,b:b.bottom,w:b.width,h:b.height}; };
                  const cols = [...document.querySelectorAll('section.col')].map(col => ({
                    circle: col.getAttribute('data-r33-circle'),
                    gap: col.getAttribute('data-r33-gap'),
                    content: col.getAttribute('data-r33-content')
                  }));
                  const rows = [...document.querySelectorAll('section.col .chore')].filter(el => {
                    const b = el.getBoundingClientRect();
                    return b.width > 8 && b.height > 8 && getComputedStyle(el).display !== 'none';
                  }).map(card => {
                    const svg = card.querySelector('.chore-ico svg');
                    const ico = card.querySelector('.chore-ico');
                    const icon = svg || ico;
                    const days = [...card.querySelectorAll('.day-tap')].map(el => {
                      const b = r(el);
                      const cs = getComputedStyle(el);
                      const dot = getComputedStyle(el, '::before');
                      return {x:b.x,y:b.y,w:b.w,h:b.h,r:b.r,b:b.b, rad: cs.borderRadius, dot: dot.width, t:(el.textContent||'').trim()};
                    });
                    return {card: r(card), icon: icon && r(icon), days};
                  });
                  return {cols, rows};
                }""")
            page.evaluate("""() => {
              localStorage.setItem('wardos-lights-proxy-token', 'paired-test-key-value');
              localStorage.setItem('wardos-lights-proxy', location.origin);
            }""")
            page.goto(base + "sheet-chores.html?audit=1&now=%s&freeze=1" % DAY, wait_until="domcontentloaded", timeout=30000)
            page.wait_for_timeout(2200)
            ch_fold = chores("fold")
            page.evaluate("""() => {
              document.querySelectorAll('section.col').forEach(function (col) { col.setAttribute('data-show-all', '1'); });
              if (window.fitChoreColumns) window.fitChoreColumns();
            }""")
            page.wait_for_timeout(400)
            ch_more = chores("more")
            page.evaluate("""() => {
              localStorage.removeItem('wardos-lights-proxy-token');
              localStorage.removeItem('wardos-lights-proxy');
            }""")
            page.goto(base + "sheet-today.html?now=%s&freeze=1" % DAY, wait_until="domcontentloaded", timeout=30000)
            page.wait_for_timeout(1200)
            today_hdr = page.evaluate("""() => {
              const hits = [];
              for (const el of document.querySelectorAll('body *')) {
                const b = el.getBoundingClientRect();
                if (b.width < 200 || b.height < 8 || b.height > 120) continue;
                if (b.top < 30 || b.top > 90) continue;
                if (b.left > 1500 || b.right < 1450) continue;
                const cs = getComputedStyle(el);
                const bf = cs.backdropFilter || 'none';
                if (bf && bf !== 'none') hits.push({c:(el.className||'').toString().slice(0,60), x:Math.round(b.x), y:Math.round(b.y), w:Math.round(b.width), h:Math.round(b.height), bf});
              }
              const hdr = document.querySelector('header.hdr');
              const hb = hdr.getBoundingClientRect();
              const hcs = getComputedStyle(hdr);
              return {hits, hdr: {x:hb.x,y:hb.y,w:hb.width,h:hb.height, bf:hcs.backdropFilter, bd:hcs.borderBottomWidth, sh:hcs.boxShadow}};
            }""")
            page.goto(base + "month.html?now=%s&freeze=1" % NIGHT, wait_until="domcontentloaded", timeout=30000)
            page.wait_for_timeout(1200)
            month_line = page.evaluate("""() => {
              const lines = [];
              const clock = document.querySelector('[data-live-clock]');
              const cb = clock.getBoundingClientRect();
              for (const el of document.querySelectorAll('header.hdr, header.hdr *')) {
                const b = el.getBoundingClientRect();
                if (b.width < 400 || b.top > 140 || b.bottom < 40) continue;
                const cs = getComputedStyle(el);
                const bf = cs.backdropFilter || 'none';
                const bt = parseFloat(cs.borderTopWidth) || 0;
                const bb = parseFloat(cs.borderBottomWidth) || 0;
                const sh = cs.boxShadow && cs.boxShadow !== 'none';
                const thin = b.height >= 1 && b.height <= 4;
                const after = getComputedStyle(el, '::after');
                const ah = parseFloat(after.height) || 0;
                const rule = after.content && after.content !== 'none' && ah >= 1 && ah <= 6;
                if ((bf && bf !== 'none') || bt > 0 || bb > 0 || sh || thin || rule) {
                  lines.push({c:(el.className||el.tagName).toString().slice(0,40), x:Math.round(b.x), y:Math.round(b.y), w:Math.round(b.width), h:Math.round(b.height), bf, bt, bb, sh, thin, rule, ah});
                }
              }
              return {lines, clock: {x:cb.x,y:cb.y,w:cb.width,h:cb.height,b:cb.bottom}};
            }""")
            out["r33"] = {"chores": {"folded": ch_fold, "more": ch_more}, "today": today_hdr, "month": month_line}
            homes = {}
            ctx2 = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            ctx2.route("**/*", handle)
            routes = [
                "kid-hayes.html", "kid-harris.html", "kid-ainsley.html", "mercury-run.html",
                "sheet-index.html", "index.html", "month.html", "month-chat.html", "sheet-chores.html",
                "sheet-today.html", "sheet-lights.html", "sheet-google-home.html", "sheet-groceries.html",
                "sheet-spotify.html", "sheet-weekend.html", "sheet-win.html", "sheet-status.html",
                "sheet-us.html", "sheet-load-day.html", "sheet-pack.html", "nest-webrtc.html",
                "sheet-desk-gate.html", "sheet-dinner.html", "sheet-gallery-hero.html", "sheet-gallery.html",
                "sheet-countdowns.html",
            ]
            for route in routes:
                if not (ROOT / route).is_file() and route != "index.html":
                    continue
                hop = ctx2.new_page()
                page = hop
                page.goto(base + route + "?now=%s&freeze=1" % DAY, wait_until="domcontentloaded", timeout=30000)
                page.wait_for_timeout(500)
                before = page.evaluate("""() => {
                  const all = [...document.querySelectorAll('a.wardos-home, a.kw-home, a.hub-home')];
                  const el = document.querySelector('a.wardos-home');
                  const cs = el ? getComputedStyle(el) : null;
                  const b = el ? el.getBoundingClientRect() : null;
                  const hidden = !el || el.hasAttribute('hidden') || (cs && (cs.display === 'none' || cs.visibility === 'hidden'));
                  let hit = false;
                  if (el && b && b.width > 1 && b.height > 1) {
                    const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
                    hit = !!(top && (top === el || el.contains(top)));
                  }
                  return {n: all.length, hidden: hidden, w: b ? b.width : 0, h: b ? b.height : 0, left: b ? b.left : 0, top: b ? b.top : 0, right: b ? b.right : 0, bottom: b ? b.bottom : 0, hit: hit};
                }""")
                # R31SETTLE1 (0013, Alfred 27dc7bc0 F3): the stage re-places on the async resize event, so a fixed 200 ms read
                # could catch the 1280-scale rect on a loaded runner. Wait (cap 2 s) for a 1920 resize event to reach the page
                # (this listener runs after the stage's own), two frames, then two equal reads 100 ms apart. The wait never
                # compares against `before`, so a Home that settles in the wrong place still fails the assert below.
                page.evaluate("() => { window.__r59w = 0; addEventListener('resize', () => { window.__r59w = innerWidth; }); }")
                page.set_viewport_size({"width": 1280, "height": 720})
                page.wait_for_timeout(80)
                page.set_viewport_size({"width": 1920, "height": 1080})
                rect_js = """() => {
                  const el = document.querySelector('a.wardos-home');
                  const b = el ? el.getBoundingClientRect() : null;
                  return b ? {left: b.left, top: b.top, w: b.width, h: b.height} : null;
                }"""
                settle = {"event": False, "stable": False, "ms": 0}
                t0 = time.time()
                try:
                    page.wait_for_function("() => window.__r59w === 1920 && innerWidth === 1920", timeout=2000, polling=25)
                    settle["event"] = True
                except Exception:
                    pass
                page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
                after = page.evaluate(rect_js)
                while (time.time() - t0) < 2.0:
                    page.wait_for_timeout(100)
                    nxt = page.evaluate(rect_js)
                    if nxt == after:
                        settle["stable"] = True
                        break
                    after = nxt
                settle["ms"] = int((time.time() - t0) * 1000)
                reached = None
                if route not in ("sheet-index.html", "index.html") and not before.get("hidden"):
                    try:
                        spot = after or before
                        page.mouse.click(spot["left"] + spot["w"] / 2, spot["top"] + spot["h"] / 2, delay=20)
                    except Exception:
                        pass
                    for _ in range(20):
                        if "sheet-index" in page.url:
                            reached = True
                            break
                        page.wait_for_timeout(100)
                homes[route] = {"before": before, "after": after, "reached": reached, "settle": settle}
                hop.close()
            out["homes"] = homes
            ctx2.close()
            browser.close()
    finally:
        httpd.shutdown()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
