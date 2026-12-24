// Lapisan data GMV Max — Supabase (gmvmax_imports & gmvmax_creatives).
// Tiap upload = 1 SNAPSHOT harian (1 row import + N row creatives, CASCADE).
// Identitas snapshot = (workspace + snapshot_date); re-upload tanggal sama →
// ganti snapshot (perbaikan). Banyak snapshot boleh hidup dalam 1 bulan. RLS
// per pemilik.
import { supabase } from '../lib/supabase'
import { getCurrentWorkspaceId } from '../utils/workspace'
import { contentSignature } from '../utils/contentSignature'
import { bacaUlang } from './supaRetry'

// Semua import di workspace aktif, terbaru dulu (tanpa creatives). HANYA versi
// current: sejak versioning (migrasi 0029) satu (workspace, snapshot_date) bisa
// punya banyak baris (versi lama di-supersede, TIDAK dihapus). Tanpa filter
// is_current, rollup menjumlah creatives dari SEMUA versi → dobel-hitung
// cost/revenue/orders. Partial-unique (ws,date) WHERE is_current menjamin ≤1
// current per tanggal. Baris pra-0029 & jalur writer lama default is_current=true.
export async function listImports() {
  const wsId = getCurrentWorkspaceId()
  if (!wsId) return []
  const data = await bacaUlang(() => supabase
    .from('gmvmax_imports')
    .select('*')
    .eq('workspace_id', wsId)
    .eq('is_current', true)
    .order('snapshot_date', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false }))
  return data || []
}

// Laporan TINGKAT PRODUK (gmvmax_product_daily, migrasi 0061) untuk sekumpulan
// import — angka per (campaign × produk) langsung dari TikTok, bukan alokasi.
// Import lama (sebelum 0061) tak punya baris → pemanggil jatuh ke alokasi card.
// Bila tabelnya belum ada di DB (migrasi belum dijalankan) → [] tanpa galat.
export async function loadProductDaily(importIds = []) {
  if (!importIds.length) return []
  const out = []
  for (let i = 0; i < importIds.length; i += 40) {
    const ids = importIds.slice(i, i + 40)
    let from = 0
    for (;;) {
      const awal = from
      let data
      try {
        data = await bacaUlang(() => supabase
          .from('gmvmax_product_daily')
          .select('import_id, campaign_id, campaign_name, product_id, cost, gross_revenue, orders, roi')
          .in('import_id', ids)
          .order('id', { ascending: true })
          .range(awal, awal + PAGE - 1))
      } catch (error) {
        if (/gmvmax_product_daily/.test(error.message || '') || error.code === '42P01' || error.code === 'PGRST205') return []
        throw error
      }
      for (const r of data || []) {
        out.push({
          importId: r.import_id, campaignId: r.campaign_id, campaignName: r.campaign_name, productId: r.product_id,
          cost: num(r.cost), grossRevenue: num(r.gross_revenue), orders: num(r.orders), roi: num(r.roi),
        })
      }
      if (!data || data.length < PAGE) break
      from += PAGE
    }
  }
  return out
}

// Ambil baris creatives untuk sekumpulan import (atau semua import workspace).
// Setiap baris ditandai period/periodName dari import-nya (dipakai rollup).
// Kolom yang benar-benar dipakai rowToCreative — HINDARI select('*') (ikut
// menarik raw_data & kolom tak terpakai). Slim → payload lebih kecil.
const CREATIVE_COLS =
  'id, import_id, video_id, campaign_name, campaign_id, product_id, creative_type, ' +
  'video_title, tiktok_account, time_posted, status, auth_type, cost, sku_orders, ' +
  'cost_per_order, gross_revenue, roas, impressions, clicks, ctr, cvr, hook_tag, ' +
  // Rasio tonton 2s..100% — WAJIB ikut: fromDb memetakannya ke vr2s..vr100 dan
  // rollup lifetime.funnel bergantung padanya (Performa Video, matriks Campaign
  // Ads, modal produk). Sempat tertinggal dari daftar ini → semua tampil "—".
  'vr_2s, vr_6s, vr_25, vr_50, vr_75, vr_100'
