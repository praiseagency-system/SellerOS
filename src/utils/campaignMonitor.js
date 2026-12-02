// Monitoring campaign (murni) — cocokkan item campaign (varian by SKU) ke
// pesanan Performa Toko di dalam periode efektif campaign. Dipindah apa adanya
// dari components/CampaignPanel.jsx supaya report Campaign (reportSnapshot.js)
// memakai hitungan yang SAMA dengan halaman Campaign.
import { computeCalc } from './calc'
import { productFees, productVariations } from './product'
import { activeItems } from './campaignPricing'
import { campaignPeriods, inAnyPeriod, inPeriod, periodLabel, periodStatus } from './campaignPeriods'

// Monitoring: cocokkan item (varian by SKU) ke pesanan Performa Toko di dalam
// periode efektif campaign → aktual (unit, GMV, harga aktual, margin aktual).
// Campaign bisa punya beberapa periode; hari jeda di antaranya TIDAK dihitung.
export function monitorCampaign(campaign, storeLines, productMap) {
  const periods = campaignPeriods(campaign)
  const hasWindow = periods.length > 0
  const inWin = storeLines.filter(l => l.ok && inAnyPeriod(l.t, periods))
  const overall = aggregateLines(campaign, inWin, productMap)
  // Rincian per periode (hanya total) — total gabungan tetap yang utama.
  const perPeriod = periods.length > 1
    ? periods.map((p, i) => {
      const lines = inWin.filter(l => inPeriod(l.t, p))
      const a = aggregateLines(campaign, lines, productMap)
      return {
        ...p, label: periodLabel(p, i), status: periodStatus(p),
        ordersInWindow: a.ordersInWindow, totalUnits: a.totalUnits,
        totalGmv: a.totalGmv, totalProfit: a.totalProfit,
      }
    })
    : []
  return { hasWindow, hasStore: storeLines.length > 0, periods, perPeriod, ...overall }
}

// Agregasi satu himpunan baris pesanan → per-item + total campaign.
export function aggregateLines(campaign, inWin, productMap) {
  const bySku = new Map()   // Seller SKU (k) → lines
  const byKid = new Map()   // TikTok platform SKU ID (kid) → lines
  for (const l of inWin) {
    const k = (l.k || '').toLowerCase().trim()
    if (k) { if (!bySku.has(k)) bySku.set(k, []); bySku.get(k).push(l) }
    const kid = (l.kid || '').toLowerCase().trim()
    if (kid) { if (!byKid.has(kid)) byKid.set(kid, []); byKid.get(kid).push(l) }
  }
  const items = activeItems(campaign.items).map(it => {
    // Match: try platform SKU ID (variationId from catalog) first — more precise,
    // avoids false matches when two platforms share the same Seller SKU string.
    const p = productMap[it.productId]
    const variation = p ? productVariations(p)[it.varIdx] : null
    const varId = (variation?.variationId || '').toLowerCase().trim()
    const lines = (varId && byKid.get(varId)) || bySku.get((it.sku || '').toLowerCase().trim()) || []
    const units = lines.reduce((s, l) => s + l.q, 0)
    const gmv = lines.reduce((s, l) => s + l.r, 0)
    const actualPrice = units ? gmv / units : null
    let actMargin = null, estProfit = null
    if (p && actualPrice) {
      const fees = productFees(p); const v = variation
      if (v) {
        const ac = computeCalc({ ...fees, hpp: v.hpp, jual: String(Math.round(actualPrice)) })
        actMargin = ac?.marginNoAd ?? null
        estProfit = ac ? ac.profitNoAd * units : null
      }
    }
    return { ...it, units, gmv, actualPrice, actMargin, estProfit, sold: units > 0, _lines: lines }
  })
  // Pesanan yang memuat SKU campaign (report Campaign). Tambahan; nilai lain tak berubah.
  const matched = new Set()
  for (const it of items) if (it.sold) for (const l of it._lines) matched.add(l.o)
  return {
    ordersInWindow: new Set(inWin.map(l => l.o)).size,
    campaignOrders: matched.size,
    items: items.map(({ _lines, ...rest }) => rest), // eslint-disable-line no-unused-vars
    totalUnits: items.reduce((s, r) => s + r.units, 0),
    totalGmv: items.reduce((s, r) => s + r.gmv, 0),
    totalProfit: items.reduce((s, r) => s + (r.estProfit || 0), 0),
    soldSku: items.filter(r => r.sold).length,
  }
}
