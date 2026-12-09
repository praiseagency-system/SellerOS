#!/bin/zsh
# Pengambilan data harian SellerOS di laptop (launchd com.praise.selleros-daily, 07:30).
# Terpisah dari sync GMV Max (com.praise.gmvmaxsync) supaya TIDAK ikut berhenti bila
# sync itu gagal (mis. token MCP habis) dan tak bergantung pada branch checkout utama.
#
# Berjalan dari checkout "runner" khusus (git worktree terpisah) yang SELALU
# disamakan dengan origin/main di awal run — kode yang jalan = kode yang sudah
# di-merge. Langkah (masing-masing NON-FATAL, hasil di log):
#   1. GMV Max COMMIT — tarik data iklan kemarin & TULIS ke Supabase
#      (scripts/gmvmax-mac-commit.sh; pengganti VPS, log: logs/gmvmax-commit.log).
#      Jalan pertama: worker juga memperpanjang token TikTok yang dipakai langkah 2.
#   2. pemeriksa kode spark Pikat   (scripts/pikat-spark-check.mjs)  — read-only ke TikTok
#   3. statistik publik video TikTok (scripts/video-stats-scrape.mjs) — halaman publik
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
  /bin/zsh "$RUNNER/scripts/gmvmax-mac-commit.sh" && echo "----- gmvmax-commit OK -----" \
    || { echo "----- gmvmax-commit exit=$? (detail: logs/gmvmax-commit.log) -----"; rc=1 }
  "$NODE" "$RUNNER/scripts/pikat-spark-check.mjs" || { echo "----- pikat-spark-check exit=$? -----"; rc=1 }
  "$NODE" "$RUNNER/scripts/video-stats-scrape.mjs" || { echo "----- video-stats-scrape exit=$? -----"; rc=1 }
  echo "===== $(date '+%F %T') END selleros-daily rc=$rc ====="
  return $rc
}
main "$@"