const PAGE = 1000
const CONCURRENCY = 8 // permintaan paralel maksimum ke Supabase

// Metadata import untuk sekumpulan id (APA ADANYA — TANPA filter is_current).
// Dipakai saat pemanggil sudah menentukan id target (mis. neededIds dari context).
// Menyaring id-eksplisit lewat listImports (yang kini filter is_current) BERBAHAYA:
// bila versi current berubah di belakang halaman terbuka (mis. commit harian bikin
// v2), id lama (v1) yang masih dipegang halaman hilang dari daftar → creatives
// kosong → dashboard blank walau data ada. Resolusi by-id lolos dari masalah itu.
async function importsByIds(ids) {
  const wsId = getCurrentWorkspaceId()
  if (!wsId || !ids?.length) return []
  const out = []
  for (let i = 0; i < ids.length; i += 100) {
    const data = await bacaUlang(() => supabase
      .from('gmvmax_imports').select('*')
      .eq('workspace_id', wsId).in('id', ids.slice(i, i + 100)))
    out.push(...(data || []))
  }
  return out
}

export async function loadCreatives(importIds = null) {
  const targets = importIds ? await importsByIds(importIds) : await listImports()
  if (targets.length === 0) return []

  // Ambil creatives PER IMPORT, PARALEL (konkuren terbatas) — jauh lebih cepat
  // dari sekuensial. Tiap import di-paginasi defensif (PostgREST cap ~1000
  // baris/permintaan) agar hari ber-creative >1000 tak terpotong diam-diam.
  async function fetchOne(imp) {
    const out = []
    for (let from = 0; ; from += PAGE) {
      const data = await bacaUlang(() => supabase
        .from('gmvmax_creatives')
        .select(CREATIVE_COLS)
        .eq('import_id', imp.id)
        .order('id', { ascending: true })
        .range(from, from + PAGE - 1))
      for (const r of data || []) out.push(rowToCreative(r, imp))
      if (!data || data.length < PAGE) break
    }
    return out
  }

  const all = []
  for (let i = 0; i < targets.length; i += CONCURRENCY) {
    const batch = await Promise.all(targets.slice(i, i + CONCURRENCY).map(fetchOne))
    for (const rows of batch) all.push(...rows)
  }
  return all
}

// Baris creatives lintas banyak import DENGAN saringan tambahan (`filter`
// menerima builder query dan mengembalikannya), UTUH melewati batas PostgREST
// ~1000 baris/permintaan. Dua jalur, dipilih pemanggil menurut lebar sasaran:
//
// fetchCreativesPerImport — SATU import per query, dipaginasi, konkuren
// terbatas (pola loadCreatives). Untuk sasaran lebar (campaign, produk): satu
// campaign bisa ribuan baris per 25 import. JANGAN diganti
// `.in('import_id', banyak).order('id').range()` — Postgres lalu menyusuri
// indeks id seisi tabel sambil menyaring: terukur lambat lalu HTTP 500 di
// produksi (5 Okt 2026).
async function fetchCreativesPerImport(importIds, cols, filter) {
  async function fetchOne(importId) {
    const out = []
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await filter(
        supabase.from('gmvmax_creatives').select(cols).eq('import_id', importId)
      ).order('id', { ascending: true }).range(from, from + PAGE - 1)
      if (error) throw error
      if (data) out.push(...data)
      if (!data || data.length < PAGE) break
    }
    return out
  }

  const all = []
  for (let i = 0; i < importIds.length; i += CONCURRENCY) {
    const batch = await Promise.all(importIds.slice(i, i + CONCURRENCY).map(fetchOne))
    for (const rows of batch) for (const r of rows) all.push(r)
  }
  return all
}

