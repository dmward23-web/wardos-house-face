#!/usr/bin/env python3
"""EMERG1 mutants: each breaks one fix in a throwaway copy; scripts/qa/emerg1.test.mjs + emerg1b.test.mjs must go RED. No browser."""
import os, shutil, subprocess, sys, tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
M = [
    ("E1", "private-feed.js", "return sd <= today && today <= ed;", "return today <= ed;", "HOLD1 midnight re-cut skipped: later days kept in the held copy"),
    ("B14", "private-feed.js", "if (q.slice(0, 10) === today) { out[q] = x[q];", "if (q.slice(0, 10) >= today) { out[q] = x[q];", "day map keeps later days after the re-cut"),
    ("E2", "emerg1-next.js", '"$1All day"', '"$1" + "12:00 AM"', "12:00 AM painted again"),
    ("E3", "emerg1-next.js", "&& !DADROW.test(e.summary) && !TRAVEL.test(e.summary); });\n  }\n  function houseRows", "; });\n  }\n  function houseRows", "kid rows take Dad and travel"),
    ("E4", "emerg1-next.js", "&& !/\\b(dan|daniel|dad)\\b/i.test(s); }", "; }", "Dad trip opens the Trips link"),
    ("E5", "house-trips-bind.js", "&& !/\\b(dan|daniel|dad)\\b/i.test(it.l)", "", "Trips sheet lists Dad travel"),
    ("E6", "hub-compose.js", "if (skip && rowKidOnly(row)) return;", "", "Dad tile takes a kid row"),
    ("E7", "house-board-strip.js", "if (tItems.length) {", "if (!tItems.length) { html += '<span class=\"lb-day-tchip\">Clear</span>'; } else {", "Clear placeholder row"),
    ("E8", "emerg1-back.js", "if (own(from)) return from;", "if (from) return from;", "open redirect"),
    ("E9", "emerg1-back.js", "return UPS[stored] ? stored : \"\";", "return \"\";", "Dad board forgotten after a kid sheet"),
    ("E10", "kid-chores.js", "oldCount.parentNode.removeChild(oldCount);", "", "stale row tally stays"),
    ("E11", "emerg1.css", "display:none !important}", "display:flex}", "Trips link always shown"),
    ("B1", "house-links.js", '".harbor-strip", mine]', '".harbor-strip", TODAY]', "kid tap opens the Dad board"),
    ("B2", "month.html", "ownerRow(label) || (wallView() && wallDrop(label))) return null;", "ownerRow(label)) return null;", "kid month wall shows everyone"),
    ("B3", "emerg1-wall.js", "return !!NAME[kid] &&", "return true ||", "kid month shows everyone"),
    ("B4", "emerg1-wall.js", "if (ERRAND.test(s) && !KID.test(s)) return true;", "", "errand row on shared month"),
    ("B5", "house-board-strip.js", 'ev.allDay ? "All day" :', 'ev.allDay ? "day" :', "day label back"),
    ("B6", "house-event-display.js", 'return "Pickup";', 'return "School pickup";', "handoff reads school pickup"),
    ("B7", "dad-seat.js", "wardosShow: !!(r && r.wardosShow === true), _hf1: 1", "_hf1: 1", "appointment marker dropped"),
    ("B8", "sheet-dan.html", "position: absolute !important; inset: 0 !important", "position: static !important", "tapped day does not open"),
    ("B9", "sheet-dan.html", ".ds-sec:has(.ds-day.is-open) { overflow: visible !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }", ".ds-sec:has(.ds-day.is-open) { }", "opened day trapped in the glass week strip (440 px)"),
    ("B10", "month.html", 'if (k === "ainsley" && tutorChip(label)) return false; ', "", "Ainsley month drops her Tutoring chip"),
    ("B11", "dad-seat.js", "if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;", "return;", "corner tap on the opened day does not close it"),
    ("B12", "sheet-dan.html", ".ds-day.is-2col { row-gap: 1px !important; padding-top: 6px !important; padding-bottom: 6px !important; gap: 2px !important; }", ".ds-day.is-2col { }", "tight two-column spacing gone, wrapped Saturday rows clip"),
    ("B13", "emerg1-next.js", "getMonths(function (m) {", 'get("data/cal-months.json").then(function (m) {', "hub reads cal-months through the private-feed wrapper (404 revoke loop)"),
    ("B15", "house-event-display.js", 'return out.replace(/\\s*·\\s*\\d{1,2}:\\d{2}\\s*(?:[ap]\\.?m\\.?)?\\s*$/i, "") || out;', 'return out;', "bare clock tail back on titles"),
    ("B16", "emerg1.css", "background:transparent !important;border-color:transparent !important;box-shadow:none !important}", "display:none !important}", "empty ahead mount hidden again (HOLD1 T1 k2.pm)"),
]


def main():
    bad = 0
    with tempfile.TemporaryDirectory() as td:
        work = os.path.join(td, "r")
        shutil.copytree(ROOT, work, ignore=shutil.ignore_patterns(".git", "plates", "art", "assets"))
        for mid, rel, old, new, desc in M:
            p = os.path.join(work, rel)
            src = open(p, encoding="utf-8").read()
            if old not in src:
                print(mid, "NOT APPLIED", desc)
                bad += 1
                continue
            open(p, "w", encoding="utf-8").write(src.replace(old, new) if mid == "E11" else src.replace(old, new, 1))
            r = subprocess.run(["node", "--test", "scripts/qa/emerg1.test.mjs", "scripts/qa/emerg1b.test.mjs"], cwd=work, capture_output=True, text=True, timeout=120)
            open(p, "w", encoding="utf-8").write(src)
            print(mid, "RED" if r.returncode else "SURVIVED", desc)
            bad += 0 if r.returncode else 1
    print("%d/%d RED" % (len(M) - bad, len(M)))
    sys.exit(1 if bad else 0)


main()
