# syntax=docker/dockerfile:1
# Lightweight in-place patch of the pinned official image.
# No recompile: safe to apply on a small runtime host.

FROM ghcr.io/gitroomhq/postiz-app@sha256:1e376ff2cb781022d528f171719cf174cf693a985a30cb40eefb13eae3ddda13

COPY carecircle/patch-redirect-uri.js /tmp/patch-redirect-uri.js
RUN node /tmp/patch-redirect-uri.js /app && rm /tmp/patch-redirect-uri.js
