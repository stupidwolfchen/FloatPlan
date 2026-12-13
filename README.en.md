<div align="center">
  <img src="src-tauri/icons/128x128.png" width="76" alt="RippleDesk (微澜)" />
  <h1>RippleDesk · 微澜</h1>
  <p><strong>Keep today gently afloat. Turn focus into quiet ripples.</strong></p>
  <p>A calm, local-first floating daily focus companion for macOS &amp; Windows.<br />Edge-peeking Focus Capsule, offline ambient soundscapes, recurring tasks, 8 eye-friendly themes, and optional MCP / CLI / Local API integration.</p>

  <p>
    <a href="README.md">简体中文</a> | <strong>English</strong> | <a href="https://stupidwolfchen.github.io/FloatPlan">Live Demo</a> | <a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html">Interactive Diagram</a> | <a href="CHANGELOG.md">Changelog</a>
  </p>

  <p>
    <a href="https://stupidwolfchen.github.io/FloatPlan">
      <img src="https://img.shields.io/badge/Try%20Live%20Demo-Interactive%20Web%20Preview-0EA5E9?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Try Live Demo" />
    </a>
    &nbsp;
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest">
      <img src="https://img.shields.io/badge/Download%20v0.1.5-GitHub%20Releases-10B981?style=for-the-badge&logo=github&logoColor=white" alt="Download Latest" />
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
</div>

## What's New in v0.1.5 · Why Upgrade Now

> Upgrading from `v0.1.4` or earlier (including legacy `FloatPlan`) is **100% lossless** — the local SQLite database (`com.floatplan.desktop`) and 7-day automatic backups carry over seamlessly.

| Area | v0.1.5 Upgrade Highlights |
| --- | --- |
| **Dual-Layout Watercolor Posters** | Redesigned Trajectory share posters in editorial watercolor style with **Mobile `3:4` (`900×1200`)** and **Desktop `16:9` (`1600×900`)** layouts and clean watermark-free exports. |
| **Real-Position Capsule Previews** | Previewing **Capsule Size** or **Periodic Edge Peek** in Settings now renders a live 1:1 floating preview right at your capsule's real desktop screen position. |
| **Fluid Motion & Cleaner Tray** | Smoother panel ↔ capsule exit transitions, idle view prefetching, unified modal exits, dynamic single-action system tray menu with native DND checkmark, and a 5s first-collapse hint. |
| **Capsule Interaction Polish** | Locked 3-tier capsule widths (`240 / 280 / 340`) with click/double-click debounce, 3-layer hover toolbar auto-dismiss (blur, drag, watchdog), and scroll-safe multi-subtask entry. |
| **macOS Stability & IME Fix** | Converted file dialogs and blocking commands to async `spawn_blocking` + Base64 transfer to eliminate macOS PNG export/backup freezes; restored macOS IME candidate visibility. |

## Architecture & Core User Flow

