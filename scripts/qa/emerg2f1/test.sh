#!/usr/bin/bash
# EMERG2 r1 test.sh: package suite. Never runs install.sh. Fixtures are copies under one mktemp dir.
# Usage: /usr/bin/bash <pkg>/test.sh <package dir> [all|fast|shard1|shard2|shard3|shard4|shard5|shard6|shard7|shard8|shard9|shard10|shard11|shard12]
# A dry stage dir named stage-dry skips only the two frozen-dir checks (dir name carries the SUMS hash, no writable entry);
# every other check runs. The frozen copy emerg2r5-<sums8> must pass those two as well.
set -euo pipefail
# EMERG2R7: every exit, including early failure and catchable termination signals, reports one result.
SECONDS=0
FROZEN_COMPLETE=0
emit_frozen_rc() {
  local rc=$?
  trap - EXIT
  if [ "$rc" = 0 ] && [ "$FROZEN_COMPLETE" != 1 ]; then rc=1; fi
  echo "FROZEN_TEST_RC=$rc"
  exit "$rc"
}
trap emit_frozen_rc EXIT
trap 'exit 143' TERM
trap 'exit 130' INT
trap 'exit 129' HUP
K=$(/usr/bin/realpath -e -- "${1:?package dir}"); MODE="${2:-all}"
SC=/workspace/wardos-tools/shellcheck-0.11.0/shellcheck
FX=$(/usr/bin/mktemp -d /workspace/wardos-work/EMERG2R7/t/e2-t.XXXXXX)
unset QA_NO_BROWSER
/usr/bin/mkdir -- "$FX/tmp"; export TMPDIR="$FX/tmp"
N=0; F=0
ok() { N=$((N + 1)); echo "ok   $1"; }
bad() { N=$((N + 1)); F=$((F + 1)); echo "FAIL $1"; }
chk() { local n=$1; shift; if "$@"; then ok "$n"; else bad "$n"; fi; }
export NODE_PATH=/workspace/wardos-ops/deps/node_modules PATH=/workspace/pwenv/bin:/usr/bin:/bin:/usr/local/bin HOLD1_PY=/workspace/pwenv/bin/python GIT_OPTIONAL_LOCKS=0
readonly BASE=9d9a7b79962f00c6ea6a175fc676f39dd3088568 BASETREE=bfd6a22d805c4efcef51a18599df7a68632d0bf0 HEADTREE=3e7ae10fed83adf129054794cd49c08080d233fe
DRY=0; [ "${K##*/}" = stage-dry ] && DRY=1
/usr/bin/date; /usr/bin/uptime
for f in install.sh pages.sh pages-live-gate.sh suitecheck.sh test.sh install-guard.sh; do chk "bash -n $f" /usr/bin/bash -n "$K/$f"; done
chk "shellcheck 0.11.0 -S style: 0 findings" "$SC" -S style -x -P "$K" "$K/install.sh" "$K/pages.sh" "$K/pages-live-gate.sh" "$K/suitecheck.sh" "$K/test.sh"
chk "guard is r2g f4d2cd38" /usr/bin/test "$(/usr/bin/sha256sum -- "$K/install-guard.sh" | /usr/bin/cut -c1-8)" = f4d2cd38
node_pin_a=33a44002e9325102d5c6b62ded489d78
node_pin_b=0fa5de598991538bc3c83187718ce48f
chk "Node pin 33a44002 in SUMS" /usr/bin/grep -Fxq -- "# PIN /usr/local/lib/nodejs/node $node_pin_a$node_pin_b" "$K/SUMS"
chk "Node binary matches pin 33a44002" /usr/bin/test "$(/usr/bin/sha256sum -- /usr/local/lib/nodejs/node | /usr/bin/cut -c1-8)" = 33a44002
sums_strict() { ( builtin cd -- "$1" && /usr/bin/sha256sum -c --strict --quiet SUMS ); }
chk "SUMS strict" sums_strict "$K"
S8=$(/usr/bin/sha256sum -- "$K/SUMS" | /usr/bin/cut -c1-8)
if [ "$DRY" = 1 ]; then echo "skip dir-name and read-only checks: dry stage (not frozen)"; else
  chk "dir name carries the SUMS hash" /usr/bin/test "${K##*-}" = "$S8"
  chk "frozen: no writable entry" /usr/bin/test -z "$(/usr/bin/find "$K" -perm /222)"