// fetchCreativesChunked — untuk sasaran yang BIASANYA sempit (video; satu
// produk di modal produk): 25 import per permintaan, tanpa order/range (jadi
// tak kena jebakan di atas), hemat ~25× jumlah permintaan. Jawaban yang penuh
// satu halaman berarti MUNGKIN terpotong → chunk itu diambil ulang per import,
// sehingga daftar video yang panjang / produk yang ramai pun tetap utuh.
const IMPORT_CHUNK = 25
async function fetchCreativesChunked(importIds, cols, filter) {
  const all = []
  for (let i = 0; i < importIds.length; i += IMPORT_CHUNK) {
    const chunk = importIds.slice(i, i + IMPORT_CHUNK)
    const { data, error } = await filter(
      supabase.from('gmvmax_creatives').select(cols).in('import_id', chunk)
    ).limit(PAGE)
    if (error) throw error
    const rows = data && data.length >= PAGE
      ? await fetchCreativesPerImport(chunk, cols, filter)
      : data || []
    // Bukan push(...rows): hasil jalur per-import bisa puluhan ribu baris.
    for (const r of rows) all.push(r)
  }
  return all
}

// Tiga pembaca per PRODUK di bawah (riwayat excluded, video kode, set video)
// menyapu SEMUA snapshot untuk produk yang sedang dibuka di modal produk. Semua
// lewat fetchCreativesChunked: kebanyakan produk sepi → tetap satu permintaan
// per 25 import; produk ramai (>1000 baris per 25 import, ±40 baris/hari)
// otomatis diambil ulang per import alih-alih terpotong DIAM-DIAM — modal
// menelan galat jadi daftar kosong, jadi video/hari yang hilang tak terlihat.

// Riwayat LENGKAP video yang PERNAH di-exclude untuk satu produk, LINTAS SEMUA
// snapshot (bukan hanya window aktif). Read-only, di-scope product_id → ringan.
// Balik: [{ videoId, title, account, campaign, first, last, dayCount }] urut
// exclude terakhir terbaru dulu. first/last = tanggal snapshot pertama/terakhir
// video itu terlihat berstatus excluded.
export async function loadExcludedHistory(productId) {
  if (!productId) return []
  const imports = await listImports()
  if (imports.length === 0) return []
  const dateById = Object.fromEntries(imports.map(i => [i.id, i.snapshot_date || null]))

  const rows = await fetchCreativesChunked(
    imports.map(i => i.id),
    'video_id, video_title, tiktok_account, campaign_name, status, import_id',
    q => q.eq('product_id', productId).or('status.ilike.%exclud%,status.ilike.%dikecualikan%'),
  )
  const byVid = new Map()
  for (const r of rows) {
    if (!r.video_id) continue
    const d = dateById[r.import_id] || null
    let e = byVid.get(r.video_id)
    if (!e) {
      e = { videoId: r.video_id, title: r.video_title || '', account: r.tiktok_account || null,
            campaign: r.campaign_name || '', first: d, last: d, days: new Set() }
      byVid.set(r.video_id, e)
    }
    if (d) { if (!e.first || d < e.first) e.first = d; if (!e.last || d > e.last) e.last = d; e.days.add(d) }
    if (!e.campaign && r.campaign_name) e.campaign = r.campaign_name
    if (!e.title && r.video_title) e.title = r.video_title
    if (!e.account && r.tiktok_account) e.account = r.tiktok_account
  }
  return [...byVid.values()]
    .map(({ days, ...e }) => ({ ...e, dayCount: days.size }))
    .sort((a, b) => ((a.last || '') < (b.last || '') ? 1 : -1))
}

// Video yang PERNAH ber-authorization_type "AUTH_CODE" (= "video code"/boosted
// pakai kode menurut TikTok) untuk satu produk, lintas semua snapshot. Sinyal
// deteksi boost objektif (bukan pipeline manual). Read-only, scope product_id.
// Balik: Map<videoId, { videoId, title, account, campaign, first, last }>.
export async function loadCodeVideos(productId) {
  if (!productId) return new Map()
  const imports = await listImports()
  if (imports.length === 0) return new Map()
  const dateById = Object.fromEntries(imports.map(i => [i.id, i.snapshot_date || null]))

  const rows = await fetchCreativesChunked(
    imports.map(i => i.id),
    'video_id, video_title, tiktok_account, campaign_name, import_id',
    q => q.eq('product_id', productId).eq('auth_type', 'AUTH_CODE'),
  )
  const byVid = new Map()
  for (const r of rows) {
    if (!r.video_id) continue
    const d = dateById[r.import_id] || null
    let e = byVid.get(r.video_id)
    if (!e) {
      e = { videoId: r.video_id, title: r.video_title || '', account: r.tiktok_account || null,
            campaign: r.campaign_name || '', first: d, last: d }
      byVid.set(r.video_id, e)
    }
    if (d) { if (!e.first || d < e.first) e.first = d; if (!e.last || d > e.last) e.last = d }
    if (!e.campaign && r.campaign_name) e.campaign = r.campaign_name
  }
  return byVid
}

