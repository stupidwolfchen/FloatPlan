<div align="center">
  <img src="src-tauri/icons/128x128.png" width="76" alt="Floating Todo (微澜待办)" />
  <h1>Floating Todo · 微澜待办</h1>
  <p><strong>A local-first edge-docked to-do capsule for calm focus — and a native floating HUD for parallel AI coding agents.</strong></p>

  <p>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest"><img src="https://img.shields.io/github/v/release/stupidwolfchen/FloatPlan?style=flat-square&color=10B981" alt="Latest Release" /></a>
    <img src="https://img.shields.io/badge/Platform-macOS%20Universal%20%7C%20Windows%20x64-64748B?style=flat-square" alt="macOS Universal & Windows x64" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-38BDF8?style=flat-square" alt="License: MIT" /></a>
    <a href="https://github.com/stupidwolfchen/FloatPlan/stargazers"><img src="https://img.shields.io/github/stars/stupidwolfchen/FloatPlan?style=flat-square&color=F59E0B" alt="GitHub Stars" /></a>
  </p>

  <p>
    <strong><a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest">Download v0.1.7 Free</a></strong> ·
    <strong><a href="https://stupidwolfchen.github.io/FloatPlan">Try Live Web Demo</a></strong> ·
    <a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html">Architecture Diagram</a> ·
    <a href="CHANGELOG.md">Changelog</a> ·
    <a href="README.md">简体中文</a>
  </p>

  <br />
  <img src="docs/assets/en/floatplan-workflow-demo.gif" alt="Floating Todo end-to-end feature workflow demo" width="520" />
  <p><sub>Quick Capture → Subtask Ripples → Edge-Peeking Focus Capsule → Calendar &amp; Watercolor Poster → Dark Theme &amp; AI Squad HUD</sub></p>
</div>

## Why Floating Todo?

Desktop to-do apps usually fail in one of two ways: **cluttering your workspace or disappearing into the tray until forgotten**. Built with **Rust + Tauri v2 + local SQLite**, Floating Todo solves both while doubling as a multi-agent coding HUD:

- **Anti-Anxiety Edge-Docked Focus (Multi-Window & ADHD Friendly)**: Collapse your list into a translucent Focus Capsule that stays above fullscreen Spaces without stealing focus. Includes periodic caring Edge Peek, `Alt + Space` plain-language Quick Capture, calm 4-tier priorities, screen-on real focus tracking, lunch-break quiet hours (`12:00–13:30`), offline ambient soundscapes, 3 time-aware desktop companion pets, and watermark-free `3:4` / `16:9` watercolor recap posters.
- **Local-First Refuge After Microsoft To Do's 2027 Retirement**: With Microsoft To Do retiring on **June 30, 2027** (and no Planner replacement for personal accounts), Floating Todo keeps 100% of your data in local SQLite with 7-day automatic snapshots — **zero account, zero subscription, zero cloud lock-in, 100% offline-ready**.
- **Native Floating HUD for Parallel AI Coding Agents**: Auto-discovers local Claude Code, Cursor, Codex, Antigravity, WorkBuddy, QCode, Trae, and Windsurf sessions to surface *running / waiting-for-approval / done* pulse states at your screen edge with 1-click jump back to the source window — backed by a **13-tool MCP Server (`floatplan mcp`), CLI, local REST API**, and 7 anti-spam toggles.

---

## Download & Install

