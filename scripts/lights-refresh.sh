#!/usr/bin/env bash
# WardOS House Face · Lights recurring refresh (Sensi/Nest shape)
# PRIVFEED2: Kasa cloud -> PRIVATE lights-live.json (~/.local/share/wardos-private, served via the hub token route).
# No git, no push: the repo is public. Cron: every 15 min. Does NOT touch sensi/nest.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
PRIV="${WARDOS_PRIVATE_DIR:-$HOME/.local/share/wardos-private}"
LOG_DIR="${HOME}/.cache/wardos"
mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/lights-refresh.log"
# LR-FUNCS-BEGIN (hubfw1 T10l/T10l2 source this block only; it defines functions and hsp, nothing runs)
ts() { date '+%Y-%m-%d %H:%M:%S %Z'; }
# HUBFW1 E5r4/E5r5 · one profile switch, the same one hub-supervise.sh uses; HUBSUP_TEST_ROOT alone never selects test
hsp="${HUBSUP_PROFILE:-prod}"
lr_bkdir() { if [ "${hsp:-prod}" = test ]; then [ -n "${HUBSUP_TEST_ROOT:-}" ] || return 1; echo "$HUBSUP_TEST_ROOT/hub-backups"; else echo /workspace/hub-backups; fi; }
lr_src()   { case "$1" in proxy-log) echo "$LOG_DIR/lights-write-proxy.log";; kid-taps) echo "$HOME/.config/wardos/kid-taps.json";; esac; }
# Fallback pre-restart copy (Atlas 08:15 (a), 08:58): same names, -n suffix rule and SHA-LOG line shape as hub-supervise.sh
# prerestart_copy. Subshell with set +euo pipefail; always returns 0, so a copy problem never blocks hp_start. Only the
# unavoidable cases log a skip line; an existing source that fails to copy logs FAILED.
lr_precopy() { (
  set +euo pipefail
  bk="$(lr_bkdir)" || { echo "[$(ts)] pre-restart copy skipped: test-root-unset"; exit 0; }
  stamp=$(date '+%Y-%m-%d-%H%M')
  if ! mkdir -p "$bk" 2>/dev/null || [ ! -w "$bk" ]; then echo "[$(ts)] pre-restart copy skipped: backup-dir"; exit 0; fi
  shalog_ok=1
  for kind in proxy-log kid-taps; do
    src="$(lr_src "$kind")"
    case "$kind" in proxy-log) dst="$bk/proxy-log-$stamp.log";; kid-taps) dst="$bk/kid-taps-$stamp.json";; esac
    if [ ! -f "$src" ]; then echo "[$(ts)] pre-restart copy skipped: $kind"; continue; fi
    n=1; while [ -e "$dst" ] && [ "$n" -lt 100 ]; do dst="${dst%.*}-$n.${dst##*.}"; n=$((n + 1)); done
    if [ -e "$dst" ] || ! cp -p "$src" "$dst" 2>/dev/null; then echo "[$(ts)] pre-restart copy FAILED: $kind"; continue; fi
    line="$stamp ${dst##*/} $(sha256sum "$dst" 2>/dev/null | cut -c1-12) (pre-restart, refresh-fallback)"
    if ! ( printf '%s\n' "$line" >>"$bk/SHA-LOG.md" ) 2>/dev/null; then   # subshell: the failed-open error stays out of the log
      [ "$shalog_ok" = 1 ] && echo "[$(ts)] pre-restart copy skipped: sha-log"; shalog_ok=0
    fi
  done
  exit 0 ) ; return 0; }
# LR-FUNCS-END

{
  echo "[$(ts)] lights-refresh start"

  # Ensure write proxy is up (local)
  if ! curl -sf --max-time 3 "http://127.0.0.1:8788/health" >/dev/null 2>&1; then
    echo "[$(ts)] lights-write-proxy down — restarting on :8788"
    RUN_TREE="$(cat "$HOME/.config/wardos/house-run-tree" 2>/dev/null | tr -d '[:space:]')"
    if [[ -z "$RUN_TREE" || ! -f "$RUN_TREE/scripts/lights-write-proxy.mjs" ]]; then
      echo "[$(ts)] WARN: no pinned run tree in ~/.config/wardos/house-run-tree — lights proxy NOT started (PRIVFEED3)"
    elif [[ -s "$HOME/.config/wardos/lights-proxy.token" ]]; then
      # PRIVFEED3 · pinned run tree; key read from the file by the proxy (never argv/env); no keyless switch can leak in
      # HUBFW1 E5r-E5r5 (law 965d9458) · one proxy start path: hub-supervise.sh --start-lights (pre-restart copy, then
      # start, judged by /health) from the tree checked above. Any non-zero rc falls back to the old hp_start lines,
      # with one WARN line and the fallback pre-restart copy first.
      HS="${WARDOS_HUBSUP:-/workspace/wardos-ops/hub-supervise.sh}"
      hsrc=0
      if [[ -f "$HS" ]]; then
        HUBSUP_PROFILE="$hsp" HUBSUP_RUN_TREE="$RUN_TREE" bash "$HS" --start-lights || hsrc=$?
      else
        hsrc=127
      fi
      if [[ "$hsrc" != 0 ]]; then
        echo "[$(ts)] WARN: hub-supervise --start-lights rc=$hsrc - hp_start fallback (pre-restart, refresh-fallback)"
        lr_precopy || true
      # HUBPIN1 · house-proc.sh: pid file = the node that owns :8788, every token/keyless variable unset
      . "$RUN_TREE/scripts/house-proc.sh"
      NODE_PATH="${WARDOS_NODE_PATH:-$HOME/.cache/wardos-deps/node_modules}" HP_LOG_DIR="$LOG_DIR" \
        hp_start lights-write-proxy 8788 "$RUN_TREE" scripts/lights-write-proxy.mjs --host 127.0.0.1 --port 8788 --token-file "$HOME/.config/wardos/lights-proxy.token"
      sleep 1
      fi
    else
      echo "[$(ts)] WARN: missing lights-proxy.token — cannot restart proxy"
    fi
  fi

  # Named tunnel wardos-hub: the stable hub address stays in ~/.config/wardos/lights-write-proxy.url (box-only).
  [[ -s "$HOME/.config/wardos/lights-write-proxy.url" ]] || echo "[$(ts)] WARN: lights-write-proxy.url missing"
  "$HOME/.local/bin/wardos-hub-tunnel.sh" >/dev/null

  node scripts/lights-fetch.mjs
  STATUS="$(python3 -c "import json,sys;print(json.load(open(sys.argv[1])).get('status',''))" "$PRIV/lights-live.json")"
  echo "[$(ts)] lights-refresh done status=$STATUS (private only, nothing pushed)"
} >>"$LOG" 2>&1