// Set video_id yang PERNAH muncul untuk satu produk, lintas semua snapshot.
// Dipakai memetakan record boost (tak simpan product_id) ke produk agar tab
// Boosted/Kode-masuk pakai data keseluruhan (bukan window aktif). Read-only.
export async function loadProductVideoIds(productId) {
  if (!productId) return new Set()
  const imports = await listImports()
  if (imports.length === 0) return new Set()

  const rows = await fetchCreativesChunked(
    imports.map(i => i.id), 'video_id', q => q.eq('product_id', productId))
  const set = new Set()
  for (const r of rows) if (r.video_id) set.add(r.video_id)
  return set
}

// Metrik HARIAN per video (cost/revenue/orders per snapshot_date) untuk
// sekumpulan videoId, lintas semua snapshot. Read-only, di-scope video_id →
// ringan; daftar video yang panjang (>1000 baris per 25 import) otomatis jatuh
// ke jalur per-import. Dipakai menghitung "performa sejak di-boost". Balik:
// Map<videoId, [{ date, cost, revenue, orders }]> (belum terurut).
export async function loadVideosDaily(videoIds) {
  const ids = [...new Set((videoIds || []).filter(Boolean))]
  if (ids.length === 0) return new Map()
  const imports = (await listImports()).filter(i => i.snapshot_date)
  if (imports.length === 0) return new Map()
  const dateById = Object.fromEntries(imports.map(i => [i.id, i.snapshot_date]))

  const rows = await fetchCreativesChunked(
    imports.map(i => i.id),
    'video_id, cost, gross_revenue, sku_orders, import_id',
    q => q.in('video_id', ids),
  )
  const out = new Map(ids.map(v => [v, []]))
  for (const r of rows) {
    const d = dateById[r.import_id]
    if (!d || !out.has(r.video_id)) continue
    out.get(r.video_id).push({
      date: d, cost: num(r.cost) || 0, revenue: num(r.gross_revenue) || 0, orders: num(r.sku_orders) || 0,
    })
  }
  return out
}

// Angka + status tayang HARIAN untuk sekumpulan video dalam satu rentang tanggal
// — satu bacaan untuk semua eksperimen video di daftar: label "Antre → Tayang"
// dan pola boost (keadaan sebelum boost → hasil 7 hari).
// Balik: { byVideo: Map<videoId, Map<tanggal, { cost, revenue, orders,
// impressions, clicks, statuses: [{ campaignId, status }] }>>, dates: Set<tanggal
// yang datanya masuk> }. Satu video di beberapa campaign pada hari yang sama →
// angkanya dijumlah. Dipaginasi (PostgREST memotong di ~1000 baris tanpa galat).
export async function loadVideoDailyProfile(videoIds, { from = null, to = null } = {}) {
  const ids = [...new Set((videoIds || []).filter(Boolean).map(String))]
  const byVideo = new Map(ids.map(v => [v, new Map()]))
  const dates = new Set()
  if (ids.length === 0) return { byVideo, dates }
  // Potret unggahan berkas multi-hari (angka gabungan N hari) dilewati: kalau
  // ikut, "7 hari sebelum" memuat belanja di luar jendelanya. Harinya dianggap
  // tak berdata, seperti di jendela detail.
  const imports = (await listImports()).filter(i => i.snapshot_date && (!from || i.snapshot_date >= from) && (!to || i.snapshot_date <= to)
    && !(i.start_date && i.end_date && i.start_date < i.end_date))
  for (const i of imports) dates.add(i.snapshot_date)
  if (imports.length === 0) return { byVideo, dates }
  const dateById = Object.fromEntries(imports.map(i => [i.id, i.snapshot_date]))
  const impIds = imports.map(i => i.id)
  for (let i = 0; i < impIds.length; i += 25) {
    const chunk = impIds.slice(i, i + 25)
    for (let f = 0; ; f += PAGE) {
      const { data, error } = await supabase
        .from('gmvmax_creatives')
        .select('import_id, video_id, campaign_id, status, cost, gross_revenue, sku_orders, impressions, clicks')
        .in('import_id', chunk)
        .in('video_id', ids)
        .order('id', { ascending: true })
        .range(f, f + PAGE - 1)
      if (error) throw error
      for (const r of data || []) {
        const d = dateById[r.import_id], m = byVideo.get(String(r.video_id))
        if (!d || !m) continue
        const a = m.get(d) || { cost: 0, revenue: 0, orders: 0, impressions: 0, clicks: 0, statuses: [] }
        a.cost += num(r.cost) || 0; a.revenue += num(r.gross_revenue) || 0; a.orders += num(r.sku_orders) || 0
        a.impressions += num(r.impressions) || 0; a.clicks += num(r.clicks) || 0
        if (r.status) a.statuses.push({ campaignId: r.campaign_id ?? null, status: normalizeStatus(r.status) })
        m.set(d, a)
      }
      if (!data || data.length < PAGE) break
    }
  }
  return { byVideo, dates }
}

