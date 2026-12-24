#!/usr/bin/env bash
# CAL-LIVE one-shot: events dump → cal-live + kids-week patch in the box-only private folder (PRIVFEED1).
# Nothing is committed or pushed: the house hub serves the private folder with a token. --push is a no-op.
# Atlas standing / on-arrival path (see CAL-LIVE.md + /workspace/cal-refresh-wire.md)
#
# Usage:
#   ./scripts/cal-live-oneshot.sh /path/to/events-dump.json [--push]
#   ./scripts/cal-live-oneshot.sh /path/to/events-dump.json --push --note "CAL-live · auto"
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# CALFILTER1 r3 · this path used to write cal-live + kids-week straight into the private folder, past the privacy filter and
# the publish gate. It now hands the dump to the one gated refresh entrypoint (same law, same staged swap).
EVENTS="${1:?events json required (dmward23 MCP list_events dump)}"
shift || true
exec "$ROOT/scripts/house-board-calendar-refresh.sh" "$EVENTS" "$@"
