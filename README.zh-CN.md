<div align="center">
  <img src="src-tauri/icons/128x128.png" width="72" alt="FloatPlan" />
  <h1>FloatPlan</h1>
  <p>磨砂玻璃质感的桌面悬浮计划与并行专注工具（macOS &amp; Windows），为同时驱动多个 AI 智能体与异步任务的人而设计，原生支持 <strong>MCP、CLI 与本地 HTTP API</strong> 接入。</p>

  <p>
    <a href="README.md">English</a> | <strong>简体中文</strong>
  </p>

  <p>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest">
      <img src="https://img.shields.io/badge/%E4%B8%8B%E8%BD%BD%E6%9C%80%E6%96%B0%E7%89%88-GitHub%20Releases-0EA5E9?style=for-the-badge&logo=github&logoColor=white" alt="下载最新版" />
    </a>
  </p>

  <p>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest"><img src="https://img.shields.io/github/v/release/stupidwolfchen/FloatPlan?style=flat-square&color=24C8D8" alt="Latest Release" /></a>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases"><img src="https://img.shields.io/github/downloads/stupidwolfchen/FloatPlan/total?style=flat-square&color=0EA5E9" alt="Downloads" /></a>
    <a href="#ai-工具接入"><img src="https://img.shields.io/badge/AI--Ready-MCP%20%7C%20CLI%20%7C%20REST-8B5CF6?style=flat-square" alt="AI-Ready: MCP | CLI | REST" /></a>
    <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-64748B?style=flat-square" alt="macOS & Windows" />
    <img src="https://img.shields.io/badge/Storage-Local%20SQLite-10B981?style=flat-square" alt="Local SQLite" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-38BDF8?style=flat-square" alt="License: MIT" /></a>
  </p>

  <img src="docs/assets/floatplan-demo.gif" alt="FloatPlan 12 秒演示" width="760" />

  <details>
    <summary><strong>▶ 观看 28 秒完整介绍视频</strong></summary>
    <br />

https://github.com/user-attachments/assets/0beed6bd-a968-4140-892f-3630bc1949f2

    <p><a href="docs/assets/floatplan-intro.mp4">本地 MP4</a></p>
  </details>
</div>

## 为什么需要 FloatPlan？专为 AI 时代多任务并行而生

有了 AI 智能体，一天的工作方式变了：你让编码 Agent 跑着，同时有一个长时间的 LLM 任务和一条 CI 流水线，自己还在 Review 另一个 PR。传统待办工具默认「一次只做一件事」，FloatPlan 默认你不是——而且让你的 AI 助手也能直接参与任务协同。

> **定位说明**：FloatPlan 不试图替代 Notion、Linear 或 Obsidian 做重型项目管理，而是它们的**「桌面执行层」**——轻量、纯本地、全屏置顶，不仅帮你盯紧此刻并行的 1–4 件活，还能让外部 AI 工具直接读写你的任务与子任务进度。

| AI 时代的痛点 | FloatPlan 的解法 |
| --- | --- |
| **同时驱动 3–4 个 Agent / 异步任务**，不知道下一个该回到哪个线程。 | **4 项并行专注**，配合常驻的**时间胶囊**：一键秒切进行中任务，实时显示倒计时 / 已用时与子任务进度。 |
| **全屏 IDE / 终端 / 浏览器**，为了看任务清单切换 Space 就打断心流。 | **macOS 全屏上方悬浮**：胶囊、极速录入与提醒浮窗稳定显示在全屏应用之上且不抢焦点；**胶囊透明度独立可调（20%–100%）**，悬停自动提亮。 |
| **跨天、模糊的异步截止时间**，任务悄悄堆积，逾期时才发现超载。 | **自然语言极速录入**（`联调接口 14:00-16:00 !p0`）、统一**时间范围选择器**，以及**跨天容量均摊条**，超载时变为珊瑚红预警。 |
| **在 AI 对话和待办软件之间来回复制粘贴拆解计划**。 | **原生 MCP Server、CLI 与本地 HTTP API**：让 Claude Code、Cursor、Codex 或终端脚本直接查询当日容量、创建带子任务的计划，并在执行中实时勾选进度到桌面胶囊。 |

所有数据保存在本地 SQLite，无需账号，无需云端，零遥测。

## 下载与安装