// Deret harian untuk SATU sasaran eksperimen (video / produk / campaign) lintas
// semua snapshot current — dipakai drawer detail eksperimen. Prioritas sasaran:
// video > produk > campaign. Satu video bisa muncul di >1 campaign pada hari yang
// sama → baris per tanggal diagregasi dengan aturan rasio: cost/revenue/orders/
// impresi/klik dijumlah; ROI = Σomzet/Σbiaya, CTR = Σklik/Σimpresi, CVR =
// Σorder/Σklik (BUKAN rata-rata rasio harian); retensi vr_* = rata-rata
// tertimbang impresi. Semua rasio dalam fraksi 0–1 (apa adanya dari export).
//
// Sasaran campaign/produk bisa ribuan baris per 25 import → diambil per import
// (lihat fetchCreativesPerImport); tanpa itu deret terpotong DIAM-DIAM di 1000
// baris dan sebagian besar hari hilang. `from` (YYYY-MM-DD, opsional) melewati
// snapshot yang lebih tua — pemanggil yang hanya butuh deret sejak baseline
// sebaiknya mengisinya agar tak menarik seluruh riwayat.
const VR_KEYS = ['vr_2s', 'vr_6s', 'vr_25', 'vr_50', 'vr_75', 'vr_100']
const EXPERIMENT_DAILY_COLS =
  'import_id, campaign_id, status, cost, gross_revenue, sku_orders, impressions, clicks, vr_2s, vr_6s, vr_25, vr_50, vr_75, vr_100'
