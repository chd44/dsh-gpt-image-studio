<p align="center">
  <img src="assets/icon-180.png" width="128" alt="GPT Image Studio icon">
</p>

# GPT Image Studio · 光绘

**A lightweight, native GPT Image 2.6 workspace for DeepSeek Harness.**

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.1.0--beta.5.1-blue.svg)](CHANGELOG.md)
[![Platform](https://img.shields.io/badge/platform-macOS-black.svg)](#compatibility)
[![DSH plugin](https://img.shields.io/badge/DeepSeek%20Harness-plugin-blue.svg)](package.json)

[简体中文](README.zh-CN.md) · English

GPT Image Studio adds two interfaces to [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness):

- **Chat generation** through the native `gpt_image_studio_26` tool.
- **A visual studio** in the left sidebar with text-to-image, reference uploads, whole-image and masked edits, a local gallery and recovery tools.

**[Beta 5.1](https://github.com/chd44/dsh-gpt-image-studio/releases/tag/v0.1.0-beta.5.1)** · [Installation package](https://github.com/chd44/dsh-gpt-image-studio/releases/download/v0.1.0-beta.5.1/dsh-gpt-image-studio-0.1.0-beta.5.1.tgz) · [Installation guide](#installation-from-github)

⭐ If you’ve made something you love with GPT Image Studio, consider [giving the project a star on GitHub](https://github.com/chd44/dsh-gpt-image-studio).

The sidebar and chat share one active image provider. If saving a new key fails, enter the key again before saving. Chat checks the selected credential before requesting paid approval. If it is missing or unreadable, open **API provider → Manage**.

Default OpenAI uses the existing DSH `OPENAI_API_KEY`. No developer-operated relay or analytics.

Use **API provider → Manage → Add compatible service**. Enter a label, trusted HTTPS base URL (e.g. `https://images.example.com/v1`), model ID and a dedicated API key. A bare origin defaults to /v1. Save and switch applies to the sidebar and the Studio chat tool. Check the actual destination before approving. Old approvals expire after changes. New keys go to DSH credentials. Leaving the key blank retains it only for the same URL. Removing profiles does not delete saved credentials.

**Test connection** reads /models with that key, without prompts or images. It cannot verify paid operations. Compatible services must support Bearer authentication, JSON /images/generations or multipart /images/edits (image, mask), and a single PNG in data[0].b64_json. No URL download or native vendor APIs.

> Beta 5.1 was tested using simulated image services. The earlier paid checks cover specific Beta 4 scenarios. See the [verification record](docs/VERIFICATION.md).

![GPT Image Studio workspace](assets/screenshots/studio-light.png)

<sub>The screenshots are the beta.1 visual baseline and predate the beta.2 through beta.4 safety UI. The immutable confirmation snapshot with image thumbnails, high-contrast mask preview, unresolved-request/history panels, recovery warnings and log-cleanup controls are not shown in these older captures. Demo artwork and usage values are offline samples, not personal images or OpenAI billing data.</sub>

## Earlier releases

**Changed in beta.4 relative to beta.3**

- **Log cleanup is log-only.** Clearing finished request logs removes only request-journal files. Recovery images, recovery metadata and temporary files stay; if any journal delete fails the result reports failed/partial instead of success.
- **Recovery never guesses away an original.** Final, recovery, temp and memory candidates are verified individually. A stored content fingerprint selects the correct copy; when two different valid images cannot be distinguished, both are kept, both are downloadable and automatic retry is disabled. A transient read error in existing final metadata aborts repair instead of overwriting prompt/usage with empty values.
- **Unreadable journals are risk, not absence.** An existing journal that cannot be read after trying all valid copies becomes an `unreadable_journal` issue and joins the host risk signature; old confirmations are rejected, new dialogs warn, and the page shows which logs are unreadable.
- **Selection is visible on light and dark images.** The paid confirmation now has a separate high-contrast mask preview (dark backing, white selected areas) and the overlay no longer uses screen blending. Browser tests check the preview styling and the actually uploaded mask pixels.
- **Completed requests update the page.** In-flight work is polled with a bounded interval while idle/visible, refresh/focus rechecks state, and a lost receipt that later saves updates the same request id: an unchanged draft clears with a success notice, a changed draft is kept. Returning to the workbench preserves an explicit gallery/reference edit mode and prompt; mask strokes are cleared safely. A removed preview shows a non-blocking source-unavailable notice rather than locking unrelated text generation. Saved requests whose work files disappeared are shown as missing.
- **Leaving during generation is reconciled.** The request id and submitted draft are captured before sending. Re-entering the workbench checks that id: saved work clears an unchanged old draft with a completion notice and selects the work; a newly written draft is kept; in-flight, unknown or temporarily uncheckable requests show accurate blocked/warning text and never resend automatically. Refresh/focus and the bounded poll recover a saved request after a missing receipt plus failed first status queries. A user may still explicitly confirm the same prompt again for one new paid request.
- **Cleanup UI matches its scope.** The cleanup dialog now names finished logs of works whose confirmed move to Trash succeeded, in both Chinese and English. A successful save adds its saved request locally so the “Clear finished logs” entry appears immediately after the first image without a manual refresh. The delete dialog says it handles the entries selected for this confirmation instead of claiming it lists ids.
- **Small usability fixes:** upload errors distinguish file size, unsupported type, browser decode, pixel limit and PNG-normalization size; chat tool descriptions spell out JPEG/WebP and PNG mask/first-image requirements.
- Beta 4 included 61 Node tests; browser coverage adds in-flight receipt loss polling, preserved edit mode, specific upload errors, mask preview, cleanup/recovery preservation and journal-unreadable risk.

**Retained from beta.3**

- **Preview and submission are the same bytes.** Gallery status rows carry a SHA-256 of the complete PNG; preview URLs request that exact hash and the host refuses to serve another content version. Editing is disabled until the current preview has loaded. The confirmation dialog shows the actual base/selection thumbnail plus snapshot hashes, and `prepare` rejects an unexpected `sourceHash` before any grant or network send. Refreshing after a replacement reloads the new preview and resubmits only that new content.
- **Receipts, risk and failures stay coherent.** `prepare` captures the unresolved-request signature. `create` (and the chat approval path) rechecks it on the host; if another window/entry produced a new unknown request meanwhile, the old acknowledgement is rejected with `risk-changed` and zero send. The browser reconciles a lost response body by authorization id via `GET ?request=<id>`, displays an already-saved work, and never silently sends twice. Failed/unknown/save-failed request records remain visible across refresh; 400/401/403/429 are distinct from 408/5xx/timeout/empty/bad-body outcomes.
- **Recovery chooses the intact copy.** The host validates every available original (final, recovery, un-renamed `.tmp-*`, memory) and uses the first intact one; a corrupt recovery PNG can no longer mask a valid final PNG. Missing/corrupt final JSON is recoverable from recovery metadata or the request journal. Effective `saved`/`save_failed` status is derived from verifiable items even when a journal update fails; generated bytes that truly cannot be recovered are reported as lost instead of a normal failure.
- **Clear deletion/retention boundaries.** Trash moves only the gallery PNG and work JSON; request journals (which include prompts), recovery copies, temporary files and chat history remain. A separate confirmed action clears only finished request logs and never unresolved evidence. A Trash reply lost after the system moved the directory is reported as `uncertain`, not as failed and rolled back.
- **Format integrity and dimensions.** PNG validation now decodes Adam7 interlaced passes, validates palettes/indexed color, chunk ordering and complete row data; JPEG validates full marker/scan structure and WebP requires a real frame chunk, not only a VP8X header. Declared MIME must match real content. Requested `size` and actual output `width×height` are recorded separately and mismatches are surfaced while preserving the valid image.
- **Faster refresh, stronger interaction.** A status refresh reads each complete PNG and metadata once and decodes each PNG once (Beta 2 did that twice); 10×1024² median refresh time changed from about 393ms to 204ms on this machine. Invalid masks can be corrected in place without refresh, brush width adapts to small images, pointerup draws the final segment, and timestamp/content checks keep late image loads from overwriting a newer preview or in-progress stroke.
- **Browser regression** now pins `zh-CN`, adds a fresh `en-US` profile smoke, and covers content-binding loading race, lost receipt reconciliation, HTTP rejection persistence, risk change from another entry, invalid-mask repair, log cleanup, canvas unmount and more. At beta.3 the Node suite was 54 tests.

- **One-time paid approval**
  - Sidebar: **Generate / Apply edit** builds a validated, immutable snapshot and returns a short-lived, one-use authorization. The confirmation dialog shows the exact operation, base image, mask presence, model, parameters and prompt. Only **Confirm paid generation** sends it.
  - Chat: the host registers a `tools/pre-execute` gate that returns `ask` after input and credential checks pass. DSH's native one-time approval (`allowed-once`) runs before execution; denial, cancellation or unavailable approval sends nothing. A fresh call needs fresh approval.
  - No `confirm: true` boolean is accepted from the model as proof of consent.
  - At most one paid request can be in flight per gallery. A grant is consumed atomically before any network call. Replays, duplicate clicks and concurrent submits cannot reuse it. There are no automatic retries.
- **Explicit request states**
  - `in_flight` (sent, awaiting result), `unknown` (network/abort/invalid response, may have been billed), `failed` (definitive HTTP rejection), `saved`, and `save_failed`.
  - Each paid request has an id persisted under the gallery. `in_flight` records left by a restart become `unknown`. Refresh and panel re-entry keep unresolved warnings visible.
- **Recovery without repaying**
  - Once valid image bytes arrive, they are kept in a private recovery area if the final metadata save fails. The sidebar offers **Download PNG** and **Retry local save**. Retry performs no OpenAI request.
  - If even recovery writes fail, bytes remain downloadable from process memory for that session.
- **Frozen intent and safer editing**
  - A failed replacement file clears the old image first and blocks submission until a valid image is chosen or the draft is explicitly cleared.
  - Previews that fail to load clear the draft instead of turning an edit into a text generation.
  - Source files are fingerprinted when a grant is prepared and rechecked before sending; a removed/replaced source makes the grant `stale` with zero upstream requests.
  - JPEG/WebP uploads are normalized to PNG in the browser (including browser-applied orientation), and all references are checked server-side.
- **Validated images and masks**
  - PNG CRC, chunk structure, zlib data, row filters/length and dimensions are checked without a runtime image dependency. JPEG and WebP dimensions are parsed. References are capped at 16 MB in the UI / 16 million pixels; decoded PNG output is capped at 64 MiB before parsing so a tiny compressed image cannot inflate unbounded memory in the host.
  - Local masks must be 8-bit non-interlaced PNGs with an alpha channel, matching the first input image's dimensions, and containing both transparent and opaque pixels. A mask with a non-PNG first image is rejected.
- **Resilient local gallery**
  - Complete works require matching filename/id metadata and a valid PNG. Missing images, damaged metadata, invalid images, orphan images and unexpected file types appear separately and never crash the panel.
  - GIF/ambiguous records are not counted as complete works. Totals only include complete surviving works.
  - Trash moves one validated item directory at a time into a hidden staging area, then hands that directory to macOS Trash. A failure rolls back; a crashed rollback is restored on the next gallery preparation. Batch operations report a result per id.
- **Privacy and safety**
  - Keys stay in DSH credentials on the host; no key is sent to the client, journal, recovery metadata or tool result.
  - Tool results omit prompt/source text (the prompt is already a tool argument and is visible to the model as conversation input). Gallery API rows omit local paths and unknown fields.
  - File and subdirectory permissions are owned by the user (`0700` directories, `0600` files). Existing gallery roots are tightened when prepared.
- **Offline-friendly verification**: 69 Node tests, actual `npm pack`/unpack checks, a real Chromium E2E against mock upstream and isolated install/uninstall.

## Compatibility

| Item | Status |
|---|---|
| DSH runtime | `0.4.0-rc.1`, macOS, tested in isolated `web` profiles |
| Node.js | `>=22.19.0`; offline suite run on Node 22.23.2 and 24.22.3 (see verification log) |
| Text generation | Real Flare low/low 1024×1024 generation succeeded in the Beta 4 release validation on 2026-12-26 (65 input / 824 output / 889 total tokens); beta.1 also had a real Flare smoke test |
| Editing, masking, Sunburst | Real Flare low/low 1024×1024 masked edit succeeded in the Beta 4 release validation on 2026-12-26 (1127 input / 824 output / 1951 total tokens). The color change succeeded; cup rim/handle shape changed slightly. Sunburst, higher quality and other sizes were not live-tested |
| Chat approval | Host integration tests cover allow/deny/cancel; a real DSH Web native approval was clicked once by the user (`allowed-once`) and sent exactly one local mock then one real image request. Manual deny/cancel and an Electron-shell click-through were not exercised |
| Windows / Linux | Generation and download are expected to work but were not tested in a DSH runtime. Trash and Finder reveal are macOS-only and unavailable elsewhere |
| DSH Desktop profile | Beta 5.1 loaded locally. Installation and removal tested in isolated Web profiles |

OpenAI organization verification, model entitlement and billing are controlled by OpenAI. Check your account before enabling paid use.

## Requirements

1. DeepSeek Harness Desktop that can install plugin bundles. `0.4.0-rc.1` is the tested runtime; newer compatible DSH releases may work but are not claimed here.
2. For official mode, an OpenAI **API** key with GPT Image 2.6 access and available API credits.
3. Node.js `>=22.19.0` when running the source test suite or a DSH CLI profile.

This plugin uses API billing. A ChatGPT subscription is not an API key. A custom provider bills and processes requests under its own terms.

## Installation from GitHub

Use **DeepSeek Harness 0.4.0-rc.1** or a compatible build. This Beta is distributed through GitHub Releases. No npm account or registry installation is required.

### Desktop

1. Open **Plugins**, click the arrow beside **Add plugin**, then choose **Install third-party plugin**.
2. Paste the release URL into the package or address field. Keep npm as the registry.

```text
https://github.com/chd44/dsh-gpt-image-studio/releases/download/v0.1.0-beta.5.1/dsh-gpt-image-studio-0.1.0-beta.5.1.tgz
```

3. Check the source and version, install and enable the plugin, then open **GPT Image Studio** in the sidebar. Restart if prompted.

For a local installation, [download the plugin ZIP](https://github.com/chd44/dsh-gpt-image-studio/releases/download/v0.1.0-beta.5.1/dsh-gpt-image-studio-0.1.0-beta.5.1.zip), extract it to a permanent folder, and use the absolute path of the folder containing `package.json` in the same dialog. Keep this folder in place. You can check either download against [SHA256SUMS.txt](https://github.com/chd44/dsh-gpt-image-studio/releases/download/v0.1.0-beta.5.1/SHA256SUMS.txt).

### CLI · web profile

```sh
dsh plugin --profile web add 'https://github.com/chd44/dsh-gpt-image-studio/releases/download/v0.1.0-beta.5.1/dsh-gpt-image-studio-0.1.0-beta.5.1.tgz'
```

Restart the web profile if it is running. To uninstall from that profile, run `dsh plugin --profile web remove dsh-gpt-image-studio`. The Desktop profile is app-managed. Use its Plugins page for installation and removal.

## Updating from Beta 4

Wait for pending requests to finish and back up your gallery. If DSH reports a duplicate plugin, uninstall the existing version in that profile and install from the link above. Keep your gallery and credentials. Verify the provider and domain before the next request.

## Configure the API key

For OpenAI, save an API key named `OPENAI_API_KEY` in DSH's credential settings (or provide it through DSH's normal launch environment). The plugin resolves it at request time through the host `ctx.credentials`; it does not read `.env` directly or return keys to the browser. New custom keys are submitted via the password field to the local DSH host.

Never commit a real key or paste it into an issue.

## Using the sidebar

1. Open **光绘 · Beta 5 / GPT Image Studio** in the left sidebar.
2. Enter a prompt, select model/parameters, optionally upload a PNG/JPEG/WebP reference.
3. Click **Generate image** (or **Apply edit**). The plugin validates the draft and displays a frozen confirmation dialog before contacting the image provider.
4. Check the operation, base image/mask status, parameters and prompt. Click **Confirm paid generation** to send exactly once; **Cancel** sends nothing.
5. For edits, choose a gallery work and **Continue editing**, or upload a reference. Use **Edit area** to paint a mask. Re-selecting the same thumbnail preserves the loaded dimensions; a multi-pointer gesture only draws with the first active pointer and Pointer Cancel rolls back that stroke.
6. If a request returns an unknown result, a persistent **Unresolved requests** panel shows its id and warns that another submit may charge again. Refresh/re-entering does not hide it. If a selection was cleared, you must choose local or whole-image editing again; no silent mode conversion occurs.
7. If generation succeeds but saving fails, use **Generated images awaiting local recovery** to download or retry only the local save. Do not regenerate.

## Chat tool

Ask the DSH agent to generate or edit an image. The host tool `gpt_image_studio_26` asks for a native DSH approval for that **exact** call before execution. Each approval is one-time and applies only to that call. Denial/cancellation/unavailable approval means zero requests. The plugin does not retry.

If the current DSH session disables approvals or has no answerer, the chat tool fails closed; use the sidebar confirmation instead. A host configured to delegate approvals to a machine uses that machine's decision; the plugin cannot override the host's approval policy.

The tool accepts `prompt`, `model`, `quality`, `complexity`, `size`, `source`, `reference`, and `mask`. There is **no `confirm` input**. `confirm: true` is rejected as an unknown key. The tool result contains the gallery id, saved/recovery state, parameters and reported token usage; it omits prompt, source id and filesystem paths.

One PNG is produced per request. `n` and automatic retry are intentionally unsupported.

## Local data, recovery and deletion

Gallery root: `~/Pictures/GPT Image Studio/<profile-hash>/`.

| Path | Contents |
|---|---|
| `<uuid>.png`, `<uuid>.json` | Complete work and allow-listed metadata (prompt, model, parameters, source id, reported usage) |
| `.requests/<id>.json` | Local request journal (`in_flight`, `unknown`, `failed`, `saved`, `save_failed`); contains prompt/parameters for recovery and is not a remote log |
| `.recovery/<id>.png/.json` | Durable recovery copy after a save failure |
| `.trash-staging/<id>/` | Temporary validated pair used to make Trash one atomic directory move; restored automatically if a previous attempt crashed |

Directories are `0700` and files `0600`. Existing gallery roots are tightened when prepared. The request journal and recovery contain the same kind of local prompt data as gallery metadata. Deleting an item through the gallery moves its files via macOS Trash; incomplete/damaged entries can be cleaned individually. The staging directory is the item handed to Trash, so restoration may appear as a folder containing the PNG and JSON.

The displayed token coverage reports each field's own sample count; missing values are not zero. It covers only complete works still in the gallery and is **not a bill**.

## Privacy

Read [PRIVACY.md](PRIVACY.md). In short: prompts, selected source/reference images and masks are sent to the selected provider only after confirmation; local metadata, request journal and recovery files stay in the user's Pictures folder; no telemetry is used. As with any tool call, chat tool arguments (including the full prompt and image data URLs the user supplies) are part of the chat context visible to the model. Local gallery selection by `source` is read by the host; the image bytes are sent to the selected service when that confirmed edit is executed.

## Beta limitations and unverified items

- If the connection drops, refresh and check the gallery before submitting again. A second confirmation can incur another charge. After leaving a masked edit, recheck the selection and redraw it if necessary. When using multiple windows, check the request history if you see a receipt warning.

- The Beta 4 real-environment validation used only `gpt-image-2.6-flare`, `low` quality, `low` complexity and `1024x1024`: one text generation and one masked edit, two paid image API requests total. Sunburst, other quality/size combinations, reference uploads, multi-turn edits and paid network-failure paths were not exercised live. API-reported usage was 889 tokens for generation and 1951 for the edit; billing itself was not independently verified. Estimates use [OpenAI's published token rates](https://developers.openai.com/api/docs/pricing) and are not invoices.
- Chat approval: the native pre-execute gate and allow/deny/cancel behavior are covered by host tests. In Beta 4, a real DSH Web native approval was clicked by the user (`allowed-once`) and sent exactly one image request. Manual deny/cancel clicks and an Electron Desktop-shell approval click-through were not exercised; the free approval exercise used a local mock upstream and still consumed DeepSeek chat tokens.
- Windows/Linux behavior is untested in a DSH runtime. macOS trash/Finder are tested offline and the macOS system call was exercised only on temporary files.
- No pagination/thumbnail cache, batch generation, GIF/SVG output or other native vendor APIs.
- PNG validation decodes non-interlaced and Adam7 interlaced pixels and validates palettes. Interlaced references are accepted; local masks must still be 8-bit RGBA/gray-alpha, non-interlaced and contain both transparent and opaque pixels.
- The masked-edit format/dimension requirements follow OpenAI's documented guidance; the paid API response to every combination was not tested in beta.4. The real low-quality edit changed the orange mug to green but slightly changed the cup rim/handle and table reflections.
- Single-gallery single-flight is in-process. Multiple DSH processes writing the same gallery concurrently are not coordinated beyond each process's in-memory safety. Trash staging recovery is best effort.
- If both final and recovery writes fail, recovered bytes exist only in memory for that process and must be downloaded before exit.
- Recovery conflicts between different valid images are preserved for manual resolution; automatic retry stays disabled until the conflict is resolved. Temporarily unreadable metadata pauses retry rather than risking prompt/usage loss. Unreadable journals reject old confirmations and are listed to the user; a fresh confirmation is allowed only after explicit acknowledgement.
- Cross-window request completion updates use a bounded polling interval while the page is idle/visible plus refresh/focus rechecks (roughly two seconds, not millisecond real-time sync). Brush width is adaptive but there is no user brush-size or zoom control.
- This is a public Beta, not a stable release. No independent security audit or official OpenAI endorsement is claimed.

## Development and verification

```bash
npm test
npm run build
npm run pack:check
npm run test:browser   # macOS + installed DSH Desktop + Chrome; uses mock upstream only
```

The Node suite uses temporary directories, a fake `fetch`, fake platform adapters and fault-injecting storage; no real OpenAI request or personal gallery is touched. The browser test installs the actual npm tarball in an isolated profile, drives real Chromium, intercepts only the OpenAI Images endpoint with a test preload, and uninstalls the plugin at the end. See [CONTRIBUTING.md](CONTRIBUTING.md), [ARCHITECTURE](docs/ARCHITECTURE.md) and the [verification summary](https://github.com/chd44/dsh-gpt-image-studio/blob/main/docs/VERIFICATION.md).

## License

[MIT](LICENSE) © 2026 [chd44](https://github.com/chd44)
