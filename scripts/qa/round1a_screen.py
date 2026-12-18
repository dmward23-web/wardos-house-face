"""ROUND1A r1 (Atlas 8:00 AM Dec 17 ruling, option a) · browser checks for the ten ledger rows, on the real pages in Chrome.
Fixture: the Dec 4 day0 feed (p1fj) with neutral Qz rows added at run time (kid names come from the fixture's own name fields).
Screens are read from the live DOM text nodes the page painted (textContent, never canvas dumps); one JSON line per run.
  tile   · IL-001: hub at 6:20 PM, a boy has today's all-day row and a 6:50 PM game: his hub tile reads the game at 6:50 PM, the same
           row his own board's hero shows (the hero's next-timed-row rule), never "All day".
  hub    · IL-016: hub and Dad sheet at 7:00 AM with a full day: every painted clock reads "h:mm AM/PM" (no "8:10a"), and a weekday in
           a clock label reads in sentence case ("Sat 8:10 AM", never "SAT 8:10 AM").
  tmr    · IL-018: hub at 7:00 AM with eight timed rows tomorrow: every Tomorrow row is built and shows, no "+N more", nothing past the
           card, no data-bug.
  wall   · IL-020: the wall clock reads AM at 7:00 AM and PM at 7:10 PM.
  titles · IL-024: each kid page title is the one name in sentence case.
  kid    · IL-039 / IL-040 / IL-050: a boy's board at 7:10 PM: the hero countdown to a row more than 2 h out keeps AM/PM; a later-day
           8:30 row with no ISO of its own reads PM from the strip-queue start at that day and clock; the first row of each later day
           shows its day in the time cell, the rows after it on that day do not.
  age    · IL-049: on the hub (clock pinned), a cache stamp 10 min in the future reads age Infinity in house-board-strip.js,
           house-nest.js and house-lights.js; 4 min ahead and 1 min old read finite.
Usage: python3 scripts/qa/round1a_screen.py [scenario ...] -> one JSON line (counts, booleans and short texts only)."""
import sys, json, os, threading
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import p1fj
import fixture_clock
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer

B1, B2 = "hayes", "harris"
DAY = "2026-12-04"
T07 = "2026-12-04T07:00:00-06:00"
T1820 = "2026-12-04T18:20:00-06:00"
T19 = "2026-12-04T19:10:00-06:00"
T2130 = "2026-12-04T21:30:00-06:00"
MODE = {"s": ""}

def nm(kw, k):
    return str(((kw.get("kids") or {}).get(k) or {}).get("name") or k.capitalize())

def edit_kw(kw):
    kids = kw.get("kids") or {}
    s = MODE["s"]
    if s == "tile":
        kids[B1].setdefault("today", []).extend([
            {"when": "Today · All day", "what": "Qzwinter fair", "tone": "act", "hint": "", "allDay": True,
             "startIso": "2026-12-04T06:00:00Z", "endIso": "2026-12-05T06:00:00Z"},
            {"when": "Today · 6:50 PM", "what": "Qzhoops game", "tone": "act", "hint": "",
             "startIso": "2026-12-05T00:50:00Z", "endIso": "2026-12-05T02:00:00Z"}])
    if s == "kid":
        sch = kids[B1].setdefault("school", [])
        for when, what in (("Sat 5 · 8:10", "Qzdrop"), ("Sat 5 · 3:15", "Qzpickup"), ("Sat 5 · 8:30", "Qzlate show"),
                           ("Sun 6 · 9:00", "Qzfast reading"), ("Sun 6 · 3:15", "Qzpickup")):
            sch.append({"when": when, "what": what, "tone": "act", "hint": ""})
        bs = kw.setdefault("boardStrip", {})
        bs.setdefault("queue", []).append({"summary": nm(kw, B1) + " · Qzshow night", "place": "Qzshow night", "time": "8:30 PM", "badge": "Sat",
                                           "startIso": "2026-12-06T02:30:00Z", "endIso": "2026-12-06T04:00:00Z", "kind": "event"})
    return 1

