# Security policy

## Supported versions

| Version | Status |
|---|---|
| `0.1.0-beta.1` | Private beta; report security issues |

## Reporting a vulnerability

Please use GitHub's **private vulnerability reporting** for `chd44/dsh-gpt-image-studio` when available, or contact the repository owner privately through GitHub. Do not open a public issue with exploit details, real API keys, prompts containing private information, or generated personal images.

Include the affected version, DSH version and operating system, a minimal reproduction, and the security impact. Never paste a real `OPENAI_API_KEY` or GitHub token.

## Security boundaries

- API keys are resolved server-side from DSH credentials and never returned to the client.
- Requests go only to `https://api.openai.com/v1/images/`; redirects are rejected with `redirect: 'error'`.
- The web route requires an authenticated DSH `owner` principal and rejects cross-site fetch metadata.
- POST actions require a JSON content type and an explicit action header; body size is capped.
- Gallery operations accept only canonical UUIDs inside the configured gallery directory. Symlinked image or metadata files are rejected for read/delete/reveal.
- Deletion requires `confirmed: true`, validates each pair, and delegates only to the macOS Trash API.
- Paid generation requires literal `confirm: true` and makes one upstream request. The plugin does not retry paid requests automatically.
- Upstream response bodies and error details are reduced to stable codes before reaching the UI or tool result.

These are guardrails, not a substitute for reviewing the source. The required `confirm` flag records the model's assertion of consent; it cannot cryptographically prove a human clicked a button. The sidebar asks for confirmation in its own dialog.

## Known limitations

- Other operating systems do not implement Trash or Finder reveal in this beta.
- There is no multi-user gallery isolation beyond the DSH owner route and per-profile directory.
- The plugin has not undergone an independent third-party security audit.
