# Architecture

## Package

`dsh-gpt-image-studio` is a native DeepSeek Harness bundle with no runtime dependencies and no build step:

- `index.js` registers the `tools/pre-execute` paid-action approval gate, the `gpt_image_studio_26` tool and the authenticated local route `/dsh-gpt-image-studio`.
- `client.js` registers the sidebar entry and main panel using the DSH React module loader, slots, layout and locale. Scoped styles follow the DSH theme.
- `src/image.js` validates PNG/JPEG/WebP and local mask pixels without an image dependency.
- `src/platform.js` implements macOS Trash/reveal; other platforms report no capability.
- `src/studio.js` owns immutable grant preparation, single-flight dispatch, request journal, recovery, gallery validation and atomic staging deletion.

## API profiles

`src/providers.js` manages HTTPS service profiles via owner-only actions. Studio serializes profile writes and grant consumption. The host derives credential slots from the profile ID and URL. The client can set a new custom key via the DSH host. The model sees no management actions. Both approval paths capture a profile revision and recheck it before dispatch. No automatic model discovery, redirect or provider fallback.

## Paid request lifecycle

1. **Capture/prepare** (`studio.capture` for chat approval; `studio.prepare` for sidebar) validates a closed input allow-list, reads any gallery source, validates/normalizes request materials, enforces the 16-million-pixel payload budget, builds the exact body (JSON or FormData) once, and records the immutable bytes plus source SHA-256. Chat captures stay in a host WeakMap keyed by the exact exec (no consumable grant is created until approval); sidebar prepares insert a 5-minute one-use grant. Neither resolves the API key into the snapshot, logs a paid attempt, or sends anything.
2. **Approval**
   - Chat: `tools/pre-execute` returns `{kind:'ask',reason,displayReason}` only after earlier policies, local validation and a credential status check allow it. The reason/displayReason lists operation, model, parameters, source id/reference/mask flags, input dimensions and the complete prompt. DSH's approval service must return `allowed-once`; the WeakMap capture and a WeakSet mark on the exact exec are consumed once by the tool body. The approved bytes are installed as-is, so replacing the gallery source while the approval prompt is open makes the send `stale`. There is no model-supplied `confirm` boolean.
   - Sidebar: `POST prepare` returns an `authorizationId` and preview. The browser dialog displays that frozen preview. Only `POST create {authorizationId}` consumes it.
3. **Consume/send** (`studio.runGrant`)
   - Revalidates grant existence/TTL and source SHA-256 fingerprint.
   - Resolves the current profile’s dedicated key on the host. The default profile uses `OPENAI_API_KEY`. Credential failure consumes the confirmation without sending.
   - Under a storage mutex, rejects if another request is active (`busy`), deletes the grant, reserves `activeRequestId`, and writes `.requests/<id>.json` with `status: in_flight`. If this journal write fails, no request is sent.
   - Rechecks grant TTL and external signal after credential lookup and after the journal write; expiry/cancel before dispatch is recorded as `cancelled` and makes zero network calls.
   - Sends one request to the approved base URL plus `/images/generations` or `/images/edits` with `redirect:'error'` and a 600 s timeout. There is no retry path.
   - Browser HTTP disconnect does not abort this request: the route uses only the plugin lifecycle signal. The request can settle and save independently.
4. **Outcome**
   - Fetch rejection/abort after dispatch, HTTP 408/5xx, malformed JSON, wrong image count, invalid base64/PNG => journal `unknown` and error `unknown` or `HTTP n` with a request id. Caller must inspect state; no automatic retry. HTTP other 4xx => `failed`.
   - Valid single PNG => row id is the same request id. The journal gets usage/`saved` or `save_failed`.
5. **Finalization**
   - Writes bytes + metadata atomically into `.recovery/` first; promotes to `<id>.png/.json`; removes recovery files on success.
   - If final metadata fails, recovery pair remains and the result is `{saved:false,recoveryId:id}`. If recovery writes fail too, it tries final directly and keeps an in-memory salvage copy so the UI can still download/retry locally.
   - `retryLocalSave(id)` only reads recovery/final/memory data and writes final files. It never calls upstream.

## Request journal and single flight

- `.requests/<id>.json` contains id, state, started/updated time, request fields/source, optional usage/error. It is local plaintext protected by gallery permissions.
- A mutex serializes short filesystem state transitions; network I/O happens outside that mutex. `activeRequestId` enforces one paid request per process/store.
- On a status read, any `in_flight` journal whose id is not the current active request is treated as `unknown` (process restart/crash).
- Sidebar/list responses expose only request id/time/state/operation/model/size/error/usage, not full prompt/source. On status reconciliation, orphaned `in_flight` becomes `saved` if a complete item exists, `save_failed` if a recovery pair exists, otherwise `unknown`.
- **Beta 4:** every complete item exposes `imageHash` (SHA-256 of the complete PNG). A preview URL includes that hash; the host refuses a different content version. `prepare` accepts `sourceHash` and rejects a mismatch before a grant exists. `prepare`/`capture` freeze an unresolved-risk signature; `create`/`installCaptured`/`runGrant` reject a changed signature (`risk-changed`) without sending. A client receipt failure (network/body/empty/malformed response) queries `GET ?request=<id>` and treats an already-saved item as success without resending.
- **Beta 4 final fixes:** an existing journal that cannot be read after trying all valid copies is reported as `unreadable_journal` and joins the risk signature. Recovery uses stored `imageHash` when available to select the matching valid candidate; differing valid candidates with no trusted fingerprint become a conflict with variant download hashes and retry disabled. Metadata that exists but is temporarily unreadable aborts retry rather than being replaced by empty fallback. `purge-local` deletes only journal/journal-temp files, never recovery or image files. The client polls idle in-flight requests with a bound, refreshes on visibility/focus, reconciles later-saved receipts into the same request, preserves gallery/reference edit intent across panel leave/re-entry, and treats a missing source preview as a non-blocking notice.

