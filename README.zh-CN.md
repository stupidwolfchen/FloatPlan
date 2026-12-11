<div align="center">
  <img src="src-tauri/icons/128x128.png" width="76" alt="微澜 RippleDesk" />
  <h1>微澜 · RippleDesk</h1>
  <p><strong>把今日浮在手边，让专注泛起微澜。</strong></p>
  <p>面向长时间、高强度与电脑打交道人群的轻盈桌面悬浮专注伴侣（macOS &amp; Windows）。<br />纯本地运行、零打扰悬浮、8 套护眼亮暗主题，并可选原生接入 MCP / CLI / 本地 HTTP API。</p>

  <p>
    <a href="README.md">English</a> | <strong>简体中文</strong> | <a href="CHANGELOG.md">更新日志</a>
  </p>

  <p>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest">
      <img src="https://img.shields.io/badge/%E4%B8%8B%E8%BD%BD%E6%9C%80%E6%96%B0%E7%89%88-GitHub%20Releases-10B981?style=for-the-badge&logo=github&logoColor=white" alt="下载最新版" />
    </a>
  </p>

  <p>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest"><img src="https://img.shields.io/github/v/release/stupidwolfchen/FloatPlan?style=flat-square&color=10B981" alt="Latest Release" /></a>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases"><img src="https://img.shields.io/github/downloads/stupidwolfchen/FloatPlan/total?style=flat-square&color=0EA5E9" alt="Downloads" /></a>
    <img src="https://img.shields.io/badge/Platform-macOS%20Universal%20%7C%20Windows%20x64-64748B?style=flat-square" alt="macOS Universal & Windows x64" />
    <img src="https://img.shields.io/badge/Storage-Local%20SQLite-059669?style=flat-square" alt="Local SQLite" />
    <a href="#ai-工具接入可选进阶"><img src="https://img.shields.io/badge/AI--Ready-MCP%20%7C%20CLI%20%7C%20REST-6366F1?style=flat-square" alt="AI-Ready: MCP | CLI | REST" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-38BDF8?style=flat-square" alt="License: MIT" /></a>
  </p>
</div>

> **名称与升级说明**：本项目原名 **FloatPlan**，现已品牌焕新为 **微澜（RippleDesk）**。安装后的应用名称升级为 `RippleDesk`，但仓库地址与底层应用标识（`com.floatplan.desktop`）保持不变，旧版用户的本地数据库与 7 天自动备份将**无损平滑继承**。

## 真实桌面效果一览

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/demo_01_capsule_switch.gif" alt="一收一放的时间胶囊" width="240" /><br />
      <sub><strong>01 · 一收一放的时间胶囊</strong><br />一键贴边收起，优先级联动配色与防误触悬停</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_02_quick_capture_nlp.gif" alt="一句话快速记录" width="240" /><br />
      <sub><strong>02 · 一句话快速记录</strong><br />自然语言与下方轻重/时间标签双向实时联动</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_03_subtask_ripple.gif" alt="拆成小步与露珠反馈" width="240" /><br />
      <sub><strong>03 · 子步骤拖拽与露珠反馈</strong><br />渐进展开、拖拽排序，每完成一步都有轻柔微光</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/demo_05_calendar_view.gif" alt="日历跨天排期" width="240" /><br />
      <sub><strong>04 · 日历跨天排期</strong><br />纵览每日开始与截止，顺延至明天自动同步展示</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_04_trajectory_theme.gif" alt="专注轨迹与夜露暗色" width="240" /><br />
      <sub><strong>05 · 轨迹复盘与夜露暗色</strong><br />7/30 日专注回响洞察，一键导出复盘与切换暗色</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_06_rhythm_and_settings.gif" alt="今日专注看板与 8 套主题" width="240" /><br />
      <sub><strong>06 · 今日看板与 8 套护眼主题</strong><br />今日节律环、5 套字体预设与通透度自由定制</sub>
    </td>
  </tr>
</table>

> 仓库内 [`docs/index.html`](docs/index.html) 附带完整可交互产品落地页，打开即可在浏览器中直接体验真实桌面交互。

## 为什么做「微澜」？

每天面对十几个来回切换的窗口，消息一弹、思绪一断，转眼忘了刚才做到哪一步。**微澜（RippleDesk）** 不试图替代 Notion、Linear 或 Obsidian 做重型项目管理，而是留在桌面一角的**轻量专注执行层**：

