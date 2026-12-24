#!/usr/bin/env python3
"""CALFILTER1 r3 calfilter1r3_mutants.py <tree dir>: mutants for the default-deny wall law and the staged publish gate. Each mutant
edits a copy of the tree and must turn its named test(s) in calfilter1r3.test.mjs RED (0 skips). The unmutated copy must be
green first. Needs TMPDIR set."""
import os, re, shutil, subprocess, sys, tempfile
SRC = os.path.realpath(sys.argv[1]) if len(sys.argv) > 1 else os.path.realpath(os.path.join(os.path.dirname(__file__), "..", ".."))
NODE = "/usr/local/bin/node"
F = "scripts/wall-dan-private-filter.mjs"
SH = "scripts/house-board-calendar-refresh.sh"
CM = "scripts/cal-months.py"
ONE = "scripts/cal-live-oneshot.sh"
T = "scripts/qa/calfilter1r3.test.mjs"
M = [
 ("G1", "default is allow, not deny", F, '  return no("unattributed");', '  return yes("x");', "novel unattributed"),
 ("G2", "Dan-led rows no longer dropped", F, ': no("dan-row");', ': yes("x");', "novel unattributed"),
 ("G3", "shopping / surprise veto off", F, '  if (SHOP_WORDS.test(t)) return no("shopping-or-surprise");\n', "", "novel unattributed"),
 ("G4", "partner drop off", F, '  if (!kid && namesRe("partner").test(t)) return no("partner");\n', "", "novel unattributed"),
 ("G5", "kid-named rows no longer kept", F, 'const tied = kid ? "kid" :', 'const tied = false ? "kid" :', "rows stay"),
 ("G6", "school rows no longer kept", F, 'schoolNamed(t) ? "school"', 'false ? "school"', "rows stay"),
 ("G7", "family rows no longer kept", F, '  if (FAMILY.test(t)) return yes("family");\n', "", "rows stay"),
 ("G9", "household rows no longer kept", F, 'return yes("household");', 'return no("x");', "rows stay"),
 ("G10", "tag ignored", F, "hasWallTag(ev) && !(", "false && !(", "description / HTML"),
 ("G11", "tag mark matched inside a longer word", F, 'const TAG = /(?<![\\p{L}\\p{N}_#-])#wall(?![\\p{L}\\p{N}_-])/iu;', "const TAG = /#wall/iu;", "private property; whole"),
 ("G12", "tag beats travel / medical", F, '  if (hard) return no(hard);\n', "  if (hard && !hasWallTag(ev)) return no(hard);\n", "tag never beats"),
 ("G13", "tag beats money", F, "!(MONEY_WORDS.test(t) || LEGAL_WORDS.test(t)", "!(LEGAL_WORDS.test(t)", "tag never beats"),
 ("G14", "tag beats legal", F, "|| LEGAL_WORDS.test(t) || SECRET_WORDS", "|| SECRET_WORDS", "tag never beats"),
 ("G15", "tag beats partner", F, '|| namesRe("partner").test(t))) return yes("tag");', ')) return yes("tag");', "tag never beats"),
 ("G16", "tag beats surprise", F, "|| SECRET_WORDS.test(t) ", "", "tag never beats"),
 ("T1", "Harris therapy session let through (IL-176)", F, 'if (KID_MEDICAL.test(s)) return "medical";', 'if (KID_MEDICAL.test(s) && !/therapy session/.test(s)) return "medical";', "IL-176"),
 ("R1", "new pickup phrases removed", F, "(RIDE_WORD.test(t) || RIDE_PHRASE.test(t)) &&", "RIDE_WORD.test(t) &&", "r3b D1"),
 ("R2", "surprise / secret removed from the code drop list", F, 'if (SURPRISE_WORDS.test(s)) return "surprise";', 'if (false) return "surprise";', "r3b D2"),
 ("R3", "shellcheck waiver put back", "scripts/house-board-calendar-refresh.sh", "on_exit() {", "# shellcheck " "disable=SC2329\non_exit() {", "r3b D3"),
 ("W1", "withheld row 1 let through", F, '  const hard = classifyEvent({ summary: t, location: ev.location });', '  if (/^Call to confirm pickups/.test(t)) return yes("x");\n  const hard = classifyEvent({ summary: t, location: ev.location });', "withheld row 1"),
 ("W2", "withheld row 2 let through", F, '  const hard = classifyEvent({ summary: t, location: ev.location });', '  if (/^errand run$/.test(t)) return yes("x");\n  const hard = classifyEvent({ summary: t, location: ev.location });', "withheld row 2"),
 ("W3", "withheld row 3 let through", F, '  const hard = classifyEvent({ summary: t, location: ev.location });', '  if (/last full day to book/.test(t)) return yes("x");\n  const hard = classifyEvent({ summary: t, location: ev.location });', "withheld row 3"),
 ("W4", "withheld row 4 let through", F, '  const hard = classifyEvent({ summary: t, location: ev.location });', '  if (/refund cutoff$/.test(t)) return yes("x");\n  const hard = classifyEvent({ summary: t, location: ev.location });', "withheld row 4"),
 ("G18", "default-deny off in the week source filter", F, "        if (!d.allow) { unattributed++; denied.push(title); continue; }\n", "", "clean run"),
 ("G19", "default-deny off in cal-months.py", CM, '    if not _wall[i]["allow"]:\n', '    if False:\n', "clean run"),
 ("G20", "cal-months.py drops tagged Dan rows", CM, ' and not _wall[i]["tag"] and not (', ' and not (', "clean run"),
 ("G26", "private-only dates count as lost", SH, 'ok = {l for l, d in zip(labels, v) if d["allow"]}', 'ok = set(labels)', "only now-private rows"),
 ("G29", "short denied titles scanned (board chrome wedges the gate)", F, "filter((d) => d.length >= 12 && ", "filter((d) => d && ", "gate scan"),
 ("G28", "oneshot bypasses the gate", ONE, 'exec "$ROOT/scripts/house-board-calendar-refresh.sh" "$EVENTS" "$@"',
  'exec node "$ROOT/scripts/cal-from-events.mjs" --events "$EVENTS" --out "$WARDOS_PRIVATE_DIR/cal-live.json" --patch-week "$WARDOS_PRIVATE_DIR/kids-week.json"', "oneshot"),
 ("G22", "denied-title scan off", F, '{ n.denied++; hit = true; }', '{ }', "gate scan"),
 ("G23", "no per-row prune (whole publish held instead)", F, 'if (at.length || c.stats.dropped || c.stats.scrubbed) writeJson(f, out);', '', "injected leak"),
 ("G24", "month failure holds the week feeds", SH, '  [[ -n "$CM" ]] || echo "WARN: monthview1', '  [[ -n "$CM" ]] || reject 5 x\\n  [[ -n "$CM" ]] || echo "WARN: monthview1', "failed month build"),
 ("G25", "month loss guard off", SH, "if lost and (len(lost) >= 5 or len(lost) * 5 >= had):", "if False:", "truncated month pull"),
 ("G27", "no receipt", SH, '    if python3 -B - "$r"', '    if true || python3 -B - "$r"', "cannot be read"),
 ("G30", "strip hit not cleared", F, '    if (key === "boardStrip" && rowHit(v)) {', '    if (false) {', "pruneHits"),
 ("G31", "next-leave hit not cleared", F, 'rowHit(v[k])) { at.push(p + "." + k); r[k] = null; continue; }', 'rowHit(v[k])) { at.push(p + "." + k); r[k] = v[k]; continue; }', "pruneHits"),
 ("G8", "private tradition keep list ignored", F, 'if (!danLed && termHit("keep", t)) return yes("tradition");', 'if (false) return yes("tradition");', "rows stay"),
 ("G21", "gate term / errand scan off", F, '{ n.known++; hit = true; }', '{ }', "gate scan"),
 ("G32", "kids-open-presents rows dropped", F, 'if (!danLed && KIDS_OPEN.test(t)) return yes("family");', '', "kid rows on the next days"),
 ("G33", "D1 errand rule off", "scripts/wall-terms.mjs", '  if (KID_FIRST.test(t)) return false;', '  return false;', "D1"),
 ("G34", "D2 Dad pickup naming school / activity dropped", F, ' || (kidPickupWords(t) && !STORE_NAME.test(t))', '', "D2"),
 ("G35", "D4 free cancellation missed", F, r'|\bfree[\s\-\u2010-\u2015]+cancell?ation\b', '', "D4"),
 ("G36", "private drop list ignored", F, 'if (termHit("drop", s)) return "private";', '', "surprises"),
 ("G37", "missing terms file fails open", F, '  if (strict) return no("strict");\n', '', "strict default-deny"),
 ("G17", "mark not stripped from week titles", F, '        for (const k of ["summary", "title"]) if (typeof e[k] === "string") e[k] = stripWallTag(e[k]);\n', "", "clean run"),
 ("G38", "shadow log writes nothing", F, 'if (!SHADOW_ALLOW.has(d.why)) shadow.push', 'if (false) shadow.push', "shadow allow-list"),
]
def env():
    return {"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": os.environ.get("HOME", "/home/box"), "NODE_PATH": "/workspace/wardos-ops/deps/node_modules",
            "TMPDIR": os.environ["TMPDIR"], "LANG": "C.UTF-8", "PYTHONDONTWRITEBYTECODE": "1"}
