#!/usr/bin/env python3
"""PACKLIST1 packlist1_mutants.py <tree dir>: each mutant breaks one rule in a temp copy of the tree; packlist1.test.mjs
must go RED on it. The browser render test is skipped here (QA_NO_BROWSER=1) except for the mutants marked browser."""
import os, shutil, subprocess, sys, tempfile
os.environ["PYTHONDONTWRITEBYTECODE"] = "1"  # temp copies go under TMPDIR
SRC = os.path.realpath(sys.argv[1]) if len(sys.argv) > 1 else os.path.realpath(os.path.join(os.path.dirname(__file__), "..", ".."))
NODE = shutil.which("node") or "/usr/local/bin/node"
JS, CSS, PUB, SRV = "kids-pack.js", "kids-pack.css", "scripts/kids-pack-publish.mjs", "scripts/private-feed.mjs"
M = [
 ("P1", "window opens at 16:00", JS, "p.day - 1, 17)", "p.day - 1, 16)", False),
 ("P2", "card stays at dropoff", JS, "nowMs >= w.end", "nowMs > w.end", False),
 ("P3", "no window at all", JS, "if (!w || nowMs < w.start || nowMs >= w.end) return [];", "if (!w) return [];", False),
 ("P4", "board shows '$' items", JS, ' || t.indexOf("$") >= 0', "", False),
 ("P5", "board vinyl guard off", JS, 'if (kid === "ainsley" && nowMs < VINYL_UNTIL && VINYL.test(t)) return;', "", False),
 ("P6", "board invents an item", JS, "return out.slice(0, MAX_ITEMS);", 'return out.concat("Socks").slice(0, MAX_ITEMS);', False),
 ("P7", "publish: money allowed", PUB, "if (MONEY.test(t)) return", "if (false) return", False),
 ("P8", "publish: wall filter off", PUB, "if (c) return no", "if (false) return no", False),
 ("P9", "publish: travel words off", PUB, "if (TRAVEL.test(t)) return", "if (false) return", False),
 ("P10", "publish: medical words off", PUB, "if (MEDICAL.test(t)) return", "if (false) return", False),
 ("P11", "publish: item cap off", PUB, "if (list.length > MAX_ITEMS) return", "if (false) return", False),
 ("P12", "publish: length cap off", PUB, "if (t.length > MAX_LEN) return", "if (false) return", False),
 ("P13", "publish: vinyl guard off", PUB, 'if (held && VINYL.test(t))', "if (false)", False),
 ("P14", "publish: vinyl held forever", PUB, 'const held = kid === "ainsley" && nowMs < VINYL_UNTIL;', 'const held = kid === "ainsley";', False),
 ("P24", "publish: r3 private filter judges Ainsley's vinyl words after Thu 8 PM", PUB, 'classifyTitle(held ? t : t.replace(new RegExp(VINYL.source, "gi"), " "))', "classifyTitle(t)", False),
 ("P15", "publish: target truncated before validating", PUB, "  let src;\n", '  try { fs.writeFileSync(path.join(dir, "kids-pack.json"), ""); } catch {}\n  let src;\n', False),
 ("P16", "hub route missing", SRV, "kids-week|kids-pack|lights-live", "kids-week|lights-live", False),
 ("P17", "tap rows under 64px", CSS, "min-height: 64px", "min-height: 48px", False),
 ("P18", "Ainsley wrong color", CSS, "--pk-kid: #8a6394", "--pk-kid: #8a6395", False),
 ("P19", "text under 22px", CSS, "font: 700 22px/1.15", "font: 700 18px/1.15", False),
 ("P20", "Hayes board drops the script", "kid-hayes.html", '<script src="kids-pack.js', '<script data-off="kids-pack.js', False),
 ("P21", "checks not saved", JS, "g.localStorage.setItem(key, JSON.stringify(v));", "", True),
 ("P22", "celebrates every time", JS, 'var party = complete && s["*party"] !== true;', "var party = complete;", True),
 ("P23", "card covers the money box", JS, "var width = 448, right = 40, top = 160,", "var width = 448, right = 40, top = 60, _x = 0,", True),
 ("P25", "two-column card back to the old spacing and full-size check box, so the Harris 8x40 card clips", CSS, ".pk-card.pk-two button.pk-item { gap: 6px; padding: 4px 4px; }\n.pk-card.pk-two .pk-box { flex-basis: 24px; width: 24px; height: 24px; border-width: 3px; }", ".pk-card.pk-two button.pk-item { gap: 8px; padding: 4px 6px; }", True),
]
if "--no-browser" in sys.argv: M = [m for m in M if not m[5]]
if "--browser-only" in sys.argv: M = [m for m in M if m[5]]
for h in (1, 2):  # shards: --half=1 is the first half of the chosen mutants, --half=2 the rest
    if "--half=%d" % h in sys.argv:
        k = (len(M) + 1) // 2
        M = M[:k] if h == 1 else M[k:]
red = 0
for mid, what, rel, old, new, browser in M:
    d = tempfile.mkdtemp(prefix="pk-mut-")
    try:
        t = os.path.join(d, "t")
        shutil.copytree(SRC, t, symlinks=True, ignore=shutil.ignore_patterns(".git", "node_modules", "__pycache__"))
        fp = os.path.join(t, rel); s = open(fp, encoding="utf-8").read()
        if s.count(old) != 1: print("%s NOAPPLY %s" % (mid, what)); continue
        s = s.replace(old, new)
        if mid == "P23": s = s.replace('if (r && r.right > colLeft && r.top < g.innerHeight / 2) top', 'if (false) top')
        open(fp, "w", encoding="utf-8").write(s)
        env = dict(os.environ); env.pop("PACKLIST1_SHOTS", None)
        if not browser: env["QA_NO_BROWSER"] = "1"
        else: env.pop("QA_NO_BROWSER", None)
        r = subprocess.run([NODE, "--test", "--test-reporter=tap", os.path.join(t, "scripts/qa/packlist1.test.mjs")], cwd=t, env=env, capture_output=True, text=True, timeout=1500)
        ok = r.returncode == 1 and "\nnot ok " in "\n" + r.stdout
        red += ok
        print("%s %s %s" % (mid, "RED" if ok else "GREEN(bad)", what), flush=True)
    finally:
        shutil.rmtree(d, ignore_errors=True)
print("%d/%d RED" % (red, len(M)))
sys.exit(0 if red == len(M) else 1)