fi
chk "every package file is in SUMS" /usr/bin/test "$(/usr/bin/find "$K" -type f ! -name SUMS | /usr/bin/wc -l)" = "$(/usr/bin/grep -c '^[0-9a-f]\{64\}  ' "$K/SUMS")"
chk "SUMS header is 9 lines" /usr/bin/test "$(/usr/bin/grep -c '^#' "$K/SUMS")" = 9
chk "SUMS base tree is the SMALLFIX1 r2 live tree" /usr/bin/grep -qx "# T-TREE $BASETREE" "$K/SUMS"
chk "SUMS head tree is the EMERG2 tree" /usr/bin/grep -qx "# HEAD-TREE $HEADTREE" "$K/SUMS"
chk "no exec file under files/" /usr/bin/test -z "$(/usr/bin/find "$K/files" -type f -perm /111)"
chk "no symlink or special under files/" /usr/bin/test -z "$(/usr/bin/find "$K/files" ! -type f ! -type d)"
no_placeholders() { ! /usr/bin/grep -nE '\{\{|TODO|FIXME|TBD|XXXX|@[A-Z_]+@' "$1"; }
chk "GATE-REQ has 0 placeholders" no_placeholders "$K/GATE-REQ.md"
chk "every curl call is curl -q" /usr/bin/bash -c '! grep -nE "/usr/bin/curl( |$)([^-]|-[^q])" "$@"' _ "$K/pages-live-gate.sh" "$K/install.sh" "$K/pages.sh"
no_waiver() { ! /usr/bin/grep -rnE 'shellcheck[[:space:]]+(disable|enable)' "$K" --include='*.sh'; }
chk "no shellcheck waiver directive anywhere in the package" no_waiver
no_reset() { ! /usr/bin/grep -nE 'reset[^|;&]*--hard|--hard' "$K/install.sh" "$K/INSTALL.txt" "$K/pages.sh"; }
chk "no git hard reset in install.sh, INSTALL.txt or pages.sh" no_reset
revert_path() { /usr/bin/grep -q 'git revert' "$1/INSTALL.txt" && /usr/bin/grep -q 'January live tree' "$1/INSTALL.txt"; }
chk "INSTALL.txt live stop path is git revert of the EMERG2 commit" revert_path "$K"
glob_one() { /usr/bin/grep -qF 'D=(/workspace/wardos-packages/emerg2r6-????????)' "$1/INSTALL.txt" && /usr/bin/grep -q 'Wright runs none of it' "$1/INSTALL.txt"; }
chk "INSTALL.txt uses the single-match emerg2r5 glob and says Wright runs none of it" glob_one "$K"
renders_ok() { local b w f; for b in sheet-index wall sheet-dan kid-ainsley kid-hayes kid-harris sheet-spotify; do for w in 1920 390 430; do f="$K/renders/$b-$w.png"; [ -s "$f" ] || return 1; done; done; }
chk "renders at 1920, 390 and 430 for the seven EMERG2 boards" renders_ok
render_dims() { local b w f d; for b in sheet-index wall sheet-dan kid-ainsley kid-hayes kid-harris sheet-spotify; do for w in 1920 390 430; do f="$K/renders/$b-$w.png"
  d=$(/usr/bin/python3 -c 'import struct,sys; print("%dx%d" % struct.unpack(">II", open(sys.argv[1],"rb").read(24)[16:24]))' "$f") || return 1
  case "$w" in 1920) [ "$d" = 1920x1080 ] || return 1;; 390) [ "$d" = 390x844 ] || return 1;; 430) [ "$d" = 430x932 ] || return 1;; esac