| 日常高频痛点 | 微澜的轻盈解法 |
| --- | --- |
| **窗口开得太多，切来切去容易断掉心流** | 主面板可一键收成贴边半透明**时间胶囊**，在 macOS 全屏应用之上稳定悬浮不抢焦点；边框、微弱光晕与进度条随任务优先级自动联动配色。 |
| **光标划过总误触、弹窗一弹就打断思路** | 时间胶囊内置**防误触悬停防抖**（进入 240ms / 贴边 260ms / 移出 340ms）与方向自适应展开；任务与休息提醒收敛为**胶囊与面板内联轻横幅**。 |
| **突发念头来不及整理、刺眼红点让人焦虑** | 全局快捷键 `Alt + Space` 随叫随到，默认采用温和的 **「必做 / 常规 / 稍后」** 三档轻重分级（可按需切回 `P0–P3` 开发者模式），一句话输入实时联动标签。 |
| **忙完一整天，说不清时间花在了哪里** | 内置**今日专注看板**、**日历跨天排期**与 **7 / 30 日「轨迹」复盘**（含「微澜回响」洞察与一键导出 Markdown 复盘摘要）。 |
| **从早盯屏到深夜，白底刺眼或暗色看不清** | 内置 **8 套低饱和护眼亮暗主题**（默认暖瓷白浅色 / 夜露青黛暗色），全量校准文字对比度，搭配 5 套跨平台字体预设与合理默认通透度（面板 `92%` / 胶囊 `84%`）。 |

所有数据保存在本地 SQLite，无需注册账号，无需云端同步，零遥测。

## 核心体验

### 1. 一收一放的时间胶囊与 macOS 全屏悬浮

- **优先级视觉联动**：时间胶囊边框、环境光晕、声波律动图标、底部实时进度条、轮播指示点与边缘停靠圆点，均随当前任务轻重动态切换（`P0` 珊瑚粉 / `P1` 暖琥珀 / `P2` 主题主色 / `P3` 翡翠绿）。
- **防误触与方向自适应**：悬停展开与收起加入防抖缓冲，光标无意划过不会突然弹出；吸附屏幕左/右边缘时自动按停靠方向平滑展开。
- **macOS 全屏 Space 丝滑悬浮**：应用以菜单栏形态（`LSUIElement`）运行，基于非激活态 `NSPanel` 跨所有全屏工作区悬浮且不抢占输入焦点，双击胶囊展开与跨 Space 滑动切换无裁切。
- **三档尺寸与通透度**：支持 `紧凑 / 标准 / 宽大` 三档尺寸实时预览，默认主面板 `92%`、时间胶囊 `84%`（悬停自动提亮至 `96%`），支持一键恢复默认。

### 2. 一句话极速录入（`Alt + Space`）与双向标签联动

手不离键盘，输入自然语言时下方快捷标签会实时点亮并双向联动，也可展开统一时间范围选择器按跨天起止时间排期：

| 维度 | 支持语法 | 说明与默认行为 |
| --- | --- | --- |
| **优先级** | `!p0` / `!紧急` / `!urgent`（必做）<br />`!p1` / `!高` / `!high`<br />`!p2` / `!中` / `!med` / `!medium`（常规）<br />`!p3` / `!低` / `!low`（稍后） | 支持半角 `!` 或全角 `！`；默认温和 3 档标签，可在设置中切换 `P0–P3` 模式 |
| **预估时长** | `45m`、`30分钟`、`15分`、`1.5h`、`2小时` | 支持整数与小数；仅填时间范围（12 小时内）时自动推算时长，显式时长优先 |
| **日期** | `今天` / `今日` / `today`<br />`明天` / `明日` / `tomorrow`<br />`后天` | 默认当前逻辑日（支持自定义跨日分界点，默认凌晨 `04:00` 前归属前一天） |
| **时间范围** | `14:00-16:30`、`10:00~12:00`、`23:00至01:00` | 支持 `:` / `：` 与 `-` / `~` / `～` / `至` / `到`；跨午夜自动顺延至次日 |
| **单时间点 / 时段** | `17:30`、`午休`（12:30）、`下班`（18:00）、`今晚`（21:00） | 设为截止时间；若今天已过，自动提示一键顺延至明天同时间 |

### 3. 主面板、露珠子步骤与今日专注看板

- **最多 4 项并行专注**：顶部并行专注条支持一键切换与内联勾选子步骤；主面板任务支持**非打断式「加入专注队列」**，不强行中断当前计时。
- **子步骤拖拽与渐进展开**：大任务可拆分为子步骤并拖拽调整顺序，勾选触发轻柔水滴反馈。
- **今日专注看板与 1 小时撤回抽屉**：顶部可展开今日专注节律环与已完成嫩芽；误删任务可在 1 小时内从「最近删除」抽屉一键恢复。

