#!/usr/bin/env bash
# Standing routine entrypoint: House board calendar refresh (CALFIX + kids-week)
#
# HARDEN 2026-09-28 · CAL-REFRESH must NEVER stomp HEAT/CONSUME HTML/CSS.
# --deploy / --push commit ONLY allowlisted data files. Never call
# house-face-deploy.sh (that full-copies stale board-os → repo and wiped
# heat-v3 / CONSUME1 / house-engage on e77984f).
#
# Usage:
#   Dump dmward23 list_events (today CT → +7d) → JSON file as {"events":[...]} (not a bare array)
#   ./scripts/house-board-calendar-refresh.sh /path/to/events.json [--deploy|--push]
set -euo pipefail
# REPOINTFIX1 · root cause: no python bytecode ever lands in the work tree (__pycache__). Env for every child + -B on every call.
export PYTHONDONTWRITEBYTECODE=1
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# PRIVFEED1 · calendar data is written ONLY to the box-only private folder, served by the house hub with a token.
# Nothing is committed or pushed; --deploy/--push are accepted for old callers and do nothing.
PRIV="${WARDOS_PRIVATE_DIR:-$HOME/.local/share/wardos-private}"; mkdir -p "$PRIV"; chmod 700 "$PRIV"
EVENTS="${1:?events json required (dmward23 list_events dump)}"
shift || true
DEPLOY=0
NOTE="calendar refresh"
MONTHS=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --deploy|--push) DEPLOY=1; shift ;;
    --note) NOTE="${2:?}"; shift 2 ;;
    --months) MONTHS="${2:?--months needs the wide dump path}"; shift 2 ;;   # CALMA1 · wide read-only primary pull (today-35..today+70) for the month view
    *) echo "unknown arg: $1" >&2; exit 2 ;;
  esac
done

TODAY=$(TZ=America/Chicago date +%F)
STAMP=$(TZ=America/Chicago date +%Y%m%d-%H%M)

# Allowlist — ONLY these may be written / committed by calendar refresh.
ALLOW_WRITE=(
  kids-week.json
  data/kids-week.json
  data/cal-live.json
  kids-data.js
  data/calendar-dmward23-dump.json
)

# Protected — NEVER overwrite / stage / restore from board-os snapshots.
PROTECTED=(
  kid-ainsley.html kid-harris.html kid-hayes.html
  kid-ainsley-pre-theme.html kid-harris-pre-theme.html kid-hayes-pre-theme.html
  kid-ioscroll.css
  sheet-allowance.html sheet-chores.html sheet-countdowns.html sheet-dan.html
  sheet-desk-gate.html sheet-dinner.html sheet-gallery-hero.html sheet-gallery.html
  sheet-google-home.html sheet-groceries.html sheet-index.html sheet-lights.html
  sheet-load-day.html sheet-pack.html sheet-sensi.html sheet-status.html
  sheet-today.html sheet-us.html sheet-weekend.html sheet-win.html
  heat-v3.css house-engage.css
  index.html month.html month-chat.html
  data/sensi-live.json data/nest-live.json
)

snapshot_protected() {
  python3 -B - <<'PY'
import hashlib, json, os
root = os.environ["ROOT"]
paths = os.environ["PROTECTED_PATHS"].split("\n")
out = {}
for rel in paths:
    if not rel:
        continue
    p = os.path.join(root, rel)
    if not os.path.isfile(p):
        out[rel] = None
        continue
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    out[rel] = h.hexdigest()
print(json.dumps(out))
PY
}

assert_protected_untouched() {
  local before="$1" after
  after=$(snapshot_protected)
  python3 -B - <<PY
import json, sys
before = json.loads('''$before''')
after = json.loads('''$after''')
bad = []
for k, v in before.items():
    if after.get(k) != v:
        bad.append(k)
if bad:
    print("HARD FAIL: calendar refresh mutated protected HTML/CSS/live JSON:", ", ".join(bad), file=sys.stderr)
    print("HEAT/CONSUME/sensi/nest must never be stomped by cal refresh.", file=sys.stderr)
    sys.exit(7)
print("protect-ok: HTML/CSS/sensi/nest untouched")
PY
}

