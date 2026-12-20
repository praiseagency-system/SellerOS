// Pemformat angka untuk komponen ui/ redesign Pikat (Tahap 1, 2026-12-02).
//
// Gaya Pikat: angka di kartu diringkas ("Rp 12,3 Jt", "Rp 457 rb") supaya
// kartu KPI tidak meluber; angka penuh tetap tersedia di tabel/tooltip.
// Desimal memakai koma (id-ID) — Pikat menulis "12.3" karena toFixed, di sini
// diseragamkan ke gaya Indonesia seperti fmtCompact di quadrantUtils.
//
// Sengaja file BARU: pemformat lama (fmtRp/fmtRpC di gmvmax/ui.jsx,
// fmtRpShortID dkk.) dipakai banyak layar; menggantinya dilakukan per halaman
// di Tahap 3–4, bukan diam-diam di sini.

const nf = new Intl.NumberFormat('id-ID')
const ok = (n) => typeof n === 'number' && Number.isFinite(n)
const koma = (v, p = 1) => v.toFixed(p).replace('.', ',')

export const KOSONG = '—'
// Tanda minus tipografis (U+2212), bukan tanda hubung: lebarnya sama dengan
// "+" dan tidak terbaca sebagai pemisah. Hanya untuk TAMPILAN — jangan dipakai
// di CSV/ekspor yang dibaca mesin.
export const MINUS = '\u2212'

// "Rp 1,2 M" · "Rp 12,3 Jt" · "Rp 457 rb" · "Rp 950" · "-Rp 2,3 Jt".
// Batas satuan dipasang di titik PEMBULATAN: Rp999.600 dibulatkan ke "1.000 rb"
// kalau memakai rb, jadi ia naik ke "Rp 1,0 Jt"; Rp999.960.000 → "Rp 1,0 M".
export function fmtRpRingkas(n) {
  if (!ok(n)) return KOSONG
  const a = Math.abs(n)
  const tanda = n < 0 ? MINUS : ''
  let isi
  if (a >= 999_950_000) isi = `${koma(a / 1e9)} M`
  else if (a >= 999_500) isi = `${koma(a / 1e6)} Jt`
  else if (a >= 1_000) isi = `${nf.format(Math.round(a / 1e3))} rb`
  else isi = nf.format(Math.round(a))
  return `${tanda}Rp ${isi}`
}

// Angka penuh gaya Indonesia: 1.234.567 (dibulatkan ke bilangan bulat).
export function fmtAngka(n) {
  return ok(n) ? nf.format(Math.round(n)) : KOSONG
}

// Rupiah penuh: "Rp 1.234.567".
export function fmtRp(n) {
  if (!ok(n)) return KOSONG
  return `${n < 0 ? MINUS : ''}Rp ${nf.format(Math.round(Math.abs(n)))}`
}

// Desimal gaya Indonesia dengan jumlah digit tetap: 2.5 → "2,50" (d=2),
// 1234.5 → "1.234,5" (d=1). Pengganti `n.toFixed(d)` yang bertitik.
export function fmtDesimal(n, d = 1) {
  if (!ok(n)) return KOSONG
  const s = Math.abs(n).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d })
  return `${n < 0 ? MINUS : ''}${s}`
}

// ROAS / kelipatan: 3.256 → "3,26×".
export function fmtRoas(n, d = 2) {
  return ok(n) ? `${fmtDesimal(n, d)}×` : KOSONG
}

// Selisih poin persen (CR/CTR periode ini − lalu): 0.25 → "+0,25 pp".
// Selisih dua persentase BUKAN persen perubahan — label "%" di sini menyesatkan.
export function fmtPp(n, d = 2) {
  if (!ok(n)) return KOSONG
  const tanda = n > 0 ? '+' : n < 0 ? MINUS : ''
  return `${tanda}${fmtDesimal(Math.abs(n), d)} pp`
}

// Persen perubahan bertanda: 12.34 → "+12,3%", -5 → "−5,0%".
export function fmtPersenTanda(p, d = 1) {
  if (!ok(p)) return KOSONG
  const tanda = p > 0 ? '+' : p < 0 ? MINUS : ''
  return `${tanda}${koma(Math.abs(p), d)}%`
}

// Persen dari angka yang SUDAH berupa persen (15.1 → "15,1%").
export function fmtPersen(p, digit = 1) {
  return ok(p) ? `${koma(p, digit)}%` : KOSONG
}

// Info delta vs periode pembanding untuk <Delta>/<KpiCard>.
// → null bila salah satu nilai tidak ada (delta tidak dirender).
// → { arah: 'naik'|'turun'|'sama', selisih (≥0), persen (≥0 | null bila prev 0), baik }
// `goodDown` membalik makna warna untuk metrik "naik = buruk" (Cost, ACOS).
export function deltaInfo(cur, prev, { goodDown = false } = {}) {
  if (!ok(cur) || !ok(prev)) return null
  const diff = cur - prev
  if (Math.abs(diff) < 1e-9) return { arah: 'sama', selisih: 0, persen: 0, baik: true }
  const naik = diff > 0
  return {
    arah: naik ? 'naik' : 'turun',
    selisih: Math.abs(diff),
    persen: prev !== 0 ? Math.abs(diff / prev) * 100 : null,
    baik: goodDown ? !naik : naik,
  }
}