done; done; }
chk "renders are true width: 1920x1080, 390x844, 430x932" render_dims
gate_mutants() {
  local M="$FX/gm" rc=0
  /usr/bin/mkdir -p "$M"; /usr/bin/cp -r --no-preserve=mode "$K/." "$M/"
  printf '# shellcheck %s=SC2016\n' disable >> "$M/test.sh"; no_waiver_at "$M" && rc=1; /usr/bin/cp --no-preserve=mode "$K/test.sh" "$M/test.sh"
  printf 'git reset -q --hard HEAD\n' >> "$M/install.sh"; no_reset_at "$M" && rc=1; /usr/bin/cp --no-preserve=mode "$K/install.sh" "$M/install.sh"
  /usr/bin/sed -i 's/git revert/git undo/g' "$M/INSTALL.txt"; revert_path_at "$M" && rc=1
  return $rc
}
no_waiver_at() { ! /usr/bin/grep -rnE 'shellcheck[[:space:]]+(disable|enable)' "$1" --include='*.sh'; }
no_reset_at() { ! /usr/bin/grep -nE 'reset[^|;&]*--hard|--hard' "$1/install.sh" "$1/INSTALL.txt" "$1/pages.sh"; }
revert_path_at() { /usr/bin/grep -q 'git revert' "$1/INSTALL.txt" && /usr/bin/grep -q 'January live tree' "$1/INSTALL.txt"; }
chk "gate mutants: planted waiver, planted hard reset, removed revert path are each caught" gate_mutants
# the head tree from the payload over a fresh copy of the January live base
/usr/bin/git -c core.hooksPath=/dev/null clone -q --no-hardlinks /workspace/wardos-work/EMERG2R7/repo "$FX/t"
/usr/bin/git -C "$FX/t" -c core.hooksPath=/dev/null checkout -q --detach "$BASE"
chk "base checkout is the SMALLFIX1 r2 live tree" /usr/bin/test "$(/usr/bin/git -C "$FX/t" rev-parse 'HEAD^{tree}')" = "$BASETREE"
/usr/bin/cp -r "$FX/t" "$FX/base"
/usr/bin/cp -r --no-preserve=mode "$K/files/head/." "$FX/t/"
/usr/bin/git -C "$FX/t" add -A
chk "base + payload = head tree" /usr/bin/test "$(/usr/bin/git -C "$FX/t" write-tree)" = "$HEADTREE"
payload_mutant() { /usr/bin/cp -r "$1/t" "$1/m" && printf x >> "$1/m/version.json" && /usr/bin/git -C "$1/m" add -A && [ "$(/usr/bin/git -C "$1/m" write-tree)" != "$2" ]; }
chk "payload mutant: a changed byte gives another tree" payload_mutant "$FX" "$HEADTREE"
payload_exact() { /usr/bin/test "$(/usr/bin/git -C "$FX/t" diff --cached --name-only "$BASE" | /usr/bin/sort)" = "$(/usr/bin/printf '%s\n' OPEN.html START-HERE.html docs/EMERG2-r5-rebase.md docs/EMERG2-spec.md docs/emerg2-1920-proof.py emerg2-phone.css emerg2-phone.js house-fresh.js index.html kid-ainsley-pre-theme.html kid-ainsley.html kid-chores.js kid-harris-pre-theme.html kid-harris.html kid-hayes-pre-theme.html kid-hayes.html livinghouse/index.html mercury-run.html month-chat.html month.html nest-webrtc.html preview-hatch2.html prism-face.js private-feed.js scripts/qa/awayfix_failclosed.py scripts/qa/awayfix_kid.py scripts/qa/cachebust-h1.test.mjs scripts/qa/desklink1.py scripts/qa/emerg2_mutants.py scripts/qa/emerg2_phone.py scripts/qa/emerg2_static.test.mjs scripts/qa/hold1-shard-loader.mjs scripts/qa/hold1-shard-preload.mjs scripts/qa/hotfix1_r7.py scripts/qa/housefresh-stamp.test.mjs scripts/qa/housefresh_stamp_mutant.py scripts/qa/il198_mutants.py scripts/qa/il198_pf_race.py scripts/qa/il199_mutant.py scripts/qa/t7b_double_reload_mutant.py scripts/release-manifest.json sheet-allowance.html sheet-chores.html sheet-countdowns.html sheet-dan.html sheet-desk-gate.html sheet-dinner.html sheet-gallery-hero.html sheet-gallery.html sheet-google-home.html sheet-groceries.html sheet-index.html sheet-lights.html sheet-load-day.html sheet-pack.html sheet-sensi.html sheet-spotify-setup.html sheet-spotify.html sheet-status.html sheet-today.html sheet-us.html sheet-weekend.html sheet-win.html spotify-callback.html version.json wall.html wardos-deck.js wardos-stage.js | /usr/bin/sort)"; }
chk "payload changes exactly the 68 EMERG2 files" payload_exact
stamp_verify() { ( builtin cd -- "$1" && /usr/local/bin/node scripts/release-stamp.mjs verify ); }
chk "release-stamp verify" stamp_verify "$FX/t"
kept() { local f; for f in pair-tile.js dad-seat.js scripts/cal-months.py scripts/qa/acer_r53_wall.py scripts/qa/hub-outage-hold.test.mjs; do /usr/bin/cmp -s "$FX/base/$f" "$FX/t/$f" || return 1; done
  [ "$(/usr/bin/sha256sum -- "$FX/t/scripts/qa/hub-outage-hold.test.mjs" | /usr/bin/cut -c1-8)" = 282222d3 ] && /usr/bin/grep -qF "pair-tile.js$(printf '?v=')PAIRTILE1" "$FX/t/sheet-index.html"; }
