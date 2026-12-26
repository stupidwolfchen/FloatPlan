---
name: route-b-perf-architecture
description: >-
  FloatPlan Route B hybrid architecture (Native Resident Capsule + On-Demand WebView Panel),
  floatplan-core SQLite WAL/HotStore engine, Raw Binary IPC, UDS/Named Pipe CLI/MCP routing,
  and performance benchmarks. Trigger when editing src-tauri/crates/floatplan-core/,
  src-tauri/src/db.rs, capsule_host.rs, api_server.rs, cli.rs, mcp_server.rs, or scripts/bench/.
---

# Route B Performance Architecture & Core Invariants

## 1. Dual-Plane Architecture & WebView Lifecycle
- **Resident Native Plane (0 WebView)**: Rust core holds the single source of truth (`HotStore` + SQLite WAL), focus/lock-screen/quiet-range scheduler, native capsule host (`CapsuleHost`), and local IPC (UDS/Named Pipe + HTTP + MCP + CLI).
- **Ephemeral WebView Plane**: Main panel / calendar / trajectory / settings reuse React 19 + TS and follow the explicit state machine: `Destroyed -> Spawning -> Visible -> HiddenWarm (180s idle TTL) -> Destroyed`.
  - Suspend idle teardown while editing, importing/exporting, or previewing settings.
  - On Windows destroy, explicitly clear listeners/handles so `msedgewebview2.exe` exits cleanly.
- **Feature flag & circuit breaker**: Gate native capsule behind `FLOATPLAN_CAPSULE_ENGINE=native|webview`; any graphics/native init failure must silently fall back to `WebViewCapsuleHost`.
- **Web Demo isolation**: Desktop native sinks (audio, poster rendering, binary IPC) must stay isolated behind `src/lib/api.ts` so `npm run build:demo` retains browser fallbacks.

## 2. Storage, CQRS HotStore & Event-Driven Scheduler
- **Mandatory SQLite PRAGMAs** (enforce in connection factory):
  - `journal_mode = WAL`, `synchronous = NORMAL`, `foreign_keys = ON`, `temp_store = MEMORY`, `mmap_size = 67108864`, `cache_size = -16384`, `busy_timeout = 5000`.
- **Read/write separation & query hygiene**: Single writer + read pool; use `prepare_cached(...)` for hot SQL; verify covering indexes with `EXPLAIN QUERY PLAN` (zero unintended `SCAN TABLE`). Schema migrations must be forward-compatible and idempotent.
- **Write-Through CQRS (`HotStore`)**: Commit SQLite transaction first, then atomically update `HotStore` and increment monotonic `state_rev: u64` (never pollute memory on failed writes). Hydrate newly spawned WebViews via one `get_panel_bootstrap(since_rev)` call.
- **Zero-polling scheduler**: Derive elapsed focus time from discrete intervals `(started_at_ms, ended_at_ms)` + active start timestamp—zero per-second DB writes or 1Hz push loops. Coalesce `quietRanges`, periodic reminders, edge peeks, and midnight rollovers into one Next-Event min-heap timer.

## 3. Zero-Base64 IPC & Local Control Channels
- **Raw Binary IPC**: Never encode/decode posters or backups via Base64 over IPC. Use `tauri::ipc::Response::new(Vec<u8>)` ↔ `ArrayBuffer`, or handle dialogs/file writes/clipboard directly in Rust.
- **UDS / Named Pipe + WAL fallback**:
  - macOS UDS: `<app_data_dir>/floatplan.sock` (`0600`); Windows Named Pipe: `\\.\pipe\floatplan-ipc-<user_sid_hash>` (4-byte BE length prefix + UTF-8 JSON).
  - `floatplan cli` and `floatplan mcp` connect via Socket/Pipe first and fall back to local SQLite WAL (`BEGIN IMMEDIATE` + retry) when the desktop app is offline.
  - Preserve full backward compatibility with `http://127.0.0.1:21740-21760/api/v1` + `api.json` Bearer Token and all 13 MCP tools.
- **AI tool detection**: Never scan 11 local AI tools on startup; probe asynchronously only when opening MCP settings with a 60s cache.

## 4. North-Star KPIs & Reference Docs
- KPI targets: idle RSS `< 12 MB` (macOS) / `< 15 MB` (Windows); `< 0.2 idle_wakeups/s`; cold TTFP `< 40 ms`; panel↔capsule switch `< 16 ms`; 10k-task query P99 `< 1 ms`; poster export `< 60 ms`; CLI/MCP P99 `< 3 ms`.
- Deep specs & ticket details: `docs/ROUTE_B_EXECUTION_PLAN.md` and `docs/perf/repo-map.md`.
- Benchmarks & seeders: `scripts/bench/seed_db.py`, `scripts/bench/collect_runtime_metrics.{sh,ps1}`.

## 5. Mandatory Verification
```bash
cargo check --manifest-path src-tauri/Cargo.toml --workspace
cargo test --manifest-path src-tauri/Cargo.toml --workspace
npx tsc --noEmit && npm test && npm run build
bash scripts/check-cross-platform.sh && node scripts/sync-web-demo.mjs --check
```
