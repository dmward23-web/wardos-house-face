#!/usr/bin/env python3
"""PAIRTILE1 planted-bug mutants: each breaks one rule in a scratch copy and pairtile1.test.mjs (unit cases, no browser) must go RED.
Usage: python3 scripts/qa/pairtile1_mutants.py [--root=<tree>]   (scratch copies go under TMPDIR)"""
import glob, os, shutil, subprocess, sys, tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
for a in sys.argv[1:]:
    if a.startswith("--root="):
        ROOT = os.path.abspath(a[7:])
NODE = os.environ.get("PAIRTILE1_NODE", "/usr/local/bin/node")
T = "pair-tile.js"
MUTANTS = [
    ("M01 offered in a Safari tab too", T, "!standalone() || !noDeviceKey()", "!noDeviceKey()"),
    ("M02 display-mode: standalone ignored", T, ' || !!(g.matchMedia && g.matchMedia("(display-mode: standalone)").matches)', ""),
    ("M03 offered on a paired screen", T, "!standalone() || !noDeviceKey() || kidPage()", "!standalone() || kidPage()"),
    ("M04 no key re-check at the tap", T, 'if (!noDeviceKey()) { fail("This screen is already paired. Close the app and open it again."); return; }\n      var e', "var e"),
    ("M05 a key that landed mid-request is replaced", T, 'if (!noDeviceKey()) { fail("This screen is already paired. Close the app and open it again."); return; }\n          g.HouseHub', "g.HouseHub"),
    ("M06 scripted clicks redeem", T, "ev.isTrusted !== true || ", ""),
    ("M07 any link hub accepted", T, 'var o = H.okLinkHub(linkHub);\n    return validHub(o) ? o : "";', 'return linkHub.replace(/\\/$/, "");'),
    ("M08 the link hub beats the screen's own hub", T, "if (validHub(own)) return own;", "if (!linkHub && validHub(own)) return own;"),
    ("M09 offered on kid pages", T, " || kidPage()) return;", ") return;"),
    ("M10 button swallowed by the scaled stage", T, 'open.className = "pair-screen"; ', ""),
    ("M11 field not selectable (paste blocked)", T, "-webkit-user-select:text;user-select:text;", ""),
    ("M12 the code stays in the box", T, 'input.value = ""; status.textContent = "";', 'status.textContent = "";'),
    ("M13 wall page does not load the file", "sheet-index.html", '<script src="pair-tile.js', '<script data-off="pair-tile.js'),
    ("M14 the hub is not saved with the key", T, "g.HouseHub.saveLights(hub);", ""),
]


def copy_tree(d):
    for f in glob.glob(os.path.join(ROOT, "*.html")) + [os.path.join(ROOT, n) for n in (T, "house-hub.js", "manifest.webmanifest")]:
        shutil.copyfile(f, os.path.join(d, os.path.basename(f)))
    os.makedirs(os.path.join(d, "scripts", "qa"))
    shutil.copyfile(os.path.join(ROOT, "scripts", "qa", "pairtile1.test.mjs"), os.path.join(d, "scripts", "qa", "pairtile1.test.mjs"))


def run(d):
    env = dict(os.environ, QA_NO_BROWSER="1")
    return subprocess.run([NODE, "--test", os.path.join(d, "scripts", "qa", "pairtile1.test.mjs")], cwd=d, env=env, capture_output=True, timeout=300).returncode


def main():
    bad = 0
    with tempfile.TemporaryDirectory(prefix="pairtile1-m-") as base:
        d = os.path.join(base, "control")
        os.mkdir(d)
        copy_tree(d)
        rc = run(d)
        print("control rc=%d %s" % (rc, "green" if rc == 0 else "NOT GREEN"))
        bad += rc != 0
        for name, f, old, new in MUTANTS:
            d = os.path.join(base, name.split()[0])
            os.mkdir(d)
            copy_tree(d)
            p = os.path.join(d, f)
            s = open(p, encoding="utf-8").read()
            if s.count(old) != 1:
                print("%s: anchor found %d times" % (name, s.count(old)))
                bad += 1
                continue
            open(p, "w", encoding="utf-8").write(s.replace(old, new))
            rc = run(d)
            print("%s: %s" % (name, "RED" if rc != 0 else "SURVIVED"))
            bad += rc == 0
    print("PAIRTILE1-MUTANTS %s %d" % ("PASS" if not bad else "FAIL", len(MUTANTS)))
    return 1 if bad else 0


sys.exit(main())
