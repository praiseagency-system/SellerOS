// Narasi AI Report (fase 2) — bagian MURNI: menyusun prompt dari snapshot beku
// dan membaca jawaban model. Tanpa SDK/jaringan supaya bisa diuji. Sisi server:
// api/report/narrative.js. Meniru src/lib/reports/ai-narrative-core.ts Pikat.
//
// Prinsip (sama dengan Pikat): model TIDAK menghitung apa pun. Semua angka dan
// nama datang dari snapshot yang sudah dibekukan; model hanya menulis narasi,
// memilih prioritas, dan menyusun saran tindakan. Akun kreator di luar snapshot
// = pelanggaran instruksi dan dibuang saat parse (stripUnknownMentions).
// Hasilnya TIDAK langsung disimpan: masuk ke editor teks report sebagai draft
// yang ditinjau tim sebelum report dikunci.

const jt = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n / 10_000) / 100 : null) // Rp juta, 2 desimal
const r1 = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 10) / 10 : null)
const pct = (x) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 1000) / 10 : null) // 0..1 → persen
const handle = (a) => (a ? `@${String(a).replace(/^@+/, '')}` : 'akun toko')

function kpiVal(k) {
  if (k.unit === 'rp') return { [`${k.key}_juta`]: jt(k.cur), [`${k.key}_lalu_juta`]: jt(k.prev) }
  return { [k.key]: r1(k.cur), [`${k.key}_lalu`]: r1(k.prev) }
}

/** Ringkasan snapshot untuk model — angka dibulatkan, daftar dipangkas. */
export function compactSnapshot(s) {
  const kpi = Object.assign({}, ...(s.kpis || []).map(kpiVal))
  const pnl = Object.fromEntries((s.pnl?.rows || []).map(r => [r.key, { ini_juta: jt(r.cur), lalu_juta: jt(r.prev) }]))
  const out = {
    brand: s.brandName,
    jenis: s.type === 'ads_gmvmax' ? 'Iklan GMV Max' : 'Bulanan Toko (Shopee + TikTok)',
    periode: s.period?.label, pembanding: s.prev?.available ? s.prev.label : null,
    kpi, satuan_kpi: Object.fromEntries((s.kpis || []).map(k => [k.key, k.unit === 'pct' ? 'persen' : k.unit === 'x' ? 'kali' : k.unit === 'rp' ? 'Rp juta' : 'jumlah'])),
    laba_rugi: pnl, cakupan_margin_pct: pct(s.pnl?.marginCoverage),
    mingguan: (s.trend?.weeks || []).map(w => ({ minggu: w.label, ini_juta: jt(w.cur), lalu_juta: jt(w.prev) })),
    sumber: (s.sources?.rows || []).map(r => ({ sumber: r.label, ini_juta: jt(r.cur), lalu_juta: jt(r.prev), porsi_pct: pct(r.share), pesanan: r.orders, ...(r.roas != null ? { roas: r1(r.roas) } : {}) })),
    produk_teratas: (s.products?.top || []).slice(0, 8).map(p => ({
      produk: p.name, omzet_juta: jt(p.gmv), lalu_juta: jt(p.prevGmv), porsi_pct: pct(p.share),
      ...(p.cancelRate != null ? { batal_pct: r1(p.cancelRate) } : {}), ...(p.roas != null ? { roas: r1(p.roas) } : {}),
    })),
    catatan_data: s.warnings || [],
  }
  if (s.products?.quadrant) {
    out.kuadran = s.products.quadrant.groups.map(g => ({ kuadran: g.q, produk: g.count, omzet_juta: jt(g.gmv), contoh: g.top.map(t => t.name) }))
  }
  if (s.ads) {
    const v = (x) => ({ video: x.title || x.videoId, kreator: handle(x.account), omzet_juta: jt(x.revenue), biaya_juta: jt(x.cost), roas: r1(x.roas) })
    const c = (x) => ({ kreator: handle(x.account), video: x.videoCount, omzet_juta: jt(x.revenue), biaya_juta: jt(x.cost), roas: r1(x.roas) })
    out.iklan = {
      ambang: s.ads.thresholds,
      ...(s.ads.totals ? { total: { biaya_juta: jt(s.ads.totals.cost), omzet_juta: jt(s.ads.totals.revenue), roas: r1(s.ads.totals.roas) } } : {}),
      video_terbaik: s.ads.best.map(v), video_boros: s.ads.worst.map(v),
      kreator_menang: s.ads.winners.map(c), kreator_rugi: s.ads.losers.map(c),
      tindakan_optimasi: { jumlah: s.ads.actions.count, per_jenis: s.ads.actions.byTag },
    }
  }
  if (s.team?.total) {
    out.kerja_tim = { catatan: s.team.total, selesai: s.team.selesai, tunda: s.team.tunda, naik_owner: s.team.naik, per_kategori: s.team.kategori, cek_7_hari: s.team.cek }
  }
  return out
}

/** Akun kreator yang boleh disebut — hanya yang ada di snapshot. */
export function allowedHandles(s) {
  const set = new Set()
  const add = (a) => { if (a) set.add(String(a).replace(/^@+/, '').toLowerCase()) }
  const ads = s?.ads
  if (ads) for (const list of [ads.best, ads.worst, ads.winners, ads.losers]) for (const x of list || []) add(x.account)
  for (const x of s?.appendix?.videos || []) add(x.account)
  return set
}

