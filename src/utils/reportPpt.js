// Export PPT Report (fase 2). Deck 16:9 disusun LANGSUNG dari snapshot beku +
// teks tim — isinya sama dengan dokumen A4 (halaman yang dimatikan ikut
// dilewati), angka lewat pemformat yang sama (reportFormat.js).
//
// Gaya: "Midnight Command" template Report Pikat (navy #0F1222 + biru #2563EB,
// judul tebal putih). Pikat mengisi template .pptx ber-placeholder lewat
// docxtemplater di server; placeholder itu khusus affiliate dan SellerOS tak
// punya slot serverless lagi (batas 12 fungsi Hobby), jadi di sini deck digambar
// di BROWSER dengan pptxgenjs. Semua teks, tabel, dan grafik tetap bisa diedit
// di PowerPoint/Google Slides.
//
// `Pptx` = konstruktor pptxgenjs (disuntik supaya bisa di-import dinamis di UI
// dan diuji di Node).
import { REPORT_TYPES, visiblePages, cleanTexts } from './reportSnapshot'
import { NA, isNum, pct01, fmtVal, deltaOf, textLines, tagLabel } from './reportFormat'
import { fmtRpRingkas, fmtAngka } from './format'

const C = {
  bg: '0F1222', panel: '141931', card: '181D33', cardAlt: '1D2440', stroke: '26304F',
  blue: '2563EB', blueSoft: '60A5FA', pillBg: '1E3A8A', pillText: 'DBEAFE',
  white: 'FFFFFF', body: 'CBD5F5', muted: '8B93AD', faint: '5B6480',
  green: '34D399', red: 'F87171', amber: 'FBBF24',
}
// Arial: ada di semua mesin (PowerPoint, Keynote, Google Slides, LibreOffice) —
// font web Plus Jakarta Sans jatuh ke serif bila tak terpasang.
const FONT = 'Arial'
const W = 13.33
// Nama kuadran terbaca (sama dengan QUADRANT_CONFIG.short) + singkatan sumbu.
const QUAD = { 1: 'Q1 Bintang · HT · HC', 2: 'Q2 Butuh Traffic · LT · HC', 3: 'Q3 Perbaiki Listing · HT · LC', 4: 'Q4 Evaluasi · LT · LC' }

const deltaRun = (cur, prev, unit, goodDown) => {
  const d = deltaOf(cur, prev, unit, goodDown)
  if (!d) return { text: '–', color: C.faint }
  return { text: d.text, color: d.good === null ? C.muted : d.good ? C.green : C.red }
}

