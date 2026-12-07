<div align="center">
  <img src="src-tauri/icons/128x128.png" width="72" alt="FloatPlan" />
  <h1>FloatPlan</h1>
  <p>A lightweight, frosted-glass floating task planner and parallel focus utility for macOS &amp; Windows.</p>

  <p>
    <strong>English</strong> | <a href="README.zh-CN.md">简体中文</a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Tauri-v2-24C8D8?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=111" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-64748B?style=flat-square" alt="macOS & Windows" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-38BDF8?style=flat-square" alt="License: MIT" /></a>
  </p>
</div>

---

## Overview

**FloatPlan** stays discreetly above your workspace with a translucent Slate Mist frosted-glass interface and a local SQLite database. Collapse the main planner into a minimal Focus Capsule while working, track up to 4 parallel focus tasks without losing context, and get gentle floating reminders without cluttering your screen.

## Product Video & Screenshots

- **28s Product Intro Video (1080p MP4)**: [Watch / Download `floatplan-intro.mp4`](docs/assets/floatplan-intro.mp4) — covers target pain points, main panel planning, focus capsule parallel switching, floating reminders, and local SQLite privacy.
  <sub>Source HyperFrames composition lives in [`video/`](video/) and can be re-rendered with <code>hyperframes render video -o docs/assets/floatplan-intro.mp4 -f 30</code>.</sub>

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/screenshot-main-panel.png" alt="Main Panel & Cross-day Capacity" width="320" /><br />
      <sub><strong>Main Panel</strong> · Smart sorting, 4-slot parallel focus &amp; prorated cross-day load</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/screenshot-focus-capsule.png" alt="Focus Capsule & Subtask Drawer" width="440" /><br />
      <sub><strong>Focus Capsule</strong> · Hover toolbar, parallel switcher &amp; interactive subtasks</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/screenshot-reminder-popup.png" alt="Floating Reminder Popup" width="380" /><br />
      <sub><strong>Floating Reminders</strong> · Task deadline alerts &amp; periodic rest popups</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/screenshot-settings.png" alt="Settings & Customization" width="320" /><br />
      <sub><strong>Settings</strong> · Capsule sizes, macOS fullscreen overlay &amp; reminder positions</sub>
    </td>
  </tr>
</table>

## Core Features

| Area | Highlights |
| --- | --- |
| **Main Panel & Focus Capsule** | Resizable translucent main panel; collapse into a 3-tier Focus Capsule (`Compact` / `Standard` / `Large`) with hover actions, instant in-progress task switching, and an interactive subtask drawer. |
| **Parallel Focus & Timer** | Focus on up to **4 tasks simultaneously**, with optional countdown display and 25+5 Pomodoro mode directly inside the capsule. |
| **Smart Planning & Capacity** | Decimal-hour estimates (e.g. `0.5h`), start & due times, prorated cross-day daily capacity load, and smart priority sorting (`P0`–`P3`). |
| **Floating Reminders** | Standalone draggable reminder popup with **5 position presets + custom coordinates**, periodic rest reminders, task start/due alerts, mute/snooze controls, and live preview in Settings. |
| **Desktop-First Controls** | Click-through lock, customizable global shortcuts, quick-capture floating window, optional macOS fullscreen overlay for the capsule & reminders, and local SQLite with JSON/Markdown export & 7-day auto-snapshots. |

## Global Shortcuts

All three global shortcuts can be customized in **Settings**:

| Default Shortcut | Action |
| --- | --- |
| `Alt + Space` | Open Quick Capture floating window |
| `Alt + L` | Toggle click-through lock |
| `Alt + M` | Toggle Main Panel / Focus Capsule |

## Quick Start

### Prerequisites

- **Node.js** 22+
- **Rust** toolchain & **Tauri CLI** (`cargo-tauri` v2)

### Development & Build

```bash
# 1. Install frontend dependencies
npm install

# 2. Start development app
cargo tauri dev

# 3. Run tests (frontend + Rust)
npm test
cargo test --manifest-path src-tauri/Cargo.toml

# 4. Build production bundle
cargo tauri build
```

> Pushing a `v*` tag triggers [`.github/workflows/release.yml`](.github/workflows/release.yml) to build universal macOS (`.dmg` / `.app`) and Windows (`.exe` / `.msi`) draft releases automatically.

## License

Released under the [MIT License](LICENSE).
