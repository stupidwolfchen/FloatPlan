<div align="center">
  <img src="src-tauri/icons/128x128.png" width="76" alt="Floating Todo (微澜待办)" />
  <h1>Floating Todo · 微澜待办</h1>
  <p><strong>Keep today gently afloat. Turn focus into quiet ripples.</strong></p>
  <p>A lightweight, local-first floating focus &amp; daily task companion for macOS &amp; Windows.<br />Edge-peeking Focus Capsule, plain-language Quick Capture, recurring tasks &amp; Calendar, offline ambient soundscapes, watercolor recap posters, and optional AI integration.</p>

  <p>
    <a href="README.md">简体中文</a> | <strong>English</strong> | <a href="https://stupidwolfchen.github.io/FloatPlan">Live Demo</a> | <a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html">Interactive Diagram</a> | <a href="CHANGELOG.md">Changelog</a>
  </p>

  <p>
    <a href="https://stupidwolfchen.github.io/FloatPlan">
      <img src="https://img.shields.io/badge/Try%20Live%20Demo-Interactive%20Web%20Preview-0EA5E9?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Try Live Demo" />
    </a>
    &nbsp;
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest">
      <img src="https://img.shields.io/badge/Download%20v0.1.7-GitHub%20Releases-10B981?style=for-the-badge&logo=github&logoColor=white" alt="Download Latest" />
    </a>
  </p>

  <p>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest"><img src="https://img.shields.io/github/v/release/stupidwolfchen/FloatPlan?style=flat-square&color=10B981" alt="Latest Release" /></a>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases"><img src="https://img.shields.io/github/downloads/stupidwolfchen/FloatPlan/total?style=flat-square&color=0EA5E9" alt="Downloads" /></a>
    <img src="https://img.shields.io/badge/Platform-macOS%20Universal%20%7C%20Windows%20x64-64748B?style=flat-square" alt="macOS Universal & Windows x64" />
    <img src="https://img.shields.io/badge/Storage-Local%20SQLite-059669?style=flat-square" alt="Local SQLite" />
    <a href="#ai-tool-integration-optional"><img src="https://img.shields.io/badge/AI--Ready-MCP%20%7C%20CLI%20%7C%20REST-6366F1?style=flat-square" alt="AI-Ready: MCP | CLI | REST" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-38BDF8?style=flat-square" alt="License: MIT" /></a>
  </p>

  <br />
  <img src="docs/assets/en/floatplan-workflow-demo.gif" alt="RippleDesk end-to-end feature workflow demo" width="520" />
  <p><sub>Quick Capture → Subtask Ripple → Floating Capsule → Calendar &amp; Watercolor Poster → 4-Tab Settings &amp; Dark Theme</sub></p>
</div>

## Contents

