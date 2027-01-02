# FloatPlan Agent Rules

## 1. Directory Map
- `src/`: React 19 + TS 前端核心（`App.tsx`、`components/`、`components/panel/`、`components/settings/`、`engine/shaderEngine.ts`、`lib/`、`stores/hudStore.ts`）。
- `src-tauri/`: Rust + Tauri v2 后端（`src/` IPC/DB/窗口/MCP/CLI/API、`src/platform/` 跨端封装、`crates/floatplan-core/` 无 GUI 核心库、`tauri.conf.json`、`tauri.windows.conf.json`）。
- 样式与主题：`src/styles/tokens.css`、`src/styles/index.css`、`tailwind.config.js`、`src/lib/appearance.ts`、`shared/capsule-tokens.json`（跨端胶囊 Token 单一事实源）。
- 落地页与文档：`docs/index.html`（单文件在线体验/落地页）、`docs/assets/`、`docs/RELEASE_CHECKLIST.md`、`docs/ROUTE_B_EXECUTION_PLAN.md`、`README.md`、`README.en.md`、`video/`。
- 脚本与治理：`scripts/check-cross-platform.sh`、`scripts/sync-web-demo.mjs`、`scripts/verify-visual-regression.mjs`、`tests/visual-baselines/`、`skills/floatplan/SKILL.md`（产品运行时技能）。

## 2. Verification Commands
每次修改代码后必须自动执行以下校验，全部通过后方可交付：
- TypeScript 类型检查：`npx tsc --noEmit`
- 前端单测与构建：`npm test && npm run build`
- Rust / Tauri 编译与单测：`cargo check --manifest-path src-tauri/Cargo.toml --workspace && cargo test --manifest-path src-tauri/Cargo.toml --workspace`
- 跨端门禁与 Web Demo 一致性（改动 `src-tauri/`、`tauri.conf.json` 或发布前必跑）：`bash scripts/check-cross-platform.sh && node scripts/sync-web-demo.mjs --check`

## 3. Model & Skill Routing
- **高推理档（Planning / Architecture / UI Review）**：架构与状态机规划、Route B 性能重构、窗口并发/跨端疑难 Bug 根因分析、大范围多文件改造前设计，以及提交前的 Design Engineer UI 审查。
- **中等档（Daily Coding）**：常规组件与交互实现、样式令牌微调、单元测试补充、文档与多语言文案同步、明确范围的小修复。
- **按需加载技能（`.agents/skills/`，仅在命中触发条件时读取）**：
  - `.agents/skills/tauri-cross-platform/SKILL.md`：改动 `src-tauri/` 窗口、路径、子进程、CSP、拖拽、托盘、全局快捷键或 CJK IME 守卫时触发。
  - `.agents/skills/theme-optics-system/SKILL.md`：改动 `tokens.css`、`shared/capsule-tokens.json`、系统深浅色同步、Tailwind v3 配置或 WebGL 胶囊着色器时触发。
  - `.agents/skills/route-b-perf-architecture/SKILL.md`：改动 `floatplan-core`、SQLite WAL/HotStore、Raw Binary IPC、原生胶囊宿主或性能基准脚本时触发。
  - `.agents/skills/release-demo-promo/SKILL.md`：发版核对、同步 `docs/index.html` 在线体验页、更新 `tests/visual-baselines/` 或撰写 `README`/`CHANGELOG`/宣发文案时触发。
  - `.agents/skills/design-engineer-review/SKILL.md`：前端页面/组件改动通过构建后、提交 Commit 或刷新视觉基线前触发（按 Vercel/Linear 标准做动效、浅深色层级与信息密度减法审查）。

## 4. Hard Rules
- **固定技术栈（Tailwind v3 + 原生 CSS 变量）**：锁定 Tailwind CSS v3（`tailwind.config.js`）与原生 CSS 变量（`src/styles/tokens.css`，`data-preset` × `data-theme`）；胶囊视觉参数以 `shared/capsule-tokens.json` 为单一事实源；禁止升级 Tailwind v4 或在组件/Rust 中硬编码主题色。
- **系统自适应深浅色同步**：默认跟随 `prefers-color-scheme`，`index.html`、`docs/index.html` 与 `src/lib/appearance.ts` 必须同步维护 `data-preset`、`data-theme`、`data-theme-mode` 及 `color-scheme`，杜绝首屏闪白与三端主题脱节。
- **macOS / Windows 行为一致性**：严禁在同步 `#[tauri::command]`、事件回调或持锁期间调用 `WebviewWindowBuilder::build()`；`src-tauri/src/platform/` 外禁用裸 `fs::canonicalize` 与 `Command::new("cmd")`；`tauri.conf.json` 必须保留双格式 CSP（`ipc:`/`http://ipc.localhost`、`asset:`/`http://asset.localhost`）及 `dragDropEnabled: false`；回车/Esc 交互必须接入 `useImeGuard()`；跨端改动必过 `bash scripts/check-cross-platform.sh`。
- **Web Demo 同源一致（Demo-Real Parity）**：拟真桌面区必须直接复用 `src/` 真实组件与本地状态 API，严禁再造平行的假耳签/假弹窗/假同步层；落地页拟真桌面与 MCP 专区统一使用 `src/styles/tokens.css` 语义变量（禁用 `.theme-terminal`、硬编码深蓝亮橙覆盖及 `backdrop-filter: blur(`）；同一快捷动作保持单一入口；涉及前端或 `docs/index.html` 的改动必过 `node scripts/sync-web-demo.mjs --check`（校验 CSS/JS 指纹及反偏离断言），并在 `1440×900` 与 `390×844` 视口实测浅深主题。
- **Git 多分支提交规范**：禁止直推 `main`；从 `main` 按主题切短分支（`feat/*`、`fix/*`、`perf/*`、`docs/*`、`chore/*`），遵循 Conventional Commits（`type(scope): summary`），保持小步可回滚提交并经 CI 门禁合入。
- **宣发文档极简 Emoji 规则**：`README.md`、`README.en.md`、`CHANGELOG.md` 及 `docs/` 宣发与落地页文案保持极简克制，默认不使用装饰性 Emoji（标题与列表严禁堆砌 Emoji），仅在必要状态标识处极克制使用。
