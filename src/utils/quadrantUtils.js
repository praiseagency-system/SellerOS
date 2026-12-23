// Konfigurasi tampilan kuadran. KUNCI (1–4) adalah data — jangan diubah.
//   label  — nama sumbu dalam huruf biasa; tampilkan HURUF BESAR lewat CSS
//            `uppercase`, bukan menanam kapital di string (audit UI 2026-12-20).
//   short  — nama yang bisa dibaca orang (dulu singkatan "HT · HC").
//   axis   — singkatan sumbu lama, untuk ruang sangat sempit/tooltip.
//   tone   — kelas `.q-tone-N` (index.css): latar tipis + teks berwarna yang
//            lolos 4,5:1 di dark & light. Pakai ini untuk badge/header, BUKAN
//            `color + '22'` (2,85–3,92:1 di terang).
//   color  — hex untuk SVG (titik grafik, garis), bukan untuk teks kecil.
// Q3 amber (dulu oranye #ea580c): hue-nya hanya 13,8° dari Q4 merah dan sama
// dengan oranye Shopee.
export const QUADRANT_CONFIG = {
  1: {
    label: 'High Traffic · High Conversion',
    short: 'Bintang',
    axis: 'HT · HC',
    desc: 'Produk terbaik — jaga stok & optimalkan iklan',
    color: '#16a34a',
    tone: 'q-tone-1',
    fill: 'rgba(34,197,94,0.08)',
    position: 'top-right',
  },
  2: {
    label: 'Low Traffic · High Conversion',
    short: 'Butuh Traffic',
    axis: 'LT · HC',
    desc: 'Konversi bagus — naikkan traffic dengan iklan',
    color: '#0891b2',
    tone: 'q-tone-2',
    fill: 'rgba(6,182,212,0.08)',
    position: 'bottom-right',
  },
  3: {
    label: 'High Traffic · Low Conversion',
    short: 'Perbaiki Listing',
    axis: 'HT · LC',
    desc: 'Traffic tinggi tapi tidak convert — perbaiki listing',
    color: '#d97706',
    tone: 'q-tone-3',
    fill: 'rgba(245,158,11,0.08)',
    position: 'top-left',
  },
  4: {
    label: 'Low Traffic · Low Conversion',
    short: 'Evaluasi',
    axis: 'LT · LC',
    desc: 'Performa rendah — evaluasi atau discontinue',
    color: '#dc2626',
    tone: 'q-tone-4',
    fill: 'rgba(239,68,68,0.06)',
    position: 'bottom-left',
  },
}

export const CONVERSION_BENCHMARKS = [
  { label: '< 50.000', min: 0, max: 50000, cr: 3.0 },
  { label: '50 – 100 Rb', min: 50000, max: 100000, cr: 2.0 },
  { label: '100 – 200 Rb', min: 100000, max: 200000, cr: 1.5 },
  { label: '200 – 500 Rb', min: 200000, max: 500000, cr: 0.75 },
  { label: '500 Rb – 1 Jt', min: 500000, max: 1000000, cr: 0.5 },
  { label: '> 1 Juta', min: 1000000, max: Infinity, cr: 0.25 },
]

export function getTrafficThreshold(settings) {
  return settings.targetHarian * settings.periodDays
}

export function getQuadrant(product, settings) {
  const trafficThreshold = getTrafficThreshold(settings)
  const highTraffic = product.pengunjung >= trafficThreshold
  const highConversion = product.conversion_rate >= settings.conversionThreshold
  if (highTraffic && highConversion) return 1
  if (!highTraffic && highConversion) return 2
  if (highTraffic && !highConversion) return 3
  return 4
}

export function fmtNum(n, decimals = 0) {
  if (n === null || n === undefined) return '-'
  return n.toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

export function fmtCompact(n) {
  if (n === null || n === undefined) return '-'
  if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(1).replace('.', ',') + ' M'
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace('.', ',') + ' Jt'
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace('.', ',') + ' Rb'
  return fmtNum(n)
}

export function fmtIDR(n) {
  if (n === null || n === undefined) return '-'
  return 'Rp ' + fmtNum(n)
}
