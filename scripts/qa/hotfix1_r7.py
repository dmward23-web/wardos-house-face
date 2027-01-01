"""HOTFIX1 r7 (Alfred LIVE audit, Dec 9 2026 7:08 AM CT) · browser reds for the three live-feed replay findings. Real browser on
the Dec 4 day0 fixture (p1fj) with neutral Qz rows added at run time in the shape of the live feed (many rows, titles with a
"·" hint, later-day rows whose clock has no AM/PM); kid names come from the fixture's own name fields, never written here.
  strip · a boy's board at 7:00 AM and 7:10 PM, and at 7:00 AM resized to 2560x1440 without a reload: every coming-up row that shows sits whole inside its own row box and inside the strip
          (no spill, no clamp hit, no ellipsis, no two rows overlapping, no title past two lines), every shown clock reads AM or PM, and the rows that
          do not fit are counted in "+N more" (shown + counted = rows built).
  dan   · the Dad sheet at 7:00 AM with six long leave-by lines: the footer sits inside the 1080 canvas and its 48 px safe area,
          is not cut at the right, and the page is 1080 tall.
  hub   · the hub at 7:00 AM with both boys' all-day school specials today: the All day column lists the specials line once,
          and that line keeps both boys' tags.
  hub_fit · the hub at 7:00 AM with a full live-shaped day (both boys, four parts, ten stops), a full tomorrow that repeats the
          specials, and a boy's own 6:55 specials row: the Day panel ends inside its card with no data-bug, every today stop shows,
          tomorrow's chips that do not fit fold into "+N more" on the Tomorrow line (never silently), tomorrow does not repeat
          today's all-day specials, and "specials" reads once on the whole hub (no kid tile repeats it). The fixture
          serves a private feed that reports offline, and pf-offline folds the card away (wardos-deck.js nextUp); the probe lifts
          that one class so the card draws.
Usage: python3 scripts/qa/hotfix1_r7.py -> one JSON line (counts and booleans only)."""
import sys, json, os, threading
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import p1fj
import fixture_clock
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer

B1, B2 = "hayes", "harris"
T07 = "2026-12-04T07:00:00-06:00"
T19 = "2026-12-04T19:10:00-06:00"
T17 = "2026-12-04T17:10:00-06:00"
DAY = "2026-12-04"

def nm(kw, k):
    return str(((kw.get("kids") or {}).get(k) or {}).get("name") or k.capitalize())

ROWS = [("Fri 4 · All day", "Qzwinter testing · Qzready 10:00-10:45"), ("Fri 4 · 8:10 AM", "Qzdrop"),
        ("Fri 4 · 9:00 AM", "Qzfast a-Reading · Qzroom"), ("Fri 4 · 3:15 PM", "Qzpickup"),
        ("Fri 4 · 6:50 PM", "Qzhoops practice · 7:05-8:05"), ("Sat 5 · 8:10", "Qzdrop"), ("Sat 5 · 3:15", "Qzpickup"),
        ("Sat 5 · All day", "Qzwinter testing · Qzready 10:00-10:45"), ("Sun 6 · 9:00", "Qzfast a-Reading · Qzroom"),
        ("Sun 6 · 6:50 PM", "Qzhoops practice · 7:05-8:05"), ("Sun 6 · 3:15", "Qzpickup")]

HUBX = {"on": False}
DANX = {"on": False}
# hub_fit only: a full live-shaped day (both boys, four parts) plus a full tomorrow, the shape that ran the Day panel past its card
TODAY_T = [("09:30", "Qzclub"), ("11:00", "Qzlunch duty"), ("13:00", "Qzroom visit"), ("16:25", "Qzswim"), ("17:30", "Qzsupper"), ("19:30", "Qzread night")]
TMR_T = [("08:00", "Qzdelivery window"), ("09:00", "Qzfast a-Reading"), ("15:15", "Qzpickup"), ("16:25", "Qzswim"), ("18:50", "Qzhoops practice")]

