# Carecircle fork notes

Base release: `v2.25.3`  
Base commit: `a5affe62c74e39c1e7ac960d50d8418b807d532c`

This directory holds fork-specific patches, tests, and build notes. Upstream license files, including `LICENSE` (AGPL-3.0), are unchanged.

## Modification notice

Copyright (C) 2026 Carecircle contributors

This program is a modified version of Postiz. It is licensed under the GNU Affero General Public License v3.0. Modified on 2026-12-30.

The original work is Postiz, Copyright (C) 2025 Nevo David, also AGPL-3.0. See the repository `LICENSE` file.

## What changed and why

Reconnect failed for Facebook, Instagram (Facebook Business), and personal LinkedIn because `authenticate()` appended `?refresh=<id>` to `redirect_uri` during the token exchange. `generateAuthUrl()` never added that query string. Those providers require the two `redirect_uri` values to match exactly, so the code exchange failed and the UI showed an invalid-key error.

The suffix was removed in:

- `libraries/nestjs-libraries/src/integrations/social/facebook.provider.ts`
- `libraries/nestjs-libraries/src/integrations/social/instagram.provider.ts`
- `libraries/nestjs-libraries/src/integrations/social/linkedin.provider.ts`

Reconnect still works without the query string:

- The frontend starts reconnect with `?refresh=<channel id>`.
- The backend stores that id in Redis as `refresh:<state>` and later reads it on the callback.
- `generateAuthUrl()` continues to send the canonical callback URI.

Frontend pages and integration controllers were left unchanged. Other providers that still append `?refresh=` were left unchanged.

`carecircle/linkedin-fix.sh` is the existing LinkedIn startup patch. It is meant to run at container start against the compiled provider files, then exec the image entrypoint. It was not ported into TypeScript.

## Tests

Install dependencies once, then run the standalone checks. They mock `fetch` and assert that initial connect and reconnect send the same `redirect_uri` as `generateAuthUrl()`.

```bash
pnpm install --frozen-lockfile
node carecircle/redirect-uri.facebook-instagram.test.cjs
node carecircle/redirect-uri.linkedin.test.cjs
```

On the unfixed `v2.25.3` sources, the reconnect assertions fail because the token request includes `?refresh=...`.

## Build approach

Do the image build off the runtime host.

Recommended: in-place patch of the pinned official image. This does not recompile, so it can be applied on a small host in seconds.

1. Build `carecircle/Dockerfile`, which starts from `ghcr.io/gitroomhq/postiz-app@sha256:1e376ff2cb781022d528f171719cf174cf693a985a30cb40eefb13eae3ddda13` and runs `carecircle/patch-redirect-uri.js` against `/app`.
2. The script patches the compiled Facebook, Instagram, and personal LinkedIn provider files in both `backend` and `orchestrator`. It fails unless each expected `?refresh=` pattern is found exactly once and the result is valid JavaScript.
3. The same script can be run against a live `/app` tree: `node carecircle/patch-redirect-uri.js /app`.
4. Keep `carecircle/linkedin-fix.sh` as a startup patch if the LinkedIn app credentials still need that rewrite.

```bash
docker build --platform linux/amd64 -f carecircle/Dockerfile -t postiz-app:reconnect-fix .
node carecircle/patch-redirect-uri.js /app
```

Full source build is the fallback: use the repository `Dockerfile.dev`, which installs the workspace and builds frontend, backend, and orchestrator. That path is slower and needs more memory.

Do not publish from this branch unless a later change explicitly asks for it.
