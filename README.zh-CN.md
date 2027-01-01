<p align="center">
  <img src="assets/icon-180.png" width="96" alt="光绘图标">
</p>

# 光绘 · GPT Image Studio

在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的对话里生成图片，打开侧栏就能从本地图库选图、涂选区域、继续修改。

[![Version](https://img.shields.io/badge/version-0.1.0--beta.5.1-blue.svg)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/tested-macOS-black.svg)](#兼容性与验证)

简体中文 · [English](README.md)　｜　[安装光绘](#安装光绘) · [配置服务商](#配置服务商) · [下载 Beta 5.1](https://github.com/chd44/dsh-gpt-image-studio/releases/tag/v0.1.0-beta.5.1)

**光绘是非官方开源插件。** 使用前请自备 API Key。图片服务按用量计费，提交前可以核对接收方、模型、提示词和选区。

![光绘 Beta 5.1 浅色工作台，左侧设置图片服务与参数，中央预览灯塔日落插画，右侧为本地图库](assets/screenshots/studio-light.png)

<sub>实拍于独立的 DSH Web 测试环境。海湾插画在本地绘制，凭据状态使用模拟数据。本页展示操作过程，未调用付费图片服务。[截图说明](assets/screenshots/README.md)</sub>

⭐ 如果你用光绘画出了喜欢的图，欢迎[在 GitHub 上点个 Star](https://github.com/chd44/dsh-gpt-image-studio)，谢谢支持！

## 安装光绘

1. 在 DSH 社区插件市场搜索 `dsh-gpt-image-studio`，核对仓库为 `chd44/dsh-gpt-image-studio`，安装并启用。[查看市场条目](https://awesome-dsh-plugin.com/p/chd44/dsh-gpt-image-studio/)
2. 从左侧栏打开 **光绘 · Beta 5**。工作台页头应显示 **Beta 5.1**。
3. 选好图片服务商后，在侧栏输入描述，或在对话里请助手调用 `gpt_image_studio_26`。

<details>
<summary>从 GitHub 直接安装、从 Beta 4 更新或卸载</summary>

在「插件」页点击「添加插件」旁的箭头，选择「安装第三方插件」。把下面的地址粘贴到「包名或地址」，核对版本后安装并启用。按 DSH 的提示重启。

```text
https://github.com/chd44/dsh-gpt-image-studio/releases/download/v0.1.0-beta.5.1/dsh-gpt-image-studio-0.1.0-beta.5.1.tgz
```

也可以下载 [ZIP](https://github.com/chd44/dsh-gpt-image-studio/releases/download/v0.1.0-beta.5.1/dsh-gpt-image-studio-0.1.0-beta.5.1.zip)，解压到固定位置，填入包含 `package.json` 的文件夹绝对路径。安装后保留这个目录。[核对 SHA-256](https://github.com/chd44/dsh-gpt-image-studio/releases/download/v0.1.0-beta.5.1/SHA256SUMS.txt)

使用 DSH 命令行管理 Web 配置时运行下面的命令。

```sh
dsh plugin --profile web add 'https://github.com/chd44/dsh-gpt-image-studio/releases/download/v0.1.0-beta.5.1/dsh-gpt-image-studio-0.1.0-beta.5.1.tgz'
```

若 Web 服务正在运行，重启使插件生效。卸载命令为 `dsh plugin --profile web remove dsh-gpt-image-studio`。桌面版请在「插件」页管理。

从 Beta 4 更新前，先等正在执行的请求结束，备份图库。若 DSH 提示重名，在同一配置里移除旧版后再安装。保留图库与凭据，首次提交前核对服务商和域名。

</details>

## 配置服务商

| 使用方式 | 设置方法 |
| --- | --- |
| OpenAI 官方 | 在 DSH 凭据中配置 `OPENAI_API_KEY`。已有密钥可继续用。需要相应的图片模型权限和 API 余额，ChatGPT 订阅不包含这部分用量。 |
| 兼容图片服务 | 打开 **API 服务商 → 管理 → 添加兼容服务**，输入名称、可信的 HTTPS 根地址、模型 ID 和该服务专用密钥，选择 **保存并切换**。 |

侧栏和光绘聊天工具共用当前选择。更改服务商或配置后，旧确认会失效。聊天会在申请付费前检查密钥状态。缺少密钥时，到「管理」里检查当前配置。

- 只在专用密码框输入密钥。同一地址改名时留空可保留已有密钥。更换地址需要重新配置。若带新密钥保存失败，请按提示重新输入，避免误用原来的账号。
- **测试连接** 会携带密钥访问该服务的 `GET /models`，不带提示词和图片。读取模型列表成功仍需确认账号拥有生图权限。
- 根地址示例为 `https://images.example.com/v1`。只有域名时自动补 `/v1`。兼容服务需支持 Bearer 鉴权、JSON 格式的 `/images/generations` 或表单格式的 `/images/edits`，返回一张 `data[0].b64_json` 编码的 PNG。暂不支持仅返回图片网址的接口。

## 从对话到局部修改

试试在 DSH 对话里描述想要的画面。

> 用光绘生成一张横版旅行海报。月光照在海湾上，左侧有一座红顶灯塔，右下方有一艘白帆船。

DSH 会为这一次调用请求批准。也可以直接在工作台输入描述，或上传 PNG、JPEG、WebP 参考图。每次请求生成一张 PNG。

假设你想保留灯塔和月色，只换掉船。在右侧图库选中作品，点 **继续编辑 → 局部修改**，在船上涂出选区，再输入修改要求。

> 把选中的小帆船换成一艘亮着暖灯的木船。保留灯塔、月亮和海面的倒影。

![深色工作台中，半透明选区覆盖了海面上的帆船](assets/screenshots/studio-dark.png)

点 **应用修改** 后，先核对底图、白色选区、目标地址、模型和提示词。点 **确认生成（付费）** 才会发送。点 **取消** 可返回继续修改。选区用于指导模型，周围细节也可能发生变化。

<details>
<summary>查看提交前的确认窗口</summary>

![确认窗口并排展示了底图和选区，并列出图片服务、模型和修改要求](assets/screenshots/studio-dialog.png)

</details>

## 费用、隐私与恢复

- 光绘不提供自营中转，也不收集遥测。确认后，所选服务商会收到提示词、使用的图片和蒙版，以及该服务的密钥。请先了解其计费和数据保存规则。
- DSH 原生审批决定聊天调用是否放行。若当前会话无法审批，请使用侧栏。聊天工具参数会进入对话上下文，可能包括图片数据。切勿将密钥粘贴到聊天或问题反馈里。
- 请求中断或结果未知时，先刷新并查看图库和请求记录。光绘不会自动重发。再次主动提交可能重复计费。图片已生成但保存失败时，优先下载或选择 **重试本地保存**。
- 图库在 `~/Pictures/GPT Image Studio/<profile-hash>/`。作品信息、请求记录和恢复副本可能包含提示词。移除服务配置后，旧凭据仍保存在 DSH，按需另行移除或吊销。

<details>
<summary>本地文件、删除范围和使用限制</summary>

- `<uuid>.png` 和同名 JSON 保存作品与参数。`.providers.json` 记录服务商配置，密钥由 DSH 保管。目录权限为 `0700`，文件为 `0600`。
- `.requests/` 保存请求记录，`.recovery/` 存放可恢复的作品。删除图库作品不会同时删除日志、恢复副本或聊天历史。清理已结束日志只清理对应日志。图库显示的用量仅统计仍保留且有回报的作品，实际收费以服务商账单为准。
- 只有内存副本时，请在退出进程前下载。遇到多个冲突版本请先分别保存。跨窗口操作要核对请求记录，切页后请重新检查选区。避免多个 DSH 进程同时写入同一图库。
- 参考图上限为 16 MiB 和 1600 万像素。聊天传入蒙版时，第一张底图须为 PNG。蒙版需尺寸相同、带透明与不透明区域，使用 8 位非交错 RGBA 或灰度加透明通道的 PNG。暂不支持批量生成、GIF 或 SVG 输出。

</details>

[隐私说明](PRIVACY.md) · [安全反馈](SECURITY.md) · [设计与数据存储](docs/ARCHITECTURE.md)

## 兼容性与验证

Beta 5.1 在 macOS 的 DSH `0.4.0-rc.1` 上验证，离线测试在 Node.js 22 和 24 上均为 69/69 通过。浏览器测试使用隔离 DSH Web 和模拟服务。Beta 4 的真实付费验证仅覆盖 Flare 低画质的一次生图和一次蒙版编辑。Windows 和 Linux 未实机验证。移动到废纸篓及在 Finder 中显示仅支持 macOS。

开发环境需要 Node.js `>=22.19.0`。浏览器测试还需要 macOS、DSH Desktop 和 Chrome。

```sh
npm test
npm run build
npm run pack:check
npm run test:browser
```

[验证记录](docs/VERIFICATION.md) · [更新日志](CHANGELOG.md) · [参与开发](CONTRIBUTING.md) · [MIT 许可证](LICENSE)
