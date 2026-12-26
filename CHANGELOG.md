# Changelog

All notable changes to this project are documented here. This project follows [Semantic Versioning](https://semver.org/).

## [0.1.0-beta.1] — 2026-12-26

First independent source beta for GitHub.

### Added

- Standalone DSH bundle named `dsh-gpt-image-studio`.
- Host/core split under `src/studio.js`.
- GPT Image 2.6 generation and editing with Sunburst and Flare.
- Offline tests for consent, request shape, image validation, privacy, gallery cleanup, route authorization and client lifecycle.
- Explicit paid-call guardrail: `confirm: true` is required for both tool and web requests.
- Unique public tool name `gpt_image_studio_26`, allowing the private build to remain installed.
- Paid confirmation dialog in the studio before generation or editing.
- Cross-platform capability reporting; unsupported destructive/reveal actions are hidden and rejected.
- Original project icon, MIT license, English and Chinese documentation, privacy/security notes and GitHub Actions CI.
- Packaged-install smoke test in a fresh isolated DSH profile and README screenshots captured from the real UI using offline demo data.
- One live Flare/low/1024×1024 smoke generation through the packaged plugin in an isolated profile: 34 input and 824 output tokens; stored locally without exposing paths or credentials.
- Tool and gallery responses omit absolute local paths; metadata is allow-listed before leaving the host.

### Changed

- Independent gallery directory: `~/Pictures/GPT Image Studio/<profile-hash>/`.
- Tool result no longer includes a local path.
- Gallery token total explicitly described as current gallery only, not a bill.
- Existing personal plugin and gallery remain untouched.
- Gallery root paths are canonicalized so Trash and reveal work when the home directory is reached through a symlink.

### Not included yet

- npm publication, GitHub public release, marketplace submission.
- Windows/Linux Trash and reveal.
- Batch generation, pagination, GIF/SVG output, custom base URLs.
- Live paid API regression tests in CI.