export async function loadExperimentDaily({ videoId, productId, campaignId, from = null }) {
  const target = videoId ? ['video_id', videoId]
    : productId ? ['product_id', productId]
      : campaignId ? ['campaign_id', campaignId] : null
  if (!target) return []
  const imports = (await listImports()).filter(i => i.snapshot_date && (!from || i.snapshot_date >= from))
  if (imports.length === 0) return []
  const dateById = Object.fromEntries(imports.map(i => [i.id, i.snapshot_date]))
  const impIds = imports.map(i => i.id)

  const filter = q => q.eq(target[0], target[1])
  const rows = target[0] === 'video_id'
    ? await fetchCreativesChunked(impIds, EXPERIMENT_DAILY_COLS, filter)
    : await fetchCreativesPerImport(impIds, EXPERIMENT_DAILY_COLS, filter)

  const byDate = new Map()
  for (const r of rows) {
    const d = dateById[r.import_id]
    if (!d) continue
    const a = byDate.get(d) || {
      date: d, cost: 0, revenue: 0, orders: 0, impressions: 0, clicks: 0,
      vrW: [0, 0, 0, 0, 0, 0], statuses: [],
    }
    // Status tayang hanya bermakna untuk sasaran VIDEO (satu baris = satu
    // video di satu campaign); produk/campaign memuat banyak video.
    if (videoId && r.status) a.statuses.push({ campaignId: r.campaign_id ?? null, status: normalizeStatus(r.status) })
    const imp = num(r.impressions) || 0
    a.cost += num(r.cost) || 0
    a.revenue += num(r.gross_revenue) || 0
    a.orders += num(r.sku_orders) || 0
    a.impressions += imp
    a.clicks += num(r.clicks) || 0
    if (imp > 0) VR_KEYS.forEach((k, j) => { const v = num(r[k]); if (v != null) a.vrW[j] += v * imp })
    byDate.set(d, a)
  }
  return [...byDate.values()]
    .sort((x, y) => (x.date < y.date ? -1 : 1))
    .map(a => ({
      date: a.date, cost: a.cost, revenue: a.revenue, orders: a.orders,
      impressions: a.impressions, clicks: a.clicks, statuses: a.statuses,
      roi: a.cost > 0 ? a.revenue / a.cost : null,
      ctr: a.impressions > 0 ? a.clicks / a.impressions : null,
      cvr: a.clicks > 0 ? a.orders / a.clicks : null,
      // Kolom vr_* tersimpan sebagai PERSEN (0–100) apa adanya dari TikTok.
      // Dikembalikan sebagai FRAKSI 0–1 agar seragam dengan ctr/cvr di atas —
      // drawer eksperimen memformat semuanya lewat fmtPct (×100).
      vr: a.impressions > 0 ? a.vrW.map(w => w / a.impressions / 100) : null,
    }))
}

// Identitas sasaran eksperimen — judul video, akun TikTok, nama campaign,
// product_id — dari baris creatives TERBARU yang memuat sasaran itu (snapshot
// baru dulu; berhenti begitu ketemu). Video bisa ikut >1 campaign → campaignNames
// dikumpulkan distinct. Ringan: maks beberapa chunk kecil, limit per query.
export async function loadExperimentIdentity({ videoId, productId, campaignId }) {
  const target = videoId ? ['video_id', videoId]
    : productId ? ['product_id', productId]
      : campaignId ? ['campaign_id', campaignId] : null
  if (!target) return null
  const imports = await listImports() // sudah urut snapshot_date desc
  const impIds = imports.map(i => i.id)
  for (let i = 0; i < impIds.length; i += 10) {
    const { data, error } = await supabase
      .from('gmvmax_creatives')
      .select('video_id, video_title, tiktok_account, campaign_id, campaign_name, product_id')
      .in('import_id', impIds.slice(i, i + 10))
      .eq(target[0], target[1])
      .limit(30)
    if (error) throw error
    if (data && data.length) {
      const first = data.find(r => r.video_title || r.tiktok_account) || data[0]
      const campaignNames = [...new Set(data.map(r => r.campaign_name).filter(Boolean))]
      const productIds = [...new Set(data.map(r => r.product_id).filter(Boolean))]
      return {
        videoTitle: first.video_title || null,
        tiktokAccount: first.tiktok_account || null,
        campaignNames,
        productIds,
      }
    }
  }
  return null
}

