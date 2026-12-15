<div align="center">
  <img src="src-tauri/icons/128x128.png" width="76" alt="微澜待办 Floating Todo" />
  <h1>微澜待办 · Floating Todo</h1>
  <p><strong>把今日浮在手边，让专注泛起微澜。</strong></p>
  <p>一款轻量、纯本地的桌面悬浮专注与待办伴侣（macOS &amp; Windows）。<br />贴边悬浮时间胶囊、一句话速记、周期任务与日历、离线白噪音、水彩复盘海报，可选接入 AI 工具。</p>

  <p>
    <strong>简体中文</strong> | <a href="README.en.md">English</a> | <a href="https://stupidwolfchen.github.io/FloatPlan">在线体验</a> | <a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html">交互架构图</a> | <a href="CHANGELOG.md">完整日志</a>
  </p>

  <p>
    <a href="https://stupidwolfchen.github.io/FloatPlan">
      <img src="https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E4%BA%A4%E4%BA%92%E4%BD%93%E9%AA%8C-Web%20%E5%AE%9E%E6%97%B6%E9%A2%84%E8%A7%88-0EA5E9?style=for-the-badge&logo=googlechrome&logoColor=white" alt="在线交互体验" />
    </a>
    &nbsp;
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest">
      <img src="https://img.shields.io/badge/%E4%B8%8B%E8%BD%BD%20v0.1.7-GitHub%20Releases-10B981?style=for-the-badge&logo=github&logoColor=white" alt="下载最新版" />
    </a>
  </p>

  <p>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest"><img src="https://img.shields.io/github/v/release/stupidwolfchen/FloatPlan?style=flat-square&color=10B981" alt="Latest Release" /></a>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases"><img src="https://img.shields.io/github/downloads/stupidwolfchen/FloatPlan/total?style=flat-square&color=0EA5E9" alt="Downloads" /></a>
    <img src="https://img.shields.io/badge/Platform-macOS%20Universal%20%7C%20Windows%20x64-64748B?style=flat-square" alt="macOS Universal & Windows x64" />
    <img src="https://img.shields.io/badge/Storage-Local%20SQLite-059669?style=flat-square" alt="Local SQLite" />
    <a href="#ai-工具接入可选"><img src="https://img.shields.io/badge/AI--Ready-MCP%20%7C%20CLI%20%7C%20REST-6366F1?style=flat-square" alt="AI-Ready: MCP | CLI | REST" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-38BDF8?style=flat-square" alt="License: MIT" /></a>
  </p>

  <br />
  <img src="docs/assets/floatplan-workflow-demo.gif" alt="微澜 RippleDesk 主要功能连续操作演示" width="520" />
  <p><sub>一句速记 → 子步骤勾选 → 悬浮时间胶囊 → 日历与水彩复盘长图 → 精简 4 标签设置与暗色切换</sub></p>
</div>

## 目录

