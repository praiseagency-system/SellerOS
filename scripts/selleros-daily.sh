#!/bin/zsh
# Pengambilan data harian SellerOS di laptop (launchd com.praise.selleros-daily, 07:30).
# Menggantikan job lama com.praise.gmvmaxsync: sync GMV Max kini dipanggil dari sini
# (paralel, NON-FATAL) supaya memakai kode origin/main, bukan branch checkout utama.
#
# Berjalan dari checkout "runner" khusus (git worktree terpisah) yang SELALU
# disamakan dengan origin/main di awal run — kode yang jalan = kode yang sudah
# di-merge. Langkah (masing-masing NON-FATAL, hasil di log):
#   0. sync GMV Max (scripts/gmvmax-daily-sync.sh, latar; log sendiri logs/gmvmax-sync.log
#      di checkout utama) — token dari koneksi SellerOS, auto-refresh
#   1. pemeriksa kode spark Pikat   (scripts/pikat-spark-check.mjs)  — read-only ke TikTok
#   2. statistik publik video TikTok (scripts/video-stats-scrape.mjs) — halaman publik
# Tak mencetak token. Butuh .env.local & .env.sync.local di root runner.
#
# Seluruh isi di dalam fungsi: zsh mem-parse fungsi utuh sebelum menjalankannya,
# jadi aman walau `git checkout` di langkah 0 mengganti file ini di tengah run.
# Root runner dihitung DI LUAR fungsi: di dalam fungsi zsh, $0 = nama fungsi.
SELLEROS_RUNNER="${SELLEROS_RUNNER:-${0:A:h:h}}"
main() {
  setopt pipefail
  local RUNNER="$SELLEROS_RUNNER"
  local NODE=/usr/local/bin/node
  local LOG="$RUNNER/logs/selleros-daily.log"
  mkdir -p "$RUNNER/logs"
  exec >> "$LOG" 2>&1
  echo "===== $(date '+%F %T') START selleros-daily runner=$RUNNER ====="

  # 0) Samakan dengan origin/main (detached). Gagal fetch = jalan dengan kode yang ada.
  if git -C "$RUNNER" fetch -q origin main 2>&1; then
    git -C "$RUNNER" checkout -q --detach origin/main && echo "----- kode: $(git -C "$RUNNER" log --oneline -1) -----"
  else
    echo "----- git fetch gagal — memakai kode yang ada: $(git -C "$RUNNER" log --oneline -1) -----"
  fi

  local rc=0
  /bin/zsh "$RUNNER/scripts/gmvmax-daily-sync.sh" &
  local gmv=$!
  "$NODE" "$RUNNER/scripts/pikat-spark-check.mjs" || { echo "----- pikat-spark-check exit=$? -----"; rc=1 }
  "$NODE" "$RUNNER/scripts/video-stats-scrape.mjs" || { echo "----- video-stats-scrape exit=$? -----"; rc=1 }
  wait $gmv || { echo "----- gmvmax-daily-sync exit=$? (lihat logs/gmvmax-sync.log) -----"; rc=1 }
  echo "===== $(date '+%F %T') END selleros-daily rc=$rc ====="
  return $rc
}
main "$@"
