# Release checklist

## Automated evidence

- [ ] `npm test`
- [ ] `npm run build`
- [ ] `npm run pack:check` and inspect the file list
- [ ] Source scan for keys, local paths, personal identifiers and images

## Manual verification before public release

- [ ] Install this independent bundle in a clean DSH profile without replacing the personal plugin.
- [ ] Open sidebar in light and dark theme; check narrow, medium and wide widths.
- [ ] Configure a user-owned `OPENAI_API_KEY` and confirm missing-key state shows a clear message.
- [ ] Paid test: Flare low, one generation after confirmation; check local image, metadata and usage.
- [ ] Paid test: Sunburst high, one generation; check model and quality.
- [ ] Paid test: reference upload, mask edit and multi-turn edit.
- [ ] Verify dialog cancel never sends a request.
- [ ] Verify network failure does not retry or double-charge.
- [ ] Delete a temporary test work and restore it from macOS Trash; confirm existing gallery works are untouched.
- [ ] Run `npm pack` and install the tarball in a fresh profile.
- [ ] Review marketplace screenshots captured from the real UI.

## Publication approvals

- [ ] User confirms removing `"private": true` for npm release.
- [ ] User confirms repository visibility change to public.
- [ ] User confirms npm publication and release tag.
- [ ] User confirms community marketplace PR.

Never publish personal API keys, personal gallery files or the private plugin's local ID.
