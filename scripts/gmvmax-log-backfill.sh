#!/bin/zsh
# Isi surut Log Optimasi dari potret setting campaign (tanpa memanggil TikTok).
#   scripts/gmvmax-log-backfill.sh --from 2026-10-06 --to 2026-12-08 --dry-run
#   scripts/gmvmax-log-backfill.sh --from 2026-10-06 --to 2026-12-08
RUNNER="${0:A:h:h}"
NODE="${NODE:-/usr/local/bin/node}"
set -a
[[ -f "$RUNNER/.env.local" ]] && source "$RUNNER/.env.local"
[[ -f "$RUNNER/.env.sync.local" ]] && source "$RUNNER/.env.sync.local"
set +a
cd "$RUNNER" && exec "$NODE" src/gmvmax/settingsLogBackfill.mjs "$@"
