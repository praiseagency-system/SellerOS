// Next To-do — SATU daftar kerja per tab, urut dari yang paling parah dan
// nilai yang dipertaruhkan. Meniru Next to-do Pikat (src/lib/next-todo.ts &
// todo-actions.ts di praise-affiliate-os), fase 1: tab Iklan (GMV Max) & Campaign.
//
// MURNI: tak menyentuh jaringan/DB. Aturannya TIDAK ditulis ulang di sini —
// to-do hanyalah bentuk lain dari keluaran yang sudah ada:
//   Iklan    ← buildRecommendations() (kartu "Aksi Hari Ini" AI Insight),
//              freshness GmvMaxContext, kotak masuk kode spark Pikat
//   Campaign ← needsRegistration()/registrationUrgent()/decisionUrgency(),
//              campaignActivity() (keputusan client baru), itemCalc() (margin)
//
// KUNCI memuat kondisi pemicunya (mis. ember ROAS & belanja video, tanggal
// keputusan client terakhir). Begitu kondisinya berubah, kunci lama tak
// dihitung lagi: to-do yang ditunda/diselesaikan muncul lagi hanya bila
// keadaannya memang baru, dan to-do yang kondisinya hilang lenyap sendiri.
//
// Tunda/selesai disimpan di todo_states (migrasi 0070) lewat RPC todo_act —
// aturan eskalasinya dijaga di sana; putuskanTunda() di bawah adalah cerminnya
// untuk layar (menampilkan peringatan "tunda ke-3 naik ke Owner").
import { needsRegistration, registrationUrgent, registrationReason } from './campaignRegistration'
import { decisionUrgency } from './campaignUrgency'
import { campaignStatus } from './campaignPeriods'
import { campaignActivity, fmtAgo } from './campaignActivity'
import { activeItems, itemCalc, itemKey, approvalStatusOfItem } from './campaignPricing'
import { scoreProducts, funnelMedians } from './quadrantScoring'
import { recommendFor, PROBLEM_LABEL } from './quadrantRecommend'
import { buildTrendRows, filterTrendRows } from './trendAnalysis'
import { productSummary, productVariations } from './product'
import { productCancelRates } from './storeAnalytics'

const DAY = 86400000

export const SEVERITY = {
  critical: { rank: 0, label: 'Kritis', tone: 'red' },
  warning: { rank: 1, label: 'Perlu perhatian', tone: 'amber' },
  growth: { rank: 2, label: 'Peluang', tone: 'green' },
}

// ── Pilihan hasil & alasan (kode ≤40 huruf kecil/garis bawah — dicek RPC) ────
export const HASIL = [
  { value: 'dikerjakan', label: 'Sudah dikerjakan' },
  { value: 'diteruskan', label: 'Diteruskan ke tim/client' },
  { value: 'tidak_perlu', label: 'Tidak perlu tindakan' },
]
export const ALASAN_TUNDA = [
  { value: 'menunggu_client', label: 'Menunggu client/brand' },
  { value: 'menunggu_kreator', label: 'Menunggu kreator' },
  { value: 'menunggu_data', label: 'Menunggu data terbaru' },
  { value: 'data_tidak_sesuai', label: 'Data tidak sesuai' },
  { value: 'belum_sempat', label: 'Belum sempat' },
]
export const labelHasil = (v) => HASIL.find(h => h.value === v)?.label || v || ''
export const labelAlasan = (v) => ALASAN_TUNDA.find(a => a.value === v)?.label || v || ''

/** Tunda ke-sekian yang menjadi eskalasi ke Owner. */
export const TUNDA_ESKALASI = 3
export const TUNDA_HARI = 7

/**
 * Apa yang terjadi saat seseorang menekan Tunda (cermin RPC todo_act).
 *   snooze    → disembunyikan 7 hari
 *   escalate  → naik ke Owner, tetap tampil
 *   forbidden → sudah naik, hanya Owner yang boleh menunda
 */
export function putuskanTunda(prev, isOwner) {
  if (prev?.escalated_at) return isOwner ? 'snooze' : 'forbidden'
  return !isOwner && (prev?.snooze_count || 0) + 1 >= TUNDA_ESKALASI ? 'escalate' : 'snooze'
}