def run(root, pattern=None):
    args = [NODE, "--test", "--test-reporter=tap"] + (["--test-name-pattern=" + pattern] if pattern else [])
    r = subprocess.run(args + [os.path.join(root, T)], env=env(), capture_output=True, text=True, timeout=600, cwd=root)
    o = r.stdout
    return (r.returncode, len(re.findall(r"^ok \d+ - (?!.*# SKIP)", o, re.M)), len(re.findall(r"^not ok \d+", o, re.M)), len(re.findall(r"# SKIP", o)))
def copy():
    d = tempfile.mkdtemp(prefix="cf13m-")
    t = os.path.join(d, "t")
    shutil.copytree(SRC, t, symlinks=True, ignore=shutil.ignore_patterns(".git", "__pycache__", "node_modules"))
    subprocess.run(["chmod", "-R", "u+w", t], check=True)
    return d, t
fails = 0
d, t = copy()
rc, ok, bad, skip = run(t)
shutil.rmtree(d)
print(f"BASE rc={rc} ok={ok} not_ok={bad} skip={skip}")
if rc != 0 or bad or skip or not ok: sys.exit("calfilter1r3_mutants: unmutated tree is not green")
for mid, what, f, old, new, pat in M:
    d, t = copy()
    p = os.path.join(t, f)
    s = open(p, encoding="utf-8").read()
    if s.count(old) != 1:
        print(f"{mid} BROKEN anchor count {s.count(old)} :: {what}"); fails += 1; shutil.rmtree(d); continue
    open(p, "w", encoding="utf-8").write(s.replace(old, new))
    rc, ok, bad, skip = run(t, pat)
    red = rc != 0 and bad >= 1 and skip == 0
    print(f"{mid} {'RED' if red else 'SURVIVED'} not_ok={bad} ok={ok} :: {what}")
    fails += 0 if red else 1
    shutil.rmtree(d)
print(f"calfilter1r3 mutants: {len(M) - fails}/{len(M)} RED")
sys.exit(1 if fails else 0)
