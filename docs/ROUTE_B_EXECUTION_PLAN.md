# FloatPlan 路线 B（混合双态架构）100× 性能重构执行计划

> 本文档为多 Agent 协同执行的标准工程交付规范。架构选型为 **路线 B（Native Resident Capsule + On-Demand WebView Panel）**，目标在不增加资源、不牺牲任何功能、正确性、稳定性与可维护性的前提下，突破桌面端常驻内存、空闲能耗、响应延迟与本地协同通道的物理极限。

---

## 1. 任务总纲、不变量与北极星指标

### 1.1 架构定位
将 FloatPlan 重构为 **双平面混合架构（Route B）**：
* **常驻原生平面（Resident Native Plane，0 WebView）**：由 Rust 单二进制常驻承载全部核心状态机、SQLite WAL + 内存热读视图、亮屏/锁屏专注守卫、午休免打扰调度、贴边轻探、离线白噪音合成、本地协同通道（UDS/Named Pipe + HTTP + MCP + CLI），以及**极简贴边悬浮胶囊原生窗口**（macOS `NSPanel`/`CALayer`，Windows `DirectComposition`/`Direct2D`）。
* **按需富交互平面（Ephemeral WebView Plane）**：`460×680` 主面板、日历周规划、专注轨迹与复盘、6 页签设置中心继续复用现有 React 19 + TypeScript 前端，仅在用户呼出时按需创建，收起回胶囊并空闲超过 TTL 后自动销毁 WebView 进程，**瞬时归还 90% 以上常驻内存**。

### 1.2 硬性不变量（任何 Agent 不得违背）
1. **功能 100% 等价**：保留当前 `main` 与 `v0.2.0` 全部能力，包括但不限于：青瓷/晨雾/霓光 3 套浅深护眼主题、胶囊 1:1 设置页光学预览、无时长显示的极简胶囊与底部进度轨、悬停工具条移开自动收起、可选水彩萌宠（默认关闭）、`Alt+Space` / `Alt+M` / `Alt+L` 全局快捷键、亮屏非锁屏专注统计与跨日归零、`quietRanges`（默认 `12:00–13:30`）、每 15 分钟贴边轻探、三款离线白噪音、3:4 与 16:9 暖纸（`#F9F7F2`）无水印海报导出与剪贴板复制、7 天自动快照、13 工具 MCP Server、CLI、本地 HTTP API（`127.0.0.1:21740–21760` + `api.json` Bearer Token）、11 款本机 AI 工具自动探测。
2. **双平台 + 在线 Demo 兼容**：macOS Universal（Apple Silicon + Intel）、Windows x64 均可编译通过；`npm run build:demo`（纯浏览器在线体验版）不得被桌面端原生下沉破坏。
3. **数据零损坏**：SQLite Schema 升级必须支持向前平滑迁移且可幂等重跑；7 天快照与备份导入导出保持向后兼容。
4. **中文输入法零回归**：不得破坏 `v0.1.5` 修复的中文 IME 候选窗定位与防遮挡行为。
5. **全阶段可秒级回退**：所有高风险改造必须挂在运行时配置开关下（默认先灰度/对照，验证达标后再切默认）。

### 1.3 量化北极星指标（Release 包实机验收红线）

| 指标 ID | 度量项 | 路线 B 目标值 | 对比典型基线预期收益 |
| --- | --- | --- | --- |
| `KPI-1` | 胶囊常驻静置总物理内存（含全部子进程 RSS，5 分钟后） | **macOS < 12 MB / Win < 15 MB**（目标压至 4–8 MB） | 15× – 40× |
| `KPI-2` | 胶囊静置 60s CPU 唤醒频率（`idle_wakeups/s`） | **< 0.2 次/秒**，CPU 占用 < 0.05% | 50× – 200× |
| `KPI-3` | 冷启动到胶囊首帧呈现（`TTFP_cold` P99） | **< 40 ms** | 15× – 30× |
| `KPI-4` | 主面板 ↔ 胶囊切换延迟（热态 P99） | **< 16 ms（1 帧内）**，零裁切竞态 | 10× – 20× |
| `KPI-5` | 10,000 任务 + 365 天日志下 30 天轨迹聚合与日历查询 P99 | **< 1 ms**（Rust 内存态读视图 < 0.2 ms） | 50× – 100× |
| `KPI-6` | 16:9 高清暖纸复盘海报导出端到端耗时与内存增量 | **耗时 < 60 ms，IPC 零 Base64 拷贝** | 20× – 50× |
| `KPI-7` | `floatplan cli summary --json` 与 MCP 工具单次调用 P99 | **< 3 ms**（且支持桌面端未启动时 WAL 离线直连） | 15× – 50× |