export ROOT
export PROTECTED_PATHS=$(printf '%s\n' "${PROTECTED[@]}")
BEFORE_HASH=$(snapshot_protected)
# REPOINTFIX1 · cal-months sha before the run; a rewrite without a "monthview1 ok" line is a hard fail (rc 6).
CALM_SHA() { [[ -f "$PRIV/cal-months.json" ]] && sha256sum "$PRIV/cal-months.json" | cut -c1-16 || echo none; }
CALM_BEFORE=$(CALM_SHA); MONTHVIEW_OK=0

# Optional: keep a local (gitignored) dump copy for receipts — never publish
if [[ -f "$EVENTS" ]]; then
  mkdir -p "$ROOT/data"
  cp -f "$EVENTS" "$PRIV/calendar-dump.json" 2>/dev/null || true  # PRIVFEED1 · raw dump stays private
  chmod 600 "$PRIV/calendar-dump.json" 2>/dev/null || true  # R3-HUNK-B · raw dump mode 600 (content untouched; cp -f keeps an old mode)
fi

# 0) PRIVACY1: public Pages never carries therapy/provider names (kid privacy).
#    Scrub summaries in a temp copy; the private dump above stays raw (gitignored).
if [[ -n "${TMPDIR:-}" && "${TMPDIR%/}" != "/tmp" ]]; then TMPD="${TMPDIR%/}/wardos-cal-tmp"; else TMPD="${HOME}/.cache/wardos-tmp"; fi
mkdir -p "$TMPD"; chmod 700 "$TMPD"; find "$TMPD" -maxdepth 1 -type f -name 'cal-scrubbed-*.json' -mmin +30 -delete  # TMPTRAP-CAL1 · honor non-/tmp TMPDIR (r2g read-only HOME); never /tmp; sweeps SIGKILL leftovers
SCRUBBED=$(mktemp "$TMPD/cal-scrubbed-XXXX.json"); chmod 600 "$SCRUBBED"  # TMPTRAP-CAL1 · never /tmp
trap 'rm -f -- "$SCRUBBED"' EXIT; trap 'exit 130' INT TERM HUP  # TMPTRAP-CAL1 · signals route through EXIT so the temp copy goes on every catchable exit
scrub_to() {   # CALMA1 · same scrub for the week dump and the wide month dump
python3 -B - "$1" "$2" "$ROOT/scripts/text-law.json" <<'PRIV'
import json, re, sys
src, dst = sys.argv[1], sys.argv[2]
d = json.load(open(src))
# Scrub terms live OFF the public repo: ~/.config/wardos/privacy-scrub.tsv
# (one "regex<TAB>replacement" per line). Missing file = HARD FAIL (fail closed).
import os
fp = os.path.expanduser("~/.config/wardos/privacy-scrub.tsv")
if not os.path.exists(fp):
  print("HARD FAIL: privacy-scrub.tsv missing — refusing to publish unscrubbed calendar", file=sys.stderr); sys.exit(9)
RULES = []
for line in open(fp):
  line = line.rstrip("\n")
  if not line or line.startswith("#"): continue
  rx, _, rep = line.partition("\t")
  RULES.append((re.compile(rx, re.I), rep))
def walk(o):
  if isinstance(o, dict):
    for k, v in o.items():
      if k in ("summary", "title", "description") and isinstance(v, str):
        for rx, rep in RULES: v = rx.sub(rep, v)
        o[k] = re.sub(r"\s{2,}", " ", v).strip()
      else: walk(v)
  elif isinstance(o, list):
    for x in o: walk(x)
walk(d)
# R3-HUNK-B (CALLIVE-NODOLLAR r3, Alfred 9:46 CT) · the scrub copy is money-clean too: the ONE law (text-law.json rule ids
# money / moneysign, same rules every writer reads); whole amount goes, then any sign; a URL holding a sign is dropped whole;
# skip keys keep their shape and lose only the sign; every key loses the sign. Missing rule = HARD FAIL (fail closed).
LAW = json.load(open(sys.argv[3], encoding="utf-8"))["rules"]
def _rule(i):
  r = next((x for x in LAW if x.get("id") == i), None)
  if r is None or not isinstance(r.get("re"), str):
    print(f"HARD FAIL: text-law.json has no '{i}' rule", file=sys.stderr); sys.exit(9)
  return re.compile(r["re"], re.I if "i" in r.get("flags", "") else 0)
MONEY, SIGN = _rule("money"), _rule("moneysign")
SKIP = re.compile(r"^(id|icdId|href|url|link|htmlLink|sourceCalendar|source|tz|status|kind|tone|cadence|theme|.*Iso|start|end|fetchedAt|refreshedAt|updatedAt|windowStart|windowEnd)$")
URLK = re.compile(r"^(href|url|link|htmlLink|src|icon|image|img|.*Url|.*Href|.*Link)$")
URLV = re.compile(r"^\s*(?:https?:|www\.)\S*\s*$", re.I)   # a value that IS a URL (a URL-led title is text, cleaned)
def nomoney(v):
  v = SIGN.sub("", MONEY.sub("", v)); v = re.sub(r"\(\s+", "(", v); v = re.sub(r"\s+\)", ")", v); v = re.sub(r"\s*\(\)", "", v)
  return re.sub(r"\s{2,}", " ", v).strip()
def money(o, k=None):
  if isinstance(o, dict):
    out = {}
    for kk, v in o.items():
      if isinstance(v, str) and SIGN.search(v) and ((isinstance(kk, str) and URLK.match(kk)) or URLV.match(v)): continue
      out[SIGN.sub("", kk) if isinstance(kk, str) else kk] = money(v, k if isinstance(k, str) and SKIP.match(k) else kk)   # skip shape inherits (end.dateTime)
    return out
  if isinstance(o, list): return [money(v, k) for v in o if not (isinstance(v, str) and SIGN.search(v) and URLV.match(v))]
  if isinstance(o, str) and SIGN.search(o): return SIGN.sub("", o) if isinstance(k, str) and SKIP.match(k) else nomoney(o)
  return o
d = money(d)
json.dump(d, open(dst, "w"))
PRIV
}
scrub_to "$EVENTS" "$SCRUBBED"
EVENTS="$SCRUBBED"

