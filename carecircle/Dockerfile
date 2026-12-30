# syntax=docker/dockerfile:1
# Derived image: compile the reconnect fix, then overlay the compiled provider
# files onto the pinned official image. Build this off the runtime host.

FROM node:22.23.4-bookworm-slim AS builder

RUN apt-get update && apt-get install -y --no-install-recommends \
    g++ \
    make \
    python3 \
    openssl \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

RUN npm --no-update-notifier --no-fund --global install pnpm@10.6.1

WORKDIR /src
COPY . /src

RUN pnpm install --frozen-lockfile
RUN NODE_OPTIONS="--max-old-space-size=4096" pnpm --filter ./apps/backend run build
RUN NODE_OPTIONS="--max-old-space-size=4096" pnpm --filter ./apps/orchestrator run build

FROM ghcr.io/gitroomhq/postiz-app@sha256:1e376ff2cb781022d528f171719cf174cf693a985a30cb40eefb13eae3ddda13

COPY --from=builder /src/apps/backend/dist/libraries/nestjs-libraries/src/integrations/social/facebook.provider.js \
  /app/apps/backend/dist/libraries/nestjs-libraries/src/integrations/social/facebook.provider.js
COPY --from=builder /src/apps/backend/dist/libraries/nestjs-libraries/src/integrations/social/instagram.provider.js \
  /app/apps/backend/dist/libraries/nestjs-libraries/src/integrations/social/instagram.provider.js
COPY --from=builder /src/apps/backend/dist/libraries/nestjs-libraries/src/integrations/social/linkedin.provider.js \
  /app/apps/backend/dist/libraries/nestjs-libraries/src/integrations/social/linkedin.provider.js

COPY --from=builder /src/apps/orchestrator/dist/libraries/nestjs-libraries/src/integrations/social/facebook.provider.js \
  /app/apps/orchestrator/dist/libraries/nestjs-libraries/src/integrations/social/facebook.provider.js
COPY --from=builder /src/apps/orchestrator/dist/libraries/nestjs-libraries/src/integrations/social/instagram.provider.js \
  /app/apps/orchestrator/dist/libraries/nestjs-libraries/src/integrations/social/instagram.provider.js
COPY --from=builder /src/apps/orchestrator/dist/libraries/nestjs-libraries/src/integrations/social/linkedin.provider.js \
  /app/apps/orchestrator/dist/libraries/nestjs-libraries/src/integrations/social/linkedin.provider.js