---

## 2. 目标架构规范与核心契约

### 2.1 模块分层与单一事实源
1. **Rust Core 为唯一状态事实源（Single Source of Truth）**：
   * 所有任务、子步骤、专注区间、设置、主题、周期规则的变更均在 Rust `CoreEngine` 内完成事务落盘与内存读视图更新，前端 WebView 仅作为**无持久化权威的投影视图**，销毁重建后通过一次快照拉取即可 100% 恢复状态。
2. **设计 Token 单一事实源（解决设置页 1:1 预览与原生胶囊一致性）**：
   * 新增 `shared/capsule-tokens.json`，统一定义青瓷/晨雾/霓光 3 套主题的色板、透明度、圆角、阴影、毛玻璃材质参数、底部进度轨高度与优先级配色。
   * Rust 侧通过 `include_str!` / `serde` 编译期加载，前端 TS 侧直接 `import`，彻底杜绝两端视觉漂移。
3. **WebView 按需生命周期状态机**：
   * 定义 4 个显式状态：`Destroyed` → `Spawning` → `Visible` → `HiddenWarm` → `Destroyed`。
   * 面板切回胶囊：立即 `hide()` 面板窗口（< 1 帧）并显示原生胶囊，进入 `HiddenWarm` 并启动 `idle_teardown_timer`（默认 180 秒，可配置；处于导入/导出/设置预览或活跃编辑态时挂起计时）。
   * 180 秒内再次打开面板：直接 `show()` + `set_focus()`（零重建延迟）。
   * 超过 180 秒无人操作：调用 Tauri `window.destroy()` 彻底回收 WebView 进程，内存回落至 `KPI-1`。
4. **胶囊渲染双引擎抽象与回退开关**：
   * Rust 侧定义 `trait CapsuleHost`，提供两套实现：`NativeCapsuleHost`（macOS / Windows 原生）与 `WebViewCapsuleHost`（现有实现保留作为兜底）。
   * 通过环境变量 `FLOATPLAN_CAPSULE_ENGINE=native|webview` 及内部安全熔断器（若原生胶囊初始化异常自动降级到 `webview`）保障 100% 可用性。
   * **可选水彩萌宠策略**：萌宠默认关闭（占绝大多数轻量专注场景，直走原生胶囊）；开启萌宠时，Phase 4A 先支持轻量帧序列图集（PNG/WebP Atlas）原生合成，若检测到复杂交互动效未完全迁移则允许自动切至 `WebViewCapsuleHost` 过渡，直至像素对比达标。
5. **前端 Web Demo 隔离边界**：
   * 保持前端 `src/services/`（或对应平台适配层）中「Tauri 原生实现」与「浏览器 Mock/IndexedDB Demo 实现」彻底分离；白噪音与海报导出在浏览器 Demo 模式下继续保留原有 Web 实现，在桌面端自动路由到 Rust 原生命令。

### 2.2 关键数据与协议契约
* **SQLite 初始化 PRAGMA（强制写死于连接池工厂）**：
  ```sql
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;
  PRAGMA temp_store = MEMORY;
  PRAGMA mmap_size = 67108864; -- 64 MiB
  PRAGMA cache_size = -16384;  -- 16 MiB
  PRAGMA busy_timeout = 5000;
  ```
* **本地高速控制通道**：
  * macOS：Unix Domain Socket `<app_data_dir>/floatplan.sock`（权限 `0600`）。
  * Windows：Named Pipe `\\.\pipe\floatplan-ipc-<user_sid_hash>`。
  * 帧协议：4 字节大端长度前缀 + UTF-8 JSON / MessagePack 载荷。
  * 兼容策略：原有 `http://127.0.0.1:21740–21760/api/v1` 与 `api.json` Bearer Token **完全保留**，作为外部脚本/第三方客户端的稳定兼容层；内置 `floatplan cli` 与 `floatplan mcp` 优先走 Socket/Pipe，若桌面端未运行则自动降级为 SQLite WAL 直连（写操作使用 `BEGIN IMMEDIATE` + 退避重试）。

---

## 3. 多 Agent 协同拓扑与执行依赖（DAG）

建议按以下 5 个 Agent 角色分工，严格遵循依赖顺序合并，禁止跨 Phase 提前改接口：

