---
name: release-demo-promo
description: >-
  FloatPlan release verification, same-commit Web Demo synchronization (docs/index.html),
  real-device visual regression baselines, and promotional documentation style rules.
  Trigger when preparing a release, updating docs/index.html, refreshing tests/visual-baselines/,
  or editing README.md, README.en.md, CHANGELOG.md, or docs/ landing copy.
---

# Release Parity, Web Demo Sync & Promo Copy Rules

## 1. Version & Same-Commit Web Demo Parity (P0)
- **Rule**: Desktop release artifacts and the single-file Web Demo (`docs/index.html`) must ship from the **exact same commit and frontend bundle**—never release only one side.
- Confirm identical version strings across:
  - `package.json`
  - `src-tauri/tauri.conf.json`
  - `src-tauri/Cargo.toml` and `src-tauri/crates/floatplan-core/Cargo.toml`
- Rebuild and verify the Web Demo bundle (enforces CSS + JS bundle parity and landing chrome anti-divergence checks):
  ```bash
  npm test && npm run build && npm run build:demo
  node scripts/sync-web-demo.mjs --check
  ```
- Verify the `vX.Y.Z (commit)` short hash matches between the Desktop Settings footer and `docs/index.html` (`data-build-version` / `data-build-commit`).

## 2. Five-Scene Cross-Engine Parity & Desktop Smoke Checks
Using built-in demo mode (`?demo=1`), verify consistency across macOS (WKWebView), Windows (WebView2), and Chrome (Web Demo) per `docs/RELEASE_CHECKLIST.md`:
1. **Main Panel**: surface hierarchy, border radius, shadows unclipped; top companion pet unclipped.
2. **Focus Capsule**: bottom progress rail, AI squad light array, DND barrier strip consistent.
3. **Companion Pets**: Dewdrop / Cat / Otter silhouettes and motions consistent across engines.
4. **Settings Drawer**: typography scale, nickname field width, `vX.Y.Z (commit)` footer, and desktop-only labels on Web Demo.
5. **Quick Capture Modal**: centered without clipped shadows; `Esc` closes modal first.
- Desktop-only smoke test: edge hide/peek, mouse click-through lock (`Alt+L`), always-on-top, global shortcuts (`Alt+N`, `Alt+M`, `Alt+L`), installer size kept lean (~tens of MB), and Linux AppImage `AppRun.wrapped` permission `0755`.

## 3. Real-Device Visual Regression Baselines (`real-verify.yml`)
- Automated 10-scene captures run on `macos-latest` and `windows-latest` with `--features verify-harness` and compare via `scripts/verify-visual-regression.mjs` (`--threshold 0.1 --max-diff-ratio 0.015`).
- To refresh baselines (see `tests/visual-baselines/README.md`):
  1. Trigger GitHub Actions **Real Desktop Verify (macOS & Windows)** with `update_baselines=true` (or label PR `real-verify`).
  2. Download `real-verify-macos` and `real-verify-windows` artifacts and inspect `visual-regression/updated-baselines/{macos,windows}/`.
  3. Copy approved PNGs into `tests/visual-baselines/{macos,windows}/` and commit on a feature/chore branch.

## 4. Promotional & Documentation Copy Rules
- **Minimalist Emoji rule**: Keep `README.md`, `README.en.md`, `CHANGELOG.md`, and `docs/` landing/promo copy calm, precise, and restrained.
  - Default to **zero decorative Emoji**—never stack Emoji in headings, bullet lists, or marketing callouts.
  - Only allow minimal functional status symbols where strictly necessary.
- Keep `README.md` and `README.en.md` aligned on version links, platform install instructions, screenshots/GIFs, and feature claims.
- **Git & Release hygiene**: Never push directly to `main`; use short branches (`docs/*`, `chore/*`, `feat/*`, `fix/*`) and Conventional Commits; cut `v*` tags only after `ci.yml` passes across `ubuntu-22.04`, `windows-latest`, and `macos-latest`.
