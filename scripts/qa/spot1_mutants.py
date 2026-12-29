#!/usr/bin/env python3
"""SPOT1 spot1_mutants.py <tree dir>: each mutant edits a scratch copy and must turn scripts/qa/spot1.test.mjs RED.
The unmutated copy must be green first. Exit 0 only when the control is green and every mutant is RED."""
import os, re, shutil, subprocess, sys, tempfile
SRC = os.path.realpath(sys.argv[1]) if len(sys.argv) > 1 else os.path.realpath(os.path.join(os.path.dirname(__file__), "..", ".."))
NODE = "/usr/local/bin/node"
T = "scripts/qa/spot1.test.mjs"
M = [
 ("S1", "unpaired reads offline again", "house-spotify.js", 'if (!k || !b) return Promise.resolve({ ok: false, error: "no_key" });', 'if (!b) return Promise.resolve({ ok: false, error: "offline" }); if (!k) return Promise.resolve({ ok: false, error: "no_key" });'),
 ("S2", "wall stage loses its three columns", "sheet-spotify.css", 'grid-template-areas: "top top top" "stage hub rooms"', 'grid-template-areas: "top" "stage" "rooms"'),
 ("S3", "page scrolls again", "sheet-spotify.css", "html, html body { height: 100%; overflow: hidden; }", "html, html body { height: 100%; }"),
 ("S4", "row keys back under 64px", "sheet-spotify.css", ".spw-ib { width: 64px; height: 64px;", ".spw-ib { width: 40px; height: 40px;"),
 ("S5", "spinning ring back beside the title", "sheet-spotify.css", "spw-title::before { display: none !important; }", "spw-title::before { opacity: 1; }"),
 ("S6", "idle points at a phone layout", "sheet-spotify.js", 'setText("spw-title", "Ready to play")', 'setText("spw-title", "Nothing playing")'),
 ("S7", "speaker chips back on the home card", "house-spotify.css", "#hub-spotify-tile .sp-rooms { display: none !important; }", "#hub-spotify-tile .sp-rooms { display: flex; }"),
 ("S8", "home card title one line", "house-spotify.css", "-webkit-line-clamp: 2 !important", "-webkit-line-clamp: 1 !important"),
 ("S9", "Dad's setup button always shown", "sheet-dan.html", "data-spot-setup hidden>", "data-spot-setup>"),
 ("S10", "Dad's board never asks for setup", "sheet-dan.html", 'S.phase === "need_app" || S.phase === "need_auth"', "false"),
 ("S12", "shell waits behind the old entrance", "sheet-spotify.html", '<body class="spw-entered spw-settled spw-nogl spw-gated">', '<body class="spw-boot">'),
 ("S13", "keyboard rescales the stage again", "sheet-spotify.js", 'window.addEventListener("resize", holdForKeyboard, true);', ''),
 ("S14", "search scrolls the stage", "sheet-spotify-lib.js", "/* SPOT1 · no scrollIntoView: every panel is already on the one screen (scrolling the fixed stage shoved it aside) */", '$("spw-hub").scrollIntoView();'),
 ("S11", "stale stamp on the home page", "sheet-index.html", "house-spotify.css?v=SPOT1", "house-spotify.css?v=SPOTIFY3"),
]
def run(root):
    return subprocess.run([NODE, "--test", "--test-reporter=tap", os.path.join(root, T)], cwd=root, capture_output=True, text=True, timeout=300,
                          env={"PATH": "/usr/bin:/bin", "HOME": os.environ["TMPDIR"], "TMPDIR": os.environ["TMPDIR"], "LANG": "C.UTF-8"})
work = tempfile.mkdtemp(prefix="spot1-mut-")
os.environ.setdefault("TMPDIR", work)
def copy(n):
    d = os.path.join(work, n); shutil.copytree(SRC, d, ignore=shutil.ignore_patterns(".git"), symlinks=True); return d
bad = 0
c = copy("control")
r = run(c)
print("control", "GREEN" if r.returncode == 0 else "NOT GREEN"); bad += r.returncode != 0
shutil.rmtree(c)
for mid, what, f, old, new in M:
    d = copy(mid); p = os.path.join(d, f); s = open(p).read()
    if s.count(old) != 1:
        print(mid, "BROKEN anchor", s.count(old), what); bad += 1
    else:
        open(p, "w").write(s.replace(old, new)); r = run(d)
        red = r.returncode != 0 and re.search(r"^not ok ", r.stdout, re.M)
        print(mid, "RED" if red else "SURVIVED", what); bad += not red
    shutil.rmtree(d)
shutil.rmtree(work)
print("mutants", len(M), "bad", bad)
sys.exit(1 if bad else 0)