### 4. 日历跨天排期、轨迹复盘与无打扰提醒

- **日历视图（Calendar）**：直观查看每日与未来排期；在主面板将专注任务移到明天时，日历同步展示并自动顺延开始/截止时间。
- **轨迹复盘（轨迹 / Trajectory）**：展示「微澜回响（Ripple Echo）」洞察、7 天 / 30 天专注节奏图表与高光回顾，支持一键导出 Markdown 复盘摘要。
- **灵动岛式内联提醒**：任务开始/截止提醒与定时休息提醒统一收口至时间胶囊内联横幅与主面板提示条，告别传统独立弹窗打扰。

### 5. 8 套护眼主题、跨平台字体与中英双语

- **4 套浅色主题**：暖瓷白（`apple-light`，默认）、清露银霜（`silver-mist`）、宣纸米白（`warm-paper`）、晨雾青瓷（`celadon-light`）。
- **4 套深色主题**：夜露青黛（`forest`，默认暗色）、石墨暖灰（`graphite`）、深空钛（`apple-dark`）、静谧黑曜（`obsidian`）。
- **个性化与本地数据**：主面板顶部一键切换明暗模式；内置 5 套 macOS/Windows 字体预设与本机字体选择；界面语言支持 **自动 / 中文 / English**；本地 SQLite 自动保留 7 天快照，支持 JSON / Markdown 导出与 JSON 导入。

## 下载与安装

