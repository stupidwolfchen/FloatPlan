# FloatPlan 发版前双端一致性检查清单 (#92)

> 原则：**桌面 Release 资产与 Web 演示页必须同 commit、同前端产物同步发布，禁止只发一边。**

## 1. 版本与构建同步（P0）
- [ ] 确认 `package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 版本号一致。
- [ ] 运行 `npm test && npm run build && npm run build:demo`，确认 `docs/index.html` 与 App 前端产物来自同一 commit。
- [ ] 核对桌面设置页底部与 `docs/index.html` 演示页的 `vX.Y.Z (commit)` 短哈希完全一致。

## 2. 五场景三端感知一致性核对（P1 / P2）
使用共享内置演示数据模式（`?demo=1`）核对 macOS（WKWebView）、Windows（WebView2）、Chrome（Web 演示）五个固定场景：
- [ ] **主面板**：背景层次、圆角、阴影无窗口边缘裁切，顶边萌宠完整不裁头。
- [ ] **时间胶囊**：3px 底边时间轴、右端 AI 小队灯阵、9px 勿扰结界灯条表现一致。
- [ ] **萌宠三宠**：露珠 / 橘猫 / 水獭在静息、行走、伸懒腰、挥手、暂停打盹、庆祝跳跃下轮廓与动作一致（无 `feTurbulence` 滤镜差异）。
- [ ] **设置抽屉**：字号行高、昵称框宽度、版本号 + commit 展示正常；Web 端桌面专属项已带「桌面端效果」标注。
- [ ] **快速录入弹窗**：居中与阴影无裁切，Esc 优先关闭弹窗。

## 3. 桌面端专属能力实测（P3）
- [ ] macOS / Windows 桌面端实测：胶囊贴边隐藏与轻探、鼠标穿透锁定、窗口置顶、全局快捷键均正常生效。
- [ ] 确认安装包体积维持在十几 MB 量级，无多余大体积资源或内存常驻上涨。
