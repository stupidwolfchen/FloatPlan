---
schema: design-md/1.0
mode: operate
project: FloatPlan (微澜待办)
version: 0.2.0-draft
omitted: []
---

# FloatPlan (微澜待办) — DESIGN.md

## 1. Overview
- **产品定位**：面向开发者与知识工作者的纯本地、零焦虑桌面悬浮待办与多 AI 编程助手状态监控 HUD（Tauri v2 + React + TypeScript + SQLite，macOS & Windows）。
- **唯一视觉观点**：**「深翠琉璃 × 暖瓷微澜」**——摒弃通用暗黑霓虹或白底紫渐变 SaaS 模板，以“水面微澜与温润瓷器”为材质隐喻。胶囊层采用高通透深翠玉玻璃，主面板与捕获层采用暖瓷白磨砂面，所有交互像落入静水的涟漪：触发时清晰可感，静止时退回背景零干扰。
- **核心记忆点**：
  1. **深翠琉璃 Focus Capsule**：左侧是人的时间（进度光轨 + 极简控制），右侧是 AI 小队光点（**安静到只在等你确认时才呼吸**），顶部由 **澜仔（水滴精灵）双爪跨边界趴在 1px 高光边沿**形成 2.5D 空间景深。
  2. **事件驱动微澜水位**：QuickCapture 与今日面板底部的双层透明水波随今日完成度自然升降，平时静止省电，仅在任务新增或勾选瞬间轻荡 1.2 秒。

## 2. Colors
全站采用感知均匀的 **OKLCH** 色彩空间定义原始色、语义色与状态色。深色表面与中性灰均融入青黛/暖玉色相倾向，**严禁使用纯黑 `#000000` 或无色相冷灰**。

```yaml
color:
  primitive:
    # 暖瓷白阶梯（浅色主面板 / 捕获卡）
    porcelain-50:   { $value: "oklch(0.985 0.008 160)", $type: color }
    porcelain-100:  { $value: "oklch(0.962 0.012 165)", $type: color }
    porcelain-200:  { $value: "oklch(0.915 0.018 170)", $type: color }
    # 深翠琉璃阶梯（Focus Capsule / 夜露青黛深色）
    jade-950:       { $value: "oklch(0.165 0.036 188)", $type: color }
    jade-900:       { $value: "oklch(0.220 0.048 184)", $type: color }
    jade-800:       { $value: "oklch(0.295 0.062 180)", $type: color }
    jade-600:       { $value: "oklch(0.520 0.110 172)", $type: color }
    jade-500:       { $value: "oklch(0.620 0.125 168)", $type: color }
    jade-300:       { $value: "oklch(0.800 0.095 166)", $type: color }
    jade-100:       { $value: "oklch(0.935 0.042 168)", $type: color }
    # 文字色阶（带青墨倾向）
    ink-900:        { $value: "oklch(0.225 0.024 185)", $type: color }
    ink-600:        { $value: "oklch(0.455 0.025 182)", $type: color }
    ink-400:        { $value: "oklch(0.625 0.020 180)", $type: color }
    mist-100:       { $value: "oklch(0.955 0.012 170)", $type: color }
    mist-300:       { $value: "oklch(0.790 0.025 174)", $type: color }
    # 优先级与 AI 状态语义色（沿用 FloatPlan 四档柔和色板）
    coral-rose:     { $value: "oklch(0.665 0.165 18)",  $type: color } # P0 高优先级
    warm-amber:     { $value: "oklch(0.765 0.145 75)",  $type: color } # P1 / AI 待确认呼吸灯
    sky-cyan:       { $value: "oklch(0.720 0.130 232)", $type: color } # AI 运行中（Claude/Cursor）
    mint-emerald:   { $value: "oklch(0.725 0.145 158)", $type: color } # P3 / AI 已完成 / 勾选光晕

  semantic:
    # 浅色面板（暖瓷白）
    surface-panel:       { $value: "oklch(0.985 0.008 160 / 0.90)", $type: color }
    surface-card:        { $value: "oklch(0.992 0.005 160 / 0.82)", $type: color }
    border-porcelain:    { $value: "oklch(0.860 0.028 172 / 0.65)", $type: color }
    text-primary:        { $value: "{color.primitive.ink-900}", $type: color }
    text-secondary:      { $value: "{color.primitive.ink-600}", $type: color }
    text-muted:          { $value: "{color.primitive.ink-400}", $type: color }
    # 琉璃胶囊（深翠玉玻璃）
    capsule-bg-start:    { $value: "oklch(0.305 0.064 179 / 0.86)", $type: color }
    capsule-bg-end:      { $value: "oklch(0.195 0.046 188 / 0.92)", $type: color }
    capsule-rim-top:     { $value: "oklch(0.890 0.055 172 / 0.38)", $type: color }
    capsule-rim-bottom:  { $value: "oklch(0.140 0.038 188 / 0.60)", $type: color }
    capsule-text:        { $value: "{color.primitive.mist-100}", $type: color }
    capsule-text-sub:    { $value: "{color.primitive.mist-300}", $type: color }
    # 核心动作与状态
    action-primary:      { $value: "{color.primitive.jade-500}", $type: color }
    action-primary-hover:{ $value: "{color.primitive.jade-600}", $type: color }
    priority-p0:         { $value: "{color.primitive.coral-rose}", $type: color }
    priority-p1:         { $value: "{color.primitive.warm-amber}", $type: color }
    priority-p2:         { $value: "{color.primitive.jade-500}", $type: color }
    priority-p3:         { $value: "{color.primitive.mint-emerald}", $type: color }
    ai-running:          { $value: "{color.primitive.sky-cyan}", $type: color }
    ai-waiting:          { $value: "{color.primitive.warm-amber}", $type: color }
    ai-done:             { $value: "{color.primitive.mint-emerald}", $type: color }
```