前往 [GitHub Releases](https://github.com/stupidwolfchen/FloatPlan/releases/latest) 下载对应平台的最新安装包：

- **macOS（Apple Silicon & Intel 通用包）**：下载 `RippleDesk_*_universal.dmg`，打开后将 `RippleDesk.app` 拖入「应用程序（Applications）」文件夹。
- **Windows（x64）**：下载 `RippleDesk_*_x64-setup.exe`（NSIS 安装包）或 `RippleDesk_*_x64_en-US.msi` 双击安装。

### macOS 首次启动与权限说明

1. **绕过未签名应用拦截（Gatekeeper）**

   由于个人开源项目暂未购买 Apple 开发者公证证书，首次打开时 macOS 可能会提示 **「RippleDesk 已损坏，无法打开」** 或 **「无法验证开发者」**。在「终端（Terminal）」执行以下命令移除隔离属性后即可正常打开：

   ```bash
   xattr -cr /Applications/RippleDesk.app
   ```

   *(或在系统提示后，前往「系统设置 → 隐私与安全性」底部点击「仍要打开」。)*

2. **权限与系统行为说明**

   - **通知权限**：用于任务开始、到期与定期休息提醒（含快捷操作）。
   - **菜单栏与全屏悬浮**：默认以菜单栏形态（`LSUIElement`）运行，不占用 Dock 栏；屏蔽不必要的右键「重新加载」与刷新快捷键，防止桌面端意外白屏。

> **Windows 提示**：首次运行未签名安装包时，若弹出 Windows SmartScreen 拦截提示，点击 **「更多信息」→「仍要运行」** 即可。

### 本地数据与自动备份

所有数据保存在本地 SQLite 数据库（`floatplan.db`）中，并自动按天保留 7 天快照至同级 `backups/` 目录（从旧版 FloatPlan 升级完全兼容，无需手动迁移）：

- **macOS**：`~/Library/Application Support/com.floatplan.desktop/floatplan.db`
- **Windows**：`%APPDATA%\com.floatplan.desktop\floatplan.db`

## 全局快捷键

以下 3 组快捷键均可在「设置 → 快捷键」中自定义（界面按 macOS / Windows 自动显示对应按键符号）：

| 默认快捷键 | 功能 |
| --- | --- |
| `Alt + Space` | 呼出 / 隐藏极速录入 |
| `Alt + L` | 开启 / 解除鼠标穿透锁定（可在设置中按需启用） |
| `Alt + M` | 切换主面板 / 时间胶囊 |

## AI 工具接入（可选进阶）

如果你平时也会借助 Claude Code、Cursor、Claude Desktop、Codex 或本地脚本协同工作，微澜内置了本地三合一 AI 集成通道（**标准 MCP Server**、**命令行 CLI** 与 **本地 HTTP REST API**），让 AI 助手能够安全地查询当日容量、拆解子任务，并在执行过程中实时勾选进度同步到桌面时间胶囊。

> **使用前提**：保持桌面端运行，并在 **「设置 → 通用 → AI 工具接入」** 中开启开关。三种通道均通过运行中的桌面端本地服务通信（不离线直写 SQLite），未开启或未运行时返回 `APP_NOT_RUNNING`。

| 接入方式 | 入口 / 地址 | 适用场景 |
| --- | --- | --- |
| **标准 MCP Server** | `floatplan mcp` | Claude Desktop、Claude Code、Cursor、Windsurf 等支持 MCP 协议的 AI 客户端 |
| **命令行 CLI** | `floatplan cli <command> [--json]` | 具备终端执行能力的编码 Agent、构建脚本与本地自动化工作流 |
| **本地 HTTP REST API** | `http://127.0.0.1:21740/api/v1`（`21740–21760`） | 自定义本地工具与插件集成（Bearer Token 鉴权，配置持久化于 `<app_data_dir>/api.json`） |

### 1. MCP Server（内置 12 个工具）

在 MCP 客户端中添加以下配置（也可在 **「设置 → 通用 → AI 工具接入」** 中一键复制带完整二进制路径的配置 JSON）：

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

- **查询与容量摘要**：`list_tasks`、`get_daily_summary`
- **任务生命周期**：`create_task`、`batch_create_tasks`、`update_task`、`complete_task`、`soft_delete_task`、`restore_task`、`defer_task`
- **子任务管理**：`add_subtask`、`toggle_subtask`、`delete_subtask`

### 2. 命令行 CLI（全命令支持 `--json`）

```bash
# 检查桌面端连通性与当日容量摘要
floatplan cli status --json
floatplan cli summary --json

# 创建带子任务的计划，或通过 stdin 批量导入
floatplan cli add "重构鉴权流程" --subtask "更新 Token 解析" --subtask "补充集成测试" --json
floatplan cli batch-add --stdin --json

# 查询列表与更新任务/子任务状态
floatplan cli list --json
floatplan cli subtask toggle <subtask_id> --json
floatplan cli done <task_id> --json
floatplan cli defer <task_id> --json
```

### 3. 本地 HTTP API 与内置 Agent Skill

- **仅限本机访问与鉴权**：仅监听 `127.0.0.1`（端口 `21740–21760`），请求需携带 `Authorization: Bearer <token>`；可在设置页一键复制 Base URL 与 Token，或直接读取 `<app_data_dir>/api.json`。
- **现成 Agent Skill**：仓库附带 [`skills/floatplan/SKILL.md`](skills/floatplan/SKILL.md)，导入 AI 编程助手即可规范协作流程（先查容量、自动拆子任务、优先可恢复软删除等）。

## 版本升级历史

完整更新明细请查看 [`CHANGELOG.md`](CHANGELOG.md)：

- **微澜焕新版（Unreleased · 2026-12-11）**：品牌升级为「微澜 · RippleDesk」并启用全新水波新芽图标；Apple Bento 视觉重构与 8 套护眼亮暗主题（默认暖瓷白 / 夜露青黛）；新增日历视图、7/30 日「轨迹」复盘、时间胶囊优先级联动配色、防误触悬停防抖、边缘方向自适应展开、1 小时最近删除撤回与温和 3 档优先级；修复 macOS 全屏 Space 切换裁切与任务顺延明天后日历同步问题。
- **v0.1.2（2026-12-09）**：FloatPlan 初始发布版（macOS Universal & Windows x64），支持 4 项并行专注、时间胶囊全屏悬浮、`Alt + Space` 自然语言录入、本地 SQLite 7 天自动备份及 MCP / CLI / 本地 HTTP API 集成。

## 本地开发与打包

基于 **Tauri v2**、**Rust**（`rusqlite`）、**React 19**、**TypeScript 5.7** 与 **Tailwind CSS** 构建。

### 环境要求

- **Node.js** 22+
- **Rust** 工具链与 **Tauri CLI**（`cargo-tauri` v2）

### 运行与构建

```bash
# 1. 安装前端依赖
npm install

# 2. 启动本地开发模式
cargo tauri dev

# 3. 运行前后端测试
npm test
cargo test --manifest-path src-tauri/Cargo.toml

# 4. 构建生产安装包
cargo tauri build
```

> 推送 `v*` 标签后，[`.github/workflows/release.yml`](.github/workflows/release.yml) 会自动构建 macOS Universal（`RippleDesk.app` / `.dmg`）与 Windows x64（`.exe` / `.msi`）草稿发布。

有功能建议或遇到 Bug？欢迎提交 [Issue](https://github.com/stupidwolfchen/FloatPlan/issues)。

## 开源协议

基于 [MIT License](LICENSE) 开源。
