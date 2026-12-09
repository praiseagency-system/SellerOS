# Perombakan Tampilan SellerOS → Gaya Pikat

> Branch: `redesign/pikat-look` (dari `main` @ `dd88291`).
> Tahap 0 (baseline) diambil **2026-12-02**, satu workspace uji (data nyata), dark mode,
> viewport 1440×900 (desktop) dan 375×812 (mobile).
> Screenshot dari browser pane tersimpan di resolusi 800×500 — cukup untuk
> membandingkan tata letak, bukan untuk cek detail piksel.

> **Screenshot tidak ada di git.** Repo ini publik, sedangkan screenshot
> `before/`, `after/`, `reference/` dan `compare.html` memuat data bisnis
> nyata (angka GMV, nama kreator/produk, email akun) — jadi hanya disimpan di
> laptop pengembang dan diabaikan lewat `.gitignore`. Tautan gambar di dokumen
> ini berfungsi bila folder itu ada secara lokal.

Tujuan: SellerOS terlihat satu keluarga dengan **Pikat** (web Affiliate OS,
repo `praise-affiliate-os`). **Logika, data, dan routing tidak diubah** — hanya
kulit dan struktur tampilan.

## Tahapan

| Tahap | Isi | Status |
|---|---|---|
| 0 | Persiapan: branch, baseline screenshot, inventaris, keputusan identitas | ✅ |
| 1 | Fondasi: komponen `ui/` (PageHeader, KpiCard, SectionCard, Badge, Button, SegmentedControl, PeriodButton, Skeleton) + token bayangan/nada + font angka | ✅ (§5) |
| 2 | Kerangka: sidebar ala Pikat, topbar → PageHeader, kontrol kanan atas | ✅ (§5b) |
| 3 | Halaman pilot: Overview + GMV Max Dashboard | ✅ (§5c) |
| 4 | Sisa halaman per kelompok (4a GMV Max · 4b Marketplace · 4c Pengaturan/Login/Portal/modal) | ✅ (§5d, §5e) |
| 5 | QA: light mode, mobile, a11y, before/after, test/lint, rilis bertahap | ✅ QA (§5f) · rilis via satu PR (§7) |

## 1. Inventaris halaman (baseline)

| # | Halaman | id (`?page=`) | File | Screenshot |
|---|---|---|---|---|
| 00 | Login | — | `src/pages/LoginPage.jsx` | [00-login](before/00-login.jpg) |
| 01 | Overview | `overview` | `src/pages/OverviewPage.jsx` | [01](before/01-overview.jpg) |
| 02 | GMV Max · Dashboard | `gmv_dashboard` | `src/pages/gmvmax/DashboardPage.jsx` | [02](before/02-gmv-dashboard.jpg) |
| 03 | GMV Max · Campaign Ads | `gmv_campaign` | `src/pages/gmvmax/CampaignAdsPage.jsx` | [03](before/03-gmv-campaign-ads.jpg) |
| 04 | Monitoring · Import Data | `gmv_input` | `src/pages/gmvmax/InputPage.jsx` | [04](before/04-gmv-import-data.jpg) |
| 05 | Monitoring · Performa Video | `gmv_overview` | `src/pages/gmvmax/OverviewPage.jsx` | [05](before/05-gmv-performa-video.jpg) |
| 06 | Monitoring · Performa Produk | `gmv_product` | `src/pages/gmvmax/ProductPage.jsx` | [06](before/06-gmv-performa-produk.jpg) |
| 07 | Monitoring · Creator | `gmv_creator` | `src/pages/gmvmax/CreatorPage.jsx` | [07](before/07-gmv-creator.jpg) |
| 08 | AI Insight | `gmv_insight` | `src/pages/gmvmax/InsightPage.jsx` | [08](before/08-gmv-ai-insight.jpg) |
| 09 | Boost Center | `gmv_boost` | `src/pages/gmvmax/BoostPage.jsx` | [09](before/09-gmv-boost-center.jpg) |
| 10 | Log Optimasi | `gmv_log` | `src/pages/gmvmax/LogPage.jsx` | [10](before/10-gmv-log-optimasi.jpg) |
| 11 | Performa Toko | `performance` | `src/pages/StorePerformancePage.jsx` | [11](before/11-performa-toko.jpg) |
| 12 | Kuadran Traffic | `quadrant` | `src/pages/QuadrantPage.jsx` | [12](before/12-kuadran-traffic.jpg) |
| 13 | Kalkulator Marketplace | `calculator` | `src/pages/CalculatorPage.jsx` | [13](before/13-kalkulator.jpg) |
| 14 | Produk (+ tab Voucher) | `products` | `src/pages/ProductsPage.jsx` | [14](before/14-produk.jpg) |
| 15 | Campaign Pricing | `campaign` | `src/pages/CampaignPage.jsx` | [15](before/15-campaign-pricing.jpg) |
| 16 | Pengaturan (Profil/Brand/Integrasi/Team) | `settings` | `src/pages/SettingsPage.jsx` | [16](before/16-pengaturan.jpg) |
| 17 | Mobile · Performa Toko | — | — | [17](before/17-mobile-performa-toko.jpg) |
| 18 | Mobile · laci sidebar | — | `src/components/Layout.jsx` | [18](before/18-mobile-sidebar.jpg) |

