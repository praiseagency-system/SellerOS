// Draft teks report OTOMATIS berbasis aturan (TANPA AI) — meniru
// src/lib/reports/drafts.ts Pikat. Murni dari snapshot beku: Ringkasan, Hal
// penting, dan Rencana sudah terisi saat report dibuat; tim tinggal menyunting.
// AI ("Isi teks dengan AI") hanya opsi untuk menulis ulang.
//
// Aturan menyebut angka apa adanya dari snapshot. Nilai null (data tidak
// tersedia) tidak pernah dikarang — kalimatnya dilewati atau menyebut data apa
// yang perlu dilengkapi.
import { fmtRp, fmtAngka } from './format'
import { isNum, koma } from './reportFormat'
import { trimText } from './reportSnapshot'

// Ambang aturan (sengaja sederhana & bisa dijelaskan ke brand).
const CANCEL_HIGH = 10        // % pembatalan yang perlu ditangani
const CANCEL_JUMP = 2         // naik ≥ 2 poin vs periode lalu
const TOP1_SHARE = 0.4        // 1 produk ≥ 40% omzet = terkonsentrasi
const DROP_BIG = 0.3          // produk besar turun ≥ 30%
const ADS_RATIO_HIGH = 0.15   // biaya iklan ≥ 15% GMV toko
const MARGIN_COVERAGE_LOW = 0.5

const growth = (cur, prev) => (isNum(cur) && isNum(prev) && prev > 0 ? (cur - prev) / prev : null)
const pctTxt = (g) => `${koma(Math.abs(g) * 100)}%`
const kpi = (s, key) => (s.kpis || []).find(k => k.key === key) || {}
const pnlRow = (s, key) => (s.pnl?.rows || []).find(r => r.key === key) || {}
const bullets = (arr) => arr.map(t => `• ${t}`).join('\n')
const title = (v) => `"${trimText(v.title || `Video ${v.videoId}`, 60)}"`
const acct = (a) => `@${String(a).replace(/^@+/, '')}`

function growthSentence(label, cur, prev, prevLabel) {
  const g = growth(cur, prev)
  if (g === null) return null
  if (Math.abs(g) < 0.005) return `${label} stabil dibanding ${prevLabel} (${fmtRp(prev)}).`
  return `${label} ${g > 0 ? 'naik' : 'turun'} ${pctTxt(g)} dibanding ${prevLabel} (${fmtRp(prev)}).`
}

// ── Bagian iklan (dipakai report toko & iklan) ──────────────────────────────
function adsInsights(a, out, acts) {
  if (!a) return
  const wasted = a.worst.reduce((x, v) => x + (v.cost || 0), 0)
  if (a.worst.length) {
    out.push(`${a.worst.length} video boros menghabiskan ${fmtRp(wasted)} dengan ROAS di bawah ${koma(a.thresholds.roasBad)}x — terbesar ${title(a.worst[0])}.`)
    acts.push(`Tim ads: exclude atau ganti materi ${a.worst.length} video boros (mulai ${title(a.worst[0])}) supaya biaya pindah ke video yang menjual.`)
  }
  if (a.best.length) {
    const b = a.best[0]
    out.push(`Video terbaik ${title(b)} menghasilkan ${fmtRp(b.revenue)}${isNum(b.roas) ? ` dengan ROAS ${koma(b.roas, 1)}x` : ''}.`)
    if (isNum(b.roas) && b.roas >= a.thresholds.roasGood) acts.push(`Tim ads: naikkan budget / boost ${title(b)} dan buat variasi hook serupa.`)
  }
  if (a.winners.length) acts.push(`Tim konten: ajak ${a.winners.slice(0, 2).map(c => acct(c.account)).join(' dan ')} membuat video baru — ROAS mereka di atas ambang bagus.`)
  if (a.losers.length) out.push(`Kreator dengan biaya besar tapi ROAS rendah: ${a.losers.slice(0, 2).map(c => acct(c.account)).join(', ')}.`)
  const binds = (a.actions?.byTag || []).find(x => x.tag === 'SPARK_BIND')?.n || 0
  if (binds) out.push(`${binds} video diikat ke GMV Max lewat Spark Binding (Boost Center) di periode ini.`)
}

