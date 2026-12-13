<div align="center">
  <img src="src-tauri/icons/128x128.png" width="76" alt="微澜 RippleDesk" />
  <h1>微澜 · RippleDesk</h1>
  <p><strong>把今日浮在手边，让专注泛起微澜。</strong></p>
  <p>面向高频用电脑人群的轻盈桌面悬浮专注伴侣（macOS &amp; Windows）。<br />纯本地运行、贴边定时轻探时间胶囊、离线环境音、全栈周期任务与 8 套护眼亮暗主题，并可选接入 MCP / CLI / 本地 API。</p>

  <p>
    <strong>简体中文</strong> | <a href="README.en.md">English</a> | <a href="https://stupidwolfchen.github.io/FloatPlan">在线体验</a> | <a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html">交互架构图</a> | <a href="CHANGELOG.md">更新日志</a>
  </p>

  <p>
    <a href="https://stupidwolfchen.github.io/FloatPlan">
      <img src="https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E4%BA%A4%E4%BA%92%E4%BD%93%E9%AA%8C-Web%20%E5%AE%9E%E6%97%B6%E9%A2%84%E8%A7%88-0EA5E9?style=for-the-badge&logo=googlechrome&logoColor=white" alt="在线交互体验" />
    </a>
    &nbsp;
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest">
      <img src="https://img.shields.io/badge/%E4%B8%8B%E8%BD%BD%20v0.1.5-GitHub%20Releases-10B981?style=for-the-badge&logo=github&logoColor=white" alt="下载最新版" />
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
</div>

## v0.1.5 焕新亮点 · 为什么值得立即升级

> 从 `v0.1.4` 或更早版本（含旧版 `FloatPlan`）覆盖安装即可升级，底层目录（`com.floatplan.desktop`）与本地 SQLite 数据库 **100% 无损继承**。

| 升级维度 | v0.1.5 新能力与体验跃升 |
| --- | --- |
| **双版式水彩轨迹海报** | 轨迹分享海报全面重绘为水彩杂志风，支持 **手机端 `3:4` (`900×1200`)** 与 **电脑端 `16:9` (`1600×900`)** 双版式切换，纯净导出无多余水印。 |
| **真实位置 1:1 胶囊预览** | 设置页切换「时间胶囊尺寸」或预览「贴边定时轻探」时，直接在**真实时间胶囊所在的桌面位置**弹出独立浮窗 1:1 实景演示，所见即所得。 |
| **丝滑动效 & 精简托盘** | 主面板 ↔ 胶囊平滑退场衔接、视图空闲预取与统一弹窗淡出；系统托盘精简为动态单态主动作 + 原生勾选态「投屏免打扰」，首次收起胶囊展示 5 秒引导提示。 |
| **胶囊交互深度精修** | 锁定三档胶囊宽度（`240 / 280 / 340`）消除切换漂移；悬停工具栏新增失焦/拖拽/看门狗三层自动收起；修复多子任务挤压顶部胶囊条并支持连续录入自动滚底。 |
| **macOS 稳定性根治** | 文件保存/导入对话框与系统调用全量异步化（+ Base64 传输），彻底根治 macOS 导出分享海报与备份卡死；同步修复录入任务时 macOS 输入法候选框被遮挡。 |

## 系统架构与核心操作路径

