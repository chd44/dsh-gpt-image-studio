# Privacy

GPT Image Studio is a local DeepSeek Harness plugin. It has no developer-operated backend, account system or telemetry.

## What leaves your computer

When you confirm a generation or edit, the plugin sends the following directly to `https://api.openai.com/v1/images/generations` or `/edits`:

- the prompt and selected GPT Image 2.6 parameters;
- the selected gallery source PNG;
- a user-supplied reference image and/or mask, if used;
- your OpenAI API key in the `Authorization` header.

OpenAI processes that request under its own terms and privacy policy. This project cannot control OpenAI's retention or billing. Feature availability and organization verification are determined by OpenAI.

No request is sent to a third-party relay. There are no analytics calls, advertisements or remote configuration fetches in this plugin.

## What is stored locally

Gallery directory:

```text
~/Pictures/GPT Image Studio/<profile-hash>/
```

Each successful generation stores `<uuid>.png` and `<uuid>.json`. The JSON contains the prompt, model, quality, complexity, size, output format, timestamp, optional source id and the token usage reported by OpenAI. It does **not** store the API key or the local filesystem path. The plugin restricts the directory to mode `0700` and files to `0600`.

The API key remains in DeepSeek Harness's credential service. The plugin resolves it only on the host when making an API request. It is not returned to the browser, written to gallery metadata or included in tool output.

Deleting a work on macOS moves its PNG and JSON to the system Trash, where macOS or you may recover them. This plugin has no remote copy of your gallery.

## What is shared with the chat model

The native `gpt_image_studio_26` tool returns a JSON summary with gallery id, parameters, token usage and `saved: true`. It does not return the local path or API key. As with any tool result, that summary may be included in your DSH conversation context according to your DSH configuration. Your prompt and the images you choose to edit are sent to OpenAI only when a paid request is made.

## Your choices

- Delete local works from the gallery; on macOS they go to Trash.
- Revoke the API key in your OpenAI account at any time.
- Do not upload images you are not permitted to send to OpenAI.
- Read or modify this MIT-licensed source before installing it.

Questions or corrections can be raised through the repository's issue tracker without including private data.
