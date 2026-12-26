# Architecture

## Package

`dsh-gpt-image-studio` is a native DeepSeek Harness bundle with two halves:

- `index.js` registers the host tool `gpt_image_studio_26` and the authenticated local web route `/dsh-gpt-image-studio`.
- `client.js` registers the sidebar entry and main panel using React from the DSH module loader and DSH theme variables only.
- `src/studio.js` owns validation, OpenAI requests, local gallery storage and macOS file operations.

The standalone package has no runtime dependencies and no build step. DSH provides credentials, slots, layout and locale services.

## Paid request flow

1. The sidebar shows a paid confirmation dialog; chat callers must supply `confirm: true` after asking the user.
2. `studio.run` validates the closed input allow-list, defaults and sizes.
3. Edits read only a canonical gallery UUID PNG or validate a supplied data URL.
4. The host resolves `OPENAI_API_KEY` through `ctx.credentials` and sends at most one request to `https://api.openai.com/v1/images/generations` or `/edits`, rejecting redirects.
5. The response must contain one base64 PNG. It is saved as `<uuid>.png` with a sanitized `<uuid>.json`, modes `0600`, in a `0700` gallery directory.
6. Only allow-listed metadata leaves the host. Local paths and keys are not returned.

Network failure, non-2xx responses and invalid response bodies become stable codes. There are no automatic retries.

## Gallery management

- IDs are canonical lowercase UUIDs.
- Reads use `O_NOFOLLOW`; management checks `lstat` file types, metadata id and resolved directory identity.
- `trash` requires `confirmed: true` and moves the PNG and JSON together via the macOS Foundation Trash API.
- `reveal` is allowed for one existing gallery image via `open -R`.
- `platformFiles` reports capabilities. Unsupported platforms hide the buttons and the host returns `platform`.

## Client state

The sidebar and main panel share one slot key and a small external store. Disposal aborts in-flight browser fetches, closes its own panel if active and clears listeners. The client uses only DSH theme tokens and does not import bundled client UI packages.

## Testing

The suite is offline: temporary directories, fake `fetch`, fake platform file adapters and a stubbed module loader. It never calls OpenAI, opens Finder or touches the personal gallery. CI runs tests, syntax checks and an npm pack dry run on Node 22 and 24.