def edit_cal(cal, names, stamp):
    n1, n2 = names
    L = cal.setdefault("upcomingLeaves", [])
    s = MODE["s"]
    if s in ("hub", "tmr"):
        for hm, what in (("09:30", "Qzclub"), ("13:00", "Qzroom visit"), ("16:25", "Qzswim")):
            L.append({"summary": n1 + " · " + what, "start": DAY + "T" + hm + ":00-06:00"})
        L.append({"summary": n2 + " · Qzdrop", "start": "2026-12-05T08:10:00-06:00"})
        L.append({"summary": "Qzdentist call", "start": "2026-12-05T08:00:00-06:00"})
    if s == "tmr":
        for hm, what in (("09:00", "Qzfast"), ("10:15", "Qzlibrary"), ("11:30", "Qzlunch"), ("13:45", "Qzart"),
                         ("15:15", "Qzpickup"), ("16:25", "Qzswim"), ("18:50", "Qzhoops")):
            L.append({"summary": n2 + " · " + what, "start": "2026-12-05T" + hm + ":00-06:00"})
    cal["status"] = "live"; cal["fetchedAt"] = stamp
    return 1

def open_page(br, base, page, iso, edit=True, w=1920, h=1080):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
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
    if edit:
        ctx.route("**/api/private/kids-week.json*", hk)
        ctx.route("**/api/private/cal-live.json*", hc)
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(1))
    pg.clock.install(time=iso)
    pg.goto(base + "/" + page + "?pfBase=%s&now=%s&freeze=1" % (base, iso.replace("+", "%2B")), wait_until="domcontentloaded", timeout=30000)
    pg.wait_for_timeout(3500)
    try: pg.clock.run_for(2500)
    except Exception: pass
    pg.wait_for_timeout(500)
    return ctx, pg, hit, errs

# visible painted text nodes (textContent, so CSS text-transform does not hide a casing fault)
TEXTS = """(sel) => {
  const vis = e => { for (let a = e; a && a !== document.documentElement; a = a.parentElement) { const c = getComputedStyle(a);
    if (c.display === 'none' || c.visibility === 'hidden' || a.hidden) return false; } const r = e.getBoundingClientRect(); return r.width >= 1 && r.height >= 1; };
  const out = [];
  for (const root of document.querySelectorAll(sel)) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.data.replace(/\\s+/g, ' ').trim(); if (t && n.parentElement && vis(n.parentElement)) out.push(t); }
  }
  return out;
}"""
CLOCKS = """(texts) => {
  const all = texts.join(' | ');
  const clocks = all.match(/\\b\\d{1,2}:\\d{2}(?:\\s?[AaPp][Mm]?\\b)?/g) || [];
  return { clocks: clocks.length, good: clocks.filter(c => /^\\d{1,2}:\\d{2} (AM|PM)$/.test(c)).length,
    shortAp: (all.match(/\\b\\d{1,2}:\\d{2}[ap]\\b/g) || []).length,
    capsDay: (all.match(/\\b(MON|TUE|WED|THU|FRI|SAT|SUN|TODAY)\\b\\.?\\s?(?:\\u00b7\\s)?\\d{1,2}:\\d{2}/g) || []).length,
    sentDay: (all.match(/\\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun|Today)\\b\\s?(?:\\u00b7\\s)?\\d{1,2}:\\d{2} (AM|PM)/g) || []).length,
    sample: clocks.slice(0, 12) };
}"""
HUBSEL = ".hub-upper, a.tile, #hub-next-leave, .tile"
DANSEL = "body"
TMR = """async () => {
  document.documentElement.classList.remove('pf-offline');
  await new Promise(r => setTimeout(r, 300)); window.dispatchEvent(new Event('resize')); await new Promise(r => setTimeout(r, 900));
  const vis = e => { for (let a = e; a && a !== document.documentElement; a = a.parentElement) { const c = getComputedStyle(a);
    if (c.display === 'none' || c.visibility === 'hidden' || a.hidden) return false; } const r = e.getBoundingClientRect(); return r.width >= 1 && r.height >= 1; };
  const sec = document.querySelector('section.leaveby--cmd'); const ub = document.querySelector('.hub-upper').getBoundingClientRect();
  const chips = [...document.querySelectorAll('.lb-day-tmr > .lb-day-tchip')];
  const head = document.querySelector('.lb-day-tmr > b');
  const past = e => e.getBoundingClientRect().bottom > ub.bottom - 4 + 0.5;
  return { drawn: !!sec && vis(sec), bug: sec && sec.getAttribute('data-bug') ? 1 : 0, bugs: document.querySelectorAll('.hub-upper [data-bug]').length,
    chips: chips.length, chipsShown: chips.filter(vis).length, chipsPast: chips.filter(c => vis(c) && past(c)).length,
    qz: chips.filter(c => /Qz(fast|library|lunch|art|pickup|swim|hoops|drop|dentist)/.test(c.textContent)).length,
    more: head && /more/i.test(head.textContent) ? 1 : 0, head: head ? head.textContent : '',
    n: head ? +((head.textContent.match(/\\+(\\d+) more/) || [0, 0])[1]) : 0,
    kidHidden: chips.filter(c => c.hasAttribute('data-tmr-kid') && !vis(c)).length, nonKidShown: chips.filter(c => !c.hasAttribute('data-tmr-kid') && vis(c)).length,
    kids: chips.filter(c => c.hasAttribute('data-tmr-kid')).length,
    lbMore: document.querySelectorAll('.hub-upper .lb-more').length };
}"""
TILE = """() => { const a = document.querySelector('a.tile.hayes'); if (!a) return { tile: false };
  const t = a.querySelector('.roster-time'), n = a.querySelector('.roster-title');
  return { tile: true, time: t ? t.textContent : '', title: n ? n.textContent : '' }; }"""
