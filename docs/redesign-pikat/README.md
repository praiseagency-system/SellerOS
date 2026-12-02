# Perombakan Tampilan SellerOS → Gaya Pikat

> Branch: `redesign/pikat-look` (dari `main` @ `dd88291`).
> Tahap 0 (baseline) diambil **2026-12-02**, satu workspace uji (data nyata), dark mode,
> viewport 1440×900 (desktop) dan 375×812 (mobile).
> Screenshot dari browser pane tersimpan di resolusi 800×500 — cukup untuk
> membandingkan tata letak, bukan untuk cek detail piksel.

Tujuan: SellerOS terlihat satu keluarga dengan **Pikat** (web Affiliate OS,
repo `praise-affiliate-os`). **Logika, data, dan routing tidak diubah** — hanya
kulit dan struktur tampilan.

## Tahapan

| Tahap | Isi | Status |
|---|---|---|
| 0 | Persiapan: branch, baseline screenshot, inventaris, keputusan identitas | ✅ |
| 1 | Fondasi: komponen `ui/` (PageHeader, KpiCard, SectionCard, Badge, Button, SegmentedControl, PeriodPicker) + token radius/bayangan | ⏳ |
| 2 | Kerangka: sidebar ala Pikat, topbar → PageHeader, kontrol kanan atas | ⏳ |
| 3 | Halaman pilot: Overview + GMV Max Dashboard | ⏳ |
| 4 | Sisa halaman per kelompok (4a GMV Max · 4b Marketplace · 4c Pengaturan/Login/Portal/modal) | ⏳ |
| 5 | QA: light mode, mobile, a11y, before/after, test/lint, rilis bertahap | ⏳ |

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

## 5. Aturan pengerjaan

- Nama kelas lama (`.glass-card`, `.glass-panel`, `.glass-modal`, `.app-glow`) dipertahankan.
- Satu tahap = satu PR/merge, dideploy terpisah; screenshot "sesudah" disimpan di `after/` dengan nomor yang sama.
- Setiap tahap lolos `npm test`, `npm run lint`, `node scripts/check-tailwind-opacity.mjs`.
