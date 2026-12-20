// Rincian Kalkulasi — dipakai di CalculatorPage (live) maupun modal detail produk.
// Menerima objek hasil computeCalc (c) + flag platform.
//
// Audit UI 2026-12-20: potongan ditulis netral (bukan pelangi merah/oranye/
// ungu — semua potongan memang normal, bukan tanda bahaya); merah hanya untuk
// Profit Bersih yang rugi. Angka `.num` rata kanan, minus tipografis "−".
import { fmtRp, fmtPersen, MINUS } from '../utils/format'

const fmt = fmtRp
// Tarif dari data biaya bisa 1.8 / 6.5 / 10 → "1,8%" / "6,5%" / "10%".
const pct = (r) => fmtPersen(Number(r), Number.isInteger(Number(r)) ? 0 : 1)

function Row({ label, value, className = '' }) {
  return (
    <div className={`flex justify-between items-baseline gap-3 text-sm ${className}`}>
      <span className="text-ink-muted">{label}</span>
      <span className="num text-right whitespace-nowrap">{value}</span>
    </div>
  )
}

// Potongan: netral, dengan tanda minus tipografis.
const Cut = ({ n }) => <span className="text-ink">{MINUS}{fmt(n)}</span>

export default function CalcBreakdown({ c, isTikTok, profitCls }) {
  if (!c) return null
  const profitTone = profitCls ?? (c.profit < 0 ? 'text-danger' : 'text-ink-strong')
  return (
    <div className="bg-surface border border-line/8 rounded-2xl p-5 space-y-2">
      <h3 className="text-sm font-semibold text-ink mb-3">Rincian Kalkulasi</h3>

      <Row label="Harga Jual" value={<span className="font-medium text-ink">{fmt(c.h)}</span>} />

      <div className="pt-2 border-t border-line/5 space-y-1">
        <p className="text-xs text-ink-faint mb-1">Potongan Platform</p>
        <div className="pl-2 space-y-1">
          <Row label={isTikTok ? `Biaya Platform (${pct(c.adminRate)})` : `Biaya Admin (${pct(c.adminRate)})`}
               value={<Cut n={c.adminCut} />} />
          {c.dinamisCut > 0 && (
            <Row label={`Biaya Komisi Dinamis (${pct(c.dinamisRate)})`}
                 value={<Cut n={c.dinamisCut} />} />
          )}
          {c.biayaProsesCut > 0 && (
            <Row label={isTikTok ? 'Biaya Pemrosesan Order' : 'Biaya Proses Pesanan'}
                 value={<Cut n={c.biayaProsesCut} />} />
          )}
          {c.gxpCut > 0 && (
            <Row label={`Biaya Layanan GXP (${pct(c.gxpRate)})`}
                 value={<Cut n={c.gxpCut} />} />
          )}
          {c.goxCut > 0 && (
            <Row label={`Biaya GO XTRA (${pct(c.goxRate)})`}
                 value={<Cut n={c.goxCut} />} />
          )}
          {c.pembayaranCut > 0 && (
            <Row label="Biaya Pembayaran Mall (1,8%)"
                 value={<Cut n={c.pembayaranCut} />} />
          )}
          {c.promoXtraCut > 0 && (
            <Row label={`Promo XTRA (${pct(c.promoRate)})`}
                 value={<Cut n={c.promoXtraCut} />} />
          )}
          {c.liveXtraCut > 0 && (
            <Row label={`Shopee Live XTRA (${pct(c.liveRate)})`}
                 value={<Cut n={c.liveXtraCut} />} />
          )}
          {c.preOrderCut > 0 && (
            <Row label="Pre-Order (3%)"
                 value={<Cut n={c.preOrderCut} />} />
          )}
          {c.commCut > 0 && (
            <Row label={`Komisi Afiliasi (${pct(c.commRate)})`}
                 value={<Cut n={c.commCut} />} />
          )}
          {c.v  > 0 && <Row label="Voucher Seller" value={<Cut n={c.v} />} />}
          {c.ok > 0 && <Row label={isTikTok ? 'Biaya Logistik' : 'Subsidi Ongkir'} value={<Cut n={c.ok} />} />}
        </div>
      </div>

      <Row label="Pendapatan Bersih"
           value={<span className="font-semibold text-ink">{fmt(c.bersih)}</span>}
           className="border-t border-line/8 pt-2" />
      {c.m  > 0 && <Row label="HPP / Modal" value={<Cut n={c.m} />} />}
      {c.ad > 0 && <Row label="Biaya Iklan" value={<Cut n={c.ad} />} />}

      <Row label="Profit Bersih"
           value={<span className={`font-bold ${profitTone}`}>{fmt(c.profit)}</span>}
           className="border-t border-line/8 pt-2 font-semibold" />
    </div>
  )
}
