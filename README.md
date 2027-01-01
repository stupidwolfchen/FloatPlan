<div align="center">
  <img src="src-tauri/icons/128x128.png" width="76" alt="微澜待办 Floating Todo" />
  <h1>微澜待办 · Floating Todo</h1>
  <p><strong>贴在屏幕边缘的轻量桌面待办，陪你安静把今天的事一件件做完。</strong></p>

  <p>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest"><img src="https://img.shields.io/github/v/release/stupidwolfchen/FloatPlan?style=flat-square&color=10B981&label=%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC" alt="Latest Release" /></a>
    <img src="https://img.shields.io/badge/Platform-macOS%20Universal%20%7C%20Windows%20x64-64748B?style=flat-square" alt="macOS Universal & Windows x64" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-38BDF8?style=flat-square" alt="License: MIT" /></a>
    <a href="https://github.com/stupidwolfchen/FloatPlan/stargazers"><img src="https://img.shields.io/github/stars/stupidwolfchen/FloatPlan?style=flat-square&color=F59E0B" alt="GitHub Stars" /></a>
  </p>

  <p>
    <strong><a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest">立即下载 v0.2.0</a></strong> ·
    <strong><a href="https://stupidwolfchen.github.io/FloatPlan">免安装在线体验</a></strong> ·
    <a href="CHANGELOG.md">更新日志</a> ·
    <a href="README.en.md">English</a>
  </p>

  <br />
  <img src="docs/assets/pet-storyboard.webp" alt="微澜待办桌面陪伴与情绪状态机概念分镜" width="720" />
  <p><sub>边缘耳签、贴边抽屉、单任务纯净专注胶囊与可选静态萌宠（默认极简纯粹无打扰，随时可在设置中开启绑定主题色的扁平静图陪伴）</sub></p>
</div>

## 为什么好用？

桌面待办常陷入两难：**一直开着太挡屏幕，最小化了又彻底忘记**。微澜待办将日常清单与专注锚点清晰分离，适合办公、学习备考与自由创作：

- **边缘耳签 + 贴边抽屉 + 纯净胶囊**：平时安静收为 `28×84px` 边缘耳签（支持点击展开、可选 `220ms` 悬停与上下拖动），展开即为 `420px` 贴边抽屉并支持图钉锁定常开；点击专注后切换为单任务纯净胶囊，仅保留当前 1 条任务与 `2px` 沉静进度轨，零红点零轮播干扰。
- **一句话速记、收集箱与结构化标签**：按下 `Alt + N` 滑出抽屉并聚焦录入栏（如「明天下午3点 方案评审 45m #工作」），自动解析时间、优先级与可点击 `#标签`；无日期灵感放入「收集箱」（不计逾期），配合 IME 安全实时搜索、昨日「晨间逐条分诊」与日历周视图排期。
- **温柔复盘，三套护眼主题与 4 页签精简设置**：自动记录亮屏真实专注时长，一键导出无水印暖纸复盘图；内置 **青瓷 / 晨雾 / 霓光** 三套浅深主题、离线白噪音与午休免打扰，萌宠精简为与主题配色一致的纯静态矢量插画（默认关闭）。
- **纯本地离线，永久免费开源**：数据 100% 存在本机 SQLite 并自动保留 7 天快照——零注册、零广告、零订阅，断网照常使用。

## 快速下载与安装

