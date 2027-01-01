<p align="center">
  <img src="assets/icon-180.png" width="96" alt="GPT Image Studio icon">
</p>

# GPT Image Studio · 光绘

Generate an image in [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) chat, open it in the sidebar and paint over the part you want to change. Your work stays in a local gallery.

[![Version](https://img.shields.io/badge/version-0.1.0--beta.5.1-blue.svg)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/tested-macOS-black.svg)](#compatibility-and-verification)

[简体中文](README.zh-CN.md) · English　｜　[Install](#installation) · [Choose a provider](#choose-a-provider) · [Beta 5.1 release](https://github.com/chd44/dsh-gpt-image-studio/releases/tag/v0.1.0-beta.5.1)

**This is an unofficial, open-source plugin.** Bring your own API key. Image providers charge for usage. Review the destination, model, prompt and selection before sending.

![Beta 5.1 in light mode with image settings on the left, a lighthouse at sunset on the canvas and the local gallery on the right](assets/screenshots/studio-light-en.png)

<sub>Captured in an isolated DSH Web profile. The lighthouse illustrations were drawn locally and the credential status uses test data. No paid image calls were made for these examples. [About the screenshots](assets/screenshots/README.md)</sub>

⭐ If you’ve made something you love with GPT Image Studio, consider [giving the project a star on GitHub](https://github.com/chd44/dsh-gpt-image-studio).

## Installation

1. Search the DSH community market for `dsh-gpt-image-studio`. Verify that the repository is `chd44/dsh-gpt-image-studio`, then install and enable the plugin. [View the listing](https://awesome-dsh-plugin.com/p/chd44/dsh-gpt-image-studio/)
2. Open **GPT Image Studio** in the sidebar and check that the header says **Beta 5.1**.
3. Choose your provider. Enter a prompt in the studio or ask the agent to use `gpt_image_studio_26` in chat.

<details>
<summary>Install directly from GitHub, upgrade from Beta 4 or uninstall</summary>

In **Plugins**, open the arrow beside **Add plugin** and choose **Install third-party plugin**. Paste this URL, check the version, then install and enable. Restart DSH if prompted.

```text
https://github.com/chd44/dsh-gpt-image-studio/releases/download/v0.1.0-beta.5.1/dsh-gpt-image-studio-0.1.0-beta.5.1.tgz
```

Alternatively, extract the [plugin ZIP](https://github.com/chd44/dsh-gpt-image-studio/releases/download/v0.1.0-beta.5.1/dsh-gpt-image-studio-0.1.0-beta.5.1.zip) into a permanent directory and paste the absolute path of the folder containing `package.json`. Keep that directory in place. [Verify the SHA-256 checksums](https://github.com/chd44/dsh-gpt-image-studio/releases/download/v0.1.0-beta.5.1/SHA256SUMS.txt).

For a CLI-managed Web profile, run the following command.

```sh
dsh plugin --profile web add 'https://github.com/chd44/dsh-gpt-image-studio/releases/download/v0.1.0-beta.5.1/dsh-gpt-image-studio-0.1.0-beta.5.1.tgz'
```

Restart the Web profile if it is running. To uninstall, run `dsh plugin --profile web remove dsh-gpt-image-studio`. Manage the Desktop profile through its Plugins page.

Before upgrading from Beta 4, let pending requests finish and back up your gallery. If DSH reports a duplicate plugin, remove the old version from that profile and reinstall. Keep your gallery and credentials. Verify the provider and domain before your first request.

</details>

## Choose a provider

| Provider | Setup |
| --- | --- |
| OpenAI | Save `OPENAI_API_KEY` in DSH credentials or reuse your existing key. You need access to the image model and API billing. A ChatGPT subscription does not cover API usage. |
| Compatible Images service | Open **API provider → Manage → Add compatible service**. Enter a profile name, trusted HTTPS base URL, model ID and dedicated key. Choose **Save and switch**. |

The sidebar and the Studio chat tool share the selected provider. Changing the profile invalidates pending approvals. Chat checks credential status before requesting paid approval. If the key is missing, open **Manage** to check the active profile.

- Enter a key only in the dedicated password field. When renaming a profile at the same URL, leave the field blank to keep its key. A new URL needs its own key. If saving a new key fails, enter it again before saving.
- **Test connection** sends the key to the service’s `GET /models` endpoint without prompts or images. A successful response does not guarantee access to image generation.
- A base URL might look like `https://images.example.com/v1`. A bare origin defaults to `/v1`. The service must accept Bearer authentication and JSON at `/images/generations` or multipart forms at `/images/edits`. It must return one PNG in `data[0].b64_json`. URL-only responses are unsupported.

## From chat to a masked edit

Try this in DSH chat.

> Use GPT Image Studio to make a landscape travel poster. Moonlight falls across a bay, with a red-roofed lighthouse on the left and a white sailboat in the lower right.

DSH requests approval for that call. You can also start in the sidebar with a prompt or a PNG, JPEG or WebP reference. Each request produces one PNG.

To change just the boat, choose the image in the gallery, click **Continue editing → Edit area** and paint over the sailboat. Then describe the edit.

> Replace the sailboat with a wooden boat lit by warm lanterns. Keep the lighthouse, moon and reflections.

![Dark mode with the sailboat selected for editing in the moonlit bay](assets/screenshots/studio-dark-en.png)

Click **Apply edit** to review the base image, mask, destination, model and prompt. White marks the selected area. **Confirm paid generation** sends the request. **Cancel** takes you back to the draft. A mask guides the model, so nearby details may also change.

<details>
<summary>Preview the confirmation dialog</summary>

![Confirmation showing the selected provider, base image, high-contrast mask and edit instructions](assets/screenshots/studio-dialog-en.png)

</details>

## Billing, privacy and recovery

- The plugin has no telemetry or developer-operated relay. After approval, the selected provider receives the prompt, any selected images and mask, and its dedicated key. Review its pricing and data retention policy.
- DSH controls chat approvals. If approval is unavailable, use the sidebar. Chat tool arguments enter the conversation context and may include image data. Never put a key in chat or an issue.
- If the connection drops or a result is unknown, refresh and check the gallery and request history before resubmitting. The plugin never retries automatically. A new submission can incur another charge. If generation succeeded but saving failed, download the result or use **Retry local save**.
- The gallery lives in `~/Pictures/GPT Image Studio/<profile-hash>/`. Metadata, request records and recovery files may contain prompts. Removing a profile leaves its credentials in DSH. Remove or revoke unused keys separately.

<details>
<summary>File layout, deletion and limits</summary>

- Each work has a `<uuid>.png` and matching JSON metadata. Provider settings live in `.providers.json`. DSH manages keys. Gallery directories use mode `0700` and files use `0600`.
- Request records live in `.requests/` and recovery copies in `.recovery/`. Deleting a gallery item leaves request logs, recovery copies and chat history intact. Clearing finished logs affects only those logs. Token counts cover remaining works with usage data. Check your provider for actual charges.
- Download memory-only copies before quitting. Save conflicting recovery versions separately. Check the request history when switching windows and recheck your mask after changing panels. Avoid running multiple DSH processes against one gallery.
- References are limited to 16 MiB and 16 million pixels. A chat mask requires a PNG base and a matching 8-bit, non-interlaced RGBA or grayscale-plus-alpha PNG mask with transparent and opaque pixels. Batch generation, GIF and SVG output are unsupported.

</details>

[Privacy](PRIVACY.md) · [Security reporting](SECURITY.md) · [Architecture and storage](docs/ARCHITECTURE.md)

## Compatibility and verification

Beta 5.1 was verified on macOS with DSH `0.4.0-rc.1`. All 69 offline tests passed on Node.js 22 and 24. Browser tests used isolated DSH Web profiles and simulated services. Earlier paid checks covered one low-quality Flare generation and one masked edit in Beta 4. Windows and Linux have not been tested. Trash and Finder integration are macOS-only.

Development requires Node.js `>=22.19.0`. Browser tests additionally require macOS, DSH Desktop and Chrome.

```sh
npm test
npm run build
npm run pack:check
npm run test:browser
```

[Verification record](docs/VERIFICATION.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [MIT license](LICENSE)