## 3. Typography
沿用「时间河手账流」的编辑感排版：日期与品牌主标题使用衬线体营造静谧手账感，任务正文与按钮使用高清晰无衬线体，计时器/时长/快捷键一律启用 `font-variant-numeric: tabular-nums` 防止数字跳动。

```yaml
typography:
  font-display: "'Noto Serif SC', 'Songti SC', 'Georgia', serif"
  font-body: "'PingFang SC', 'HarmonyOS Sans SC', 'MiSans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
  font-mono: "'JetBrains Mono', 'SF Mono', ui-monospace, monospace"
  scale:
    date-header:   { size: "1.25rem",  lineHeight: 1.25, weight: 600, letterSpacing: "-0.02em" }
    panel-title:   { size: "0.9375rem",lineHeight: 1.35, weight: 600, letterSpacing: "-0.01em" }
    task-body:     { size: "0.875rem", lineHeight: 1.45, weight: 450 }
    capsule-label: { size: "0.8125rem",lineHeight: 1.20, weight: 500 }
    pill-meta:     { size: "0.75rem",  lineHeight: 1.20, weight: 500, numeric: "tabular-nums" }
    micro-badge:   { size: "0.6875rem",lineHeight: 1.15, weight: 600, numeric: "tabular-nums" }
```

## 4. Layout
- **三层渐进空间结构**：
  1. **贴边胶囊层（Focus Capsule）**：高度 `46px`，宽度 `340px–420px`，默认透明度 `84%`（悬停 `96%`）。**顶部预留 `36px` 透明穿透画布区（`pointer-events: none`）**，专供澜仔跨边界趴边与微庆祝跳跃，避免被 OS 窗口裁切。
  2. **紧凑主面板 / QuickCapture 浮层**：宽度 `360px–400px`，从胶囊底部向下展开（间距 `10px`），默认透明度 `92%`，底部保留 `24px` 微澜水波安全区。
  3. **周规划工作台（Weekly Workbench）**：7 列等宽时间流栅格，列间距 `8px`，卡片内边距 `10px 12px`，最小列宽 `128px`（窄屏自动折叠为水平可滚或 3 日视图）。
- **间距步进**：以 `4px` 为基准步进（`4 / 8 / 12 / 16 / 20 / 24`）。
- **点击热区**：桌面端高频图标按钮（`✓`、`+`、`•••`）最小热区 `28px × 28px`，复选框热区不小于 `24px × 24px`。

## 5. Elevation & Depth
用**顶部 1px 镜面高光 + 底部暗边 + 青黛色相环境投影**替代生硬黑框，在浅色壁纸与深色 IDE 背景上都能清晰分离层次：

```yaml
elevation:
  capsule-jade:
    backdrop: "blur(20px) saturate(150%)"
    shadow: "inset 0 1px 0 oklch(0.89 0.055 172 / 0.38), inset 0 -1px 0 oklch(0.14 0.038 188 / 0.60), 0 12px 32px oklch(0.16 0.045 186 / 0.36)"
  panel-porcelain:
    backdrop: "blur(24px) saturate(135%)"
    shadow: "inset 0 1px 0 oklch(1 0 0 / 0.78), 0 16px 40px oklch(0.24 0.04 180 / 0.14), 0 2px 6px oklch(0.24 0.04 180 / 0.06)"
  drag-lift:
    shadow: "0 18px 36px oklch(0.26 0.06 176 / 0.22), 0 0 0 1px oklch(0.62 0.125 168 / 0.45)"
```

## 6. Shapes
严格遵循**同心圆角原则**（`外圆角 = 内圆角 + 内边距`）：
- Focus Capsule：`9999px`（全胶囊）
- 主面板 / QuickCapture 卡片：`20px`
- 内部输入框 / 任务分组区：`12px`（外 `20px` - 内边距 `8px`）
- 语义解析胶囊 / AI 来源标签：`9999px` 或 `8px`
- 周规划任务卡片：`10px`

## 7. Motion & Micro-interaction
严格遵循**可打断四铁律**与 **GPU 合成器红线**（仅动画 `transform`、`opacity`、`clip-path`，严禁逐帧动画 `width`/`height`/`blur`/`box-shadow`）：