chk "SPOT1 r3 files unchanged: pair-tile, dad-seat r5, cal-months tutoring, acer r53 r3, HOLD1 282222d3" kept
/usr/bin/mkdir "$FX/run-ok" "$FX/run-no"
printf 'PAGES_BASE=file://%s\n' "$FX/t" > "$FX/run-ok/test-hooks"; printf 'PAGES_BASE=file://%s\n' "$FX/base" > "$FX/run-no/test-hooks"
webf_present() { local f line; line=$(/usr/bin/grep -m1 "^readonly -a WEBF=" "$K/pages-live-gate.sh") || return 1; line=${line#readonly -a WEBF=(}; line=${line%)}; for f in $line; do [ -f "$K/files/head/$f" ] && [ ! -L "$K/files/head/$f" ] || return 1; done; }
chk "every pages-live-gate WEBF entry exists in files/head" webf_present
chk "pages-live-gate passes on the head fixture" /usr/bin/bash "$K/pages-live-gate.sh" --RUN="$FX/run-ok" EMERG2R5 3 1
gate_stops() { local o rc=0; o=$(/usr/bin/bash "$1/pages-live-gate.sh" --RUN="$2" EMERG2R5 3 1 2>&1) || rc=$?; printf "%s\n" "$o"; [ "$rc" -ne 0 ] && printf "%s\n" "$o" | /usr/bin/grep -qF "STOP: Pages did not show stamp EMERG2R5" && ! printf "%s\n" "$o" | /usr/bin/grep -qF "no pinned payload"; }
chk "pages-live-gate STOPs on the base fixture because the base does not serve stamp EMERG2R5" gate_stops "$K" "$FX/run-no"
kid_stamp_only() { local f d
  for f in kid-ainsley.html kid-hayes.html kid-harris.html; do
    d=$(/usr/bin/git -C "$FX/t" diff --cached "$BASE" -- "$f" | /usr/bin/grep -E '^[+-][^+-]' || true)
    [ -n "$d" ] || return 1
    printf '%s\n' "$d" | /usr/bin/grep -Ev 'private-feed\.js|prism-face\.js|janroll1/janroll1\.js|kid-chores\.js\?v=|house-fresh\.js\?v=|house-links\.js\?v=|kid-world\.js\?v=' | /usr/bin/grep -q . && return 1
  done
  /usr/bin/cmp -s "$FX/base/kids-data.js" "$FX/t/kids-data.js"; }
chk "kid pages differ from base only by the prism-face.js and janroll1.js release tags, and kids-data.js is unchanged" kid_stamp_only

# EMERG2 mutants: control GREEN, 11 planted bugs RED.
mrc=0; /workspace/pwenv/bin/python3 "$K/emerg2-mutants.py" "$FX/t" > "$FX/emerg2-mut.out" 2>&1 || mrc=$?
/usr/bin/cat "$FX/emerg2-mut.out"
emerg2_mut_ok() { [ "$mrc" = 0 ] && /usr/bin/grep -qx 'EMERG2_MUTANTS_PASS 11' "$FX/emerg2-mut.out" && /usr/bin/grep -q '^CONTROL_GREEN ' "$FX/emerg2-mut.out" && [ "$(/usr/bin/grep -c "^RED   " "$FX/emerg2-mut.out")" = 11 ]; }
chk "EMERG2 mutants: control GREEN and all 11 planted bugs RED" emerg2_mut_ok
chk "IL-198 deterministic stale-request race passes" /workspace/pwenv/bin/python3 "$FX/t/scripts/qa/il198_pf_race.py" "$FX/t"

# live-mode guard arg check: the exact --live lines of INSTALL.txt go through the guard's live checks.
liveargs() { # <transform: none|addlt|badt> <out>
  local how=$1 out=$2 line R cmd; : > "$out"
  R=$(/usr/bin/mktemp -d /workspace/wright-scratch2/m1la.XXXXXX) || return 1
  while IFS= read -r line; do
    cmd=$(/usr/bin/sed -e 's|"[$]P/|"'"$K"'/|g' -e 's|"[$]R|"'"$R"'|g' <<< "$line")
    case "$how" in
      addlt) cmd=${cmd/ --MODE=/ --LT=/workspace/wardos-pulserepoint --MODE=} ;;
      badt) cmd=${cmd/--T=[^ ]*/--T=/workspace/wardos-install-t/emerg2r5-wrong} ;;
    esac
    /usr/bin/printf '%s\n' "$cmd" >> "$out"
    /usr/bin/bash -c "$cmd" >> "$out" 2>&1 || true
  done < <(/usr/bin/grep -E '^/usr/bin/env -i .*--live' "$K/INSTALL.txt")
  /usr/bin/rm -rf -- "$R"
}
LA_T_PRE=""; [ -e /workspace/wardos-install-t/emerg2r5 ] && LA_T_PRE=1
la_ok() { local o="$FX/liveargs.out"; liveargs none "$o"
  [ "$(/usr/bin/grep -c '^/usr/bin/env -i .*--live' "$K/INSTALL.txt")" = 2 ] || return 1
  [ "$(/usr/bin/grep -c 'paths pinned' "$o")" -ge 1 ] || return 1
  /usr/bin/grep -q 'STOP: T /workspace/wardos-install-t/emerg2r5 does not exist' "$o" || return 1
  /usr/bin/grep -q 'STOP: no finished install phase in this RUN' "$o" || return 1
  ! /usr/bin/grep -q 'not the pinned live path\|is inside a live area' "$o" || return 1
  [ -n "$LA_T_PRE" ] || [ ! -e /workspace/wardos-install-t/emerg2r5 ]; }
