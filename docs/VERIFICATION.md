# Verification

## 0.1.0-beta.5.1 · GitHub pre-release

- On macOS with DSH 0.4.0-rc.1, the offline suite passed 69/69 on Node 22.23.2 and 24.22.3. The distribution contains 24 files, including `src/providers.js`.
- The isolated DSH browser run used mock responses for the model list and Images API. It covered provider setup, key re-entry, retaining a key on rename, confirmation, generation, masked edits and recovery.
- Separate tests exercised invalid profile data, credential-store and settings-file failures, missing or unreadable credentials, a provider switch during approval and a failed key lookup at dispatch. Mock receivers checked the selected endpoint and key. Only the local host received the synthetic keys.
- No live provider or paid image request was used for this release. A model-list response alone does not verify image access. The manual approval and live API results below describe the earlier Beta 4 run only.

---

## Archive · 0.1.0-beta.4 public Beta

This is the public verification summary for GPT Image Studio `0.1.0-beta.4`. It records reproducible automated checks and the limited real-service validation performed for the Beta. It is not a stable-release certification or an OpenAI endorsement.

## Automated checks

- `npm test`: **61/61 passing** on Node.js `22.23.2` and the DSH runtime Node `24.22.3` (macOS).
  - Suites: image 8, studio 17, host 7, package 3, client 1, beta3 18, beta4 7.
- `npm run build`: passes syntax and manifest/config JSON checks.
- `npm run pack:check` / actual `npm pack`: 23 runtime/user files, with tests, internal notes and local paths excluded.
- Real Chromium E2E (`npm run test:browser`): installs the actual packed tarball into a temporary DSH web profile, drives Chrome against a local mock image upstream, and uninstalls at the end. It covers double-confirm once-only send, preview/content-hash binding, failed upload replacement, stale source, mask upload bytes, unresolved-request retention, receipt loss reconciliation, in-flight request leave/re-enter, cleanup/recovery retention, invalid masks, and a fresh English-locale smoke.
- Package tests extract the actual tarball, resolve every exported entry, import the Host entry, and scan text/PNG metadata for common token patterns, local home paths and old private plugin identifiers.

Environment used for the final automated run: macOS `26.6.2`; DSH Desktop `0.3.0-rc.5` bundled runtime; Chrome `159.0.8154.113`.

## Real-environment smoke (2026-12-26, Sydney)

An isolated temporary HOME / DSH_HOME / web profile was used with the unmodified final package and a DSH credential-store link for `OPENAI_API_KEY`; no personal gallery or daily DSH profile was touched, and the key was never printed or stored in gallery metadata.

| Check | Result |
|---|---|
| Isolated DSH load, sidebar, workbench | Passed; plugin config/tool registered; empty-gallery state correct |
| Credential status | `configured: true`, `credentialError: null` via DSH credentials; no key displayed |
| Free native approval-card exercise with local mock upstream | User clicked **Allow once**; exactly one local `POST /v1/images/generations`; 180×180 mock image saved and size mismatch shown correctly; no real image charge |
| Real text generation via chat tool + native approval | One `gpt_image_studio_26` call; user clicked **Allow once**; `gpt-image-2.6-flare`, `low` quality, `low` complexity, `1024x1024`, PNG; API usage `65 / 824 / 889` input/output/total tokens; original PNG 1024×1024, SHA-256 `5136fc0d1ef126d12fbc293c6fcacdeb65b1ce52c4fb310b4c196e8592953ab7`; saved with metadata and request journal |
| Real masked edit via workbench | One request; `gpt-image-2.6-flare`, `low` / `low` / `1024x1024`, transparent mask, same 1024×1024 source; API usage `1127 / 824 / 1951`; new PNG SHA-256 `c116acd5f8fd69809b845fbd4caa1e8ebb81ab5913f2f48da6e304a8ca4775e1`; saved as a **new** work with `source` pointing to the original |
| Original protection | Original PNG hash unchanged after edit; both works present after refresh/re-entry; downloads matched disk hashes (HTTP 200) |
| Edit result | Orange mug → green; blue book, table, wall, light direction and composition essentially preserved. Non-pixel-exact: cup rim/handle shape slightly changed and table reflections differ slightly. Mean absolute RGB difference (0–255): 56.81 inside the painted selection, 2.55 outside, 11.54 overall; selection coverage 16.58% |
| Billing | Not independently verified; no invoice or balance was read. Estimated from API usage and published OpenAI token rates: generation **US$0.025045**; edit **US$0.030355–US$0.033736** (input text/image split is not stored); total **US$0.055400–US$0.058781** before tax/rounding. Two real image requests total, no retry |

Additional DSH chat-model text usage was consumed while triggering the chat tool and reviewing its result; that is a DeepSeek text-model usage shown by the DSH session UI, is separate from the OpenAI image API usage above, and was not reconciled to a bill.

## Not validated

- Real `gpt-image-2.6-sunburst`, higher quality, other sizes than `1024x1024`, reference upload in chat/workbench, multi-turn editing, paid network failures/timeouts, or concurrency between two live paid requests.
- A user clicking **Deny/Cancel** on the real native approval card. Host tests cover deny/cancel/unavailable sending zero; the free approval exercise covered **Allow once** only. Host exit auto-cancel is not a user denial.
- An Electron Desktop-shell approval click-through (native approval was exercised in the real DSH Web client served by the real host).
- Windows/Linux DSH runtime, real macOS Finder restore, physical touch hardware, cross-process concurrent writers, or extreme all-writes-readonly disk faults. These are documented Beta limitations.
- Stable-release quality, a formal third-party security audit, or official OpenAI endorsement.

The maintained screenshots in `assets/screenshots/` are from the early demo UI; they contain synthetic demo artwork and no account data, paths or real gallery content. Paid-test artifacts are kept out of the public repository and npm package.
