---
name: theme-optics-system
description: >-
  FloatPlan theme token system, system-adaptive light/dark synchronization, Tailwind v3
  configuration, and low-power WebGL capsule shader rules. Trigger when editing
  src/styles/tokens.css, src/styles/index.css, shared/capsule-tokens.json,
  tailwind.config.js, src/lib/appearance.ts, index.html, or src/engine/shaderEngine.ts.
---

# Theme Tokens, Light/Dark Sync & Low-Power Optics

## 1. Fixed Tech Stack & Token Architecture
- **Locked stack**: Tailwind CSS v3 (`tailwind.config.js`, `darkMode: ['selector', '[data-theme="dark"]']`) + native CSS custom properties in `src/styles/tokens.css` bridged to legacy `--fp-*` variables in `src/styles/index.css`. Never upgrade to Tailwind v4 and never hardcode theme colors in React components or Rust.
- **Dual-attribute theme matrix**: Driven by `data-preset` (`celadon` | `mist` | `neon`) × `data-theme` (`light` | `dark`), with matching `color-scheme` and `data-theme-mode`.
  - `celadon` (default) → capsule shader `jade`
  - `mist` → capsule shader `mercury`
  - `neon` → capsule shader `aurora`
- **Single source of truth for capsule optics**: `shared/capsule-tokens.json` defines capsule dimensions (`widths`: `240/280/340`, `height: 42`, `borderRadius: 21`, `progressRailHeight: 2`, `glassBlurPx: 0`, `strokeWidth: 0.5`) and per-preset light/dark colors + P0–P3 priority colors. Both TypeScript and Rust must consume this file so the Settings 1:1 preview and desktop capsule never drift.

## 2. System-Adaptive Light/Dark Synchronization
- Default mode follows OS `prefers-color-scheme`.
- Keep the pre-hydration bootstrap script in `index.html`, the bundled demo page `docs/index.html`, and runtime updates in `src/lib/appearance.ts` strictly aligned on:
  - `localStorage` keys (`fp-preset`, `fp-theme`) with valid-preset fallback to `celadon`
  - `document.documentElement` attributes: `data-preset`, `data-theme`, `data-theme-mode`
  - CSS `color-scheme: light | dark`
- Zero first-paint flash: theme attributes must be applied before first paint in both `index.html` and `docs/index.html`.
- Preserve accessibility media queries in `src/styles/tokens.css`: `prefers-reduced-transparency: reduce`, `prefers-contrast: more`, `prefers-reduced-motion: reduce`, and `:root[data-window-idle="true"]` animation pausing.

## 3. Low-Power WebGL Shader & Companion Pet Red Lines
- **Single RAF scheduler (`src/engine/shaderEngine.ts`)**: Never spawn ad-hoc `requestAnimationFrame` loops inside individual components.
- **Adaptive frame rate & resolution**:
  - Idle/cruise locked at **30fps**; burst to **60fps for 1.5s** on `uSurge` interaction impulses, then drop back to 30fps.
  - Cap capsule shader at `dpr <= 1.25` and footer wave shader at `0.75x` internal resolution.
- **No heavy CSS blur over WebGL**: Do not layer full-screen CSS `backdrop-filter: blur(...)` over live WebGL canvases (`glassBlurPx: 0`, `.fp-glass-hud` uses `backdrop-filter: none`); rely on OS-native vibrancy or clean translucent fills.
- **Auto-sleep & fallback**: Halt rendering immediately when hidden/minimized/`document.hidden` or `data-window-idle="true"`; degrade to static CSS/SVG when `prefers-reduced-motion` or power-saving mode is enabled.
- **Cross-engine visual parity**: Avoid SVG `feTurbulence` filters that diverge across WKWebView, WebView2, and Chrome. Preserve companion pet mood priority (`ai_waiting > focusing > paused > overdue > sleepy > idle`) and keep pets disabled by default.
- Deeper reference: `docs/v0.2-interaction-rewrite-plan.md` (Section 3.2 & 3.3).

## 4. Mandatory Verification
```bash
npx tsc --noEmit
npm test && npm run build
node scripts/sync-web-demo.mjs --check
```
