// Overview — command center SellerOS, 3 domain: GMV Max Ads (affiliate),
// Performa Toko (marketplace sendiri), Kuadran Traffic. Read-only dari
// GmvMaxContext + QuadrantContext + loadStore (per-workspace). Dirender di
// dalam GmvMaxProvider (App.jsx) & QuadrantProvider (Layout).
//
// Redesign Pikat Tahap 3 (2026-12-02): tiap domain jadi SectionCard (judul di
// dalam kartu + tombol Buka) berisi KpiCard bertile ikon; angka diringkas
// ("Rp 12,3 Jt", angka penuh di tooltip); pemilih periode GMV Max pindah ke
// kanan atas judul halaman. Data & perhitungan tidak berubah.
import { useState, useEffect, useMemo } from 'react'
import {
  TrendingUp, Wallet, ShoppingCart, Gauge, Rocket, Building2, LayoutGrid,
  Calculator, Package, Megaphone, ArrowRight, Loader2, AlertTriangle, Receipt, Users, Wrench,
} from 'lucide-react'
import { useGmvMax } from '../contexts/GmvMaxContext'
import { useQuadrant } from '../contexts/QuadrantContext'
import { fmtRoasX } from '../components/gmvmax/ui'
import { KpiCard, SectionCard, PeriodChip, Button, IconTile, SkeletonKpi } from '../components/ui'
import GmvPeriodControl from '../components/gmvmax/GmvPeriodControl'
import { fmtRpRingkas, fmtRp, fmtAngka } from '../utils/format'
import { loadStore } from '../data/storeDataset'
import { computeStore } from '../utils/storeAnalytics'
import { QUADRANT_CONFIG } from '../utils/quadrantUtils'

// KpiCard di dalam SectionCard: BARIS ANGKA tanpa kartu (audit UI 2026-12-20 —
// dulu kartu di dalam kartu: dua lapis border/latar untuk satu angka). Ikon
// bernada netral; warna dipakai untuk makna (delta), bukan dekorasi.
const INNER = '!bg-transparent !border-0 !shadow-none !p-0'

function OpenButton({ onClick }) {
  return (
    <Button size="sm" variant="ghost" onClick={onClick} className="!text-blue-400 hover:!text-blue-300">
      Buka <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
    </Button>
  )
}

// Ajakan import kalau domain belum ada data.
function EmptyDomain({ text, cta, onClick }) {
  return (
    <div className="rounded-xl border border-dashed border-line/15 px-4 py-4 flex items-center gap-3">
      <p className="text-sm text-ink-faint flex-1">{text}</p>
      <Button size="sm" variant="primary" onClick={onClick}>{cta}</Button>
    </div>
  )
}

