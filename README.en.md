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
    <strong><a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest">Download v0.2.0 Free</a></strong> ·
    <strong><a href="https://stupidwolfchen.github.io/FloatPlan">Try Live Web Demo</a></strong> ·
    <a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html">Architecture Diagram</a> ·
    <a href="CHANGELOG.md">Changelog</a> ·
    <a href="README.md">简体中文</a>
  </p>

  <br />
  <img src="docs/assets/screenshot-focus-capsule.png" alt="Floating Todo v0.2.0 Focus Capsule" width="460" />
  <p><sub><strong>v0.2.0 Optical Focus Capsule</strong>: 3 low-power WebGL presets (Celadon / Mist / Neon), calm static progress rail, and zero-copy watercolor companion pet above fullscreen Spaces</sub></p>
</div>

## Why Floating Todo?

Desktop to-do apps usually fail in one of two ways: **cluttering your workspace or disappearing into the tray until forgotten**. Built with **Rust + Tauri v2 + local SQLite**, Floating Todo solves both while doubling as a multi-agent coding HUD:

- **Anti-Anxiety Edge-Docked Focus (Multi-Window & ADHD Friendly)**: Collapse your list into a translucent Focus Capsule that stays above fullscreen Spaces without stealing focus. Version 0.2.0 introduces a **unified 3-preset × Light/Dark design token system (Celadon / Mist / Neon) synced with low-power WebGL capsule optics**, a calm static bottom progress rail, **watercolor companion pets (Lanzai / Tuanzi / Ata) with zero-copy corner peeking and Quick Capture perching**, a unified 4-tab main panel, Weekly Planner with an Anytime tray, `Alt + Space` plain-language Quick Capture, screen-on real focus tracking, lunch-break quiet hours (`12:00–13:30`), offline soundscapes, and gallery-paper locked (`#F9F7F2`) watermark-free `3:4` / `16:9` Echo recap posters.
- **Local-First Refuge After Microsoft To Do's 2027 Retirement**: With Microsoft To Do retiring on **June 30, 2027** (and no Planner replacement for personal accounts), Floating Todo keeps 100% of your data in local SQLite with 7-day automatic snapshots — **zero account, zero subscription, zero cloud lock-in, 100% offline-ready**.
- **Native Floating HUD for Parallel AI Coding Agents**: Auto-discovers local Claude Code, Cursor, Codex, Antigravity, WorkBuddy, QCode, Trae, and Windsurf sessions to surface *running / waiting-for-approval / done* pulse states in the panel header and Focus Capsule with 1-click jump back to the source window — backed by a **13-tool MCP Server (`floatplan mcp`), CLI, local REST API**, and 7 anti-spam toggles.

---

## Download & Install