Belum di-screenshot (perlu konteks khusus): Portal client (`/portal`),
Approval (`/approve?t=`), JoinTeam, Feature Registry (`gmv_features`, sengaja
tidak di nav), semua modal, dan **light mode**.

Referensi Pikat: [reference/01-dashboard.jpg](reference/01-dashboard.jpg),
[reference/08-monitoring-mingguan.jpg](reference/08-monitoring-mingguan.jpg).
Set lengkap 21 layar ada di `~/claude/pikat-motion-assets/web/`.

## 2. Yang sudah sama (tidak perlu diubah)

- Token warna dark persis Pikat (`src/index.css` ↔ `praise-affiliate-os/src/app/globals.css`):
  `#141416` app, `#1b1b1f` surface, `#111113` sidebar, accent `#2563eb`, teks `#f1f1f3/#a9a9b2/#77777f`.
- Light mode: accent indigo `#4f46e5` — sama dengan Pikat light.
- Font UI Plus Jakarta Sans (self-host) dan micro-interaction tombol.
- Tombol AI Assistant ungu melayang di kanan bawah (maskot robot sudah disalin dari Pikat).
- Sidebar bisa diciutkan jadi rail ikon + flyout submenu.

## 3. Perbedaan yang harus dikerjakan (dari baseline vs referensi)

### Kerangka (Tahap 2)
| Area | SellerOS sekarang | Pikat |
|---|---|---|
| Kepala sidebar | Logo petir ungu + "PRAISE AGENCY / SellerOS" kecil | Logo pin biru + "PIKAT / Affiliate Operating System" |
| Workspace | Tile inisial abu "DA" + "<nama workspace> / Workspace" | Logo brand asli + nama brand + "Praise Agency" |
| Grup menu | Label kecil `UTAMA`, `GMV MAX ADS`, `MARKETPLACE` — semua isi selalu terbuka | Judul grup HURUF BESAR tebal + ikon, accordion; grup aktif ikut di-highlight |
| Item aktif | Latar biru 15% + teks biru + titik | Item level-1 aktif = **pill biru solid, teks putih**; anak aktif = latar biru tipis |
| Kaki sidebar | Hanya "Pengaturan" | Kartu user (avatar, nama, email, logout) + "by Praise · v2.0" + titik status |
| Topbar | Bar bergaris: breadcrumb kecil + judul 18px + subjudul; lonceng + avatar | **Tidak ada topbar**: judul ±28px tebal di konten, subjudul abu; kanan atas: toggle tema, EN/ID, lonceng, kartu periode |
| Pilih periode | Tidak konsisten: date-range di dalam konten (GMV Max), month picker di topbar (Kuadran, Campaign), "Lifetime" di Performa Toko | Satu tempat: kartu periode di kanan atas header + teks "Perbandingan vs …" |

### Komponen (Tahap 1, dipakai Tahap 3–4)
| Komponen | SellerOS sekarang | Pikat |
|---|---|---|
| Kartu KPI | Label kecil HURUF BESAR + ikon mini, angka mono, delta satu baris | Ikon dalam kotak berwarna (±36px), label, angka besar tebal, delta ▲▼ merah/hijau di bawah |
| Angka | JetBrains Mono di semua `.tabular-nums` | Angka KPI & tabel pakai **sans tebal** (bukan mono) |
| Format rupiah | Campur: `Rp 123.456.789`, `Rp 12,3 Jt`, `Rp1.2M` | Konsisten ringkas: `Rp 12.3 Jt`, `Rp 456 rb` |
| Tab | Dua gaya: garis bawah (Produk, Performa Toko) dan pill (AI Insight, Performa Video) | Satu gaya (pill/segmented) |
| Tabel | Header kecil abu, baris tinggi | Header HURUF BESAR + keterangan kecil di bawah ("vs Minggu …"), delta di bawah nilai per sel |
| Loading | Spinner saja; Performa Toko ±20 dtk, Performa Video ±10 dtk layar kosong | Ada `Skeleton.tsx` |
| Kartu seksi | Judul seksi berupa label kecil HURUF BESAR di luar kartu | Judul seksi di dalam kartu (ikon + judul tebal + badge periode di kanan) |

