# GPT Image Studio

Beta 5.1。保存新密钥失败时请重新输入。缺少密钥时，聊天在付费审批前停止。在「API 服务商 → 管理」添加可信兼容服务和专用凭据，侧栏与光绘聊天同步切换。手动测试只读取模型列表。

Beta 5.1. Re-enter a new key after a failed save. Chat checks credentials before asking for paid approval. Manage trusted compatible providers and dedicated DSH keys in the sidebar. Studio chat shares the active profile. Testing only reads the model list.

GPT Image Studio 为 DeepSeek Harness 提供原生 GPT Image 2.6 工作台和 `gpt_image_studio_26` 工具，默认使用 DSH 已保存的 `OPENAI_API_KEY` 直连 OpenAI 官方 Images API。

- 对话工具每次执行前需要 DSH 原生一次性审批；不再接受模型自填的确认布尔值。
- 侧栏先生成不可变请求快照并显示确认，确认内容只消费一次；同一时间最多一个请求在途，不自动重试。
- 预览、确认和发送绑定同一份内容 SHA-256；预览加载完成前不能确认，确认弹窗展示实际底图/选区缩略图与哈希。Host 在准备、发送前重新核对未决请求风险；回执丢失时按请求编号核对，已经保存就展示作品，不重复发送。
- 结果区分进行中、未知、拒绝、已保存和保存失败；保存失败可下载或仅重试本地保存。恢复逐个验证正式/恢复/临时/内存副本，损坏副本不遮挡可读原件；JSON 缺失/损坏可由日志或恢复元数据重建；原件确实丢失会单独提示。
- PNG/JPEG/WebP 与蒙版有格式、尺寸和透明区域校验；图库损坏条目隔离显示。
- 本地图库和恢复记录保存在 `~/Pictures/GPT Image Studio/<profile-hash>/`，无遥测、可选自定义兼容服务、无额外运行时依赖。
- Beta：删除/Finder 仅 macOS；Windows/Linux 未实机验证；中文/English。
- `0.1.0-beta.5.1` 通过 GitHub Releases 提供公开测试版。项目由社区开发，未获 OpenAI 官方背书。

Beta 4 的重点：清理日志只删除日志文件（恢复副本/临时文件保留并如实报告部分失败）；恢复时按内容指纹选择正确原图，无法区分时保留全部版本并禁用自动覆盖，读取失败不会用空元数据覆盖提示词/用量；不可读日志进入风险签名并给出页面/确认警告；确认框加入高对比独立蒙版预览；请求完成后通过有上限的轮询、刷新/前台重新核对、回执核对同步状态；离开再进入保留编辑意图与草稿（蒙版笔触安全清除）；上传错误原因更具体。发布前真实环境验证使用 Flare/low/low/1024×1024 完成一次文生图（889 tokens）和一次蒙版局部编辑（1951 tokens），各一次付费图片请求；真实编辑将橙色杯改为绿色，但杯口/手柄形状和桌面反光略有变化。

GPT Image Studio provides a native GPT Image 2.6 workspace and `gpt_image_studio_26` tool for DeepSeek Harness. It defaults to the host `OPENAI_API_KEY` and calls OpenAI directly.

Each chat call asks for DSH's native one-time approval. The sidebar prepares an immutable snapshot and asks for explicit paid confirmation; one authorization is consumed by at most one request. Preview, confirmation and submission share a content SHA-256; editing requires a completed current preview, and the confirmation shows actual base/selection thumbnails plus hashes. The host rechecks unresolved-risk signatures before sending; a lost client receipt reconciles by request id and never resends an already-saved request. Results distinguish in-flight, unknown, rejected, saved and save-failed outcomes. Recovery validates final/recovery/temp/memory candidates independently and reconstructs missing metadata from journals; truly lost bytes are flagged separately. No telemetry, developer-operated relay or extra runtime dependency is included. Beta supports macOS trash/reveal only; Windows/Linux have not been runtime-tested. `0.1.0-beta.5.1` is a public Beta, not a stable release. Earlier Beta 4 validation made two real paid OpenAI image requests with `gpt-image-2.6-flare` (low/low/1024×1024): one generation and one masked edit. Sunburst, higher quality, other sizes, reference uploads, multi-turn edits and paid network-failure paths were not tested live. Manual deny/cancel approval clicks and an Electron-shell approval click-through were not exercised; native approval was verified in the DSH Web client. The masked edit changed the orange cup to green with a slight rim/handle shape change.