// ── Format kecil ────────────────────────────────────────────────────────────
const idn = (n) => Math.round(n || 0).toLocaleString('id-ID')
export function rpRingkas(n) {
  const v = Math.abs(n || 0)
  if (v >= 1e6) return `Rp ${(n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`
  if (v >= 1e3) return `Rp ${Math.round(n / 1e3).toLocaleString('id-ID')} rb`
  return `Rp ${idn(n)}`
}
const dayOf = (iso) => (typeof iso === 'string' ? iso.slice(0, 10) : '')
const short = (s, n = 70) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim()
  return t.length > n ? t.slice(0, n - 1) + '…' : t
}

// Sidik pendek (djb2) — supaya kunci yang memuat banyak SKU tetap di bawah
// batas 300 karakter kolom todo_key.
export function sidik(str) {
  let h = 5381
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0
  return h.toString(36)
}

// ── Tab Iklan (GMV Max) ─────────────────────────────────────────────────────
// groups    : keluaran buildRecommendations() — kartu Aksi Hari Ini
// freshness : useGmvMax().freshness ({ date, label, behind, stale }) | null
// pikatOpen : baris pikat_spark_inbox berstatus terbuka (OPEN_STATUSES)
// videos    : rollupVideos (untuk omzet video yang otorisasinya habis)
export function iklanTodos({ groups = [], freshness = null, pikatOpen = [], videos = [] } = {}) {
  const out = []
  const g = Object.fromEntries(groups.map(x => [x.key, x]))
  const items = (k) => g[k]?.items || []

  if (freshness?.stale) {
    out.push({
      key: `iklan:stale:${freshness.date}`, tab: 'iklan', kind: 'stale', severity: 'critical',
      title: 'Data GMV Max tertinggal',
      reason: `Snapshot terakhir ${freshness.label || freshness.date} (${freshness.behind} hari lalu). Sync harian mungkin berhenti — to-do iklan di bawah memakai data lama.`,
      stake: 0, link: { page: 'gmv_input', label: 'Buka Import Data' },
    })
  }

  for (const it of items('WASTEFUL')) {
    const s = it.signature || {}
    out.push({
      key: `iklan:boros:${it.id}:${s.spend_bucket || '-'}:${s.roas_bucket || '-'}`,
      tab: 'iklan', kind: 'boros', severity: 'critical',
      title: `Hentikan video boros: ${short(it.judul, 60)}`,
      reason: `${it.detail}${it.akun ? ` · @${it.akun}` : ''}.`,
      note: it.pending ? 'Sudah diajukan — menunggu persetujuan di 🔔.' : '',
      stake: it.video?.lifetime?.cost || 0, stakeNote: 'cost terbakar',
      videoId: it.id, account: it.akun || null, roas: it.video?.lifetime?.roas ?? null,
      link: { page: 'gmv_insight', label: 'Buka AI Insight' },
    })
  }

  for (const it of items('BOOST_CANDIDATE')) {
    const s = it.signature || {}
    out.push({
      key: `iklan:boost:${it.id}:${s.roas_bucket || '-'}:${s.spend_bucket || '-'}`,
      tab: 'iklan', kind: 'boost', severity: 'growth',
      title: `Naikkan belanja: ${short(it.judul, 60)}`,
      reason: it.alasan || it.detail,
      stake: it.video?.lifetime?.revenue || 0, stakeNote: 'omzet berjalan',
      videoId: it.id, account: it.akun || null, roas: it.video?.lifetime?.roas ?? null,
      link: { page: 'gmv_insight', label: 'Buka AI Insight' },
    })
  }

  // Otorisasi video jempolan habis ≤7 hari — satu to-do per video, SEBELUM habis.
  // Kunci memuat tanggal habisnya: diperpanjang → tanggal bergeser → to-do lama
  // hilang sendiri (dan cek 7 hari menilai "membaik").
  for (const it of items('AUTH_EXPIRING_WINNER')) {
    out.push({
      key: `iklan:renew:${it.id}:${dayOf(it.rawEnd) || '-'}`, tab: 'iklan', kind: 'renew',
      severity: it.daysLeft <= 2 ? 'critical' : 'warning',
      title: `Perpanjang otorisasi: ${short(it.judul, 60)}`,
      reason: `Izin spark habis ${it.daysLeft === 0 ? 'hari ini' : `${it.daysLeft} hari lagi`}${it.akun ? ` · @${it.akun}` : ''}. Video jempolan (${it.video?.lifetime?.roas != null ? `ROAS ${it.video.lifetime.roas.toFixed(1)}×` : 'omzet besar'}) — tanpa perpanjangan, video keluar dari iklan.`,
      stake: it.video?.lifetime?.revenue || 0, stakeNote: 'omzet berjalan',
      videoId: it.id, account: it.akun || null, roas: it.video?.lifetime?.roas ?? null,
      link: { page: 'gmv_boost', label: 'Minta perpanjangan', stage: 'terikat' },
    })
  }

  for (const it of items('AUTH_NEEDED_EARNING')) {
    out.push({
      key: `iklan:izin:${it.id}`, tab: 'iklan', kind: 'izin', severity: 'warning',
      title: `Kejar kode spark: ${short(it.judul, 60)}`,
      reason: `Butuh izin tapi sudah menghasilkan — ${it.detail}${it.akun ? ` · @${it.akun}` : ''}.`,
      stake: it.video?.lifetime?.revenue || 0, stakeNote: 'omzet tanpa iklan',
      videoId: it.id, account: it.akun || null, roas: it.video?.lifetime?.roas ?? null,
      link: { page: 'gmv_boost', label: 'Buka Boost Center', stage: 'kandidat' },
    })
  }

  // Otorisasi kedaluwarsa = pekerjaan BORONGAN (satu daftar outreach untuk
  // semua, lihat ActionCards) → satu to-do. Kunci = kedaluwarsa terbaru, jadi
  // to-do kembali hanya bila ada izin BARU yang habis.
  const expired = items('AUTH_EXPIRED')
  if (expired.length) {
    const rev = new Map(videos.map(v => [String(v.videoId), v.lifetime?.revenue || 0]))
    const latest = expired.map(x => dayOf(x.rawEnd)).filter(Boolean).sort().at(-1) || '-'
    const omzet = expired.reduce((s, x) => s + (rev.get(String(x.id)) || 0), 0)
    out.push({
      key: `iklan:spark-exp:${latest}`, tab: 'iklan', kind: 'spark-exp', severity: 'warning',
      title: `Perbarui ${expired.length} otorisasi spark yang kedaluwarsa`,
      reason: `Video tak bisa diiklankan sampai kreator memberi kode baru. Terbaru habis ${latest}. Daftar outreach bisa disalin di AI Insight.`,
      stake: omzet, stakeNote: 'omzet video terkait',
      link: { page: 'gmv_insight', label: 'Buka AI Insight' },
    })
  }

  for (const it of items('CAMPAIGN_IDLE_BUDGET')) {
    out.push({
      key: `iklan:idle:${it.id}:${Math.round(it.budget || 0)}`, tab: 'iklan', kind: 'idle', severity: 'warning',
      title: `Rapikan budget campaign mati: ${short(it.judul, 60)}`,
      reason: `Campaign ${it.status || 'nonaktif'} tapi budget ${rpRingkas(it.budget)} masih terpasang — mengaburkan rencana belanja.`,
      stake: it.budget || 0, stakeNote: 'budget terpasang',
      link: { page: 'gmv_campaign', label: 'Buka Campaign Ads' },
    })
  }

  if (pikatOpen.length) {
    const newest = pikatOpen.map(r => r.first_seen_at || r.recorded_at || '').sort().at(-1) || '-'
    const n = (st) => pikatOpen.filter(r => r.status === st).length
    const masalah = n('INVALID') + n('MISMATCH') + n('FAILED')
    const parts = [
      n('READY') && `${n('READY')} siap diikat`,
      n('NEW') && `${n('NEW')} belum dipratinjau`,
      masalah && `${masalah} bermasalah`,
    ].filter(Boolean)
    out.push({
      key: `iklan:pikat:${newest}`, tab: 'iklan', kind: 'pikat', severity: 'warning',
      title: `${pikatOpen.length} kode spark dari Pikat menunggu keputusan`,
      reason: `${parts.join(' · ')}. Ikat yang cocok supaya videonya bisa dipakai GMV Max.`,
      stake: 0, link: { page: 'gmv_boost', label: n('READY') ? 'Ajukan yang siap' : 'Buka Boost Center', stage: n('READY') ? 'siap' : 'masuk' },
    })
  }
  return out
}