def edit_kw(kw):
    kids = kw.get("kids") or {}
    if HUBX["on"]:
        kids[B2].setdefault("school", []).append({"when": "Fri 4 · 6:55", "what": "School specials", "tone": "act", "hint": "",
                                                     "startIso": "2026-12-04T12:55:00Z", "endIso": "2026-12-04T13:15:00Z"})
    sch = kids[B1].setdefault("school", [])
    for when, what in ROWS:
        sch.append({"when": when, "what": what, "tone": "act", "hint": ""})
    dan = kids.setdefault("dan", {})
    if DANX["on"]:
        # a footer about as long as the live one (Dec 9): one line at 22 px, wraps at 24 px
        dan["leaveBys"] = [{"what": "Qzdrop leave 8:10 for 8:25"}, {"what": "Leave 3:15 for 3:40 Qzpickup"}, {"what": "Qzhoops 3:40 as usual"},
                           {"what": "Qzart leave 4:15 for 4:40 club pickup"}, {"what": "Event start is the leave-by unless noted"}, {"what": "Qzdinner vote this weekend"}]
        return 1
    dan["leaveBys"] = [{"what": "Qzdrop leave 8:10 for 8:25"}, {"what": "Leave 3:15 for 3:40 Qzpickup"},
                       {"what": "Qzhoops leave 6:20 for 6:50 practice"}, {"what": "Qzart leave 4:15 for 4:40 club pickup"},
                       {"what": "Event start is your leave-by unless a row says otherwise"}, {"what": "Qzdinner vote with the kids before the weekend"}]
    return 1

def edit_cal(cal, names, stamp):
    n1, n2 = names
    L = cal.setdefault("upcomingLeaves", [])
    for n in (n1, n2):
        L.append({"summary": n + " · School specials", "start": DAY, "end": "2026-12-05", "allDay": True})
    if HUBX["on"]:
        for n in (n1, n2):
            L.append({"summary": n + " · School specials", "start": "2026-12-05", "end": "2026-12-06", "allDay": True})
        L.append({"summary": n1 + " · Qzwinter testing", "start": "2026-12-05", "end": "2026-12-06", "allDay": True})
        for hm, what in TODAY_T:
            L.append({"summary": n1 + " · " + what, "start": DAY + "T" + hm + ":00-06:00"})
        for hm, what in TMR_T:
            L.append({"summary": n2 + " · " + what, "start": "2026-12-05T" + hm + ":00-06:00"})
    if DANX["on"]:
        # tomorrow grows to six stops like the live Thursday of Dec 10 (a three-line all-day row and a long timed title)
        L.append({"summary": n1 + " · Qzwinter testing · Qzread 10:00-10:45", "start": "2026-12-05", "end": "2026-12-06", "allDay": True})
        for hm, what in (("08:00", "Qzdelivery · Order window for the long parcel"),):
            L.append({"summary": n1 + " · " + what, "start": "2026-12-05T" + hm + ":00-06:00"})
    cal["status"] = "live"; cal["fetchedAt"] = stamp   # IL-037 r2 · a few minutes before the clock.install pin (fixture_clock.fresh_iso)
    return 1

def open_edited(br, base, page, iso):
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
    try: pg.clock.run_for(2500)
    except Exception: pass
    pg.wait_for_timeout(500)
    return ctx, pg, hit, errs