// Simpan hasil parser. parsed = { meta, rows } dari parseGmvMaxFile.
//
// ATOMIK sejak migrasi 0049: satu panggilan RPC gmvmax_upload_snapshot →
// validasi, supersede versi lama, insert versi baru, catat lineage, semuanya
// dalam SATU transaksi. Kalau gagal di tengah, seluruhnya di-rollback dan
// snapshot lama tetap utuh. (Pola lama delete-lalu-insert tanpa transaksi bisa
// MENGHILANGKAN snapshot hari itu bila insert gagal setelah delete.)
//
// Konten identik dengan versi current → RPC mengembalikan noop:true dan TIDAK
// membuat versi baru, jadi unggah ulang file yang sama tidak mengotori riwayat.
export async function saveImport(parsed, settings = null) {
  const wsId = getCurrentWorkspaceId()
  if (!wsId) throw new Error('Workspace tidak aktif.')
  const { meta, rows } = parsed
  const name = meta.name || meta.filename || 'Import'
  const snapshotDate = meta.snapshotDate || meta.endDate || null

  // Identitas snapshot = (workspace, snapshot_date). Tanpa tanggal, versioning
  // tak punya kunci (NULL tak pernah bertabrakan di unique index → tiap unggah
  // jadi baris baru, tren dobel). Lebih baik tolak dengan jelas di sini.
  if (!snapshotDate) {
    throw new Error(
      'Tanggal snapshot tidak terbaca dari nama file. Pastikan nama file memuat tanggal (contoh: "GMV Max 2026-08-28.xlsx").'
    )
  }

  const importPayload = {
    name,
    period_month: meta.periodMonth,
    start_date: meta.startDate,
    end_date: meta.endDate,
    currency: meta.currency || 'IDR',
    source_filename: meta.filename,
    totals: meta.totals ?? null,
    settings,
  }
  const creatives = rows.map(r => creativeToRow(null, r))
  const signature = await contentSignature({
    workspaceId: wsId, date: snapshotDate, rows, totals: meta.totals || {},
  })

  const { data, error } = await supabase.rpc('gmvmax_upload_snapshot', {
    p_workspace_id: wsId,
    p_snapshot_date: snapshotDate,
    p_content_signature: signature,
    p_import: importPayload,
    p_creatives: creatives,
    // File kosong TIDAK boleh menghapus snapshot lama — RPC menolaknya.
    p_allow_empty: false,
  })
  if (error) throw new Error(translateUploadError(error.message))
  return data?.import_id ?? null
}

// Pesan RPC (kode teknis) → Bahasa Indonesia yang bisa ditindaklanjuti.
function translateUploadError(msg) {
  const m = String(msg || '')
  if (m.includes('GMVMAX_EMPTY_PAYLOAD_NOT_ALLOWED')) {
    return 'File tidak berisi satu baris pun. Snapshot lama dipertahankan (tidak ditimpa).'
  }
  if (m.includes('GMVMAX_FORBIDDEN_WORKSPACE')) return 'Workspace ini bukan milik akunmu.'
  if (m.includes('GMVMAX_NOT_AUTHENTICATED')) return 'Sesi berakhir. Silakan masuk lagi.'
  if (m.includes('GMVMAX_INVALID_CREATIVE_ROW')) {
    return 'Ada baris tanpa Campaign ID di file ini. Periksa hasil ekspor lalu unggah ulang.'
  }
  if (m.includes('Could not find the function')) {
    return 'Migrasi 0049 belum diterapkan di database (fungsi gmvmax_upload_snapshot belum ada).'
  }
  return m || 'Gagal menyimpan import.'
}

export async function deleteImport(id) {
  const { error } = await supabase.from('gmvmax_imports').delete().eq('id', id)
  if (error) throw error
}

// Retensi storage: untuk bulan yang SUDAH LEWAT (lebih tua dari bulan snapshot
// terbaru), sisakan hanya 1 snapshot final per bulan & hapus harian-nya. Bulan
// berjalan (paling baru) dibiarkan utuh agar delta harian & tren tetap jalan.
// creatives ikut terhapus via CASCADE. Aman dipanggil berulang (idempoten).
const monthOf = i => (i.period_month || i.snapshot_date || '').slice(0, 7)

export async function pruneOldSnapshots() {
  const imps = await listImports() // urut snapshot_date desc
  if (imps.length < 2) return { deleted: 0 }
  const latestMonth = monthOf(imps[0])
  const byMonth = new Map()
  for (const i of imps) {
    const m = monthOf(i)
    if (!m || m === latestMonth) continue // jaga bulan berjalan (terbaru)
    if (!byMonth.has(m)) byMonth.set(m, [])
    byMonth.get(m).push(i)               // per bulan, sudah urut terbaru dulu
  }
  const toDelete = []
  for (const list of byMonth.values()) list.slice(1).forEach(i => toDelete.push(i.id))
  if (!toDelete.length) return { deleted: 0 }
  const { error } = await supabase.from('gmvmax_imports').delete().in('id', toDelete)
  if (error) throw error
  return { deleted: toDelete.length }
}

