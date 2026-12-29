# Privacy

GPT Image Studio is a local DeepSeek Harness plugin. It has no developer-operated backend, account system, telemetry or advertising endpoint.

## What is sent to the selected service

Only after the user confirms a sidebar snapshot, or DSH's native one-time approval allows a chat tool call, the host sends to your selected provider’s Images endpoint, by default `https://api.openai.com/v1/images/generations` or `/edits`:

- the prompt and selected GPT Image 2.6 parameters;
- the selected gallery source PNG or normalized reference image;
- a user-supplied mask, if used;
- the selected service’s dedicated key in the `Authorization` header.

OpenAI processes that request under its own terms, privacy policy and retention rules. Organization verification, model access and billing are controlled by OpenAI. A custom service receives all the listed data instead of OpenAI. Review that operator’s terms and billing. The plugin never retries against an alternate service.

The provider manager stores names, model IDs, base URLs, profile IDs and selection/revision in `.providers.json` under the private gallery root. Never put secrets in the name, URL or model. A newly typed key goes through the local interface to DSH credentials. Use only a trusted local DSH session. The plugin does not return saved keys. A new key or address uses a distinct credential slot. Prior credentials remain in DSH after changes or removal. Remove or revoke unused credentials separately.

An explicit connection test sends the key to the active /models endpoint without a prompt or image. The model list is not retained. Both approval surfaces show the recipient and model. DSH approval records can contain those details.

## What is visible in the chat and approval UI

Chat tool arguments are part of the conversation visible to the model and DSH's session record. That includes the full prompt and any `reference`/`mask` data URLs the user supplied through chat. The tool result is deliberately minimized to id, saved/recovery state, model/parameters and reported usage; it does not return the prompt, source id, local paths or API key.

The plugin's DSH approval request includes a localized reason with the operation, model, parameters, source id/reference/mask flags, input dimensions, SHA-256 fingerprints of the actual source/reference/mask bytes, unresolved request ids when present, and the complete prompt. DSH's approval service records requests/decisions in its session audit log, so that full prompt and input summary become part of that local audit record. The sidebar confirmation also displays the prompt, actual base/selection thumbnails and immutable snapshot hashes locally. The DSH approval card does not render image thumbnails; it shows text and content fingerprints instead.

A local gallery id used as `source` is read by the host from the local gallery; the image is not attached to the model context. Its bytes are sent to the selected service when the confirmed edit executes.

## Local data

Gallery root: `~/Pictures/GPT Image Studio/<profile-hash>/`.

| Path | Data |
|---|---|
| `<uuid>.png`, `<uuid>.json` | Complete image and allow-listed metadata: prompt, model, parameters, timestamp, optional source id, API-reported token usage |
| `.requests/<id>.json` | Local request journal for paid-call safety/recovery; includes request id, state, parameters/prompt, optional source id and reported usage |
| `.recovery/<id>.png/.json` | Durable recovery copy when final saving fails |
| `.trash-staging/<id>/` | Validated item folder staged before a macOS Trash call; removed or restored automatically |

Directories are restricted to the current user (`0700`; existing gallery root and plugin-created subdirectories are tightened when prepared) and files are written with `0600` on POSIX. The API key is not stored in any of these files. Prompts in local metadata/journals/recovery are ordinary plaintext files protected by the user's OS account.

Interrupted atomic writes may leave `.tmp-<uuid>` image or metadata files beside the final or recovery files; these are validated as recovery candidates and removed after a successful local repair. They have the same local sensitivity as the corresponding image/metadata and are never sent anywhere.

`清除图库 / Clear gallery` in the sidebar moves the listed gallery PNG and work JSON to Trash; it does not erase the independent `.requests` journal (which contains prompts), `.recovery` copies or temporary files. Unresolved request records remain visible so an uncertain paid call is not silently forgotten. The separate **Clear finished logs** action removes only request-journal files for saved works whose gallery item is still complete (or already moved to Trash), plus failed/cancelled requests with no valid image. It never deletes recovery images, recovery metadata, temporary images or temp metadata; unknown, in-flight, save-failed and recovery evidence are kept. The user can remove remaining local plugin data through the filesystem after resolving pending requests.

The displayed token coverage is per-field and only covers complete works still in the gallery. It is not a bill. Deleting works reduces displayed totals.

## Credentials

The API key remains in DeepSeek Harness's credential service or launch environment. The plugin resolves it on the host when sending a confirmed request or an explicit model-list check. It is not returned to the browser, included in gallery metadata/journals/recovery, or included in tool output.

## Deletion and recovery

On macOS, deletion stages a validated item directory and passes that directory to the system Trash API. The user can restore it from Trash (it may appear as a folder containing the PNG and JSON). On failure, the plugin attempts to restore files; unresolved staging directories are restored on the next gallery preparation. Other operating systems do not implement Trash/reveal in this beta.

Recovery retry is local only and performs no OpenAI request. If both final and recovery writes fail, bytes remain in process memory only until exit.

## Your choices

- Delete works from the gallery; on macOS they go to Trash.
- Resolve unknown requests before retrying, since another confirmation can produce another charge.
- Revoke the API key in your provider account at any time.
- Do not submit images or prompts you are not allowed to send to the selected provider.
- Read this MIT-licensed source or install in a disposable profile before trusting a beta.

Do not post real API keys, private prompts or personal images in issues. Security reports should follow [SECURITY.md](SECURITY.md).