> **Explore interactively**: Open the **[Interactive Architecture & User Flow Diagram](https://stupidwolfchen.github.io/FloatPlan/diagram.html)** to filter layers, highlight node connections, and export light/dark vector SVGs — or try the **[Live Web Demo](https://stupidwolfchen.github.io/FloatPlan)**.

### 1. System Architecture

<a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html?view=arch">
  <img src="docs/diagrams/arch-light.svg#gh-light-mode-only" alt="RippleDesk System Architecture (Light)" width="100%" />
  <img src="docs/diagrams/arch-dark.svg#gh-dark-mode-only" alt="RippleDesk System Architecture (Dark)" width="100%" />
</a>

### 2. Core User Flow

<a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html?view=flow">
  <img src="docs/diagrams/flow-light.svg#gh-light-mode-only" alt="RippleDesk Core User Flow (Light)" width="100%" />
  <img src="docs/diagrams/flow-dark.svg#gh-dark-mode-only" alt="RippleDesk Core User Flow (Dark)" width="100%" />
</a>

<details>
<summary><strong>Expand: Watch Recorded UI Clips (6 GIFs)</strong></summary>

<br />

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_01_capsule_switch.gif" alt="Focus Capsule with priority tint & smooth collapse" width="240" /><br />
      <sub><strong>01 · Focus Capsule</strong><br />Edge-dock collapse, periodic peek &amp; priority tint</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_02_quick_capture_nlp.gif" alt="Quick Capture live NLP linkage" width="240" /><br />
      <sub><strong>02 · Quick Capture</strong><br />Plain-language input synced with priority, time &amp; recurrence</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_03_subtask_ripple.gif" alt="Subtasks drag reorder and ripple feedback" width="240" /><br />
      <sub><strong>03 · Subtasks &amp; Ripples</strong><br />Drag-to-reorder steps with gentle completion feedback</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_05_calendar_view.gif" alt="Calendar view cross-day scheduling" width="240" /><br />
      <sub><strong>04 · Calendar &amp; Recurrence</strong><br />Cross-day overview &amp; projected recurring schedule</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_04_trajectory_theme.gif" alt="Trajectory review and dark theme" width="240" /><br />
      <sub><strong>05 · Trajectory &amp; Privacy Poster</strong><br />7/30-day rhythm insights &amp; 3:4 shareable poster</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_06_rhythm_and_settings.gif" alt="Today Focus Board and 8 themes" width="240" /><br />
      <sub><strong>06 · Focus Board &amp; 8 Themes</strong><br />Dual-tone swatches, 5 font presets &amp; opacity tuning</sub>
    </td>
  </tr>
</table>

</details>

## Highlights

- **Focus Capsule & Edge Peek** — Collapse into a translucent edge-docked capsule that floats above macOS fullscreen Spaces without stealing focus. Gently peeks every 15 minutes (configurable with live 1:1 real-position desktop preview) to keep your active task in sight.
- **Instant Quick Capture (`Alt + Space`)** — Type naturally and watch priority, time, and recurrence chips sync live. Calm 3-tier labels (*Must-do / Regular / Later*) by default, with optional `P0–P3` mode.
- **Full-Stack Recurrence & Calendar Projection** — Set daily, workday (auto-skipping weekends), or weekly reminders with custom weekdays and `HH:mm` times; completing a task auto-schedules the next cycle and projects future occurrences on Calendar.
- **Offline Ambient Soundscapes & Warm Exit Ritual** — Built-in Web Audio rain/stream/forest white noise, 1-click Screen-Share DND, privacy-masked mobile 3:4 & desktop 16:9 watercolor Trajectory posters, and a calm "Wrap Up Today" exit summary.
- **8 Eye-Friendly Themes & 100% Local-First** — 4 light + 4 dark contrast-audited themes, 5 font presets, Auto/EN/中文 UI, and local SQLite with 7-day automatic backups. Zero account, zero cloud, zero telemetry.

## Download & Install

Grab the latest build from **[GitHub Releases](https://github.com/stupidwolfchen/FloatPlan/releases/latest)**:

- **macOS (Universal — Apple Silicon & Intel)**: Download `RippleDesk_*_universal.dmg` and drag `RippleDesk.app` to **Applications**.
- **Windows (x64)**: Download `RippleDesk_*_x64-setup.exe` or `RippleDesk_*_x64_en-US.msi` and run the installer.

> **First-Launch & Upgrade Tip**:
> - **macOS**: Because this open-source app is unsigned, run `xattr -cr /Applications/RippleDesk.app` in Terminal if Gatekeeper blocks first launch (or allow it in *System Settings → Privacy & Security*).
> - **Windows**: Click **More info → Run anyway** if SmartScreen prompts.
> - **Seamless Upgrade**: The app identifier (`com.floatplan.desktop`) and local SQLite path remain unchanged — your existing tasks, focus history, and backups carry over automatically.

## Global Shortcuts

Customizable in **Settings → Keys**:

| Default | Action |
| --- | --- |
| `Alt + Space` | Open / hide Quick Capture |
| `Alt + M` | Toggle Main Panel / Focus Capsule |
| `Alt + L` | Toggle click-through lock (opt-in) |

## AI Tool Integration (Optional)

RippleDesk ships with a local **MCP Server**, **CLI**, and **HTTP REST API** so AI coding assistants (Claude Code, Cursor, Claude Desktop, Codex) or scripts can check daily capacity and update tasks live in your desktop capsule.

<details>
<summary><strong>Expand MCP / CLI / Local API setup</strong></summary>

Enable **Settings → General → AI Tool Integration** while RippleDesk is running (all channels communicate with the running desktop service; no offline SQLite writes).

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
- **CLI** (all commands support `--json`):
  ```bash
  floatplan cli summary --json
  floatplan cli add "Refactor auth" --subtask "Update parser" --subtask "Run tests" --json
  floatplan cli done <task_id> --json
  ```
- **Local HTTP REST API**: `http://127.0.0.1:21740/api/v1` (ports `21740–21760`, Bearer token in `<app_data_dir>/api.json`).
- **Agent Skill**: Drop [`skills/floatplan/SKILL.md`](skills/floatplan/SKILL.md) into your AI coding assistant for capacity-aware planning.

</details>

## Development & License

Built with **Tauri v2**, **Rust**, **React 19**, **TypeScript**, and **Tailwind CSS** (requires Node.js 22+, Rust, and `cargo-tauri` v2).

```bash
npm install
cargo tauri dev     # run in dev mode
npm test            # frontend tests (Rust: cargo test --manifest-path src-tauri/Cargo.toml)
cargo tauri build   # production bundle
```

- **Local DB**: macOS `~/Library/Application Support/com.floatplan.desktop/floatplan.db` · Windows `%APPDATA%\com.floatplan.desktop\floatplan.db`
- **Links**: [Live Demo](https://stupidwolfchen.github.io/FloatPlan) · [Interactive Diagram](https://stupidwolfchen.github.io/FloatPlan/diagram.html) · [Changelog](CHANGELOG.md) · [Issues](https://github.com/stupidwolfchen/FloatPlan/issues) · [MIT License](LICENSE)