```yaml
motion:
  # 操作态干脆弹簧（QuickCapture 展开、语义胶囊落位、卡片拖拽归位）
  spring-snappy:    { type: spring, stiffness: 420, damping: 32, mass: 0.8 }
  # 舒缓弹簧（澜仔轻跳、面板展开、水波升降）
  spring-gentle:    { type: spring, stiffness: 260, damping: 28, mass: 1.0 }
  # 悬停意图延迟（防误触）
  hover-intent:
    expand-delay:   "240ms"
    dock-slide-out: "260ms"
    leave-grace:    "340ms"
  # 关键动效时长
  duration-check:   "180ms"   # SVG 对勾描边
  duration-ripple:  "420ms"   # 勾选 / AI 提示同心涟漪
  duration-unfold:  "220ms"   # 胶囊→面板 clip-path 锚点展开
  duration-wave:    "1200ms"  # 任务变更触发的微澜荡漾（随后静止）
  duration-breathe: "2400ms"  # 仅 AI 待确认态的光点呼吸周期
  easing-out:       "cubic-bezier(0.22, 1, 0.36, 1)"
  reduced-motion:   "关闭所有呼吸、水波、跳跃与缩放，降级为 <= 120ms opacity 切换或即时更新"
```

### Tauri v2 跨平台窗口展开规范
- **禁止逐帧调用 OS 窗口 `setSize`**（macOS `WKWebView` 与 Windows `WebView2` 均会出现边框撕裂与掉帧）。
- 采用**“OS 窗口一步到位 + WebView 内部锚点展开”**：先将透明窗口扩至目标尺寸，随后在前端用 `220ms` 的 `clip-path` + `translateY(-6px → 0)` + `opacity` 从胶囊锚点垂落展开。

## 8. Voice & Content Strategy
- **反焦虑克制文案**：不用倒计时压迫用户，Focus Capsule 统一显示平静正向计时的 `已伴随 18m`；不用“你落后了/逾期警告”等说教语气。
- **自然语言复述确认**：QuickCapture 解析栏标题固定为 `已为你识别`，以结构化胶囊复述时间、时长与优先级，主按钮统一为动词明确的 `确认添加`。
- **AI 协作措辞**：AI 小队状态采用轻声汇报语态（如 `Claude Code · 等待确认架构方案`），按钮仅提供 `确认` / `切回窗口` / `稍后`。

## 9. Components

| 组件 | Default | Hover / Focus-Visible | Active / Triggered | Idle / Reduced-Motion |
| :--- | :--- | :--- | :--- | :--- |
| **Focus Capsule** | 84% 透明深翠琉璃，顶部 1px 高光，光轨静驻 | 升至 96% 透明，内部高光层微移 | 按钮即时响应（`scale(0.94)`），状态立刻更新 | 窗口失焦或勿扰时暂停全部环境动效 |
| **AI Squad Orbs** | 运行态/完成态低亮静默圆点，**零动画** | 显示 1 行极简 tooltip（助手名 + 耗时） | `needs_confirmation` 触发柔和呼吸 + 单次同心波纹；点击展开确认浮卡 | 减少动态模式下改为静态双环高对比描边 |
| **QuickCapture Input** | 暖瓷白半透明输入框，占位提示自然语言示例 | 聚焦出现 `2px` 翡翠柔光外环（`:focus-visible`） | 输入实时解析，语义胶囊按稳定 `key` 弹簧落位；回车即刻写入 | 禁用胶囊位移，直接淡入显示 |
| **Task Checkbox** | `18px` 极细青灰描边圆环 | 边框转为翡翠绿，内底微染 8% 翡翠色 | 勾选瞬间绘制对勾 + 释放 `420ms` 同心涟漪 + 触发底部水波轻荡 | 仅即时切换实心勾选态 |
| **EdgePatrolPet (澜仔)** | 爪子压在胶囊顶部 1px 高光边上，偶发眨眼 | 轻微抬头注视光标，小芽微晃 | 任务完成原地轻跳 + 4–6 颗星光（`600ms`）；QuickCapture 打开时探头好奇注视 | 静卧胶囊边沿，关闭眨眼与跳跃 |

## 10. Do's and Don'ts
- **Do**：
  - 点击或按快捷键的**同一帧**就完成状态变更与持久化，动效只负责视觉呈现，绝不通过禁用按钮或吞掉点击来掩盖跳变。
  - 在 Tauri 中监听窗口失焦、最小化、录屏/勿扰态与 `prefers-reduced-motion`，满足任一条件即停止呼吸灯与水波动画，确保后台 0% GPU 空转。
  - 对高光闪烁、呼吸灯使用独立伪元素动画 `opacity`/`transform`，避免触发重绘（Repaint）。
- **Don't**：
  - 禁止使用 `transition: all`。
  - 禁止逐帧动画 `backdrop-filter`、`box-shadow`、`width` 或 `height`。
  - 禁止让所有 AI 光点同时呼吸闪烁——只有真正需要用户确认的节点才允许动起来。
  - 禁止用 Emoji 替代核心功能图标（统一使用 `1.5px` 细线 SVG 图标）。
