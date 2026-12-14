#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(git rev-parse --show-toplevel)"
cd "$ROOT_DIR"

errors=0

echo "[check] 1. Checking for direct std::fs::canonicalize outside platform/..."
if grep -rn "std::fs::canonicalize\|fs::canonicalize" src-tauri/src/ --exclude-dir=platform; then
  echo "::error::Direct fs::canonicalize found outside src-tauri/src/platform/. Use platform::canonicalize_path instead."
  errors=$((errors + 1))
fi

echo "[check] 2. Checking for raw cmd /C start on Windows..."
if grep -rn 'Command::new("cmd")' src-tauri/src/ --exclude-dir=platform; then
  echo "::error::Raw cmd invocation found outside src-tauri/src/platform/. Use platform::open_external_url or platform helpers."
  errors=$((errors + 1))
fi

echo "[check] 3. Checking tauri.conf.json for dual-format CSP and dragDropEnabled..."
python3 - << 'PY'
import json, sys
with open("src-tauri/tauri.conf.json", "r", encoding="utf-8") as f:
    cfg = json.load(f)

csp = cfg.get("app", {}).get("security", {}).get("csp") or ""
for token in ("ipc:", "http://ipc.localhost", "asset:", "http://asset.localhost"):
    if token not in csp:
        print(f"::error::tauri.conf.json CSP missing cross-platform token: {token}", file=sys.stderr)
        sys.exit(1)

main_win = next((w for w in cfg.get("app", {}).get("windows", []) if w.get("label") == "main"), {})
if main_win.get("dragDropEnabled") is not False:
    print("::error::main window in tauri.conf.json must set dragDropEnabled: false for HTML5 DnD on Windows", file=sys.stderr)
    sys.exit(1)
PY

if [ "$errors" -ne 0 ]; then
  exit 1
fi

echo "[check] All cross-platform static governance checks passed."
