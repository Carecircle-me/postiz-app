# Carecircle fork notes

Base release: `v2.31.0`  
Base commit: `fac8de3eda2c79babfba1e962f0e4730479120e7`  
Official image: `ghcr.io/gitroomhq/postiz-app@sha256:60ea50479116d319b1feda4a74398492c251a5cae0cc1b9a1889ca64aa017397`

This directory holds fork-specific patches, tests, and build notes. Upstream license files, including `LICENSE` (AGPL-3.0), are unchanged.

The previous base `carecircle/v2.25.3` is unchanged.

## Modification notice

Copyright (C) 2026 Carecircle contributors

This program is a modified version of Postiz. It is licensed under the GNU Affero General Public License v3.0. Modified on 2026-12-30.

The original work is Postiz, Copyright (C) 2025 Nevo David, also AGPL-3.0. See the repository `LICENSE` file.

## What changed and why

Reconnect failed for Facebook, Instagram (Facebook Business), and personal LinkedIn because `authenticate()` appended `?refresh=<id>` to `redirect_uri` during the token exchange. `generateAuthUrl()` never added that query string. Those providers still have that mismatch in `v2.31.0`.

The suffix was removed in:

- `libraries/nestjs-libraries/src/integrations/social/facebook.provider.ts`
- `libraries/nestjs-libraries/src/integrations/social/instagram.provider.ts`
- `libraries/nestjs-libraries/src/integrations/social/linkedin.provider.ts`

Reconnect still works without the query string:

- The frontend starts reconnect with `?refresh=<channel id>`.
- The backend stores that id in Redis as `refresh:<state>` and later reads it on the callback.
- `generateAuthUrl()` continues to send the canonical callback URI.

Frontend pages and integration controllers were left unchanged. Other providers that still append `?refresh=` were left unchanged.

`carecircle/patch-linkedin.js` is the fail-loud port of the LinkedIn compiled-file patch. It keeps separate Page credentials, the same scopes, no `prompt=none`, `/v2/me` instead of `/v2/userinfo`, and the username fallback. A missing pattern exits non-zero. The derived image bakes this patch in, so the small host does not need a startup rewrite.

## Tests

```bash
pnpm install --frozen-lockfile
node carecircle/redirect-uri.facebook-instagram.test.cjs
node carecircle/redirect-uri.linkedin.test.cjs
```

## Build approach

Do the image build off the runtime host, or on the small host if it can pull the pinned official image. The build does not recompile.

```bash
docker build --platform linux/amd64 -f carecircle/Dockerfile -t postiz-app:v2.31.0-patched .
node carecircle/patch-redirect-uri.js /app
node carecircle/patch-linkedin.js /app
```

Each patch fails unless every expected pattern matches the required number of times and the result is valid JavaScript.

## Upgrade notes from v2.25.3

The official image still runs `prisma db push` on startup. The schema change from v2.25.3 to v2.31.0 adds columns, tables, and indexes. It does not drop existing post, user, or channel rows.

v2.25.3 cannot start on a database that v2.31.0 has already pushed. Startup stops because Prisma refuses to drop the new columns. Roll back by restoring the database dump taken before the upgrade, then start the previous image.

`GET /public/v1/posts` still returns `posts`. It also returns `total` and `hasMore`. Omitting `page` still returns the full window.

Do not publish from this branch unless a later change explicitly asks for it.