// ── Toko (bulanan & periode bebas) ──────────────────────────────────────────
function storeDrafts(s) {
  const per = s.period?.label || '', prevLabel = s.prev?.label || 'periode lalu'
  const gmv = kpi(s, 'gmv'), orders = kpi(s, 'orders'), aov = kpi(s, 'aov'), cancel = kpi(s, 'cancel')
  const parts = []
  if (isNum(gmv.cur) && gmv.cur > 0) {
    parts.push(`Sepanjang ${per}, ${s.brandName || 'toko'} membukukan GMV ${fmtRp(gmv.cur)} dari ${fmtAngka(orders.cur)} pesanan${isNum(aov.cur) ? ` (rata-rata ${fmtRp(aov.cur)} per pesanan)` : ''}.`)
  } else {
    parts.push(`Belum ada pesanan sah di Performa Toko untuk ${per}.`)
  }
  const gs = growthSentence('GMV', gmv.cur, gmv.prev, prevLabel)
  if (gs) parts.push(gs)
  if (isNum(cancel.cur)) parts.push(`Tingkat pembatalan ${koma(cancel.cur)}%.`)
  const profit = pnlRow(s, 'profit')
  if (isNum(profit.cur)) parts.push(`Estimasi laba setelah biaya iklan ${fmtRp(profit.cur)}.`)

  const ins = [], acts = []
  const g = growth(gmv.cur, gmv.prev)
  if (g !== null && Math.abs(g) >= 0.005) ins.push(`Performa ${g > 0 ? 'meningkat' : 'menurun'}: GMV ${g > 0 ? 'naik' : 'turun'} ${pctTxt(g)} dibanding ${prevLabel}.`)
  if (g !== null && g < -0.05) acts.push('Tim marketplace: telusuri produk dengan penurunan terbesar (Lampiran A) dan siapkan promo/campaign pemulihan.')

  // Sumber per marketplace
  const src = s.sources?.rows || []
  if (src.length > 1) {
    const top = [...src].sort((a, b) => b.cur - a.cur)[0]
    const gT = growth(top.cur, top.prev)
    ins.push(`${top.label} menyumbang ${koma((top.share || 0) * 100, 0)}% GMV${gT !== null ? ` (${gT >= 0 ? 'naik' : 'turun'} ${pctTxt(gT)})` : ''}.`)
    const weak = src.find(r => r !== top && growth(r.cur, r.prev) !== null && growth(r.cur, r.prev) < -0.1)
    if (weak) acts.push(`Tim marketplace: cek penurunan ${weak.label} (${pctTxt(growth(weak.cur, weak.prev))}) — stok, harga, dan voucher.`)
  }

  // Konsentrasi produk & produk turun
  const top = s.products?.top || []
  if (top.length && top[0].share >= TOP1_SHARE) {
    ins.push(`Penjualan terkonsentrasi: ${trimText(top[0].name, 60)} menyumbang ${koma(top[0].share * 100, 0)}% GMV.`)
    acts.push('Tim marketplace: dorong 2–3 produk kelas B lewat bundling/voucher agar toko tak bergantung pada satu produk.')
  }
  const drop = top.find(p => p.share >= 0.05 && growth(p.gmv, p.prevGmv) !== null && growth(p.gmv, p.prevGmv) <= -DROP_BIG)
  if (drop) ins.push(`${trimText(drop.name, 60)} turun ${pctTxt(growth(drop.gmv, drop.prevGmv))} dibanding ${prevLabel}.`)

  // Pembatalan
  if (isNum(cancel.cur) && (cancel.cur >= CANCEL_HIGH || (isNum(cancel.prev) && cancel.cur - cancel.prev >= CANCEL_JUMP))) {
    const worst = [...top].filter(p => isNum(p.cancelRate)).sort((a, b) => b.cancelRate - a.cancelRate)[0]
    ins.push(`Pembatalan ${koma(cancel.cur)}%${isNum(cancel.prev) ? ` (lalu ${koma(cancel.prev)}%)` : ''}${worst ? `, tertinggi di ${trimText(worst.name, 50)} (${koma(worst.cancelRate, 0)}%)` : ''}.`)
    acts.push('Tim marketplace: periksa penyebab pembatalan (stok kosong, ongkir, COD) pada produk dengan pembatalan tertinggi.')
  }

  // Kuadran
  const q = s.products?.quadrant
  if (q) {
    const q3 = q.groups.find(x => x.q === 3), q2 = q.groups.find(x => x.q === 2)
    if (q3?.count) {
      ins.push(`${q3.count} produk traffic tinggi tapi konversi rendah (HT·LC).`)
      acts.push(`Tim marketplace: perbaiki listing (foto, judul, harga, ulasan) ${q3.count} produk HT·LC${q3.top[0] ? `, mulai ${q3.top[0].name}` : ''}.`)
    }
    if (q2?.count) acts.push(`Tim ads: tambah traffic ke ${q2.count} produk konversi tinggi tapi traffic rendah (LT·HC).`)
  }

  // Iklan vs GMV
  const ad = pnlRow(s, 'ads')
  if (isNum(ad.cur) && isNum(gmv.cur) && gmv.cur > 0 && ad.cur / gmv.cur >= ADS_RATIO_HIGH) {
    ins.push(`Biaya iklan GMV Max ${koma((ad.cur / gmv.cur) * 100)}% dari GMV toko.`)
  }
  adsInsights(s.ads, ins, acts)

  if (isNum(s.pnl?.marginCoverage) && s.pnl.marginCoverage < MARGIN_COVERAGE_LOW) {
    acts.push(`Lengkapi SKU & HPP di Kalkulator — estimasi margin baru mencakup ${koma(s.pnl.marginCoverage * 100, 0)}% GMV.`)
  }
  if (s.team?.cek?.belum) acts.push(`Tindak lanjuti ${s.team.cek.belum} to-do yang belum membaik setelah cek 7 hari.`)
  if (!ins.length) ins.push(`Penjualan ${per} stabil; belum ada anomali besar pada data yang tersedia.`)
  if (!acts.length) acts.push('Pertahankan ritme: lanjutkan campaign & iklan yang sudah berjalan, pantau stok produk teratas.')
  return { summary: parts.join(' '), insights: bullets(ins.slice(0, 6)), plan: bullets(acts.slice(0, 6)) }
}