| Agent 角色代号 | 职责范围 | 独占目录 / 边界 |
| --- | --- | --- |
| `Agent-Discovery-QA` | Phase 0 勘测、压测数据生成器、基准采集脚手架、Phase 5 全矩阵回归与 24h 老化测试 | `scripts/bench/`, `docs/perf/`, 测试用例 |
| `Agent-Rust-Core` | SQLite WAL、覆盖索引、CQRS 内存读视图、事件化专注状态机、Proptest、UDS/Named Pipe、CLI/MCP 离线直连 | `src-tauri/src/db/`, `core/`, `ipc/`, `cli/`, `mcp/` |
| `Agent-Rust-Media` | Tauri v2 Raw Binary 通道、`cpal` 离线白噪音引擎、`tiny-skia`/`resvg`+`cosmic-text` 暖纸海报渲染 | `src-tauri/src/audio/`, `poster/`, `backup/` |
| `Agent-Frontend` | 设计 Token 抽离、前端计时/动画脱离 React 渲染树、WebView 轻量化启动、11 工具按需探测、Demo 适配层保护 | `src/`, `shared/capsule-tokens.json` |
| `Agent-Platform-Native` | 双固定窗口解耦、macOS (`NSPanel`+`NSVisualEffectView`+`CALayer`) 与 Windows (`DirectComposition`+`Direct2D`) 原生胶囊、WebView 懒创建/空闲销毁调度器 | `src-tauri/src/window/`, `platform/macos/`, `platform/windows/` |

**并行与串行依赖关系（DAG）**：
1. **串行门禁 1**：`Phase 0（T0.1–T0.2）` 必须先完成并产出基线报告，阻塞后续全部开发。
2. **第一轮并行**：`Phase 1（Rust-Core）`、`Phase 2A（Rust-Media）`、`Phase 3B（Frontend 零空闲渲染优化）` 可基于 Phase 0 约定的契约并行开发。
3. **串行门禁 2**：`Phase 1 + Phase 2 + Phase 3` 全部合入并全绿后，进入 `Phase 4（Platform-Native 原生胶囊与 WebView 销毁周期）`。
4. **最终门禁**：`Phase 5（QA-Bench）` 跑通双端指标、像素一致性和 24 小时稳定性测试后，将 `FLOATPLAN_CAPSULE_ENGINE` 默认切换为 `native`。

---

## 4. 分阶段可执行任务卡（工单级明细）

> 执行纪律：**每个工单对应独立分支与独立 PR**；代码改动前必须先阅读对应实际文件，严禁凭想象编造路径。

### Phase 0：源码勘测与基线锁死（只读，不改业务逻辑）

#### `T0.1` 仓库拓扑与热点审计（负责：`Agent-Discovery-QA`）
* **目标**：建立真实的模块路径映射表，消除后续 Agent 的路径猜测。
* **执行动作**：
  1. 扫描 `src/` 与 `src-tauri/src/` 全部源码文件行数、依赖清单（`package.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json`）。
  2. 使用 `rg` 定位全部：`setInterval`/`requestAnimationFrame`、`backdrop-filter`、`base64`/`atob`/`btoa`、Tauri `invoke`/`emit`/`listen`、SQLite `PRAGMA`/SQL 语句、窗口 `set_size`/`set_position`/帧号守卫代码、Web Audio 与 Canvas 导出入口、11 款 AI 工具探测入口。
  3. 产出 `docs/perf/repo-map.md`，列出每个逻辑模块对应的精确文件路径与行号范围。
* **验收标准（DoD）**：`npm test`、`cargo test --manifest-path src-tauri/Cargo.toml`、`npm run build:demo` 原始基线全绿并记录在案。

#### `T0.2` 合成压测数据集与自动化 Benchmark 套件（负责：`Agent-Discovery-QA`）
* **目标**：建立可复现、可 CI 回归的性能测量工具，覆盖 7 项北极星指标。
* **执行动作**：
  1. 在 `scripts/bench/seed_db.py`（或 Rust bin）生成确定性压测库（种子固定）：**10,000 条任务 + 30,000 条子步骤 + 365 天 `daily_focus_logs` + 50 条周期任务**，严格符合当前真实 SQLite Schema。
  2. 在 `src-tauri/benches/` 添加 `criterion` 基准：覆盖 DB 点查、周历范围查、30 天轨迹聚合、海报渲染、IPC 编解码。
  3. 编写 `scripts/bench/collect_runtime_metrics.sh`（macOS）与 `.ps1`（Windows），自动采集 Release 构建的 `KPI-1` 至 `KPI-7`。
