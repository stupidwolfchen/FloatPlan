<div align="center">
  <img src="src-tauri/icons/128x128.png" width="76" alt="微澜待办 Floating Todo" />
  <h1>微澜待办 · Floating Todo</h1>
  <p><strong>贴在屏幕边缘的纯本地轻量待办，也是你的多 AI 编程 Agent 悬浮监工 HUD。</strong></p>

  <p>
    <a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest"><img src="https://img.shields.io/github/v/release/stupidwolfchen/FloatPlan?style=flat-square&color=10B981&label=%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC" alt="Latest Release" /></a>
    <img src="https://img.shields.io/badge/Platform-macOS%20Universal%20%7C%20Windows%20x64-64748B?style=flat-square" alt="macOS Universal & Windows x64" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-38BDF8?style=flat-square" alt="License: MIT" /></a>
    <a href="https://github.com/stupidwolfchen/FloatPlan/stargazers"><img src="https://img.shields.io/github/stars/stupidwolfchen/FloatPlan?style=flat-square&color=F59E0B" alt="GitHub Stars" /></a>
  </p>

  <p>
    <strong><a href="https://github.com/stupidwolfchen/FloatPlan/releases/latest">立即下载 v0.1.7 安装包</a></strong> ·
    <strong><a href="https://stupidwolfchen.github.io/FloatPlan">免安装在线体验</a></strong> ·
    <a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html">交互架构图</a> ·
    <a href="CHANGELOG.md">更新日志</a> ·
    <a href="README.en.md">English</a>
  </p>

  <br />
  <img src="docs/assets/floatplan-workflow-demo.gif" alt="微澜待办 Floating Todo 全流程实机演示" width="520" />
  <p><sub>一句速记 → 子步骤拆解 → 贴边悬浮时间胶囊 → 日历与双版式水彩复盘海报 → 护眼暗色与 AI 小队监工</sub></p>
</div>

## 为什么选择微澜待办？

传统桌面待办总陷在两难里：**摊在桌面太遮挡视线，缩进托盘就彻底遗忘**。微澜待办基于 **Rust + Tauri v2 + 本地 SQLite** 构建，用一套极轻的桌面底座同时承接三类高频需求：

- **反焦虑贴边悬浮（多窗口 & ADHD 友好）**：一键收成屏幕贴边半透明时间胶囊，在全屏桌面（Spaces）上安静置顶不抢焦点，搭配定时关怀轻探（Edge Peek）、`Alt + Space` 一句话速记、柔和 4 档优先级、亮屏非锁屏真实专注统计、午休免打扰（`12:00–13:30`）、离线白噪音、3 款全天时段桌面萌宠（澜仔 / 团子 / 阿獭），下班一键导出无水印 `3:4` / `16:9` 水彩复盘海报。
- **Microsoft To Do 2027 退场后的纯本地避风港**：微软已宣布全平台 Microsoft To Do 将于 **2027 年 6 月 30 日退役** 且个人账号不提供 Planner 替代。微澜待办所有数据 100% 存储在你的本机 SQLite 并自动保留 7 天快照——**零账号、零订阅、零云端锁死、完全离线可用**。
- **多 AI 编程 Agent 原生悬浮监工 HUD**：同时跑多个 Claude Code、Cursor、Codex、Antigravity、WorkBuddy、QCode、Trae 或 Windsurf 会话时，开启「设置 → AI」即可在胶囊边缘实时呈现「运行中 / 等你确认 / 已完成」并一键跳回源窗口，内置 **13 工具 MCP Server（`floatplan mcp`）+ CLI + 本地 REST API** 与 7 项防刷屏独立开关。

---

## 快速下载与安装