// ── Iklan GMV Max ───────────────────────────────────────────────────────────
function adsDrafts(s) {
  const per = s.period?.label || '', prevLabel = s.prev?.label || 'periode lalu'
  const cost = kpi(s, 'cost'), rev = kpi(s, 'revenue'), roas = kpi(s, 'roas'), orders = kpi(s, 'orders')
  const parts = []
  if (isNum(rev.cur)) {
    parts.push(`Sepanjang ${per}, iklan GMV Max ${s.brandName || ''} membelanjakan ${fmtRp(cost.cur)} dan menghasilkan omzet ${fmtRp(rev.cur)} dari ${fmtAngka(orders.cur)} pesanan${isNum(roas.cur) ? ` (ROAS ${koma(roas.cur, 1)}x)` : ''}.`.replace('  ', ' '))
  } else parts.push(`Tidak ada data GMV Max untuk ${per}.`)
  const gs = growthSentence('Omzet iklan', rev.cur, rev.prev, prevLabel)
  if (gs) parts.push(gs)
  const profit = pnlRow(s, 'profit')
  if (isNum(profit.cur)) parts.push(`Estimasi laba setelah iklan ${fmtRp(profit.cur)}.`)

  const ins = [], acts = []
  if (isNum(roas.cur) && isNum(roas.prev)) {
    const d = roas.cur - roas.prev
    if (Math.abs(d) >= 0.1) ins.push(`ROAS ${d > 0 ? 'naik' : 'turun'} dari ${koma(roas.prev, 1)}x menjadi ${koma(roas.cur, 1)}x.`)
    if (d <= -0.5) acts.push('Tim ads: tinjau target ROAS & budget campaign — efisiensi turun dibanding periode lalu.')
  }
  const gc = growth(cost.cur, cost.prev), gr = growth(rev.cur, rev.prev)
  if (gc !== null && gr !== null && gc > 0.1 && gr < gc) ins.push(`Biaya naik ${pctTxt(gc)} sementara omzet ${gr >= 0 ? `hanya naik ${pctTxt(gr)}` : `turun ${pctTxt(gr)}`}.`)
  const src = (s.sources?.rows || []).filter(r => r.cur > 0)
  if (src.length) {
    const top = [...src].sort((a, b) => b.cur - a.cur)[0]
    ins.push(`Channel ${top.label} menyumbang ${koma((top.share || 0) * 100, 0)}% omzet${isNum(top.roas) ? ` dengan ROAS ${koma(top.roas, 1)}x` : ''}.`)
  }
  adsInsights(s.ads, ins, acts)
  if (isNum(s.pnl?.marginCoverage) && s.pnl.marginCoverage < MARGIN_COVERAGE_LOW) {
    acts.push(`Isi kode produk TikTok di Kalkulator — estimasi margin baru mencakup ${koma(s.pnl.marginCoverage * 100, 0)}% omzet iklan.`)
  }
  if (s.team?.cek?.belum) acts.push(`Tindak lanjuti ${s.team.cek.belum} to-do yang belum membaik setelah cek 7 hari.`)
  if (!ins.length) ins.push(`Iklan ${per} berjalan stabil; belum ada anomali besar.`)
  if (!acts.length) acts.push('Pertahankan struktur campaign; uji 2–3 materi video baru per minggu.')
  return { summary: parts.join(' '), insights: bullets(ins.slice(0, 6)), plan: bullets(acts.slice(0, 6)) }
}