# WALLTRAVEL1 (Dan 12/10 6:10 PM CT) · Dan's own travel and Dan-private medical never reach the wall or a kids' board:
# dropped from the scrubbed source dump before either week builder runs; kids' pack titles lose their flight wording.
node "$ROOT/scripts/wall-dan-private-filter.mjs" --events "$EVENTS" || { echo "HARD FAIL: walltravel1 source filter failed" >&2; exit 4; }

# JESSYNEXT1 · STAGE-THEN-RENAME: both feeds are built in a private 700 stage dir under $TMPD (same filesystem, never served) and checked there.
# Only when every check below passes are they renamed over the live files. Any fail leaves the last-good feeds in place.
[[ -f "$PRIV/kids-week.json" ]] || { echo "HARD FAIL: $PRIV/kids-week.json missing (seed it once from the last good copy)" >&2; exit 4; }
find "$TMPD" -maxdepth 1 -type d -name 'cal-stage-*' -mmin +30 -exec rm -rf -- {} + 2>/dev/null || true
STAGE=$(mktemp -d "$TMPD/cal-stage-XXXX"); chmod 700 "$STAGE"
[[ "$(stat -c %d "$STAGE")" == "$(stat -c %d "$PRIV")" ]] || { echo "HARD FAIL: stage dir not on the private folder's filesystem (rename would not be atomic)" >&2; exit 4; }
MSCR=""; MDROP=""
trap 'rm -f -- "$SCRUBBED" ${MSCR:+"$MSCR"} ${MDROP:+"$MDROP"}; rm -rf -- "$STAGE"' EXIT
cp -p "$PRIV/kids-week.json" "$STAGE/kids-week.json"
KW="$STAGE/kids-week.json"; CL="$STAGE/cal-live.json"

# 1) Full kids-week schedule rewrite (sports/school/appointments/boardStrip queue)
node "$ROOT/scripts/calendar-refresh.mjs" --events "$EVENTS" --week "$KW" --no-mirror

# 2) cal-live.json = House Face Next Up authority (fail-closed client)
node "$ROOT/scripts/cal-from-events.mjs" \
  --events "$EVENTS" \
  --out "$CL"

# PRIVFEED1 · board-os mirror retired

ASOF=$(python3 -B -c "import json;print(json.load(open('$KW'))['asOfIso'])")
CAL_ASOF=$(python3 -B -c "import json;print(json.load(open('$CL'))['asOfIso'])")
CAL_STATUS=$(python3 -B -c "import json;print(json.load(open('$CL')).get('status'))")

