# Verification log — 0.1.0-beta.1

This records evidence for the `0.1.0-beta.1` beta. It is not a claim that every DSH release or every paid OpenAI operation has been exercised.

## Automated

- `npm test`: **13/13 passing** on Node.js 22.23.2 (macOS).
- `npm run build`: passed syntax and manifest checks.
- `npm pack --dry-run --offline --ignore-scripts`: passed; final preview contains 24 files including screenshots (runtime code and manifests are unchanged from the installed tarball).
- GitHub Actions CI: Node.js 22 and 24 jobs passed on commit `d1f9b73`.

## Isolated runtime

A temporary `HOME`, `DSH_HOME` and web profile were created under `/tmp`; no real Desktop profile or personal gallery was used.

- Installed the local package as a DSH bundle and restarted the isolated web profile.
- Loaded DSH `0.3.0-rc.5` web UI in a fresh headless Chrome profile.
- Sidebar **AI 绘图** opened; plugin manager showed **光绘 · GPT Image Studio**, its description and its original SVG icon.
- Checked 1440 px, 820 px and 375 px layouts; no horizontal overflow; light and dark theme tokens rendered correctly.
- With no key, the generate button stayed disabled and the missing `OPENAI_API_KEY` guide appeared.
- With a clearly invalid dummy key in the temporary credential file only: prompt entry enabled generation; clicking it opened the paid confirmation dialog; cancelling closed the dialog without adding a gallery file or making an OpenAI request.
- Loaded three temporary sample works; gallery titles, token totals and image rendering matched the sample metadata.
- Cancelled a single-item Trash dialog. Confirmed a one-item multi-select move to the macOS Trash through the real plugin route, saw the gallery drop from 3 to 2 works and token totals update, and confirmed the files came from the isolated gallery only.
- Opened local edit mode: canvas matched the loaded 512 × 512 sample image, pointer strokes registered, and applying stayed unavailable until a prompt was entered. Leaving and returning removed the selected mask and canvas state.
- Repeated the complete installation path with a tarball built by `npm pack` in a **second fresh profile**. The packaged plugin loaded with no API key, opened its sidebar and served its own client bundle.

## Not performed

- No real OpenAI generation, edit, mask request or billing call was made for this beta verification. The original personal plugin had one earlier live smoke test, but that is not evidence for new paths such as the paid dialog or this package name.
- No Sunburst or editing quality evaluation against the live API.
- No Windows or Linux DSH runtime test; the macOS-only capability behavior is covered by offline tests.
- No public GitHub visibility change, npm publish or community-market submission.