STRIP = """() => {
  const ahead = document.querySelector('[data-mount-consume-ahead]');
  if (!ahead) return { strip: false };
  const vis = e => { for (let a = e; a && a !== document.documentElement; a = a.parentElement) { const c = getComputedStyle(a);
    if (c.display === 'none' || c.visibility === 'hidden' || a.hidden) return false; }
    const r = e.getBoundingClientRect(); return r.width >= 1 && r.height >= 1; };
  const box = ahead.getBoundingClientRect();
  const all = [...ahead.querySelectorAll('.consume-ahead-row')];
  const rows = all.filter(vis);
  const leaves = [];
  let spill = 0, clamp = 0, ell = 0, past = 0, bare = 0, noMer = 0, small = 0, lines = 0;
  rows.forEach((row, i) => {
    const rb = row.getBoundingClientRect();
    if (rb.bottom > box.bottom + 0.5 || rb.right > box.right + 0.5) past++;
    if (row.scrollHeight > row.clientHeight + 1 || row.scrollWidth > row.clientWidth + 1) spill++;
    for (const k of row.querySelectorAll('.consume-ahead-what, .consume-ahead-time, .consume-ahead-what .dim')) {
      if (!vis(k)) continue;
      const c = getComputedStyle(k), kb = k.getBoundingClientRect();
      if (parseFloat(c.fontSize) < 16) small++;
      if (/consume-ahead-what/.test(k.className) && kb.height > 2 * (parseFloat(c.lineHeight) || 24) + 6) lines++;
      if (k.scrollHeight > k.clientHeight + 1 && c.webkitLineClamp && c.webkitLineClamp !== 'none') clamp++;
      if (c.textOverflow === 'ellipsis' && k.scrollWidth > k.clientWidth + 1) ell++;
      if (kb.bottom > rb.bottom + 0.5 || kb.top < rb.top - 0.5 || kb.right > rb.right + 0.5) spill++;
      for (const r of k.getClientRects()) leaves.push({ i, l: r.left, t: r.top, r: r.right, b: r.bottom });
    }
    const t = ((row.querySelector('.consume-ahead-time') || {}).textContent || '').trim();
    if (/^\\d{1,2}:\\d{2}$/.test(t)) bare++;
    if (/\\d{1,2}:\\d{2}/.test(t) && !/\\b(AM|PM)$/.test(t)) noMer++;
  });
  let overlap = 0;
  for (let a = 0; a < leaves.length; a++) for (let b = a + 1; b < leaves.length; b++) {
    const x = leaves[a], y = leaves[b]; if (x.i === y.i) continue;
    if (Math.min(x.r, y.r) - Math.max(x.l, y.l) > 2 && Math.min(x.b, y.b) - Math.max(x.t, y.t) > 2) overlap++;
  }
  const more = ahead.querySelector('.consume-ahead-more');
  const m = more && vis(more) ? /^\\+(\\d+) more$/.exec(more.textContent.trim()) : null;
  const counted = m ? +m[1] : 0;
  const mb = more && vis(more) ? more.getBoundingClientRect() : null;
  return { strip: true, built: all.length, shown: rows.length, counted, overlap, spill, clamp, ell, past, bare, noMer, small, lines,
    morePast: mb ? (mb.bottom > box.bottom + 0.5 ? 1 : 0) : 0,
    qz: rows.filter(r => /Qz/.test(r.textContent)).length };
}"""
DAN = """() => {
  const f = document.querySelector('[data-ds-foot]');
  if (!f) return { foot: false };
  const r = f.getBoundingClientRect();
  return { foot: true, text: /Qzdinner/.test(f.textContent), bottom: Math.round(r.bottom), top: Math.round(r.top), cutRight: f.scrollWidth > f.clientWidth + 1 ? 1 : 0,
    cutDown: f.scrollHeight > f.clientHeight + 1 ? 1 : 0, docH: document.documentElement.scrollHeight,
    small: parseFloat(getComputedStyle(f).fontSize) < 16 ? 1 : 0, wrapped: getComputedStyle(f).whiteSpace === 'nowrap' ? 0 : 1, px: parseFloat(getComputedStyle(f).fontSize), sw: f.scrollWidth - f.clientWidth,
    days: document.querySelectorAll('[data-dad-seat] .ds-day').length, perDay: [...document.querySelectorAll('[data-dad-seat] .ds-day')].map(d => d.querySelectorAll('.ds-row').length + (d.hasAttribute('data-bug') ? 'b' : '')).join(','), busy: Math.max(0, ...[...document.querySelectorAll('[data-dad-seat] .ds-day')].map(d => d.querySelectorAll('.ds-row').length)), bugs: document.querySelectorAll('[data-dad-seat] [data-bug]').length };
}"""
HUB = """() => {
  /* the Day layout is built on every hub paint; on this fixture the schedule card sits behind the house view, so the rows are
     read from the built layout (a stop counts unless it is hidden itself); the live-feed replay covers the drawn card */
  const own = e => !(e.hidden || e.style.display === 'none');
  const cols = [...document.querySelectorAll('.lb-day-col')];
  const col = cols.find(c => /^All day$/i.test(((c.querySelector('.lb-day-part') || {}).textContent || '').trim()));
  if (!col) return { col: false, cols: cols.length };
  const sp = [...col.querySelectorAll('.lb-day-stop')].filter(own).filter(s => /specials/i.test((s.querySelector('.lb-day-what') || {}).textContent || ''));
  const tags = sp[0] ? sp[0].querySelectorAll('.lb-day-tag').length : 0;
  return { col: true, specials: sp.length, tags };
}"""

