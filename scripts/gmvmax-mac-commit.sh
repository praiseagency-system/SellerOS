#!/bin/zsh
# GMV Max COMMIT worker di Mac — PENGGANTI VPS (gmvmax-commit.timer tidak dipakai lagi).
# Menjalankan entrypoint yang SAMA dengan VPS (src/gmvmax/vpsCommit.mjs) langsung
# dari checkout runner (pakai node_modules lokal, tanpa bundle dist-vps).
#
# Dipanggil harian oleh selleros-daily.sh (07:30), atau manual untuk backfill:
#   scripts/gmvmax-mac-commit.sh                      # kemarin (WIB), COMMIT
#   scripts/gmvmax-mac-commit.sh --date 2026-12-05    # tanggal tertentu
#   scripts/gmvmax-mac-commit.sh --date 2026-12-05 --dry-run   # hitung saja, tak menulis
#
# Kredensial dari .env.local + .env.sync.local di root runner (URL + service key
# Supabase). Token TikTok dibaca dari Supabase (tiktok_connections) & diperpanjang
# sendiri oleh worker. Tak mencetak token. Log: logs/gmvmax-commit.log.
#
# Catatan nama: GMVMAX_RUNTIME=vps adalah KONTRAK "kredensial hanya dari env,
# tanpa Keychain" — bukan berarti harus jalan di server VPS.
GMVMAX_RUNNER="${GMVMAX_RUNNER:-${0:A:h:h}}"
gmvmax_commit() {
  setopt pipefail
  local RUNNER="$GMVMAX_RUNNER"
  local NODE="${NODE:-/usr/local/bin/node}"
  local LOG="$RUNNER/logs/gmvmax-commit.log"
  mkdir -p "$RUNNER/logs/gmvmax-state"

  local args=("$@")
  (( ${args[(I)--date]} )) || args=(--date yesterday "${args[@]}")

  {
    echo "===== $(date '+%F %T') START gmvmax-commit ${args[*]} ====="
    # Dependensi ikut origin/main: lockfile lebih baru dari node_modules → pasang ulang.
    if [[ ! -d "$RUNNER/node_modules" || "$RUNNER/package-lock.json" -nt "$RUNNER/node_modules" ]]; then
      echo "----- npm ci (lockfile berubah) -----"
      ( cd "$RUNNER" && PATH="${NODE:h}:$PATH" npm ci --silent --no-audit --no-fund ) && touch "$RUNNER/node_modules" \
        || echo "----- npm ci gagal — lanjut dengan node_modules yang ada -----"
    fi
    # exit 2 = sebagian workspace gagal (mis. TikTok "code=52404: Internal error",
    # sering sementara). Ulang seluruh batch: writer versioned idempoten, jadi
    # workspace yang sudah tertulis jadi no-op. exit 1 = kontrak/konfigurasi → tak diulang.
    local rc=0 attempt
    for attempt in 1 2 3; do
      (( attempt > 1 )) && { echo "----- ulang ke-$attempt dalam 90 dtk (rc=$rc) -----"; sleep 90 }
      run_worker "${args[@]}"; rc=$?
      (( rc == 2 )) || break
    done
    echo "===== $(date '+%F %T') END gmvmax-commit ${args[*]} rc=$rc ====="
    return $rc
  } >> "$LOG" 2>&1
}
run_worker() {
    (
      set -a
      [[ -f "$RUNNER/.env.local" ]] && source "$RUNNER/.env.local"
      [[ -f "$RUNNER/.env.sync.local" ]] && source "$RUNNER/.env.sync.local"
      set +a
      # Kontrak worker (nilai persis, sama dengan deploy/vps/gmvmax.env.example).
      export GMVMAX_RUNTIME=vps GMVMAX_COMMIT=1 TZ=UTC
      export GMVMAX_TOKEN_SOURCE=supabase GMVMAX_TENANT_SOURCE=membership
      export GMVMAX_VERSIONED_WRITER=1 GMVMAX_GENERATE_DECISIONS=1
      export GMVMAX_EVAL_EXPERIMENTS=1 GMVMAX_REFRESH_REGISTRY=1
      export GMVMAX_SHADOW_DIR="$RUNNER/logs/gmvmax-state"
      cd "$RUNNER" && "$NODE" src/gmvmax/vpsCommit.mjs "$@"
    )
}
gmvmax_commit "$@"
