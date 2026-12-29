# Security policy

## Supported version

`0.1.0-beta.5.1` is the current public Beta. It is not a stable release and no independent security audit or OpenAI endorsement is claimed.

## Reporting

Use GitHub's private vulnerability reporting for `chd44/dsh-gpt-image-studio` when available, or contact the repository owner privately through GitHub. Do not open a public issue with exploit details, real API keys, private prompts or personal images. Include the version, DSH version/OS, a minimal reproduction and impact.

## Security design in beta.5.1

The official credential is reserved for the fixed official endpoint. Custom slots are derived from a random ID and the base URL. Changing the service, key or profile invalidates pending approvals. Management is owner-only. Never enter a key in a URL. Only the explicit password field writes a new DSH credential. This is a trusted single-user plugin, not a network isolation boundary. Use trusted service operators only.

### Paid authorization

- **Chat:** `gpt_image_studio_26` has no `confirm` parameter. The host registers a `tools/pre-execute` listener and returns `ask` only after validating the input and checking the selected credential status. DSH's native approval service must return `allowed-once` before the tool body runs. The pre-execute handler marks the exact execution object in a `WeakSet`; the body consumes that mark once. Calling `execute` without the gate or reusing an exec object fails with `authorization-required`.
- **Sidebar:** `prepare` validates and freezes an immutable request, returning a short-lived (5 minute) in-memory one-use authorization. `create` consumes it atomically before sending. A random request id identifies the one journaled attempt. A second request while one is in flight is rejected as `busy`; duplicate calls with the same id fail as `expired`.
- **Content identity:** gallery rows carry the SHA-256 of the complete PNG; preview URLs request that hash and the route refuses mismatched bytes (`stale-source`). `prepare` accepts `sourceHash` and rejects an unexpected hash before inserting a grant. `runGrant` rechecks the live file hash before dispatch (and the chat path captures the actual bytes before approval), so a preview or approval for A cannot submit B.
- **Risk acknowledgement:** `prepare`/`capture` record a signature of unresolved request ids/states. `create`, `installCaptured` and `runGrant` recheck the live host signature; if another window or entry introduced a new unresolved request meanwhile, the old grant is rejected (`risk-changed`) with zero send and the user must obtain a fresh confirmation.
- **Unreadable journals are risk:** if a request-journal file exists but no valid copy can be read after trying all `.json`/`.json.tmp-*` copies, it is surfaced as `unreadable_journal` and included in the risk signature. An older confirmation is rejected instead of assuming the missing list means no unresolved request; the UI shows the affected ids.
- **Dispatcher boundary:** a paid request is sent at most once. There is no retry loop. If the HTTP connection to the browser disconnects, the server-side request is intentionally not cancelled (so it can finish and save); a new submit requires a new confirmation.
- **Approval limits:** the operator can configure DSH approvals to use a human or a machine answerer; the plugin cannot force a particular responder type. If approval is disabled/unavailable/denied, the standard DSH approval path fails closed and sends nothing. The sidebar remains available as an explicit alternative.

### Result states and recovery

- Journal states distinguish `in_flight`, `unknown`, `failed`, `saved`, `save_failed`. Network failures, aborts after dispatch, HTTP 408/5xx and unverifiable responses become `unknown` and are not retried. Pre-dispatch cancellation/validation/credential failures make no request.
- A restart converts an orphaned `in_flight` journal entry into `unknown`.
- Valid PNG bytes received from upstream are written to a private recovery area before final promotion when possible. Metadata save failure returns `saved: false` with a recovery id instead of deleting the image. `retry-save` writes only local files and never calls OpenAI.
- Recovery uses stored content fingerprints when selectable. If final, recovery, temp and memory copies include two different valid images and no fingerprint identifies one, all variants are preserved (downloadable by hash) and automatic retry is disabled. A transient read error in existing final metadata aborts retry instead of replacing prompt/usage with an empty fallback.
- If recovery writes fail as well, the image bytes are kept in process memory for local download/retry. They are lost after process exit in that last-resort condition.
- Recovery scans and validates final, recovery, un-renamed `.tmp-*` and memory candidates independently and serves the first intact original; a corrupt recovery copy cannot hide a valid final image. Missing final metadata can be reconstructed from recovery/temp metadata or the request journal. Journal write failure does not override the derived saved state.
- Generated bytes with no surviving verifiable copy are marked `loss:true` and shown separately; the client reconciles a lost receipt through `GET ?request=<id>` and treats an already-saved item as success without a second send.