* **验收标准（DoD）**：在未改任何业务代码的前提下跑出 `docs/perf/baseline-v0.json` 完整实机基线数据。

---

### Phase 1：存储引擎、CQRS 内存读视图与事件化状态机（负责：`Agent-Rust-Core`）

#### `T1.1` SQLite WAL、连接分离与覆盖索引改造
* **目标**：消除 SQLite 锁竞争与全表扫描，将所有 DB 查询压至亚毫秒级。
* **实现规范**：
  1. 统一收口数据库连接初始化：落地第 2.2 节全部 PRAGMA；建立「1 个专用写连接（经单写者 MPSC 队列或细粒度 Mutex）+ 只读连接池（2–4 个连接）」模型。
  2. 所有高频 SQL 语句必须迁移至 `conn.prepare_cached(...)`，严禁在热循环中反复解析 SQL。
  3. 审阅现有表结构与所有查询语句，通过 `EXPLAIN QUERY PLAN` 补充必要复合覆盖索引（例如 `(status, scheduled_date)`、`(task_id, sort_order)`、`daily_focus_logs(date_key, started_at)`），以幂等 Migration 写入。
  4. 7 天自动快照改为检查 `PRAGMA data_version` 确认数据发生变更后，在低优先级后台线程执行 `VACUUM INTO` 或 SQLite Online Backup API，禁止阻塞主读写锁。
* **禁止事项**：禁止破坏现有数据库文件向后兼容性；禁止在事务内持有跨 await 锁。
* **验收标准（DoD）**：在 10k 压测库上所有核心 SQL `EXPLAIN QUERY PLAN` 零 `SCAN TABLE`（必要全表统计除外且走覆盖索引），`criterion` 基准查询 P99 < 0.5 ms，20 并发读写压测零 `SQLITE_BUSY`。

#### `T1.2` Rust CQRS 内存热读视图与单一状态事实源
* **目标**：读操作 100% 内存直出，同时为 Phase 4 WebView 销毁后秒级重建打基础。
* **实现规范**：
  1. 在 Rust 侧构建 `CoreStateSnapshot` 紧凑内存结构（使用 `Arc<RwLock<HotStore>>` 或 `arc-swap` 实现无锁读）：常驻维护当日/未来 7 天任务树、当前专注会话、今日/7 日/30 日预聚合统计与用户设置。
  2. 写入遵循 `Write-Through` 顺序：先在 SQLite 事务成功提交，再原子更新 `HotStore` 并递增单调版本号 `state_rev: u64`，随后仅向活跃订阅方（原生胶囊 / 可见 WebView）广播增量事件或新版本号。
  3. 提供单一聚合引导命令 `get_panel_bootstrap(since_rev)`：WebView 创建或唤醒时一次调用拉齐首屏全部状态，消除前端启动时十几条串行/并发 IPC 瀑布流。
* **验收标准（DoD）**：`get_panel_bootstrap` 在 10k 任务压测库下 P99 < 0.3 ms；新增单元测试验证「写入失败时内存态绝不污染」。

#### `T1.3` 专注计时、锁屏守卫与提醒调度的纯事件驱动重构
* **目标**：彻底消除后台 1Hz 轮询与无意义写盘，将 `KPI-2` 推进至极限。
* **实现规范**：
  1. 专注会话仅记录离散区间 `(session_id, task_id, started_at_ms, ended_at_ms, pause_reason)`；任何时刻的累计专注时长均由 `已完成区间之和 + (now - active_started_at)` 实时推导，**禁止每秒写数据库或每秒向前端 push state**。
  2. 锁屏/息屏/系统休眠监听完全绑定 OS 原生事件（macOS `NSWorkspace` / `DistributedNotificationCenter` 锁屏通知，Windows `WTSRegisterSessionNotification` + `WM_POWERBROADCAST`）。
  3. 午休免打扰（`quietRanges`）、定期休息提醒、贴边轻探（Edge Peek）、跨日结转点全部收口到一个**单一定时器最小堆（Next-Event Scheduler）**：每次只精确 `sleep_until(next_deadline)`，无任务时完全休眠零唤醒。
* **验收标准（DoD）**：
  1. 引入 `proptest` 属性测试（至少 10,000 组随机时间线：含跨午夜、锁屏中断、午休边界跳变、周期任务续排、子步骤双向自动完成），与原有参考实现逐字段 100% 等价。
  2. 后台专注运行 60 秒内数据库写入次数为 0（仅在状态转移点落盘）。