if [[ "$ASOF" != "$TODAY" || "$CAL_ASOF" != "$TODAY" ]]; then
  echo "HARD FAIL: asOfIso kids=$ASOF cal=$CAL_ASOF != today CT $TODAY" >&2
  exit 4
fi
if [[ "$CAL_STATUS" != "live" ]]; then
  echo "HARD FAIL: cal-live status=$CAL_STATUS (want live)" >&2
  exit 4
fi

python3 -B - <<PY
import json,sys
from datetime import datetime
from zoneinfo import ZoneInfo
CT=ZoneInfo("America/Chicago")
now=datetime.now(CT)
w=json.load(open("$KW"))
cal=json.load(open("$CL"))
place=(w.get("boardStrip") or {}).get("place") or ""
if "jessy" in place.lower() and w.get("asOfIso","") >= "2026-09-28":
    print("HARD FAIL: boardStrip still shows past Jessy vanity", place, file=sys.stderr)
    sys.exit(4)
nxt=(cal.get("boardStrip") or {}).get("place") or ""
if "jessy" in nxt.lower():
    print("HARD FAIL: cal-live Next Up still Jessy vanity", nxt, file=sys.stderr)
    sys.exit(4)
# Ensure HD leave is somewhere in upcoming or dan.week
blob=json.dumps(cal.get("upcomingLeaves") or [])+json.dumps(w.get("kids",{}).get("dan",{}).get("week") or [])
if "2209" not in blob and "HD" not in blob:
    print("WARN: HD #2209 leave not seen in cal-live/dan.week (ok if deleted)")
print("house-board-calendar-refresh: OK", w["asOfIso"], "next", (cal.get("boardStrip") or {}).get("time"), (cal.get("boardStrip") or {}).get("place"))
PY

# CALMA1 · month view from the wide pull, built in the stage dir and published only if it loses no date that the last-good
# file shows from today to today+56 (inclusive). An empty, invalid or failing month build never fails the week feeds: the
# last-good cal-months.json stays and one "cal-months KEPT last-good" line says why (the 26 h freshness pin then goes red).
CM=""
if [[ -n "$MONTHS" ]]; then
  CMREASON=""
  if ! python3 -B - "$MONTHS" <<'VAL'
import json, sys
try: d = json.load(open(sys.argv[1]))
except Exception: sys.exit(1)
ev = d.get("events", d.get("items")) if isinstance(d, dict) else d
ok = isinstance(ev, list) and any(isinstance(e, dict) and e.get("status") != "cancelled" and isinstance(e.get("summary"), str)
         and e["summary"].strip() and isinstance(e.get("start"), dict) for e in ev)