// ── Tab Campaign ────────────────────────────────────────────────────────────
// campaigns  : listCampaigns()
// productMap : { [id]: produk calc_products } — dasar margin (itemCalc)
// seenAt     : batas "keputusan client baru" (getSeenAt, per device)
// selfEmail  : email kita — keputusan kita sendiri lewat /approve tak dihitung
export function campaignTodos({ campaigns = [], productMap = {}, seenAt = '', selfEmail = '', now = Date.now() } = {}) {
  const out = []
  for (const c of campaigns) {
    if (campaignStatus(c, now).key === 'ended') continue
    const name = short(c.name || 'Campaign', 60)
    const platform = c.platform === 'shopee' ? 'Shopee' : 'TikTok'

    // 1) Sudah di-ACC client, belum didaftarkan → urut deadline.
    if (needsRegistration(c, now)) {
      const u = decisionUrgency(c, now)
      out.push({
        key: `campaign:daftar:${c.id}:${c.registrationDeadline || '-'}`, tab: 'campaign', kind: 'daftar',
        severity: registrationUrgent(c, now) ? 'critical' : 'warning',
        title: `Daftarkan campaign: ${name}`,
        reason: `${platform} · ${registrationReason(c, now)}.`,
        due: Number.isFinite(u.sortKey) && u.sortKey > 0 ? u.sortKey : null, dueLabel: u.label,
        stake: 0, campaignId: c.id,
        link: { page: 'campaign', label: 'Buka Campaign' },
      })
    }

    // 2) Keputusan client baru yang belum dilihat.
    const act = campaignActivity(c, seenAt, selfEmail)
    if (act.count > 0) {
      out.push({
        key: `campaign:keputusan:${c.id}:${act.latest?.at || '-'}`, tab: 'campaign', kind: 'keputusan', severity: 'warning',
        title: `Lihat keputusan client: ${name}`,
        reason: `${act.sentence} · ${fmtAgo(act.latest?.at, now)}.`,
        stake: 0, campaignId: c.id,
        link: { page: 'campaign', label: 'Buka Campaign' },
      })
    }

    // 3) Harga campaign yang membuat margin negatif (varian aktif saja, sama
    //    dengan hitungan "N rugi" di kartu Campaign Pricing).
    const rugi = []
    for (const it of activeItems(c.items)) {
      if (!(+it.price > 0)) continue
      const calc = itemCalc(it, productMap)
      if (!calc || !(calc.marginNoAd < 0)) continue
      rugi.push({ it, loss: -calc.profitNoAd, margin: calc.marginNoAd, approved: approvalStatusOfItem(c.approvals, it) === 'approved' })
    }
    if (rugi.length) {
      const approved = rugi.filter(r => r.approved).length
      const worst = rugi.reduce((a, b) => (b.margin < a.margin ? b : a))
      const running = ['running', 'gap'].includes(campaignStatus(c, now).key)
      out.push({
        key: `campaign:rugi:${c.id}:${sidik(rugi.map(r => `${itemKey(r.it)}@${+r.it.price}`).sort().join('|'))}`,
        tab: 'campaign', kind: 'rugi', severity: approved > 0 || running ? 'critical' : 'warning',
        title: `Harga campaign rugi: ${name}`,
        reason: `${rugi.length} varian bermargin negatif (terburuk ${worst.margin.toFixed(1)}% — ${short(worst.it.name || 'varian', 40)})${approved ? ` · ${approved} sudah disetujui client` : ''}. Naikkan harga campaign atau keluarkan variannya.`,
        stake: rugi.reduce((s, r) => s + r.loss, 0), stakeNote: 'rugi per unit (total varian)',
        campaignId: c.id,
        link: { page: 'campaign', label: 'Buka Campaign' },
      })
    }
  }
  return out
}

