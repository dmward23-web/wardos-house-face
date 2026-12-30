#!/usr/bin/env python3
"""JANROLL1 mutant harness. Each mutant is applied to an isolated copy under $TMPDIR (never the repo).
Clean control must PASS; every mutant must FAIL (RED). Browser mutants need Playwright (run under pw-heavy.lock)."""
import os, sys, shutil, subprocess, tempfile

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TMP_BASE = os.environ.get("TMPDIR") or tempfile.gettempdir()
NODE_PATH = "/workspace/wardos-ops/deps/node_modules"

MUTANTS = [
    # id, file, old, new, needs_browser
    ("M01-flag-off", "janroll1/janroll1-config.js", "enabled: true", "enabled: false", False),
    ("M02-theme-starts-early", "janroll1/janroll1-config.js", 'start: "2027-01-01T00:00:00-06:00"', 'start: "2026-12-31T23:00:00-06:00"', True),
    ("M03-attract-starts-early", "janroll1/janroll1-config.js", 'show: "2027-01-01T15:00:00-06:00"', 'show: "2026-12-31T13:00:00-06:00"', True),
    ("M04-attract-never-dismissed", "janroll1/janroll1.js", 'if (why === "tap") {\n        S.attractDismissed = true;', 'if (why === "tap") {\n        S.attractDismissed = false;', True),
    ("M05-sprite-week-ignored", "janroll1/janroll1.js", "if (sp.week) return week === sp.week;", "if (sp.week) return true;", True),
    ("M11-five-weeks", "janroll1/janroll1-config.js", "weekStarts: [1, 8, 15, 22],", "weekStarts: [1, 8, 15, 22, 29],", False),
    ("M12-four-phases", "janroll1/janroll1-config.js", '{ id: "afterschool", from: "15:00" },', "", False),
    ("M13-bg-base-off", "janroll1/janroll1.js", 'var bgBase = spec.base === "bg" && spec.bg;', "var bgBase = false;", True),
    ("M14-gate-open-before-jan", "janroll1/janroll1.js", "function inJanuary(ms) { return ms >= T0 && ms < T1; }", "function inJanuary(ms) { return ms < T1; }", True),
    ("M15-sprite-shows-undecoded", "janroll1/janroll1.js", "r.ready && spriteVisible(r.spec, week)", "spriteVisible(r.spec, week)", True),
    ("M06-phase-stuck", "janroll1/janroll1.js", "if (mins >= (+f[0]) * 60 + (+f[1])) cur = C.phases[i].id;", "", True),
    ("M07-chore-event-missing", "janroll1/janroll1.js", 'new CustomEvent("wardos:chore-done"', 'new CustomEvent("wardos:chore-noop"', True),
    ("M08-reduced-motion-ignored", "janroll1/janroll1.js", "if (RM.matches) return;\n      var sec", "var sec", True),
    ("M09-hook-missing-wall", "wall.html", '<script src="janroll1/janroll1.js?v=JANROLL1"></script>', "", False),
    ("M16-welcome-never-settles", "janroll1/janroll1.js", 'S.attractTimer = setTimeout(function () { dismissAttract("settled"); }, settle);', "", True),
    ("M17-welcome-replays-on-reload", "janroll1/janroll1.js", "playedKey) === \"1\") S.attractDismissed = true;", "playedKey) === \"1\") S.attractDismissed = false;", True),
    ("M18-kid-welcome-shows-all-names", "janroll1/janroll1.js", "var nameList = kid ? [kid[1].charAt(0).toUpperCase() + kid[1].slice(1)] : (C.attract.names || []);", "var nameList = (C.attract.names || []);", True),
    ("M19-header-not-delivered", "janroll1/janroll1-config.js", 'ainsley: { src: D + "jan-header-ainsley-1920x160.webp", w: 1920, h: 160, ready: true }', 'ainsley: { src: D + "jan-header-ainsley-1920x160.webp", w: 1920, h: 160, ready: false }', False),
    ("M20-contrast-glass-weakened", "janroll1/janroll1.css", "rgba(16, 20, 30, 0.72)", "rgba(16, 20, 30, 0.48)", False),
    ("M21-art-file-missing", "assets/month-theme/january/bg/kid-hayes-world-morning.webp", None, None, False),
    ("M22-welcome-dismissed-by-next-tick", "janroll1/janroll1.js", "if (S.attract ? (attractWanted(ms) || (ms >= A0 && ms < A1 && !S.attractDismissed)) : attractWanted(ms)) {", "if (attractWanted(ms)) {", True),
    ("M23-welcome-opens-1445", "janroll1/janroll1-config.js", 'show: "2027-01-01T15:00:00-06:00"', 'show: "2027-01-01T14:45:00-06:00"', True),
    ("M25-backdrop-held-before-january-covers", "janroll1/janroll1.js", '      holdTimer = setTimeout(tryHold, (RM.matches ? 1 : C.fadeMs) + 120);\n    }\n    function tryHold() {\n      holdTimer = 0;\n      if (!S.active || heldBack) return;\n      /* never hide the December backdrop until January is really covering the wall; give up after 60 s and leave it */\n      if (!sceneCovering()) {\n        if (Date.now() - holdSince < 60000) holdTimer = setTimeout(tryHold, 500);\n        return;\n      }', '      holdTimer = setTimeout(tryHold, 0);\n    }\n    function tryHold() {\n      holdTimer = 0;\n      if (!S.active || heldBack) return;', True),
    ("M26-backdrop-not-returned-on-feb1", "janroll1/janroll1.js", '      S.active = false;\n      releaseWallBackdrop();', "      S.active = false;", True),
    ("M27-midnight-composite-all-at-once", "janroll1/janroll1.js", "var PREP_AHEAD = true;", "var PREP_AHEAD = false;", True),
    ("M28-phone-welcome-old-sizing", "janroll1/janroll1.css", "font-size: min(132px, 8vw);", "font-size: 132px; letter-spacing: 1px;", True),
    ("M10-kid-color-changed", "janroll1/janroll1-config.js", 'hayes: "#3f8b71"', 'hayes: "#ff0000"', False),
]

