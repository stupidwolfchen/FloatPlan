<div align="center">
  <img src="src-tauri/icons/128x128.png" width="72" alt="FloatPlan" />
  <h1>FloatPlan</h1>
  <p>A frosted-glass floating task planner and parallel-focus utility for macOS &amp; Windows—built for juggling multiple AI agents at once, with native <strong>MCP, CLI &amp; Local HTTP API</strong> integration.</p>

  <p>
    <strong>English</strong> | <a href="README.zh-CN.md">简体中文</a>
  </p>

  <p>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest">
      <img src="https://img.shields.io/badge/Download-Latest%20Release-0EA5E9?style=for-the-badge&logo=github&logoColor=white" alt="Download Latest Release" />
    </a>
  </p>

  <p>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest"><img src="https://img.shields.io/github/v/release/stupidwolfchen/FloatPlan?style=flat-square&color=24C8D8" alt="Latest Release" /></a>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases"><img src="https://img.shields.io/github/downloads/stupidwolfchen/FloatPlan/total?style=flat-square&color=0EA5E9" alt="Downloads" /></a>
    <a href="#ai-tool-integration"><img src="https://img.shields.io/badge/AI--Ready-MCP%20%7C%20CLI%20%7C%20REST-8B5CF6?style=flat-square" alt="AI-Ready: MCP | CLI | REST" /></a>
    <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-64748B?style=flat-square" alt="macOS & Windows" />
    <img src="https://img.shields.io/badge/Storage-Local%20SQLite-10B981?style=flat-square" alt="Local SQLite" />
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

## Why FloatPlan? Built for the AI Era of Parallel Work

Working with AI agents changed how a day looks. You kick off a coding agent, a long LLM run, and a CI pipeline, then review a PR while they work. Classic to-do apps assume you do one thing at a time. FloatPlan assumes you don't—and lets your AI agents update your plan right alongside you.

> **Not another heavy workspace:** FloatPlan doesn't try to replace Notion, Linear, or Obsidian. It acts as your lightweight **desktop execution layer**—keeping the 1–4 active threads you're juggling right now visible, local, and programmable by your AI tools.

| AI-era pain point | What FloatPlan does about it |
| --- | --- |
| **3–4 agents or async jobs running at once.** You lose track of which thread needs you next. | **4-slot parallel focus** with an always-visible **Focus Capsule**. Switch between running tasks in one click, with live countdown or elapsed time and subtask progress. |
| **Fullscreen IDE, terminal, or browser.** Switching Spaces to check your task list breaks your flow. | **macOS fullscreen overlay.** The capsule, Quick Capture, and reminders float above fullscreen apps without stealing focus, with **independent capsule opacity (20%–100%)** that brightens on hover. |
| **Fuzzy cross-day deadlines and silent overload.** Async work spills across days, and you only notice when it's late. | **Natural-language Quick Capture** (`Sync webhook 14:00-16:00 !p0`), a unified **time-range picker**, and a **prorated cross-day capacity bar** that turns coral when you're overcommitted. |
| **Manually copying plans between AI chats and your to-do app.** | **Built-in MCP Server, CLI & Local HTTP API.** Let Claude Code, Cursor, Codex, or shell scripts check your daily capacity, create tasks with subtasks, and tick off steps live in your floating capsule. |

Everything is stored locally in SQLite. No account, no cloud, no telemetry.

## Download & Install