> **推荐在线交互探索**：前往 **[交互式架构与操作路径图解](https://stupidwolfchen.github.io/FloatPlan/diagram.html)**，支持层级筛选、点击模块高亮上下游链路与一键导出纯矢量 SVG；或直接访问 **[在线桌面体验页](https://stupidwolfchen.github.io/FloatPlan)** 实时试玩。

### 1. 系统架构图

<a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html?view=arch">
  <img src="docs/diagrams/arch-light.svg#gh-light-mode-only" alt="微澜 RippleDesk 系统架构图（浅色）" width="100%" />
  <img src="docs/diagrams/arch-dark.svg#gh-dark-mode-only" alt="微澜 RippleDesk 系统架构图（深色）" width="100%" />
</a>

### 2. 核心操作路径图

<a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html?view=flow">
  <img src="docs/diagrams/flow-light.svg#gh-light-mode-only" alt="微澜 RippleDesk 核心操作路径图（浅色）" width="100%" />
  <img src="docs/diagrams/flow-dark.svg#gh-dark-mode-only" alt="微澜 RippleDesk 核心操作路径图（深色）" width="100%" />
</a>

<details>
<summary><strong>按需展开：查看实机操作 GIF 片段（6 组）</strong></summary>

<br />

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/demo_01_capsule_switch.gif" alt="一收一放的时间胶囊" width="240" /><br />
      <sub><strong>01 · 时间胶囊</strong><br />贴边收起、定时轻探与优先级联动配色</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_02_quick_capture_nlp.gif" alt="一句话快速记录" width="240" /><br />
      <sub><strong>02 · 一句话速记</strong><br />自然语言与轻重/时间/周期标签双向联动</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_03_subtask_ripple.gif" alt="子步骤拖拽与露珠反馈" width="240" /><br />
      <sub><strong>03 · 子步骤与微澜反馈</strong><br />拖拽排序、渐进展开与轻柔勾选反馈</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/demo_05_calendar_view.gif" alt="日历跨天排期" width="240" /><br />
      <sub><strong>04 · 日历与周期推演</strong><br />纵览每日排期、未来周期预计与温和顺延</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_04_trajectory_theme.gif" alt="专注轨迹与夜露暗色" width="240" /><br />
      <sub><strong>05 · 轨迹复盘与隐私海报</strong><br />7/30 日节律洞察与 3:4 高清图文分享</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_06_rhythm_and_settings.gif" alt="今日专注看板与 8 套主题" width="240" /><br />
      <sub><strong>06 · 专注看板与 8 套主题</strong><br />圆形双色主题盘、5 套字体与通透度调节</sub>
    </td>
  </tr>
</table>

</details>

## 核心亮点

- **悬浮时间胶囊 & 贴边定时轻探** — 一键贴边收成半透明胶囊，在 macOS 全屏工作区之上稳定悬浮不抢焦点；贴边隐藏后默认每 15 分钟轻探展示进行中任务 5.5 秒后柔和收回，支持自定义间隔、关闭及真实桌面位置 1:1 实景预览。
- **一句话极速录入（`Alt + Space`）** — 直接输入自然语言（如 `每周五 17:00 写周报 必做 30m`），下方优先级、时间与重复周期实时联动；默认温和 3 档标签（必做 / 常规 / 稍后），可按需切换 `P0–P3`。
- **全栈周期任务 & 日历联动** — 支持每日、工作日（自动跳过周末）与每周指定星期+具体提醒时间；勾选完成自动续期并重置子步骤，日历视图同步呈现未来「周期预计」排期。
- **微澜沉浸感与情绪价值收尾** — 纯本地合成微雨 / 溪流 / 林风三款离线白噪音，开会共享屏幕一键「投屏免打扰」；「轨迹」支持手机 3:4 & 电脑 16:9 双版式水彩隐私海报，结束一天时还有温暖克制的「今日收工」退出仪式。
- **8 套护眼主题 & 100% 纯本地存储** — 暖瓷白 / 夜露青黛等 8 套校准对比度的亮暗主题、5 套字体预设与中英双语；本地 SQLite 存储 + 7 天自动快照，零账号、零云端、零遥测。

## 下载与安装

前往 **[GitHub Releases](https://github.com/stupidwolfchen/FloatPlan/releases/latest)** 下载对应平台安装包：

- **macOS（Apple Silicon & Intel 通用包）**：下载 `RippleDesk_*_universal.dmg`，拖入「应用程序」文件夹。
- **Windows（x64）**：下载 `RippleDesk_*_x64-setup.exe` 或 `RippleDesk_*_x64_en-US.msi` 双击安装。

> **首次启动与升级提示**：
> - **macOS**：开源项目暂未公证，如遇「已损坏/无法验证开发者」提示，在终端运行 `xattr -cr /Applications/RippleDesk.app` 即可（或在「系统设置 → 隐私与安全性」点击「仍要打开」）。
> - **Windows**：如遇 SmartScreen 提示，点击 **「更多信息」→「仍要运行」**。
> - **旧版无缝升级**：底层应用标识（`com.floatplan.desktop`）不变，历史任务、专注记录、设置与 7 天备份自动保留。

## 全局快捷键

均可在 **「设置 → 快捷键」** 中自定义：

| 默认快捷键 | 功能 |
| --- | --- |
| `Alt + Space` | 呼出 / 隐藏极速录入 |
| `Alt + M` | 切换主面板 / 时间胶囊 |
| `Alt + L` | 开关鼠标穿透锁定（按需启用） |

## AI 工具接入（可选）

内置本地 **MCP Server**、**CLI** 与 **HTTP REST API**，可让 Claude Code、Cursor、Claude Desktop、Codex 或本地脚本直接查询当日容量、拆解子任务并实时同步进度到桌面胶囊。

<details>
<summary><strong>展开查看 MCP / CLI / 本地 API 配置</strong></summary>

保持桌面端运行并在 **「设置 → 通用 → AI 工具接入」** 开启开关即可（均经由运行中的桌面服务通信，不离线直写 SQLite）。

- **MCP Server**（`floatplan mcp`，内置 12 个工具；设置页支持一键复制带完整路径的配置 JSON）：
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
- **CLI**（全命令支持 `--json`）：
  ```bash
  floatplan cli summary --json
  floatplan cli add "重构鉴权流程" --subtask "更新 Token 解析" --subtask "补充测试" --json
  floatplan cli done <task_id> --json
  ```
- **本地 HTTP API**：`http://127.0.0.1:21740/api/v1`（端口 `21740–21760`，Bearer Token 存于 `<app_data_dir>/api.json`）。
- **现成 Agent Skill**：将 [`skills/floatplan/SKILL.md`](skills/floatplan/SKILL.md) 导入 AI 编程助手即可按容量规范协作。

</details>

## 本地开发与协议

基于 **Tauri v2**、**Rust**、**React 19**、**TypeScript** 与 **Tailwind CSS** 构建（需 Node.js 22+、Rust 与 `cargo-tauri` v2）。

```bash
npm install
cargo tauri dev     # 启动开发模式
npm test            # 前端测试（Rust：cargo test --manifest-path src-tauri/Cargo.toml）
cargo tauri build   # 打包生产版本
```

- **本地数据库**：macOS `~/Library/Application Support/com.floatplan.desktop/floatplan.db` · Windows `%APPDATA%\com.floatplan.desktop\floatplan.db`
- **相关链接**：[在线体验](https://stupidwolfchen.github.io/FloatPlan) · [交互架构图](https://stupidwolfchen.github.io/FloatPlan/diagram.html) · [更新日志](CHANGELOG.md) · [反馈 Issue](https://github.com/stupidwolfchen/FloatPlan/issues) · [MIT 协议](LICENSE)