- [功能介绍](#功能介绍)
- [macOS 开发入门](#macos-开发入门)
- [Windows 开发入门](#windows-开发入门)
- [升级历史](#升级历史)

---

## 功能介绍

### 核心体验

- **悬浮时间胶囊 & 贴边定时轻探**：一键把主面板收成半透明胶囊贴在屏幕边缘，全屏工作区之上稳定悬浮不抢焦点；贴边隐藏后会按设定间隔自动轻探几秒再柔和收回，不打断打字。
- **真实位置 1:1 预览**：在设置页调整胶囊尺寸、预览「贴边定时轻探」或「休息/任务提醒」时，直接在桌面真实胶囊位置弹出非激活、可鼠标穿透的实景预览，所见即所得。
- **一句话极速录入（`Alt + Space`）**：像聊天一样输入 `每周五 17:00 同步发布日志 必做 30m`，自动识别优先级、时间、时长与重复周期；支持柔和 3 档标签（必做 / 常规 / 稍后）或 `P0–P3`。
- **子步骤、日历与全栈周期任务**：任务可拆分子步骤并拖拽排序；支持每日、工作日（自动跳过周末）与每周指定日期+提醒时间，完成后自动续期并在日历视图展示未来排期。
- **沉浸环境音 & 水彩复盘海报**：内置本地合成微雨 / 溪流 / 林风三款离线白噪音与一键「投屏免打扰」；「轨迹」页支持导出手机 `3:4` 与电脑 `16:9` 双版式水彩复盘长图，下班还有温暖的「今日收工」小结。
- **精简 4 标签设置 & 纯本地隐私**：设置页按功能收口为「外观 / 胶囊 / 提醒 / 通用」4 个标签，内置 8 套亮暗护眼主题与 5 套字体；数据存于本地 SQLite 并自动保留 7 天快照，零账号、零云端、零遥测。

### 常用快捷键

均可在 **「设置 → 通用」** 中自定义：

| 默认快捷键 | 说明 |
| --- | --- |
| `Alt + Space` | 呼出 / 隐藏一句话极速录入 |
| `Alt + M` | 切换主面板 / 悬浮时间胶囊 |
| `Alt + L` | 开关鼠标穿透锁定（按需启用） |

### 架构与更多实机演示

> 推荐打开 **[交互式架构与操作路径图解](https://stupidwolfchen.github.io/FloatPlan/diagram.html)** 点击模块查看完整链路，或前往 **[在线体验页](https://stupidwolfchen.github.io/FloatPlan)** 免安装试玩。

<details>
<summary><strong>展开查看：系统架构图 &amp; 核心操作路径图</strong></summary>

<br />

<a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html?view=arch">
  <img src="docs/diagrams/arch-light.svg#gh-light-mode-only" alt="微澜 RippleDesk 系统架构图（浅色）" width="100%" />
  <img src="docs/diagrams/arch-dark.svg#gh-dark-mode-only" alt="微澜 RippleDesk 系统架构图（深色）" width="100%" />
</a>

<br />

<a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html?view=flow">
  <img src="docs/diagrams/flow-light.svg#gh-light-mode-only" alt="微澜 RippleDesk 核心操作路径图（浅色）" width="100%" />
  <img src="docs/diagrams/flow-dark.svg#gh-dark-mode-only" alt="微澜 RippleDesk 核心操作路径图（深色）" width="100%" />
</a>

</details>

<details>
<summary><strong>展开查看：6 组单项功能 GIF 片段</strong></summary>

<br />

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/demo_01_capsule_switch.gif" alt="一收一放的时间胶囊" width="240" /><br />
      <sub><strong>01 · 时间胶囊</strong><br />贴边收起、定时轻探与优先级联动配色</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_02_quick_capture_nlp.gif" alt="一句话快速记录" width="240" /><br />
      <sub><strong>02 · 一句话速记</strong><br />自然语言与标签双向实时联动</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_03_subtask_ripple.gif" alt="子步骤拖拽与露珠反馈" width="240" /><br />
      <sub><strong>03 · 子步骤与微澜反馈</strong><br />拖拽排序、渐进展开与轻柔勾选反馈</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/demo_05_calendar_view.gif" alt="日历跨天排期" width="240" /><br />
      <sub><strong>04 · 日历与周期推演</strong><br />纵览每日排期与未来周期预计</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_04_trajectory_theme.gif" alt="专注轨迹与夜露暗色" width="240" /><br />
      <sub><strong>05 · 轨迹复盘与水彩海报</strong><br />7/30 日节律洞察与双版式图文分享</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_06_rhythm_and_settings.gif" alt="今日专注看板与 8 套主题" width="240" /><br />
      <sub><strong>06 · 专注看板与 8 套主题</strong><br />圆形双色主题盘、5 套字体与通透度调节</sub>
    </td>
  </tr>
</table>

</details>

<details id="ai-工具接入可选">
<summary><strong>展开查看：AI 工具接入（MCP / CLI / 本地 API，可选）</strong></summary>

<br />

在 **「设置 → 通用 → AI 工具接入」** 开启开关即可，让 Claude Code、Cursor、Claude Desktop、Codex 或本地脚本直接读写当日任务并同步到桌面胶囊（全部经由运行中的桌面服务通信，不离线直写数据库）：

- **MCP Server**（`floatplan mcp`，内置 13 个工具；设置页可一键复制完整路径 JSON）：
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
- **CLI**（支持 `--json`）：
  ```bash
  floatplan cli summary --json
  floatplan cli add "重构鉴权流程" --subtask "更新 Token 解析" --subtask "补充测试" --json
  floatplan cli done <task_id> --json
  ```
- **本地 HTTP API**：`http://127.0.0.1:21740/api/v1`（端口 `21740–21760`，Bearer Token 存于 `<app_data_dir>/api.json`）。
- **现成 Agent Skill**：将 [`skills/floatplan/SKILL.md`](skills/floatplan/SKILL.md) 导入 AI 编程助手即可使用。

</details>

---

## macOS 开发入门

> **只想直接使用？** 前往 [GitHub Releases](https://github.com/stupidwolfchen/FloatPlan/releases/latest) 下载 `RippleDesk_*_universal.dmg`（同时支持 Apple Silicon 与 Intel）拖入「应用程序」。开源应用暂未公证，如首次打开提示「已损坏/无法验证开发者」，终端执行 `xattr -cr /Applications/RippleDesk.app` 即可。

### 1. 环境准备

- **Xcode 命令行工具**：`xcode-select --install`
- **Node.js 22+**：推荐使用 `brew install node@22` 或 `nvm`
- **Rust 工具链**：`curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`
- **Tauri CLI v2**：`cargo install tauri-cli --version "^2"`

### 2. 克隆与启动

```bash
git clone https://github.com/stupidwolfchen/FloatPlan.git
cd FloatPlan
npm install
cargo tauri dev     # 启动桌面端热重载开发模式
```

### 3. 测试与打包

```bash
npm test                                        # 运行前端单元测试
cargo test --manifest-path src-tauri/Cargo.toml # 运行 Rust 后端测试
cargo tauri build                               # 构建当前架构 .app / .dmg
cargo tauri build --target universal-apple-darwin # 构建 Apple Silicon + Intel 通用包
```

- **本地数据目录**：`~/Library/Application Support/com.floatplan.desktop/floatplan.db`

---

## Windows 开发入门

> **只想直接使用？** 前往 [GitHub Releases](https://github.com/stupidwolfchen/FloatPlan/releases/latest) 下载 `RippleDesk_*_x64-setup.exe` 或 `RippleDesk_*_x64_en-US.msi` 双击安装。如遇 SmartScreen 提示，点击 **「更多信息」→「仍要运行」**。

### 1. 环境准备

- **Visual Studio C++ 构建工具**：安装 [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)，勾选 **「使用 C++ 的桌面开发」**
- **WebView2 Runtime**：Windows 11 默认自带；Windows 10 如未安装可从微软官网安装 Evergreen Runtime
- **Node.js 22+**：安装 [Node.js LTS](https://nodejs.org/)
- **Rust 工具链**：运行 [rustup-init.exe](https://rustup.rs/)（选择 MSVC 工具链）
- **Tauri CLI v2**：在 PowerShell 中执行 `cargo install tauri-cli --version "^2"`

### 2. 克隆与启动

```powershell
git clone https://github.com/stupidwolfchen/FloatPlan.git
cd FloatPlan
npm install
cargo tauri dev     # 启动桌面端热重载开发模式
```

### 3. 测试与打包

```powershell
npm test                                        # 运行前端单元测试
cargo test --manifest-path src-tauri/Cargo.toml # 运行 Rust 后端测试
cargo tauri build                               # 生成 .exe (NSIS) 与 .msi 安装包
```

- **本地数据目录**：`%APPDATA%\com.floatplan.desktop\floatplan.db`

---

## 升级历史

> **无损升级说明**：从任意旧版本（包括早期 `FloatPlan`）覆盖安装升级，底层目录（`com.floatplan.desktop`）与本地 SQLite 数据库、7 天自动备份均 **100% 自动继承**。完整记录见 [CHANGELOG.md](CHANGELOG.md)。

| 版本 | 日期 | 核心更新摘要 |
| --- | --- | --- |
| **v0.1.6** | 2026-12-14 | 新增 `daily_focus_logs` 每日专注时长按跨日结转点自动归零、子任务全完成双向自动联动主任务（可在通用设置开关）、今日面板「未来 7 天规划」分组、日历历史日期已完成/未完成回溯与完整月历日期选择器（含 `+1月`）；彻底修复悬浮胶囊默认锁死左贴边与拖拽回弹、图文分享「复制图片」字体重叠，并补齐跨平台 CI 校验与发布流水线。 |
| **v0.1.5** | 2026-12-13 | 精简设置页为 4 大功能标签；胶囊尺寸、贴边轻探与休息/任务提醒预览统一在真实胶囊位置弹出且严格非激活/可穿透；轨迹海报重绘为手机 `3:4` + 电脑 `16:9` 水彩双版式；修复三档胶囊悬停工具栏换行与滚动条、macOS 导出/备份卡死及输入法候选框遮挡，完成全链路体验审计修复。 |
| **v0.1.4** | 2026-12-12 | 新增可交互新手示范与 30 秒速查卡、全栈周期任务（每日/工作日/每周）与日历未来推演、离线白噪音（微雨/溪流/林风）、一键投屏免打扰、边缘贴边定时轻探与「今日收工」退出仪式；根治 macOS 胶囊快速展开裁切问题。 |
| **v0.1.3** | 2026-12-11 | 品牌焕新为「微澜 RippleDesk」；Apple Bento 视觉重构与 8 套对比度校准主题、5 套字体；新增日历视图、轨迹复盘与水彩隐私分享海报、胶囊优先级配色联动、自然语言与标签双向同步及 1 小时最近删除撤回。 |
| **v0.1.2** | 2026-12-09 | 发布跨平台桌面悬浮计划与 4 项并行专注工具（macOS Universal & Windows x64），支持 `Alt + Space` 速记、全屏悬浮时间胶囊、本地 SQLite 7 天备份及 MCP / CLI / 本地 REST API。 |

---

<div align="center">
  <sub>基于 Tauri v2 · Rust · React 19 · TypeScript · Tailwind CSS 构建 · <a href="LICENSE">MIT License</a> · <a href="https://github.com/stupidwolfchen/FloatPlan/issues">问题反馈</a></sub>
</div>
