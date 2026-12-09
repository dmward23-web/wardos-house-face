"""HOTFIX1 r4 (Alfred r3 gate, Dec 8 2026) · browser reds for the r3 findings. Real browser on the Dec 4 day0 fixture (p1fj)
with neutral Qz rows added at run time (kid names come from the fixture's own name fields, never written here):
  dan   · Dad sheet at 5:10 PM: a boy's Qzmusic row (5:35 PM, title led by his name) shows on the Dad seat; Saturday holds 8
          timed Qzsat stops, the week list's specials line and a Qztree row that cal-live has at 8:28 and the week list at 10:00.
          The Saturday card shows every stop inside the card, specials first, Qztree once, no word split across lines, no
          data-bug, nothing under 16 px.
  hero  · a boy's board at 5:10 PM and 6:15 PM with an all-day Qzwinter row and a 6:50 PM Qzhoops row today: the hero is the
          game; tomorrow's specials row on the ahead strip reads its weekday, never "All day".
  who   · the other boy's board at 5:10 PM with a strip-queue row "<name> · Qzmusic program" at 5:35 PM: the hero title is the
          program, not the name, and the program shows once on the board.
Usage: python3 scripts/qa/hotfix1_r4.py -> one JSON line (counts and booleans only)."""
import sys, json, os, threading
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import p1fj
import fixture_clock
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer

B1, B2 = "hayes", "harris"
T17, T18 = "2026-12-04T17:10:00-06:00", "2026-12-04T18:15:00-06:00"
SAT = "2026-12-05"

def nm(kw, k):
    return str(((kw.get("kids") or {}).get(k) or {}).get("name") or k.capitalize())

def edit_kw(kw):
    kids = kw.get("kids") or {}
    n1, n2 = nm(kw, B1), nm(kw, B2)
    kids[B1].setdefault("today", [])[:0] = [
        {"kind": "event", "when": "Today · All day", "what": "Qzwinter testing · Qzready", "hint": "", "tone": "act", "startIso": "2026-12-04T00:00:00-06:00", "endIso": "2026-12-05T00:00:00-06:00"},
        {"kind": "event", "when": "Today · 6:50 PM", "what": "Qzhoops game", "hint": "", "tone": "act", "startIso": "2026-12-04T18:50:00-06:00"}]
    kids[B1].setdefault("school", []).insert(0, {"when": "Sat 5 · 7:00", "what": "School specials", "tone": "act", "hint": ""})
    kids[B2].setdefault("today", []).insert(0, {"kind": "event", "when": "Today · 5:35 PM", "what": n2 + " · Qzmusic program", "hint": "", "tone": "act", "startIso": "2026-12-04T17:35:00-06:00", "endIso": "2026-12-04T18:30:00-06:00"})
    kw.setdefault("boardStrip", {}).setdefault("queue", []).insert(0, {"kind": "event", "summary": n2 + " · Qzmusic program", "place": "", "time": "5:35 PM", "badge": "Today",
        "startIso": "2026-12-04T17:35:00-06:00", "endIso": "2026-12-04T18:30:00-06:00"})
    dan = kids.setdefault("dan", {})
    dan.setdefault("week", [])[:0] = [{"when": "Sat 5 · 7:00", "what": n1 + " & " + n2 + " specials · Qzart", "tone": "act"},
                                      {"when": "Sat 5 · 10:00", "what": "Qztree trip", "tone": "act"}]
    return 1

def edit_cal(cal, kw_names, stamp):
    n1, n2 = kw_names
    L = cal.setdefault("upcomingLeaves", [])
    L += [{"summary": n2 + " · Qzmusic program", "start": "2026-12-04T17:35:00-06:00", "end": "2026-12-04T18:30:00-06:00"},
          {"summary": n1 + " · Qzhoops game", "start": "2026-12-04T18:50:00-06:00", "end": "2026-12-04T19:50:00-06:00"},
          {"summary": n1 + " · Qzwinter testing · Qzready", "start": "2026-12-04T00:00:00-06:00", "end": "2026-12-05T00:00:00-06:00"},
          {"summary": "Qztree trip · 8:28", "start": SAT + "T08:28:00-06:00", "end": SAT + "T09:28:00-06:00"}]
    for i, h in enumerate(range(9, 17)):
        L.append({"summary": "Qzsat stop %d" % (i + 1), "start": SAT + "T%02d:00:00-06:00" % h, "end": SAT + "T%02d:30:00-06:00" % h})
    cal["status"] = "live"; cal["fetchedAt"] = stamp   # IL-037 r2 · a few minutes before the clock.install pin (fixture_clock.fresh_iso)
    return 1

def open_edited(br, base, page, iso):
    names = {}
    ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("try{localStorage.setItem('wardos-private-feed-token','r58-box-fixture-key')}catch(e){}")
    hit = []
    raw = json.loads((p1fj.FEED / "feed-kids-week.json").read_text())
    names = (nm(raw, B1), nm(raw, B2))
    def hk(route):
        r = route.fetch()
        try: body = r.json(); hit.append(edit_kw(body)); route.fulfill(response=r, body=json.dumps(body))
        except Exception: route.fulfill(response=r)
    def hc(route):
        r = route.fetch()
        try: body = r.json(); hit.append(edit_cal(body, names, fixture_clock.fresh_iso(pin=iso))); route.fulfill(response=r, body=json.dumps(body))
        except Exception: route.fulfill(response=r)
    ctx.route("**/api/private/kids-week.json*", hk)
    ctx.route("**/api/private/cal-live.json*", hc)
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(1))
    pg.clock.install(time=iso)
    pg.goto(base + "/" + page + "?pfBase=%s&now=%s&freeze=1" % (base, iso.replace("+", "%2B")), wait_until="domcontentloaded", timeout=30000)
    pg.wait_for_timeout(3500)
    # HOTFIX1 r5 (Alfred r4 gate #2): a resize after paint runs the stage place() and its type lift at once, so a lift that
    # undoes the fit shows up whether or not the 400 and 1200 ms lift timers have fired yet on a loaded box
    pg.evaluate("() => window.dispatchEvent(new Event('resize'))")
    pg.wait_for_timeout(300)
    return ctx, pg, hit, errs

