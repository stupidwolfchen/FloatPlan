<div align="center">
  <img src="src-tauri/icons/128x128.png" width="72" alt="FloatPlan" />
  <h1>FloatPlan</h1>
  <p>轻量级跨平台桌面悬浮计划任务与并行专注工具（支持 macOS &amp; Windows）。</p>

  <p>
    <a href="README.md">English</a> | <strong>简体中文</strong>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Tauri-v2-24C8D8?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=111" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-64748B?style=flat-square" alt="macOS & Windows" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-38BDF8?style=flat-square" alt="License: MIT" /></a>
  </p>
</div>

---

## 简介

**FloatPlan** 采用通透的 Slate Mist 磨砂玻璃质感与本地 SQLite 存储，安静悬浮于桌面之上。工作时可将主面板收起为极简「时间胶囊」，支持最多 4 项任务并行专注、跨天容量均摊计算，以及不打断思路的独立悬浮提醒窗口。

## 介绍视频与实操截图

- **28 秒产品介绍视频（1080p MP4）**：[点击查看 / 下载 `floatplan-intro.mp4`](docs/assets/floatplan-intro.mp4) —— 完整讲解产品目标痛点、主面板规划与跨天负荷、时间胶囊并行切换、独立提醒与桌面快捷键。
  <sub>视频源码位于 [`video/`](video/)，可使用 <code>hyperframes render video -o docs/assets/floatplan-intro.mp4 -f 30</code> 重新渲染。</sub>

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/screenshot-main-panel.png" alt="主面板与跨天负荷" width="320" /><br />
      <sub><strong>主面板</strong> · 智能排序、4 项并行专注条与跨天均摊负荷预警</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/screenshot-focus-capsule.png" alt="时间胶囊并行切换与子任务" width="440" /><br />
      <sub><strong>时间胶囊</strong> · 悬停操作栏、并行任务秒切与胶囊内子任务勾选</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/screenshot-reminder-popup.png" alt="独立悬浮提醒窗口" width="380" /><br />
      <sub><strong>独立悬浮提醒</strong> · 任务截止告警（立即专注/顺延）与定期休息提醒</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/screenshot-settings.png" alt="偏好设置与功能配置" width="320" /><br />
      <sub><strong>偏好设置</strong> · 胶囊三档尺寸、macOS 全屏上方常驻与提醒位置预设</sub>
    </td>
  </tr>
</table>

## 核心特性

| 模块 | 功能亮点 |
| --- | --- |
| **主面板与时间胶囊** | 主面板支持自由缩放并记忆尺寸；可一键收起为三档尺寸的时间胶囊（紧凑 / 标准 / 宽屏），支持悬停操作栏、快速切换进行中任务及子任务进度抽屉。 |
| **并行专注与计时** | 支持最多 **4 项任务并行专注**，胶囊可选开启剩余倒计时与 25+5 番茄钟提示。 |
| **智能规划与容量负荷** | 支持小时小数预估（如 `0.5h`）、开始/截止时间设置、跨天任务按天均摊计入今日负荷，以及基于 `P0`–`P3` 的智能排序。 |
| **独立悬浮提醒** | 独立的毛玻璃提醒弹窗，支持 **5 个预设位置 + 拖拽自定义位置**、定期休息提醒、任务开始/截止提醒、静音/延后与设置内真实弹窗预览。 |
| **桌面级交互与数据安全** | 鼠标穿透锁定、自定义全局快捷键、极速录入浮窗、macOS 全屏应用上方展示胶囊与提醒（可配置），以及本地 SQLite 7 天自动快照与 JSON/Markdown 导入导出。 |

## 全局快捷键

以下 3 组全局快捷键均可在「设置」中自定义：

| 默认快捷键 | 功能 |
| --- | --- |
| `Alt + Space` | 呼出 / 隐藏极速录入浮窗 |
| `Alt + L` | 开启 / 解除鼠标穿透锁定 |
| `Alt + M` | 切换主面板 / 时间胶囊模式 |

## 快速开始

### 环境要求

- **Node.js** 22+
- **Rust** 工具链与 **Tauri CLI**（`cargo-tauri` v2）

### 本地开发与打包

```bash
# 1. 安装前端依赖
npm install

# 2. 启动本地开发模式
cargo tauri dev

# 3. 运行前后端测试
npm test
cargo test --manifest-path src-tauri/Cargo.toml

# 4. 构建生产安装包
cargo tauri build
```

> 推送 `v*` 标签后，[`.github/workflows/release.yml`](.github/workflows/release.yml) 会自动构建 macOS Universal（`.dmg` / `.app`）与 Windows（`.exe` / `.msi`）产物。

## 开源协议

基于 [MIT License](LICENSE) 开源。