sys.exit(0 if ok else 1)
VAL
  then CMREASON="wide dump missing, not JSON or empty"
  else
    MSCR=$(mktemp "$TMPD/cal-scrubbed-XXXX.json"); chmod 600 "$MSCR"
    MDROP=$(mktemp "$TMPD/cal-mdrop-XXXX.json"); chmod 600 "$MDROP"
    # CALMA1 r3 (Alfred F2a, Atlas #1/#2): flag rows by id on the RAW pull, before the scrub rewrites them: money in the raw TITLE or
    # LOCATION (the label never carries the description), or a title the co-parent rules rewrite (dropped, never relabelled).
    if ! python3 -B "$ROOT/scripts/cal-months.py" --flag-raw "$MONTHS" "$MDROP"
    then CMREASON="money flag failed"
    elif ! scrub_to "$MONTHS" "$MSCR"; then CMREASON="scrub failed"
    elif ! CAL_DROP_IDS="$MDROP" python3 -B "$ROOT/scripts/cal-months.py" "$STAGE/cal-months.json" "$MSCR"; then CMREASON="cal-months.py failed"
    else
      if GUARD=$(python3 -B - "$STAGE/cal-months.json" "$PRIV/cal-months.json" "$TODAY" <<'GRD'
import json, os, sys, datetime as dt
new_p, old_p, today = sys.argv[1], sys.argv[2], dt.date.fromisoformat(sys.argv[3])
try: new = json.load(open(new_p))
except Exception: print("new file not JSON"); sys.exit(1)
nd = new.get("days") if isinstance(new, dict) else None
if new.get("status") != "live" or not isinstance(nd, dict) or not any((v or {}).get("items") for v in nd.values()):
    print("new file has no rows"); sys.exit(1)
win = [(today + dt.timedelta(days=i)).isoformat() for i in range(57)]
od = {}
if os.path.exists(old_p):
    try: od = (json.load(open(old_p)) or {}).get("days") or {}
    except Exception: od = {}
lost = [k for k in win if ((od.get(k) or {}).get("items")) and not ((nd.get(k) or {}).get("items"))]
had = sum(1 for k in win if (od.get(k) or {}).get("items"))
# CALMA1 r2 (Alfred F3, Atlas 12/5): refuse only a big loss, 5+ dates or 20%+ of last-good's populated dates in the window,
# so a truncated pull still refuses while a real cancel (a trip removed) publishes with a WARN line naming the count.
if lost and (len(lost) >= 5 or len(lost) * 5 >= had):
    print(f"{len(lost)} of {had} date(s) in today..today+56 would go empty"); sys.exit(1)
shown = sum(1 for k in win if (nd.get(k) or {}).get("items"))
print(f"monthview1 ok · {len(nd)} days {new.get('rangeStart')}..{new.get('rangeEnd')} · {shown}/57 dates in today..today+56 have rows · {len(lost)} lost")
if lost: print(f"WARN: monthview1 · {len(lost)} date(s) in today..today+56 went empty (under the 5-date / 20% refuse line)")
GRD
      ); then CM="$STAGE/cal-months.json"; MONTHVIEW_OK=1; echo "$GUARD"
      else CMREASON="lost-date guard: $GUARD"; fi
    fi
  fi
  [[ -n "$CM" ]] || echo "WARN: monthview1 · cal-months KEPT last-good: $CMREASON" >&2   # CALMA1 r2 (Alfred F5): rc stays 0, the WARN: line is the signal
  [[ -n "$CM" ]] || echo "ATLAS-NOTICE: month board held on last-good, not updating: $CMREASON"   # CALMA1 r3f (Alfred r3e #5): a visible stdout line, not only a WARN
fi

# REPOINTFIX1 · fail hard if cal-months.json changed in this run without the monthview1 ok line.
CALM_AFTER=$(CALM_SHA)
if [[ "$CALM_AFTER" != "$CALM_BEFORE" && "$MONTHVIEW_OK" != "1" ]]; then
  echo "HARD FAIL: cal-months.json rewritten ($CALM_BEFORE -> $CALM_AFTER) without a monthview1 ok line" >&2
  exit 6
fi
assert_protected_untouched "$BEFORE_HASH"

# WALLTRAVEL1 · backstop over the staged feeds (every feed, kids-week included), then fail closed if anything still leaks.
# cal-months is filtered HERE only (never at its source): its builder reads "Kids with Dan" and "Atlas: House away" to set
# the per-day withDan flags and houseAwayIso, and a day whose only row was a Dan trip keeps its day entry and flag.
if [[ -z "$CM" && -f "$PRIV/cal-months.json" ]]; then cp -p "$PRIV/cal-months.json" "$STAGE/cal-months.json"; CM_LASTGOOD=1; else CM_LASTGOOD=0; fi
node "$ROOT/scripts/wall-dan-private-filter.mjs" --feeds "$STAGE" || { echo "HARD FAIL: walltravel1 leak left in a staged feed" >&2; exit 4; }
if [[ "$CM_LASTGOOD" == "1" ]] && ! cmp -s "$PRIV/cal-months.json" "$STAGE/cal-months.json"; then CM="$STAGE/cal-months.json"; echo "walltravel1: last-good cal-months scrubbed"; fi

# JESSYNEXT1 · every check passed: publish (same-filesystem renames; kids-week first, cal-live last).
mv -f -- "$KW" "$PRIV/kids-week.json"
mv -f -- "$CL" "$PRIV/cal-live.json"
if [[ -n "$CM" ]]; then chmod 600 "$CM"; mv -f -- "$CM" "$PRIV/cal-months.json"; fi   # CALMA1 · month view last, only after its guard passed

[[ "$DEPLOY" == "1" ]] && echo "--deploy/--push ignored (PRIVFEED1): data stays in $PRIV, served by the hub"
echo "house-board-calendar-refresh: wrote $PRIV/kids-week.json + $PRIV/cal-live.json${CM:+ + $PRIV/cal-months.json} (no git)"
exit 0