> Grab the latest installer from **[GitHub Releases](https://github.com/stupidwolfchen/FloatPlan/releases/latest)** — free, zero-account, and ready out of the box, or try the **[Live Web Demo](https://stupidwolfchen.github.io/FloatPlan)** with zero install.

| Platform | Direct Installer (v0.1.7) | First-Launch Tip (Unsigned Open-Source Build) |
| --- | --- | --- |
| **macOS** (Apple Silicon & Intel Universal) | [`Floating.Todo_0.1.7_universal.dmg`](https://github.com/stupidwolfchen/FloatPlan/releases/download/v0.1.7/Floating.Todo_0.1.7_universal.dmg) | Follow the **3-step Gatekeeper unblock** below (open-source build prior to Apple notarization) |
| **Windows** (Windows 10 / 11 x64) | [`Floating.Todo_0.1.7_x64-setup.exe`](https://github.com/stupidwolfchen/FloatPlan/releases/download/v0.1.7/Floating.Todo_0.1.7_x64-setup.exe) / [`.msi`](https://github.com/stupidwolfchen/FloatPlan/releases/download/v0.1.7/Floating.Todo_0.1.7_x64_en-US.msi) | If Windows SmartScreen prompts, click **More info → Run anyway** |

**macOS First-Launch 3-Step Unblock**:
1. **Install**: Open the `.dmg` and drag **Floating Todo** into **Applications**.
2. **Allow in System Settings (no Terminal)**: If macOS says the developer cannot be verified, dismiss the dialog, open **System Settings → Privacy & Security**, scroll down, and click **Open Anyway**.
3. **Or 1-line Terminal unblock**:
   ```bash
   xattr -cr "/Applications/Floating Todo.app"
   ```

---

## Core Workflows at a Glance

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_01_capsule_switch.gif" alt="Edge-docked Focus Capsule & periodic peek" width="240" /><br />
      <sub><strong>Edge-Peeking Focus Capsule</strong><br />Floats above fullscreen Spaces without stealing focus</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_04_trajectory_theme.gif" alt="Journey insights & watercolor recap poster" width="240" /><br />
      <sub><strong>Journey &amp; Watercolor Posters</strong><br />Screen-on focus stats &amp; 3:4 / 16:9 share cards</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_02_quick_capture_nlp.gif" alt="Alt+Space plain-language Quick Capture" width="240" /><br />
      <sub><strong>Alt + Space Quick Capture</strong><br />Plain-language parsing synced live with 4-tier priorities</sub>
    </td>
  </tr>
</table>

<details>
<summary><strong>Expand: More Clips (Subtasks / Calendar / 8 Themes) &amp; Global Shortcuts</strong></summary>

<br />

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_03_subtask_ripple.gif" alt="Subtasks drag reorder and ripple feedback" width="240" /><br />
      <sub><strong>Subtasks &amp; Two-Way Sync</strong><br />Drag-to-reorder steps with auto-complete toggle</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_05_calendar_view.gif" alt="Calendar view cross-day scheduling" width="240" /><br />
      <sub><strong>Calendar &amp; Recurrence</strong><br />Daily/weekday/weekly auto-renew &amp; history view</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_06_rhythm_and_settings.gif" alt="Focus Board and 8 themes" width="240" /><br />
      <sub><strong>8 Themes &amp; Companion Pets</strong><br />4-tab Settings, 3 time-aware pets &amp; offline audio</sub>
    </td>
  </tr>
</table>

**Default Global Shortcuts** (customizable in **Settings → General**):

| Shortcut | Action |
| --- | --- |
| `Alt + Space` | Open / hide Quick Capture |
| `Alt + M` | Toggle Main Panel / Focus Capsule |
| `Alt + L` | Toggle click-through lock (opt-in) |

</details>

---

## AI Coding Agent HUD: MCP · AI Squad · CLI

Running parallel sessions in Claude Code, Cursor, Codex, Antigravity, WorkBuddy, QCode, Trae, Windsurf, or local scripts? Enable **Settings → AI** to turn Floating Todo into a lightweight **multi-agent desktop supervisor**:

- **AI Squad Supervisor (v0.1.7)**: Auto-discovers locally installed AI coding tools and reflects *running / waiting-for-approval / done* states cleanly inside the Focus Capsule, with **7 granular feature-dimension switches** (master switch, auto-discovery, short-turn anti-spam filtering, long-task celebration, etc.).
- **Built-in MCP Server (`floatplan mcp`, 13 tools)**: Create/update tasks and subtasks, broadcast live progress or approval requests (`notify_task` with capsule pulse & 1-click jump back to the source window), and pull daily focus recaps & capacity checks (`get_daily_summary`). One-click absolute-path JSON copy is built into Settings:

```json
{
  "mcpServers": {
    "weilan-floating-todo": {
      "command": "floatplan",
      "args": ["mcp"]
    }
  }
}
```

- **CLI & Local Loopback REST API**:
  ```bash
  floatplan cli summary --json
  floatplan cli add "Refactor auth" --subtask "Update parser" --subtask "Run tests" --json
  floatplan cli done <task_id> --json
  ```
  - Local HTTP API: `http://127.0.0.1:21740/api/v1` (loopback-only, ports `21740–21760`, Bearer token in `<app_data_dir>/api.json`)
  - Agent Skill: Drop [`skills/floatplan/SKILL.md`](skills/floatplan/SKILL.md) into your AI coding assistant.

---

## Upgrade History

> See [CHANGELOG.md](CHANGELOG.md) for full release notes.

| Version | Date | Highlights |
| --- | --- | --- |
| **v0.1.7** | 2026-12-15 | Rebranded to **Floating Todo · 微澜待办**; added **screen-on / unlocked real focus tracking** (macOS & Windows lock/sleep detection), **quiet hours for periodic rest reminders** (default `12:00–13:30` lunch break), **3 time-aware companion pets with 45m/90m milestone sparkles**, **caring Edge Peek & AI Squad supervisor (7 feature toggles)**, streamlined 4-tab Settings, and `460×680` default panel size. |
| **v0.1.6** | 2026-12-14 | Added `daily_focus_logs` daily focus reset across rollover hour, bidirectional subtask auto-completion, collapsible 7-day Upcoming list, Calendar history view, and full monthly calendar grid with `+1m`; fixed capsule edge-docking lock & snap-back, share modal copy-image overlap, and cross-platform CI hardening. |
| **v0.1.5** | 2026-12-13 | Streamlined Settings into 4 tabs; unified real-position 1:1 non-activating previews for capsule size, edge-peek, and reminders; redesigned `3:4` & `16:9` watercolor recap posters; fixed hover toolbar wrapping, macOS export/backup deadlocks, and IME candidate visibility. |
| **v0.1.4** | 2026-12-12 | Added interactive onboarding tasks & 30s Quick Guide, full-stack recurring tasks with Calendar projections, offline ambient soundscapes, 1-click Screen-Share DND, periodic Edge Peek, and "Wrap Up Today" exit ritual; eliminated macOS rapid-expand capsule clipping. |
| **v0.1.3** | 2026-12-11 | 8 contrast-audited light & dark themes, 5 font presets, Calendar view, Journey insights & watercolor posters, priority-tinted capsule accents, live NLP-to-tag sync, and 1-hour Recently Deleted restore. |
| **v0.1.2** | 2026-12-09 | Initial cross-platform release (macOS Universal & Windows x64) with 4-task parallel focus, `Alt + Space` Quick Capture, fullscreen-safe Focus Capsule, local SQLite 7-day backups, and MCP / CLI / Local REST API. |

---

## Developers: Build from Source & Architecture

<details>
<summary><strong>Expand: macOS &amp; Windows Dev Setup, Tests, and Build Commands</strong></summary>

<br />

### macOS

- **Prerequisites**: Xcode Command Line Tools (`xcode-select --install`), Node.js 22+, Rust (`rustup`), Tauri CLI v2 (`cargo install tauri-cli --version "^2"`)

```bash
git clone https://github.com/stupidwolfchen/FloatPlan.git
cd FloatPlan
npm install
cargo tauri dev                                   # launch desktop app with hot reload
npm test                                          # frontend unit tests
cargo test --manifest-path src-tauri/Cargo.toml   # Rust backend tests
cargo tauri build --target universal-apple-darwin # build Universal (Apple Silicon + Intel)
```

- **Local SQLite path**: `~/Library/Application Support/com.floatingtodo.desktop/floating-todo.db`

### Windows

- **Prerequisites**: Visual Studio C++ Build Tools (Desktop development with C++), WebView2 Runtime (pre-installed on Win 11), Node.js 22+, Rust (MSVC), Tauri CLI v2

```powershell
git clone https://github.com/stupidwolfchen/FloatPlan.git
cd FloatPlan
npm install
cargo tauri dev                                   # launch desktop app with hot reload
npm test                                          # frontend unit tests
cargo test --manifest-path src-tauri/Cargo.toml   # Rust backend tests
cargo tauri build                                 # build .exe (NSIS) & .msi installers
```

- **Local SQLite path**: `%APPDATA%\com.floatingtodo.desktop\floating-todo.db`

</details>

<details>
<summary><strong>Expand: System Architecture &amp; Core User Flow Diagrams</strong></summary>

<br />

> Explore the **[Interactive Architecture & User Flow Diagram](https://stupidwolfchen.github.io/FloatPlan/diagram.html)** to inspect modules and data flow.

<a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html?view=arch">
  <img src="docs/diagrams/arch-light.svg#gh-light-mode-only" alt="Floating Todo System Architecture (Light)" width="100%" />
  <img src="docs/diagrams/arch-dark.svg#gh-dark-mode-only" alt="Floating Todo System Architecture (Dark)" width="100%" />
</a>

<br />

<a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html?view=flow">
  <img src="docs/diagrams/flow-light.svg#gh-light-mode-only" alt="Floating Todo Core User Flow (Light)" width="100%" />
  <img src="docs/diagrams/flow-dark.svg#gh-dark-mode-only" alt="Floating Todo Core User Flow (Dark)" width="100%" />
</a>

</details>

<div align="center">
  <sub>Built with Tauri v2 · Rust · React 19 · TypeScript · Tailwind CSS · <a href="LICENSE">MIT License</a> · <a href="https://github.com/stupidwolfchen/FloatPlan/issues">Report an Issue</a></sub>
</div>