---

### Phase 2：IPC 零拷贝、原生媒体引擎与高速协同通道

#### `T2.1` 彻底移除 Base64 IPC，迁移至 Tauri v2 Raw Binary 与 Rust 直写流（负责：`Agent-Rust-Media` + `Agent-Frontend`）
* **目标**：消除海报导出、剪贴板复制、数据备份导入/导出中的 33% 膨胀与多倍内存拷贝。
* **实现规范**：
  1. 备份导出/导入：前端仅传递用户意图，文件对话框选择、SQLite 安全热备、校验与写入 100% 在 Rust 异步线程完成，不向前端传递文件内容。
  2. 若仍有二进制资产需跨 IPC 传输，统一改用 Tauri v2 `tauri::ipc::Response::new(Vec<u8>)` 与前端 `ArrayBuffer` 原始传输，全局清除业务链路中的 Base64 编解码。
* **验收标准（DoD）**：`rg "base64|atob|btoa" src/ src-tauri/src/` 在导出与备份路径上归零；导出峰值内存较基线下降 70% 以上。

#### `T2.2` 离线白噪音迁移至 Rust 原生音频引擎（负责：`Agent-Rust-Media`）
* **目标**：关闭 WebView 后微雨/溪流/林风白噪音持续无缝播放，且消除浏览器 `AudioContext` 阻止 OS 节能休眠的问题。
* **实现规范**：
  1. 在 Rust 侧使用 `cpal` 实现低功耗实时音频合成器（粉红/布朗噪声发生器 + 双二阶滤波器组，复现现有微雨/溪流/林风声学质感与淡入淡出包络）。
  2. 音频流按需启动：白噪音关闭时彻底销毁输出流（0 音频线程、0 后台唤醒）。
  3. 前端 `AudioAdapter` 在 Tauri 环境调用 Rust 命令，在 `build:demo` 纯 Web 环境自动回退现有 Web Audio 实现。
* **验收标准（DoD）**：白噪音播放态 CPU 占用 < 0.5%，关闭 WebView 窗口后声音零中断、无爆音。

#### `T2.3` `#F9F7F2` 暖纸水彩复盘海报下沉至 Rust 原生渲染（负责：`Agent-Rust-Media`）
* **目标**：实现 `KPI-6`，并从根源消灭跨端浏览器字体度量差异导致的重叠/裁切。
* **实现规范**：
  1. 使用 `tiny-skia` + `cosmic-text`（或 `resvg` 渲染参数化 SVG 模板 + 系统字体回退）在 Rust 后台线程池离屏绘制 3:4 与 16:9 暖纸高清 PNG。
  2. 严格复用隐私护盾逻辑（隐藏任务名）与所有配色主题；渲染完成后直接写入目标文件或调用原生剪贴板 API（如 `arboard`）写入位图。
  3. 保留前端 Canvas 实现仅用于 `build:demo` 纯浏览器模式（通过条件分支隔离）。
* **验收标准（DoD）**：16:9 高清海报导出总耗时 < 60 ms；人工与自动截屏比对中英文混排、长标题截断、印章排版零重叠零裁切。

#### `T2.4` CLI / MCP 高速通道（UDS / Named Pipe）与离线 WAL 直连降级（负责：`Agent-Rust-Core`）
* **目标**：实现 `KPI-7`，同时保持 13 个 MCP 工具与外部 HTTP API 100% 兼容。
* **实现规范**：
  1. 桌面端启动时，除原有 `127.0.0.1:21740–21760` HTTP 服务外，同步监听第 2.2 节定义的 UDS / Named Pipe，共享同一套业务分发 Handler。
  2. `floatplan cli` 与 `floatplan mcp` 启动时按优先级路由：`UDS/Named Pipe 直连运行中桌面端` → `若无响应，直接打开本地 SQLite WAL 执行命令（支持读写）`。
  3. `floatplan mcp` 保持常驻 stdio 进程时复用单个长连接句柄，避免每次工具调用重新建连。
* **验收标准（DoD）**：`hyperfine 'floatplan cli summary --json'` P99 < 3 ms；桌面端关闭状态下执行 `cli add` / `cli summary` / MCP 13 个工具全部成功，且重新打开桌面端后数据即时可见。

---

### Phase 3：双窗口解耦与前端零空闲开销改造