## Gallery layout and recovery

```text
<gallery root>/
  <uuid>.png/.json        complete works
  .requests/<id>.json     local request records
  .recovery/<id>.png/json durable recovery pair
  .trash-staging/<id>/    validated pair staged for Trash
```

`prepareRoot` creates/tightens the root and hidden directories to `0700` on POSIX and restores any leftover `.trash-staging/<id>/{id}.png|json` if the final file is absent. This is the crash-recovery path for an interrupted Trash attempt.

`scanSnapshot` lists the gallery/recovery/request directories once, then classifies final entries and scans all candidate originals for incomplete ids:

- complete: regular metadata JSON parses, id matches filename, prompt string present, PNG exists as regular file and passes inspection;
- missing_image: valid metadata but no PNG;
- invalid_metadata / invalid_image / orphan_image / unsafe.

Only complete entries enter `items`/token totals. Damaged entries appear separately and can be cleaned by id. No panel code assumes prompt exists on an issue. Recovery selection validates components from memory, final, recovery, and un-renamed `.tmp-*` files independently; metadata may come from final/recovery/temp JSON or the journal. A missing metadata row yields an explicit `metadataMissing` recovery rather than hiding an intact image. Journal status is derived from durable evidence on every status read. A single refresh reads each complete PNG and metadata once and decodes each PNG once.

## Trash transaction

1. Validate id and existing paths; reject non-regular/symlink paths.
2. Create `.trash-staging/<id>/`.
3. Rename existing PNG and JSON into that directory (same filesystem), keeping a movement list.
4. Call `platform.trashOne(stagingDirectory)` once, so macOS Trash sees one atomic item.
5. If any step fails, rename staged files back. If the system moved the staging directory but its reply was lost, report `uncertain` (do not roll back a directory that no longer exists). If restore fails, leave staging for automatic recovery on next preparation. Trash removes only gallery PNG/JSON; journals/recovery/temp remain.
6. Batch `manage('trash')` runs item by item and returns `{count, results:[{id,status,error?}]}`.
7. A separate `purge-local` removes only request-journal files for saved works with a complete item/trashed item, or failed/cancelled requests with no image evidence; unknown/in-flight/save-failed records stay, and recovery images/metadata/temp files are never touched.

## Client state model

`client.js` keeps draft state separate from a server-issued `prepared` grant. `sameDraft` compares every request-affecting field (prompt, model, size, quality, complexity, reference, reference hash, selected source, loaded preview key/source hash, visibility of edit/mask, painted canvas, configured state). Any mismatch closes/cancels the modal and blocks confirm. Preview load/error callbacks check the exact key they were created for; a late event for an old selection is ignored. Editing and "Continue editing" require the current preview to be loaded. A failed upload/replacement stays blocked across refresh until successful replacement or explicit draft clear; a removed source during editing becomes `invalid-source`. The confirmation dialog shows the actual frozen base and selection images plus hashes. Errors are split into draft, paid-request, and gallery-system channels; refresh never clears paid failure/risk messages. Re-selecting the same thumbnail does not reset loaded dimensions. The active pointer sets a drawing lock; pointerup draws the final segment; canvas unmount rolls back the in-flight stroke. On unmount, uploads/prepares are invalidated by sequence + alive checks, the prepared grant is cancelled, and mask strokes/natural dimensions for the untrusted canvas are cleared; explicit gallery/reference edit intent, the loaded source reference, selection and prompt are preserved for re-entry. Native dialogs stay mounted so `showModal()/close()` restores focus. A lost client receipt reconciles by request id and never resends.

Image upload normalization uses `Image.decode()` and a canvas-to-PNG blob, which applies browser image orientation. Canvas masks use pointer capture; only one active pointer can draw, and pointer cancel restores the pre-stroke `ImageData`.

## Testing layers

- `tests/image.test.mjs`: PNG chunks/CRC/zlib/filter/alpha and JPEG/WebP parsing.
- `tests/studio.test.mjs`: grants, single-flight, journal states, network/HTTP failures, recovery, damaged records, staging Trash and rollback.
- `tests/host.test.mjs`: DSH pre-execute approval gate, tool execution, route auth/CSRF, credential failure, recovery endpoints.
- `tests/package.test.mjs`: actual npm pack extraction, package export resolution, privacy/metadata scans.
- `tests/browser.e2e.mjs` (not run by default `npm test`; `npm run test:browser`): installs actual packed tarball into isolated DSH, drives Chrome against `tests/mock-upstream.mjs`, verifies double-click, failed replacement, stale source, synthetic multi-touch/cancel, actual mask bytes, unknown persistence, recovery UI and uninstall. It never calls real OpenAI endpoints.
