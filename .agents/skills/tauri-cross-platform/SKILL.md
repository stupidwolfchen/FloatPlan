---
name: tauri-cross-platform
description: >-
  FloatPlan macOS, Windows, and Linux cross-platform engineering rules for Tauri v2.
  Trigger when editing src-tauri/ window lifecycle, platform paths, subprocesses,
  tauri.conf.json CSP or drag-drop settings, tray/shortcuts/notifications, or CJK IME guards.
---

# Tauri v2 Cross-Platform Rules (macOS / Windows / Linux)

## 1. Rust Window Concurrency & macOS Shell
- **Never build windows synchronously**: All `WebviewWindowBuilder::build()` calls must run in `async fn` (with `spawn_blocking`) or a dedicated thread—never inside a synchronous `#[tauri::command]`, an event callback, or while holding any `Mutex`/`RwLock` (prevents Windows WebView2 deadlocks).
- **macOS `NSPanel` floating behavior**: Keep `.borderless` + `.nonactivatingPanel` + `canJoinAllSpaces | fullScreenAuxiliary`, `hasShadow = false` (shadows rendered by inner glass container). Never call `makeKeyAndOrderFront` during Edge Peek or passive notifications (use `orderFrontRegardless`); only become Key Window when the user explicitly focuses input (e.g., Quick Capture).
- **Top overflow & click-through**: Preserve transparent click-through on alpha=0 regions and screen `visibleFrame` clamping during top-center anchored resizes or edge snapping.

## 2. Platform Wrappers (`src-tauri/src/platform/mod.rs`)
- **Path canonicalization**: Never call `std::fs::canonicalize` directly outside `src-tauri/src/platform/`. Always use `platform::canonicalize_path` or `platform::simplify_path` to strip Windows `\\?\` and `\\?\UNC\` verbatim prefixes.
- **Managed subprocesses**: Never call `Command::new("cmd")` outside `src-tauri/src/platform/`. Configure background commands via `platform::configure_background_command` (`CREATE_NO_WINDOW = 0x0800_0000` on Windows) and open URLs via `platform::open_external_url` to avoid flashing console windows and `&` shell-metacharacter truncation.
- **Writable storage**: Persist all runtime data (SQLite DB, `api.json`, sockets, snapshots) strictly under `app_data_dir()`, never inside the install directory.
- **Linux WebKit/NVIDIA**: Preserve `platform::init_platform_env()` fallback logic.

## 3. WebView Security, CSP & Drag-and-Drop (`src-tauri/tauri.conf.json`)
- **Dual-format CSP**: Always retain both custom-scheme and localhost origins in `app.security.csp`:
  - `ipc:` and `http://ipc.localhost`
  - `asset:` and `http://asset.localhost`
- **HTML5 Drag-and-Drop**: Any window using HTML5 `draggable` / `onDragStart` / `onDrop` (including `main`) must set `"dragDropEnabled": false` so Windows WebView2 does not hijack drag events (or migrate in-page drag to Pointer Events).

## 4. CJK IME Guard (`src/lib/ime.ts`)
- Every Enter-to-submit or Escape-to-close handler must use `useImeGuard()` (passing `imeInputProps` to the input and checking `isImeEvent(e)`).
- `isImeKeyboardEvent` guards against `isComposing`, `key === 'Process'`, `keyCode === 229`, and the 32ms post-`compositionend` WKWebView quirk (`COMPOSITION_END_GUARD_MS`).

## 5. System Integration Parity
- **Tray / Shortcuts / Notifications**: Retain essential menu items on macOS, ensure Windows tray popups do not steal focus, and bind an explicit tray menu on Linux.
- Reference checklists: `.github/pull_request_template.md`, `docs/v0.2-interaction-rewrite-plan.md` (Section 2 & 3.1).

## 6. Mandatory Verification
```bash
bash scripts/check-cross-platform.sh
cargo check --manifest-path src-tauri/Cargo.toml --workspace
cargo test --manifest-path src-tauri/Cargo.toml --workspace
npx tsc --noEmit && npm test && npm run build
```
