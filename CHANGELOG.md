# Changelog

## [0.1.0-beta.5.1] — GitHub pre-release

- First public build with a shared provider selector, dedicated credentials, destination previews and a redesigned canvas and gallery. See the Beta 5 entry below for the original feature set.

- A failed save with a newly entered key now requires re-entry. Ordinary profile edits can still keep the existing key.
- Chat checks the selected credential status before asking for paid approval. Sending still requires the actual credential and a valid one-time approval.

## [0.1.0-beta.5] — local preview

- Added shared Images profiles with a DSH-managed key per destination, explicit model-list checks and an unchanged default OpenAI profile.
- Both approval surfaces show the destination and effective model. Profile changes invalidate pending approvals.
- Updated the responsive canvas, gallery rail, image management and contrast mask preview. No gallery migration.

## [0.1.0-beta.4] — public Beta

- **Cleanup scope:** clearing finished request logs now deletes only journal files. Recovery PNG/metadata and temporary files remain untouched; failed/partial journal deletion is reported accurately and the UI says so.
- **Recovery safety:** metadata/recovery rows now carry an expected content fingerprint. Final/recovery/temp/memory candidates are validated and the matching copy is selected; if two different valid images cannot be distinguished, all variants are kept, downloadable and automatic retry is disabled. Transient reads of existing final metadata abort retry instead of overwriting prompt/usage with empty fallback values.
- **Journal readability is risk:** existing journals that cannot be read after trying all valid copies become `unreadable_journal` issues and join the host risk signature. Old confirmations are rejected; the page and new confirmation warn with ids.
- **Mask confirmation visibility:** added a separate high-contrast mask preview (dark backing, white selected areas) and removed screen-blend overlay; browser tests assert preview styling and the actual uploaded mask pixels.
- **Request completion sync:** bounded polling for idle in-flight requests, refresh/focus rechecks and receipt reconciliation update the UI when a lost in-flight request later saves. An unchanged draft clears with a notice; a changed draft is preserved. Leaving/re-entering preserves gallery/reference edit intent and text; mask strokes are cleared. A removed preview no longer locks unrelated text generation; saved works with missing files are shown.
- **Small fixes:** upload errors distinguish size/type/decode/pixel/PNG-size; chat tool descriptions state PNG mask and JPEG/WebP first-image requirements; recovery conflict variants expose download links; metadata-unreadable and conflict warnings.
- Added 7 focused Node regressions (61 total) and browser scenarios for dropped in-flight response polling, preserved edit intent, specific upload errors, mask preview, cleanup preserving recovery, recovery conflicts and unreadable-journal risk.
- **Final review revision:** capture `requestId` and submitted draft before create, so leaving during generation and re-entering reconciles the same request (saved clears unchanged old draft, new draft kept, in-flight/unknown/uncheckable warned, deadline-bounded polling/focus/refresh, no automatic resend). Receipt lost plus failed first status queries recovers by id once connection returns; explicit same-prompt regeneration still needs a fresh paid confirmation. Cleanup dialogs in both languages now include finished logs of works whose confirmed Trash move succeeded; saved success updates client request list immediately so the cleanup entry appears after the first image without refresh; delete dialog no longer claims to list ids. Added real Chromium scenarios for leave/re-enter in flight, new draft preservation, failed first queries, no auto resend, explicit regeneration, first-save cleanup entry, cleanup wording/Esc/cancel and recovery/unresolved retention.
- **Public release:** GitHub pre-release with a direct installation URL, a ZIP archive for local installation and SHA-256 checksums. Registry publishing is disabled. Real-environment validation covered one Flare low/low/1024×1024 generation (889 tokens) and one real masked edit (1951 tokens), each with one paid request; the DSH Web native approval card was clicked once by the user (`allowed-once`). Known limits remain: manual deny/cancel and Electron-shell click-through were not exercised, Sunburst/higher quality/other sizes/reference uploads/multi-turn/paid network failures were not tested, and the low-quality edit slightly changed the cup rim/handle. See README and docs/VERIFICATION.md.

## [0.1.0-beta.3] — Beta 3

### Preview-to-submission identity

- Gallery items now carry a SHA-256 of the complete PNG; preview URLs include the hash and the host refuses a different content version (`stale-source`).
- The browser tracks the exact loaded preview key, disables edit confirmation until the current preview is loaded, ignores late load/error callbacks for older keys, and clears stale selections after content refresh.
- `prepare` accepts `sourceHash` and rejects mismatches before creating a grant or sending; the confirmation dialog shows the actual frozen base/selection thumbnails plus source/reference/mask SHA-256 values.
- Reference MIME declarations must match actual decoded format; source input and UI/chat limits are aligned (16 MB input, 16 million pixels, 64 MiB PNG decode budget).

### Request lifecycle and receipt reconciliation

- `prepare` captures the host-side unresolved-risk signature; sidebar `create`, chat `installCaptured`, and `runGrant` recheck it before sending. New risk during confirmation returns `risk-changed` with zero send and requires a fresh confirmation.
- The client distinguishes network failure, response-header/body receipt failure, empty/malformed JSON, HTTP 4xx vs ambiguous 408/5xx outcomes and never automatically retries.
- `GET ?request=<id>` returns the authoritative request/item/recovery state. A lost client receipt reconciles by authorization id, shows an already-saved work, and never resends.
- Failed/rejected/save-failed request records and error reasons remain visible across refresh; request history is separate from unresolved-risk warnings. A `receipt` warning persists if no server record can be confirmed.