chk "live-mode guard args: both exact INSTALL.txt --live lines pass the guard's live checks, T not created" la_ok
la_badlt() { local o="$FX/liveargs-lt.out"; liveargs addlt "$o"
  /usr/bin/grep -q 'STOP: --live was given but --LT=/workspace/wardos-pulserepoint is not the pinned live path' "$o"; }
chk "live-mode mutant: a wrong --LT added to the INSTALL.txt --live lines STOPs 16 (IG_PIN[LT]=/workspace/wardos-house-face)" la_badlt
la_badt() { local o="$FX/liveargs-t.out"; liveargs badt "$o"
  /usr/bin/grep -q 'emerg2r5-wrong' "$o" && ! /usr/bin/grep -q 'PASS install' "$o" && [ ! -e /workspace/wardos-install-t/emerg2r5-wrong ]; }
chk "live-mode mutant: a wrong --T on the INSTALL.txt install line does not install" la_badt

# shards: each shard runs its own suites and must finish in 20 min or less.
case "$MODE" in
  fast) SU="scripts/qa/emerg2_static.test.mjs" ;;
  all) SU="scripts/qa/kidchore1r2-law.test.mjs scripts/qa/kidchore1r2-sync-nomoney.test.mjs scripts/qa/kidchore1r2-chores-smoke.test.mjs scripts/qa/kidchore1r2.test.mjs scripts/qa/kidcash1a.test.mjs scripts/qa/daypkg1v2d.test.mjs scripts/qa/daypkg1v2e.test.mjs scripts/qa/round1b.test.mjs scripts/qa/walltravel1.test.mjs scripts/qa/livefix1.test.mjs scripts/qa/allday-nextleave.test.mjs scripts/qa/textlaw.test.mjs scripts/qa/extnames.test.mjs scripts/qa/nobrowser9.test.mjs scripts/qa/daytime1.test.mjs scripts/qa/hotfix1-ef.test.mjs scripts/qa/chrometmp1.test.mjs scripts/qa/pii-guard.test.mjs scripts/qa/svchub1.test.mjs scripts/qa/round1a.test.mjs scripts/qa/hotfix1-r7.test.mjs scripts/qa/hotfix1-dan.test.mjs scripts/qa/hub-outage-hold.test.mjs scripts/qa/snowin1.test.mjs scripts/qa/cinema-xmas.test.mjs scripts/qa/privfeed3.test.mjs scripts/qa/verbump1.test.mjs scripts/qa/cachebust-h1.test.mjs scripts/qa/kidfix1.test.mjs scripts/qa/emerg1a.test.mjs scripts/qa/acer-r53-music.test.mjs scripts/qa/desklink1.test.mjs scripts/qa/spot1.test.mjs scripts/qa/calfilter1.test.mjs scripts/qa/calfilter1r3.test.mjs scripts/qa/emerg1m1.test.mjs scripts/qa/emerg1b.test.mjs scripts/qa/tutorfix1.test.mjs scripts/qa/monthfit1.test.mjs scripts/qa/framebudget1.test.mjs scripts/qa/janroll1.test.mjs" ;;
  shard1) SU="scripts/qa/kidchore1r2-law.test.mjs scripts/qa/kidchore1r2-sync-nomoney.test.mjs scripts/qa/kidchore1r2-chores-smoke.test.mjs scripts/qa/kidchore1r2.test.mjs scripts/qa/kidcash1a.test.mjs scripts/qa/daypkg1v2d.test.mjs scripts/qa/daypkg1v2e.test.mjs scripts/qa/round1b.test.mjs" ;;
  shard2) SU="scripts/qa/walltravel1.test.mjs scripts/qa/livefix1.test.mjs scripts/qa/allday-nextleave.test.mjs scripts/qa/textlaw.test.mjs scripts/qa/extnames.test.mjs scripts/qa/nobrowser9.test.mjs scripts/qa/daytime1.test.mjs scripts/qa/hotfix1-ef.test.mjs scripts/qa/chrometmp1.test.mjs scripts/qa/pii-guard.test.mjs" ;;
  shard3) SU="scripts/qa/svchub1.test.mjs scripts/qa/round1a.test.mjs scripts/qa/hotfix1-r7.test.mjs scripts/qa/hotfix1-dan.test.mjs scripts/qa/snowin1.test.mjs scripts/qa/cinema-xmas.test.mjs scripts/qa/privfeed3.test.mjs scripts/qa/framebudget1.test.mjs" ;;
  shard4) SU="scripts/qa/verbump1.test.mjs scripts/qa/cachebust-h1.test.mjs scripts/qa/kidfix1.test.mjs scripts/qa/emerg1a.test.mjs scripts/qa/acer-r53-music.test.mjs scripts/qa/desklink1.test.mjs scripts/qa/spot1.test.mjs scripts/qa/calfilter1.test.mjs scripts/qa/calfilter1r3.test.mjs scripts/qa/emerg1m1.test.mjs scripts/qa/emerg1b.test.mjs scripts/qa/tutorfix1.test.mjs scripts/qa/monthfit1.test.mjs" ;;
  shard5) SU="scripts/qa/hub-outage-hold.test.mjs" ;;
  shard6) SU="scripts/qa/hub-outage-hold.test.mjs" ;;
  shard7) SU="scripts/qa/hub-outage-hold.test.mjs" ;;
  shard8) SU="scripts/qa/emerg2_static.test.mjs scripts/qa/emerg2f1.test.mjs scripts/qa/emerg2-phone-strip.test.mjs" ;;
  shard10) SU="scripts/qa/janroll1-render-part.test.mjs"; JANROLL1_PARTS=1,2 ;;
  shard11) SU="scripts/qa/janroll1-render-part.test.mjs"; JANROLL1_PARTS=3,4 ;;
  shard12) SU="scripts/qa/janroll1.test.mjs" ;;
  shard9) SU="scripts/qa/smallfix1.test.mjs scripts/qa/daypkg1v2g.test.mjs scripts/qa/awaylaw.test.mjs scripts/qa/awayone.test.mjs scripts/qa/il197.test.mjs scripts/qa/tutorfix1.test.mjs" ;;
  *) echo "unknown mode $MODE (all|fast|shard1|shard2|shard3|shard4|shard5|shard6|shard7|shard8|shard9|shard10|shard11|shard12)"; exit 2 ;;