#### `T3.1` 废除单窗口动态 Resize，拆分为双固定窗口架构（负责：`Agent-Platform-Native`）
* **目标**：彻底消除 `v0.1.4` 遗留的单窗口变形竞态，删除三层窗口帧号守卫补丁。
* **实现规范**：
  1. 在 `tauri.conf.json` 与 Rust 窗口管理器中，将单一窗口拆分为：`main_panel`（默认 `460×680`，最小 `400×540`）与 `capsule`（固定三档 `240/280/340` 宽）。
  2. `Alt + M` 切换与贴边吸附完全变为对两个独立窗口的定位与显隐控制，保留左/右/顶三边吸附坐标持久化与全屏 Space 置顶（macOS `NSWindowCollectionBehaviorCanJoinAllSpaces` + non-activating `NSPanel`）。
  3. 移除原单窗口变形专用的帧号守卫逻辑，简化状态转移为单向原子切换。
* **验收标准（DoD）**：自动化脚本连续触发 `Alt + M` 100 次，0 次裁切、0 次回弹锁死，切换 P99 < 16 ms。

#### `T3.2` 前端渲染热点剥离与零空闲消耗优化（负责：`Agent-Frontend`）
* **目标**：确保主面板在打开态依然丝滑，隐藏态 0 JS/CSS 消耗，并拆分超大组件提升可维护性。
* **实现规范**：
  1. 抽离 `shared/capsule-tokens.json`，同步生成或导入前端 CSS 变量。
  2. 拆分超大单文件组件（如主面板超过 1000 行的组件）为「状态订阅壳 + 纯展示子组件 + `React.memo` 隔离区」；所有倒计时/专注时长显示区（仅面板可见时运行）改用 `ref` 直接更新 `textContent` + `tabular-nums`，严禁每秒触发根组件 re-render。
  3. 监听窗口 `blur` / 隐藏事件：面板隐藏后立即暂停全部 CSS 动画、停止所有 `requestAnimationFrame` 与前端定时器。
  4. **11 款本机 AI 工具探测**：移除任何启动期/后台定时扫描，改为打开「设置 → MCP 与本地接口」时由 Rust 并行异步 `stat` 探测，附带 60 秒内存缓存与手动「重新探测」按钮。
  5. 确认打包产物拆分：将日历视图、轨迹复盘、设置中心通过 `React.lazy` 懒加载，缩短 WebView 按需拉起后的首屏解析耗时。
* **验收标准（DoD）**：React DevTools Profiler 验证面板静置专注 30 秒内 Commit 次数为 0；前端冷启动 JS Parse + First Paint 较基线缩短 40% 以上；`npm run build:demo` 完整通过。

---

### Phase 4：路线 B 核心 —— 原生常驻胶囊与 WebView 按需销毁（负责：`Agent-Platform-Native`）

> 关键原则：本阶段所有新能力受 `FLOATPLAN_CAPSULE_ENGINE` 开关保护，先以可选模式合入，通过 Phase 5 全部验收后再切默认。

#### `T4.1` 定义跨平台 `CapsuleHost` Trait 与设计 Token 绑定
* **目标**：将 macOS / Windows 平台差异严格关在 `src-tauri/src/platform/{macos,windows}/capsule.rs` 内，控制跨平台代码规模与维护成本。
* **实现规范**：
  1. 定义极简状态投递结构 `CapsuleViewModel`（只包含：当前任务标题、优先级枚举、进度 `0.0..=1.0`、主题 ID、透明度、尺寸档位 `240/280/340`、贴边方向、是否鼠标穿透锁定、是否 Edge Peek 轻探态、轻探气泡文案、萌宠配置）。
  2. 从 `shared/capsule-tokens.json` 编译期反序列化全部光学与颜色常量，与设置页 1:1 预览严格同源。
  3. 仅在 `CapsuleViewModel` 内容实际变化（`PartialEq` 为 false）时才触发原生重绘（Dirty-Flag 驱动，静置态 0 重绘）。

