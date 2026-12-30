# syntax=docker/dockerfile:1
# Lightweight in-place patch of the pinned official v2.31.0 image.
# No recompile: safe to apply on a small runtime host.

FROM ghcr.io/gitroomhq/postiz-app@sha256:60ea50479116d319b1feda4a74398492c251a5cae0cc1b9a1889ca64aa017397

COPY carecircle/patch-redirect-uri.js /tmp/patch-redirect-uri.js
COPY carecircle/patch-linkedin.js /tmp/patch-linkedin.js
RUN node /tmp/patch-redirect-uri.js /app \
  && node /tmp/patch-linkedin.js /app \
  && rm /tmp/patch-redirect-uri.js /tmp/patch-linkedin.js
