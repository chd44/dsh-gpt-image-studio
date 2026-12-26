<p align="center">
  <img src="assets/icon-180.png" width="128" alt="GPT Image Studio 图标">
</p>

# GPT Image Studio · 光绘

**为 DeepSeek Harness 打造的轻量原生 GPT Image 2.6 绘图工作台。**

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.1.0--beta.1-blue.svg)](CHANGELOG.md)
[![Platform](https://img.shields.io/badge/platform-macOS-black.svg)](#兼容性)
[![DSH plugin](https://img.shields.io/badge/DeepSeek%20Harness-plugin-blue.svg)](package.json)

简体中文 · [English](README.md)

GPT Image Studio 在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 中加入两种使用 **GPT Image 2.6** 的方式：

- **对话生图**：原生工具 `gpt_image_studio_26`。
- **可视化工作台**：左侧栏独立入口，支持文生图、上传参考图、本地涂抹修改和历史图库。

插件刻意保持轻量：直接调用 OpenAI 官方 Images API，优先复用 DSH 已保存的 `OPENAI_API_KEY`，没有额外运行时依赖，也没有广告、统计、开发者账号或中转服务器。

> **Beta 状态：** `0.1.0-beta.1` 是仅源码发布的私有测试版本，尚未发布到 npm，也尚未提交到插件市场。请先阅读[当前限制](#当前限制)。

![GPT Image Studio 浅色工作台](assets/screenshots/studio-light.png)

<sub>截图来自在隔离 DSH profile 中安装的打包插件。展示图库及 Token 数值为离线示例数据，不是个人图片，也不是 OpenAI 实际生成或计费数据。</sub>

## 功能

- 🎨 **GPT Image 2.6**：`gpt-image-2.6-sunburst` 偏重细节，`gpt-image-2.6-flare` 适合快速草稿。
- 💬 **对话与工作台共用图库**：同一个后端服务同时支撑对话工具和左侧栏页面。
- 🖼️ **创建与编辑**：文字描述、PNG/JPEG/WebP 参考图、多轮原图编辑和透明蒙版局部修改。
- 🗂️ **本地图库**：保存 PNG、提示词、参数和 API 回报的 Token 用量，跨会话可见。
- 🧹 **安全清理**：单张、多选和清空图库，删除前确认，并移入 Mac 废纸篓以便恢复。
- 🔐 **凭据隔离**：密钥留在 DSH 凭据服务，插件不保存、不记录、不返回密钥。
- 🪶 **零额外运行时依赖**：独立原生 Host 与 Client Bundle。
- 🌐 **中英文界面**。

### 深色主题与付费确认

| 深色主题 | 付费请求之前 |
|---|---|
| ![GPT Image Studio 深色主题](assets/screenshots/studio-dark.png) | ![付费生成确认弹窗](assets/screenshots/pay-confirm.png) |

截图来源说明见 [assets/screenshots/README.md](assets/screenshots/README.md)。确认弹窗可以直接取消，不会发送请求。

## 兼容性

| 项目 | 已验证 / 支持情况 |
|---|---|
| DeepSeek Harness 运行时 | `0.3.0-rc.5`，macOS 隔离 web profile；本测试版不会替换 Desktop 配置 |
| Node.js | `>=22.19.0` |
| 文生图与图片编辑 | API 路径已有离线测试；仅直连 OpenAI 官方接口 |
| 图库删除、Finder 定位 | 目前仅 macOS |
| Windows / Linux | 可以生成和下载；删除与 Finder 操作会隐藏并由后端返回 `platform` |
| 对话工具名 | `gpt_image_studio_26` |

当前 Beta 尚未在所有 DSH 版本、操作系统或 OpenAI 账户类型上实测。组织验证、模型权限和扣费由 OpenAI 控制。

## 环境要求

1. 支持本地插件 Bundle 的 DeepSeek Harness Desktop。
2. 一个有 GPT Image 2.6 权限和 API 余额的 OpenAI 官方 API Key。
3. Node.js `>=22.19.0`。

本插件使用 **OpenAI API 按量计费**。ChatGPT 订阅不是 API Key，本插件不通过 OAuth 登录，也不经第三方中转。

## 安装（私有测试版）

尚未发布到 npm。项目维护者可以安装本地检出目录：

```bash
git clone https://github.com/chd44/dsh-gpt-image-studio.git
cd dsh-gpt-image-studio
npm test
```

随后在 DSH Desktop 中打开 **Plugins → Add plugin**，选择本地包目录；也可以使用 DSH CLI 并传入绝对路径：

```bash
dsh plugin --profile desktop add "/absolute/path/to/dsh-gpt-image-studio"
```

如果当前环境需要重启，请重启 DSH。未来正式发布时会补充 npm 与插件市场安装方式。

## 配置 API Key

在 DSH 凭据设置中保存名为 `OPENAI_API_KEY` 的 OpenAI 官方 API Key。插件在真正发起请求时才通过 Host 端的 `ctx.credentials` 读取；不会读取 `.env` 文件，也不会接受浏览器上传的 Key。

请不要把真实 Key 提交到仓库，也不要粘贴到 Issue 中。

## 使用方法

### 左侧栏工作台

1. 打开左侧栏的 **AI 绘图 / GPT Image Studio**。
2. 输入画面描述、选择模型和参数，点击「生成图片」。
3. 查看付费确认弹窗并确认；图片会立即保存到本地图库。
4. 选择历史图片后点「继续编辑」，也可以直接上传参考图。需要局部修改时在预览上涂抹。
5. 点击「多选」可勾选多张图片并一起移入废纸篓；误删可从 Mac 废纸篓恢复。

### 在对话里使用

直接对 DSH Agent 说：

> 用 GPT Image 2.6 Flare 低画质生成 1 张图：珊瑚红日落下的悉尼歌剧院，丝网印刷旅行海报风格，无文字。

`gpt_image_studio_26` 工具要求 `confirm: true`。Agent 必须得到你的明确同意，才能将该字段设为 `true`。独立版使用不同的工具名，因此可以与个人版共存。插件不会自动重试付费请求：遇到网络错误或结果不明确时，请先检查图库，再决定是否重新生成。

工具返回值包含图库 id、图片元数据和 API 回报的 Token 用量，**不包含你的本机绝对路径**。

| 输入 | 取值 / 含义 |
|---|---|
| `prompt` | 必填，最多 32,000 字符 |
| `confirm` | 必填，必须是用户明确同意后的 `true` |
| `model` | `gpt-image-2.6-sunburst`（默认）、`gpt-image-2.6-flare` |
| `quality` | `high`（默认）、`medium`、`low`、`auto` |
| `complexity` | `high`（默认）、`medium`、`low` |
| `size` | `auto`（默认）、`1024x1024`、`1536x1024`、`1024x1536`、`2048x2048` |
| `source` | 要编辑的图库 UUID |
| `reference` | 用户提供的 PNG、JPEG 或 WebP Data URL（界面限制 16 MB） |
| `mask` | 同尺寸 PNG Data URL，透明区域表示要修改的位置 |

每次请求只生成 1 张 PNG。刻意不支持 `n` 和自动重试。

## 本地数据与隐私

- 图库位置：`~/Pictures/GPT Image Studio/<profile-hash>/`（macOS 及使用 Pictures 目录的系统）。
- 每张作品包含 `<uuid>.png` 与 `<uuid>.json`，记录提示词、模型、参数、时间、来源 id 和 API 回报的 Token 用量。文件权限为当前用户私有（目录 `0700`，文件 `0600`）。
- 插件不会把 API Key 写入图库或日志，也不发送遥测。
- 生成时，提示词、所选参考图、蒙版和原图会发送到 `api.openai.com`，并受 OpenAI 自身条款与隐私政策约束。
- 图库里的 Token 合计只统计现存作品，删除作品后相应数字会减少；它**不是账单**。

完整边界见 [PRIVACY.md](PRIVACY.md) 和 [SECURITY.md](SECURITY.md)。

## 当前限制

- 目前只有 macOS 实现了废纸篓和 Finder 定位；其他平台可以生成和下载，危险操作按钮会隐藏，Host 会返回 `platform`。
- 每次只生成 1 张 PNG；暂无批量任务、GIF 或 SVG 输出。
- 仅支持 OpenAI 官方 API；暂无自定义 Base URL、中转、ChatGPT OAuth 或第三方模型。
- 图库一次读取全部元数据；分页和缩略图缓存留待后续版本。
- Token 是 API 回报的参考值，不是账单核对工具。
- 自动化测试不会发起真实付费生图；网络和文件边界使用离线替身测试。
- 尚未发布 npm 包或 DSH 社区插件市场，仓库归 `chd44` 所有。

## 开发

```bash
npm test          # node:test 离线测试
npm run build     # 语法与清单检查
npm run pack:check
```

测试只在临时目录运行，使用假的 `fetch`，不会调用 OpenAI，也不会读取你的真实图库。详见 [CONTRIBUTING.md](CONTRIBUTING.md)、[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) 和 [Beta 验证记录](docs/VERIFICATION.md)。

## 许可证

[MIT](LICENSE) © 2026 [chd44](https://github.com/chd44)