前往 **[GitHub Releases 最新版](https://github.com/stupidwolfchen/FloatPlan/releases/latest)** 下载安装包，或先在 **[在线试玩页](https://stupidwolfchen.github.io/FloatPlan)** 免安装体验。

| 平台 | 直链安装包（v0.2.0） | 首次打开提示 |
| --- | --- | --- |
| **macOS**（Apple 芯片 & Intel 通用） | [`Floating.Todo_0.2.0_universal.dmg`](https://github.com/stupidwolfchen/FloatPlan/releases/download/v0.2.0/Floating.Todo_0.2.0_universal.dmg) | 开源免费未购买公证证书，按下方 3 步放行即可 |
| **Windows**（Win 10 / 11 x64） | [`Floating.Todo_0.2.0_x64-setup.exe`](https://github.com/stupidwolfchen/FloatPlan/releases/download/v0.2.0/Floating.Todo_0.2.0_x64-setup.exe) / [`.msi`](https://github.com/stupidwolfchen/FloatPlan/releases/download/v0.2.0/Floating.Todo_0.2.0_x64_en-US.msi) | 如遇 SmartScreen 提示，点 **「更多信息 → 仍要运行」** |

**macOS 首次打开 3 步放行**（10 秒搞定）：
1. 打开 `.dmg`，将 **Floating Todo** 拖入 **「应用程序（Applications）」** 文件夹。
2. 双击若提示「无法验证开发者」，点取消后前往 **系统设置 → 隐私与安全性**，滑到底部点击 **「仍要打开」**。
3. 或在终端执行一行命令直接放行：`xattr -cr "/Applications/Floating Todo.app"`

## v0.2.0 实机界面

<table>
  <tr>
    <td align="center" width="56%">
      <img src="docs/assets/screenshot-focus-capsule.png" alt="微澜待办 v0.2.0 桌面贴边悬浮胶囊" width="460" /><br />
      <sub><strong>贴边悬浮时间胶囊</strong><br />浮在日常文档与工作窗口上方，沉静底部进度轨清晰呈现当下专注进度</sub>
    </td>
    <td align="center" width="44%">
      <img src="docs/assets/demo_02_quick_capture_nlp.gif" alt="一句话极速录入操作动图" width="270" /><br />
      <sub><strong>Alt + Space 一句话极速录入（操作动图）</strong><br />自然语言自动解析时间、时长与优先级，回车即刻排期</sub>
    </td>
  </tr>
</table>

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/screenshot-main-panel.png" alt="微澜待办 v0.2.0 今日主面板" width="260" /><br />
      <sub><strong>今日主面板</strong><br />专注进行条、子步骤清单与底部随手速记</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/screenshot-calendar-week.png" alt="微澜待办 v0.2.0 日历周规划" width="260" /><br />
      <sub><strong>日历周规划</strong><br />单日 / 全周视图、每日负荷条与跨天拖拽</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/screenshot-trajectory.png" alt="微澜待办 v0.2.0 专注轨迹与复盘" width="260" /><br />
      <sub><strong>专注轨迹与复盘</strong><br />亮屏真实专注统计、7 日节律与暖纸分享卡</sub>
    </td>
  </tr>
</table>

<details>
<summary><strong>展开查看：设置中心、动态操作演示（GIF）与默认快捷键</strong></summary>

<br />

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/screenshot-settings.png" alt="微澜待办 v0.2.0 设置中心" width="240" /><br />
      <sub><strong>4 页签设置中心</strong><br />停靠与胶囊 / 外观与萌宠 / 提醒与节律 / 通用与数据</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_01_capsule_switch.gif" alt="贴边悬浮胶囊切换演示" width="240" /><br />
      <sub><strong>主面板 ↔ 悬浮胶囊</strong><br />一键贴边收起，不打断当前文档与阅读</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_05_calendar_view.gif" alt="日历周视图与跨天拖拽演示" width="240" /><br />
      <sub><strong>日历周视图排期</strong><br />单日 / 全周切换，随时拖拽调整任务日期</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/demo_03_subtask_ripple.gif" alt="子步骤拆解与完成联动" width="240" /><br />
      <sub><strong>子步骤拆解与联动</strong><br />逐步勾选自动推进进度，全部完成自动收尾</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_04_trajectory_theme.gif" alt="轨迹复盘与暖纸海报导出" width="240" /><br />
      <sub><strong>暖纸复盘海报</strong><br />一键导出 3:4 手机版 / 16:9 电脑版无水印图</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/floatplan-workflow-demo.gif" alt="微澜待办完整日常使用流程" width="240" /><br />
      <sub><strong>完整日常流程</strong><br />速记 → 拆解 → 悬浮专注 → 轨迹复盘</sub>
    </td>
  </tr>
</table>

**默认全局快捷键**（可在「设置 → 通用与数据」自定义）：

| 快捷键 | 功能 |
| --- | --- |
| `Alt + N` | 滑出贴边抽屉并聚焦底部极速录入框（老用户自定义快捷键不受影响） |
| `Alt + M` | 切换贴边抽屉 / 边缘耳签 |
| `Alt + L` | 开关鼠标穿透锁定 |

</details>

## 进阶玩法与开发者

<details>
<summary><strong>本地接口与 MCP 联动（MCP · CLI · 本地 REST API）</strong></summary>

<br />

如果你在日常开发中使用 Claude Code、Cursor IDE、Codex CLI、Antigravity、WorkBuddy、QCode、Trae、Windsurf、OpenCode、Claude Desktop 或 Gemini CLI（共支持自动探测 11 款工具），可在 **「设置 → 通用与数据 → 开发者与扩展」**（默认折叠）中开启本地接口并一键写入或复制 MCP 配置，实现待办的自动读写与同步：

- **内置 MCP Server（`floatplan mcp`，13 个工具）**：支持任务与子步骤读写、进度播报（`notify_task`）及每日复盘拉取（`get_daily_summary`）；设置页支持本机工具自动探测、一键接入与绝对路径配置复制：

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

- **CLI、本地 API 与 Agent Skill**：
  ```bash
  floatplan cli summary --json
  floatplan cli add "重构鉴权模块" --subtask "更新解析器" --subtask "补齐单测" --json
  floatplan cli done <task_id> --json
  ```
  - 本地 HTTP API：`http://127.0.0.1:21740/api/v1`（仅监听本机回环地址，端口 `21740–21760`，Bearer Token 存于 `<app_data_dir>/api.json`）
  - 内置 Agent Skill：可将 [`skills/floatplan/SKILL.md`](skills/floatplan/SKILL.md) 直接放入你的 AI 助手。

</details>

<details>
<summary><strong>版本更新记录（v0.3.0 预发布及历史版本）</strong></summary>

<br />

> 完整更新日志请查看 [CHANGELOG.md](CHANGELOG.md)；三阶段路线图见 [`docs/v0.3-product-optimization-prd.md`](docs/v0.3-product-optimization-prd.md)。

| 版本 | 日期 | 主要更新 |
| --- | --- | --- |
| **main（v0.3.0 预发布）** | 2026-12-31 | 升级为 **边缘耳签 ↔ 贴边抽屉 ↔ 单任务纯净胶囊** 三态架构；萌宠重塑为纯静态矢量插画并移除底部水波；上线收集箱、IME 安全搜索、结构化 `#标签` 与晨间逐条分诊；默认快捷键改为 `Alt + N`；设置页精简为 4 页签并将 MCP 收进「开发者与扩展」二级折叠区。 |
| **v0.2.0** | 2026-12-23 | 新增 **青瓷 / 晨雾 / 霓光** 三套浅深护眼主题与低功耗胶囊光学质感；去除底部极光拖尾，回归沉静进度轨；上线可选水彩绘本萌宠（默认关闭，随时可开）；锁定 `#F9F7F2` 暖纸复盘海报质感。 |
| **v0.1.8** | 2026-12-20 | 重设计悬浮胶囊与迷你日程（「定时日程 + 随时 · 待安排」），升级日历全周视图与每日容量条，加固一句话速记时间冲突检测。 |
| **v0.1.7** | 2026-12-15 | 品牌焕新为 **微澜待办 · Floating Todo**；上线亮屏真实专注统计、午休免打扰时段（`12:00–13:30`）、可选桌面萌宠与 AI 小队监工。 |
| **v0.1.6** | 2026-12-14 | 新增每日专注跨日归零、子步骤全勾选自动完成主任务、未来 7 天规划与日历历史回看，修复贴边拖拽锁死。 |
| **v0.1.5** | 2026-12-13 | 精简设置中心为 4 页签，升级 `3:4` / `16:9` 水彩复盘海报，优化输入法候选窗与备份导出体验。 |
| **v0.1.4** | 2026-12-12 | 新增周期任务、离线白噪音（微雨/溪流/林风）、一键投屏免打扰、定时贴边轻探与「今日收工」仪式。 |
| **v0.1.2** | 2026-12-09 | 首个 macOS Universal & Windows x64 跨平台开源版本发布，支持纯本地 SQLite 与 7 天自动备份。 |

</details>

<details>
<summary><strong>开发者：从源码编译与交互式架构图</strong></summary>

<br />

- **前置依赖**：Node.js 22+、Rust（`rustup`）、Tauri CLI v2（`cargo install tauri-cli --version "^2"`）；macOS 需 Xcode Command Line Tools，Windows 需 Visual Studio C++ Build Tools。

```bash
git clone https://github.com/stupidwolfchen/FloatPlan.git
cd FloatPlan
npm install
cargo tauri dev                                   # 启动热重载桌面端
npm test                                          # 前端单元测试
npm run build:demo                                # 同步构建在线体验版
cargo test --manifest-path src-tauri/Cargo.toml   # Rust 后端测试
cargo tauri build                                 # 构建安装包（macOS 可加 --target universal-apple-darwin）
```

- **本地数据库路径**：
  - macOS：`~/Library/Application Support/com.floatingtodo.desktop/floating-todo.db`
  - Windows：`%APPDATA%\com.floatingtodo.desktop\floating-todo.db`
- **交互式架构图**：打开 **[系统架构与核心操作路径图解](https://stupidwolfchen.github.io/FloatPlan/diagram.html)** 查看模块划分与数据流。

<a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html?view=arch">
  <img src="docs/diagrams/arch-light.svg#gh-light-mode-only" alt="微澜待办系统架构图（浅色）" width="100%" />
  <img src="docs/diagrams/arch-dark.svg#gh-dark-mode-only" alt="微澜待办系统架构图（深色）" width="100%" />
</a>

<br />

<a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html?view=flow">
  <img src="docs/diagrams/flow-light.svg#gh-light-mode-only" alt="微澜待办核心操作路径图（浅色）" width="100%" />
  <img src="docs/diagrams/flow-dark.svg#gh-dark-mode-only" alt="微澜待办核心操作路径图（深色）" width="100%" />
</a>

</details>

<div align="center">
  <sub>Built with Tauri v2 · Rust · React 19 · TypeScript · <a href="LICENSE">MIT License</a> · <a href="https://github.com/stupidwolfchen/FloatPlan/issues">反馈问题</a></sub>
</div>