#### `T4.2` macOS 原生极简胶囊实现（`NSPanel` + `NSVisualEffectView` + `CALayer`）
* **目标**：以零 WebView、约 400–600 行高内聚 Rust（`objc2` / `objc2-app-kit` / `objc2-quartz-core`）实现与现有视觉像素级一致的贴边胶囊。
* **实现规范**：
  1. 窗口层：使用非激活 `NSPanel`（不抢占当前全屏文档/会议窗口焦点），配置 `canJoinAllSpaces | fullScreenAuxiliary`，支持 `Alt + L` 原生 `setIgnoresMouseEvents`。
  2. 光学层：使用系统原生 `NSVisualEffectView`（匹配青瓷/晨雾/霓光材质与透明度）替代高能耗 CSS `backdrop-filter`，GPU 合成直通 WindowServer。
  3. 内容层：使用 `CALayer` / `CATextLayer` 渲染单行截断任务标题与沉静底部进度轨（纯属性动画 `CABasicAnimation`，无 CPU 帧循环）。
  4. 交互层：通过 `NSTrackingArea` 实现鼠标悬停展开轻量原生操作条（完成、切换任务、展开主面板、快录、穿透提示），移开鼠标 + 失焦 + 看门狗定时器三保险自动收起（100% 保留 `2026-12-24` 修复）；保留左/右/顶三边拖拽吸附与每 15 分钟贴边轻探滑出。

#### `T4.3` Windows 原生极简胶囊实现（`DirectComposition` + `Direct2D` + `DirectWrite`）
* **目标**：以零 WebView2、约 500–700 行高内聚 Rust（`windows` crate）实现 Windows 10/11 丝滑贴边胶囊。
* **实现规范**：
  1. 窗口层：无边框置顶工具窗（`WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOACTIVATE`），`Alt + L` 切换 `WS_EX_TRANSPARENT` 鼠标穿透；正确处理多显示器不同 DPI（Per-Monitor DPI Aware v2）。
  2. 光学与绘制层：采用 `DirectComposition` + `Direct2D` + `DirectWrite` 硬件加速绘制抗锯齿圆角、任务文字与底部进度轨，背景采用系统 Backdrop（Win11 `DWMWA_SYSTEMBACKDROP_TYPE` / Acrylic，Win10 优雅降级半透明合成）。
  3. 交互层：使用 `TrackMouseEvent(TME_LEAVE)` + 失焦钩子实现悬停操作条精准收起，杜绝残留；完整复现三边吸附与定时贴边轻探。

#### `T4.4` WebView 按需创建、空闲销毁与 `Alt + Space` 极速录入策略
* **目标**：达成 `KPI-1`（常驻内存 4–12 MB）与 `KPI-3`（冷启首帧 < 40 ms），同时保证中文 IME 零退化。
* **实现规范**：
  1. **冷启动路径**：进程启动仅初始化 Rust Core（SQLite WAL + `HotStore` + 快捷键 + 托盘 + MCP/HTTP/Socket）并立即挂出 `NativeCapsuleHost`。**若上次退出为胶囊态，启动阶段完全不创建 WebView**。
  2. **主面板懒创建与空闲回收**：
     * 首次打开主面板 / 日历 / 轨迹 / 设置：动态调用 `WebviewWindowBuilder::new(...)` 创建面板，页面挂载后通过 `T1.2` 的 `get_panel_bootstrap` 一次性灌入内存态数据。
     * 收起回胶囊：进入 `HiddenWarm` 状态（默认保留 180 秒，高频切换零延迟）；倒计时结束且无阻塞态时调用 `destroy()` 销毁 WebView（Windows 端同步确认关联的 WebView2 子进程退出释放内存）。
  3. **`Alt + Space` 一句话极速录入（IME 零风险方案）**：
     * **阶段 4.4A（必选，零 IME 风险）**：`Alt + Space` 优先复用原生 OS 单行输入控件（macOS `NSTextField` 浮窗 / Windows 原生 `Edit` + `Direct2D` 边框），天然获得 100% 系统级中文 IME 候选窗定位与 < 10 ms 呼出速度，输入内容直接送入 Rust NLP 解析器即时反馈解析出的时间/优先级/时长标签；
     * 若原有 NLP 实时解析逻辑目前位于 TypeScript 侧，则在本工单前置一步将其等价移植到 Rust Core（并用现有前端 NLP 单测用例生成跨语言 JSON Golden Test 100% 校验一致），同时保留 TS 侧供 `build:demo` 使用。
  4. **萌宠兼容策略**：默认关闭萌宠时 100% 走原生胶囊；用户开启萌宠时，使用原生位图帧序列（5 时段小道具 + 45m/90m 星光）渲染；若任何平台暂未完成萌宠原生绘制，则开启萌宠开关时自动无缝切至 `WebViewCapsuleHost` 并在关闭萌宠后自动回收回原生胶囊。

---

### Phase 5：全矩阵验证、视觉回归与 CI 门禁（负责：`Agent-Discovery-QA`）