function header(s, no, title, right) {
  s.background = { color: C.bg }
  s.addText(String(no).padStart(2, '0'), { x: 0.55, y: 0.42, w: 0.8, h: 0.5, fontSize: 13, bold: true, color: C.blueSoft, fontFace: FONT })
  s.addText(title, { x: 1.05, y: 0.35, w: 8.0, h: 0.6, fontSize: 24, bold: true, color: C.white, fontFace: FONT })
  s.addText(right, { x: 8.2, y: 0.42, w: 4.6, h: 0.5, fontSize: 11, color: C.muted, align: 'right', fontFace: FONT })
  s.addShape('rect', { x: 0.6, y: 1.02, w: 12.13, h: 0.02, fill: { color: C.stroke }, line: { type: 'none' } })
}
function footer(s, brand) {
  s.addText(`Disusun dengan SellerOS · angka dibekukan saat report dibuat · Rahasia — untuk ${brand}`,
    // Kaki: C.muted (±6:1 di bg), bukan C.faint (3,17:1 — gagal AA).
    { x: 0.6, y: 7.0, w: 12.1, h: 0.3, fontSize: 9, color: C.muted, fontFace: FONT })
}
function kpiCard(s, x, y, w, k) {
  s.addShape('roundRect', { x, y, w, h: 1.45, rectRadius: 0.08, fill: { color: C.card }, line: { color: C.stroke, width: 0.75 } })
  s.addShape('rect', { x: x + 0.15, y: y + 0.14, w: 0.28, h: 0.035, fill: { color: C.blue }, line: { type: 'none' } })
  // Label boleh dua baris (mis. "NILAI PESANAN RATA-RATA (AOV)") tanpa menimpa angka.
  s.addText(k.label.toUpperCase(), { x: x + 0.15, y: y + 0.2, w: w - 0.3, h: 0.4, fontSize: 9, bold: true, color: C.muted, valign: 'top', fontFace: FONT })
  const has = isNum(k.cur)
  s.addText(fmtVal(k.cur, k.unit), { x: x + 0.15, y: y + 0.6, w: w - 0.3, h: 0.42, fontSize: has ? 18 : 12, bold: has, color: has ? C.white : C.muted, fontFace: FONT })
  const d = deltaRun(k.cur, k.prev, k.unit, k.goodDown)
  s.addText([
    { text: d.text, options: { color: d.color, bold: true } },
    ...(isNum(k.prev) ? [{ text: `  · lalu ${fmtVal(k.prev, k.unit)}`, options: { color: C.faint } }] : []),
  ], { x: x + 0.15, y: y + 1.05, w: w - 0.3, h: 0.3, fontSize: 9, fontFace: FONT })
}
// Tabel gelap: baris kepala biru, baris selang-seling.
function table(s, head, rows, { x = 0.6, y = 1.35, w = 12.13, colW, fontSize = 11, rowH = 0.36, align = [] } = {}) {
  const cell = (t, i, opt = {}) => ({ text: String(t ?? '—'), options: { align: align[i] || (i === 0 ? 'left' : 'right'), valign: 'middle', ...opt } })
  const data = [
    head.map((h, i) => cell(h, i, { bold: true, color: C.white, fill: { color: C.blue } })),
    ...rows.map((r, ri) => r.map((c, i) => {
      const o = typeof c === 'object' && c !== null ? c : { text: c }
      return cell(o.text, i, { color: o.color || (i === 0 ? 'E2E8F0' : C.body), bold: !!o.bold, fill: { color: ri % 2 ? C.cardAlt : C.card } })
    })),
  ]
  s.addTable(data, { x, y, w, colW, rowH, fontSize, fontFace: FONT, border: { type: 'solid', color: C.stroke, pt: 0.75 }, autoPage: false })
}
function bullets(s, lines, { x, y, w, h, fontSize = 14, empty }) {
  if (!lines.length) {
    s.addText(empty, { x, y, w, h: 0.4, fontSize: 12, italic: true, color: C.faint, fontFace: FONT })
    return
  }
  s.addText(lines.map(l => ({ text: l, options: { bullet: { indent: 18 }, breakLine: true } })),
    { x, y, w, h, fontSize, color: C.body, valign: 'top', fontFace: FONT, paraSpaceAfter: 6, lineSpacingMultiple: 1.15 })
}
const emptyNote = (s, text) => s.addText(`${NA} — ${text}`, { x: 0.6, y: 3.2, w: 12.1, h: 0.6, fontSize: 16, color: C.muted, align: 'center', fontFace: FONT })
const short = (t, n) => { const a = Array.from(String(t || '')); return a.length > n ? `${a.slice(0, n - 1).join('')}…` : a.join('') }
const acct = (a) => (a ? `@${String(a).replace(/^@+/, '')}` : 'Akun toko')

/**
 * @param Pptx   konstruktor pptxgenjs
 * @param report { name, report_type, period_label, snapshot, show, created_by_name }
 * @param texts  teks tim (summary, insights, plan, notes)
 * @returns instance pptxgenjs (panggil .writeFile / .write)
 */