HERO = """() => { const h = document.querySelector('[data-mount-consume-next]'); if (!h) return { hero: false };
  const t = h.querySelector('.consume-hero-title'); const cd = h.querySelector('.consume-countdown');
  return { hero: true, title: t ? t.textContent.trim() : '', text: h.textContent.replace(/\\s+/g, ' ').trim().slice(0, 160), countdown: cd ? cd.textContent.trim() : '' }; }"""
KID = """() => {
  const vis = e => { for (let a = e; a && a !== document.documentElement; a = a.parentElement) { const c = getComputedStyle(a);
    if (c.display === 'none' || c.visibility === 'hidden' || a.hidden) return false; } const r = e.getBoundingClientRect(); return r.width >= 1 && r.height >= 1; };
  const rows = [...document.querySelectorAll('[data-mount-consume-ahead] .consume-ahead-row')].filter(vis).map(r => {
    const cue = r.querySelector('.consume-ahead-cue'), tm = r.querySelector('.consume-ahead-time'), w = r.querySelector('.consume-ahead-what'),
      dy = r.querySelector('.consume-ahead-day');
    return { day: dy ? dy.textContent.trim() : '', dayShown: dy ? vis(dy) : false, cue: cue && vis(cue) ? cue.textContent.trim() : '',
      time: tm ? tm.textContent.replace(/\\s+/g, ' ').trim() : '', what: w ? w.textContent.trim().slice(0, 40) : '' }; });
  const cd = document.querySelector('.consume-countdown');
  return { rows: rows, countdown: cd && vis(cd) ? cd.textContent.trim() : '' };
}"""
AGE = """() => { const now = Date.now(), f = m => ({ fetchedAt: new Date(now + m * 60000).toISOString() });
  const B = window.HouseBoardStrip && HouseBoardStrip._h && HouseBoardStrip._h.ageMs, N = window.HouseNest && HouseNest._ageMs, L = window.HouseLights && HouseLights._ageMs;
  const r = {}; for (const [k, fn] of [['strip', B], ['nest', N], ['lights', L]]) {
    if (typeof fn !== 'function') { r[k] = null; continue; }
    r[k] = { fut10: fn(f(10)) === Infinity, fut4: isFinite(fn(f(4))), old1: Math.round(fn(f(-1)) / 1000) }; }
  return r; }"""

