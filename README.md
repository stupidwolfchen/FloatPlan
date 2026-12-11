<div align="center">
  <img src="src-tauri/icons/128x128.png" width="76" alt="RippleDesk (微澜)" />
  <h1>RippleDesk · 微澜</h1>
  <p><strong>Keep today gently afloat. Turn focus into quiet ripples.</strong></p>
  <p>A calm, lightweight floating daily focus companion for macOS &amp; Windows — crafted for people who spend long, intense hours at their computer.<br />100% local-first, 8 eye-friendly themes, zero-distraction Focus Capsule, plus optional native MCP / CLI / Local HTTP API integration.</p>

  <p>
    <strong>English</strong> | <a href="README.zh-CN.md">简体中文</a> | <a href="CHANGELOG.md">Changelog</a>
  </p>

  <p>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest">
      <img src="https://img.shields.io/badge/Download%20Latest-GitHub%20Releases-10B981?style=for-the-badge&logo=github&logoColor=white" alt="Download Latest" />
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

> **Brand & Upgrade Note**: Formerly **FloatPlan**, the desktop app is now **RippleDesk** (Chinese: **微澜**). The installed app bundle is `RippleDesk.app` / `RippleDesk`, while the repository URL and underlying app identifier (`com.floatplan.desktop`) remain unchanged so existing local SQLite databases and 7-day automatic backups carry over seamlessly.

## Visual Highlights (Real Desktop UI)

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/demo_01_capsule_switch.gif" alt="Focus Capsule with priority tint & smooth collapse" width="240" /><br />
      <sub><strong>01 · Focus Capsule</strong><br />One-click edge-dock collapse, priority-linked color &amp; anti-misfire hover</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_02_quick_capture_nlp.gif" alt="Quick Capture live NLP linkage" width="240" /><br />
      <sub><strong>02 · Quick Capture &amp; Live NLP</strong><br />Plain-language tokens sync bidirectionally with priority &amp; time chips</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_03_subtask_ripple.gif" alt="Subtasks drag reorder and dewdrop feedback" width="240" /><br />
      <sub><strong>03 · Subtasks &amp; Ripple Feedback</strong><br />Progressive disclosure, drag-to-reorder &amp; gentle completion ripples</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/demo_05_calendar_view.gif" alt="Calendar view cross-day scheduling" width="240" /><br />
      <sub><strong>04 · Calendar Scheduling</strong><br />Overview of daily starts &amp; deadlines; deferring to tomorrow syncs cleanly</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_04_trajectory_theme.gif" alt="Trajectory review and dark theme" width="240" /><br />
      <sub><strong>05 · Trajectory &amp; Misty Dark</strong><br />7/30-day focus rhythm insights, Markdown digest &amp; 1-click theme switch</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_06_rhythm_and_settings.gif" alt="Today Focus Board and 8 themes" width="240" /><br />
      <sub><strong>06 · Focus Board &amp; 8 Themes</strong><br />Today's focus ring, 5 cross-platform font presets &amp; opacity tuning</sub>
    </td>
  </tr>
</table>

> Want to click around before installing? Open [`docs/index.html`](docs/index.html) for the self-contained interactive product showcase.

## Why RippleDesk?

When your workday means juggling a dozen windows, a single notification or tab switch can scatter your momentum. **RippleDesk** doesn't try to replace Notion, Linear, or Obsidian—it sits quietly at the edge of your desktop as your **calm daily execution layer**:

| Everyday Desktop Friction | How RippleDesk Helps |
| --- | --- |
| **Too many windows; switching Spaces breaks flow** | Collapse the panel into a slim, translucent **Focus Capsule** that stays above macOS fullscreen apps without stealing focus, with border, ambient tint, and progress rail linked to task priority. |
| **Accidental hover triggers & intrusive alert popups** | **Hover-intent debounce** (240ms enter / 260ms edge-dock / 340ms leave grace) and directional edge-dock animation prevent misfires; task & break reminders live quietly inside **inline capsule & panel banners**. |
| **Fleeting tasks lost; harsh red badges add stress** | Hit `Alt + Space` from anywhere. Defaults to calm 3-tier labels (**Must-do / Regular / Later**, with optional `P0–P3` developer mode) and live bidirectional NLP-to-tag linkage. |
| **Busy all day with no sense of where time went** | Built-in **Focus Board**, **Calendar** cross-day view, and **7 / 30-day Trajectory** view with Ripple Echo insights and 1-click Markdown review export. |
| **Eye fatigue from morning to late night** | **8 low-saturation light & dark themes** (default warm porcelain light & misty forest-teal dark), full contrast-audited tokens, 5 font presets, and balanced default opacities (Panel `92%` / Capsule `84%`). |

Everything is stored locally in SQLite. No account, no cloud sync, zero telemetry.

## Core Features

