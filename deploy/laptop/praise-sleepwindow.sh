#!/bin/sh
# Jendela anti-tidur: Mac TIDAK tidur (termasuk tutup laptop ditutup) hanya pada
# jam tertentu, supaya job pagi (com.praise.selleros-daily, 07:30) selesai.
# Di luar jendela, tidur kembali normal (aman dimasukkan tas).
#
# Aturan: disablesleep=1 bila jam lokal di [START, END), ATAU selleros-daily
# masih berjalan (jangan tidurkan Mac di tengah run). Selain itu disablesleep=0.
#
# Dipanggil oleh LaunchDaemon root com.praise.sleepwindow (tiap 5 menit + saat
# boot/bangun). Dipasang root-owned di /Library/Scripts — JANGAN jalankan dari
# folder repo sebagai root. Uji tanpa sudo: DRY_RUN=1 NOW_HOUR=7 sh praise-sleepwindow.sh
START="${SLEEPWINDOW_START:-6}"   # 06:00 — bersamaan dengan `pmset repeat wakeorpoweron 06:00`
END="${SLEEPWINDOW_END:-9}"       # 09:00 — atau lebih lama selama run belum selesai

h="${NOW_HOUR:-$(date +%H)}"; h="${h#0}"
cur="$(pmset -g | awk '/SleepDisabled/ {print $2}')"; cur="${cur:-0}"

want=0; why="di luar jendela ${START}:00-${END}:00"
if [ "$h" -ge "$START" ] && [ "$h" -lt "$END" ]; then
  want=1; why="dalam jendela ${START}:00-${END}:00"
elif pgrep -f 'selleros-daily.sh' >/dev/null 2>&1; then
  want=1; why="selleros-daily masih berjalan"
fi

if [ "$cur" != "$want" ]; then
  if [ -n "$DRY_RUN" ]; then
    echo "DRY_RUN: pmset -a disablesleep $want ($why)"
  else
    pmset -a disablesleep "$want" && echo "$(date '+%F %T') disablesleep $cur -> $want ($why)"
  fi
elif [ -n "$DRY_RUN" ]; then
  echo "DRY_RUN: tetap disablesleep=$cur ($why)"
fi