def copy_repo(dst):
    shutil.copytree(REPO, dst, ignore=lambda d, n: [x for x in n if x in (".git", "node_modules", "__pycache__")], symlinks=True)

def run_suite(root, browser):
    env = dict(os.environ, NODE_PATH=NODE_PATH, TMPDIR=TMP_BASE)
    if not browser:
        env["QA_NO_BROWSER"] = "1"
    r = subprocess.run(["node", "--test", "scripts/qa/janroll1.test.mjs"], cwd=root, env=env, capture_output=True, text=True, timeout=900)
    return r.returncode

def main():
    only_static = "--static" in sys.argv
    base = tempfile.mkdtemp(prefix="janroll1-mut-", dir=TMP_BASE)
    results = []
    ctl = os.path.join(base, "control"); copy_repo(ctl)
    rc = run_suite(ctl, not only_static)
    print(f"control: rc={rc} {'PASS' if rc == 0 else 'FAIL'}")
    ok = rc == 0
    for mid, rel, old, new, br in MUTANTS:
        if only_static and br:
            continue
        d = os.path.join(base, mid); copy_repo(d)
        p = os.path.join(d, rel)
        if old is None:
            os.remove(p)
        else:
            s = open(p, encoding="utf-8").read()
            if old not in s:
                print(f"{mid}: PATTERN NOT FOUND"); ok = False; continue
            open(p, "w", encoding="utf-8").write(s.replace(old, new, 1))
        rc = run_suite(d, br and not only_static)
        red = rc != 0
        print(f"{mid}: rc={rc} {'RED' if red else 'SURVIVED'}")
        ok = ok and red
        shutil.rmtree(d, ignore_errors=True)
    shutil.rmtree(base, ignore_errors=True)
    print("MUTANTS_OK" if ok else "MUTANTS_FAIL")
    sys.exit(0 if ok else 1)

if __name__ == "__main__":
    main()