// ── Tab Produk/Toko ─────────────────────────────────────────────────────────
// quadrant   : { products (productsWithQuadrant), benchmark, periodValue } — Kuadran Traffic
// trendViews : QuadrantContext.trendViews (tab Tren)
// calcProducts: listProducts() — Kalkulator/Produk (margin per varian)
// store      : loadStore() { lines } | null — Performa Toko (pembatalan)
export const BATAL_MIN_PESANAN = 5      // pesanan batal minimal sebelum dianggap pola
export const BATAL_TINGGI = 10          // % — di atas ini to-do
export const BATAL_KRITIS = 25          // % — di atas ini kritis
const enc = (s) => encodeURIComponent(String(s ?? '')).slice(0, 120)
const monthOfLine = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const pctTxt = (n) => `${(Math.round(n * 10) / 10).toLocaleString('id-ID')}%`

export function produkTodos({ quadrant = null, trendViews = [], calcProducts = [], store = null } = {}) {
  const out = []

  // 1) Kuadran HT·LC (Q3) — saran per tahap funnel dari mesin Prioritas.
  const qp = quadrant?.products || []
  if (qp.length) {
    const medians = funnelMedians(qp)
    for (const sc of scoreProducts(qp, quadrant.benchmark)) {
      const p = sc.product
      if (p.quadrant !== 3 || !sc.confidence?.sufficient) continue
      const rec = recommendFor(p, { medians, confidence: sc.confidence, benchmark: quadrant.benchmark })
      const id = p.canonicalProductId || p.kode_produk
      out.push({
        key: `produk:q3:${enc(id)}:${rec.category}:${quadrant.periodValue || '-'}`,
        tab: 'produk', kind: 'q3', severity: 'warning',
        title: `Perbaiki konversi: ${short(p.shortName || p.nama_produk, 60)}`,
        reason: `HT·LC — ${PROBLEM_LABEL[rec.category] || rec.category}. ${rec.diagnosis} Coba: ${rec.actions.slice(0, 2).join('; ').toLowerCase()}.`,
        stake: sc.opportunity?.potentialGmv || 0, stakeNote: 'potensi GMV',
        link: { page: 'quadrant', label: 'Buka Kuadran' },
      })
    }
  }

  // 2) Produk turun kuadran (tab Tren) — perpindahan karena performa, bukan ambang.
  if (trendViews.length >= 2) {
    for (const r of filterTrendRows(buildTrendRows(trendViews).rows, 'worse')) {
      const drop = Math.max(0, (r.prev?.gmv || 0) - (r.last?.gmv || 0))
      out.push({
        key: `produk:turun:${enc(r.key)}:${r.last?.periodValue || '-'}`,
        tab: 'produk', kind: 'turun', severity: 'warning',
        title: `Produk turun: ${short(r.shortName || r.nama_produk, 60)}`,
        reason: `${r.move.headline} — ${r.move.label}${r.deltaGmvPct != null ? ` · GMV ${r.deltaGmvPct > 0 ? '+' : ''}${Math.round(r.deltaGmvPct)}%` : ''}.`,
        stake: drop, stakeNote: 'GMV hilang vs periode lalu',
        link: { page: 'quadrant', label: 'Buka Kuadran' },
      })
    }
  }

  // 3) Kesehatan produk (Kalkulator): varian rugi dulu, lalu margin tak layak iklan.
  for (const p of calcProducts) {
    const sum = productSummary(p)
    if (!sum.priced) continue
    const vars = productVariations(p).filter(v => v.calc)
    const fp = sidik(vars.map(v => `${v.hpp}@${v.jual}`).join('|'))
    const name = short(p.name || 'Produk', 60)
    if (sum.losing > 0) {
      const rugi = vars.filter(v => v.calc.marginNoAd < 0)
      out.push({
        key: `produk:rugi:${p.id}:${fp}`, tab: 'produk', kind: 'produk-rugi', severity: 'critical',
        title: `Varian rugi: ${name}`,
        reason: `${sum.losing} dari ${sum.priced} varian bermargin negatif (terendah ${pctTxt(sum.marginMin)}). Naikkan harga jual atau tinjau HPP & biaya.`,
        stake: rugi.reduce((s, v) => s + Math.max(0, -v.calc.profitNoAd), 0), stakeNote: 'rugi per unit (total varian)',
        link: { page: 'products', label: 'Buka Produk' },
      })
    } else if (sum.status?.key === 'tidak-layak') {
      out.push({
        key: `produk:tipis:${p.id}:${fp}`, tab: 'produk', kind: 'tipis', severity: 'warning',
        title: `Margin tak layak iklan: ${name}`,
        reason: `Margin rata-rata ${pctTxt(sum.marginAvg)} (< 20%) — terlalu tipis untuk menanggung biaya iklan.`,
        stake: 0, link: { page: 'products', label: 'Buka Produk' },
      })
    }
  }

  // 4) Pembatalan tinggi per produk, bulan terakhir di data toko.
  const lines = store?.lines || []
  if (lines.length) {
    const month = lines.reduce((m, l) => { const k = monthOfLine(l.t); return k > m ? k : m }, '')
    for (const c of productCancelRates(lines, { month })) {
      if (c.cancelled < BATAL_MIN_PESANAN || c.rate < BATAL_TINGGI) continue
      out.push({
        key: `produk:batal:${enc(c.name)}:${month}`, tab: 'produk', kind: 'batal',
        severity: c.rate >= BATAL_KRITIS ? 'critical' : 'warning',
        title: `Pembatalan tinggi: ${short(c.name, 60)}`,
        reason: `${pctTxt(c.rate)} pesanan batal di ${month} (${c.cancelled} dari ${c.cancelled + c.orders}). Periksa stok, estimasi kirim, dan deskripsi varian.`,
        stake: c.lostGmv, stakeNote: 'omzet batal',
        link: { page: 'performance', label: 'Buka Performa Toko' },
      })
    }
  }
  return out
}

