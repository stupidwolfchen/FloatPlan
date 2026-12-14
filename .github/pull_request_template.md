## 改动说明

- 关联 Issue / 背景：
- 核心变更：

## Tauri v2 跨平台自查清单（PR 门禁）

> 若不涉及对应项，请保留勾选项并注明 `N/A`。

### 1. Rust 后端与窗口并发
- [ ] **禁止同步建窗**：所有 `WebviewWindowBuilder::build()` 均在 `async fn`（配合 `spawn_blocking`）或独立线程中执行，未在同步 `#[tauri::command]`、事件回调或持锁期间建窗（规避 Windows WebView2 死锁）。
- [ ] **路径规范化**：未在 `src-tauri/src/platform/` 之外直接调用 `std::fs::canonicalize`（统一使用 `platform::canonicalize_path` / `platform::simplify_path` 剥离 Windows `\\?\` 前缀）。
- [ ] **受管子进程**：Windows 拉起外部工具均设置 `CREATE_NO_WINDOW`（`0x0800_0000`），避免闪黑窗与 `&` 等 Shell 元字符注入。
- [ ] **可写数据落盘**：应用可写数据全部落盘至 `app_data_dir()`，未写入安装目录。

### 2. WebView 协议源、CSP 与前端交互
- [ ] **双格式 CSP**：若修改 `tauri.conf.json` 的 `csp`，已同时放行 `ipc:` 与 `http://ipc.localhost`、`asset:` 与 `http://asset.localhost`。
- [ ] **拖拽策略**：使用 HTML5 `draggable` / `onDragStart` / `onDrop` 的窗口已在配置中显式设置 `"dragDropEnabled": false`（或页内拖拽改用 Pointer Events）。
- [ ] **CJK 输入法守卫**：新增或修改回车提交 / Esc 关闭逻辑均已接入 `useImeGuard()`（同时校验 `isComposing`、`key === 'Process'`、`keyCode === 229` 及防抖窗口）。

### 3. 三端系统集成与发布
- [ ] **托盘 / 快捷键 / 通知**：macOS 保留必要菜单项，Windows 托盘弹窗不抢焦点，Linux 托盘已绑定菜单。
- [ ] **测试验证**：已通过 `npm test`、`npm run build` 及三端 CI（`ubuntu-22.04` / `windows-latest` / `macos-latest`）。
