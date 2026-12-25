# FloatPlan 仓库拓扑与性能热点审计（T0.1）

> 审计基准提交：`547aec5`（`origin/main`，2026-12-25）  
> 目标分支：`feat/route-b-perf-refactor`  
> 总源码规模：约 59,319 行（前端 TypeScript/React/CSS + 后端 Rust/Tauri v2）

---

## 1. 核心模块文件映射

### 1.1 前端（`src/`，React 19 + TypeScript + Tailwind CSS v3 + Vite 6）
| 逻辑模块 | 文件路径 | 行数 | 备注 / 性能观察 |
| --- | --- | --- | --- |
| 应用根状态与定时调度 | `src/App.tsx` | 1,928 | 4 处 `setInterval`（含 3s / 30s / 60s 轮询）、IPC 监听与全局快捷键路由 |
| 悬浮时间胶囊 | `src/components/FocusCapsule.tsx` | 4,021 | 29 处定时器/动画引用，当前通过单窗口变形与 WebGL 渲染 |
| 主面板 | `src/components/MainPanel.tsx` | 2,828 | 超大单文件组件，需拆分 memo 隔离区与零空闲消耗控制 |
| 设置中心（6 页签） | `src/components/SettingsDrawer.tsx` | 2,921 | 外观 / 萌宠 / 胶囊 1:1 预览 / 提醒 / MCP / 通用 |
| 日历视图（含合并周视图） | `src/components/panel/CalendarView.tsx` | 1,763 | 适合 `React.lazy` 懒加载 |
| 轨迹复盘视图 | `src/components/panel/TrajectoryView.tsx` | 1,044 | 适合 `React.lazy` 懒加载 |
| 暖纸复盘海报导出 | `src/lib/trajectoryShareCard.ts` / `src/components/panel/TrajectoryShareModal.tsx` | 1,395 / 474 | 浏览器 Canvas 2D 绘制；`TrajectoryShareModal.tsx:94` 存在 Base64 转换传输至后端 |
| 离线白噪音引擎 | `src/lib/ambientSound.ts` | 372 | Web Audio `AudioContext` 合成（微雨/溪流/林风），需桌面端原生下沉且保留 Web Demo 回退 |
| 自然语言速记解析 | `src/lib/nlp.ts` | 1,100 | 极速录入 NLP 时间/优先级/时长解析，需跨语言 Golden Test 保护 |
| 主题与外观令牌 | `src/styles/tokens.css` / `src/lib/appearance.ts` | 458 / 963 | 青瓷/晨雾/霓光 3 套浅深色板，需抽离单一事实源 `shared/capsule-tokens.json` |
| 前端平台适配 / IPC | `src/lib/api.ts` | 1,210 | 统一隔离 Tauri `invoke` 与纯浏览器 Demo Mock/localStorage 实现 |
| MCP 本地工具配置 | `src/lib/mcpTools.ts` / `src/components/McpToolsSettingsCard.tsx` | 628 / 689 | 11 款工具配置与探测前端层 |
| 萌宠系统 | `src/components/CompanionPet.tsx` / `CapsuleCornerPet.tsx` / `EdgePatrolPet.tsx` / `ArticulatedMascot.tsx` | 2,549 / 677 / 470 / 665 | 默认关闭；内置轻量 Rive 2D 状态机运行时 |

### 1.2 后端（`src-tauri/src/`，Rust 2021 + Tauri v2 + rusqlite 0.32 bundled）
| 逻辑模块 | 文件路径 | 行数 | 备注 / 性能观察 |
| --- | --- | --- | --- |
| Tauri 入口与 IPC 命令 | `src-tauri/src/lib.rs` | 1,816 | 8 处 Base64 编解码（`L682-767`, `L1812-1814`）；单一 `Mutex<Database>` 状态 |
| SQLite 数据层 | `src-tauri/src/db.rs` | 2,937 | `init_schema`（`L516-615`）仅有 3 个单列索引；`get_snapshot`（`L720`）全表加载所有 `subtasks`；未启用 `temp_store`/`mmap_size`/`cache_size` 与 `prepare_cached` |
| 窗口与贴边布局管理 | `src-tauri/src/window.rs` | 1,766 | 35 处 `set_size`/`set_position`/`MAIN_WINDOW_FRAME_EPOCH` 单窗口变形守卫 |
| 本地 HTTP REST API | `src-tauri/src/api_server.rs` | 1,266 | `127.0.0.1:21740–21760/api/v1` + Bearer Token (`api.json`) |
| CLI 客户端 | `src-tauri/src/cli.rs` | 972 | `floatplan cli`，当前仅依赖运行中桌面端 HTTP API |
| MCP Server | `src-tauri/src/mcp_server.rs` | 694 | `floatplan mcp`（13 工具 stdio JSON-RPC） |
| 11 款 AI 工具自动探测 | `src-tauri/src/mcp_config.rs` / `src-tauri/src/ai_service.rs` | 495 / 648 | 支持 Claude Code, Cursor IDE, Codex CLI, Antigravity, WorkBuddy, QCode, Trae, Windsurf, OpenCode, Claude Desktop, Gemini CLI |
| 亮屏/锁屏状态监听 | `src-tauri/src/screen_state.rs` | 475 | macOS / Windows 系统锁屏与休眠检测 |

---

## 2. 热点扫描统计（T0.1 实测）

| 类别 | 命中数 | 涉及文件数 | 核心热点位置 |
| --- | --- | --- | --- |
| `setInterval` / `requestAnimationFrame` / `setTimeout` | 130 | 27 | `FocusCapsule.tsx` (29), `App.tsx` (16), `CompanionPet.tsx` (10), `TaskCard.tsx` (8) |
| `backdrop-filter` | 21 | 2 | `src/styles/index.css` (17, 已基本降级为 `none`), `src/styles/tokens.css` (4) |
| `base64` / `atob` / `btoa` / `toDataURL` | 9 | 2 | `src-tauri/src/lib.rs` (8), `src/components/panel/TrajectoryShareModal.tsx` (1) |
| 窗口变形与帧号守卫 | 35 | 1 | `src-tauri/src/window.rs` (35) |
| SQLite `PRAGMA` / Schema / Index | 12 | 1 | `src-tauri/src/db.rs` (仅 `idx_tasks_scheduled_date`, `idx_tasks_status`, `idx_subtasks_task_id`) |
| Web Audio / Canvas 2D | 23 | 5 | `ambientSound.ts` (11), `reminders.ts` (9), `trajectoryShareCard.ts` (1) |

---

## 3. 原始基线构建与测试状态

- **前端单测（`npm test`）**：22 个测试文件、134 项用例全部通过。
- **在线 Demo 校验（`node scripts/sync-web-demo.mjs --check`）**：通过。
- **Rust 核心与 Tauri 说明**：
  - 当前 Linux 容器环境（Debian 12）缺少 `webkit2gtk-4.1-dev` 系统头文件，无法在 Linux 侧链接 `tauri` GUI 壳；
  - 将纯 Rust 核心能力（SQLite WAL / CQRS 热读视图 / 事件化专注状态机 / UDS-Named Pipe 帧协议 / 原生海报与音频合成 / 胶囊设计 Token 绑定）抽离为无 GUI 依赖的独立 workspace crate **`floatplan-core`** 后，可在 Linux CI 与本机 100% 原生运行 `cargo test`、`proptest` 与 `criterion` 基准，同时由 `src-tauri` 透明复用，保障 macOS Universal 与 Windows x64 编译零破坏。
