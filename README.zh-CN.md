<div align="center">
  <img src="src-tauri/icons/128x128.png" width="72" alt="FloatPlan" />
  <h1>FloatPlan</h1>
  <p>磨砂玻璃质感的桌面悬浮计划与并行专注工具（macOS &amp; Windows），为同时驱动多个 AI 智能体与异步任务的人而设计。</p>

  <p>
    <a href="README.md">English</a> | <strong>简体中文</strong>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Tauri-v2-24C8D8?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=111" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-64748B?style=flat-square" alt="macOS & Windows" />
    <img src="https://img.shields.io/badge/UI-English%20%7C%20%E4%B8%AD%E6%96%87-7DD3FC?style=flat-square" alt="English | 中文" />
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

---

## 为什么需要 FloatPlan？专为 AI 时代多任务并行而生

有了 AI 智能体，一天的工作方式变了：你让编码 Agent 跑着，同时有一个长时间的 LLM 任务和一条 CI 流水线，自己还在 Review 另一个 PR。传统待办工具默认「一次只做一件事」，FloatPlan 默认你不是。

| AI 时代的痛点 | FloatPlan 的解法 |
| --- | --- |
| **同时驱动 3–4 个 Agent / 异步任务**，不知道下一个该回到哪个线程。 | **4 项并行专注**，配合常驻的**时间胶囊**：一键秒切进行中任务，实时显示倒计时 / 已用时与子任务进度。 |
| **全屏 IDE / 终端 / 浏览器**，为了看任务清单切换 Space 就打断心流。 | **macOS 全屏上方悬浮**：胶囊、极速录入与提醒浮窗稳定显示在全屏应用之上且不抢焦点；**胶囊透明度独立可调（20%–100%）**，悬停自动提亮。 |
| **跨天、模糊的异步截止时间**，任务悄悄堆积，逾期时才发现超载。 | **自然语言极速录入**（`联调接口 14:00-16:00 !p0`）、统一**时间范围选择器**，以及**跨天容量均摊条**，超载时变为珊瑚红预警。 |

所有数据保存在本地 SQLite，无需账号，无需云端。

## MVP 功能实操

### 1. 极速录入 · `Alt + Space`

用自然语言输入任务后回车即可。系统自动识别优先级（`!p0`）、时长、`14:00-16:00` 这样的时间范围（支持 `23:00-01:00` 跨夜）以及「今天 / 明天 / 后天」。展开窗口还可点选预设或自定义跨天起止时间，与时长双向联动。

<p align="center"><img src="docs/assets/screenshot-quick-capture.png" alt="极速录入与可展开时间范围" width="560" /></p>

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

- 界面语言：**自动（跟随系统）/ 中文 / English**。
- 面板与胶囊透明度独立设置、胶囊尺寸、全屏悬浮开关、鼠标穿透锁定。
- 可自定义全局快捷键、开机自启。
- 本地 SQLite，7 天自动快照，支持 JSON / Markdown 导出与 JSON 导入。

<p align="center"><img src="docs/assets/screenshot-settings.png" alt="四分组设置页" width="340" /></p>

## AI 工具接入

FloatPlan 提供本地三合一接入能力（需保持 FloatPlan 桌面端运行并在 **设置 → 通用 → AI 工具接入** 中开启），让 AI 编程助手与本地脚本安全读写**任务、子任务与每日容量摘要**：

- **标准 MCP Server（`floatplan mcp`）**：内置 12 个 MCP 工具（`list_tasks`、`get_daily_summary`、`create_task`、`batch_create_tasks`、`update_task`、`complete_task`、`soft_delete_task`、`restore_task`、`defer_task`、`add_subtask`、`toggle_subtask`、`delete_subtask`）。
- **命令行 CLI（`floatplan cli`）**：支持 `status`、`summary`、`list`、`add`、`batch-add`、`update`、`done`、`delete`、`restore`、`defer`、`subtask` 等子命令及 `--json` 结构化输出。
- **本地 HTTP API**：仅监听本机回环地址（`127.0.0.1:21740..21760`），通过 **Bearer Token** 鉴权；可在 **设置 → 通用** 一键复制 MCP JSON 配置、CLI 命令与 Token。

完整的 Agent Skill 模板与命令速查表见：[`skills/floatplan/SKILL.md`](skills/floatplan/SKILL.md)。

## 全局快捷键

以下 3 组快捷键均可在「设置 → 快捷键」中自定义：

| 默认快捷键 | 功能 |
| --- | --- |
| `Alt + Space` | 呼出 / 隐藏极速录入 |
| `Alt + L` | 开启 / 解除鼠标穿透锁定 |
| `Alt + M` | 切换主面板 / 时间胶囊 |

## 快速开始

### 环境要求

- **Node.js** 22+
- **Rust** 工具链与 **Tauri CLI**（`cargo-tauri` v2）

### 本地开发与打包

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
