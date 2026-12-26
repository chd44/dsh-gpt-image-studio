<p align="center">
  <img src="assets/icon-180.png" width="128" alt="GPT Image Studio icon">
</p>

# GPT Image Studio · 光绘

**A lightweight, native GPT Image 2.6 workspace for DeepSeek Harness.**

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.1.0--beta.1-blue.svg)](CHANGELOG.md)
[![Platform](https://img.shields.io/badge/platform-macOS-black.svg)](#compatibility)
[![DSH plugin](https://img.shields.io/badge/DeepSeek%20Harness-plugin-blue.svg)](package.json)

[简体中文](README.zh-CN.md) · English

GPT Image Studio adds two ways to work with **GPT Image 2.6** inside [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness):

- **Chat generation** through the native `gpt_image_studio_26` tool.
- **A visual studio** in the left sidebar, with text-to-image, reference uploads, local mask edits and a local gallery.

The plugin is deliberately small. It calls the official OpenAI Images API directly, uses your existing DSH `OPENAI_API_KEY`, has no extra runtime dependencies, and does not include ads, analytics, accounts or a proxy server.

> **Beta status:** `0.1.0-beta.1` is a source-only private beta. It has not been published to npm or submitted to a plugin market. See [Beta limitations](#beta-limitations).

![GPT Image Studio workspace in light mode](assets/screenshots/studio-light.png)

<sub>Screenshot from the packaged plugin installed in an isolated DSH profile. Demo gallery artwork and usage values are offline sample data, not personal images or OpenAI generations.</sub>

## Features

- 🎨 **GPT Image 2.6** — choose `gpt-image-2.6-sunburst` for detailed work or `gpt-image-2.6-flare` for fast drafts.
- 💬 **Chat and studio** — one host service powers the conversation tool and the sidebar panel.
- 🖼️ **Create and edit** — text prompts, uploaded PNG/JPEG/WebP references, multi-turn source edits and transparent-mask edits.
- 🗂️ **Local gallery** — saved PNGs, prompts, parameters and reported token usage, shared across sessions.
- 🧹 **Safe cleanup** — single or multi-select removal and clear-gallery, with confirmation and macOS Trash recovery.
- 🔐 **Private by design** — keys stay in DSH's credential service; the plugin does not store, log or return them.
- 🪶 **Zero extra runtime dependencies** — a small native host and client bundle.
- 🌐 **English and 简体中文** UI.

### Dark mode and paid confirmation

| Dark mode | Before a paid request |
|---|---|
| ![GPT Image Studio in dark mode](assets/screenshots/studio-dark.png) | ![Paid generation confirmation dialog](assets/screenshots/pay-confirm.png) |

See [screenshot provenance](assets/screenshots/README.md). The paid dialog can be cancelled without sending a request.

## Compatibility

| Component | Tested / supported |
|---|---|
| DeepSeek Harness runtime | `0.3.0-rc.5`, isolated web profile on macOS; Desktop integration is not replaced by this beta |
| Node.js | `>=22.19.0` |
| Text generation and image editing | API path covered by offline tests; direct OpenAI requests only |
| Gallery delete and Finder reveal | macOS only |
| Windows / Linux | Generate, download and manage through Finder-style actions are not available; hide or disable destructive actions cleanly |
| Chat tool name | `gpt_image_studio_26` |

The beta has not been verified on every DSH release, operating system or OpenAI account type. Organization verification, model access and billing are controlled by OpenAI.

## Requirements

1. A running DeepSeek Harness Desktop that supports local plugin bundles.
2. An OpenAI API key with access to GPT Image 2.6 and available API credits.
3. Node.js `>=22.19.0`.

This plugin uses **OpenAI API billing**. A ChatGPT subscription is not an API key, and this plugin does not use OAuth logins or third-party relays.

## Installation (private beta)

The package is not on npm yet. Maintainers can install the local checkout:

```bash
git clone https://github.com/chd44/dsh-gpt-image-studio.git
cd dsh-gpt-image-studio
npm test
```

Then use **Plugins → Add plugin** in DSH Desktop and choose the local package directory, or use the DSH CLI with the absolute directory path:

```bash
dsh plugin --profile desktop add "/absolute/path/to/dsh-gpt-image-studio"
```

Restart DSH if your installation asks you to. A future release will document npm and marketplace installation.

## Configure the API key

Save an OpenAI API key named `OPENAI_API_KEY` in DSH's credential settings. The plugin resolves this key on the host at request time through `ctx.credentials`; it does not read `.env` files or accept a key from the browser.

Never commit a real key to this repository or paste it into an issue.

## Usage

### From the sidebar

1. Open **AI 绘图 / GPT Image Studio** in the left sidebar.
2. Describe the image, choose a model and parameters, and click **Generate image**.
3. Review the paid-call confirmation dialog, then confirm. The result is saved immediately to the local gallery.
4. To edit, select a gallery image and choose **Continue editing**, or upload a reference image. You can paint a transparent mask for a targeted edit.
5. Use **Select / 多选** to choose several works and move them to the Trash together. Restore from the macOS Trash if needed.

### From chat

Ask your DSH agent to generate an image, for example:

> Generate one image with GPT Image 2.6 Flare at low quality: a coral-red sunset over the Sydney Opera House, screen-print poster style, no text.

The `gpt_image_studio_26` tool requires `confirm: true`. The agent must ask for your explicit approval before setting it. The plugin uses a separate tool name from the personal build so both can coexist. It never retries a paid request automatically: if a connection fails or the result is uncertain, check the gallery before trying again.

Supported prompt inputs are listed in the table below. The response contains a gallery id, the image metadata and reported token usage, **not your local filesystem path**.

| Tool input | Values / meaning |
|---|---|
| `prompt` | Required text, up to 32,000 characters |
| `confirm` | Required literal `true` after explicit user approval |
| `model` | `gpt-image-2.6-sunburst` (default), `gpt-image-2.6-flare` |
| `quality` | `high` (default), `medium`, `low`, `auto` |
| `complexity` | `high` (default), `medium`, `low` |
| `size` | `auto` (default), `1024x1024`, `1536x1024`, `1024x1536`, `2048x2048` |
| `source` | Previous studio gallery UUID for editing |
| `reference` | PNG, JPEG or WebP data URL supplied by the user (max 16 MB in the UI) |
| `mask` | Same-size PNG data URL; transparent pixels mark the edit area |

Every paid call produces one PNG. `n` and automatic retries are intentionally unsupported.

## Local data and privacy

- Gallery location: `~/Pictures/GPT Image Studio/<profile-hash>/` (macOS and other systems using a Pictures folder).
- Each work has `<uuid>.png` plus `<uuid>.json` with prompt, model, parameters, timestamp, parent id and reported token usage. File modes are private to the current user (`0600`) inside a `0700` directory.
- The plugin does not write API keys to gallery metadata or logs. It does not send telemetry.
- Prompts, selected reference images, masks and source images are sent to `api.openai.com` for generation. OpenAI's own terms and privacy policy apply.
- The gallery token total only reflects works still in the local gallery; it is **not a bill** and disappears when works are deleted.

Read [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md) for the full boundaries.

## Beta limitations

- macOS is the only platform with implemented gallery Trash and Finder reveal. Other platforms can generate and download, but destructive/reveal buttons are hidden and the host rejects those actions with `platform`.
- One PNG per request; no batch jobs, GIF or SVG output.
- Official OpenAI API only. No custom Base URL, relay, ChatGPT OAuth or third-party provider support.
- Gallery listing loads all metadata; pagination and thumbnail caching are future work.
- Token totals are informative API-reported values, not billing reconciliation.
- No real paid generation is run by the automated test suite. Fetch and filesystem boundaries are tested offline.
- Not published to npm or the DSH community market yet. Source code is owned by `chd44`.

## Development

```bash
npm test          # node:test offline suite
npm run build     # syntax and manifest validation
npm run pack:check
```

The tests use temporary directories and a fake `fetch`; they never call OpenAI or touch your real gallery. See [CONTRIBUTING.md](CONTRIBUTING.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and the [beta verification log](docs/VERIFICATION.md).

## License

[MIT](LICENSE) © 2026 [chd44](https://github.com/chd44)
