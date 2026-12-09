// Pemformat angka Report — satu sumber untuk dokumen A4 (ReportDocument) dan
// export PPT (reportPpt.js), supaya angka di PDF dan di slide sama persis.
// null/NaN = DATA TIDAK TERSEDIA, bukan nol.
import { fmtRpRingkas, fmtRp, fmtAngka } from './format'

export const NA = 'Data tidak tersedia'
export const isNum = (x) => typeof x === 'number' && Number.isFinite(x)
export const koma = (v, d = 1) => v.toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: 0 })
export const pct01 = (x, d = 1) => (isNum(x) ? `${koma(x * 100, d)}%` : '—')

/** Nilai sesuai satuan ('rp' | 'num' | 'pct' (sudah persen) | 'x'). `dense` = '—' untuk kosong. */
export function fmtVal(v, unit, { full = false, dense = false } = {}) {
  if (!isNum(v)) return dense ? '—' : NA
  if (unit === 'rp') return full ? fmtRp(v) : fmtRpRingkas(v)
  if (unit === 'pct') return `${koma(v)}%`
  if (unit === 'x') return `${koma(v, 2)}x`
  return fmtAngka(v)
}

/**
 * Selisih vs pembanding → { text, good } atau null bila salah satu kosong.
 * Persen untuk nilai, "poin" untuk persen, "x" untuk ROAS. goodDown = naik itu buruk.
 */
export function deltaOf(cur, prev, unit, goodDown = false) {
  if (!isNum(cur) || !isNum(prev)) return null
  const d = cur - prev
  if (Math.abs(d) < 1e-9) return { text: '→ sama', good: null }
  const good = goodDown ? d < 0 : d > 0
  const txt = unit === 'pct' ? `${koma(Math.abs(d))} poin`
    : unit === 'x' ? `${koma(Math.abs(d), 2)}x`
      : prev !== 0 ? `${koma(Math.abs(d / prev) * 100)}%` : 'baru'
  return { text: `${d > 0 ? '▲' : '▼'} ${txt}`, good }
}

/** Baris teks bullet/nomor → isi bersih per baris. */
export const textLines = (t) => String(t || '').split('\n').map(l => l.replace(/^\s*([-•*]|\d+[.)])\s*/, '').trim()).filter(Boolean)

// Label tindakan Log Optimasi untuk brand (kode mesin → bahasa manusia).
const TAG_LABEL = { SPARK_BIND: 'Spark diikat', SPARK_UNBIND: 'Spark dilepas', boost: 'Boost', scale: 'Naikkan budget', kill: 'Matikan', exclude: 'Exclude', Setting: 'Setting campaign' }
export const tagLabel = (t) => TAG_LABEL[t] || t || 'lainnya'
