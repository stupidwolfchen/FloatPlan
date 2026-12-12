<div align="center">
  <img src="src-tauri/icons/128x128.png" width="76" alt="微澜 RippleDesk" />
  <h1>微澜 · RippleDesk</h1>
  <p><strong>把今日浮在手边，让专注泛起微澜。</strong></p>
  <p>面向高频用电脑人群的轻盈桌面悬浮专注伴侣（macOS &amp; Windows）。<br />纯本地运行、零打扰时间胶囊、8 套护眼亮暗主题，并可选接入 MCP / CLI / 本地 API。</p>

  <p>
    <strong>简体中文</strong> | <a href="README.en.md">English</a> | <a href="https://stupidwolfchen.github.io/FloatPlan">在线体验</a> | <a href="https://ripple-desk-nq08fzaz.edgeone.run/">国内体验</a> | <a href="CHANGELOG.md">更新日志</a>
  </p>

  <p>
    <a href="https://stupidwolfchen.github.io/FloatPlan">
      <img src="https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E4%BA%A4%E4%BA%92%E4%BD%93%E9%AA%8C-Web%20%E5%AE%9E%E6%97%B6%E9%A2%84%E8%A7%88-0EA5E9?style=for-the-badge&logo=googlechrome&logoColor=white" alt="在线交互体验" />
    </a>
    &nbsp;
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest">
      <img src="https://img.shields.io/badge/%E4%B8%8B%E8%BD%BD%E6%9C%80%E6%96%B0%E7%89%88-GitHub%20Releases-10B981?style=for-the-badge&logo=github&logoColor=white" alt="下载最新版" />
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

## 在线体验与效果一览

> 👉 **无需安装，先点一点**：前往 **[微澜 · RippleDesk 在线交互体验页](https://stupidwolfchen.github.io/FloatPlan)**，直接在浏览器试玩时间胶囊、专注看板、主题切换与设置项。

> 🚀 **国内体验地址**：**[https://ripple-desk-nq08fzaz.edgeone.run/](https://ripple-desk-nq08fzaz.edgeone.run/)** —— EdgeOne 国内节点加速，访问更快更稳，内容与 GitHub Pages 版本一致。

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/demo_01_capsule_switch.gif" alt="一收一放的时间胶囊" width="240" /><br />
      <sub><strong>01 · 时间胶囊</strong><br />贴边收起、优先级联动配色与防误触悬停</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_02_quick_capture_nlp.gif" alt="一句话快速记录" width="240" /><br />
      <sub><strong>02 · 一句话速记</strong><br />自然语言与轻重/时间标签双向实时联动</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_03_subtask_ripple.gif" alt="子步骤拖拽与露珠反馈" width="240" /><br />
      <sub><strong>03 · 子步骤与微澜反馈</strong><br />拖拽排序、渐进展开与轻柔勾选反馈</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/demo_05_calendar_view.gif" alt="日历跨天排期" width="240" /><br />
      <sub><strong>04 · 日历跨天排期</strong><br />纵览每日排期，顺延至明天自动同步</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_04_trajectory_theme.gif" alt="专注轨迹与夜露暗色" width="240" /><br />
      <sub><strong>05 · 轨迹复盘与暗色</strong><br />7/30 日节律洞察与一键导出 Markdown 复盘</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_06_rhythm_and_settings.gif" alt="今日专注看板与 8 套主题" width="240" /><br />
      <sub><strong>06 · 专注看板与 8 套主题</strong><br />今日节律环、5 套字体预设与通透度调节</sub>
    </td>
  </tr>
</table>

## 核心亮点

- **时间胶囊与 macOS 全屏悬浮** — 一键贴边收成半透明胶囊，在 macOS 全屏工作区之上稳定悬浮不抢焦点；边框、光晕与进度条随任务优先级自动联动配色，内置防误触悬停防抖。
- **一句话极速录入（`Alt + Space`）** — 直接输入自然语言（如 `明天 14:00-16:00 写方案 1.5h !高`），下方轻重与时间标签实时同步；默认温和 3 档标签（必做 / 常规 / 稍后），可按需切换 `P0–P3`。
- **并行专注与子步骤拆解** — 最多 4 项并行专注、拖拽子步骤排序与轻柔反馈；内置今日专注看板与 1 小时「最近删除」撤回抽屉。
- **日历排期、轨迹复盘与无打扰提醒** — 日历视图纵览跨天任务（移到明天自动同步）；「轨迹」视图提供 7/30 日节律洞察与一键 Markdown 导出；任务与休息提醒收敛为内联轻横幅。
- **8 套护眼主题与纯本地存储** — 暖瓷白 / 夜露青黛等 8 套校准对比度的亮暗主题、5 套字体预设与中英双语；本地 SQLite 存储 + 7 天自动快照，零账号、零云端、零遥测。

## 下载与安装

前往 **[GitHub Releases](https://github.com/stupidwolfchen/FloatPlan/releases/latest)** 下载对应平台安装包：

- **macOS（Apple Silicon & Intel 通用包）**：下载 `RippleDesk_*_universal.dmg`，拖入「应用程序」文件夹。
- **Windows（x64）**：下载 `RippleDesk_*_x64-setup.exe` 或 `RippleDesk_*_x64_en-US.msi` 双击安装。

> **首次启动提示**：
> - **macOS**：开源项目暂未公证，如遇「已损坏/无法验证开发者」提示，在终端运行 `xattr -cr /Applications/RippleDesk.app` 即可（或在「系统设置 → 隐私与安全性」点击「仍要打开」）。
> - **Windows**：如遇 SmartScreen 提示，点击 **「更多信息」→「仍要运行」**。
> - **旧版 FloatPlan 升级**：底层应用标识（`com.floatplan.desktop`）不变，原有本地数据与 7 天备份自动无缝继承。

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
- **相关链接**：[在线体验](https://stupidwolfchen.github.io/FloatPlan) · [更新日志](CHANGELOG.md) · [反馈 Issue](https://github.com/stupidwolfchen/FloatPlan/issues) · [MIT 协议](LICENSE)