export function buildReportDeck(Pptx, report, texts) {
  const s0 = report.snapshot || {}
  const t = cleanTexts(texts)
  const type = s0.type || report.report_type
  const typeLabel = REPORT_TYPES[type]?.label || 'Report'
  const brand = s0.brandName || report.name || ''
  const period = s0.period?.label || report.period_label || ''
  const prevLabel = s0.prev?.label || 'periode lalu'
  const isStore = type === 'store_monthly' || type === 'store_custom'
  const isCampaign = type === 'campaign'
  const on = new Set(visiblePages(s0, report.show).map(p => p.id))
  const right = `${brand} · ${period}`

  const pptx = new Pptx()
  pptx.defineLayout({ name: 'WIDE', width: W, height: 7.5 })
  pptx.layout = 'WIDE'
  pptx.author = 'SellerOS'
  pptx.title = report.name || `${typeLabel} · ${period}`
  let no = 0
  const slide = (title) => { const s = pptx.addSlide(); header(s, ++no, title, right); footer(s, brand); return s }

  // ── Cover ──
  {
    const s = pptx.addSlide()
    s.background = { color: C.bg }
    s.addShape('ellipse', { x: 10.6, y: -1.6, w: 4.4, h: 4.4, fill: { color: '151B36' }, line: { type: 'none' } })
    s.addShape('ellipse', { x: 11.8, y: 5.9, w: 3.0, h: 3.0, fill: { color: '131834' }, line: { type: 'none' } })
    s.addShape('rect', { x: 0.9, y: 2.02, w: 0.5, h: 0.055, fill: { color: C.blue }, line: { type: 'none' } })
    s.addText(`REPORT ${typeLabel.toUpperCase()}`, { x: 0.9, y: 2.18, w: 11.5, h: 0.5, fontSize: 14, bold: true, color: C.blueSoft, charSpacing: 3, fontFace: FONT })
    s.addText(isCampaign && s0.campaign?.name ? s0.campaign.name : brand, { x: 0.9, y: 2.68, w: 11.5, h: 1.1, fontSize: isCampaign ? 36 : 44, bold: true, color: C.white, fontFace: FONT, fit: 'shrink' })
    s.addText(isCampaign ? `${brand} · dibandingkan ${prevLabel}` : `Dibandingkan ${prevLabel}`, { x: 0.9, y: 3.78, w: 11.5, h: 0.6, fontSize: 20, color: C.body, fontFace: FONT })
    s.addShape('roundRect', { x: 0.9, y: 4.55, w: 4.2, h: 0.52, rectRadius: 0.26, fill: { color: C.pillBg }, line: { type: 'none' } })
    s.addText(`Periode  ${period}`, { x: 0.9, y: 4.55, w: 4.2, h: 0.52, fontSize: 13, bold: true, color: C.pillText, align: 'center', fontFace: FONT })
    s.addShape('rect', { x: 0, y: 6.6, w: W, h: 0.05, fill: { color: C.blue }, line: { type: 'none' } })
    const built = s0.builtAt ? new Date(s0.builtAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : ''
    s.addText(`Angka dibekukan ${built}${report.created_by_name ? ` · disusun ${report.created_by_name}` : ''} · SellerOS`,
      { x: 0.9, y: 6.85, w: 11.5, h: 0.4, fontSize: 11, color: C.faint, fontFace: FONT })
  }

  // ── Ringkasan ──
  if (on.has('ringkasan')) {
    const s = slide('Ringkasan')
    const kpis = s0.kpis || []
    const n = Math.min(6, kpis.length), gap = 0.18, cw = (12.13 - gap * (n - 1)) / Math.max(1, n)
    kpis.slice(0, 6).forEach((k, i) => kpiCard(s, 0.6 + i * (cw + gap), 1.3, cw, k))
    s.addText('RINGKASAN', { x: 0.6, y: 3.0, w: 5, h: 0.35, fontSize: 11, bold: true, color: C.blueSoft, charSpacing: 2, fontFace: FONT })
    s.addShape('roundRect', { x: 0.6, y: 3.4, w: 12.13, h: 3.4, rectRadius: 0.08, fill: { color: C.panel }, line: { color: C.stroke, width: 0.75 } })
    if (t.summary.trim()) {
      s.addText(t.summary, { x: 0.85, y: 3.6, w: 11.6, h: 3.0, fontSize: 15, color: C.body, valign: 'top', fontFace: FONT, lineSpacingMultiple: 1.25 })
    } else {
      s.addText('Ringkasan belum diisi tim.', { x: 0.85, y: 3.6, w: 11.6, h: 0.5, fontSize: 13, italic: true, color: C.faint, fontFace: FONT })
    }
  }

  // ── Hasil: KPI vs lalu + laba-rugi ──
  if (on.has('hasil')) {
    const s = slide('Hasil')
    table(s, ['Metrik', period, prevLabel, 'Selisih'],
      (s0.kpis || []).map(k => {
        const d = deltaRun(k.cur, k.prev, k.unit, k.goodDown)
        return [k.label, { text: fmtVal(k.cur, k.unit, { full: true }), bold: true, color: C.white }, fmtVal(k.prev, k.unit, { full: true }), { text: d.text, color: d.color }]
      }),
      { y: 1.3, w: 6.2, colW: [2.3, 1.5, 1.5, 0.9], fontSize: 10 })
    s.addText('LABA-RUGI SEDERHANA (ESTIMASI)', { x: 7.05, y: 1.3, w: 5.7, h: 0.35, fontSize: 11, bold: true, color: C.blueSoft, charSpacing: 2, fontFace: FONT })
    const rows = (s0.pnl?.rows || []).map(r => {
      const neg = r.kind === 'cost'
      const v = (x) => (isNum(x) ? `${neg ? '(' : ''}${fmtRpRingkas(x)}${neg ? ')' : ''}` : NA)
      const d = deltaRun(r.cur, r.prev, 'rp', neg)
      return [{ text: r.label, bold: r.kind === 'total' }, { text: v(r.cur), bold: r.kind === 'total', color: !isNum(r.cur) ? C.muted : neg ? C.red : C.white }, v(r.prev), { text: d.text, color: d.color }]
    })
    table(s, ['Uraian', period, prevLabel, 'Selisih'], rows, { x: 7.05, y: 1.75, w: 5.68, colW: [2.3, 1.25, 1.25, 0.88], fontSize: 10, rowH: 0.42 })
    const note = `${s0.pnl?.note || ''}${isNum(s0.pnl?.marginCoverage) ? ` Cakupan margin: ${pct01(s0.pnl.marginCoverage, 0)} omzet.` : ''}`
    s.addText(note, { x: 7.05, y: 4.0, w: 5.68, h: 0.9, fontSize: 9.5, italic: true, color: C.muted, valign: 'top', fontFace: FONT })
  }

  // ── Tren & sumber ──
  if (on.has('tren')) {
    const s = slide('Tren & sumber')
    const weeks = s0.trend?.weeks || []
    s.addText(String(s0.trend?.title || '').toUpperCase(), { x: 0.6, y: 1.25, w: 7, h: 0.35, fontSize: 11, bold: true, color: C.blueSoft, charSpacing: 2, fontFace: FONT })
    if (weeks.some(w => isNum(w.cur) || isNum(w.prev))) {
      const labels = weeks.map(w => w.label.split(' (')[0])
      const series = [{ name: period, labels, values: weeks.map(w => (isNum(w.cur) ? Math.round(w.cur / 1e4) / 100 : 0)) }]
      if (weeks.some(w => isNum(w.prev))) series.push({ name: prevLabel, labels, values: weeks.map(w => (isNum(w.prev) ? Math.round(w.prev / 1e4) / 100 : 0)) })
      s.addChart(pptx.ChartType.line, series, {
        x: 0.6, y: 1.65, w: 7.2, h: 4.9, chartColors: [C.blue, C.muted], lineSize: 2.5, lineDataSymbolSize: 7,
        showLegend: true, legendPos: 'b', legendColor: C.body, legendFontFace: FONT,
        catAxisLabelColor: C.body, valAxisLabelColor: C.muted, valAxisLabelFormatCode: '#,##0',
        valGridLine: { color: C.stroke, size: 0.5 }, catGridLine: { style: 'none' },
        showValue: true, dataLabelColor: C.white, dataLabelFontSize: 9, dataLabelFormatCode: '#,##0.0',
        showTitle: true, title: 'Rp juta', titleColor: C.muted, titleFontSize: 10,
      })
    } else emptyNote(s, 'tidak ada data mingguan.')
    s.addText(String(s0.sources?.title || '').toUpperCase(), { x: 8.1, y: 1.25, w: 4.6, h: 0.35, fontSize: 11, bold: true, color: C.blueSoft, charSpacing: 2, fontFace: FONT })
    const src = s0.sources?.rows || []
    if (src.length) {
      table(s, ['Sumber', period, 'Porsi', 'vs lalu'], src.map(r => {
        const d = deltaRun(r.cur, r.prev, 'rp')
        return [r.label, fmtRpRingkas(r.cur), pct01(r.share), { text: d.text, color: d.color }]
      }), { x: 8.1, y: 1.65, w: 4.63, colW: [1.35, 1.2, 0.9, 1.18], fontSize: 10.5, rowH: 0.42 })
    }
  }

  // ── Produk ──
  if (on.has('produk')) {
    const s = slide('Produk')
    const top = (s0.products?.top || []).slice(0, isStore ? 8 : 10)
    if (!top.length) emptyNote(s, 'tidak ada penjualan produk di periode ini.')
    else {
      const ads = type === 'ads_gmvmax'
      const head = isCampaign
        ? ['Varian', 'Omzet', `vs ${prevLabel.split(' ')[0]}`, 'Porsi', 'Unit', 'Harga aktual', 'Margin']
        : ['Produk', 'Omzet', `vs ${prevLabel.split(' ')[0]}`, 'Porsi', 'Pesanan', ads ? 'Biaya iklan' : 'Batal', ads ? 'ROAS' : 'Kelas']
      table(s, head,
        top.map(p => {
          const d = deltaRun(p.gmv, p.prevGmv, 'rp')
          const base = [short(p.name, 70), { text: fmtRpRingkas(p.gmv), bold: true, color: C.white }, { text: d.text, color: d.color }, pct01(p.share)]
          if (isCampaign) {
            return [...base, fmtAngka(p.units), isNum(p.price) ? fmtRpRingkas(p.price) : '—',
              { text: isNum(p.margin) ? `${Math.round(p.margin)}%` : '—', color: isNum(p.margin) && p.margin < 0 ? C.red : C.body }]
          }
          return [...base, fmtAngka(p.orders),
            ads ? (isNum(p.cost) ? fmtRpRingkas(p.cost) : '—') : (isNum(p.cancelRate) ? `${Math.round(p.cancelRate)}%` : '—'),
            ads ? fmtVal(p.roas, 'x', { dense: true }) : (p.abc || '—')]
        }),
        { y: 1.3, colW: [5.0, 1.35, 1.2, 0.95, 1.05, 1.38, 1.2], fontSize: 10, rowH: 0.4 })
    }
    if (isStore) {
      const q = s0.products?.quadrant
      const y = 5.15
      if (!q) s.addText(`Kuadran: ${NA} — data Kuadran bulan ini belum di-import.`, { x: 0.6, y, w: 12.1, h: 0.4, fontSize: 11, italic: true, color: C.faint, fontFace: FONT })
      else {
        const cw = (12.13 - 0.18 * 3) / 4
        ;[1, 2, 3, 4].forEach((qq, i) => {
          const g = q.groups.find(x => x.q === qq) || { count: 0, gmv: 0, top: [] }
          const x = 0.6 + i * (cw + 0.18)
          s.addShape('roundRect', { x, y, w: cw, h: 1.65, rectRadius: 0.08, fill: { color: C.card }, line: { color: C.stroke, width: 0.75 } })
          s.addText(QUAD[qq], { x: x + 0.12, y: y + 0.08, w: cw - 0.24, h: 0.3, fontSize: 9.5, bold: true, color: C.blueSoft, fontFace: FONT })
          s.addText(`${g.count} produk · ${fmtRpRingkas(g.gmv)}`, { x: x + 0.12, y: y + 0.4, w: cw - 0.24, h: 0.35, fontSize: 13, bold: true, color: C.white, fontFace: FONT })
          s.addText(g.top.map(x2 => short(x2.name, 38)).join('\n') || '—', { x: x + 0.12, y: y + 0.78, w: cw - 0.24, h: 0.8, fontSize: 9, color: C.muted, valign: 'top', fontFace: FONT })
        })
      }
    }
  }

  // ── Iklan ──
  if (on.has('iklan')) {
    const s = slide('Iklan')
    const a = s0.ads
    if (!a) emptyNote(s, 'tidak ada data GMV Max di periode ini.')
    else {
      const vrow = (v) => [short(v.title || `Video ${v.videoId}`, 30), short(acct(v.account), 16), fmtRpRingkas(v.revenue), fmtRpRingkas(v.cost), fmtVal(v.roas, 'x', { dense: true })]
      s.addText('VIDEO TERBAIK', { x: 0.6, y: 1.2, w: 6, h: 0.3, fontSize: 10.5, bold: true, color: C.blueSoft, charSpacing: 2, fontFace: FONT })
      const none = (x, y, text) => s.addText(text, { x, y, w: 6, h: 0.3, fontSize: 10, italic: true, color: C.faint, fontFace: FONT })
      if (a.best.length) table(s, ['Video', 'Kreator', 'Omzet', 'Biaya', 'ROAS'], a.best.map(vrow), { y: 1.5, w: 6.0, colW: [2.35, 1.25, 0.85, 0.9, 0.65], fontSize: 8.5, rowH: 0.32 })
      else none(0.6, 1.5, 'Belum ada video beromzet.')
      s.addText('VIDEO BOROS', { x: 6.73, y: 1.2, w: 6, h: 0.3, fontSize: 10.5, bold: true, color: C.red, charSpacing: 2, fontFace: FONT })
      if (a.worst.length) table(s, ['Video', 'Kreator', 'Omzet', 'Biaya', 'ROAS'], a.worst.map(vrow), { x: 6.73, y: 1.5, w: 6.0, colW: [2.35, 1.25, 0.85, 0.9, 0.65], fontSize: 8.5, rowH: 0.32 })
      else none(6.73, 1.5, 'Tidak ada video boros.')
      const crow = (c) => [short(acct(c.account), 26), String(c.videoCount), fmtRpRingkas(c.revenue), fmtVal(c.roas, 'x', { dense: true })]
      s.addText('KREATOR MENANG', { x: 0.6, y: 3.65, w: 6, h: 0.3, fontSize: 10.5, bold: true, color: C.green, charSpacing: 2, fontFace: FONT })
      if (a.winners.length) table(s, ['Kreator', 'Video', 'Omzet', 'ROAS'], a.winners.map(crow), { y: 3.95, w: 6.0, colW: [2.9, 0.8, 1.3, 1.0], fontSize: 9, rowH: 0.3 })
      else none(0.6, 3.95, 'Belum ada kreator di atas ambang ROAS bagus.')
      s.addText('KREATOR RUGI', { x: 6.73, y: 3.65, w: 6, h: 0.3, fontSize: 10.5, bold: true, color: C.red, charSpacing: 2, fontFace: FONT })
      if (a.losers.length) table(s, ['Kreator', 'Video', 'Omzet', 'ROAS'], a.losers.map(crow), { x: 6.73, y: 3.95, w: 6.0, colW: [2.9, 0.8, 1.3, 1.0], fontSize: 9, rowH: 0.3 })
      else none(6.73, 3.95, 'Tidak ada kreator rugi.')
      const tags = a.actions.byTag.map(x => `${tagLabel(x.tag)} ${x.n}`).join(' · ')
      s.addText([
        { text: `Tindakan optimasi: ${fmtAngka(a.actions.count)}`, options: { bold: true, color: C.white } },
        { text: tags ? `  (${tags})` : '', options: { color: C.muted } },
        { text: `   ·   Ambang ROAS bagus ≥ ${a.thresholds.roasGood}x, buruk < ${a.thresholds.roasBad}x, lantai spend ${fmtRpRingkas(a.thresholds.spendFloor)}`, options: { color: C.faint } },
      ], { x: 0.6, y: 6.15, w: 12.1, h: 0.5, fontSize: 10, fontFace: FONT })
    }
  }

  // ── Kerja tim ──
  if (on.has('tim')) {
    const s = slide('Kerja tim')
    const tm = s0.team
    if (!tm?.total) emptyNote(s, 'tidak ada catatan Next To-do di periode ini.')
    else {
      const k = [['Catatan kerja', tm.total], ['Selesai', tm.selesai], ['Ditunda', tm.tunda], ['Naik ke Owner', tm.naik]]
      const cw = (12.13 - 0.18 * 3) / 4
      k.forEach(([label, v], i) => kpiCard(s, 0.6 + i * (cw + 0.18), 1.3, cw, { label, unit: 'num', cur: v }))
      table(s, ['PIC', 'Selesai', 'Tunda', 'Naik'], tm.people.slice(0, 8).map(p => [p.nama, p.selesai, p.tunda, p.naik]),
        { y: 2.95, w: 6.0, colW: [3.0, 1.0, 1.0, 1.0], fontSize: 10.5 })
      const c = tm.cek || {}
      table(s, ['Cek 7 hari', 'Jumlah'], [['Membaik', c.membaik ?? 0], ['Belum membaik', c.belum ?? 0], ['Menunggu data', c.menunggu ?? 0], ['Tak terukur', c.takTerukur ?? 0]],
        { x: 6.73, y: 2.95, w: 6.0, colW: [4.0, 2.0], fontSize: 10.5 })
    }
  }

  // ── Hal penting & rencana ──
  if (on.has('ringkasan') || on.has('rencana')) {
    const s = slide('Hal penting & rencana')
    s.addText('HAL PENTING', { x: 0.6, y: 1.3, w: 5.8, h: 0.35, fontSize: 11, bold: true, color: C.blueSoft, charSpacing: 2, fontFace: FONT })
    bullets(s, textLines(t.insights), { x: 0.6, y: 1.75, w: 5.85, h: 4.9, empty: 'Hal penting belum diisi tim.' })
    s.addText('RENCANA PERIODE BERIKUTNYA', { x: 6.9, y: 1.3, w: 5.8, h: 0.35, fontSize: 11, bold: true, color: C.blueSoft, charSpacing: 2, fontFace: FONT })
    bullets(s, textLines(t.plan), { x: 6.9, y: 1.75, w: 5.83, h: 4.2, empty: 'Rencana belum diisi tim.' })
    if (t.notes.trim()) s.addText(`Catatan: ${short(t.notes, 300)}`, { x: 6.9, y: 6.0, w: 5.83, h: 0.8, fontSize: 10, italic: true, color: C.muted, valign: 'top', fontFace: FONT })
  }

  // ── Penutup ──
  {
    const s = pptx.addSlide()
    s.background = { color: C.bg }
    s.addText('Terima kasih', { x: 0.9, y: 2.6, w: 11.5, h: 1.1, fontSize: 44, bold: true, color: C.white, fontFace: FONT })
    const warn = s0.warnings || []
    s.addText(warn.length ? warn.map(w => `• ${w}`).join('\n') : 'Semua sumber data tersedia untuk periode ini.',
      { x: 0.9, y: 3.9, w: 11.5, h: 2.2, fontSize: 12, color: warn.length ? C.amber : C.muted, valign: 'top', fontFace: FONT })
    s.addShape('rect', { x: 0, y: 6.6, w: W, h: 0.05, fill: { color: C.blue }, line: { type: 'none' } })
    s.addText(`${brand} · ${typeLabel} · ${period}`, { x: 0.9, y: 6.85, w: 11.5, h: 0.4, fontSize: 11, color: C.faint, fontFace: FONT })
  }
  return pptx
}

/** Nama file aman: "Report Iklan GMV Max · 1–26 Okt 2026.pptx" → tanpa karakter terlarang. */
export const deckFileName = (name) => `${String(name || 'Report').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 120)}.pptx`
