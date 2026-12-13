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
  node dist/scripts/seed.js
fi

exec node --enable-source-maps dist/src/index.js
