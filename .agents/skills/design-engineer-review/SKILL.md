---
name: design-engineer-review
description: >-
  Vercel / Linear-grade Design Engineer audit to eliminate "AI template feel" in modified
  FloatPlan UI components and stylesheets. Trigger after UI/style implementation passes
  build checks and before git commit, PR, or refreshing tests/visual-baselines/.
---

# Design Engineer UI Audit (Anti-AI-Template Gate)

Run this audit on **high reasoning tier** against modified frontend files (`git diff --name-only` under `src/` and `docs/index.html`) after functional tests pass and before committing or updating visual baselines.

## 1. Motion, Easing & Interruptibility
- **Easing direction**: Flag any entrance/reveal/mount animation misusing `ease-in` or `linear` instead of decelerating `ease-out` / `--ease-spring-snappy` / `ease-surface-enter` (`cubic-bezier(0.2, 0, 0, 1)`). Reserve `ease-in` / `ease-surface-exit` (`cubic-bezier(0.3, 0, 1, 1)`) strictly for exits.
- **Duration discipline**: Flag sluggish micro-interactions (`> 220ms` for hover/press/toggle, `> 320ms` for modal/drawer transitions) or mismatched enter/exit timing (exits should be faster than enters).
- **Interruptibility & GPU hygiene**: Flag JS-locked transitions, non-cancellable timers, `transition-all`, or layout-thrashing animations (`width`/`height`/`top`/`left` where `transform`/`opacity` suffices). Verify `prefers-reduced-motion` and `:root[data-window-idle="true"]` remain respected.

## 2. Borders, Shadows & Surface Hierarchy (Light & Dark Sync)
- Audit both `data-theme="light"` and `data-theme="dark"` across `celadon`, `mist`, and `neon` presets (`src/styles/tokens.css`, `src/styles/index.css`, `tailwind.config.js`).
- **Flag cheap hard borders**: Replace opaque/high-contrast solid borders or hardcoded Tailwind grays/hexes with semantic surface/hairline tokens (`--border-subtle`, `--border-default`, `--glass-stroke`, `0.5px`/`1px` translucent strokes).
- **Flag excessive neon glow & muddy shadows**: Remove gratuitous colored `box-shadow` halos, oversized blurs, or dark-mode drop shadows that turn muddy; use subtle top-edge `--glass-rim` highlights and calibrated surface elevation steps (`--bg-canvas` → `--bg-surface` → `--bg-surface-elevated`).
- **Keep contrast & translucency crisp**: Ensure text/icon legibility (`--text-primary`/`--text-secondary`) and verify zero re-introduction of heavy `backdrop-filter: blur(...)` over live WebGL.

## 3. First-Paint Visual Anchor & Information Density (Subtraction)
- Identify the single primary focal anchor on the viewport; flag competing CTAs, double-nested cards ("card inside a card"), unnecessary dividers, and decorative status pills/badges that carry no actionable signal.
- Flag generic "AI template" copy (marketing filler, redundant helper subtitles that repeat the title, decorative Emoji in UI chrome). Recommend concrete deletions or tighter single-line replacements.

## 4. Strict Output Format
- **No vague advice or high-level praise.** Scope findings strictly to touched/target UI files.
- Every finding must follow this exact structure:
  1. **文件名 / 选择器**：`path/to/file.tsx#L12-L24` 或 `.selector-name`
  2. **具体问题**：明确指出违反了第 1/2/3 条哪项以及视觉/交互后果
  3. **精确替换代码**：给出可直接应用的最小 diff / 替换代码片段

## 5. Post-Fix Verification
After applying approved polish fixes, re-run:
```bash
npx tsc --noEmit && npm test && npm run build
node scripts/sync-web-demo.mjs --check
```
