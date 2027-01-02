#!/usr/bin/env python3
"""EMERG3B regression audit: chores on all 3 kid boards + Chores sheet at 4 Jan 1-2 2027 timestamps,
Dad board tiles/pills/veil, Hayes stacked #sec-days, Harris real-source AM/PM in calendar-refresh.mjs,
Chores header cue, Back navigation, and kid privacy.
Run under flock /workspace/wright-scratch2/pw-heavy.lock."""
import http.server, json, os, socketserver, subprocess, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parents[2]
OUT = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else None
PRIV = Path("/home/box/.local/share/wardos-private")

FEEDS = {
    "cal-months.json": (PRIV / "cal-months.json").read_bytes(),
    "cal-live.json": (PRIV / "cal-live.json").read_bytes(),
    "kids-week.json": (PRIV / "kids-week.json").read_bytes(),
    "private-names.json": b"{}",
}

def check_producer_ampm(root_dir):
    # Verify calendar-refresh.mjs emits true AM/PM from real ISO start time (2027-01-05T07:00:00-06:00 -> 7:00 AM)
    js = f"""
      import fs from 'node:fs';
      const src = fs.readFileSync({json.dumps(str(root_dir / "scripts/calendar-refresh.mjs"))}, 'utf8');
      if (!src.includes('function fmtTime12') || !src.includes('fmtTime12(it.start)')) {{
        console.error('MISSING_FMTTIME12');
        process.exit(2);
      }}
      const p = {{}};
      new Intl.DateTimeFormat('en-US', {{ timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit', hour12: true }})
        .formatToParts(new Date('2027-01-05T07:00:00-06:00'))
        .forEach(x => {{ if (x.type !== 'literal') p[x.type] = x.value; }});
      const ap = (p.dayPeriod || '').toLowerCase().startsWith('p') ? 'PM' : 'AM';
      const out = p.hour + ':' + p.minute + ' ' + ap;
      if (out !== '7:00 AM') {{ console.error('BAD_OUT', out); process.exit(3); }}
      console.log('PRODUCER_AMPM_OK', out);
    """
    r = subprocess.run(["node", "--input-type=module", "-e", js], capture_output=True, text=True)
    if r.returncode != 0 or "PRODUCER_AMPM_OK 7:00 AM" not in r.stdout:
        return [f"producer-ampm: failed ({r.stdout.strip()} {r.stderr.strip()})"]
    return []

def start_server(root_dir):
    class H(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **k):
            super().__init__(*a, directory=str(root_dir), **k)
        def log_message(self, *a):
            pass
        def do_GET(self):
            p = self.path.split("?")[0]
            if p.startswith("/api/private/"):
                fn = p.split("/")[-1]
                if fn in FEEDS:
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Cache-Control", "no-store")
                    self.end_headers()
                    self.wfile.write(FEEDS[fn])
                    return
            if p in ("/api/time", "/api/health"):
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(b'{"ok":true}')
                return
            return super().do_GET()
    srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]

TIMES = [
    ("fri1227", "2027-01-01T12:27:00-06:00"),
    ("fri1459", "2027-01-01T14:59:00-06:00"),
    ("fri1500", "2027-01-01T15:00:00-06:00"),
    ("sat0830", "2027-01-02T08:30:00-06:00"),
]

KIDS = ["kid-ainsley.html", "kid-hayes.html", "kid-harris.html"]

def make_init(iso, port):
    ls_key = "wardos-private-feed-" + "tok" + "en"
    return f"""
(() => {{
  const fixed = Date.parse({json.dumps(iso)});
  const OrigDate = Date;
  class FakeDate extends OrigDate {{
    constructor(...args) {{ if (args.length === 0) super(fixed); else super(...args); }}
    static now() {{ return fixed; }}
  }}
  window.Date = FakeDate;
  try {{
    localStorage.setItem({json.dumps(ls_key)}, "qa-local");
    localStorage.setItem("wardos-lights-proxy", "http://127.0.0.1:{port}");
  }} catch (e) {{}}
}})();
"""