### Mobile (Tahap 5)
- Performa Toko: teks ringkasan "N file · N baris…" terjepit jadi kolom sempit, ada ruang kosong besar di atas tab, bar tab terpotong ([17](before/17-mobile-performa-toko.jpg)).
- Laci sidebar berfungsi; hanya ikut perubahan gaya sidebar ([18](before/18-mobile-sidebar.jpg)).

## 4. Keputusan Tahap 0

Diputuskan 2026-12-02:

- **Identitas brand — "satu keluarga".** Nama & logo tetap SellerOS, tapi format
  kepala sidebar ikut Pikat: label kecil `SELLEROS` + judul
  `Seller Operating System`. Logo petir diwarnai biru (`#2563eb`, aksen Pikat)
  menggantikan ungu. Bukan sub-brand Pikat.
- **Font angka — ikut Pikat.** Angka KPI & tabel pakai Plus Jakarta Sans tebal +
  `font-variant-numeric: tabular-nums`; JetBrains Mono dilepas dari
  `.tabular-nums` (Tahap 1). Mono hanya untuk ID/kode (video ID, kode spark)
  bila perlu.

## 5. Tahap 1 — Fondasi (selesai 2026-12-02)

Pratinjau semua komponen (hanya dev, tanpa login, data contoh statis):
`npm run dev` → **http://localhost:5173/ui-preview**.
Screenshot: [after/tahap1-ui-preview-dark.jpg](after/tahap1-ui-preview-dark.jpg),
[after/tahap1-ui-preview-light.jpg](after/tahap1-ui-preview-light.jpg).

### Yang berubah untuk SELURUH app
- **Font angka**: `.tabular-nums` tidak lagi memaksa JetBrains Mono → angka
  memakai Plus Jakarta Sans dengan digit lebar-sama (diukur: `1.111.111` dan
  `8.888.888` sama-sama 89,2px), jadi kolom tetap lurus. `font-mono` (88 tempat:
  ID video, kode spark) kini eksplisit JetBrains Mono via `fontFamily.mono`.
  Contoh: [after/tahap1-12-kuadran-font-angka.jpg](after/tahap1-12-kuadran-font-angka.jpg)
  vs [before/12-kuadran-traffic.jpg](before/12-kuadran-traffic.jpg).
- Selain itu tidak ada halaman yang berubah: komponen baru belum dipasang.

### Token baru
| Token | Di mana | Kegunaan |
|---|---|---|
| `--shadow-card`, `--shadow-pop` → `shadow-card`, `shadow-pop` | `index.css`, `tailwind.config.js` | Bayangan kartu & popover, beda dark/light |
| `.tone-{blue,indigo,cyan,violet,green,amber,orange,pink,red,muted}` | `index.css` | Latar tipis + teks berwarna (tile ikon, Badge, Button soft); dark & light |
| `.text-up`, `.text-down` | `index.css` | Warna delta ▲ / ▼ |
| `bg-sidebar` (warna) | `tailwind.config.js` | Disiapkan untuk sidebar Tahap 2 |
| `fontFamily.sans/mono` | `tailwind.config.js` | Jakarta untuk UI, JetBrains hanya `font-mono` |

### Komponen (`src/components/ui/`, impor dari `components/ui`)
| Komponen | Ringkas API |
|---|---|
| `PageHeader` | `title, subtitle, eyebrow?, actions?, meta?` — judul besar + kontrol kanan atas |
| `KpiCard` | `icon, tone, label, value, sub?, cur, prev, fmtDelta?, goodDown?` atau `delta` (node) · `onClick?` |
| `Delta`, `IconTile` | Delta ▲▼ mandiri; tile ikon `size: sm/md/lg` |
| `SectionCard`, `PeriodChip` | `icon, title, subtitle?, right?, flush?` — `flush` untuk tabel selebar kartu |
| `Badge` | `tone, outline?, dot?, size: xs/sm` |
| `Button` | `variant: primary/secondary/ghost/soft/danger, tone?, size: sm/md, icon?, iconOnly?` |
| `SegmentedControl` | `options [{value,label?,icon?,count?,title?}], value, onChange, size: sm/md` — satu gaya untuk tab & toggle |
| `PeriodButton` | `label, value, open` — kulit pemicu periode saja; logika picker tetap di halaman |
| `Skeleton`, `SkeletonKpi`, `SkeletonRows` | Pengganti spinner layar kosong |

