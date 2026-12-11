<div align="center">
  <img src="src-tauri/icons/128x128.png" width="76" alt="RippleDesk (微澜)" />
  <h1>RippleDesk · 微澜</h1>
  <p><strong>Keep today gently afloat. Turn focus into quiet ripples.</strong></p>
  <p>A calm, local-first floating daily focus companion for macOS &amp; Windows.<br />Zero-distraction Focus Capsule, 8 eye-friendly themes, and optional MCP / CLI / Local API integration.</p>

  <p>
    <a href="README.md">简体中文</a> | <strong>English</strong> | <a href="https://stupidwolfchen.github.io/FloatPlan">Live Demo</a> | <a href="CHANGELOG.md">Changelog</a>
  </p>

  <p>
    <a href="https://stupidwolfchen.github.io/FloatPlan">
      <img src="https://img.shields.io/badge/Try%20Live%20Demo-Interactive%20Web%20Preview-0EA5E9?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Try Live Demo" />
    </a>
    &nbsp;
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

## Live Preview & Visual Highlights

> 👉 **Try before you install**: Open the **[RippleDesk Live Interactive Demo](https://stupidwolfchen.github.io/FloatPlan)** to click through the Focus Capsule, Focus Board, themes, and settings right in your browser.

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_01_capsule_switch.gif" alt="Focus Capsule with priority tint & smooth collapse" width="240" /><br />
      <sub><strong>01 · Focus Capsule</strong><br />Edge-dock collapse, priority colors &amp; anti-misfire hover</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_02_quick_capture_nlp.gif" alt="Quick Capture live NLP linkage" width="240" /><br />
      <sub><strong>02 · Quick Capture</strong><br />Plain-language input synced with priority &amp; time chips</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_03_subtask_ripple.gif" alt="Subtasks drag reorder and ripple feedback" width="240" /><br />
      <sub><strong>03 · Subtasks &amp; Ripples</strong><br />Drag-to-reorder steps with gentle completion feedback</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_05_calendar_view.gif" alt="Calendar view cross-day scheduling" width="240" /><br />
      <sub><strong>04 · Calendar View</strong><br />Cross-day overview; deferring to tomorrow stays in sync</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_04_trajectory_theme.gif" alt="Trajectory review and dark theme" width="240" /><br />
      <sub><strong>05 · Trajectory &amp; Dark Mode</strong><br />7/30-day rhythm insights &amp; 1-click Markdown review</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/en/demo_06_rhythm_and_settings.gif" alt="Today Focus Board and 8 themes" width="240" /><br />
      <sub><strong>06 · Focus Board &amp; 8 Themes</strong><br />Daily focus ring, 5 font presets &amp; opacity tuning</sub>
    </td>
  </tr>
</table>

## Highlights

- **Focus Capsule & macOS Fullscreen Overlay** — Collapse the panel into a translucent edge-docked capsule that floats above macOS fullscreen Spaces without stealing focus. Border, subtle glow, and progress rail automatically match task priority, with hover-intent debounce to prevent accidental triggers.
- **Instant Quick Capture (`Alt + Space`)** — Type naturally (e.g., `tomorrow 14:00-16:00 Draft plan 1.5h !high`) and watch priority and time chips sync live. Uses calm 3-tier labels (*Must-do / Regular / Later*) by default, with optional `P0–P3` mode.
- **Parallel Focus & Subtasks** — Track up to 4 parallel focus tasks, break big items into draggable subtasks, check progress in Today's Focus Board, and recover accidental deletes within 1 hour.
- **Calendar, Trajectory & Inline Reminders** — Browse daily/future schedules in Calendar, review 7/30-day focus rhythms with 1-click Markdown export in Trajectory, and receive task/break alerts as quiet inline banners instead of intrusive popups.
- **8 Eye-Friendly Themes & 100% Local-First** — 4 light and 4 dark contrast-audited themes (default Warm Porcelain & Misty Forest), 5 font presets, Auto/EN/中文 UI, and local SQLite storage with 7-day automatic backups. No account, no cloud, zero telemetry.

## Download & Install

Grab the latest build from **[GitHub Releases](https://github.com/stupidwolfchen/FloatPlan/releases/latest)**:

- **macOS (Universal — Apple Silicon & Intel)**: Download `RippleDesk_*_universal.dmg` and drag `RippleDesk.app` to **Applications**.
- **Windows (x64)**: Download `RippleDesk_*_x64-setup.exe` or `RippleDesk_*_x64_en-US.msi` and run the installer.

> **First-Launch Tip**:
> - **macOS**: Because this open-source app is unsigned, run `xattr -cr /Applications/RippleDesk.app` in Terminal if Gatekeeper blocks first launch (or allow it in *System Settings → Privacy & Security*).
> - **Windows**: Click **More info → Run anyway** if SmartScreen prompts.
> - **Upgrading from FloatPlan**: The app identifier (`com.floatplan.desktop`) and local SQLite path remain unchanged—your existing data and 7-day backups carry over automatically.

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

- **MCP Server** (`floatplan mcp` — 12 built-in tools for tasks, subtasks & daily summary; 1-click full-path JSON copy in Settings):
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
- **Links**: [Live Demo](https://stupidwolfchen.github.io/FloatPlan) · [Changelog](CHANGELOG.md) · [Issues](https://github.com/stupidwolfchen/FloatPlan/issues) · [MIT License](LICENSE)