HUBFIT = """async () => {
  document.documentElement.classList.remove('pf-offline');
  await new Promise(r => setTimeout(r, 300)); window.dispatchEvent(new Event('resize')); await new Promise(r => setTimeout(r, 900));
  const vis = e => { for (let a = e; a && a !== document.documentElement; a = a.parentElement) { const c = getComputedStyle(a);
    if (c.display === 'none' || c.visibility === 'hidden' || a.hidden) return false; } const r = e.getBoundingClientRect(); return r.width >= 1 && r.height >= 1; };
  const sec = document.querySelector('section.leaveby--cmd'); const ub = document.querySelector('.hub-upper').getBoundingClientRect();
  const stops = [...document.querySelectorAll('.lb-day-cols .lb-day-stop')]; const chips = [...document.querySelectorAll('.lb-day-tmr > .lb-day-tchip')];
  const head = document.querySelector('.lb-day-tmr > b'); const m = head ? / \u00b7 \\+(\\d+) more$/.exec(head.textContent) : null;
  const past = e => e.getBoundingClientRect().bottom > ub.bottom - 4 + 0.5;
  return { drawn: vis(sec), bug: sec.getAttribute('data-bug') ? 1 : 0, bugs: document.querySelectorAll('.hub-upper [data-bug]').length,
    stops: stops.length, stopsShown: stops.filter(vis).length, stopsPast: stops.filter(s => vis(s) && past(s)).length,
    chips: chips.length, chipsShown: chips.filter(vis).length, chipsPast: chips.filter(c => vis(c) && past(c)).length, folded: m ? +m[1] : 0,
    headShown: head && vis(head) ? 1 : 0, headPast: head && vis(head) && past(head) ? 1 : 0,
    tmrSpecials: chips.filter(c => /specials/i.test(c.textContent)).length, specials: (document.body.innerText.match(/specials/gi) || []).length };
}"""


STRIP_DUMP = """() => {
  const ahead = document.querySelector('[data-mount-consume-ahead]');
  const now = Math.round(performance.now());
  if (!ahead) return { strip: false, t_ms: now };
  const box = ahead.getBoundingClientRect();
  const attrs = el => { const o = {}; for (const a of el.attributes) o[a.name] = a.value; return o; };
  const rows = [...ahead.querySelectorAll('.consume-ahead-row')].map((row, i) => {
    const c = getComputedStyle(row);
    const r = row.getBoundingClientRect();
    return { i, visibility: c.visibility, opacity: c.opacity, display: c.display,
      inlineDisplay: row.style.display || '', w: Math.round(r.width), h: Math.round(r.height),
      cls: row.className, attrs: attrs(row), fit: row.getAttribute('data-fit'),
      anims: row.getAnimations ? row.getAnimations().map(a => ({ play: a.playState, name: a.animationName || a.transitionProperty || '' })) : [] };
  });
  const ac = getComputedStyle(ahead);
  const more = ahead.querySelector('.consume-ahead-more');
  let anims = [];
  try { anims = document.getAnimations().filter(a => {
    const t = a.effect && a.effect.target;
    return t && (t === ahead || ahead.contains(t));
  }).map(a => ({ play: a.playState, name: a.animationName || a.transitionProperty || '', target: (a.effect.target.className || '').toString().slice(0, 80) })); } catch (e) { anims = [{ err: String(e) }]; }
  return {
    strip: true, t_ms: now,
    built: rows.length,
    stripBox: { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) },
    stripComputed: { visibility: ac.visibility, opacity: ac.opacity, display: ac.display },
    htmlClass: document.documentElement.className, pfKw: (window.PrivateFeed && window.PrivateFeed.state && window.PrivateFeed.state().feeds) ? window.PrivateFeed.state().feeds["kids-week"] : null,
    stripClass: ahead.className, stripAttrs: attrs(ahead),
    more: more ? { text: more.textContent.trim(), display: getComputedStyle(more).display, visibility: getComputedStyle(more).visibility, opacity: getComputedStyle(more).opacity } : null,
    fitAhead: { capped: rows.filter(r => r.fit === 'capped').length, displayNone: rows.filter(r => r.display === 'none' || r.inlineDisplay === 'none').length, hiddenVis: rows.filter(r => r.visibility === 'hidden').length, zeroOpacity: rows.filter(r => Number(r.opacity) === 0).length },
    anims,
    rows
  };
}"""

