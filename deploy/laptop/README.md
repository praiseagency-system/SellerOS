# Laptop sebagai pengambil data harian

Mac ini menjalankan pengambilan data SellerOS tiap pagi (bukan VPS):

| Jam | Job | Isi |
|---|---|---|
| 06:00 | `pmset repeat` (sistem) | cadangan: bangunkan laptop bila sempat tidur (mis. tutup ditutup) |
| 24 jam | `com.praise.keepawake` | `caffeinate` terus-menerus — laptop tak tidur sendiri (saat dicolok listrik) |
| 07:30 | `com.praise.selleros-daily` | 1) **GMV Max COMMIT** — tarik data iklan kemarin & tulis ke Supabase (`scripts/gmvmax-mac-commit.sh`) · 2) pemeriksa kode Pikat · 3) statistik video TikTok |

> **VPS tidak dipakai lagi** (sejak 9 Des 2026). Worker COMMIT yang dulu jalan di
> VPS (`deploy/vps/gmvmax-commit.timer`) kini jalan di Mac ini lewat
> `selleros-daily`. Token TikTok dibaca dari Supabase (`tiktok_connections`) dan
> diperpanjang sendiri — tak perlu `/mcp` atau login Claude. Job lama
> `com.praise.gmvmaxsync` (runbook `/mcp`) sudah dilepas.
>
> Isi hari yang terlewat (backfill), satu tanggal per run:
> ```bash
> scripts/gmvmax-mac-commit.sh --date 2026-12-05 --dry-run   # cek dulu, tak menulis
> scripts/gmvmax-mac-commit.sh --date 2026-12-05             # tulis
> ```

## Pasang (sekali)
```bash
# checkout runner khusus — selalu disamakan dengan origin/main tiap run
git -C /Users/macbook/claude/tools/shopee-quadrant worktree add --detach /Users/macbook/claude/tools/selleros-runner origin/main
cp /Users/macbook/claude/tools/shopee-quadrant/.env.local /Users/macbook/claude/tools/shopee-quadrant/.env.sync.local /Users/macbook/claude/tools/selleros-runner/
cp deploy/laptop/com.praise.selleros-daily.plist deploy/laptop/com.praise.keepawake.plist ~/Library/LaunchAgents/
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.praise.selleros-daily.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.praise.keepawake.plist
# bangun otomatis 06:00 tiap hari (butuh sandi admin)
sudo pmset repeat wakeorpoweron MTWRFSU 06:00:00
```

## Jendela anti-tidur (tutup laptop boleh ditutup, hanya pagi)
`com.praise.sleepwindow` (LaunchDaemon root) menyalakan `pmset disablesleep 1`
pukul **06:00–09:00**, dan lebih lama selama `selleros-daily` masih berjalan. Di luar
itu tidur normal kembali (aman dimasukkan tas). Mac dibangunkan 06:00 oleh `pmset repeat`.
```bash
sudo install -o root -g wheel -m 755 deploy/laptop/praise-sleepwindow.sh /Library/Scripts/praise-sleepwindow.sh
sudo install -o root -g wheel -m 644 deploy/laptop/com.praise.sleepwindow.plist /Library/LaunchDaemons/com.praise.sleepwindow.plist
sudo launchctl bootstrap system /Library/LaunchDaemons/com.praise.sleepwindow.plist
```
Log: `/var/log/praise-sleepwindow.log`. Lepas: `sudo launchctl bootout system/com.praise.sleepwindow && sudo pmset -a disablesleep 0`.

## Batasan
- Tanpa `com.praise.sleepwindow`, **tutup laptop ditutup** = macOS tidur. Sebaiknya
  tetap dicolok listrik (run pagi bisa 30–60+ menit).
- Bangun 06:00 dari `pmset` butuh laptop tidak dalam keadaan mati total.

Log: `/Users/macbook/claude/tools/selleros-runner/logs/selleros-daily.log` (ringkas) dan
`logs/gmvmax-commit.log` (detail GMV Max).