#### `T5.1` 视觉与光学一致性自动化校验
* 针对青瓷 / 晨雾 / 霓光 3 套主题 × 3 档宽度（`240/280/340`）× 悬停/非悬停态，截屏对比「原生胶囊」与「设置页 1:1 预览 / 原 WebView 胶囊」。
* 验收门禁：结构相似度（SSIM）> `0.985`，文字截断、进度轨位置、悬停工具条自动消失 100% 通过人工 + 自动化核验。

#### `T5.2` 全量功能回归、中文 IME 专项与 24 小时老化测试（Soak Test）
* 回归清单：
  * `npm test`、`cargo test --manifest-path src-tauri/Cargo.toml`、`npm run build:demo` 100% 通过。
  * macOS Universal 与 Windows x64 Release 安装包实机测试：中文拼音/双拼/五笔输入法在 `Alt + Space` 与子任务输入框均无候选窗遮挡。
  * **24 小时老化测试**：自动化脚本模拟 500 次「打开面板 → 编辑/勾选 → 切回胶囊 → 等待 WebView 销毁 → 再次打开面板」循环 + 1,000 次 CLI/MCP 并发写入 + 模拟锁屏/休眠切换。
* 验收门禁：无崩溃、无句柄泄漏、常驻内存曲线呈锯齿状稳定回落至 `KPI-1` 基线内（无单调上涨趋势）、`KPI-1` 至 `KPI-7` 全部达标后，将默认引擎切换为 `native` 并产出 `docs/perf/final-report.md` 对比表。

---

## 5. 高风险点与强制熔断策略

| 风险点 | 触发场景 | 强制预防与熔断方案 |
| --- | --- | --- |
| **原生胶囊视觉与设置页预览漂移** | 后续改主题色只改了 CSS 忘改 Rust | 强制由 `shared/capsule-tokens.json` 单一源驱动，并在 CI 中加校验脚本，禁止在 Rust/CSS 中硬编码胶囊色值。 |
| **Windows WebView2 销毁后内存未立即归还** | 仅调用 `hide()` 或仍残留子窗口句柄 | 销毁前显式解除所有事件监听与 JS 回调引用，调用 `destroy()` 后由探针确认 `msedgewebview2.exe` 子进程数归零。 |
| **macOS 全屏 Space 切换丢失置顶或抢焦点** | 跨全屏 App 切换工作区 | `NSPanel` 必须设置 `NonactivatingPanel` 掩码与 `canJoinAllSpaces`，严禁在 Edge Peek 时调用 `makeKeyAndOrderFront`（改为 `orderFrontRegardless`）。 |
| **Rust/TS 逻辑双写分叉（如 NLP 解析、海报）** | 桌面端改了 Rust 但在线 Demo 仍用旧 TS | 建立 `tests/golden/*.json` 语言无关契约测试集，同一套输入/期望输出同时喂给 `cargo test` 和 `npm test` 校验。 |
| **某用户显卡驱动不兼容 DirectComposition/Metal** | 极少数老旧 Win10 / 黑苹果环境 | 启动初始化捕获错误并自动写入降级标记，静默切回 `WebViewCapsuleHost`，保证功能 100% 可用且无白屏。 |

---

## 6. 移交执行 Agent 的标准启动协议

将以下指令块与本文档一并交给负责执行的 Coding Agent：

```markdown
你正在执行 FloatPlan 的「路线 B（混合双态架构）100× 性能重构计划」，完整方案见 `docs/ROUTE_B_EXECUTION_PLAN.md`。

执行铁律：
1. 严禁跳过 Phase 0。在修改任何业务代码前，必须先完成 T0.1（产出真实文件映射 `docs/perf/repo-map.md`）与 T0.2（产出实机 Release 基线 `docs/perf/baseline-v0.json`）。
2. 严禁在未读取真实源码的情况下猜测文件路径、表结构或函数签名。
3. 严格按工单粒度推进（一次只做一个 Ticket，例如 T1.1），每个 Ticket 完成后必须输出：
   - 变更文件清单与核心设计说明；
   - 自动化测试结果（`cargo test` / `npm test` / `npm run build:demo`）；
   - 该 Ticket 对应的量化 Benchmark 前后对比数据（Before vs After）。
4. 严禁以牺牲任何现有功能、中文 IME 体验、跨平台兼容性或在线 Demo 构建为代价换取性能。
5. 所有涉及窗口引擎、音频引擎、海报渲染的切换必须保留特性开关与自动降级路径。

现在请从 `T0.1` 开始执行：先扫描仓库结构、依赖与热点代码，产出 `docs/perf/repo-map.md` 后停下来汇报并等待确认进入 `T0.2`。
```