// Identitas to-do lintas kondisi (tanpa sidik kondisinya): dipakai cek 7 hari
// untuk bertanya "apakah masalah di benda yang SAMA masih ada?".
const TANPA_ENTITAS = new Set(['stale', 'spark-exp', 'pikat'])
export function entityOf(key) {
  const [tab, kind, ent] = String(key).split(':')
  return TANPA_ENTITAS.has(kind) ? `${tab}:${kind}` : `${tab}:${kind}:${ent ?? ''}`
}

// ── Keadaan tersimpan → daftar aktif ────────────────────────────────────────
// states: baris todo_states { todo_key, status, snoozed_until, escalated_at, … }
// Selesai → disembunyikan selamanya (kuncinya memuat kondisi); Tunda → sampai
// snoozed_until lewat; Naik → tetap tampil dengan keterangan eskalasi.
export function applyStates(todos, states = [], now = Date.now()) {
  const m = new Map(states.map(s => [s.todo_key, s]))
  const out = []
  for (const t of todos) {
    const s = m.get(t.key)
    if (s?.status === 'resolved') continue
    if (s?.status === 'snoozed' && s.snoozed_until && Date.parse(s.snoozed_until) > now) continue
    out.push(s ? {
      ...t,
      snoozeCount: s.snooze_count || 0,
      escalated: s.escalated_at ? { by: s.snoozed_by_name || '', reason: labelAlasan(s.snooze_reason), count: s.snooze_count || 0 } : null,
      cekUlang: s.recheck_note || '',
      state: s,
    } : t)
  }
  return out
}

