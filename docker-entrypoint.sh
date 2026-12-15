#!/bin/sh
# Starts the API (Docker CMD and `npm start`). AletCloud app hosting has no release step, so this
# is also where migrations run: every deploy migrates before the new version takes traffic.
#   RUN_MIGRATIONS=false   skip migrations
#   SEED_ON_START=true     first deploy: set up the bucket, then fill an empty database with the
#                          approved design's photos, packages and site text (skips anything that exists)
set -e

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  node dist/scripts/migrate.js
fi

if [ "${SEED_ON_START:-false}" = "true" ]; then
  node dist/scripts/setup-storage.js || echo "! storage setup failed; turn on public read in the storage console"
fi

# Norey's own photos in place of the stock stand-ins: does its work once, then stops at once on every
# later start. Before the seed, which stores the same photos and would make this step think it is done.
# A failure, or 60 s without finishing (an unreachable bucket), leaves the site as it was and must not
# keep the API down; the next start retries. (60 s keeps the start inside the image's health check; the
# step takes a few seconds when the bucket answers.)
timeout 60 node dist/scripts/use-own-photos.js || echo "! own photos step failed or timed out; the site keeps its current photos"

if [ "${SEED_ON_START:-false}" = "true" ]; then
  node dist/scripts/seed.js
fi

exec node --enable-source-maps dist/src/index.js