### Filesystem

- Gallery root is created with `0700` and tightened with `chmod 0700` on POSIX; plugin subdirectories are also `0700`; atomic writes use temporary files with mode `0600` then rename.
- Image reads use `O_NOFOLLOW`; file management checks `lstat` types, canonical UUIDs, metadata id equality and directory identity. A gallery reached through a symlinked home path is canonicalized before operation.
- Deletion stages a validated item directory under `.trash-staging/<id>/`, then passes that single directory to macOS `NSFileManager` Trash API. On failure the plugin restores staged files; leftover staging directories are recovered on next preparation. If the reply is lost after the directory was moved, the result is `uncertain` rather than a false failure/rollback. Trash moves only gallery PNG/JSON; request journals, recovery copies and temp files remain, and a separate `purge-local` action removes **only journal files** for finished records with no unresolved evidence. Recovery images/metadata/temp files are never deleted by that action; failed/partial journal deletion is reported.
- Some filesystem operations remain check-then-act across separate Node calls. The plugin serializes its own host operations, but it cannot fully prevent a separate same-user malicious process from racing files between checks. This is not a multi-tenant filesystem boundary.

### Image and metadata validation

- PNG validation includes signature, chunk ordering/bounds/types/CRCs, IHDR sanity, palette/indexed-color requirements, IDAT inflate, exact row sizes/filters for non-interlaced **and all Adam7 interlaced passes**. JPEG validates full marker/segment/frame/scan structure (DQT/DHT/SOF/SOS/EOI and entropy data); WebP requires a real VP8/VP8L/ANMF frame plus consistent canvas/frame dimensions, not only a VP8X header. Declared MIME must match actual bytes. A pre-inflate budget caps inputs at 16 million pixels and 64 MiB decoded PNG output (UI/chat normalized inputs also cap at 16 MiB), preventing compressed-image memory exhaustion before approval. Requested `size` and actual output dimensions are recorded separately.
- A local mask must be an 8-bit non-interlaced PNG with alpha, matching the first input image dimensions, and containing both transparent and opaque pixels. A non-PNG first image with a mask is rejected.
- Output is accepted only as exactly one base64 PNG that passes structural validation. Anything else is `unknown` (not falsely saved).
- Metadata returned by the route/tool is allow-listed; unknown fields from legacy/hand-edited records are not returned. Local paths and credentials are never included.
- The `source` grant is fingerprinted with SHA-256 and rechecked before sending; removed/replaced source yields `stale` and zero network calls.

### Web route

- DSH route auth is required; handler requires authenticated owner principal and rejects cross-site `sec-fetch-site`.
- POST needs JSON content type and explicit `x-dsh-image` action. Supported actions: `prepare`, `create`, `cancel`, `trash`, `reveal`, `retry-save`, `purge-local`, `provider`, `probe`. Body is size capped.
- Credential `describe()` errors no longer block local browsing: configured state becomes unknown, paid entry stays disabled, GET still returns items/issues/requests/recoveries.
- Responses carry no-store/nosniff/same-origin resource policy headers.

### Packaging

Actual `npm pack` output is extracted and recursively scanned in tests for common token/private-key patterns, local home-directory paths, old private plugin identifiers, unexpected files and embedded image metadata. The distributed package excludes tests, internal verification/review notes and marketplace drafts. Beta 4 is distributed on GitHub Releases with SHA-256 checksums. The package keeps `private: true` to prevent registry publication. A stable release should use an explicit new version and release review.

## Known limitations

- This is a public Beta without a formal third-party security audit. Community review is welcome; report vulnerabilities privately.
- Windows/Linux trash/reveal are not implemented; no DSH runtime test on those systems in beta.4.
- A process with the same OS user can read local gallery, journal and recovery files; file modes do not defend against same-user malware.
- No third-party audit or formal threat model beyond the design above.
- Beta 4 real paid image-API coverage is limited to the two documented Flare low/low/1024×1024 requests (one generation and one masked edit); other models, quality levels and failure paths are untested live.
