#!/usr/bin/env python3
"""EMERG3B planted-bug mutants: all 8 fixes have a mutant that must go RED."""
import os, shutil, sys, tempfile
from pathlib import Path
from emerg3a_audit import run_audit

ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parents[2]
TMP_BASE = Path(os.environ.get("TMPDIR", "/workspace/wardos-work/EMERG3/tmp"))
TMP_BASE.mkdir(parents=True, exist_ok=True)

MUTANTS = [
    ("kid-chores-offweek", "kid-chores.js",
     '    var isOffWeek = (act.custody === "known" && !act.onWeek);',
     '    var isOffWeek = (act.custody === "known" && !act.onWeek); if (isOffWeek) { reliftStage(); fireKwReady(); return; }'),
    ("sheet-chores-groups", "kid-chores.js",
     '      var groupsS = [',
     '      if (!sum || !sum.onWeek) return; var groupsS = ['),
    ("dad-green-veil", "sheet-today.html",
     'background:#0b1018 !important;',
     'background:#062018 !important;'),
    ("hayes-stacked-ahead", "kid-chores.css",
     '  display: flex !important;\n  flex-direction: column !important;',
     '  display: grid !important;\n  grid-template-columns: 1fr 1fr 1fr !important;'),
    ("harris-producer-ampm", "scripts/calendar-refresh.mjs",
     '  return it.allDay ? "All day" : fmtTime12(it.start);',
     '  return it.allDay ? "All day" : fmtTime(it.start);'),
    ("chores-header-cue", "kids-data.js",
     '      var cheerHost = cheer.querySelector(".cheer-body") || cheer;',
     '      var cheerHost = cheer;'),
    ("away-banner-grid", "kid-chores.css",
     'position: absolute !important;',
     'position: static !important;'),
    ("back-nav-hijack", "emerg1-back.js",
     '  if (isKidOrDad(me)) { back = ""; from = ""; }',
     '  if (isKidOrDad(me)) { g.addEventListener("click", function(ev){ var h=ev.target&&ev.target.closest&&ev.target.closest("a.wardos-home,[data-kw-home]"); if(h){ev.preventDefault();ev.stopImmediatePropagation();g.location.assign("sheet-chores.html");}}, true); }'),
]

failed_to_go_red = []
for name, rel, find, repl in MUTANTS:
    d = Path(tempfile.mkdtemp(prefix=f"m3b-{name}-", dir=str(TMP_BASE)))
    try:
        top_rel = rel.split("/")[0]
        for item in ROOT.iterdir():
            if item.name == ".git":
                continue
            dst = d / item.name
            if item.name == top_rel:
                if "/" in rel:
                    shutil.copytree(item, dst, symlinks=True)
                    target = d / rel
                    src = target.read_text(encoding="utf8")
                    if find not in src:
                        raise RuntimeError(f"anchor missing for mutant {name}")
                    target.write_text(src.replace(find, repl, 1), encoding="utf8")
                else:
                    src = item.read_text(encoding="utf8")
                    if find not in src:
                        raise RuntimeError(f"anchor missing for mutant {name}")
                    dst.write_text(src.replace(find, repl, 1), encoding="utf8")
            else:
                dst.symlink_to(item)
        fails = run_audit(root_dir=d, out_dir=None, fast=True)
        if not fails:
            print(f"MUTANT_STILL_GREEN: {name}")
            failed_to_go_red.append(name)
        else:
            print(f"MUTANT_RED_OK: {name} ({fails[0]})")
    finally:
        shutil.rmtree(d, ignore_errors=True)

if failed_to_go_red:
    print("FAIL mutants stayed green:", failed_to_go_red)
    sys.exit(1)
print(f"EMERG3B_MUTANTS_RED_OK {len(MUTANTS)}/{len(MUTANTS)}")