// @mention = '@' di awal kata (bukan bagian email). Akun di data bisa berupa
// nama tampilan berspasi ("Toko Contoh"), jadi yang dicek: adakah akun di daftar
// yang menjadi AWALAN teks sesudah '@' (yang terpanjang menang). Tidak ada →
// kata sesudah '@' diganti penanda.
export function stripUnknownMentions(text, allowed) {
  const names = [...allowed].sort((a, b) => b.length - a.length)
  const s = String(text)
  let out = '', i = 0
  while (i < s.length) {
    const at = s.indexOf('@', i)
    if (at === -1) { out += s.slice(i); break }
    out += s.slice(i, at)
    const before = at === 0 ? ' ' : s[at - 1]
    if (!/[\s(“"'•]/.test(before)) { out += '@'; i = at + 1; continue } // bagian email/kata lain
    const rest = s.slice(at + 1)
    const low = rest.toLowerCase()
    // Batas akun: karakter sesudahnya bukan huruf/angka/_ — titik boleh asal
    // diikuti spasi/akhir teks (titik akhir kalimat, bukan bagian akun).
    const ends = (n) => { const a = rest[n.length] || '', b = rest[n.length + 1] || ''; return !/[A-Za-z0-9_]/.test(a) && !(a === '.' && /[A-Za-z0-9_]/.test(b)) }
    const hit = names.find(n => low.startsWith(n) && ends(n))
    if (hit) { out += `@${rest.slice(0, hit.length)}`; i = at + 1 + hit.length; continue }
    const word = /^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*/.exec(rest)
    if (!word) { out += '@'; i = at + 1; continue }
    out += '(kreator di luar data)'
    i = at + 1 + word[0].length
  }
  return out
}

const STYLE_RULES = `Gaya penulisan (pembacanya pemilik brand dan tim agensi):
- Bahasa Indonesia profesional, lugas, tanpa basa-basi dan tanpa emoji. Tanpa heading, tanpa markdown selain bullet "• " di awal baris.
- Setiap klaim harus menyebut angka dari DATA (Rp juta, persen, ROAS dalam x, jumlah pesanan). Jangan mengarang angka, nama produk, akun kreator, atau tanggal yang tidak ada di DATA.
- Akun kreator HANYA boleh diambil dari DATA (tulis persis seperti di data, mis. @akun). Jangan menyebut akun lain.
- Saran ditulis sebagai tindakan konkret: apa yang dikerjakan, oleh tim mana (marketplace/ads/konten), pada produk/video apa, dan kapan (acuannya periode setelah periode report).
- Nilai null = data tidak tersedia. Jangan menganggapnya nol; sebutkan data apa yang perlu dilengkapi bila itu penting.
- Laba-rugi adalah ESTIMASI dari margin Kalkulator; sebut "estimasi" dan perhatikan cakupan_margin_pct.`

export function buildNarrativePrompt(snapshot) {
  return `Kamu analis performa marketplace & iklan TikTok Shop/Shopee untuk agensi Praise. Tulis narasi report ${snapshot.type === 'ads_gmvmax' ? 'iklan GMV Max' : 'bulanan toko'} untuk brand ${snapshot.brandName || '(tanpa nama)'} periode ${snapshot.period?.label || ''} dari DATA di bawah. Jawab HANYA dengan satu objek JSON, tanpa teks lain, tanpa pagar kode.

${STYLE_RULES}

Aturan per bagian:
- summary: hasil periode ini, dibanding pembanding (bila ada), dan satu kalimat arah ke depan.
- insights: temuan yang MENJELASKAN angka (kenapa naik/turun, konsentrasi produk/sumber, efisiensi iklan, pembatalan), bukan mengulang angka saja.
- plan: prioritas periode berikutnya, urut dari dampak terbesar.

Bentuk jawaban (semua nilai string):
{"summary": "2–4 kalimat paragraf, maks 90 kata", "insights": "4–6 baris bullet, tiap baris diawali • , maks 25 kata per baris", "plan": "4–6 baris bullet tindakan konkret, tiap baris diawali • , maks 25 kata per baris"}

DATA (*_juta = Rp juta; *_pct = persen; null = data tidak tersedia):
${JSON.stringify(compactSnapshot(snapshot))}`
}

function cleanLines(v, maxLen = 4000) {
  if (typeof v !== 'string') return ''
  return v.replace(/\r/g, '')
    .split('\n')
    .map(l => l.replace(/^\s*[-*]\s+/, '• ').replace(/^#+\s*/, '').replace(/\*\*/g, '').trimEnd())
    .join('\n').trim().slice(0, maxLen)
}

/** Jawaban model → { summary, insights, plan }. null bila tak ada objek JSON terbaca. */
export function parseNarrativeJson(text, snapshot) {
  const t = String(text || '')
  const start = t.indexOf('{'), end = t.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  let o
  try { o = JSON.parse(t.slice(start, end + 1)) } catch { return null }
  if (!o || typeof o !== 'object') return null
  const allowed = allowedHandles(snapshot)
  const take = (k) => stripUnknownMentions(cleanLines(o[k]), allowed)
  const out = { summary: take('summary'), insights: take('insights'), plan: take('plan') }
  return out.summary || out.insights || out.plan ? out : null
}
