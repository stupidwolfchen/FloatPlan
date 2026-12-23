<div align="center">
  <img src="src-tauri/icons/128x128.png" width="76" alt="Floating Todo (微澜待办)" />
  <h1>Floating Todo · 微澜待办</h1>
  <p><strong>A lightweight desktop to-do app that floats quietly at the edge of your screen so you can finish today's work with calm focus.</strong></p>

  <p>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest"><img src="https://img.shields.io/github/v/release/stupidwolfchen/FloatPlan?style=flat-square&color=10B981" alt="Latest Release" /></a>
    <img src="https://img.shields.io/badge/Platform-macOS%20Universal%20%7C%20Windows%20x64-64748B?style=flat-square" alt="macOS Universal & Windows x64" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-38BDF8?style=flat-square" alt="License: MIT" /></a>
    <a href="https://github.com/stupidwolfchen/FloatPlan/stargazers"><img src="https://img.shields.io/github/stars/stupidwolfchen/FloatPlan?style=flat-square&color=F59E0B" alt="GitHub Stars" /></a>
  </p>

  <p>
    <strong><a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest">Download v0.2.0 Free</a></strong> ·
    <strong><a href="https://stupidwolfchen.github.io/FloatPlan">Try Live Web Demo</a></strong> ·
    <a href="CHANGELOG.md">Changelog</a> ·
    <a href="README.md">简体中文</a>
  </p>

  <br />
  <img src="docs/assets/pet-storyboard.webp" alt="Floating Todo desktop companion and emotion state storyboard" width="720" />
  <p><sub>Edge-docked focus capsule, effortless capture, and optional watercolor companion pets (off by default for a clean, distraction-free workspace — enable anytime in Settings)</sub></p>
</div>

## Why Floating Todo?

Desktop to-do apps usually get in the way: **keep them open and they block your work; minimize them and you forget they exist**. Floating Todo folds into a slim, translucent Focus Capsule at the edge of your screen — built for everyday office work, studying, and creative flow:

- **Always in Sight, Never in the Way**: Collapse your list into a compact edge-docked Focus Capsule that stays calmly above fullscreen documents, spreadsheets, lectures, or calls without stealing focus.
- **One-Line Capture & Effortless Weekly Planning**: Press `Alt + Space` and type naturally (e.g., `"Tomorrow 3pm Design review 45m"`) to parse time and priority automatically. Drag tasks across days in the Weekly Planner, or park flexible items in the Anytime tray.
- **Gentle Daily Recaps & Three Eye-Friendly Themes**: Automatically tracks real screen-on focus time and exports watermark-free warm-paper recap cards. Includes **Celadon, Mist, and Neon** Light/Dark themes, offline ambient soundscapes, lunch-break quiet hours, and optional watercolor companion pets.
- **100% Local, Offline & Open Source**: Every task stays on your device in local SQLite with 7-day automatic backups — no account, no ads, no subscription.

## Download & Install