export default function OverviewPage({ onNavigate }) {
  const { typeTotals: tt, prev, periodName, campaigns, hasData: hasGmv, loading, loadFailed, firstDataLoading, retryLoad } = useGmvMax()
  const { productsWithQuadrant, hasData: hasQuad } = useQuadrant()

  // Data toko (per-workspace, async). null = sedang dimuat.
  const [store, setStore] = useState(null)
  // Gagal dimuat ≠ kosong: timeout (57014) dulu tampil sebagai "Belum ada data toko".
  const [storeErr, setStoreErr] = useState(false)
  const [storeTick, setStoreTick] = useState(0)
  useEffect(() => {
    let active = true
    loadStore({ force: storeTick > 0 })
      .then(s => { if (active) { setStore(s || { files: [], lines: [] }); setStoreErr(false) } })
      .catch(() => { if (active) { setStore({ files: [], lines: [] }); setStoreErr(true) } })
    return () => { active = false }
  }, [storeTick])

  const storeStats = useMemo(
    () => (store && store.lines?.length ? computeStore(store.lines) : null),
    [store])

  // Hitung sebaran kuadran (1=HT·HC, 2=LT·HC, 3=HT·LC, 4=LT·LC).
  const quad = useMemo(() => {
    const c = { 1: 0, 2: 0, 3: 0, 4: 0 }
    for (const p of productsWithQuadrant) if (c[p.quadrant] != null) c[p.quadrant]++
    return c
  }, [productsWithQuadrant])

  if (loading) {
    return <div className="flex items-center justify-center py-32" role="status" aria-label="Memuat ringkasan"><Loader2 className="w-6 h-6 text-accent animate-spin" aria-hidden="true" /></div>
  }
  const pt = prev?.typeTotals

  return (
    <div className="px-4 sm:px-6 py-5 sm:py-6 space-y-5">
      {hasGmv && <GmvPeriodControl />}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* ── GMV Max Ads (affiliate) ─────────────────────────────── */}
        <SectionCard icon={Rocket} title="GMV Max Ads"
          subtitle={hasGmv ? (prev ? `dibanding ${prev.name}` : 'Iklan GMV Max TikTok Shop') : null}
          right={hasGmv && <>
            {periodName && <PeriodChip>{periodName}</PeriodChip>}
            <OpenButton onClick={() => onNavigate?.('gmv_dashboard')} />
          </>}
        >
          {loadFailed ? (
            <EmptyDomain text="Data GMV Max gagal dimuat — server sedang lambat, datanya tidak hilang."
              cta="Coba lagi" onClick={retryLoad} />
          ) : firstDataLoading ? (
            <div className="grid grid-cols-2 gap-3" role="status" aria-label="Memuat data GMV Max">
              {[0, 1, 2, 3].map(i => <SkeletonKpi key={i} />)}
            </div>
          ) : hasGmv ? (
            <div className="grid grid-cols-2 gap-x-4 gap-y-5">
              <KpiCard className={INNER} icon={TrendingUp} tone="muted" label="Total GMV"
                value={fmtRpRingkas(tt.all.revenue)} valueTitle={fmtRp(tt.all.revenue)}
                cur={tt.all.revenue} prev={pt?.all.revenue} fmtDelta={fmtRpRingkas} />
              <KpiCard className={INNER} icon={Wallet} tone="muted" label="Ad Spend"
                value={fmtRpRingkas(tt.all.cost)} valueTitle={fmtRp(tt.all.cost)}
                cur={tt.all.cost} prev={pt?.all.cost} fmtDelta={fmtRpRingkas} goodDown />
              <KpiCard className={INNER} icon={Gauge} tone="muted" label="ROAS"
                value={fmtRoasX(tt.all.roas)}
                sub={tt.all.cost > 0 ? `dari spend ${fmtRpRingkas(tt.all.cost)}` : null} />
              <KpiCard className={INNER} icon={ShoppingCart} tone="muted" label="Orders"
                value={fmtAngka(tt.all.orders)} sub={`${fmtAngka(campaigns.length)} campaign aktif`}
                cur={tt.all.orders} prev={pt?.all.orders} fmtDelta={fmtAngka} />
            </div>
          ) : (
            <EmptyDomain text="Belum ada data GMV Max — import export creative TikTok Shop."
              cta="Import" onClick={() => onNavigate?.('import', { tipe: 'gmvmax' })} />
          )}
        </SectionCard>

        {/* ── Performa Toko (marketplace sendiri) ──────────────────── */}
        <SectionCard icon={Building2} title="Performa Toko"
          subtitle={storeStats ? storeStats.marketplaces.slice(0, 3).map(m => `${m.name} ${Math.round(m.share)}%`).join(' · ') : null}
          right={storeStats && <OpenButton onClick={() => onNavigate?.('performance')} />}
        >
          {store == null ? (
            <div className="grid grid-cols-2 gap-3" role="status" aria-label="Memuat data toko">
              {[0, 1, 2, 3].map(i => <SkeletonKpi key={i} />)}
            </div>
          ) : storeStats ? (
            <div className="grid grid-cols-2 gap-x-4 gap-y-5">
              <KpiCard className={INNER} icon={TrendingUp} tone="muted" label="GMV Toko"
                value={fmtRpRingkas(storeStats.overview.gmv)} valueTitle={fmtRp(storeStats.overview.gmv)} />
              <KpiCard className={INNER} icon={Package} tone="muted" label="Pesanan"
                value={fmtAngka(storeStats.overview.orders)} />
              <KpiCard className={INNER} icon={Receipt} tone="muted" label="AOV"
                value={fmtRp(storeStats.overview.aov)} sub="nilai rata-rata per pesanan" />
              <KpiCard className={INNER} icon={Users} tone="muted" label="Pembeli"
                value={fmtAngka(storeStats.overview.buyers)} />
            </div>
          ) : storeErr ? (
            <EmptyDomain text="Data toko gagal dimuat — server sedang lambat, datanya tidak hilang."
              cta="Coba lagi" onClick={() => { setStore(null); setStoreTick(t => t + 1) }} />
          ) : (
            <EmptyDomain text="Belum ada data toko — import export pesanan Shopee / TikTok."
              cta="Import" onClick={() => onNavigate?.('import', { tipe: 'toko' })} />
          )}
        </SectionCard>
      </div>

      {/* ── Kuadran Traffic ──────────────────────────────────────── */}
      <SectionCard icon={LayoutGrid} title="Kuadran Traffic"
        subtitle={hasQuad ? 'Sebaran produk menurut traffic & konversi' : null}
        right={hasQuad && <OpenButton onClick={() => onNavigate?.('quadrant')} />}
      >
        {hasQuad ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <div className="lg:col-span-2 grid grid-cols-2 gap-3">
              {/* Urutan = posisi di peta (atas: traffic tinggi). Nama kuadran
                  dari QUADRANT_CONFIG — sama dengan halaman Kuadran. */}
              <QuadCell q={3} n={quad[3]} />
              <QuadCell q={1} n={quad[1]} />
              <QuadCell q={4} n={quad[4]} />
              <QuadCell q={2} n={quad[2]} />
            </div>
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-4 flex items-start gap-3">
              <IconTile icon={AlertTriangle} tone="amber" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink-strong mb-1">Perlu perhatian</p>
                <p className="text-sm text-ink-muted leading-relaxed">
                  {quad[3] > 0
                    ? <><b className="text-amber-400">{fmtAngka(quad[3])} produk</b> di kuadran “{QUADRANT_CONFIG[3].short}” — traffic tinggi tapi konversi rendah — cek harga / halaman produk.</>
                    : 'Tak ada produk traffic-tinggi konversi-rendah. Kuadran sehat.'}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <EmptyDomain text="Belum ada data kuadran — import data performa produk marketplace."
            cta="Import" onClick={() => onNavigate?.('import', { tipe: 'kuadran' })} />
        )}
      </SectionCard>

      {/* ── Alat lain ────────────────────────────────────────────── */}
      <section>
        <h2 className="text-sm font-bold text-ink-strong flex items-center gap-1.5 mb-3">
          <Wrench className="w-4 h-4 text-blue-500" aria-hidden="true" /> Alat
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { id: 'calculator', icon: Calculator, tone: 'indigo', title: 'Kalkulator Marketplace', desc: 'Hitung margin & profit per produk' },
            { id: 'products', icon: Package, tone: 'cyan', title: 'Produk', desc: 'Kelola & pantau kesehatan produk' },
            { id: 'campaign', icon: Megaphone, tone: 'orange', title: 'Campaign Pricing', desc: 'Rencanakan harga event campaign' },
          ].map(m => (
            <button key={m.id} type="button" onClick={() => onNavigate?.(m.id)}
              className="group bg-surface rounded-xl border border-line/10 shadow-card p-4 flex items-center gap-3 text-left hover-lift hover:border-accent/40">
              <IconTile icon={m.icon} tone={m.tone} />
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-ink-strong truncate">{m.title}</span>
                <span className="block text-xs text-ink-faint truncate">{m.desc}</span>
              </span>
              <ArrowRight className="w-4 h-4 text-ink-faint group-hover:text-accent group-hover:translate-x-0.5 transition-[color,transform] flex-shrink-0" aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}

// Sel kuadran: warna & nama dari QUADRANT_CONFIG (satu sumber; dulu Q2 biru
// di sini tapi cyan di halaman Kuadran). Sumbu traffic/konversi tetap terbaca
// lewat baris kecil kedua.
function QuadCell({ q, n }) {
  const cfg = QUADRANT_CONFIG[q]
  return (
    <div className="rounded-xl border border-line/10 bg-fill/[0.03] p-3">
      <p className="text-xs flex items-center gap-1.5">
        <span className={`text-2xs font-bold px-1.5 py-px rounded ${cfg.tone}`}>Q{q}</span>
        <span className="font-semibold text-ink truncate">{cfg.short}</span>
      </p>
      <p className="text-2xs text-ink-faint mt-0.5 truncate">{cfg.label}</p>
      <p className="text-2xl font-bold text-ink-strong num leading-tight mt-1">
        {fmtAngka(n)} <span className="text-xs font-medium text-ink-faint">produk</span>
      </p>
    </div>
  )
}
