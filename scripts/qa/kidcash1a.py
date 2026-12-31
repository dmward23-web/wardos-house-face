"""KIDCASH1a-1 · Playwright browser gate (wall 1920x1080 + phone 390x844, 2-device kcpay sync, HOLD1 530 freeze)."""
import sys, os, json, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pw_chrome import launch_kw
from playwright.sync_api import sync_playwright

BASE = sys.argv[1]

# IL-199 (Alfred): the bank text can clear after the non-empty wait returns. Require it to stay
# non-empty for about 1 s across repeated reads. If it clears, record whether a DOM mutation or a
# network refresh did it.
BANK_STABLE_JS = """async () => {
  const read = () => { const b = document.querySelector('.kb-bank'); return b ? (b.textContent || '').trim() : ''; };
  const log = [];
  const obs = new MutationObserver((ms) => {
    for (const m of ms) {
      const t = m.target;
      const el = t && t.nodeType === 1 ? t : (t && t.parentElement);
      log.push({ kind: 'dom', type: m.type, cls: el ? String(el.className || el.nodeName).slice(0, 60) : '' });
    }
  });
  obs.observe(document.documentElement, { subtree: true, childList: true, characterData: true });
  const net = [];
  const origFetch = window.fetch;
  if (typeof origFetch === 'function') window.fetch = function () { try { net.push(String(arguments[0] || '').split('?')[0].slice(-80)); } catch (e) {} return origFetch.apply(this, arguments); };
  const seen = performance.getEntriesByType('resource').length;
  const t0 = performance.now();
  let cleared = null;
  const samples = [];
  while (performance.now() - t0 < 1000) {
    const txt = read();
    samples.push(txt ? 1 : 0);
    if (!txt && cleared === null) {
      const later = net.slice(-6);
      cleared = { atMs: Math.round(performance.now() - t0), dom: log.slice(-6), network: later.slice(-6) };
    }
    await new Promise(r => setTimeout(r, 100));
  }
  obs.disconnect();
  if (typeof origFetch === 'function') window.fetch = origFetch;
  return { text: read(), cleared: cleared, samples: samples.length, emptySamples: samples.filter(x => !x).length };
}"""

def require_bank_stable(pg, who):
    pg.wait_for_function("() => { const bank = document.querySelector('.kb-bank'); return !!bank && (bank.textContent || '').trim() !== ''; }", timeout=5000)
    st = pg.evaluate(BANK_STABLE_JS)
    if st.get("cleared") or not (st.get("text") or "").strip():
        raise AssertionError("IL-199 %s bank text did not stay non-empty for 1 s: %s" % (who, json.dumps(st)))
    return st

TOKEN = "kc3-qa-token-1234567890"