def wait_strip_visible(pg, label, bound_ms=5000, step_ms=100):
    """IL-198: wait until at least 3 strip rows are visible, bounded. A truly blank strip still fails."""
    waited = 0
    r = pg.evaluate("(" + STRIP + ")()")
    while not (r.get("strip") and r.get("shown", 0) >= 3) and waited < bound_ms:
        pg.wait_for_timeout(step_ms)
        waited += step_ms
        r = pg.evaluate("(" + STRIP + ")()")
    r["waited_ms"] = waited
    if not (r.get("strip") and r.get("shown", 0) >= 3):
        dump = pg.evaluate(STRIP_DUMP)
        dump["label"] = label
        dump["waited_ms"] = waited
        dump["shown"] = r.get("shown")
        dump["built_sample"] = r.get("built")
        dump["counted"] = r.get("counted")
        print("IL198_STRIP_DUMP " + json.dumps(dump), file=sys.stderr, flush=True)
    return r

def strip_failures(out):
    return [k for k in ("strip", "strip_eve", "strip_resize")
            if not (out.get(k, {}).get("strip") and (out.get(k, {}).get("shown") or 0) >= 3)]

def main():
    httpd = ThreadingHTTPServer(("127.0.0.1", 0), p1fj.H)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = "http://127.0.0.1:%d" % httpd.server_address[1]
    out = {}
    with sync_playwright() as p:
        br = p.chromium.launch(**launch_kw(p, headless=True))
        ctx, pg, hit, errs = open_edited(br, base, "kid-%s.html" % B1, T07)
        pg.evaluate("() => window.dispatchEvent(new Event('resize'))")
        r = wait_strip_visible(pg, "strip")
        r["edited"] = sum(hit); r["errors"] = len(errs); out["strip"] = r; ctx.close()
        # 7:10 PM: today is nearly done, so the later-day rows (bare "8:10" and "3:15" in the feed) lead the strip
        ctx, pg, hit, errs = open_edited(br, base, "kid-%s.html" % B1, T19)
        pg.evaluate("() => window.dispatchEvent(new Event('resize'))")
        r = wait_strip_visible(pg, "strip_eve")
        r["edited"] = sum(hit); r["errors"] = len(errs); out["strip_eve"] = r; ctx.close()
        # resize: the 7:00 AM board grown to 2560x1440 without a reload; the stage type lift grows the strip type after the
        # first fit, so the resize hook fits the strip again (a title that would wrap to a third line drops into "+N more")
        ctx, pg, hit, errs = open_edited(br, base, "kid-%s.html" % B1, T07)
        pg.set_viewport_size({"width": 2560, "height": 1440})
        pg.evaluate("() => window.dispatchEvent(new Event('resize'))")
        r = wait_strip_visible(pg, "strip_resize")
        r["edited"] = sum(hit); r["errors"] = len(errs); out["strip_resize"] = r; ctx.close()
        ctx, pg, hit, errs = open_edited(br, base, "sheet-dan.html", T07)
        r = pg.evaluate(DAN); r["edited"] = sum(hit); r["errors"] = len(errs); out["dan"] = r; ctx.close()
        ctx, pg, hit, errs = open_edited(br, base, "sheet-index.html", T07)
        r = pg.evaluate(HUB); r["edited"] = sum(hit); r["errors"] = len(errs); out["hub"] = r; ctx.close()
        HUBX["on"] = True
        ctx, pg, hit, errs = open_edited(br, base, "sheet-index.html", T07)
        r = pg.evaluate(HUBFIT); r["edited"] = sum(hit); r["errors"] = len(errs); out["hub_fit"] = r; ctx.close()
        # 5:10 PM with the busy Friday (eight stops) and a live-length footer: the footer steps its type down to stay on one line
        # so the week cards above keep their height, and no day card is marked
        HUBX["on"] = False
        DANX["on"] = True
        ctx, pg, hit, errs = open_edited(br, base, "sheet-dan.html", T17)
        r = pg.evaluate("() => { window.dispatchEvent(new Event('resize')); return new Promise(res => setTimeout(() => res((" + DAN + ")()), 400)); }")
        r["edited"] = sum(hit); r["errors"] = len(errs); out["dan_eve"] = r; ctx.close()
        DANX["on"] = False
        HUBX["on"] = False
        br.close()
    httpd.shutdown()
    print(json.dumps(out))
    if strip_failures(out):
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
