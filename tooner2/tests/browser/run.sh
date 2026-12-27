#!/bin/bash
# Runs every current browser test (real clicks in headless Chromium) against a running dev server, 2 at a time.
#   cd tooner2 && (npx vite --port 5200 &) ; bash tests/browser/run.sh          (URL=http://host:port/ for another server; LOGS=dir keeps the logs)
# One line per test: exit code, seconds, name. The scripts in stale/ describe older screens and are not run.
cd "$(dirname "$0")/../.." || exit 1
export URL="${URL:-http://localhost:5200/}"; LOGS="${LOGS:-$(mktemp -d)}"; mkdir -p "$LOGS"; export LOGS
one() { n=$(basename "$1" .cjs); s=$(date +%s); timeout 420 node "$1" > "$LOGS/$n.log" 2>&1; c=$?; echo "$c $(( $(date +%s) - s ))s $n"; }
export -f one
ls tests/browser/*.cjs | grep -v "sheet\|shots" | xargs -P 2 -I{} bash -c 'one {}' | tee "$LOGS/summary.txt"
bad=$(awk '$1!=0' "$LOGS/summary.txt" | wc -l); echo "$(wc -l < "$LOGS/summary.txt") tests, $bad failed (logs: $LOGS)"; [ "$bad" = 0 ]