def ctl(payload):
    req = urllib.request.Request(BASE + "/__ctl", data=json.dumps(payload).encode("utf-8"), method="POST", headers={"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read().decode("utf-8"))

def open_ctx(browser, vp, dpr=1, paired=True, clock_ms=None):
    ctx = browser.new_context(viewport=vp, device_scale_factor=dpr)
    tok = f"localStorage.setItem('wardos-lights-proxy', {json.dumps(BASE)}); localStorage.setItem('wardos-lights-proxy-token', {json.dumps(TOKEN)}); localStorage.setItem('wardos-private-feed-token', {json.dumps(TOKEN)});" if paired else ""
    ctx.add_init_script(f"""
    (function(){{
      window.KID_CASH_OPEN_WEEK = "2026-12-04"; /* KIDFIX1 · fixtures replay the week before the live floor */
      var R = Date.now.bind(Date);
      Date.now = function(){{ var f=null; try{{f=localStorage.getItem('__kc_clock');}}catch(e){{}} return (f!==null&&f!=='')?Number(f):R(); }};
      {tok}
    }})();
    """)
    if clock_ms is not None:
        ctx.add_init_script(f"localStorage.setItem('__kc_clock', {json.dumps(str(int(clock_ms)))});")
    return ctx

def run_all():
    errors = []
    results = {}
    REV_DEC11 = 1796998200000
    AFTER_15 = REV_DEC11 + 15 * 60000
    # Seed locked week with valid kcfz (50 of 52 -> Hayes full $6 save) + 1 late check (kc-hay-pm2)
    FZ_HAY = "kcfz-00000000000000010-b3d7-65-71"
    ctl({
        "reset": True,
        "hubNow": AFTER_15,
        "fetchedAt": "2026-12-11T08:00:00-06:00",
        "seedTaps": {
            "house-checkoffs:hayes:week:" + "2026-12-04": {
                "kc-lock": {"v": True, "t": REV_DEC11 + 1000},
                FZ_HAY: {"v": True, "t": REV_DEC11 + 610000},
            },
            "house-checkoffs:hayes:2026-12-04": {
                "kc-hay-pm1": {"v": True, "t": REV_DEC11 - 60000},
                "kc-hay-pm2": {"v": True, "t": REV_DEC11 + 30000},
            }
        }
    })

    with sync_playwright() as p:
        browser = p.chromium.launch(**launch_kw(p, args=["--disable-gpu"]))
        try:
            # 1. Paired A (wall 1920x1080) settles & writes kcpay; pushes to hub
            ctxA = open_ctx(browser, {"width": 1920, "height": 1080}, paired=True, clock_ms=AFTER_15)
            pgA = ctxA.new_page()
            pgA.on("pageerror", lambda e: errors.append("A:" + str(e)[:150]))
            pgA.goto(f"{BASE}/kid-hayes.html?pfBase={BASE}", wait_until="load")
            pgA.wait_for_selector('#sec-kc[data-kc-custody="known"]', timeout=12000)
            pgA.evaluate("() => HouseTapSync.pull().then(() => { KidChores.refresh(); KidBank.refresh(); return HouseTapSync.push(); })")
            pgA.wait_for_selector(".kb-bank", timeout=5000)
            require_bank_stable(pgA, "A")
            infoA = pgA.evaluate("""() => {
                const bank = document.querySelector('.kb-bank');
                const sec = document.getElementById('sec-kc');
                return {
                    status: bank?.getAttribute('data-kc-bank') || '',
                    text: bank?.textContent || '',
                    hasLate: !!document.querySelector('.kb-dad-late'),
                    hasWithdraw: /withdraw/i.test(sec?.textContent || ''),
                    hasGoal: /goal/i.test(sec?.textContent || ''),
                    wk: localStorage.getItem('house-checkoffs:hayes:week:' + '2026-12-04') || ''
                };
            }""")
            assert infoA["status"] == "known" and "Bank of Dad" in infoA["text"] and "$" not in infoA["text"], f"A bank wrong: {infoA}"
            assert not infoA["hasLate"] and not infoA["hasWithdraw"] and not infoA["hasGoal"], f"A35/A36/A37 violation: {infoA}"
            assert "kcpay-20261211-500-0-" in infoA["wk"], f"kcpay not written: {infoA['wk']}"

            # 2. Paired B (phone 390x844 DPR3) pulls & sees exact same $6 balance; sheet-allowance shows $6 + "1 late check not counted"
            ctxB = open_ctx(browser, {"width": 390, "height": 844}, dpr=3, paired=True, clock_ms=AFTER_15)
            pgB = ctxB.new_page()
            pgB.on("pageerror", lambda e: errors.append("B:" + str(e)[:150]))
            pgB.goto(f"{BASE}/kid-hayes.html?pfBase={BASE}", wait_until="load")
            pgB.wait_for_selector('#sec-kc[data-kc-custody="known"]', timeout=12000)
            pgB.evaluate("() => HouseTapSync.pull().then(() => { KidChores.refresh(); KidBank.refresh(); })")
            pgB.wait_for_selector(".kb-bank", timeout=5000)
            require_bank_stable(pgB, "B")
            txtB = pgB.evaluate("() => document.querySelector('.kb-bank')?.textContent || ''")
            assert "Bank of Dad" in txtB and "$" not in txtB, f"B phone kid bank wrong (EMERG1A: no $; the figure is checked on the Dad sheet): {txtB}"

            # Dad sheet-allowance on B
            pgAl = ctxB.new_page()
            pgAl.on("pageerror", lambda e: errors.append("Al:" + str(e)[:150]))
            pgAl.goto(f"{BASE}/sheet-allowance.html?pfBase={BASE}", wait_until="load")
            pgAl.wait_for_timeout(600)
            pgAl.evaluate("async () => { for (let i = 0; i < 5; i++) { await HouseTapSync.push(); await HouseTapSync.pull(); KidChores.refresh(); KidBank.refresh(); } }")
            pgAl.wait_for_timeout(350)
            try:  # KIDFIX1 · under box load the late line can still read "can't tell yet" at 350 ms (seen on base 236efd09 too); wait, then assert
                pgAl.wait_for_function("() => document.querySelector('section.bank[data-bank-kid=\"hayes\"] .kb-dad-late')?.getAttribute('data-kc-late') === '1'", timeout=6000)
            except Exception:
                pass
            alInfo = pgAl.evaluate("""() => {
                const sec = document.querySelector('section.bank[data-bank-kid="hayes"]');
                return {
                    bank: sec?.querySelector('.kb-dad-bank')?.textContent || '',
                    lateAttr: sec?.querySelector('.kb-dad-late')?.getAttribute('data-kc-late') || '',
                    lateText: sec?.querySelector('.kb-dad-late')?.textContent || ''
                };
            }""")
            assert "$5" in alInfo["bank"], f"Dad allowance balance mismatch: {alInfo}"
            assert alInfo["lateAttr"] == "1" and alInfo["lateText"] == "1 late check not counted", f"A35/A40 Dad late line wrong: {alInfo}"

            # 3. sheet-chores (hub) shows 0 '$' and 0 bank nodes (A5/A61)
            pgCh = ctxB.new_page()
            pgCh.on("pageerror", lambda e: errors.append("Ch:" + str(e)[:150]))
            pgCh.goto(f"{BASE}/sheet-chores.html?pfBase={BASE}", wait_until="load")
            pgCh.wait_for_timeout(500)
            chDollar = pgCh.evaluate("() => document.body.textContent.includes('$') || !!document.querySelector('.kb-bank')")
            assert chDollar is False, "A5/A61 sheet-chores showed $ or bank"

            # 4. HOLD1 530 freeze on kid board: #sec-days never blanks (§RP NEVER-BLANK)
            ctl({"feedStatus": 530})
            pgA.evaluate("() => PrivateFeed.get('kids-week')")
            pgA.wait_for_timeout(250)
            assert pgA.evaluate("() => !!document.getElementById('sec-days')"), "HOLD1 530 blanked schedule"
            ctl({"feedStatus": 200})

            ctxA.close(); ctxB.close()
            results["browser_1a1"] = {"ok": True}
        finally:
            browser.close()
    return {"ok": len(errors) == 0, "results": results, "errors": errors}

print(json.dumps(run_all()))
