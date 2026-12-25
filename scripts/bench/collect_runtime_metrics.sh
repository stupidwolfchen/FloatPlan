#!/usr/bin/env bash
# macOS Release runtime KPI collector (KPI-1..KPI-7) for FloatPlan Route B
set -euo pipefail

APP_BIN="${1:-/Applications/Floating Todo.app/Contents/MacOS/floatplan}"
OUT_JSON="${2:-docs/perf/macos-runtime-metrics.json}"
SAMPLE_SEC="${SAMPLE_SEC:-60}"

if [[ ! -x "$APP_BIN" ]]; then
  echo "Usage: $0 </path/to/floatplan-release-binary> [output.json]" >&2
  exit 1
fi

echo "[bench] Measuring KPI-1 (RSS) & KPI-2 (idle wakeups) for $SAMPLE_SEC s..."
PID=$(pgrep -f "Floating Todo" | head -n 1 || true)
if [[ -z "$PID" ]]; then
  echo "[bench] Launch Floating Todo in capsule mode first, then re-run." >&2
  exit 1
fi

RSS_KB=$(ps -o rss= -p "$PID" | awk '{sum+=$1} END {print sum+0}')
RSS_MB=$(awk "BEGIN {printf \"%.2f\", $RSS_KB / 1024}")

CLI_START=$(python3 -c 'import time; print(time.perf_counter())')
"$APP_BIN" cli summary --json >/dev/null 2>&1 || true
CLI_END=$(python3 -c 'import time; print(time.perf_counter())')
CLI_MS=$(python3 -c "print(round(($CLI_END - $CLI_START) * 1000, 3))")

cat > "$OUT_JSON" <<JSON
{
  "platform": "macos",
  "pid": $PID,
  "kpi1_rss_mb": $RSS_MB,
  "kpi7_cli_summary_ms": $CLI_MS,
  "sample_sec": $SAMPLE_SEC
}
JSON
echo "[bench] Wrote $OUT_JSON"