前往 [GitHub Releases](https://github.com/stupidwolfchen/FloatPlan/releases/latest) 下载对应平台的最新安装包：

- **macOS（Apple Silicon & Intel 通用包）**：下载 `FloatPlan_*_universal.dmg`，打开后将 `FloatPlan.app` 拖入「应用程序（Applications）」文件夹。
- **Windows（x64）**：下载 `FloatPlan_*_x64-setup.exe`（NSIS 安装包）或 `FloatPlan_*_x64_en-US.msi` 双击安装。

### macOS 首次启动与权限说明

1. **绕过未签名应用拦截（Gatekeeper）**

   由于个人开源项目暂未购买 Apple 开发者公证证书，首次打开时 macOS 可能会提示 **「FloatPlan 已损坏，无法打开」** 或 **「无法验证开发者」**。在「终端（Terminal）」执行以下命令移除隔离属性后即可正常打开：

   ```bash
   xattr -cr /Applications/FloatPlan.app
   ```

   *(或在系统提示后，前往「系统设置 → 隐私与安全性」底部点击「仍要打开」。)*

2. **权限与系统行为说明**

   - **通知权限**：用于任务开始、到期与定期休息的系统通知提醒（含「立即专注」「顺延 1h」快捷操作）。
   - **菜单栏与全屏悬浮**：默认以菜单栏形态（`LSUIElement`）运行，不占用 Dock 栏；通过非激活态 `NSPanel` 稳定悬浮于全屏应用之上，不抢占当前输入焦点。

> **Windows 提示**：首次运行未签名安装包时，若弹出 Windows SmartScreen 拦截提示，点击 **「更多信息」→「仍要运行」** 即可。

### 本地数据与自动备份

所有数据保存在本地 SQLite 数据库（`floatplan.db`）中，并自动按天保留 7 天快照至同级 `backups/` 目录：

- **macOS**：`~/Library/Application Support/com.floatplan.desktop/floatplan.db`
- **Windows**：`%APPDATA%\com.floatplan.desktop\floatplan.db`

## AI 工具接入

FloatPlan 内置本地三合一 AI 集成通道（**标准 MCP Server**、**命令行 CLI** 与 **本地 HTTP REST API**），让外部 AI 编程助手（Claude Desktop、Claude Code、Cursor、Codex 等）与自动化脚本可以安全、实时地读取每日容量负荷并管理任务与子任务。

> **使用前提**：保持 FloatPlan 桌面端运行，并在 **「设置 → 通用 → AI 工具接入」** 中开启开关。三种通道均通过运行中的桌面端服务通信（不支持离线直接读写 SQLite），未运行或未开启时会返回 `APP_NOT_RUNNING`。

| 接入方式 | 入口 / 地址 | 适用场景 |
| --- | --- | --- |
| **标准 MCP Server** | `floatplan mcp` | Claude Desktop、Claude Code、Cursor、Windsurf 等支持 MCP 协议的 AI 客户端 |
| **命令行 CLI** | `floatplan cli <command> [--json]` | 具备终端执行能力的编码 Agent、构建脚本与本地自动化工作流 |
| **本地 HTTP REST API** | `http://127.0.0.1:21740/api/v1`（`21740–21760`） | 自定义本地工具与插件集成（Bearer Token 鉴权，配置持久化于 `<app_data_dir>/api.json`） |

### 1. MCP Server（内置 12 个工具）

在 MCP 客户端中添加以下配置（也可直接在 **「设置 → 通用 → AI 工具接入」** 中一键复制带完整二进制路径的配置 JSON）：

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

所有 `floatplan cli` 子命令均支持 `--json` 结构化输出，方便 Agent 解析与脚本编排：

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

### 3. 本地 HTTP API 与现成 Agent Skill

- **仅限本机访问与鉴权**：服务仅监听 `127.0.0.1`（端口范围 `21740–21760`），请求需携带 `Authorization: Bearer <token>`；可在「设置 → 通用 → AI 工具接入」中一键复制 Base URL 与 Token，或由本地工具直接读取 `<app_data_dir>/api.json`。
- **内置 Agent Skill**：仓库已附带 [`skills/floatplan/SKILL.md`](skills/floatplan/SKILL.md)，可直接导入你的 AI 编程助手，规范其按最佳实践协作：排期前先调用 `get_daily_summary` 检查容量、复杂任务自动拆分为子任务、删除优先使用可恢复的 `soft_delete_task`、遇到 `APP_NOT_RUNNING` 时清晰提示启动桌面端。

**典型协作体验**：让 Claude Code 或 Cursor 接手一个新需求时，它先查看你今天的容量负荷，把实施步骤拆成带子任务的卡片写入 FloatPlan；随后每完成一步自动勾选子任务，你抬眼就能在屏幕顶部的时间胶囊里看到实时进度。

## 核心体验

### 1. 极速录入（`Alt + Space`）

用自然语言输入任务后回车即可；展开窗口还可点选预设或自定义跨天起止时间，与时长双向联动。

<p align="center"><img src="docs/assets/screenshot-quick-capture.png" alt="极速录入与可展开时间范围" width="560" /></p>

#### 自然语言录入语法速查

标签前后用空格分隔（不区分大小写，支持中英文符号），系统会实时解析并提取为结构化字段：

| 维度 | 支持语法 | 说明与默认行为 |
| --- | --- | --- |
| **优先级** | `!p0` / `!紧急` / `!urgent`<br />`!p1` / `!高` / `!high`<br />`!p2` / `!中` / `!med` / `!medium`<br />`!p3` / `!低` / `!low` | 支持半角 `!` 或全角 `！`；未填写时默认为 `P2` |
| **预估时长** | `45m`、`30分钟`、`15分`、`1.5h`、`2小时` | 支持整数与小数（单位支持 `h/hr/hrs/小时`、`m/min/mins/分钟/分`）；仅填时间范围（12 小时内）时自动推算时长，同时填写时以显式时长为准 |
| **日期** | `今天` / `今日` / `today`<br />`明天` / `明日` / `tomorrow`<br />`后天` | 默认为当前逻辑日（支持自定义跨日分界点，默认凌晨 `04:00` 前仍归属前一天） |
| **时间范围** | `14:00-16:30`、`10:00~12:00`、`23:00至01:00` | 支持 `:` / `：` 冒号与 `-` / `~` / `～` / `至` / `到` 分隔；结束时间早于或等于开始时间时自动跨天顺延至次日 |
| **单时间点 / 时段** | `17:30`、`午休`（12:30）、`下班`（18:00）、`今晚`（21:00） | 设为截止时间；若今天该时间已过，会自动提示并建议一键顺延至明天同时间 |

**输入示例：**

- `修复登录态 BUG 45m !p0 17:30` → 标题「修复登录态 BUG」、`P0`、45 分钟、今日 17:30 截止
- `明天 10:00~12:00 需求评审 45m` → 标题「需求评审」、明日 10:00–12:00、预估 45 分钟
- `夜间发布 23:00-01:00 !高` → 标题「夜间发布」、`P1`、自动跨午夜（120 分钟）

### 2. 主面板与跨天容量规划

- `P0`–`P3` 智能排序（逾期置顶）或手动拖拽排序。
- 顶部最多 **4 项并行专注** 条。
- 小时小数预估、开始 / 截止时间，以及把跨天任务按跨越天数均摊的**每日容量负荷条**。
- 昨日遗留任务可一键全部移入或忽略。

<p align="center"><img src="docs/assets/screenshot-main-panel.png" alt="主面板、并行专注条与容量负荷" width="340" /></p>

### 3. 时间胶囊与 macOS 全屏悬浮

主面板可收起为常驻置顶的极简胶囊。悬停显示暂停、完成、子任务与 +10m；在并行任务间秒切，不离开当前工作即可勾选子任务，并一键完结主任务。提供 `紧凑 / 标准 / 宽大` 三档尺寸。

在 macOS 上，应用以菜单栏形态（`LSUIElement`）运行，窗口基于非激活 `NSPanel`，因此能跨所有 Space 悬浮在全屏应用之上，而不会把你从当前应用里拽出来。

<p align="center"><img src="docs/assets/screenshot-focus-capsule.png" alt="时间胶囊并行切换与子任务" width="640" /></p>

### 4. 不打断思路的独立悬浮提醒

独立、可拖拽的毛玻璃提醒卡片（5 个预设位置或自定义坐标）。

- **任务开始 / 截止提醒**：同时弹出悬浮卡片**和**系统通知，支持「立即专注」「顺延 1h」。
- **定期休息提醒**：只显示悬浮卡片（可选轻提示音），**不会**发送系统通知，支持「延后 10m」。
- 面板顶部可快速静音 1 小时、2 小时、今日或持续屏蔽。

<p align="center"><img src="docs/assets/screenshot-reminder-popup.png" alt="独立悬浮提醒窗口" width="400" /></p>

### 5. 偏好设置、中英双语与本地优先

清爽的四分组设置页（`外观` / `提醒` / `快捷键` / `通用`）：

- 界面语言：**自动 (跟随系统) / 中文 / English**。
- 面板与胶囊透明度独立设置、胶囊尺寸、全屏悬浮开关、鼠标穿透锁定。
- 可自定义全局快捷键、开机自启、一键开启 AI 工具接入并复制 MCP / API 配置。
- 本地 SQLite，7 天自动快照，支持 JSON / Markdown 导出与 JSON 导入。

<p align="center"><img src="docs/assets/screenshot-settings.png" alt="四分组设置页" width="340" /></p>

## 全局快捷键

以下 3 组快捷键均可在「设置 → 快捷键」中自定义：

| 默认快捷键 | 功能 |
| --- | --- |
| `Alt + Space` | 呼出 / 隐藏极速录入 |
| `Alt + L` | 开启 / 解除鼠标穿透锁定 |
| `Alt + M` | 切换主面板 / 时间胶囊 |

## 路线图与反馈

- [x] 本地 AI 工具集成（MCP Server、CLI、本地 HTTP REST API 与 Agent Skill）
- [ ] 时间胶囊边缘磁吸与微光半隐模式
- [ ] 主面板与时间胶囊全键盘流操作
- [ ] 极速录入行内语法高亮标签与 `Cmd/Ctrl + Enter` 创建并立即专注

有功能建议或遇到 Bug？欢迎提交 [Issue](https://github.com/stupidwolfchen/FloatPlan/issues)。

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

> 推送 `v*` 标签后，[`.github/workflows/release.yml`](.github/workflows/release.yml) 会自动构建 macOS Universal（`.dmg` / `.app`）与 Windows（`.exe` / `.msi`）草稿发布。

## 开源协议

基于 [MIT License](LICENSE) 开源。