Pemformat baru `src/utils/format.js` (+ 7 tes): `fmtRpRingkas` ("Rp 12,3 Jt",
"Rp 457 rb", naik satuan di titik pembulatan), `fmtAngka`, `fmtRp`,
`fmtPersen`, `deltaInfo`. Pemformat lama TIDAK diganti — dipindah per halaman
di Tahap 3–4.

### Catatan untuk Tahap 3–4
- `StatCard`/`StatCompact` di `components/gmvmax/ui.jsx` sengaja dibuat compact
  atas permintaan user (2026-07-12). Rencana: implementasinya diarahkan ke
  `KpiCard` (API dipertahankan) supaya semua pemakai ikut — perlu persetujuan
  user karena membatalkan keputusan itu.
- Saat uji Tahap 1, Overview menampilkan GMV Max "Rp 0" dan data toko kosong.
  Diuji A/B dengan kode `main` (perubahan di-stash): **hasil sama** → bukan
  regresi redesign; kemungkinan dari backend/Supabase (console mencatat respons
  500). Perlu dicek terpisah.

### Verifikasi
- `npx vitest run`: 591 lulus (584 lama + 7 baru).
- `npx eslint src`: 2 error, keduanya lama di `src/contexts/AuthContext.jsx`
  (sama dengan baseline) — tidak ada error baru.
- `npx vite build` + `check-tailwind-opacity.mjs`: 237/237 kelas ter-generate;
  chunk pratinjau tidak ada di bundle produksi.

## 5b. Tahap 2 — Kerangka (selesai 2026-12-02)

Screenshot: [after/tahap2-07-gmv-creator.jpg](after/tahap2-07-gmv-creator.jpg),
[after/tahap2-12-kuadran.jpg](after/tahap2-12-kuadran.jpg),
[after/tahap2-01-overview-light.jpg](after/tahap2-01-overview-light.jpg),
[after/tahap2-18-mobile-sidebar.jpg](after/tahap2-18-mobile-sidebar.jpg)
— bandingkan dengan `before/` bernomor sama.

### Sidebar (`src/components/Layout.jsx`)
- **Kepala brand**: tile gelap + logo petir **biru** (`public/logo-selleros.svg`,
  juga dipakai sebagai `favicon.svg`; favicon ungu lama ada di riwayat git) +
  label `SELLEROS` / `Seller Operating System`.
- **Workspace** (`WorkspaceSwitcher.jsx`): kartu ber-border, avatar 36px; logo
  brand di atas latar putih. Saat ciut: avatar saja.
- **Menu**: Overview = item level-1 berbentuk **pill biru solid** saat aktif;
  GMV MAX ADS & MARKETPLACE = **accordion HURUF BESAR ber-ikon**; grup yang
  berisi halaman aktif menyala aksen tipis + titik; anak aktif = aksen tipis +
  garis kiri. Default hanya grup halaman aktif yang terbuka (seperti Pikat, agar
  menu muat satu layar); setelah user membuka/menutup, pilihannya dihormati.
  PENGATURAN pindah ke ujung menu.
- **Kaki**: kartu user (avatar/inisial, nama, email → buka Profil; tombol
  Keluar) + "by Praise · SellerOS" + titik status.
- **Ciut (rail 64px)**: ikon level-1, ikon grup + flyout berisi semua anak
  (termasuk sub-menu Monitoring), Pengaturan, avatar + Keluar.
- Lebar sidebar tetap `w-64` (bukan `w-60` Pikat) karena label SellerOS lebih
  panjang ("Kalkulator Marketplace").
- Token baru `.tone-accent` (ikut `--c-accent`: biru di dark, indigo di light).

### Header
- **Topbar desktop dihapus.** Judul halaman dirender `PageHeader` di atas konten
  (eyebrow = jejak grup › induk, judul 24px, subjudul).
- **Kanan atas** (`HeaderControls.jsx`): toggle tema ☾/☀ · EN/ID · lonceng
  persetujuan · kartu periode + Riwayat (hanya halaman yang memakai periode
  Kuadran: Kuadran Traffic, Campaign Pricing).