def main():
    want = sys.argv[1:] or ["tile", "hub", "tmr", "wall", "titles", "kid", "age"]
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), p1fj.H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    out = {}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        if "tile" in want:
            MODE["s"] = "tile"
            ctx, pg, hit, errs = open_page(br, base, "sheet-index.html", T1820)
            r = pg.evaluate(TILE); r["edited"] = sum(hit); r["errors"] = len(errs); ctx.close()
            ctx, pg, hit, errs = open_page(br, base, "kid-%s.html" % B1, T1820)
            r["hero"] = pg.evaluate(HERO); r["errors"] += len(errs); ctx.close()
            out["tile"] = r
        if "hub" in want:
            MODE["s"] = "hub"
            ctx, pg, hit, errs = open_page(br, base, "sheet-index.html", T07)
            pg.evaluate("() => document.documentElement.classList.remove('pf-offline')"); pg.wait_for_timeout(600)
            r = pg.evaluate(CLOCKS, pg.evaluate(TEXTS, HUBSEL)); r["edited"] = sum(hit); r["errors"] = len(errs); out["hub"] = r; ctx.close()
            # 9:30 PM: today is done, so the hub tiles and the Dad tile read tomorrow's rows with their weekday
            ctx, pg, hit, errs = open_page(br, base, "sheet-index.html", T2130)
            pg.evaluate("() => document.documentElement.classList.remove('pf-offline')")
            # the later-day tile cue lands after the feed and the tile pass; wait for it (any case) instead of a fixed sleep, 15 s cap
            try:
                pg.wait_for_function("() => [...document.querySelectorAll('a.tile .roster-time')].some(e => /^(mon|tue|wed|thu|fri|sat|sun)\\b/i.test(e.textContent.trim()))", timeout=15000)
            except Exception:
                pass
            pg.wait_for_timeout(600)
            r = pg.evaluate(CLOCKS, pg.evaluate(TEXTS, HUBSEL)); r["edited"] = sum(hit); r["errors"] = len(errs)
            r["tiles"] = pg.evaluate("() => [...document.querySelectorAll('a.tile .roster-time')].map(e => e.textContent.trim()).filter(Boolean)")
            out["hub_eve"] = r; ctx.close()
            ctx, pg, hit, errs = open_page(br, base, "sheet-dan.html", T07)
            r = pg.evaluate(CLOCKS, pg.evaluate(TEXTS, DANSEL)); r["edited"] = sum(hit); r["errors"] = len(errs); out["dan"] = r; ctx.close()
        if "tmr" in want:
            MODE["s"] = "tmr"
            ctx, pg, hit, errs = open_page(br, base, "sheet-index.html", T07)
            r = pg.evaluate(TMR); r["edited"] = sum(hit); r["errors"] = len(errs); out["tmr"] = r; ctx.close()
        if "wall" in want:
            MODE["s"] = ""
            r = {}
            for k, iso in (("am", T07), ("pm", T19)):
                ctx, pg, hit, errs = open_page(br, base, "wall.html", iso, edit=False)
                r[k] = pg.evaluate("() => { const t = document.querySelector('#time'); return t ? t.textContent.replace(/\\s+/g, ' ').trim() : ''; }")
                r[k + "Err"] = len(errs); ctx.close()
            out["wall"] = r
        if "titles" in want:
            MODE["s"] = ""
            r = {}
            for k in ("ainsley", "hayes", "harris"):
                ctx, pg, hit, errs = open_page(br, base, "kid-%s.html" % k, T07, edit=False)
                r[k] = pg.title(); ctx.close()
            out["titles"] = r
        if "kid" in want:
            MODE["s"] = "kid"
            ctx, pg, hit, errs = open_page(br, base, "kid-%s.html" % B1, T19)
            pg.evaluate("() => window.dispatchEvent(new Event('resize'))"); pg.wait_for_timeout(500)
            r = pg.evaluate(KID); r["edited"] = sum(hit); r["errors"] = len(errs); out["kid"] = r; ctx.close()
        if "age" in want:
            MODE["s"] = ""
            ctx, pg, hit, errs = open_page(br, base, "sheet-index.html", T07, edit=False)
            r = pg.evaluate(AGE); r["errors"] = len(errs); out["age"] = r; ctx.close()
        br.close()
    httpd.shutdown()
    print(json.dumps(out))

if __name__ == "__main__":
    main()