// Paling parah dulu, lalu yang sudah naik ke Owner, lalu deadline terdekat,
// lalu nilai yang dipertaruhkan.
export function sortTodos(todos) {
  return [...todos].sort((a, b) =>
    SEVERITY[a.severity].rank - SEVERITY[b.severity].rank
    || (b.escalated ? 1 : 0) - (a.escalated ? 1 : 0)
    || (a.due ?? Infinity) - (b.due ?? Infinity)
    || (b.stake || 0) - (a.stake || 0)
    || a.key.localeCompare(b.key))
}

export function countBySeverity(todos) {
  const n = { critical: 0, warning: 0, growth: 0, escalated: 0 }
  for (const t of todos) { n[t.severity]++; if (t.escalated) n.escalated++ }
  return n
}

export function teksEskalasi(e) {
  if (!e) return ''
  return `Ditunda ${e.count}× ${e.by ? `oleh ${e.by} ` : ''}${e.reason ? `(${e.reason}) ` : ''}— naik ke Owner`
}

// Entri Log Optimasi (gmvmax_action_log) untuk to-do iklan yang diselesaikan.
// null untuk to-do campaign — log itu khusus jurnal iklan.
export function actionLogEntry(t, outcome) {
  if (t.tab !== 'iklan') return null
  return {
    videoId: t.videoId || null,
    videoTitle: t.videoId ? t.title.replace(/^[^:]+:\s*/, '') : t.title,
    tiktokAccount: t.account || null,
    actionTag: 'Next To-do',
    body: `${t.title} — ${labelHasil(outcome)}`,
    roas: t.roas ?? null,
  }
}

export const _internal = { DAY }
