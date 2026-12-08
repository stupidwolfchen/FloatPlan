<div align="center">
  <img src="src-tauri/icons/128x128.png" width="72" alt="FloatPlan" />
  <h1>FloatPlan</h1>
  <p>A frosted-glass floating task planner and parallel-focus utility for macOS &amp; Windows, built for people who juggle several AI agents and async tasks at once.</p>

  <p>
    <strong>English</strong> | <a href="README.zh-CN.md">简体中文</a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Tauri-v2-24C8D8?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=111" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-64748B?style=flat-square" alt="macOS & Windows" />
    <img src="https://img.shields.io/badge/UI-English%20%7C%20%E4%B8%AD%E6%96%87-7DD3FC?style=flat-square" alt="English | 中文" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-38BDF8?style=flat-square" alt="License: MIT" /></a>
  </p>

  <img src="docs/assets/en/floatplan-demo.gif" alt="FloatPlan 12-second demo" width="760" />

  <details>
    <summary><strong>▶ Watch the full 1080p screen recording</strong></summary>
    <br />
    <video src="docs/assets/en/floatplan-demo.mp4" controls muted width="760"></video>
    <p><a href="docs/assets/en/floatplan-demo.mp4">Open MP4</a></p>
  </details>
</div>

---

## Why FloatPlan? Built for the AI Era of Parallel Work

Working with AI agents changed how a day looks. You kick off a coding agent, a long LLM run and a CI pipeline, then review a PR while they work. Classic to-do apps assume you do one thing at a time. FloatPlan assumes you don't.

| AI-era pain point | What FloatPlan does about it |
| --- | --- |
| **3–4 agents or async jobs running at once.** You lose track of which thread needs you next. | **4-slot parallel focus** with an always-visible **Focus Capsule**. Switch between running tasks in one click, with live countdown or elapsed time and subtask progress. |
| **Fullscreen IDE, terminal or browser.** Switching Spaces to check your task list breaks your flow. | **macOS fullscreen overlay.** The capsule, Quick Capture and reminders float above fullscreen apps without stealing focus, with **independent capsule opacity (20%–100%)** that brightens on hover. |
| **Fuzzy cross-day deadlines and silent overload.** Async work spills across days, and you only notice when it's late. | **Natural-language Quick Capture** (`Sync webhook 14:00-16:00 !p0`), a unified **time-range picker**, and a **prorated cross-day capacity bar** that turns coral when you're overcommitted. |

Everything is stored locally in SQLite. No account, no cloud.

## MVP Features in Action

### 1. Quick Capture · `Alt + Space`

Type a task in plain language and press Enter. Priority (`!p0`, `!urgent`, `!high`, `!med`, `!low`), duration, a time range such as `14:00-16:00` (overnight `23:00-01:00` works too) and `today` / `tomorrow` are parsed for you. Expand the window to pick a preset or custom cross-day range; duration and range stay linked both ways.

<p align="center"><img src="docs/assets/en/screenshot-quick-capture.png" alt="Quick Capture with expandable time range picker" width="560" /></p>

### 2. Main Panel &amp; Cross-Day Capacity Planning

- `P0`–`P3` smart sorting (overdue first) or manual drag ordering.
- Up to **4 parallel focus tasks** in a strip at the top.
- Decimal-hour estimates, start and due times, and a **daily capacity bar** that spreads cross-day tasks evenly across the days they span.
- Yesterday's unfinished tasks can be moved in or dismissed in one click.

<p align="center"><img src="docs/assets/en/screenshot-main-panel.png" alt="Main panel with parallel focus strip and capacity bar" width="340" /></p>

### 3. Focus Capsule &amp; macOS Fullscreen Overlay

Collapse the panel into a slim capsule that stays on top. Hover to reveal pause, done, subtasks and +10m. Switch between your parallel tasks, tick subtasks without leaving what you're doing, and finish the main task in one click. Three sizes (`Compact` / `Standard` / `Large`).

On macOS the capsule is a menu-bar style (`LSUIElement`) app window backed by a non-activating `NSPanel`, so it stays above fullscreen apps on every Space without pulling you out of them.

<p align="center"><img src="docs/assets/en/screenshot-focus-capsule.png" alt="Focus Capsule with parallel switcher and subtask drawer" width="640" /></p>

### 4. Non-Intrusive Floating Reminders

A standalone, draggable frosted-glass card (5 position presets or custom coordinates).

- **Task start / deadline alerts** show the floating card **and** a system notification, with `Focus Now` and `Defer 1h`.
- **Periodic break reminders** show only the floating card (plus an optional soft chime). They never send OS notifications, and support `Snooze 10m`.
- Mute for 1h, 2h, today or indefinitely from the panel header.

<p align="center"><img src="docs/assets/en/screenshot-reminder-popup.png" alt="Floating reminder popups" width="400" /></p>

### 5. Preferences, Bilingual UI &amp; Local-First Data

A clean four-tab settings page (`Look` / `Alerts` / `Keys` / `General`):

- Interface language: **Auto (follows your OS) / 中文 / English**.
- Independent panel and capsule opacity, capsule size, fullscreen overlay toggle, click-through lock.
- Rebindable global shortcuts, launch at login.
- Local SQLite with 7-day automatic snapshots and JSON / Markdown export, JSON import.

<p align="center"><img src="docs/assets/en/screenshot-settings.png" alt="Four-tab settings page" width="340" /></p>

## AI Tool Integration

Connect AI coding assistants, scripts, and local workflows to FloatPlan for **task & subtask management** and **daily capacity summaries** through a 3-in-1 local integration (available while the FloatPlan desktop app is running and enabled in **Settings → General → AI Tool Integration**):

- **Standard MCP Server (`floatplan mcp`)**: 12 built-in MCP tools (`list_tasks`, `get_daily_summary`, `create_task`, `batch_create_tasks`, `update_task`, `complete_task`, `soft_delete_task`, `restore_task`, `defer_task`, `add_subtask`, `toggle_subtask`, `delete_subtask`).
- **CLI (`floatplan cli`)**: Scriptable commands (`status`, `summary`, `list`, `add`, `batch-add`, `update`, `done`, `delete`, `restore`, `defer`, `subtask`) with `--json` output.
- **Local HTTP API**: Loopback-only (`127.0.0.1:21740..21760`) REST API protected by a **Bearer Token**, with one-click MCP JSON, CLI command, and token copying in **Settings → General**.

Ready-to-use Agent Skill guide & command reference: [`skills/floatplan/SKILL.md`](skills/floatplan/SKILL.md).

## Global Shortcuts

All three can be rebound in **Settings → Keys**:

| Default Shortcut | Action |
| --- | --- |
| `Alt + Space` | Open Quick Capture |
| `Alt + L` | Toggle click-through lock |
| `Alt + M` | Toggle Main Panel / Focus Capsule |

## Quick Start

### Prerequisites

- **Node.js** 22+
- **Rust** toolchain and **Tauri CLI** (`cargo-tauri` v2)

### Development &amp; Build

```bash
# 1. Install frontend dependencies
npm install

# 2. Start the app in development mode
cargo tauri dev

# 3. Run tests (frontend + Rust)
npm test
cargo test --manifest-path src-tauri/Cargo.toml

# 4. Build a production bundle
cargo tauri build
```

> Pushing a `v*` tag triggers [`.github/workflows/release.yml`](.github/workflows/release.yml), which builds universal macOS (`.dmg` / `.app`) and Windows (`.exe` / `.msi`) draft releases.

## License

Released under the [MIT License](LICENSE).