DAN = """(sat) => {
  const vis = e => { for (let a = e; a && a !== document.documentElement; a = a.parentElement) { const c = getComputedStyle(a);
    if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) === 0 || a.hidden) return false; }
    const r = e.getBoundingClientRect(); return r.width >= 1 && r.height >= 1; };
  const seat = document.querySelector('[data-dad-seat]');
  if (!seat) return { seat: false };
  const music = (seat.innerText.match(/Qzmusic/g) || []).length;
  const days = [...seat.querySelectorAll('.ds-day')].filter(vis);
  let split = 0;
  for (const w of seat.querySelectorAll('.ds-rw')) {
    if (!vis(w)) continue;
    const tw = document.createTreeWalker(w, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const re = /[^\\s\\-]+/g; let m;
      while ((m = re.exec(n.textContent))) {
        const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
        const tops = new Set([...r.getClientRects()].filter(x => x.width > 0.5).map(x => Math.round(x.top)));
        if (tops.size > 1) split++;
      }
    }
  }
  const bugs = days.filter(d => d.hasAttribute('data-bug')).length;
  const small = [...seat.querySelectorAll('.ds-rt, .ds-rw')].filter(vis).filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).length;
  const card = seat.querySelector('.ds-day[data-ds-day="' + sat + '"]');
  if (!card) return { seat: true, music, split, bugs, small, sat: false };
  const cr = card.getBoundingClientRect();
  const rows = [...card.querySelectorAll('.ds-row')];
  const inside = e => { const r = e.getBoundingClientRect(); return vis(e) && r.top >= cr.top - 1 && r.bottom <= cr.bottom + 1 && r.left >= cr.left - 1 && r.right <= cr.right + 1; };
  const stops = rows.filter(r => /Qzsat stop \\d/.test(r.textContent) && inside(r)).length;
  const first = rows[0] ? (rows[0].querySelector('.ds-rt') || {}).textContent || '' : '';
  return { seat: true, music, split, bugs, small, sat: true, satRows: rows.length, satInside: rows.filter(inside).length, stops,
    specialsFirst: /^Specials$/.test(first.trim()),
    tree: rows.filter(r => /Qztree/.test(r.textContent)).length };
}"""
HERO = """() => {
  const hero = document.querySelector('[data-mount-consume-next]');
  const h = hero ? hero.innerText : '';
  const rows = [...document.querySelectorAll('.consume-ahead-row')];
  const sp = rows.find(r => /specials/i.test((r.querySelector('.consume-ahead-what') || {}).textContent || ''));
  const st = sp ? ((sp.querySelector('.consume-ahead-time') || {}).textContent || '').trim() : null;
  return { hero: !!hero, game: /Qzhoops/.test(h), allDayHero: /Qzwinter/.test(h), spRow: !!sp, spDay: st != null && /^SAT\\b/.test(st), spAllDay: st != null && /All day/i.test(st) };
}"""
WHO = """(name) => {
  const hero = document.querySelector('[data-mount-consume-next]');
  const nmEl = hero && hero.querySelector('.consume-hero-name');
  const title = nmEl ? nmEl.textContent.trim() : '';
  const root = document.querySelector('#sec-days') || document.body;
  const vis = e => { for (let a = e; a && a !== document.documentElement; a = a.parentElement) { const c = getComputedStyle(a);
    if (c.display === 'none' || c.visibility === 'hidden' || a.hidden) return false; } return true; };
  const ahead = [...document.querySelectorAll('.consume-ahead-what')].filter(vis).filter(e => /Qzmusic/.test(e.textContent)).length;
  return { hero: !!hero, program: /Qzmusic program/.test(title), nameOnly: title.toLowerCase() === String(name).toLowerCase(), times: (/Qzmusic/.test(title) ? 1 : 0) + ahead };
}"""

def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), p1fj.H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    raw = json.loads((p1fj.FEED / "feed-kids-week.json").read_text())
    out = {}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        ctx, pg, hit, errs = open_edited(br, base, "sheet-dan.html", T17)
        # HOTFIX1 r6 (Alfred r5 gate #1): the resize and the measure run in one evaluate with no wait between them, so a page
        # that repairs a broken lift on a later timer under load cannot hide it from this guard
        r = pg.evaluate("(sat) => { window.dispatchEvent(new Event('resize')); return (" + DAN + ")(sat); }", SAT); r["edited"] = sum(hit); r["errors"] = len(errs); out["dan"] = r; ctx.close()
        for k, iso in (("t17", T17), ("t18", T18)):
            ctx, pg, hit, errs = open_edited(br, base, "kid-%s.html" % B1, iso)
            r = pg.evaluate(HERO); r["edited"] = sum(hit); r["errors"] = len(errs); out["hero_" + k] = r; ctx.close()
        ctx, pg, hit, errs = open_edited(br, base, "kid-%s.html" % B2, T17)
        r = pg.evaluate(WHO, nm(raw, B2)); r["edited"] = sum(hit); r["errors"] = len(errs); out["who"] = r; ctx.close()
        br.close()
    httpd.shutdown()
    print(json.dumps(out))

if __name__ == "__main__":
    main()