### 1. Focus Capsule & macOS Fullscreen Overlay

- **Priority-Harmonized Visuals**: The capsule border, subtle ambient tint, animated equalizer wave, live progress rail, carousel dots, and edge-docked dots adapt automatically to the active task's priority (`P0` rose / `P1` amber / `P2` accent / `P3` emerald).
- **Anti-Misfire Hover & Directional Edge-Dock**: Hover-intent debounce prevents accidental expansion when your cursor sweeps past; edge-docked capsules animate smoothly outward from whichever screen edge they rest on.
- **macOS Fullscreen Space Support**: Runs as a menu-bar (`LSUIElement`) app backed by a non-activating `NSPanel`, staying above fullscreen apps across Spaces without clipping on double-click or Space swipes.
- **Balanced Transparency & Sizes**: Three capsule sizes (`Compact` / `Standard` / `Large`) with live preview; calibrated defaults (Panel `92%`, Capsule `84%` / `96%` on hover) with a 1-click Reset button.

### 2. Quick Capture (`Alt + Space`) & Live NLP Syntax

Type a task in plain language and watch the priority and time chips below update in real time—or expand the 24h cross-day time range picker:

| Field | Supported Tokens | Behavior & Defaults |
| --- | --- | --- |
| **Priority** | `!p0` / `!urgent` / `!紧急`<br />`!p1` / `!high` / `!高`<br />`!p2` / `!med` / `!medium` / `!中`<br />`!p3` / `!low` / `!低` | Defaults to calm 3-tier labels; optional `P0–P3` developer mode in Settings |
| **Duration** | `45m`, `30min`, `1.5h`, `2hrs` | Supports decimals; auto-inferred from time ranges (up to 12h) when omitted, while explicit duration takes precedence |
| **Date** | `today`, `tomorrow` *(also `今天`, `明天`, `后天`)* | Defaults to the current logical day (configurable rollover hour, default `04:00`) |
| **Time Range** | `14:00-16:30`, `10:00~12:00`, `23:00-01:00` | Supports `-`, `~`, `～`, `至`, `到`; automatically rolls end time into the next day across midnight |
| **Single Time** | `17:30` *(plus CN presets: `午休` 12:30, `下班` 18:00, `今晚` 21:00)* | Sets a due time; prompts to roll over to tomorrow if the time has already passed |

### 3. Main Panel, Subtasks & Today's Focus Board

- **Up to 4 Parallel Focus Tasks**: Switch between active tracks from the focus strip or capsule, or queue up tasks via non-interrupting **Add to focus queue** without stopping your current timer.
- **Progressive Subtasks & Drag Reorder**: Break larger tasks into steps, drag to reorder, and check them off with subtle ripple feedback.
- **Focus Board & 1-Hour Undo Drawer**: Expand today's focus ring and completed sprouts from the header; recover accidentally deleted tasks within 1 hour from the Recently Deleted drawer.

### 4. Calendar, Trajectory & Inline Reminders

- **Calendar View**: Browse daily and future scheduled tasks by date; moving a focus task to tomorrow shifts its scheduled date, start time, and due time cleanly in sync.
- **Trajectory View**: Review 7-day and 30-day focus rhythm charts, Ripple Echo insights, and highlights, or copy/export a Markdown digest in one click.
- **Inline Reminders**: Task start/deadline alerts and periodic break reminders appear as clean inline banners inside the capsule and main panel rather than disruptive floating popups.

### 5. 8 Eye-Friendly Themes, Typography & Bilingual UI

- **4 Light Themes**: Warm Porcelain (`apple-light`, default), Silver Mist (`silver-mist`), Warm Paper (`warm-paper`), Celadon Light (`celadon-light`).
- **4 Dark Themes**: Misty Forest (`forest`, default dark), Graphite (`graphite`), Apple Dark (`apple-dark`), Obsidian (`obsidian`).
- **Customization & Local Data**: 1-click light/dark toggle in the panel header, 5 cross-platform font presets + system font picker, Auto / 中文 / English UI, 7-day automatic SQLite snapshots, and JSON / Markdown export & import.

## Download & Install