> Grab the latest installer from **[GitHub Releases](https://github.com/stupidwolfchen/FloatPlan/releases/latest)** — free, zero-account, and ready out of the box, or try the **[Live Web Demo](https://stupidwolfchen.github.io/FloatPlan)** (built from the exact same codebase) with zero install.

| Platform | Direct Installer (v0.2.0) | First-Launch Tip (Unsigned Open-Source Build) |
| --- | --- | --- |
| **macOS** (Apple Silicon & Intel Universal) | [`Floating.Todo_0.2.0_universal.dmg`](https://github.com/stupidwolfchen/FloatPlan/releases/download/v0.2.0/Floating.Todo_0.2.0_universal.dmg) | Follow the **3-step Gatekeeper unblock** below (open-source build prior to Apple notarization) |
| **Windows** (Windows 10 / 11 x64) | [`Floating.Todo_0.2.0_x64-setup.exe`](https://github.com/stupidwolfchen/FloatPlan/releases/download/v0.2.0/Floating.Todo_0.2.0_x64-setup.exe) / [`.msi`](https://github.com/stupidwolfchen/FloatPlan/releases/download/v0.2.0/Floating.Todo_0.2.0_x64_en-US.msi) | If Windows SmartScreen prompts, click **More info → Run anyway** |

**macOS First-Launch 3-Step Unblock**:
1. **Install**: Open the `.dmg` and drag **Floating Todo** into **Applications**.
2. **Allow in System Settings (no Terminal)**: If macOS says the developer cannot be verified, dismiss the dialog, open **System Settings → Privacy & Security**, scroll down, and click **Open Anyway**.
3. **Or 1-line Terminal unblock**:
   ```bash
   xattr -cr "/Applications/Floating Todo.app"
   ```

---

## v0.2.0 Real App Screenshots

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/screenshot-main-panel.png" alt="Floating Todo v0.2.0 Unified 4-Tab Main Panel" width="260" /><br />
      <sub><strong>Unified 4-Tab Main Panel</strong><br />Top patrolling pet, active focus strip, subtask progress &amp; persistent quick-capture dock</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/screenshot-calendar-week.png" alt="Floating Todo v0.2.0 Weekly Planner and Anytime Tray" width="260" /><br />
      <sub><strong>Weekly Planner &amp; Anytime Tray</strong><br />Day/Full-week toggle, daily hour load bar, cross-day drag rescheduling &amp; flexible inbox</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/screenshot-trajectory.png" alt="Floating Todo v0.2.0 Journey Review and Rhythm" width="260" /><br />
      <sub><strong>Journey &amp; Watercolor Share</strong><br />Screen-on focus stats, P0 completion rate, 7-day rhythm &amp; 1-click recap cards</sub>
    </td>
  </tr>
</table>

<details>
<summary><strong>Expand: Settings Hub, Animated Clips &amp; Default Global Shortcuts</strong></summary>

<br />

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/screenshot-settings.png" alt="Floating Todo v0.2.0 Settings Hub" width="240" /><br />
      <sub><strong>3-Preset Dual-Mode Settings Hub</strong><br />Celadon / Mist / Neon Light &amp; Dark presets, watercolor pets, capsule layout &amp; AI Squad</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_01_capsule_switch.gif" alt="Edge-docked Focus Capsule & periodic peek" width="240" /><br />
      <sub><strong>Edge-Peeking Focus Capsule</strong><br />Floats above fullscreen Spaces with timed + anytime mini-schedule</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_02_quick_capture_nlp.gif" alt="Alt+Space plain-language Quick Capture" width="240" /><br />
      <sub><strong>Alt + Space Quick Capture</strong><br />Plain-language parsing with conflict checks &amp; 4-tier priorities</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_03_subtask_ripple.gif" alt="Subtasks drag reorder and ripple feedback" width="240" /><br />
      <sub><strong>Subtasks &amp; Two-Way Sync</strong><br />Drag-to-reorder steps with auto-complete toggle</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_04_trajectory_theme.gif" alt="Journey insights & watercolor recap poster" width="240" /><br />
      <sub><strong>Watercolor Recap Posters</strong><br />Export watermark-free 3:4 mobile &amp; 16:9 desktop recap cards</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/floatplan-workflow-demo.gif" alt="Floating Todo end-to-end feature workflow demo" width="240" /><br />
      <sub><strong>End-to-End Workflow</strong><br />Capture → Subtasks → Capsule → Recap Poster → AI Squad HUD</sub>
    </td>
  </tr>
</table>

**Default Global Shortcuts** (customizable in **Settings → General & Data**):

| Shortcut | Action |
| --- | --- |
| `Alt + Space` | Open / hide Quick Capture |
| `Alt + M` | Toggle Main Panel / Focus Capsule |
| `Alt + L` | Toggle click-through lock (opt-in) |

</details>

---

## AI Coding Agent HUD: MCP · AI Squad · CLI

Running parallel sessions in Claude Code, Cursor, Codex, Antigravity, WorkBuddy, QCode, Trae, Windsurf, or local scripts? Enable **Settings → AI Squad** to turn Floating Todo into a lightweight **multi-agent desktop supervisor**:

- **AI Squad Supervisor**: Auto-discovers locally installed AI coding tools and reflects *running / waiting-for-approval / done* states cleanly in the panel header and Focus Capsule, with **7 granular feature-dimension switches** (master switch, auto-discovery, short-turn anti-spam filtering, long-task celebration, etc.).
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
| **v0.2.0** | 2026-12-23 | **Unified 3-Preset × Light/Dark Design Token System** (Celadon / Mist / Neon across 6 WCAG-audited palettes, anti-flicker boot, and automatic legacy preference migration); **Low-Power WebGL Capsule Optics & Calm Progress Rail** (live shader uniforms synced with presets, audio FFT breathing, removed bottom gliding aurora trail for a calm static rail); **Watercolor Companion Trio & Rive Runtime** (zero-copy corner peeking + Quick Capture perching); **Gallery-Paper Locked Echo Poster** (`#F9F7F2` in both light and dark modes) and blur-free cross-WebView HUD rendering. |
| **v0.1.8** | 2026-12-20 | **Redesigned Focus Capsule & Corner-Peeking Pet** (zero-copy top-right expression state machine, auto-mirror on right edge, click-to-pet / double-click hearts / long-press feed, DND auto-hide, timed + anytime mini-schedule split); **unified borders, high-contrast light/dark theme palette & custom system tray icons**; **upgraded Calendar Weekly Planner** (day/full-week toggle, daily hour load bar, cross-day drag rescheduling, and Anytime flexible tray); **hardened Quick Capture NLP** (half-open `[start, start+dur)` conflict detection, bare weekday disambiguation, fuzzy slot stripping); **same-source Tauri + Web Demo build pipeline** and Windows Rust CI fix. |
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
npm run build:demo                                # sync single-file Web Demo into docs/index.html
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
npm run build:demo                                # sync single-file Web Demo into docs/index.html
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