> 前往 **[GitHub Releases 最新版](https://github.com/stupidwolfchen/FloatPlan/releases/latest)** 下载对应平台安装包，免注册开箱即用；也可以先在 **[在线试玩页](https://stupidwolfchen.github.io/FloatPlan)** 免安装体验。

| 平台 | 直链安装包（v0.1.7） | 首次打开说明（开源未签名提示） |
| --- | --- | --- |
| **macOS**（Apple 芯片 & Intel 通用） | [`Floating.Todo_0.1.7_universal.dmg`](https://github.com/stupidwolfchen/FloatPlan/releases/download/v0.1.7/Floating.Todo_0.1.7_universal.dmg) | 按下方 **3 步放行引导** 即可打开（开源免费暂未购买 Apple `$99/年` 公证证书） |
| **Windows**（Win 10 / 11 x64） | [`Floating.Todo_0.1.7_x64-setup.exe`](https://github.com/stupidwolfchen/FloatPlan/releases/download/v0.1.7/Floating.Todo_0.1.7_x64-setup.exe) / [`.msi`](https://github.com/stupidwolfchen/FloatPlan/releases/download/v0.1.7/Floating.Todo_0.1.7_x64_en-US.msi) | 若 Windows Defender SmartScreen 弹出提示，点击 **「更多信息 → 仍要运行」** |

**macOS 首次打开 3 步放行引导**（二选一，10 秒搞定）：
1. **拖入应用**：打开 `.dmg` 后，将 **Floating Todo** 拖进 **「应用程序（Applications）」** 文件夹。
2. **系统设置放行（免终端）**：双击启动若提示「无法验证开发者」或「已损坏」，点击取消后前往 **系统设置 → 隐私与安全性**，滑到底部点击 **「仍要打开」** 即可永久放行。
3. **或终端一行放行**（复制回车即可）：
   ```bash
   xattr -cr "/Applications/Floating Todo.app"
   ```

---

## 核心场景一眼看懂

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/demo_01_capsule_switch.gif" alt="贴边悬浮时间胶囊与定时轻探" width="240" /><br />
      <sub><strong>贴边悬浮时间胶囊</strong><br />全屏置顶不抢焦点，定时轻探与关怀气泡</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_04_trajectory_theme.gif" alt="专注轨迹与双版式水彩复盘海报" width="240" /><br />
      <sub><strong>专注轨迹 &amp; 水彩海报</strong><br />亮屏真实统计，一键导出 3:4 / 16:9 无水印海报</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_02_quick_capture_nlp.gif" alt="Alt+Space 一句话极速录入" width="240" /><br />
      <sub><strong>Alt + Space 一句话速记</strong><br />自然语言实时解析时间、周期与 4 档柔和优先级</sub>
    </td>
  </tr>
</table>

<details>
<summary><strong>展开查看：更多实机演示（子步骤微澜 / 日历排期 / 8 套护眼主题）与快捷键</strong></summary>

<br />

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/demo_03_subtask_ripple.gif" alt="子步骤拖拽与微澜反馈" width="240" /><br />
      <sub><strong>子步骤 &amp; 双向联动</strong><br />拖拽排序，子步骤全勾选自动完成主任务</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_05_calendar_view.gif" alt="日历跨天排期与周期推演" width="240" /><br />
      <sub><strong>日历排期 &amp; 历史回溯</strong><br />每日/工作日/每周自动续期，支持回看历史记录</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/demo_06_rhythm_and_settings.gif" alt="今日专注看板与 8 套护眼主题" width="240" /><br />
      <sub><strong>8 套主题 &amp; 桌面萌宠</strong><br />4 页签精简设置、3 款全天时段萌宠与离线白噪音</sub>
    </td>
  </tr>
</table>

**默认全局快捷键**（均可在「设置 → 通用」自定义）：

| 快捷键 | 功能 |
| --- | --- |
| `Alt + Space` | 呼出 / 隐藏一句话极速录入 |
| `Alt + M` | 切换主面板 / 悬浮时间胶囊 |
| `Alt + L` | 开关鼠标穿透锁定（按需启用） |

</details>

---

## AI 编码工具接入：MCP · AI 小队监工 · CLI

写代码时同时开着 Claude Code、Cursor、Codex、Antigravity、WorkBuddy、QCode、Trae、Windsurf 或本地脚本？在 **「设置 → AI」** 开启 AI 协同与 AI 小队后，微澜待办会自动变身你的 **桌面多 Agent 悬浮监工 HUD**：

- **AI 小队监工（v0.1.7）**：自动探测本机已配置的 AI 编码工具会话，在胶囊边缘以紧凑状态点实时呈现「运行中 / 等你确认 / 已完成」，并按功能维度提供 **7 项独立开关**（总开关、自动探测、短对话静默防打扰、长任务庆祝等），安静协同零刷屏。
- **内置 MCP Server（`floatplan mcp`，13 个工具）**：支持任务与子步骤增删改查、任务进度与待审批播报（`notify_task`，触发胶囊脉动并支持一键跳回源窗口）、以及每日复盘与精力上限拉取（`get_daily_summary`）；设置页支持一键复制带绝对路径的 MCP JSON 配置：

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

- **CLI 与本地 Loopback REST API**：
  ```bash
  floatplan cli summary --json
  floatplan cli add "重构鉴权模块" --subtask "更新解析器" --subtask "补齐单测" --json
  floatplan cli done <task_id> --json
  ```
  - 本地 HTTP API：`http://127.0.0.1:21740/api/v1`（仅监听本机回环地址，自动端口 `21740–21760`，Bearer Token 存于 `<app_data_dir>/api.json`）
  - 内置 Agent Skill：可将 [`skills/floatplan/SKILL.md`](skills/floatplan/SKILL.md) 直接放入你的 AI 编码助手。

---

## 升级历史

> 查看完整变更记录请访问 [CHANGELOG.md](CHANGELOG.md)。

| 版本 | 日期 | 核心更新 |
| --- | --- | --- |
| **v0.1.7** | 2026-12-15 | 品牌焕新为 **微澜待办 · Floating Todo**；上线 **亮屏/非锁屏真实专注统计**（自动识别 macOS/Windows 锁屏与休眠）、**定期休息午休免打扰时段**（默认 `12:00–13:30`）、**桌面萌宠（澜仔 / 团子 / 阿獭）全天 5 时段与 45m/90m 里程碑动效**、**关怀型自动探头 & AI 小队监工（7 项功能开关）**；合并「胶囊与提醒」为 4 页签精简设置，默认面板升级为 `460×680`。 |
| **v0.1.6** | 2026-12-14 | 新增 `daily_focus_logs` 每日专注时长跨日归零、子任务全完成双向自动联动、今日面板可折叠「未来 7 天规划」、日历历史记录回看及完整月历选择器（含 `+1 月`）；彻底修复胶囊贴边锁死与拖拽回弹，优化分享复制图片与跨平台 CI 发布流水线。 |
| **v0.1.5** | 2026-12-13 | 精简设置页为 4 个功能页签；统一胶囊尺寸、贴边轻探与提醒的真实位置 1:1 非激活预览；水彩海报升级 `3:4` 手机版与 `16:9` 电脑版；修复三档胶囊悬停栏换行、macOS 导出/备份死锁与输入法遮挡。 |
| **v0.1.4** | 2026-12-12 | 新增新手引导任务与 30 秒速查卡、全栈周期任务与日历推演、离线白噪音（微雨/溪流/林风）、一键投屏免打扰、贴边定时轻探（Edge Peek）与「今日收工」退出仪式；根治 macOS 快速展开胶囊裁切问题。 |
| **v0.1.3** | 2026-12-11 | 8 套高对比亮暗护眼主题与 5 套字体、日历跨天排期、轨迹洞察与水彩分享海报、胶囊优先级色彩联动、自然语言与标签双向联动、1 小时误删撤回。 |
| **v0.1.2** | 2026-12-09 | 首个跨平台版本（macOS Universal & Windows x64），支持 4 项并行专注、`Alt + Space` 极速录入、全屏置顶悬浮胶囊、本地 SQLite 7 天自动备份及 MCP / CLI / 本地 REST API。 |

---

## 开发者：从源码编译与架构图

<details>
<summary><strong>展开查看：macOS / Windows 本地开发、测试与打包命令</strong></summary>

<br />

### macOS 源码运行与构建

- **前置依赖**：Xcode Command Line Tools（`xcode-select --install`）、Node.js 22+、Rust（`rustup`）、Tauri CLI v2（`cargo install tauri-cli --version "^2"`）

```bash
git clone https://github.com/stupidwolfchen/FloatPlan.git
cd FloatPlan
npm install
cargo tauri dev                                   # 启动热重载桌面端
npm test                                          # 前端单元测试
cargo test --manifest-path src-tauri/Cargo.toml   # Rust 后端测试
cargo tauri build --target universal-apple-darwin # 构建 Apple Silicon + Intel 通用包
```

- **本地 SQLite 路径**：`~/Library/Application Support/com.floatingtodo.desktop/floating-todo.db`

### Windows 源码运行与构建

- **前置依赖**：Visual Studio C++ Build Tools（桌面 C++ 开发）、WebView2 Runtime（Win 11 已预装）、Node.js 22+、Rust（MSVC）、Tauri CLI v2

```powershell
git clone https://github.com/stupidwolfchen/FloatPlan.git
cd FloatPlan
npm install
cargo tauri dev                                   # 启动热重载桌面端
npm test                                          # 前端单元测试
cargo test --manifest-path src-tauri/Cargo.toml   # Rust 后端测试
cargo tauri build                                 # 构建 .exe (NSIS) 与 .msi 安装包
```

- **本地 SQLite 路径**：`%APPDATA%\com.floatingtodo.desktop\floating-todo.db`

</details>

<details>
<summary><strong>展开查看：系统架构图 &amp; 核心操作路径图（支持交互预览）</strong></summary>

<br />

> 打开 **[交互式系统架构与操作路径图解](https://stupidwolfchen.github.io/FloatPlan/diagram.html)** 点击模块查看完整数据流与守护机制。

<a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html?view=arch">
  <img src="docs/diagrams/arch-light.svg#gh-light-mode-only" alt="微澜待办 Floating Todo 系统架构图（浅色）" width="100%" />
  <img src="docs/diagrams/arch-dark.svg#gh-dark-mode-only" alt="微澜待办 Floating Todo 系统架构图（深色）" width="100%" />
</a>

<br />

<a href="https://stupidwolfchen.github.io/FloatPlan/diagram.html?view=flow">
  <img src="docs/diagrams/flow-light.svg#gh-light-mode-only" alt="微澜待办 Floating Todo 核心操作路径图（浅色）" width="100%" />
  <img src="docs/diagrams/flow-dark.svg#gh-dark-mode-only" alt="微澜待办 Floating Todo 核心操作路径图（深色）" width="100%" />
</a>

</details>

<div align="center">
  <sub>Built with Tauri v2 · Rust · React 19 · TypeScript · Tailwind CSS · <a href="LICENSE">MIT License</a> · <a href="https://github.com/stupidwolfchen/FloatPlan/issues">反馈问题</a></sub>
</div>