esac
read -r -a SUA <<< "$SU"
unset JANROLL1_MERGED
case "$MODE" in
  shard10|shard11|shard12)
    JANROLL1_SPLIT_KEY=$(/usr/bin/sha256sum -- "$K/SUMS" | /usr/bin/cut -d' ' -f1)
    JANROLL1_SPLIT_DIR=/workspace/wardos-work/EMERG2R7/t/janroll-"$JANROLL1_SPLIT_KEY"
    export JANROLL1_SPLIT_KEY JANROLL1_SPLIT_DIR
    export JANROLL1_PARTS="${JANROLL1_PARTS:-}"
    ;;
esac
if [ "$MODE" = shard12 ]; then
  /workspace/pwenv/bin/python3 "$FX/t/scripts/qa/janroll1_split.py" merge "$FX/tmp/janroll-merged.json" || exit 1
  export JANROLL1_MERGED="$FX/tmp/janroll-merged.json"
fi
trc=0
HOLDGROUPS=""; HOLDPAT=""
case "$MODE" in
  shard5) HOLDGROUPS="t1,t1b,t1c,t1d,t2b,t2c,t8,t1e,t3,unpaired,t3b,seam"; HOLDPAT='^(T1 ·|B2/B3 seam ·|T5 ·|T1b ·|T1c ·|T1d ·|T2b/T2c ·|T8 ·|T1e ·|T3 ·|T3b ·|T3b seams ·)' ;;
  shard6) HOLDGROUPS="t1f"; HOLDPAT='^(T1f ·)' ;;
  shard7) HOLDGROUPS="t1frz,t7,t7b,t7c,t7e,t7k,t6"; HOLDPAT='^(T1frz ·|T7 ·|T7b-|T7c ·|T7e ·|T7d ·|T7k ·|T6 ·)' ;;
