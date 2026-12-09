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

// "Rp 1,2 M" · "Rp 12,3 Jt" · "Rp 457 rb" · "Rp 950" · "-Rp 2,3 Jt".
// Batas satuan dipasang di titik PEMBULATAN: Rp999.600 dibulatkan ke "1.000 rb"
// kalau memakai rb, jadi ia naik ke "Rp 1,0 Jt"; Rp999.960.000 → "Rp 1,0 M".
export function fmtRpRingkas(n) {
  if (!ok(n)) return KOSONG
  const a = Math.abs(n)
  const tanda = n < 0 ? '-' : ''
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
  return `${n < 0 ? '-' : ''}Rp ${nf.format(Math.round(Math.abs(n)))}`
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