Grab the latest installer from [GitHub Releases](https://github.com/stupidwolfchen/FloatPlan/releases/latest):

- **macOS (Universal — Apple Silicon & Intel)**: Download `RippleDesk_*_universal.dmg` and drag `RippleDesk.app` into **Applications**.
- **Windows (x64)**: Download `RippleDesk_*_x64-setup.exe` (NSIS) or `RippleDesk_*_x64_en-US.msi` and run the installer.

### macOS First-Launch Notes

1. **Unsigned App (Gatekeeper)**

   As an independent open-source project without a paid Apple notarization certificate, macOS may warn that *"RippleDesk is damaged and can't be opened"* or *"unidentified developer"* on first launch. Clear the quarantine attribute in Terminal:

   ```bash
   xattr -cr /Applications/RippleDesk.app
   ```

   *(Or open **System Settings → Privacy & Security** and click **Open Anyway**.)*

2. **Permissions & Behavior**

   - **Notifications**: Used for task start/deadline and break alerts.
   - **Menu Bar & Fullscreen**: Runs as a menu-bar (`LSUIElement`) app without crowding the Dock; native WebView right-click "Reload" and refresh shortcuts are disabled to prevent accidental reloads.

> **Windows Note**: If Windows SmartScreen warns about an unrecognized publisher, click **More info → Run anyway**.

### Local Data & Automatic Backups

All data lives in a local SQLite database (`floatplan.db`) with automatic 7-day rolling snapshots in `backups/` (100% compatible when upgrading from legacy FloatPlan):

- **macOS**: `~/Library/Application Support/com.floatplan.desktop/floatplan.db`
- **Windows**: `%APPDATA%\com.floatplan.desktop\floatplan.db`

## Global Shortcuts

All three shortcuts can be rebound in **Settings → Keys** (platform-specific `⌘` / `Ctrl` symbols adjust automatically):

| Default Shortcut | Action |
| --- | --- |
| `Alt + Space` | Open / hide Quick Capture |
| `Alt + L` | Toggle click-through lock (opt-in via Settings) |
| `Alt + M` | Toggle Main Panel / Focus Capsule |

## AI Tool Integration (Optional)

If you also work alongside AI coding agents (Claude Code, Cursor, Claude Desktop, Codex) or local scripts, RippleDesk includes a built-in 3-in-1 local integration suite (**MCP Server**, **CLI**, and **Local HTTP REST API**) so agents can check your daily capacity, create structured tasks with subtasks, and tick off live progress in your desktop Focus Capsule.

> **Prerequisite**: Keep the desktop app running and enable **Settings → General → AI Tool Integration**. All three channels communicate with the running desktop service (no offline direct SQLite writes) and return `APP_NOT_RUNNING` when disabled or closed.

| Channel | Entrypoint / URL | Best For |
| --- | --- | --- |
| **MCP Server** | `floatplan mcp` | Claude Desktop, Claude Code, Cursor, Windsurf, and other MCP clients |
| **CLI** | `floatplan cli <command> [--json]` | Terminal-capable coding agents, build scripts, and local automation |
| **Local HTTP REST API** | `http://127.0.0.1:21740/api/v1` (`21740–21760`) | Custom local tools and plugins (Bearer token auth; config in `<app_data_dir>/api.json`) |

### 1. MCP Server (12 Built-In Tools)

Add to your MCP client config (or copy the full-path JSON in one click from **Settings → General → AI Tool Integration**):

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
- **Subtasks**: `add_subtask`, `toggle_subtask`, `delete_subtask`

### 2. CLI (Structured `--json` Output)

```bash
# Check desktop status & daily capacity summary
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

### 3. Local HTTP API & Ready-Made Agent Skill

- **Localhost-Only & Authenticated**: Binds strictly to `127.0.0.1` (ports `21740–21760`) with `Authorization: Bearer <token>`. Copy credentials in Settings or read `<app_data_dir>/api.json`.
- **Agent Skill**: Drop [`skills/floatplan/SKILL.md`](skills/floatplan/SKILL.md) into your AI coding assistant's skills directory for guided capacity-aware planning and reversible task management.

## Release History

See [`CHANGELOG.md`](CHANGELOG.md) for the complete changelog:

- **RippleDesk Redesign (Unreleased · 2026-12-11)**: Rebranded to **RippleDesk (微澜)** with fresh botanical water-ripple icons; Apple Bento visual overhaul & 8 contrast-audited themes (default warm porcelain light / misty forest-teal dark); added Calendar view, 7/30-day Trajectory view, priority-linked Focus Capsule colors, hover-intent debounce, directional edge-dock animation, 1-hour Recently Deleted undo drawer, and calm 3-tier priority labels; fixed macOS fullscreen Space clipping and moving focus tasks to tomorrow in Calendar.
- **v0.1.2 (2026-12-09)**: Initial FloatPlan release (macOS Universal & Windows x64) with 4-task parallel focus, fullscreen Focus Capsule, `Alt + Space` Quick Capture, local SQLite with 7-day automatic backups, and MCP / CLI / Local HTTP API integration.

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

> Pushing a `v*` tag triggers [`.github/workflows/release.yml`](.github/workflows/release.yml), which builds macOS Universal (`RippleDesk.app` / `.dmg`) and Windows x64 (`.exe` / `.msi`) draft releases.

Have an idea or ran into a bug? Open an [Issue](https://github.com/stupidwolfchen/FloatPlan/issues).

## License

Released under the [MIT License](LICENSE).