### Recovery, logs and deletion

- Status scans all candidate originals (final, recovery, temp `.tmp-*`, memory) and validates each before choosing one; a corrupt recovery copy cannot hide a valid final PNG.
- Missing/corrupt final metadata can be reconstructed from recovery metadata, temp metadata or the request journal; valid orphan images with no metadata are still downloadable/recoverable with an explicit metadata-missing warning.
- Effective `saved`/`save_failed` state is derived from complete items/recovery even if a journal update fails. Temp image/metadata files left before rename are recovered; `retrySave` rewrites the final pair and repairs the journal.
- `save_failed` requests with no verifiable bytes are marked `loss:true`. Trash reply loss after a system move is `uncertain`, not a false failure/rollback.
- Trash copy now states exact retention: gallery PNG + work JSON move; request journals (prompts), recovery copies, temp files and chat history remain. New confirmed `purge-local` clears only saved-with-complete-item, failed and cancelled logs; unresolved/save-failed evidence is kept.

### Interaction, formats and performance

- Invalid-mask errors clear when the selection is cancelled or repainted and can be resubmitted without refresh. Failed uploads remain blocked across refresh and cannot become text generation.
- Pointerup draws the final segment, coalesced moves are handled, brush size adapts to small images, and canvas unmount rolls back the active stroke. Pointer/loading callbacks check their exact preview key.
- PNG decoder now fully unfilters Adam7 interlaced passes, validates palettes/indexed color/chunk ordering/exact row lengths. JPEG validates full marker/scan structure; WebP requires an actual VP8/VP8L/ANMF frame and consistent canvas/frame dimensions. Valid palette/interlaced/progressive/lossless samples are retained as tests.
- Output records retain requested `size` and separately record `actual_width`/`actual_height`; mismatches are shown while keeping the valid image.
- Status scan reads each complete PNG and metadata once and decodes each PNG once (was twice). Local benchmark medians: 10×1024² 393→204ms, 50×512² 655→352ms, 100×256² 424→219ms.
- Browser E2E pins `zh-CN`, adds a fresh `en-US` smoke, and covers preview-loading replacement, preview A→B binding, lost receipt, HTTP 400 persistence, risk race, invalid-mask repair, log cleanup, active-pointer unmount and receipt/error UI.

## [0.1.0-beta.2] — Beta 2

### Paid authorization and request safety

- Replaced model-supplied `confirm: true` with a DSH `tools/pre-execute` approval gate using the native one-time approval service.
- Added immutable, expiring, single-use sidebar grants: prepare validates and freezes the exact request; create consumes the grant atomically before one dispatch.
- Added per-gallery single-flight protection and per-request ids.
- Added persistent request journal states (`in_flight`, `unknown`, `failed`, `saved`, `save_failed`). Restarted in-flight records become unknown; unresolved warnings survive refresh/re-entry.
- Removed automatic fallback from failed edits; no retry loops.

### Editing and image validation

- Failed reference replacement clears the old image and blocks submission until a valid choice or explicit draft clear.
- Preview-load failure blocks silent generation.
- Confirmation modal displays the server-frozen snapshot and is invalidated by any draft change or refresh.
- Source SHA-256 is revalidated before dispatch; removed/replaced gallery sources become stale with zero requests.
- Added dependency-free PNG structural validation (CRC, zlib, row filters/size), JPEG/WebP dimension inspection, and strict mask alpha/dimension/transparent-pixel checks.
- JPEG/WebP uploads are normalized to PNG in the browser with browser orientation handling.
- Fixed repeated-thumbnail selection losing natural dimensions, stale masks across unmount, multi-pointer drawing and Pointer Cancel rollback.
- Optimized tool result to omit prompt/source fields; route returns only allow-listed metadata.

### Storage, recovery and deletion

- Valid upstream bytes survive final metadata failure in a durable `.recovery` pair; UI can download or retry only local save with no upstream call.
- Added process-memory last-resort salvage for simultaneous final/recovery write failure.
- Added complete/missing/invalid/orphan/unsafe gallery classification and per-field usage coverage.
- Replaced sequential PNG/JSON Trash calls with hidden staging directory + one system Trash call; rollback and crash recovery.
- Batch operations return per-item results; existing gallery root/subdirs are tightened to private permissions.
- Credential `describe()` failure now returns `configured:null`/`credentialError` without blocking browsing.

### Packaging and docs

- Explicit distribution file list excludes tests, internal verification/release-review docs and marketplace drafts.
- Actual `npm pack` extraction tests check exports, entry imports, recursive privacy patterns and embedded image metadata.
- Updated Chinese/English README, privacy, security, architecture, verification and marketplace draft to distinguish live vs offline vs unverified capabilities.
- Added real Chromium E2E with mocked Images endpoint and isolated install/uninstall.

## [0.1.0-beta.1] — earlier baseline

- Independent package, side panel + chat tool, gallery, macOS Trash/reveal, screenshots and CI.
- Earlier live smoke test: one Flare/low generation on the previous build; not evidence for beta.2 behavior.