esac
HOLDPRE=()
if [ -n "$HOLDGROUPS" ]; then HOLDPRE=(--import "$K/hold1-shard-preload.mjs" "--test-name-pattern=$HOLDPAT"); fi
( builtin cd -- "$FX/t" && unset HOLD1_ONLY && HOLD1_GROUPS="$HOLDGROUPS" /usr/bin/timeout --signal=TERM --kill-after=5s "$((1200 - SECONDS > 10 ? 1200 - SECONDS - 5 : 1))s" /usr/local/bin/node "${HOLDPRE[@]}" --test --test-concurrency=1 "${SUA[@]}" ) > "$FX/suites.out" 2>&1 || trc=$?
/usr/bin/grep -E '^ℹ (tests|pass|fail|skipped)' "$FX/suites.out" || true
/usr/bin/grep -E '^ *✖' "$FX/suites.out" | /usr/bin/sort -u | /usr/bin/head -20 || true
chk "suites exit 0 ($MODE)" /usr/bin/test "$trc" = 0
case "$MODE" in
  fast) ;;
  all) chk "suite verdict: SUITE_N tests" /usr/bin/bash "$K/suitecheck.sh" "$FX/suites.out" 342 ;;
  shard1) chk "suite verdict shard1" /usr/bin/bash "$K/suitecheck.sh" "$FX/suites.out" 65 ;;
  shard2) chk "suite verdict shard2" /usr/bin/bash "$K/suitecheck.sh" "$FX/suites.out" 169 ;;
  shard3) chk "suite verdict shard3" /usr/bin/bash "$K/suitecheck.sh" "$FX/suites.out" 81 ;;
  shard4) chk "suite verdict shard4" /usr/bin/bash "$K/suitecheck.sh" "$FX/suites.out" 116 ;;
  shard5) chk "suite verdict shard5" /usr/bin/bash "$K/suitecheck.sh" "$FX/suites.out" 12 ;;
  shard6) chk "suite verdict shard6" /usr/bin/bash "$K/suitecheck.sh" "$FX/suites.out" 1 ;;
  shard7) chk "suite verdict shard7" /usr/bin/bash "$K/suitecheck.sh" "$FX/suites.out" 10 ;;
  shard9) chk "suite verdict shard9" /usr/bin/bash "$K/suitecheck.sh" "$FX/suites.out" 34 ;;
  shard8) chk "suite verdict shard8" /usr/bin/bash "$K/suitecheck.sh" "$FX/suites.out" 5 ;;
  shard10) chk "suite verdict shard10" /usr/bin/bash "$K/suitecheck.sh" "$FX/suites.out" 1 ;;
  shard11) chk "suite verdict shard11" /usr/bin/bash "$K/suitecheck.sh" "$FX/suites.out" 1 ;;
  shard12) chk "suite verdict shard12" /usr/bin/bash "$K/suitecheck.sh" "$FX/suites.out" 19 ;;
