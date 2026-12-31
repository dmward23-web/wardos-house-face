"""KIDCHORE1 r2 · Playwright 2-device fake-hub browser gate.
Runs against the loopback static + HUBID1/HUBFW1 fake hub served by scripts/qa/kidchore1r2.test.mjs.
Prints one JSON object with pin results and pageerrors."""
import sys, os, json, urllib.request, base64
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

BASE = sys.argv[1]
TOKEN = "kc2-qa-token-1234567890"

def ctl(payload):
    req = urllib.request.Request(
        BASE + "/__ctl",
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={"content-type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read().decode("utf-8"))

def make_init_script(base_url, paired=True, clock_offset_ms=0):
    tok_js = f"localStorage.setItem('wardos-lights-proxy', {json.dumps(base_url)}); localStorage.setItem('wardos-lights-proxy-token', {json.dumps(TOKEN)}); localStorage.setItem('wardos-private-feed-token', {json.dumps(TOKEN)});" if paired else ""
    return f"""
(function(){{
  window.KID_CASH_OPEN_WEEK = "2026-12-04"; /* KIDFIX1 · fixtures replay the week before the live floor */
  var R = Date.now.bind(Date);
  var OFF = {int(clock_offset_ms)};
  Date.now = function() {{
    var f = null;
    try {{ f = localStorage.getItem('__kc_clock'); }} catch (e) {{}}
    return (f !== null && f !== '') ? (Number(f) + OFF) : (R() + OFF);
  }};
  window.HouseHub = {{
    lights: function() {{ return {json.dumps(base_url)}; }},
    okForKey: function() {{ return true; }}
  }};
  {tok_js}
}})();
"""

def open_ctx(browser, base_url, viewport, dpr=1, paired=True, clock_ms=None, clock_offset_ms=0):
    ctx = browser.new_context(viewport=viewport, device_scale_factor=dpr)
    ctx.add_init_script(make_init_script(base_url, paired=paired, clock_offset_ms=clock_offset_ms))
    if clock_ms is not None:
        ctx.add_init_script(f"localStorage.setItem('__kc_clock', {json.dumps(str(int(clock_ms)))});")
    return ctx

def wait_kc(pg, timeout=12000, custody="known"):
    """Wait until the chores section is present and visible.
    The old 12 s Playwright wait could expire after the locator had already
    resolved visible, on a loaded box, on both the live base and M1.
    Poll the condition itself, at most 60 times, 500 ms apart (about 30 s)."""
    sel = f'#sec-kc[data-kc-custody="{custody}"]' if custody else "#sec-kc"
    limit = 60
    last = "not checked"
    for _ in range(limit):
        try:
            last = pg.evaluate("""(sel) => {
              const el = document.querySelector(sel);
              if (!el) return "missing";
              const vis = !!(el.getClientRects().length) && getComputedStyle(el).visibility !== "hidden";
              return vis ? "visible" : "hidden";
            }""", sel)
        except Exception as e:
            last = "evaluate failed: " + str(e).splitlines()[0]
        if last == "visible":
            pg.wait_for_timeout(150)
            return
        pg.wait_for_timeout(500)
    raise AssertionError(f"{sel} not ready after {limit} checks ({last})")

def sync_pull(pg, custody="known"):
    try:
        pg.evaluate("() => HouseTapSync.pull()")
    except Exception:
        pass
    pg.wait_for_timeout(350)
    try:
        pg.wait_for_load_state("load", timeout=5000)
    except Exception:
        pass
    wait_kc(pg, custody=custody)
    try:
        pg.evaluate("() => KidChores.refresh()")
    except Exception:
        pass
    pg.wait_for_timeout(150)

CR_JS = """async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const L = (r, gg, b) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(gg) + 0.0722 * f(b); };
    const s = document.querySelector('#sec-kc .kc-stars');
    const fg = getComputedStyle(s).webkitTextFillColor.match(/[0-9.]+/g).map(Number);
    const F = L(fg[0], fg[1], fg[2]);
    let worst = 99;
    for (let i = 0; i < d.length; i += 4) { const B = L(d[i], d[i + 1], d[i + 2]); worst = Math.min(worst, (Math.max(F, B) + 0.05) / (Math.min(F, B) + 0.05)); }
    return Math.round(worst * 100) / 100;
}"""

def stars_contrast(pg):
    """KIDFIX1 · worst pixel contrast of the `N of M stars` text against what is behind it (text hidden for the shot)."""
    tag = pg.add_style_tag(content="#sec-kc .kc-stars, #sec-kc .kc-stars * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; }")
    # PACKLIST1 r2: wardos-stage liftType() raises text under 20 px to 20 px, and runs again at 400 ms and 1200 ms.
    # A stars node built after the first pass stays 16 px until then; on the 390 phone (stage scaled 0.203125)
    # that makes the inset clip under 1 px tall and Chrome refuses the shot. Wait for the lift before measuring.
    try:
        pg.wait_for_function("() => { const s = document.querySelector('#sec-kc .kc-stars'); return !!s && parseFloat(getComputedStyle(s).fontSize) >= 20; }", timeout=3000)
    except Exception as e:
        fs = pg.evaluate("() => { const s = document.querySelector('#sec-kc .kc-stars'); return s ? getComputedStyle(s).fontSize : 'no #sec-kc .kc-stars'; }")
        raise AssertionError(f"stars contrast: wardos-stage liftType did not raise #sec-kc .kc-stars to 20px within 3 s (font-size {fs})") from e
    box = pg.evaluate("() => { const s = document.querySelector('#sec-kc .kc-stars'); s.scrollIntoView({ block: 'nearest' }); const b = s.getBoundingClientRect(); return { x: b.x + 4, y: b.y + 2, width: b.width - 8, height: b.height - 4 }; }")
    assert box["height"] >= 1, f"stars contrast: clip height {box['height']:.2f} px is under 1 px (stars box too short for the inset clip)"
    shot = pg.screenshot(clip=box)
    tag.evaluate("(n) => n.remove()")
    return pg.evaluate(CR_JS, base64.b64encode(shot).decode("ascii"))

def run_all():
    only_pin = os.environ.get("KC2_PIN", "").strip()
    def want(n): return (not only_pin) or (only_pin == str(n))
    results = {}
    errors = []

    def track(pg, label):
        pg.on("pageerror", lambda e: errors.append(f"{label}: {str(e)[:200]}"))

    with sync_playwright() as p:
        browser = p.chromium.launch(**launch_kw(p, args=["--disable-gpu"]))
        try:
            TUE_NOON = 1796752800000
            REV_DEC11 = 1796998200000
            # --- PIN 1: 3 kids x Wall (1920x1080) + Phone (390x844 DPR3) ---
            if want(1):
                ctl({"reset": True, "fixture": "dec", "hubNow": TUE_NOON, "fetchedAt": "2026-12-08T12:00:00-06:00"})

                fit_checks = []
                for kid in ["hayes", "harris", "ainsley"]:
                    for vp_name, vp, dpr, min_tap, min_font in [
                        ("wall", {"width": 1920, "height": 1080}, 1, 64, 16),
                        ("phone", {"width": 390, "height": 844}, 3, 44, 14),
                    ]:
                        ctx = open_ctx(browser, BASE, vp, dpr=dpr, paired=True, clock_ms=TUE_NOON)
                        pg = ctx.new_page()
                        track(pg, f"{kid}-{vp_name}")
                        pg.goto(f"{BASE}/kid-{kid}.html?pfBase={BASE}", wait_until="load")
                        wait_kc(pg)
                        info = pg.evaluate("""([kid, minTap, minFont]) => {
                            const sec = document.getElementById('sec-kc');
                            const days = sec.querySelectorAll('button.kc-day');
                            const blocks = [...sec.querySelectorAll('.kc-block')].map(b => b.querySelector('.kc-block-title')?.textContent);
                            const checks = [...sec.querySelectorAll('button.kc-check')];
                            const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--wardos-s')) || 1;
                            const minBtnH = Math.min(...checks.map(b => b.getBoundingClientRect().height / scale));
                            const minDayH = Math.min(...[...days].map(b => b.getBoundingClientRect().height / scale));
                            const fonts = checks.map(b => parseFloat(getComputedStyle(b).fontSize));
                            const minF = Math.min(...fonts);
                            const money = sec.querySelector('[data-kc-money="1"][data-kc-kid="' + kid + '"]');
                            /* Plant K1/K3 decoys to prove house-nomoney scrubs them */
                            const decoy1 = document.createElement('div'); decoy1.id = 'k1-decoy'; decoy1.textContent = 'Planted $5 inside sec-kc';
                            const decoy3 = document.createElement('div'); decoy3.id = 'k3-decoy'; decoy3.setAttribute('data-kc-money','1'); decoy3.setAttribute('data-kc-kid', kid === 'hayes' ? 'harris' : 'hayes'); decoy3.textContent = '$9 other kid';
                            sec.appendChild(decoy1); sec.appendChild(decoy3);
                            return {
                                dataKc: document.documentElement.getAttribute('data-kc'),
                                custody: sec.getAttribute('data-kc-custody'),
                                legacyJar: !!document.getElementById('sec-jar'),
                                legacyMount: !!document.querySelector('[data-mount-quests]'),
                                legacyDayTap: !!document.querySelector('.day-tap'),
                                bodyLower: document.body.textContent.toLowerCase(),
                                dayCount: days.length,
                                blocks,
                                missedCount: sec.querySelectorAll('[data-kc="missed"]').length,
                                minBtnH, minDayH, minF,
                                moneyText: money ? money.textContent : '',
                                overflowX: sec.scrollWidth > sec.clientWidth + 2
                            };
                        }""", [kid, min_tap, min_font])
                        pg.wait_for_timeout(120)
                        decoys = pg.evaluate("() => ({ k1: document.getElementById('k1-decoy')?.textContent || '', k3: document.getElementById('k3-decoy')?.textContent || '' })")
                        assert info["dataKc"] == "1", f"{kid}-{vp_name} data-kc"
                        assert info["custody"] == "known", f"{kid}-{vp_name} custody"
                        assert not info["legacyJar"] and not info["legacyMount"] and not info["legacyDayTap"], f"{kid}-{vp_name} legacy nodes"
                        assert "daily must" not in info["bodyLower"] and "weekly must" not in info["bodyLower"], f"{kid}-{vp_name} legacy text"
                        assert info["dayCount"] == 7, f"{kid}-{vp_name} strip days"
                        assert info["blocks"] == ["Morning", "Evening", "This week"], f"{kid}-{vp_name} block order: {info['blocks']}"
                        assert info["missedCount"] == (3 if kid == "ainsley" else 4), f"{kid}-{vp_name} missed grey count: {info['missedCount']}"
                        assert info["minBtnH"] >= min_tap - 1, f"{kid}-{vp_name} tap target {info['minBtnH']} < {min_tap}"
                        assert info["minDayH"] >= min_tap - 1, f"{kid}-{vp_name} strip tap {info['minDayH']} < {min_tap}"
                        assert info["minF"] >= min_font - 0.5, f"{kid}-{vp_name} font {info['minF']} < {min_font}"
                        assert not info["overflowX"], f"{kid}-{vp_name} horizontal overflow"
                        assert "$" not in info["moneyText"], f"{kid}-{vp_name} currency on a kid board: {info['moneyText']}"  # EMERG1A
                        assert "$" not in decoys["k1"], f"{kid}-{vp_name} K1 decoy not scrubbed: {decoys['k1']}"
                        assert "$" not in decoys["k3"], f"{kid}-{vp_name} K3 decoy not scrubbed: {decoys['k3']}"
                        cr = stars_contrast(pg)
                        assert cr >= 4.5, f"{kid}-{vp_name} stars contrast {cr} < 4.5"
                        results.setdefault("kidfix1_stars_contrast", {})[f"{kid}-{vp_name}"] = cr
                        if vp_name == "wall":
                            names = pg.evaluate("""(n) => [...document.querySelectorAll('.kw-hud .kw-name, .kb3-kid-name')].filter(e => e.textContent.trim() === n && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 0).length""", kid.capitalize())
                            assert names == 1, f"{kid}-{vp_name} kid name shown {names} times"
                        fit_checks.append(f"{kid}-{vp_name}")
                        ctx.close()
                results["pin1_kids_wall_phone"] = {"ok": True, "count": len(fit_checks)}

            # --- PIN 2: 2-device paired sync, persistence on reload, missed-grey tap earns star ---
            if want(2):
                ctl({"reset": True, "fixture": "dec", "hubNow": TUE_NOON, "fetchedAt": "2026-12-08T12:00:00-06:00"})
                ctxA = open_ctx(browser, BASE, {"width": 1920, "height": 1080}, paired=True, clock_ms=TUE_NOON)
                ctxB = open_ctx(browser, BASE, {"width": 390, "height": 844}, dpr=3, paired=True, clock_ms=TUE_NOON)
                pgA, pgB = ctxA.new_page(), ctxB.new_page()
                track(pgA, "sync-A"); track(pgB, "sync-B")
                pgA.goto(f"{BASE}/kid-hayes.html?pfBase={BASE}", wait_until="load"); wait_kc(pgA)
                pgB.goto(f"{BASE}/kid-hayes.html?pfBase={BASE}", wait_until="load"); wait_kc(pgB)
                # Tap an evening chore + a missed-grey morning chore on A
                pgA.click('[data-kc-id="kc-hay-pm1"]')
                pgA.click('[data-kc-id="kc-hay-am1"]')
                pgA.evaluate("() => HouseTapSync.push()")
                pgA.wait_for_timeout(250)
                # Reload A -> persists (M17)
                pgA.reload(wait_until="load"); wait_kc(pgA)
                sumA = pgA.evaluate("() => KidChores.summary('hayes')")
                assert sumA["earned"] == 2, f"A earned after reload: {sumA}"
                # Pull on B -> reconciles (HouseTapSync triggers reload on remote change)
                with pgB.expect_navigation(wait_until="load", timeout=10000):
                    pgB.evaluate("() => HouseTapSync.pull()")
                wait_kc(pgB)
                sumB = pgB.evaluate("() => KidChores.summary('hayes')")
                assert sumB["earned"] == 2, f"B earned after sync: {sumB}"
                ctxA.close(); ctxB.close()
                results["pin2_two_device_sync"] = {"ok": True, "earned": 2}

            # --- PIN 3: Fast-clock unpaired & unsynced never lock at revealAt-1; synced kc-lock locks slow B; kcfz freeze + late line ---
            if want(3):
                # Fri Dec 11 2026 8:10 AM CT = 1796998200000
                REV_DEC11 = 1796998200000
                # Unpaired with +2 min fast clock at real revealAt - 1 min
                ctl({"reset": True, "fixture": "dec", "hubNow": REV_DEC11 - 60000, "fetchedAt": "2026-12-11T08:00:00-06:00"})
                ctxUnp = open_ctx(browser, BASE, {"width": 1920, "height": 1080}, paired=False, clock_ms=REV_DEC11 - 60000, clock_offset_ms=120000)
                pgU = ctxUnp.new_page(); track(pgU, "unpaired-fast")
                pgU.goto(f"{BASE}/kid-hayes.html?pfBase={BASE}", wait_until="load"); wait_kc(pgU, custody=None)
                sumU = pgU.evaluate("() => KidChores.summary('hayes')")
                assert sumU["locked"] is False, f"Unpaired fast-clock locked early: {sumU}"
                ctxUnp.close()

                # Paired A at revealAt + 1 min writes kc-lock -> slow B (-2 min) pulls and sees locked
                ctl({
                    "reset": True, "fixture": "dec", "hubNow": REV_DEC11 + 60000,
                    "fetchedAt": "2026-12-11T08:00:00-06:00",
                    "seedTaps": {
                        "house-checkoffs:hayes:2026-12-04": {
                            "kc-hay-pm1": {"v": True, "t": REV_DEC11 - 120000}
                        }
                    }
                })
                ctxA = open_ctx(browser, BASE, {"width": 1920, "height": 1080}, paired=True, clock_ms=REV_DEC11 + 60000)
                ctxB = open_ctx(browser, BASE, {"width": 390, "height": 844}, dpr=3, paired=True, clock_ms=REV_DEC11 + 60000, clock_offset_ms=-120000)
                pgA, pgB = ctxA.new_page(), ctxB.new_page()
                track(pgA, "lock-A"); track(pgB, "lock-B")
                pgA.goto(f"{BASE}/kid-hayes.html?pfBase={BASE}", wait_until="load"); wait_kc(pgA)
                pgA.evaluate("() => HouseTapSync.pull().then(() => { KidChores.refresh(); return HouseTapSync.push(); })")
                pgA.wait_for_timeout(300)
                pgB.goto(f"{BASE}/kid-hayes.html?pfBase={BASE}", wait_until="load"); wait_kc(pgB)
                pgB.evaluate("() => HouseTapSync.pull().then(() => KidChores.refresh())")
                pgB.wait_for_timeout(300)
                assert pgB.evaluate("() => KidChores.summary('hayes').locked") is True, "Slow B not locked via kc-lock"

                # Advance hub to revealAt + 11 min -> A pulls and writes kcfz -> B sees frozen; then plant late check -> late line + a11y
                AFTER_11 = REV_DEC11 + 11 * 60000
                ctl({"hubNow": AFTER_11})
                pgA.evaluate(f"() => localStorage.setItem('__kc_clock', '{AFTER_11}')")
                pgA.evaluate("() => HouseTapSync.pull().then(() => { KidChores.refresh(); return HouseTapSync.push(); })")
                pgA.wait_for_timeout(350)
                # Plant a late check (stamped after revealAt) on the hub
                ctl({"seedTaps": {"house-checkoffs:hayes:2026-12-04": {"kc-hay-pm2": {"v": True, "t": REV_DEC11 + 30000}}}})
                pgB.evaluate(f"() => localStorage.setItem('__kc_clock', '{AFTER_11}')")
                sync_pull(pgB)
                late_info = pgB.evaluate("""() => {
                    const s = KidChores.summary('hayes');
                    const row = document.querySelector('[data-kc-late="1"]');
                    const btn = row ? row.querySelector('button.kc-check') : null;
                    const descId = btn ? btn.getAttribute('aria-describedby') : null;
                    const descEl = descId ? document.getElementById(descId) : null;
                    return {
                        state: s.state,
                        earned: s.earned,
                        lateText: descEl ? descEl.textContent : '',
                        btnLabel: btn ? btn.textContent.trim() : '',
                        btnAriaLabel: btn ? btn.getAttribute('aria-label') : null
                    };
                }""")
                assert late_info["state"] == "frozen", f"Not frozen: {late_info}"
                assert late_info["earned"] == 1, f"Late check counted in frozen stars: {late_info}"
                assert late_info["lateText"] == "Checked after payday closed. Not counted this week.", f"Bad late copy: {late_info}"
                assert late_info["btnAriaLabel"] is None and "garage cubby" in late_info["btnLabel"], f"Checkbox a11y broken: {late_info}"
                ctxA.close(); ctxB.close()
                results["pin3_lock_freeze_late"] = {"ok": True}

            # --- PIN 4: Conflict ranking (2 kcfz -> lowest s.t wins, data-bug="kcfz-conflict", 1 kcfzx) + UNITLESS ---
            if want(4):
                ctl({"reset": True, "fixture": "dec", "hubNow": AFTER_11, "fetchedAt": "2026-12-11T08:00:00-06:00"})
                ctxC = open_ctx(browser, BASE, {"width": 1920, "height": 1080}, paired=True, clock_ms=AFTER_11)
                pgC = ctxC.new_page(); track(pgC, "conflict")
                pgC.goto(f"{BASE}/kid-hayes.html?pfBase={BASE}", wait_until="load"); wait_kc(pgC)
                fp = pgC.evaluate("() => KidChoreLaw.kcfzFp('hayes', '2026-12-04')")
                fz1 = f"kcfz-00000000000000001-{fp}-1-71"
                fz2 = f"kcfz-00000000000000003-{fp}-2-71"
                ctl({"seedTaps": {"house-checkoffs:hayes:week:" + "2026-12-04": {
                    fz1: {"v": True, "t": AFTER_11 - 5000},
                    fz2: {"v": True, "t": AFTER_11 - 1000}
                }}})
                pgC.evaluate("() => HouseTapSync.pull().then(() => { KidChores.refresh(); return HouseTapSync.push(); })")
                pgC.wait_for_timeout(350)
                c_info = pgC.evaluate("""() => ({
                    bug: document.getElementById('sec-kc')?.getAttribute('data-bug'),
                    earned: KidChores.summary('hayes').earned,
                    wk: JSON.parse(localStorage.getItem('house-checkoffs:hayes:week:' + '2026-12-04') || '{}')
                })""")
                assert c_info["bug"] == "kcfz-conflict", f"Missing data-bug: {c_info}"
                assert c_info["earned"] == 1, f"Wrong conflict winner: {c_info}"
                assert c_info["wk"].get("kcfzx-20261204") is True, f"kcfzx not written: {c_info}"
                ctxC.close()

                # UNITLESS check on Wed daily key -> data-bug="unitless", kid shows unknown copy, Dad sheet-allowance shows can't-tell
                ctl({
                    "reset": True, "fixture": "dec", "hubNow": AFTER_11,
                    "fetchedAt": "2026-12-11T08:00:00-06:00",
                    "seedTaps": {"house-checkoffs:hayes:2026-12-09": {"kc-hay-am1": {"v": True, "t": 1765000000}}}
                })
                ctxU = open_ctx(browser, BASE, {"width": 1920, "height": 1080}, paired=True, clock_ms=AFTER_11)
                pgUk = ctxU.new_page(); track(pgUk, "unitless-kid")
                pgUk.goto(f"{BASE}/kid-hayes.html?pfBase={BASE}", wait_until="load"); wait_kc(pgUk)
                pgUk.evaluate("() => HouseTapSync.pull().then(() => KidChores.refresh())")
                pgUk.wait_for_timeout(300)
                u_kid = pgUk.evaluate("() => ({ bug: document.getElementById('sec-kc')?.getAttribute('data-bug'), money: document.querySelector('[data-kc-money]')?.textContent || '', wk: JSON.parse(localStorage.getItem('house-checkoffs:hayes:week:' + '2026-12-04') || '{}') })")
                assert u_kid["bug"] == "unitless", f"Unitless bug attr missing: {u_kid}"
                assert "Bank total is updating." in u_kid["money"], f"Unitless money copy wrong: {u_kid}"
                assert not any(k.startswith("kcfz-") for k in u_kid["wk"]), f"kcfz written on UNITLESS week: {u_kid}"
                pgUd = ctxU.new_page(); track(pgUd, "unitless-dad")
                pgUd.goto(f"{BASE}/sheet-allowance.html?pfBase={BASE}", wait_until="load")
                pgUd.wait_for_timeout(500)
                dad_ul = pgUd.evaluate("() => document.querySelector('[data-bank-kid=\"hayes\"] [data-kc-dad-unitless]')?.textContent || ''")
                assert dad_ul == "Late checks: can't tell yet.", f"Dad unitless copy wrong: {dad_ul}"
                ctxU.close()
                results["pin4_conflict_and_unitless"] = {"ok": True}

            # --- PIN 5: Time-travel (Fri 14:59 vs 15:01, Dec 25 9:00 AM, non-handoff Fri, privatefeed:drop) ---
            if want(5):
                # Fri Dec 18 14:59 CT = 1797627540000; 15:01 CT = 1797627660000
                FRI18_1459 = 1797627540000
                FRI18_1501 = 1797627660000
                ctl({"reset": True, "fixture": "dec", "hubNow": FRI18_1459, "fetchedAt": "2026-12-18T12:00:00-06:00"})
                ctxT = open_ctx(browser, BASE, {"width": 1920, "height": 1080}, paired=True, clock_ms=FRI18_1459)
                pgT = ctxT.new_page(); track(pgT, "turnover")
                pgT.goto(f"{BASE}/kid-hayes.html?pfBase={BASE}", wait_until="load"); wait_kc(pgT)
                off_txt = pgT.evaluate("() => document.getElementById('sec-kc').textContent")
                assert "Back Friday" in off_txt and "$" not in off_txt, f"14:59 not off-week: {off_txt}"
                ctl({"hubNow": FRI18_1501})
                pgT.evaluate(f"() => localStorage.setItem('__kc_clock', '{FRI18_1501}')")
                pgT.evaluate("() => HouseTapSync.pull().then(() => KidChores.refresh())")
                pgT.wait_for_timeout(300)
                assert pgT.evaluate("() => KidChores.summary('hayes').onWeek") is True, "15:01 not on-week"
                # privatefeed:drop -> unknown custody, 0 $, 0 stars
                pgT.evaluate("() => window.dispatchEvent(new CustomEvent('privatefeed:drop', { detail: { feed: 'cal-months' } }))")
                pgT.wait_for_timeout(200)
                drop_info = pgT.evaluate("() => ({ c: document.getElementById('sec-kc').getAttribute('data-kc-custody'), txt: document.getElementById('sec-kc').textContent })")
                assert drop_info["c"] == "unknown" and "$" not in drop_info["txt"], f"privatefeed:drop failed: {drop_info}"
                ctxT.close()

                # Dec 25 9:00 AM CT = 1798210800000
                DEC25_0859 = 1798210740000
                DEC25_0901 = 1798210860000
                ctl({"reset": True, "fixture": "dec", "hubNow": DEC25_0859, "fetchedAt": "2026-12-25T08:00:00-06:00"})
                ctx25 = open_ctx(browser, BASE, {"width": 1920, "height": 1080}, paired=True, clock_ms=DEC25_0859)
                pg25 = ctx25.new_page(); track(pg25, "dec25")
                pg25.goto(f"{BASE}/kid-hayes.html?pfBase={BASE}", wait_until="load"); wait_kc(pg25)
                assert pg25.evaluate("() => KidChores.summary('hayes').locked") is False, "Dec 25 8:59 locked early"
                ctl({"hubNow": DEC25_0901})
                pg25.evaluate(f"() => localStorage.setItem('__kc_clock', '{DEC25_0901}')")
                pg25.evaluate("() => HouseTapSync.pull().then(() => KidChores.refresh())")
                pg25.wait_for_timeout(300)
                s25_after = pg25.evaluate("() => ({ cur: KidChores.summary('hayes'), wk: KidChores.summary('hayes', '2026-12-18'), txt: document.getElementById('sec-kc').textContent })")
                assert s25_after["cur"]["onWeek"] is False and "Back Friday" in s25_after["txt"], f"Dec 25 9:01 not handed off: {s25_after}"
                assert s25_after["wk"]["locked"] is True and s25_after["wk"]["revealCT"] == {"date": "2026-12-25", "min": 540}, f"Dec 25 week not locked at 9:00 AM: {s25_after['wk']}"
                ctx25.close()

                # Non-handoff Friday (Dec 11 15:01 CT = 1797022860000)
                FRI11_1501 = 1797022860000
                ctl({"reset": True, "fixture": "nohandoff", "hubNow": FRI11_1501, "fetchedAt": "2026-12-11T12:00:00-06:00"})
                ctxNH = open_ctx(browser, BASE, {"width": 1920, "height": 1080}, paired=True, clock_ms=FRI11_1501)
                pgNH = ctxNH.new_page(); track(pgNH, "nohandoff")
                pgNH.goto(f"{BASE}/kid-hayes.html?pfBase={BASE}", wait_until="load"); wait_kc(pgNH)
                assert pgNH.evaluate("() => KidChores.summary('hayes').weekStartIso") == "2026-12-04", "Non-handoff Friday reset week!"
                ctxNH.close()
                results["pin5_timetravel_and_custody"] = {"ok": True}

            # --- PIN 6: 3-surface agreement (kid-hayes, sheet-chores, sheet-allowance) + HOLD1 530 freeze ---
            if want(6):
                ctl({
                    "reset": True, "fixture": "dec", "hubNow": TUE_NOON, "fetchedAt": "2026-12-08T12:00:00-06:00",
                    "seedTaps": {"house-checkoffs:hayes:2026-12-04": {"kc-hay-pm1": {"v": True, "t": TUE_NOON - 60000}}}
                })
                ctx3 = open_ctx(browser, BASE, {"width": 1920, "height": 1080}, paired=True, clock_ms=TUE_NOON)
                pKid = ctx3.new_page(); pCh = ctx3.new_page(); pAl = ctx3.new_page()
                track(pKid, "s3-kid"); track(pCh, "s3-chores"); track(pAl, "s3-allow")
                pKid.goto(f"{BASE}/kid-hayes.html?pfBase={BASE}", wait_until="load"); wait_kc(pKid)
                pKid.evaluate("() => HouseTapSync.pull().then(() => KidChores.refresh())"); pKid.wait_for_timeout(250)
                pCh.goto(f"{BASE}/sheet-chores.html?pfBase={BASE}", wait_until="load"); pCh.wait_for_timeout(500)
                pAl.goto(f"{BASE}/sheet-allowance.html?pfBase={BASE}", wait_until="load"); pAl.wait_for_timeout(500)
                s_kid = pKid.evaluate("() => document.querySelector('[data-kc-stars]')?.textContent || ''")
                s_ch = pCh.evaluate("() => ({ stars: document.querySelector('[data-kc-sheet-kid=\"hayes\"] [data-kc-stars]')?.textContent || '', hasDollar: document.body.textContent.includes('$') })")
                s_al = pAl.evaluate("() => ({ stars: document.querySelector('[data-bank-kid=\"hayes\"] .star-label')?.textContent || '', big: document.querySelector('[data-bank-kid=\"hayes\"] .star-big')?.textContent || '' })")
                assert s_kid == s_ch["stars"] == s_al["stars"] and s_kid.startswith("1 of "), f"3-surface mismatch: {s_kid} | {s_ch} | {s_al}"
                assert s_ch["hasDollar"] is False, "sheet-chores showed $"
                assert s_al["big"] == "$0", f"sheet-allowance figure wrong: {s_al}"

                # HOLD1 530 freeze: hub returns 530 -> #sec-days stays non-blank (NEVER-BLANK)
                ctl({"feedStatus": 530})
                pKid.evaluate("() => PrivateFeed.get('kids-week')")
                pKid.wait_for_timeout(300)
                sched_ok = pKid.evaluate("() => !!document.getElementById('sec-days')")
                assert sched_ok, "HOLD1 schedule section vanished on 530"
                ctl({"feedStatus": 200})
                ctx3.close()
                results["pin6_three_surfaces_and_hold1"] = {"ok": True, "stars": s_kid}
        finally:
            browser.close()

    return {"ok": len(errors) == 0, "results": results, "errors": errors}

print(json.dumps(run_all()))
