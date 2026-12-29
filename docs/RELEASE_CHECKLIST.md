# Release checklist

Use this checklist for future GPT Image Studio releases. It is a maintainer aid, not a claim that every DSH release or every paid OpenAI operation has been exercised.

## Automated evidence

- [ ] `npm test` (Node 22 and, when available, the DSH runtime Node 24)
- [ ] `npm run build`
- [ ] `npm run pack:check` and inspect the actual file list
- [ ] `npm run test:browser` on macOS with the installed DSH Desktop and Chrome (mock upstream only)
- [ ] Extract the final tarball and verify every export, imported Host entry, manifest, locale file and icon
- [ ] Run the local/offline privacy scan over the working tree, every commit to be published, commit author/committer identities and image metadata
- [ ] Check that `package.json` `author`, `repository`, `homepage`, `bugs` and release notes contain no private information

## Manual gates

- [ ] Confirm the release tag, GitHub pre-release setting and package name. Keep registry publishing disabled.
- [ ] Check whether the version already exists on GitHub Tags/Releases or in the plugin directory
- [ ] Install the **public GitHub release archive** in a fresh temporary HOME/DSH_HOME/profile and verify sidebar, workbench, chat-tool registration, credential status, uninstall and reinstall
- [ ] Check a real native approval with **Allow once**, and with **Deny/Cancel** where the approval channel supports it
- [ ] For a paid release check, obtain explicit user approval, state the model, parameters, expected count and estimated cost, and never retry automatically after an uncertain result
- [ ] Verify gallery PNGs, metadata, request journal, usage numbers, original-image preservation and download hashes
- [ ] Verify the README installation commands against the published package
- [ ] Check that screenshots and demo images contain no account data, local paths or personal gallery content

## Known limitations to keep visible

- Beta 4 real paid validation covers only `gpt-image-2.6-flare`, `low` quality, `low` complexity and `1024x1024`: one generation and one masked edit. Sunburst, higher quality, other sizes, reference uploads, multi-turn edits and paid network-failure paths remain unverified.
- A native approval **Allow once** path was exercised in real DSH Web; manual deny/cancel clicks, unavailable-approval desktop UI and an Electron-shell click-through were not exercised.
- macOS Trash/Finder is the only platform capability implemented; Windows/Linux are untested.
- No telemetry, developer-operated relay, pagination or batch generation. Optional third-party providers receive the data described in PRIVACY.md. Known low-frequency recovery/conflict/permission limits are documented in README/SECURITY.
- Never publish personal API keys, personal gallery files, private local paths, internal review notes or the old private plugin identifier.