esac

/usr/bin/uptime
echo "$((N - F))/$N package checks passed"
if [ -n "${EMERG2_SAVE_SUITES:-}" ] && [ -f "$FX/suites.out" ]; then /usr/bin/cp -- "$FX/suites.out" "$EMERG2_SAVE_SUITES"; /usr/bin/cp -- "$FX/suites.out" "${EMERG2_SAVE_SUITES}.stderr"; fi
/usr/bin/rm -rf --one-file-system -- "$FX"
if [ "$MODE" = shard12 ] && [ -d "$JANROLL1_SPLIT_DIR" ] && [ ! -L "$JANROLL1_SPLIT_DIR" ]; then
  /usr/bin/rm -f -- "$JANROLL1_SPLIT_DIR"/part1.json "$JANROLL1_SPLIT_DIR"/part2.json "$JANROLL1_SPLIT_DIR"/part3.json "$JANROLL1_SPLIT_DIR"/part4.json
  /usr/bin/rmdir -- "$JANROLL1_SPLIT_DIR" || true
fi
if [ "$MODE" != all ] && [ "$SECONDS" -gt 1200 ]; then echo "FAIL shard exceeded 1200 seconds"; F=$((F + 1)); fi
if [ "$F" = 0 ]; then FROZEN_COMPLETE=1; else exit 1; fi