Grab the latest installer from **[GitHub Releases](https://github.com/stupidwolfchen/FloatPlan/releases/latest)**, or try the **[Live Web Demo](https://stupidwolfchen.github.io/FloatPlan)** right in your browser with zero install.

| Platform | Direct Installer (v0.2.0) | First-Launch Tip |
| --- | --- | --- |
| **macOS** (Apple Silicon & Intel Universal) | [`Floating.Todo_0.2.0_universal.dmg`](https://github.com/stupidwolfchen/FloatPlan/releases/download/v0.2.0/Floating.Todo_0.2.0_universal.dmg) | Unsigned open-source build — follow the 3-step unblock below |
| **Windows** (Windows 10 / 11 x64) | [`Floating.Todo_0.2.0_x64-setup.exe`](https://github.com/stupidwolfchen/FloatPlan/releases/download/v0.2.0/Floating.Todo_0.2.0_x64-setup.exe) / [`.msi`](https://github.com/stupidwolfchen/FloatPlan/releases/download/v0.2.0/Floating.Todo_0.2.0_x64_en-US.msi) | If SmartScreen prompts, click **More info → Run anyway** |

**macOS First-Launch 3-Step Unblock** (takes 10 seconds):
1. Open the `.dmg` and drag **Floating Todo** into **Applications**.
2. If macOS says the developer cannot be verified, dismiss the dialog, open **System Settings → Privacy & Security**, scroll down, and click **Open Anyway**.
3. Or run one Terminal line: `xattr -cr "/Applications/Floating Todo.app"`

## v0.2.0 Screenshots

<div align="center">
  <img src="docs/assets/en/screenshot-focus-capsule.png" alt="Floating Todo v0.2.0 Focus Capsule floating above desktop workspace" width="520" />
  <p><sub><strong>Edge-Docked Focus Capsule</strong>: Floats quietly above your open documents with a calm bottom progress rail</sub></p>
</div>

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/en/screenshot-main-panel.png" alt="Floating Todo v0.2.0 Today Main Panel" width="260" /><br />
      <sub><strong>Today Main Panel</strong><br />Active focus strip, subtasks &amp; quick-capture bar</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/screenshot-calendar-week.png" alt="Floating Todo v0.2.0 Weekly Planner" width="260" /><br />
      <sub><strong>Weekly Planner</strong><br />Day / week views, daily load bars &amp; cross-day drag</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/screenshot-trajectory.png" alt="Floating Todo v0.2.0 Focus Journey and Recap" width="260" /><br />
      <sub><strong>Focus Journey &amp; Recap</strong><br />Screen-on focus stats, 7-day rhythm &amp; warm-paper cards</sub>
    </td>
  </tr>
</table>

<details>
<summary><strong>Expand: Settings, Animated Demos (GIF) &amp; Default Shortcuts</strong></summary>

<br />

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/en/screenshot-settings.png" alt="Floating Todo v0.2.0 Settings Hub" width="240" /><br />
      <sub><strong>Themes &amp; Settings</strong><br />Celadon / Mist / Neon presets, pets &amp; reminders</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_01_capsule_switch.gif" alt="Switch between Main Panel and Focus Capsule" width="240" /><br />
      <sub><strong>Panel ↔ Focus Capsule</strong><br />Dock to the screen edge without breaking focus</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_02_quick_capture_nlp.gif" alt="Alt+Space plain-language Quick Capture" width="240" /><br />
      <sub><strong>Alt + Space Quick Capture</strong><br />Parses time, duration &amp; priority as you type</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_03_subtask_ripple.gif" alt="Subtasks and two-way completion sync" width="240" /><br />
      <sub><strong>Subtasks &amp; Two-Way Sync</strong><br />Check off steps and auto-complete the parent task</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_04_trajectory_theme.gif" alt="Journey insights and warm-paper recap poster" width="240" /><br />
      <sub><strong>Warm-Paper Recap Posters</strong><br />Export watermark-free 3:4 mobile &amp; 16:9 desktop cards</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/floatplan-workflow-demo.gif" alt="Floating Todo end-to-end daily workflow" width="240" /><br />
      <sub><strong>End-to-End Daily Flow</strong><br />Capture → Subtasks → Focus Capsule → Daily Recap</sub>
    </td>
  </tr>
</table>

**Default Global Shortcuts** (customizable in **Settings → General & Data**):

| Shortcut | Action |
| --- | --- |
| `Alt + Space` | Open / hide Quick Capture |
| `Alt + M` | Toggle Main Panel / Focus Capsule |
| `Alt + L` | Toggle click-through lock |

</details>

## Power Features & Developers

<details>
<summary><strong>AI Coding Agent HUD (MCP · AI Squad · CLI · Local REST API)</strong></summary>

<br />

Running parallel sessions in Claude Code, Cursor, Codex, Antigravity, WorkBuddy, QCode, Trae, or Windsurf? Enable **Settings → AI Squad** to turn Floating Todo into a lightweight multi-agent desktop supervisor:

- **AI Squad Supervisor**: Auto-discovers local AI coding sessions and shows compact *running / waiting-for-approval / done* indicators in the header and Focus Capsule with 1-click jump back to the source window and 7 anti-spam toggles.
- **Built-in MCP Server (`floatplan mcp`, 13 tools)**: Read/write tasks and subtasks, broadcast progress or approval prompts (`notify_task`), and pull daily summaries (`get_daily_summary`). One-click absolute-path JSON copy is built into Settings:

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

- **CLI, Local API & Agent Skill**:
  ```bash
  floatplan cli summary --json
  floatplan cli add "Refactor auth" --subtask "Update parser" --subtask "Run tests" --json
  floatplan cli done <task_id> --json
  ```
  - Local HTTP API: `http://127.0.0.1:21740/api/v1` (loopback-only, ports `21740–21760`, Bearer token in `<app_data_dir>/api.json`)
  - Agent Skill: Drop [`skills/floatplan/SKILL.md`](skills/floatplan/SKILL.md) into your AI coding assistant.

</details>

<details>
<summary><strong>Release History (v0.2.0 &amp; Earlier)</strong></summary>

<br />

> See [CHANGELOG.md](CHANGELOG.md) for full release notes.

| Version | Date | Highlights |
| --- | --- | --- |
| **v0.2.0** | 2026-12-23 | Unified **Celadon / Mist / Neon** Light & Dark themes with low-power capsule optics; removed bottom gliding aurora trail for a calm static progress rail; optional watercolor companion pets (off by default); gallery-paper locked (`#F9F7F2`) Echo recap posters. |
| **v0.1.8** | 2026-12-20 | Redesigned Focus Capsule with timed + anytime mini-schedule, upgraded Weekly Planner with daily load bars and cross-day drag, and hardened Quick Capture time conflict detection. |
| **v0.1.7** | 2026-12-15 | Rebranded to **Floating Todo · 微澜待办**; added screen-on real focus tracking, lunch-break quiet hours (`12:00–13:30`), optional desktop pets, and AI Squad supervisor. |
| **v0.1.6** | 2026-12-14 | Added daily focus rollover reset, bidirectional subtask auto-completion, 7-day Upcoming list, Calendar history view, and edge-docking drag fixes. |
| **v0.1.5** | 2026-12-13 | Streamlined Settings into 4 tabs, upgraded `3:4` & `16:9` watercolor recap posters, and improved IME and backup reliability. |
| **v0.1.4** | 2026-12-12 | Added recurring tasks, offline ambient soundscapes, 1-click Screen-Share DND, periodic Edge Peek, and "Wrap Up Today" ritual. |
| **v0.1.2** | 2026-12-09 | Initial macOS Universal & Windows x64 open-source release with local SQLite and 7-day automatic backups. |

</details>

<details>
<summary><strong>Developers: Build from Source &amp; Architecture Diagrams</strong></summary>

<br />

- **Prerequisites**: Node.js 22+, Rust (`rustup`), Tauri CLI v2 (`cargo install tauri-cli --version "^2"`); Xcode Command Line Tools on macOS or Visual Studio C++ Build Tools on Windows.

```bash
git clone https://github.com/stupidwolfchen/FloatPlan.git
cd FloatPlan
npm install
cargo tauri dev                                   # launch desktop app with hot reload
npm test                                          # frontend unit tests
npm run build:demo                                # sync single-file Web Demo into docs/index.html
cargo test --manifest-path src-tauri/Cargo.toml   # Rust backend tests
cargo tauri build                                 # build installers (add --target universal-apple-darwin on macOS)
```

- **Local SQLite path**:
  - macOS: `~/Library/Application Support/com.floatingtodo.desktop/floating-todo.db`
  - Windows: `%APPDATA%\com.floatingtodo.desktop\floating-todo.db`
- **Interactive Diagram**: Explore the **[System Architecture & Core User Flow Diagram](https://stupidwolfchen.github.io/FloatPlan/diagram.html)**.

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
  <sub>Built with Tauri v2 · Rust · React 19 · TypeScript · <a href="LICENSE">MIT License</a> · <a href="https://github.com/stupidwolfchen/FloatPlan/issues">Report an Issue</a></sub>
</div>