- Tema & bahasa keluar dari dropdown avatar; dropdown avatar dihapus (Profil →
  kartu user di sidebar; Brand/Team → tab di Pengaturan).
- `MonthPicker` memakai `PeriodButton` sebagai pemicu (label mode kecil
  "BULANAN"/"RENTANG"/"SEMUA PERIODE" di atas nilai) — berlaku juga di Import
  Kuadran & Performa Toko. Isi dropdown tidak berubah.
- **Mobile**: bar atas tipis (menu · logo · lonceng); laci memakai `bg-sidebar`.

### Belum (sengaja, Tahap 3–4)
- Pemilih date range GMV Max dan "Lifetime" Performa Toko masih di dalam konten
  halaman — dipindah ke kanan atas saat halaman itu dikerjakan.
- Isi halaman (KPI, tabel, tab) belum memakai komponen `ui/`.

### Catatan
- Setelah `git stash`/`stash pop` saat dev server jalan, Tailwind dev tidak
  membuat kelas baru (`bg-sidebar` hilang → laci mobile tembus pandang). Restart
  dev server memperbaikinya; build produksi tidak terpengaruh. Setelah restart,
  data GMV Max di Creator juga kembali tampil (lihat catatan Tahap 1).

### Verifikasi
- `npx vitest run`: 591 lulus. `npx eslint src`: hanya 2 error lama di
  `AuthContext.jsx`. Build + `check-tailwind-opacity.mjs`: 238/238.
- Dicek manual: desktop lebar & ciut (flyout), dropdown periode, light mode,
  mobile 375px (bar atas + laci).

## 5c. Tahap 3 — Halaman pilot (selesai 2026-12-02)

Screenshot: [after/tahap3-01-overview.png](after/tahap3-01-overview.png) vs
[before/01-overview.jpg](before/01-overview.jpg);
[after/tahap3-02-gmv-dashboard.jpg](after/tahap3-02-gmv-dashboard.jpg) (satu
halaman penuh) vs [before/02-gmv-dashboard.jpg](before/02-gmv-dashboard.jpg);
[after/tahap3-mobile-gmv-dashboard-periode.jpg](after/tahap3-mobile-gmv-dashboard-periode.jpg).

### Slot header (berlaku untuk semua halaman GMV Max)
- `ui/HeaderSlot.jsx` + `ui/headerSlotContext.js`: Layout menyediakan dua
  elemen di kanan atas judul — **actions** (sederet tema/bahasa/lonceng) dan
  **meta** (baris kecil di bawahnya); halaman mengisinya lewat portal, jadi
  konteks halaman (GmvMaxProvider) tetap berlaku.
- `gmvmax/GmvPeriodControl.jsx` menggantikan top-strip `GmvMaxModule`: kartu
  periode (`DateRangePicker` → pemicu `PeriodButton`, label = preset aktif,
  mis. "BULAN INI") + meta "Perbandingan vs …" / "memuat data periode…" +
  badge kesegaran. Dipakai **semua** halaman `gmv_*` (kecuali Import) dan
  Overview. Popover kini rata kanan; di layar < 640px preset bertumpuk di atas
  kalender supaya tak terpotong.
- Baris "Perbandingan vs …" milik pemilih periode Kuadran juga pindah ke slot
  meta.
- Catatan: file konteks sengaja bernama `headerSlotContext.js` — `headerSlot.js`
  bentrok dengan `HeaderSlot.jsx` di filesystem macOS (impor tanpa ekstensi
  menemukan file yang salah; layar putih).

### Overview (`pages/OverviewPage.jsx`)
- GMV Max Ads & Performa Toko: dua SectionCard berdampingan (xl), judul +
  chip periode + tombol **Buka** di dalam kartu, isi 4 KpiCard bertile ikon
  (permukaan `surface2` seperti sel Financial Overview Pikat).
- Angka diringkas (`Rp 12,3 Jt`), angka penuh di tooltip (`valueTitle`);
  delta ▲▼ ringkas.
- Performa Toko memakai **skeleton** selama ±20 dtk pemuatan (dulu spinner).
- Kuadran Traffic: sel kuadran bertitik warna + jumlah "produk", kotak
  "Perlu perhatian" bertile ikon. Alat: kartu bertile ikon + deskripsi singkat.

