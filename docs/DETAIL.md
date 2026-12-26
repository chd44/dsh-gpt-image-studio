# GPT Image Studio

GPT Image Studio 为 DeepSeek Harness 添加一个独立的 GPT Image 2.6 工作台，以及可在会话中调用的 `gpt_image_studio_26` 工具。

- 使用 DSH 已保存的 `OPENAI_API_KEY`，直连 OpenAI 官方 Images API。
- 支持 Sunburst / Flare、文生图和图片编辑。
- 提供侧栏工作台、本地图库、多选清理和 Token 参考统计。
- OpenAI API 按量计费；生成前要求明确确认，不自动重试。
- Beta：图库删除与 Finder 定位仅支持 macOS；尚未发布 npm 或插件市场。

GPT Image Studio adds a dedicated GPT Image 2.6 workspace to DeepSeek Harness. It reuses the DSH `OPENAI_API_KEY`, calls OpenAI directly, saves gallery works locally and requires confirmation before paid generation. This beta is not yet published to npm or a plugin marketplace.
