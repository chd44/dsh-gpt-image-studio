# Contributing

Thanks for helping improve GPT Image Studio.

## Development

Requirements: Node.js `>=22.19.0`. There are no runtime dependencies and no build step.

```bash
npm test
npm run build
npm run pack:check
```

Please keep tests offline. Never use a real API key or make a paid image request from an automated test. Use temporary directories and a fake `fetch`; clean up anything you create.

## Pull requests

1. Keep the change focused on one user-visible problem.
2. Add or update an offline test for changed host behavior before implementation.
3. Preserve the DSH theme tokens and accessibility labels in the client.
4. Describe privacy, billing and platform impacts in the PR.
5. Do not include personal images, API keys, `.env` files, absolute user paths or test tokens.

## Design constraints

- Single image per paid request; no automatic paid retry.
- Official OpenAI Images API only in this beta.
- Keep secrets on the host.
- Never return local paths to the chat model or gallery API.
- Use no extra runtime npm dependencies without a compelling reason.
- Marketing copy must distinguish "local gallery and metadata" from "prompts and images sent to OpenAI".

## Reporting bugs and security

Use the issue templates for reproducible bugs and feature ideas. Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md). Never post a real API key.

By contributing, you agree your contribution is licensed under the project's [MIT License](LICENSE).
