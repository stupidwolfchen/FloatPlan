# Visual Regression Baselines (`real-verify.yml`)

Per-platform real-device PNG baselines captured from `macos-latest` (WKWebView) and `windows-latest` (WebView2) via `--features verify-harness`:

- `macos/` — 10 deterministic window-cropped scenes captured on macOS hosted runner
- `windows/` — 10 deterministic window-cropped scenes captured on Windows hosted runner
- `web/` — Landing mock-desktop Chromium visual baselines:
  - `landing-ear-desktop-1440x900.png` (1440x900, ear tab + hover quick card + live shortcut HUD)
  - `landing-ear-mobile-390x844.png` (390x844, narrow viewport ear tab + quick card + wrapped shortcut bar)

## Updating Baselines

1. Run the GitHub Actions workflow **Real Desktop Verify (macOS & Windows)** with `update_baselines=true`.
2. Download the `real-verify-macos` and `real-verify-windows` artifacts.
3. Inspect the captured PNGs under `visual-regression/updated-baselines/{macos,windows}/`.
4. Copy approved PNGs into `tests/visual-baselines/{macos,windows}/` and commit them to the repository.