- [Features](#features)
- [macOS Quick Start &amp; Dev Guide](#macos-quick-start--dev-guide)
- [Windows Quick Start &amp; Dev Guide](#windows-quick-start--dev-guide)
- [Upgrade History](#upgrade-history)

---

## Features

### Core Experience

- **Floating Focus Capsule & Edge Peek**: Collapse the panel into a translucent edge-docked capsule that floats cleanly above fullscreen Spaces without stealing focus. When tucked at the edge, it gently peeks on your schedule for a few seconds and slides back.
- **Real-Position 1:1 Previews**: Previewing capsule size, periodic edge peek, or rest/task reminders renders a non-activating, click-through preview right at your capsule's real desktop screen position.
- **Plain-Language Quick Capture (`Alt + Space`)**: Type naturally (`Every Fri 17:00 Sync release log P0 30m`) and watch priority, time, duration, and repeat tags sync live. Uses calm 3-tier labels (*Must-do / Regular / Later*) by default, with optional `P0–P3`.
- **Subtasks, Calendar & Full-Stack Recurrence**: Break tasks into drag-sortable subtasks; set daily, weekday (auto-skipping weekends), or custom weekly schedules that auto-renew on completion and project onto the Calendar view.
- **Offline Ambient Soundscapes & Watercolor Posters**: Built-in local Web Audio rain/stream/forest soundscapes and 1-click Screen-Share DND; export watermark-free **Mobile `3:4`** or **Desktop `16:9`** watercolor recap posters from Journey, and close your day with a calm "Wrap Up Today" summary.
- **Streamlined 4-Tab Settings & Local-First Privacy**: Settings are grouped cleanly into **Look / Capsule / Alerts / General**, with 8 contrast-audited light & dark themes and 5 font presets. Everything stays in local SQLite with 7-day automatic backups — zero account, zero cloud, zero telemetry.

### Global Shortcuts

Customizable in **Settings → General**:

| Default | Action |
| --- | --- |
| `Alt + Space` | Open / hide Quick Capture |
| `Alt + M` | Toggle Main Panel / Focus Capsule |
| `Alt + L` | Toggle click-through lock (opt-in) |

### Architecture & More Clips

> Open the **[Interactive Architecture & User Flow Diagram](https://stupidwolfchen.github.io/FloatPlan/diagram.html)** to explore modules and data flow, or try the **[Live Web Demo](https://stupidwolfchen.github.io/FloatPlan)** right in your browser.

<details>
<summary><strong>Expand: System Architecture &amp; Core User Flow Diagrams</strong></summary>

<br />

<a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html?view=arch">
  <img src="docs/diagrams/arch-light.svg#gh-light-mode-only" alt="RippleDesk System Architecture (Light)" width="100%" />
  <img src="docs/diagrams/arch-dark.svg#gh-dark-mode-only" alt="RippleDesk System Architecture (Dark)" width="100%" />
</a>

<br />

<a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html?view=flow">
  <img src="docs/diagrams/flow-light.svg#gh-light-mode-only" alt="RippleDesk Core User Flow (Light)" width="100%" />
  <img src="docs/diagrams/flow-dark.svg#gh-dark-mode-only" alt="RippleDesk Core User Flow (Dark)" width="100%" />
</a>

</details>

<details>
<summary><strong>Expand: 6 Focused UI Clips (GIFs)</strong></summary>

<br />

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_01_capsule_switch.gif" alt="Focus Capsule with priority tint & smooth collapse" width="240" /><br />
      <sub><strong>01 · Focus Capsule</strong><br />Edge-dock collapse, periodic peek &amp; priority tint</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_02_quick_capture_nlp.gif" alt="Quick Capture live NLP linkage" width="240" /><br />
      <sub><strong>02 · Quick Capture</strong><br />Plain-language input synced with tags live</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_03_subtask_ripple.gif" alt="Subtasks drag reorder and ripple feedback" width="240" /><br />
      <sub><strong>03 · Subtasks &amp; Ripples</strong><br />Drag-to-reorder steps with gentle feedback</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_05_calendar_view.gif" alt="Calendar view cross-day scheduling" width="240" /><br />
      <sub><strong>04 · Calendar &amp; Recurrence</strong><br />Cross-day overview &amp; projected recurring schedule</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_04_trajectory_theme.gif" alt="Trajectory review and dark theme" width="240" /><br />
      <sub><strong>05 · Journey &amp; Watercolor Poster</strong><br />7/30-day rhythm insights &amp; dual-layout share card</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_06_rhythm_and_settings.gif" alt="Today Focus Board and 8 themes" width="240" /><br />
      <sub><strong>06 · Focus Board &amp; 8 Themes</strong><br />Dual-tone swatches, 5 font presets &amp; opacity tuning</sub>
    </td>
  </tr>
</table>

</details>

<details id="ai-tool-integration-optional">
<summary><strong>Expand: AI Tool Integration (MCP / CLI / Local API, Optional)</strong></summary>

<br />

Enable **Settings → General → AI Tool Integration** while RippleDesk is running so Claude Code, Cursor, Claude Desktop, Codex, or local scripts can read capacity and update tasks live in your desktop capsule (all channels talk to the running desktop service; no offline SQLite writes):

- **MCP Server** (`floatplan mcp` — 13 built-in tools; 1-click full-path JSON copy in Settings):
  ```json
  {
    "mcpServers": {
      "floatplan": {
        "command": "floatplan",
        "args": ["mcp"]
      }
    }
  }
  ```
- **CLI** (supports `--json`):
  ```bash
  floatplan cli summary --json
  floatplan cli add "Refactor auth" --subtask "Update parser" --subtask "Run tests" --json
  floatplan cli done <task_id> --json
  ```
- **Local HTTP REST API**: `http://127.0.0.1:21740/api/v1` (ports `21740–21760`, Bearer token in `<app_data_dir>/api.json`).
- **Agent Skill**: Drop [`skills/floatplan/SKILL.md`](skills/floatplan/SKILL.md) into your AI coding assistant.

</details>

---

## macOS Quick Start & Dev Guide

> **Just want to install?** Download `RippleDesk_*_universal.dmg` (Apple Silicon & Intel) from [GitHub Releases](https://github.com/stupidwolfchen/FloatPlan/releases/latest) and drag `RippleDesk.app` to **Applications**. Because this open-source app is unsigned, run `xattr -cr /Applications/RippleDesk.app` in Terminal if Gatekeeper blocks first launch.

### 1. Prerequisites

- **Xcode Command Line Tools**: `xcode-select --install`
- **Node.js 22+**: via `brew install node@22` or `nvm`
- **Rust Toolchain**: `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`
- **Tauri CLI v2**: `cargo install tauri-cli --version "^2"`

### 2. Clone & Run

```bash
git clone https://github.com/stupidwolfchen/FloatPlan.git
cd FloatPlan
npm install
cargo tauri dev     # launch desktop app with hot reload
```

### 3. Test & Build

```bash
npm test                                          # frontend unit tests
cargo test --manifest-path src-tauri/Cargo.toml   # Rust backend tests
cargo tauri build                                 # build .app / .dmg for current arch
cargo tauri build --target universal-apple-darwin # build Universal (Apple Silicon + Intel)
```

- **Local SQLite path**: `~/Library/Application Support/com.floatplan.desktop/floatplan.db`

---

## Windows Quick Start & Dev Guide

> **Just want to install?** Download `RippleDesk_*_x64-setup.exe` or `RippleDesk_*_x64_en-US.msi` from [GitHub Releases](https://github.com/stupidwolfchen/FloatPlan/releases/latest) and run the installer. Click **More info → Run anyway** if SmartScreen prompts.

### 1. Prerequisites

- **Visual Studio C++ Build Tools**: Install [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with **Desktop development with C++**
- **WebView2 Runtime**: Pre-installed on Windows 11; install Microsoft Evergreen WebView2 on Windows 10 if missing
- **Node.js 22+**: Install [Node.js LTS](https://nodejs.org/)
- **Rust Toolchain**: Run [rustup-init.exe](https://rustup.rs/) (MSVC target)
- **Tauri CLI v2**: Run `cargo install tauri-cli --version "^2"` in PowerShell

### 2. Clone & Run

```powershell
git clone https://github.com/stupidwolfchen/FloatPlan.git
cd FloatPlan
npm install
cargo tauri dev     # launch desktop app with hot reload
```

### 3. Test & Build

```powershell
npm test                                        # frontend unit tests
cargo test --manifest-path src-tauri/Cargo.toml # Rust backend tests
cargo tauri build                               # build .exe (NSIS) & .msi installers
```

- **Local SQLite path**: `%APPDATA%\com.floatplan.desktop\floatplan.db`

---

## Upgrade History

> **100% Lossless Upgrades**: Installing a new release over any older version (including legacy `FloatPlan`) automatically preserves your local SQLite database (`com.floatplan.desktop`) and 7-day automatic backups. See [CHANGELOG.md](CHANGELOG.md) for full details.

| Version | Date | Highlights |
| --- | --- | --- |
| **v0.1.6** | 2026-12-14 | Added `daily_focus_logs` for automatic daily focus time reset across rollover hour, bidirectional subtask auto-completion (toggleable in General Settings), collapsible 7-day Upcoming list on the Today panel, Calendar history view (Completed / Unfinished & Abandoned), and full monthly calendar grid with `+1m` shortcut in `TimeRangePicker`; fixed capsule edge-docking lock & drag snap-back to the left edge, share modal copy-image text overlap, and added cross-platform CI governance & release workflow upgrades. |
| **v0.1.5** | 2026-12-13 | Streamlined Settings into 4 functional tabs; unified capsule size, edge-peek, and rest/task reminder previews to appear at the real capsule screen position with strictly non-activating click-through behavior; redesigned watercolor recap posters (`3:4` mobile & `16:9` desktop); fixed hover toolbar wrapping/scrollbars across all 3 sizes, macOS export/backup freezes, IME candidate visibility, and full v0.1.5 audit items. |
| **v0.1.4** | 2026-12-12 | Added interactive onboarding tasks & 30s Quick Guide, full-stack recurring tasks (daily/weekdays/weekly) with Calendar projections, offline ambient soundscapes (rain/stream/forest), 1-click Screen-Share DND, periodic Edge Peek, and "Wrap Up Today" exit ritual; eliminated macOS rapid-expand capsule clipping. |
| **v0.1.3** | 2026-12-11 | Rebranded to **RippleDesk (微澜)**; Apple Bento visual redesign with 8 contrast-audited themes & 5 font presets; added Calendar view, Journey insights & watercolor share posters, priority-tinted capsule accents, live NLP-to-tag sync, and 1-hour Recently Deleted restore. |
| **v0.1.2** | 2026-12-09 | Initial cross-platform release (macOS Universal & Windows x64) with 4-task parallel focus, `Alt + Space` Quick Capture, fullscreen-safe Focus Capsule, local SQLite 7-day backups, and MCP / CLI / Local REST API. |

---

<div align="center">
  <sub>Built with Tauri v2 · Rust · React 19 · TypeScript · Tailwind CSS · <a href="LICENSE">MIT License</a> · <a href="https://github.com/stupidwolfchen/FloatPlan/issues">Report an Issue</a></sub>
</div>