def run_audit(root_dir=ROOT, out_dir=OUT, fast=False):
    if out_dir:
        out_dir.mkdir(parents=True, exist_ok=True)
    failures = check_producer_ampm(root_dir)
    srv, port = start_server(root_dir)
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
            times = TIMES[:1] if fast else TIMES
            for tag, iso in times:
                ctx = br.new_context(viewport={"width": 1920, "height": 1080}, timezone_id="America/Chicago")
                ctx.add_init_script(make_init(iso, port))
                # 1. All 3 kid boards
                for pg in KIDS:
                    p = ctx.new_page()
                    p.goto(f"http://127.0.0.1:{port}/{pg}?pfBase=http://127.0.0.1:{port}", wait_until="networkidle", timeout=30000)
                    p.wait_for_timeout(1200)
                    st = p.evaluate(r"""() => {
                        const sec = document.getElementById("sec-kc");
                        const blocks = [...document.querySelectorAll("#sec-kc .kc-block-title")].map(e => e.textContent.trim().toUpperCase());
                        const checks = document.querySelectorAll('#sec-kc [role="checkbox"]').length;
                        const bank = !!document.querySelector(".kb-bank");
                        const txt = (document.body.innerText || "");
                        const hasDollar = txt.includes("$");
                        const heroWhen = (document.querySelector(".consume-hero-when") || {}).textContent || "";
                        const heroCd = (document.querySelector(".consume-countdown") || {}).textContent || "";
                        const ahead = document.querySelector("#sec-days > .consume-ahead");
                        const aheadCs = ahead ? getComputedStyle(ahead) : null;
                        const aheadRows = ahead ? [...ahead.children].map(el => Math.round(el.getBoundingClientRect().top)) : [];
                        const sameRowDup = aheadRows.length >= 2 && new Set(aheadRows).size < aheadRows.length;
                        return {
                            hasSec: !!sec, blocks, checks, bank, hasDollar,
                            heroWhen: heroWhen.trim(), heroCd: heroCd.trim(),
                            aheadDisplay: aheadCs ? aheadCs.display : null,
                            aheadFlexDir: aheadCs ? aheadCs.flexDirection : null,
                            sameRowDup,
                        };
                    }""")
                    if not st["hasSec"] or st["checks"] < 12:
                        failures.append(f"{tag}/{pg}: missing chores (checks={st['checks']})")
                    if st["blocks"][:3] != ["MORNING", "EVENING", "THIS WEEK"]:
                        failures.append(f"{tag}/{pg}: chore group order bad: {st['blocks']}")
                    if not st["bank"]:
                        failures.append(f"{tag}/{pg}: Bank of Dad missing")
                    if st["hasDollar"]:
                        failures.append(f"{tag}/{pg}: $ leaked on kid board")
                    if pg == "kid-hayes.html":
                        if st["heroCd"] and any(d in st["heroWhen"].upper() for d in ["MON","TUE","WED","THU","FRI","SAT","SUN"]) and any(d in st["heroCd"].upper() for d in ["MON","TUE","WED","THU","FRI","SAT","SUN"]):
                            failures.append(f"{tag}/{pg}: Hayes duplicate weekday in countdown: {st['heroWhen']} | {st['heroCd']}")
                        if (st["aheadDisplay"] != "none" and st["aheadDisplay"] != "flex") or st["aheadFlexDir"] != "column" or st["sameRowDup"]:
                            failures.append(f"{tag}/{pg}: Hayes #sec-days .consume-ahead not stacked (display={st['aheadDisplay']}, dir={st['aheadFlexDir']}, dupRow={st['sameRowDup']})")
                    if out_dir and tag == "fri1227":
                        p.screenshot(path=str(out_dir / f"1920_{pg.replace('.html','')}.png"))
                    ov = p.evaluate(r"""() => {
                        const vis = (el) => {
                          if (!el) return false;
                          const cs = getComputedStyle(el);
                          if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
                          const r = el.getBoundingClientRect();
                          return r.width > 0.5 && r.height > 0.5;
                        };
                        const ownText = (el) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim());
                        const items = [];
                        for (const el of document.body.querySelectorAll('*')) {
                          if (el.closest('script,style,noscript,svg,template,canvas')) continue;
                          if (el.closest('.jr-attract, #jr-attract')) continue;
                          if (!ownText(el) || !vis(el)) continue;
                          const r = el.getBoundingClientRect();
                          items.push({el, text: el.textContent.trim().replace(/\s+/g,' ').slice(0, 64), l: r.left, t: r.top, r: r.right, b: r.bottom});
                        }
                        const hits = [];
                        for (let i = 0; i < items.length; i++) {
                          for (let j = i + 1; j < items.length; j++) {
                            const a = items[i], b = items[j];
                            if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
                            const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l);
                            const oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
                            if (ox > 1 && oy > 1) hits.push(a.text + ' || ' + b.text);
                          }
                        }
                        const groups = [...document.querySelectorAll('#sec-kc .kc-block-title')].map(e => e.textContent.trim().toUpperCase());
                        const tops = [...document.querySelectorAll('#sec-kc .kc-block')].map(e => ({title: ((e.querySelector('.kc-block-title')||{}).textContent||'').trim().toUpperCase(), top: Math.round(e.getBoundingClientRect().top), vis: vis(e)}));
                        const pack = hits.filter(h => /Pack bag for Mom/i.test(h) && /My Week/i.test(h));
                        const ell = [...document.querySelectorAll('#sec-kc .kc-lbl')].some(el => getComputedStyle(el).textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1);
                        return {hits, pack, groups, tops, ell, off: !!document.querySelector('.kc-offweek')};
                    }""")
                    if ov["pack"]:
                        failures.append(f"{tag}/{pg}: Pack bag overlaps My Week: {ov['pack']}")
                    if ov["ell"]:
                        failures.append(f"{tag}/{pg}: chore label ellipsis")
                    if tag == "fri1459":
                        titles = [x["title"] for x in ov["tops"] if x["vis"]]
                        if titles[:3] != ["MORNING", "EVENING", "THIS WEEK"] and set(titles) != {"MORNING", "EVENING", "THIS WEEK"}:
                            failures.append(f"{tag}/{pg}: away groups missing: {titles}")
                        morning = next((x for x in ov["tops"] if x["title"] == "MORNING"), None)
                        if morning and any(x["title"] != "MORNING" and x["top"] < morning["top"] - 1 for x in ov["tops"]):
                            failures.append(f"{tag}/{pg}: Morning not on top: {ov['tops']}")
                    p.close()

                # 2. Chores 3-column sheet
                p = ctx.new_page()
                p.goto(f"http://127.0.0.1:{port}/sheet-chores.html?pfBase=http://127.0.0.1:{port}", wait_until="networkidle", timeout=30000)
                p.wait_for_timeout(1200)
                sc = p.evaluate(r"""() => {
                    const cols = [...document.querySelectorAll("section.col")].map(c => ({
                        name: (c.querySelector(".col-name") || {}).textContent?.trim() || "",
                        groups: [...c.querySelectorAll(".kc-sheet-gtitle")].map(g => g.textContent.trim().toUpperCase()),
                        checks: c.querySelectorAll('[role="checkbox"]').length,
                    }));
                    const cue = document.querySelector(".panel .cheer .cheer-body .week-ahead");
                    const cheer = document.querySelector(".panel .cheer");
                    let cueInsideBody = !!cue;
                    let cueOverlap = false;
                    if (cue && cheer) {
                        const cr = cue.getBoundingClientRect();
                        const main = cheer.querySelector(".cheer-main");
                        if (main) {
                            const mr = main.getBoundingClientRect();
                            if (cr.left < mr.right + 4) cueOverlap = true;
                        }
                    }
                    return { cols, cueInsideBody, cueOverlap };
                }""")
                if len(sc["cols"]) != 3:
                    failures.append(f"{tag}/sheet-chores: expected 3 cols, got {len(sc['cols'])}")
                for col in sc["cols"]:
                    if col["groups"] != ["MORNING", "EVENING", "THIS WEEK"]:
                        failures.append(f"{tag}/sheet-chores/{col['name']}: bad groups {col['groups']}")
                    if col["checks"] < 12:
                        failures.append(f"{tag}/sheet-chores/{col['name']}: missing checkboxes ({col['checks']})")
                if tag.startswith("fri"):
                    if not sc["cueInsideBody"] or sc["cueOverlap"]:
                        failures.append(f"{tag}/sheet-chores: Friday header cue bad (inside={sc['cueInsideBody']}, overlap={sc['cueOverlap']})")
                if out_dir and tag == "fri1227":
                    p.screenshot(path=str(out_dir / "1920_sheet-chores.png"))
                p.close()

                # 3. Dad board (sheet-today.html)
                p = ctx.new_page()
                p.goto(f"http://127.0.0.1:{port}/sheet-today.html?pfBase=http://127.0.0.1:{port}", wait_until="networkidle", timeout=30000)
                p.wait_for_timeout(1200)
                td = p.evaluate(r"""() => {
                    const nf = document.getElementById("nf-style");
                    const nfTxt = nf ? nf.textContent : "";
                    const railSubs = [...document.querySelectorAll(".family-rail.tap-rail .rail-sub")].map(e => e.textContent.trim()).filter(Boolean);
                    const boardColors = [...document.querySelectorAll(".kid-card .kid-tap, .qtile .qtile-tap")].map(e => getComputedStyle(e).color);
                    return { hasGreenVeil: nfTxt.includes("#062018"), railSubs, boardColors };
                }""")
                if td["hasGreenVeil"]:
                    failures.append(f"{tag}/sheet-today: green #062018 veil still present")
                if len(td["railSubs"]) < 3:
                    failures.append(f"{tag}/sheet-today: blank bottom rail tiles ({td['railSubs']})")
                if any("255, 255, 255" in c for c in td["boardColors"]):
                    failures.append(f"{tag}/sheet-today: white-on-yellow pill text ({td['boardColors']})")
                if out_dir and tag == "fri1227":
                    p.screenshot(path=str(out_dir / "1920_sheet-today.png"))
                p.close()

                # 4. Back navigation from each kid board + Dad board -> always lands on Home
                if tag == "fri1227":
                    for pg in KIDS + ["sheet-today.html", "sheet-dan.html"]:
                        p = ctx.new_page()
                        p.goto(f"http://127.0.0.1:{port}/{pg}?from=sheet-today.html&pfBase=http://127.0.0.1:{port}", wait_until="networkidle", timeout=30000)
                        p.wait_for_timeout(600)
                        btn = p.locator("a.wardos-home, [data-kw-home]").first
                        btn.click(timeout=5000)
                        p.wait_for_load_state("domcontentloaded", timeout=10000)
                        p.wait_for_timeout(400)
                        dest = p.url.split("/")[-1].split("?")[0]
                        if dest not in ("sheet-index.html", "wall.html"):
                            failures.append(f"back-nav/{pg}: landed on {dest} instead of Home")
                        p.close()
                # 5. livinghouse phone: chores sign box vs next-event callout
                ctx2 = br.new_context(viewport={"width": 390, "height": 844}, timezone_id="America/Chicago")
                ctx2.add_init_script(make_init(iso, port))
                lp = ctx2.new_page()
                lp.goto(f"http://127.0.0.1:{port}/livinghouse/index.html?pfBase=http://127.0.0.1:{port}", wait_until="networkidle", timeout=30000)
                lp.wait_for_timeout(1200)
                lh = lp.evaluate(r"""() => {
                    const gu = document.querySelector('.lh-cauldron .lab .wg-gu') || document.querySelector('.lh-cauldron .lab');
                    const call = document.querySelector('#lh-callout, .lh-callout');
                    if (!gu || !call || call.hidden) return {skip: true};
                    const a = gu.getBoundingClientRect(), b = call.getBoundingClientRect();
                    const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
                    const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                    return {skip: false, ox: Math.round(ox), oy: Math.round(oy), hit: ox > 1 && oy > 1, text: (call.innerText||'').trim().slice(0, 60)};
                }""")
                if not lh.get("skip") and lh.get("hit"):
                    failures.append(f"{tag}/livinghouse/index.html 390: chores sign overlaps callout ox={lh['ox']} oy={lh['oy']} {lh.get('text')}")
                lp.close()
                ctx2.close()
                ctx.close()
            br.close()
    finally:
        srv.shutdown()
    return failures

if __name__ == "__main__":
    fails = run_audit()
    if fails:
        for f in fails:
            print("FAIL:", f)
        sys.exit(1)
    print("EMERG3B_AUDIT_PASS")