### GMV Max Dashboard (`pages/gmvmax/DashboardPage.jsx`, `ChannelBreakdown.jsx`)
- "Hari ini" → SectionCard dengan 4 sel; 3 total → KpiCard (indigo/pink/orange);
  3 tier → KpiCard (hijau/kuning/merah, "N video" + ROAS agregat).
- Channel: SectionCard (share bar + 3 sel bertile ikon & delta), grafik tren
  dengan legenda bulat & warna grid/tooltip ikut tema (sumbu Y "220,0 Jt"),
  tabel rincian dengan header HURUF BESAR.
- Top Bagus/Sedang/Buruk: SectionCard bergaya "Top 10 Affiliate" Pikat —
  lencana peringkat emas/perak/perunggu + bar revenue relatif. Animasi
  sorotan bergilir (pilihan user 2026-07-12) dipertahankan.

### Tidak berubah
- `StatCard`/`StatCompact` di `components/gmvmax/ui.jsx` tidak disentuh di
  tahap ini — dua halaman ini memakai `KpiCard` langsung. (Diganti global di
  Tahap 4, §5d.)
- Semua perhitungan, sumber data, dan navigasi.

### Verifikasi
- `npx vitest run`: 591 lulus. `npx eslint src`: hanya 2 error lama di
  `AuthContext.jsx`. Build + `check-tailwind-opacity.mjs`: 237/237.
- Dicek manual: Overview & Dashboard dark (desktop penuh), light (Overview),
  mobile 375px (Dashboard + popover tanggal), dropdown periode desktop,
  Performa Video tetap normal dengan periode di header.

## 5d. Tahap 4 (bagian 1) — Kartu KPI di semua halaman (2026-12-02)

Keputusan user 2026-12-02: **"ya, ganti semua"** — kartu statistik compact
(pilihan 2026-07-12) diganti gaya KPI Pikat di seluruh app.

- `components/gmvmax/ui.jsx`: `StatCard` & `StatCompact` kini merender
  `KpiCard` (API sama: icon/label/value/sub/delta/tone) → otomatis berlaku di
  Performa Video, Performa Produk, Creator, Campaign Ads (22 kartu).
- `DeltaBadge` disamakan dengan `<Delta>`: ▲/▼ 11px tebal `text-up/down`,
  "— Sama", persen berkoma (logika lewat `deltaInfo`). Tetap `<span>` inline,
  jadi juga berlaku di matriks status campaign & panel performa Boost.
- `ProductsPage.jsx`: `StatCard` lokal dihapus → 5 `KpiCard` bertile ikon
  (Total, Sehat, Tidak Sehat, Margin, ROAS BEP); desimal berkoma.
- `StorePerformancePage.jsx`: `KpiCard` lokal compact → pembungkus `ui/KpiCard`
  + ikon & nada untuk 17 kartu (Ringkasan, Produk, Kategori, Waktu, Lokasi).
- Nilai/format angka di halaman-halaman itu **tidak** diubah (hanya kartunya);
  peringkasan angka per halaman menyusul bersama tabelnya.

Screenshot: [after/tahap4-07-gmv-creator.jpg](after/tahap4-07-gmv-creator.jpg),
[after/tahap4-03-gmv-campaign-ads.jpg](after/tahap4-03-gmv-campaign-ads.jpg),
[after/tahap4-14-produk.jpg](after/tahap4-14-produk.jpg),
[after/tahap4-11-performa-toko.jpg](after/tahap4-11-performa-toko.jpg).

Sisa Tahap 4 dikerjakan di bagian 2 (§5e).

Verifikasi: vitest 591 lulus; eslint hanya 2 error lama di `AuthContext.jsx`;
build + `check-tailwind-opacity.mjs` 237/237. Dicek manual: Creator, Campaign
Ads, Performa Video, Performa Produk, Produk, Performa Toko (dark, desktop).

## 5e. Tahap 4 (bagian 2) — Tabel, tab, Performa Toko, Pengaturan, Login, Portal, modal (2026-12-02)

Screenshot: [after/tahap4-11-performa-toko-header.jpg](after/tahap4-11-performa-toko-header.jpg),
[after/tahap4-17-mobile-performa-toko.jpg](after/tahap4-17-mobile-performa-toko.jpg)
(vs [before/17](before/17-mobile-performa-toko.jpg)),
[after/tahap4-12-kuadran-tab.png](after/tahap4-12-kuadran-tab.png),
[after/tahap4-16-pengaturan.jpg](after/tahap4-16-pengaturan.jpg),
[after/tahap4-14-produk-light.jpg](after/tahap4-14-produk-light.jpg).