Grab the latest pre-built installer from [GitHub Releases](https://github.com/stupidwolfchen/FloatPlan/releases/latest):

- **macOS (Universal — Apple Silicon & Intel)**: Download `FloatPlan_*_universal.dmg`, open it, and drag `FloatPlan.app` to **Applications**.
- **Windows (x64)**: Download `FloatPlan_*_x64-setup.exe` (NSIS) or `FloatPlan_*_x64_en-US.msi` and run the installer.

### macOS First Launch & Permissions

1. **Bypassing macOS Gatekeeper (Unsigned Build)**

   FloatPlan is currently distributed without Apple Developer notarization. If macOS says **"FloatPlan is damaged and can't be opened"** or **"cannot be verified"**, clear the quarantine flag in Terminal:

   ```bash
   xattr -cr /Applications/FloatPlan.app
   ```

   *(Alternatively, go to **System Settings → Privacy & Security** and click **Open Anyway**.)*

2. **Permissions & System Behavior**

   - **Notifications**: Enables task start, deadline, and periodic break reminders with quick actions (`Focus Now` / `Defer 1h`).
   - **Menu Bar & Fullscreen Overlay**: Runs cleanly in the menu bar (`LSUIElement`) without cluttering the Dock, floating above fullscreen apps via a non-activating `NSPanel` without stealing focus.

> **Windows Note:** If Windows SmartScreen warns about an unrecognized app on first launch, click **More info → Run anyway**.

### Local-First Data & Backups

All data lives locally in a SQLite database (`floatplan.db`) with automatic 7-day daily backups in the adjacent `backups/` folder:

- **macOS**: `~/Library/Application Support/com.floatplan.desktop/floatplan.db`
- **Windows**: `%APPDATA%\com.floatplan.desktop\floatplan.db`

## AI Tool Integration

FloatPlan exposes a local, three-in-one integration layer (**MCP Server**, **CLI**, and **Local HTTP REST API**) so AI coding assistants (Claude Desktop, Claude Code, Cursor, Codex, etc.) and local scripts can inspect your daily workload and manage tasks & subtasks in real time.

> **Prerequisite:** Keep the FloatPlan desktop app running and enable **Settings → General → AI Tool Integration**. All three channels talk to the live desktop service (no offline direct SQLite access) and return `APP_NOT_RUNNING` when the app is closed or the toggle is off.

| Channel | Entry Point | Best For |
| --- | --- | --- |
| **MCP Server** | `floatplan mcp` | Claude Desktop, Claude Code, Cursor, Windsurf, and any MCP-compatible AI client |
| **CLI** | `floatplan cli <command> [--json]` | Coding agents with shell access, CI/build hooks, and terminal automation |
| **Local HTTP API** | `http://127.0.0.1:21740/api/v1` (`21740–21760`) | Custom local tools & workflows (Bearer Token auth; auto-discoverable via `<app_data_dir>/api.json`) |

### 1. MCP Server (12 Built-in Tools)

Add FloatPlan to your MCP client config (or copy the ready-to-use JSON with the exact binary path directly from **Settings → General → AI Tool Integration**):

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

- **Query & Capacity**: `list_tasks`, `get_daily_summary`
- **Task Lifecycle**: `create_task`, `batch_create_tasks`, `update_task`, `complete_task`, `soft_delete_task`, `restore_task`, `defer_task`
- **Subtask Management**: `add_subtask`, `toggle_subtask`, `delete_subtask`

### 2. Scriptable CLI (`--json` Ready)

Every subcommand supports `--json` for structured agent consumption:

```bash
# Check live connection & inspect today's capacity load
floatplan cli status --json
floatplan cli summary --json

# Create a task with inline subtasks, or batch-import from stdin
floatplan cli add "Refactor auth flow" --subtask "Update token parser" --subtask "Run integration tests" --json
floatplan cli batch-add --stdin --json

# Manage task & subtask state
floatplan cli list --json
floatplan cli subtask toggle <subtask_id> --json
floatplan cli done <task_id> --json
floatplan cli defer <task_id> --json
```

### 3. Local HTTP REST API & Agent Skill

- **Localhost-Only & Authenticated**: Listens strictly on `127.0.0.1` (ports `21740–21760`) and requires `Authorization: Bearer <token>`. Copy the Base URL and token from **Settings → General → AI Tool Integration**, or read `<app_data_dir>/api.json` programmatically.
- **Ready-Made Agent Skill**: Drop [`skills/floatplan/SKILL.md`](skills/floatplan/SKILL.md) into your AI coding assistant's skills directory. It teaches agents the recommended workflow: check `get_daily_summary` before scheduling, break complex tasks into subtasks, prefer reversible `soft_delete_task`, and surface `APP_NOT_RUNNING` cleanly.

**What this feels like in practice:** Ask your coding agent to plan a feature or debug an issue—it checks your daily capacity first, creates a structured task with subtasks in FloatPlan, and ticks off each subtask live in your floating Focus Capsule as it progresses.

## Core Features

### 1. Quick Capture (`Alt + Space`)

Type a task in plain language and press Enter. Expand the window to pick a preset or custom cross-day range; duration and range stay linked both ways.

<p align="center"><img src="docs/assets/en/screenshot-quick-capture.png" alt="Quick Capture with expandable time range picker" width="560" /></p>

#### Quick Capture Syntax Cheat Sheet

Separate tokens with spaces (case-insensitive); FloatPlan parses and strips them into structured fields in real time:

| Field | Supported Tokens | Behavior & Defaults |
| --- | --- | --- |
| **Priority** | `!p0` / `!urgent` / `!紧急`<br />`!p1` / `!high` / `!高`<br />`!p2` / `!med` / `!medium` / `!中`<br />`!p3` / `!low` / `!低` | Defaults to `P2` if omitted |
| **Duration** | `45m`, `30min`, `1.5h`, `2hrs` | Supports decimals (`h/hr/hrs`, `m/min/mins`); auto-inferred from time ranges (up to 12h) when omitted, while explicit duration takes precedence |
| **Date** | `today`, `tomorrow` *(also `今天`, `明天`, `后天`)* | Defaults to the current logical day (respects the configurable rollover hour, default `04:00`) |
| **Time Range** | `14:00-16:30`, `10:00~12:00`, `23:00-01:00` | Supports `-`, `~`, `～`, `至`, `到`; automatically rolls end time into the next day when crossing midnight |
| **Single Time** | `17:30` *(plus CN presets: `午休` 12:30, `下班` 18:00, `今晚` 21:00)* | Sets a due time; if the time has already passed today, prompts to roll over to tomorrow |

**Examples:**

- `Review agent PR tomorrow 10:00-12:00 !urgent` → Title: `Review agent PR`, `P0`, Tomorrow `10:00-12:00` (auto-estimated `120m`)
- `Fix auth bug 45m !p0 17:30` → Title: `Fix auth bug`, `P0`, `45m`, due today at `17:30`
- `Nightly deploy 23:00-01:00 !high` → Title: `Nightly deploy`, `P1`, spans midnight (`120m`)

### 2. Main Panel & Cross-Day Capacity Planning

- `P0`–`P3` smart sorting (overdue first) or manual drag ordering.
- Up to **4 parallel focus tasks** in a strip at the top.
- Decimal-hour estimates, start and due times, and a **daily capacity bar** that spreads cross-day tasks evenly across the days they span.
- Yesterday's unfinished tasks can be moved in or dismissed in one click.

<p align="center"><img src="docs/assets/en/screenshot-main-panel.png" alt="Main panel with parallel focus strip and capacity bar" width="340" /></p>

### 3. Focus Capsule & macOS Fullscreen Overlay

Collapse the panel into a slim capsule that stays on top. Hover to reveal pause, done, subtasks, and +10m. Switch between your parallel tasks, tick subtasks without leaving what you're doing, and finish the main task in one click. Three sizes (`Compact` / `Standard` / `Large`).

On macOS, the capsule is a menu-bar style (`LSUIElement`) app window backed by a non-activating `NSPanel`, so it stays above fullscreen apps on every Space without pulling you out of them.

<p align="center"><img src="docs/assets/en/screenshot-focus-capsule.png" alt="Focus Capsule with parallel switcher and subtask drawer" width="640" /></p>

### 4. Non-Intrusive Floating Reminders

A standalone, draggable frosted-glass card (5 position presets or custom coordinates).

- **Task start / deadline alerts** show the floating card **and** a system notification, with `Focus Now` and `Defer 1h`.
- **Periodic break reminders** show only the floating card (plus an optional soft chime). They never send OS notifications, and support `Snooze 10m`.
- Mute for 1h, 2h, today, or indefinitely from the panel header.

<p align="center"><img src="docs/assets/en/screenshot-reminder-popup.png" alt="Floating reminder popups" width="400" /></p>

### 5. Preferences, Bilingual UI & Local-First Data

A clean four-tab settings page (`Look` / `Alerts` / `Keys` / `General`):

- Interface language: **Auto (follows your OS) / 中文 / English**.
- Independent panel and capsule opacity, capsule size, fullscreen overlay toggle, and click-through lock.
- Rebindable global shortcuts, launch at login, and one-click AI Tool Integration toggle with MCP/API config copy.
- Local SQLite with 7-day automatic snapshots, JSON / Markdown export, and JSON import.

<p align="center"><img src="docs/assets/en/screenshot-settings.png" alt="Four-tab settings page" width="340" /></p>

## Global Shortcuts

All three can be rebound in **Settings → Keys**:

| Default Shortcut | Action |
| --- | --- |
| `Alt + Space` | Open Quick Capture |
| `Alt + L` | Toggle click-through lock |
| `Alt + M` | Toggle Main Panel / Focus Capsule |

## Roadmap & Feedback

- [x] Local AI integration (MCP Server, CLI, Local HTTP API & Agent Skill)
- [ ] Edge snapping & slim peek mode for the Focus Capsule
- [ ] Full keyboard navigation across Main Panel and Capsule
- [ ] Quick Capture inline token chips & `Cmd/Ctrl + Enter` instant focus

Have an idea or ran into a bug? Open an [Issue](https://github.com/stupidwolfchen/FloatPlan/issues).

## Development & Build

Built with **Tauri v2**, **Rust** (`rusqlite`), **React 19**, **TypeScript 5.7**, and **Tailwind CSS**.

### Prerequisites

- **Node.js** 22+
- **Rust** toolchain and **Tauri CLI** (`cargo-tauri` v2)

### Run & Package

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