// ── Campaign ────────────────────────────────────────────────────────────────
function campaignDrafts(s) {
  const c = s.campaign || {}
  const gmv = kpi(s, 'gmv'), units = kpi(s, 'units'), margin = kpi(s, 'margin'), sold = kpi(s, 'sold')
  const parts = []
  if (isNum(gmv.cur)) parts.push(`Campaign ${c.name || ''} (${s.period?.label || ''}, ${c.activeDays} hari aktif) menghasilkan GMV ${fmtRp(gmv.cur)} dari ${fmtAngka(units.cur)} unit SKU campaign.`.replace('  ', ' '))
  else parts.push(`Hasil aktual campaign ${c.name || ''} belum tersedia (data Performa Toko kosong).`)
  const g = growth(gmv.cur, gmv.prev)
  if (g !== null) parts.push(`Dibanding ${c.activeDays} hari sebelum campaign (${fmtRp(gmv.prev)}), GMV SKU yang sama ${g >= 0 ? 'naik' : 'turun'} ${pctTxt(g)}.`)
  if (isNum(margin.cur)) parts.push(`Margin aktual rata-rata ${koma(margin.cur)}%.`)

  const ins = [], acts = []
  if (g !== null) ins.push(g >= 0 ? `Campaign mengangkat penjualan SKU peserta ${pctTxt(g)} dibanding sebelum campaign.` : `GMV SKU peserta justru turun ${pctTxt(g)} dibanding sebelum campaign.`)
  if (isNum(sold.cur) && c.items) {
    const unsold = c.items - sold.cur
    if (unsold > 0) {
      ins.push(`${unsold} dari ${c.items} varian campaign tidak terjual sama sekali.`)
      acts.push(`Tim marketplace: evaluasi harga, stok, dan visibilitas ${unsold} varian yang tidak terjual sebelum mendaftarkannya lagi.`)
    }
  }
  const top = s.products?.top || []
  if (top.length && top[0].gmv > 0) ins.push(`Varian terlaris: ${trimText(top[0].name, 60)} (${fmtRp(top[0].gmv)}, ${koma(top[0].share * 100, 0)}% GMV campaign).`)
  const losing = top.filter(p => isNum(p.margin) && p.margin < 0)
  if (losing.length) {
    ins.push(`${losing.length} varian terjual dengan margin negatif (mis. ${trimText(losing[0].name, 50)}, ${koma(losing[0].margin)}%).`)
    acts.push('Tim marketplace: naikkan harga campaign atau keluarkan varian bermargin negatif di campaign berikutnya.')
  }
  if (isNum(margin.cur) && margin.cur >= 0 && g !== null && g > 0.2) acts.push('Daftarkan lagi varian terlaris di campaign berikutnya dengan harga yang sama.')
  adsInsights(s.ads, ins, acts)
  if (!ins.length) ins.push('Belum ada pola menonjol pada data campaign ini.')
  if (!acts.length) acts.push('Dokumentasikan harga & SKU campaign ini sebagai acuan campaign berikutnya.')
  return { summary: parts.join(' '), insights: bullets(ins.slice(0, 6)), plan: bullets(acts.slice(0, 6)) }
}

/** Snapshot → { summary, insights, plan } (notes dibiarkan kosong untuk tim). */
export function buildDrafts(s) {
  if (!s) return { summary: '', insights: '', plan: '' }
  if (s.type === 'ads_gmvmax') return adsDrafts(s)
  if (s.type === 'campaign') return campaignDrafts(s)
  return storeDrafts(s)
}