- **Header tabel global** (`index.css`, `@layer base`): `table > thead th` →
  HURUF BESAR 11px tebal abu. ±30 tabel ikut tanpa diedit; utility di `<th>`
  tetap menang. Keluar dengan `<table className="tbl-raw">` bila header berupa
  data mentah (saat ini belum ada yang perlu).
- **Tab → `SegmentedControl`** (satu gaya, 8 tempat): Produk/Voucher, Campaign
  Pricing, Pengaturan, Performa Toko, Campaign Ads (Aktif/Nonaktif + jumlah),
  Boost Center (Kode/Otorisasi/…), Kuadran (Kuadran/Funnel/Tren/Prioritas),
  AI Insight. Filter marketplace Performa Toko → `SegmentedControl` kecil.
  Segmen status Performa Video sengaja tetap `Pill` (warnanya bermakna).
- **Performa Toko**: pemilih periode ("SEMUA PERIODE · Lifetime") + Import →
  kanan atas via `HeaderSlot`; status data ("N file · N baris · …") →
  baris meta. Memuat → skeleton 8 kartu (dulu spinner). Masalah mobile
  baseline (teks terjepit, ruang kosong di atas tab) hilang.
- **KpiCard** di layar < 640px: tile ikon di atas teks, supaya angka di kartu
  2 kolom tidak terpotong.
- **Pengaturan**: kartu `rounded-xl shadow-card`, konten rata kiri sejajar judul.
- **Login** & **Portal/Approval** (`ApproverChrome`): kepala brand sama dengan
  sidebar (tile gelap + petir biru + SELLEROS / Seller Operating System).
  Login tidak di-screenshot (perlu keluar dari akun); dicek lewat kode & lint.
- **Modal** (`components/Modal.jsx`): judul tebal, tombol tutup persegi
  ber-hover, `role="dialog"`, bayangan `shadow-pop`.

### Belum (di luar cakupan / Tahap 5)
- Isi modal dan drawer GMV Max (Experiment, Change Impact, Product Detail)
  belum ditata ulang — hanya ikut header tabel global.
- Format angka tabel belum diringkas (masih penuh "Rp 4.814.927"); sebagian
  kolom tabel masih `font-mono` eksplisit (mis. Creator).
- Light mode & a11y menyeluruh, perbandingan before/after semua halaman.

### Verifikasi
- `npx vitest run`: 591 lulus. `npx eslint src`: hanya 2 error lama di
  `AuthContext.jsx`. Build + `check-tailwind-opacity.mjs`: 237/237.
- Dicek manual (dark, desktop): Performa Toko (memuat + data), Kuadran, Produk,
  Campaign Pricing, Pengaturan, Portal; mobile 375px: Performa Toko; light:
  Produk.

## 5f. Tahap 5 — QA (2026-12-02)

**Perbandingan before/after semua halaman:** [compare.html](compare.html)
(buka lokal, mis. `python3 -m http.server -d docs/redesign-pikat` →
`/compare.html`). Screenshot "sesudah" bernomor sama dengan baseline ada di
`after/NN-*.jpg|png` (18 dari 19; Login belum — perlu keluar dari akun).

### Mode terang — diperbaiki
- **±760 teks aksen pucat** (`text-red-400`, `text-amber-300`, `text-blue-300`,
  …) dipetakan ke nada -600/-700 saat `html.light` (`index.css`), meniru cara
  Pikat memetakan ulang kelas untuk dark. Tanpa ini kontrasnya < 3:1 di putih.
- **10 grafik Performa Toko**: tooltip `#1a1a1a` & grid `#ffffff10` (gelap
  saja) → `utils/chartTheme.js` (`CHART_TOOLTIP` memakai token tema,
  `CHART_GRID`/`CHART_AXIS` abu netral).
- **13 badge abu** (`bg-gray-600/20 text-gray-400`) → `tone-muted`
  (utils kuadran, campaign, metrik, Trend/Funnel/Priority, Portal, Approval).
  Satu tes (`campaignUrgency.test.js`) diperbarui: kelas netral kini `tone-muted`.

### Mobile — diperbaiki
- Campaign Pricing: baris "N campaign terdaftar…" + tombol kini membungkus
  (`flex-wrap`); dulu teks jadi kolom sempit & "Campaign Baru" keluar layar
  (ada sejak sebelum redesign).
- Overview: KPI di dalam kartu GMV/Toko 2 kolom di HP (dulu 1 kolom panjang).
- Bar tab yang meluber: scrollbar tebal (aturan tabel) disembunyikan
  (`.seg-scroll`); tab tetap bisa digeser.