// ─── map row ⇆ objek creative (bentuk parser) ────────────────────────────────
function creativeToRow(importId, r) {
  return {
    import_id: importId,
    video_id: r.videoId,
    campaign_name: r.campaignName,
    campaign_id: r.campaignId,
    product_id: r.productId,
    creative_type: r.creativeType,
    video_title: r.videoTitle,
    tiktok_account: r.tiktokAccount,
    time_posted: r.timePosted,
    status: r.status,
    auth_type: r.authType,
    cost: r.cost, sku_orders: r.skuOrders, cost_per_order: r.costPerOrder,
    gross_revenue: r.grossRevenue, roas: r.roas,
    impressions: r.impressions, clicks: r.clicks, ctr: r.ctr, cvr: r.cvr,
    vr_2s: r.vr2s, vr_6s: r.vr6s, vr_25: r.vr25, vr_50: r.vr50, vr_75: r.vr75, vr_100: r.vr100,
    hook_tag: r.hookTag,
    // raw_data sengaja TIDAK disimpan — duplikasi kolom terstruktur & tak pernah
    // dibaca balik; membuangnya memangkas ukuran baris ~separuh (hemat storage).
    raw_data: null,
  }
}

// Normalisasi status pengiriman ke SATU bahasa (Inggris) — file import bisa
// campur ID/EN. Peta varian Indonesia + typo → kanonik Inggris; nilai tak
// dikenal di-uppercase apa adanya. normDeliveryStatus tetap jalan (case-insensitive).
const STATUS_EN = {
  'ditayangkan': 'DELIVERING', 'delivering': 'DELIVERING',
  'dalam antrean': 'IN_QUEUE', 'antrean': 'IN_QUEUE', 'in_queue': 'IN_QUEUE', 'in queue': 'IN_QUEUE',
  'mempelajari': 'LEARNING', 'learning': 'LEARNING',
  'perlu otorisasi': 'AUTHORIZATION_NEEDED', 'authorization_needed': 'AUTHORIZATION_NEEDED', 'authorization needed': 'AUTHORIZATION_NEEDED',
  'tidak aktif': 'NOT_ACTIVE', 'not_active': 'NOT_ACTIVE', 'not active': 'NOT_ACTIVE',
  'tidak ditayangkan': 'NOT_DELIVERING', 'not_delivering': 'NOT_DELIVERING', 'not delivering': 'NOT_DELIVERING', 'not_deliverying': 'NOT_DELIVERING',
  'dikecualikan': 'EXCLUDED', 'excluded': 'EXCLUDED',
  'ditolak': 'REJECTED', 'rejected': 'REJECTED',
  'tidak tersedia': 'UNAVAILABLE', 'unavailable': 'UNAVAILABLE',
}
export function normalizeStatus(raw) {
  if (raw == null || raw === '') return raw
  const k = String(raw).toLowerCase().trim()
  return STATUS_EN[k] || String(raw).toUpperCase()
}

function rowToCreative(row, imp) {
  return {
    videoId: row.video_id,
    campaignName: row.campaign_name,
    campaignId: row.campaign_id,
    productId: row.product_id,
    creativeType: row.creative_type,
    videoTitle: row.video_title,
    tiktokAccount: row.tiktok_account,
    timePosted: row.time_posted,
    status: normalizeStatus(row.status),
    authType: row.auth_type,
    cost: num(row.cost), skuOrders: num(row.sku_orders), costPerOrder: num(row.cost_per_order),
    grossRevenue: num(row.gross_revenue), roas: num(row.roas),
    impressions: num(row.impressions), clicks: num(row.clicks), ctr: num(row.ctr), cvr: num(row.cvr),
    vr2s: num(row.vr_2s), vr6s: num(row.vr_6s), vr25: num(row.vr_25),
    vr50: num(row.vr_50), vr75: num(row.vr_75), vr100: num(row.vr_100),
    hookTag: row.hook_tag,
    hasSpend: num(row.cost) > 0,
    period: imp?.period_month || 'all',
    periodName: imp?.name || 'all',
    // Tanggal snapshot harian sumber baris — dipakai UI, mis. keterangan
    // "Excluded sejak <tgl>" di modal detail produk.
    snapshotDate: imp?.snapshot_date || null,
  }
}

const num = (v) => (v == null ? null : Number(v))