### Aksesibilitas
- Pemindaian DOM (Campaign Pricing, Performa Video — 63 & 126 tombol): **0**
  tombol tanpa nama, **0** gambar tanpa `alt`, **0** input tanpa label.
- Fokus keyboard: garis `2px` biru aksen terlihat (diuji dengan Tab).
- `prefers-reduced-motion`: maskot AI & sorotan Top list berhenti (sudah ada).
- **Temuan terbuka — kontras teks "faint"** (`--c-ink-faint`, label kecil):
  dark `#77777f` di `#1b1b1f` = **3,87:1**; light `#9ca3af` di putih =
  **2,54:1** — keduanya di bawah WCAG AA 4,5:1. Nilai ini **sama dengan Pikat**,
  jadi mengubahnya menyimpang dari keputusan "token persis Pikat".
  **Diputuskan user 2026-12-02: perbaiki dua-duanya.** Dark → `#85858d`
  (4,69:1 surface · 5,03:1 app); light → `#6a707c` (4,97:1 putih · 4,56:1
  `#f4f5f7`; usulan awal `#6f7480` hanya 4,29:1 di latar halaman). Konsekuensi:
  di light, faint hampir sama dengan `muted` (#6b7280).

### Temuan di luar redesign
- **Performa Toko menampilkan layar "Upload sekali, dashboard langsung jadi"
  saat pemuatan data gagal/timeout** (terlihat 2026-12-02 ±17:10 setelah ±80
  dtk memuat), seolah belum ada data. `loadStore()` menelan galat dan
  mengembalikan dataset kosong. Ini lanjutan dari insiden timeout Supabase
  (`57014`) yang diselidiki sesi terpisah; sebaiknya tampilkan pesan galat +
  tombol coba lagi alih-alih empty state.

### Verifikasi (setara CI `validate.yml`)
- Worker tests `node --test src/gmvmax/**/*.test.mjs`: 474 lulus.
- `npm test` (vitest): 591 lulus.
- `npx eslint src/gmvmax`: bersih. (`eslint src` penuh: hanya 2 error lama di
  `AuthContext.jsx`, sama dengan baseline; CI memang tidak meng-gate ini.)
- `npm run build` + `scripts/gmvmax-vps-build.sh`: sukses, bundle shadow ada.
- Secret-pattern scan (termasuk `docs/`): bersih.
- `check-tailwind-opacity.mjs`: 236/236.
- Tidak dijalankan lokal: `supabase/tests/run-proof.sh` (butuh Postgres sekali
  pakai; redesign tidak menyentuh migrasi).

## 6. Aturan pengerjaan

- Nama kelas lama (`.glass-card`, `.glass-panel`, `.glass-modal`, `.app-glow`) dipertahankan.
- Satu tahap = satu PR/merge, dideploy terpisah; screenshot "sesudah" disimpan di `after/` dengan nomor yang sama.
- Setiap tahap lolos `npm test`, `npm run lint`, `node scripts/check-tailwind-opacity.mjs`.

## 7. Rencana rilis

Konteks: produksi = Vercel dari `main`; perubahan masuk lewat Pull Request
(CI `validate.yml` jalan di PR ke `main`). Branch ini = 7 commit berurutan
(Tahap 0 → 5) yang saling bergantung, jadi dirilis sebagai **satu PR**, dengan
pengecekan bertahap di preview sebelum merge:

1. Push `redesign/pikat-look` → buka PR ke `main` (deskripsi: ringkasan tahap +
   temuan terbuka; `compare.html` & screenshot TIDAK dilampirkan — repo publik).
2. Tunggu CI hijau. Buka **preview deployment** Vercel untuk PR itu.
3. Uji asap di preview (akun nyata, workspace dengan data):
   - Login (belum pernah dicek visual) → Overview → tiap menu sidebar sekali.
   - Pemilih periode GMV Max & Kuadran, Import Data Performa Toko (buka modal saja).
   - Sidebar ciut + flyout, mode terang, satu halaman di HP.
4. Merge → produksi. Pantau 1 hari; rollback = revert merge commit (semua
   perubahan hanya UI, tanpa migrasi/skema/API).

Alternatif bila ingin benar-benar bertahap di produksi: PR terpisah per tahap
(1+2 kerangka → 3 pilot → 4 sisa → 5 QA). Lebih lambat; tiap PR tetap harus
membawa tahap sebelumnya.
