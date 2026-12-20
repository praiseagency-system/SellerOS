import { TableScroll } from '../components/ui/DataTable'
import { useState } from 'react'
import QuadrantChart from '../components/QuadrantChart'
import QuadrantTableView from '../components/QuadrantTableView'
import ProductTable from '../components/ProductTable'
import QuadrantSummary from '../components/QuadrantSummary'
import FunnelView from '../components/FunnelView'
import TrendView from '../components/TrendView'
import PriorityView from '../components/PriorityView'
// MovementView & ActionView TIDAK dihapus: keduanya masih dipakai jalur lama
// (sesi tunggal tanpa agregasi) dan dipertahankan sampai jalur itu ikut pindah.
import MovementView from '../components/MovementView'
import MappingManager from '../components/MappingManager'
import { useQuadrant } from '../contexts/QuadrantContext'
import { useLang } from '../contexts/LanguageContext'
import { CONVERSION_BENCHMARKS, fmtNum } from '../utils/quadrantUtils'
import {
  LayoutGrid, Settings2, X,
  TrendingUp, Upload, Filter, History, ListChecks
} from 'lucide-react'
import SegmentedControl from '../components/ui/SegmentedControl'
import Button from '../components/ui/Button'
import { fmtDesimal } from '../utils/format'

// Angka ambang CR referensi: 0.75 → "0,75", 3 → "3".
const fmtCr = (v) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 })
const inputCls = 'bg-fill/5 border border-line/10 rounded px-2 py-1 text-base sm:text-xs text-ink-strong num focus:outline-none focus:ring-1 focus:ring-accent'

function EmptyState({ onGoImport }) {
  const { t } = useLang()
  return (
    <div className="flex flex-col items-center justify-center h-full text-center p-8">
      <div className="w-20 h-20 rounded-3xl bg-fill/3 border border-line/8 flex items-center justify-center mb-5">
        <TrendingUp className="w-9 h-9 text-ink-faint" aria-hidden="true" />
      </div>
      <h3 className="text-lg font-semibold text-ink-muted mb-2">{t('quadrant.empty.title')}</h3>
      <p className="text-sm text-ink-faint max-w-xs leading-relaxed">
        {t('quadrant.empty.desc')}
      </p>
      <Button variant="primary" icon={Upload} onClick={onGoImport} className="mt-6">
        {t('nav.import.label')}
      </Button>
    </div>
  )
}

// Import Kuadran pindah ke menu Import Data terpusat (2026-12-03): tombol di
// sini membuka menu itu dengan tipe "Kuadran Traffic" terpilih.
export default function QuadrantPage({ onNavigate }) {
  const {
    hasData, platform, platformLabels,
    productsWithQuadrant, filteredProducts,
    settings, effectiveSettings, trafficThreshold, updateSetting,
    activeTab, setActiveTab, activeQuadrant, setActiveQuadrant,
    isCompareMode,
    effMarketplace, setMarketplace, availablePlatforms, derivedMeta,
    refreshMappings, setManualBenchmark, manualBenchmarks,
    trendViews, periodValue, priorities, createPriorityFor, updatePriorityStatus,
    isLegacyMapping,
  } = useQuadrant()
  const { t } = useLang()

  const [showBenchmark, setShowBenchmark] = useState(false)
  const goImport = () => onNavigate?.('import', { tipe: 'kuadran' })
  const [showMapping, setShowMapping] = useState(false)
  // View di dalam tab Kuadran + mode perbandingan. Keduanya TIDAK menyentuh
  // filter marketplace/periode, jadi berpindah view tak mereset apa pun.
  const [quadrantView, setQuadrantView] = useState('visual')   // visual | tabel
  const [compareOn, setCompareOn] = useState(true)

  // Empat tab. Chart & Tabel turun jadi view di dalam Kuadran; Perubahan
  // melebur ke Tren; Aksi berganti nama jadi Prioritas.
  const TABS = [
    { id: 'kuadran',   label: t('quadrant.tab.kuadran'), icon: LayoutGrid },
    { id: 'funnel',    label: 'Funnel',                  icon: Filter },
    { id: 'tren',      label: 'Tren',                    icon: History },
    { id: 'prioritas', label: 'Prioritas',               icon: ListChecks },
  ]
  // Tab lama tetap bisa dibuka (mis. state tersimpan) dan dipetakan ke yang baru.
  const LEGACY_TAB = { chart: 'kuadran', tabel: 'kuadran', perubahan: 'tren', aksi: 'prioritas' }
  const currentTab = LEGACY_TAB[activeTab] || activeTab
  const currentView = activeTab === 'tabel' ? 'tabel' : (activeTab === 'chart' ? 'visual' : quadrantView)

  // Mode gabungan memakai definisi yang sebanding antar-marketplace, jadi
  // labelnya bukan "Impresi" atau "Pengunjung" milik salah satu platform.
  const trafficName = effMarketplace === 'all'
    ? 'Qualified Traffic'
    : (platformLabels[effMarketplace]?.traffic || platformLabels[platform]?.traffic)

  return (
    // Frame disamakan dgn section GMV Max (2026-07-12): kontainer p-6 max-w-7xl,
    // panel jadi kartu rounded — bukan workbench edge-to-edge lagi.
    <div className="px-4 sm:px-6 py-5 sm:py-6 space-y-4">

      {/* Toolbar — hanya bila ada data. Saat kosong, EmptyState di bawah sudah
          menjelaskan + memberi tombol; dulu pesan kosong tampil dua kali. */}
      {hasData && (
      <div className="flex items-center gap-2 flex-wrap">
            <SegmentedControl ariaLabel="Tampilan Kuadran" value={currentTab} onChange={setActiveTab}
              options={TABS.map(({ id, label, icon }) => ({ value: id, label, icon }))} />

            <div className="flex items-center gap-1.5 ml-auto">
              <Button size="sm" variant="primary" icon={Upload} onClick={goImport}>
                {t('nav.import.label')}
              </Button>
              <Button size="sm" variant="secondary" icon={Settings2}
                onClick={() => setShowBenchmark(s => !s)}
                aria-expanded={showBenchmark}
                className={showBenchmark ? '!bg-fill/10 !border-line/20 !text-ink-strong' : ''}>
                {t('quadrant.benchmark')}
              </Button>
            </div>
      </div>
      )}

      {/* Sesi aktif memakai mapping lama (< v3): metrik bisa memakai fallback.
          Data lama TIDAK diubah — user diarahkan import ulang. */}
      {hasData && isLegacyMapping && (
        <div className="px-4 py-3 rounded-xl tone-warning border flex items-start gap-3 flex-wrap" role="status">
          <p className="text-xs text-warning-fg flex-1 min-w-[260px]">
            <span className="text-2xs font-semibold px-1.5 py-0.5 rounded-md bg-warning/20 text-warning-fg mr-1.5">Mapping Lama</span>
            Data periode ini menggunakan mapping lama. Beberapa metrik seperti Traffic Produk, Pengguna Tambah Keranjang,
            Pembeli, dan Rasio Konversi mungkin menggunakan fallback. Import ulang periode ini untuk mendapatkan perhitungan terbaru.
          </p>
          <button type="button" onClick={goImport}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-warning/40 text-warning-fg hover:bg-warning/15 transition-colors flex-shrink-0">
            Import Ulang Periode Ini
          </button>
        </div>
      )}

      {/* Benchmark panel */}
      {showBenchmark && hasData && (
        <div className="bg-surface rounded-2xl border border-line/10 p-4 shadow-sm">
          <div className="flex flex-wrap gap-8 items-start">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-ink-muted uppercase tracking-wide">Traffic</p>
              <div className="flex items-end gap-3 flex-wrap">
                <div>
                  <p className="block text-xs text-ink-faint mb-1" id="bm-periode">Periode</p>
                  <SegmentedControl size="sm" ariaLabel="Periode ambang traffic" value={settings.periodDays}
                    onChange={d => updateSetting('periodDays', d)}
                    options={[7, 14, 30].map(d => ({ value: d, label: `${d} hari` }))} />
                </div>
                <div>
                  <label htmlFor="bm-target-harian" className="block text-xs text-ink-faint mb-1">Target Harian</label>
                  <input id="bm-target-harian" type="number" value={settings.targetHarian}
                    onChange={e => updateSetting('targetHarian', Math.max(1, Number(e.target.value)))}
                    className={`${inputCls} w-20`}
                    min={1} step={5} />
                </div>
                <div>
                  <p className="text-xs text-ink-faint">Ambang</p>
                  <p className="font-bold text-ink-strong num">{fmtNum(trafficThreshold)}
                    <span className="text-xs font-normal text-ink-muted ml-1">{trafficName} / {settings.periodDays} hari</span>
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold text-ink-muted uppercase tracking-wide">Konversi</p>
              <div className="flex items-start gap-4">
                <div>
                  <label htmlFor="bm-batas-cr" className="block text-xs text-ink-faint mb-1">Batas CR</label>
                  <div className="flex items-center gap-1.5">
                    <input id="bm-batas-cr" type="number" value={settings.conversionThreshold}
                      onChange={e => updateSetting('conversionThreshold', Number(e.target.value))}
                      className={`${inputCls} w-20`}
                      min={0} step={0.25} />
                    <span className="text-xs text-ink-muted">%</span>
                  </div>
                </div>
                <div>
                  <p className="text-xs text-ink-faint mb-1">Referensi harga</p>
                  <TableScroll>
                  <table className="text-xs">
                    <tbody>
                      {CONVERSION_BENCHMARKS.map(b => (
                        <tr key={b.label} className={settings.conversionThreshold === b.cr ? 'text-accent font-semibold' : 'text-ink-faint'}>
                          <td className="pr-4">{b.label}</td>
                          <td className="num text-right">≥ {fmtCr(b.cr)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </TableScroll>
                </div>
              </div>
            </div>
            {/* Ambang manual per mode marketplace — menang atas median otomatis. */}
            <div className="space-y-3">
              <p className="text-xs font-semibold text-ink-muted uppercase tracking-wide">
                Ambang mode {effMarketplace === 'all' ? 'Semua' : (platformLabels[effMarketplace]?.name || effMarketplace)}
              </p>
              <p className="text-2xs text-ink-faint max-w-xs leading-relaxed">
                Kosongkan untuk kembali ke {effMarketplace === 'all' ? 'median otomatis' : 'target harian'}.
                Ambang disimpan terpisah per marketplace.
              </p>
              <div className="flex items-end gap-2 flex-wrap">
                <div>
                  <label htmlFor="mb-traffic" className="block text-xs text-ink-faint mb-1">Traffic ≥</label>
                  <input type="number" min={0} defaultValue={manualBenchmarks?.[effMarketplace]?.trafficThreshold ?? ''}
                    id="mb-traffic"
                    className={`${inputCls} w-24`} />
                </div>
                <div>
                  <label htmlFor="mb-cr" className="block text-xs text-ink-faint mb-1">CR ≥ (%)</label>
                  <input type="number" min={0} step={0.25} defaultValue={manualBenchmarks?.[effMarketplace]?.conversionThreshold ?? ''}
                    id="mb-cr"
                    className={`${inputCls} w-24`} />
                </div>
                <Button size="sm" variant="primary"
                  onClick={() => {
                    const tv = document.getElementById('mb-traffic')?.value
                    const cv = document.getElementById('mb-cr')?.value
                    const ok = tv !== '' && cv !== '' && tv != null && cv != null
                    setManualBenchmark(effMarketplace, ok ? { trafficThreshold: Number(tv), conversionThreshold: Number(cv) } : null)
                  }}>
                  Terapkan
                </Button>
              </div>
            </div>

            <button type="button" onClick={() => setShowBenchmark(false)} aria-label="Tutup panel benchmark"
              className="ml-auto self-start w-8 h-8 -m-1.5 flex items-center justify-center rounded-lg text-ink-faint hover:text-ink hover:bg-fill/5 transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Pemilih marketplace — "Semua" menggabungkan produk lintas platform
          lewat pencocokan nama (rupiah & pesanan dijumlah, rasio tidak). */}
      {availablePlatforms.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-ink-faint" aria-hidden="true">Marketplace:</span>
          <SegmentedControl size="sm" ariaLabel="Marketplace" value={effMarketplace} onChange={setMarketplace}
            options={[
              ...(availablePlatforms.length > 1 ? [{ value: 'all', label: 'Semua' }] : []),
              ...availablePlatforms.map(id => ({ value: id, label: platformLabels[id]?.name || id })),
            ]} />
          {derivedMeta && effMarketplace === 'all' && (
            <>
              <span className="text-2xs text-ink-faint">
                {derivedMeta.matched} produk cocok di 2 marketplace · {derivedMeta.single} hanya di satu
              </span>
              <button type="button" onClick={() => setShowMapping(true)}
                className="text-2xs font-semibold text-blue-400 hover:underline">
                Atur mapping{derivedMeta.suggestions?.length ? ` (${derivedMeta.suggestions.length} usulan)` : ''}
              </button>
            </>
          )}
          {derivedMeta?.benchmark && (
            <span className="ml-auto text-2xs text-ink-faint num" title="Ambang penentu High/Low pada mode ini">
              Ambang: {derivedMeta.benchmark.source === 'manual' ? 'manual'
                : derivedMeta.benchmark.source === 'auto_median' ? `median ${derivedMeta.benchmark.pool ?? 0} produk` : 'target harian'}
              {' · '}traffic {fmtNum(derivedMeta.benchmark.trafficThreshold)}
              {' · '}CR {derivedMeta.benchmark.conversionThreshold != null ? `${fmtDesimal(derivedMeta.benchmark.conversionThreshold, 2)}%` : '—'}
            </span>
          )}
          {derivedMeta?.coverage && !derivedMeta.coverage.isAligned && (
            <span className="text-2xs text-amber-300" title={`Periode tak sama di: ${derivedMeta.coverage.partial.join(', ')}`}>
              periode antar-marketplace tak sama
            </span>
          )}
        </div>
      )}

      {/* Summary bar */}
      {hasData && (
        <div>
          <QuadrantSummary
            products={productsWithQuadrant}
            activeQuadrant={activeQuadrant}
            onQuadrantClick={q => setActiveQuadrant(prev => prev === q ? null : q)}
          />
        </div>
      )}

      {/* Content */}
      <div>
        {!hasData ? (
          <EmptyState onGoImport={goImport} />
        ) : (
          <>
            {currentTab === 'kuadran' && (
              <div className="space-y-3">
                {/* View toggle + mode perbandingan. Filter marketplace & periode
                    berada di luar sini, jadi tak ikut ter-reset. */}
                {/* Satu gaya pemilih untuk semua "pilih satu" di halaman ini
                    (dulu tiga gaya: bar tab, pil biru penuh, pil abu). */}
                <div className="flex items-center gap-2 flex-wrap">
                  <SegmentedControl size="sm" ariaLabel="Tampilan peta" value={currentView} onChange={setQuadrantView}
                    options={[{ value: 'visual', label: 'Visual' }, { value: 'tabel', label: 'Tabel' }]} />
                  {isCompareMode && (
                    <SegmentedControl size="sm" ariaLabel="Mode perbandingan" value={compareOn ? 'banding' : 'ini'}
                      onChange={v => setCompareOn(v === 'banding')}
                      options={[{ value: 'ini', label: 'Periode ini' }, { value: 'banding', label: 'Bandingkan periode sebelumnya' }]} />
                  )}
                </div>

                {currentView === 'visual' ? (
                  <>
                    <QuadrantTableView products={productsWithQuadrant} isCompare={isCompareMode && compareOn}
                      trafficLabel={trafficName} dark />
                    {effMarketplace !== 'all' && (
                      <div className="bg-surface rounded-2xl border border-line/10 p-4 shadow-sm">
                        <QuadrantChart products={productsWithQuadrant} settings={effectiveSettings} dark />
                      </div>
                    )}
                  </>
                ) : (
                  <ProductTable products={filteredProducts} activeQuadrant={activeQuadrant}
                    trafficLabel={trafficName} onReset={goImport}
                    crThreshold={(derivedMeta?.benchmark || effectiveSettings)?.conversionThreshold} dark />
                )}
              </div>
            )}
            {currentTab === 'funnel' && (
              <FunnelView products={filteredProducts} benchmark={derivedMeta?.benchmark || effectiveSettings} />
            )}
            {currentTab === 'tren' && (
              <>
                <TrendView views={trendViews} manualBenchmark={manualBenchmarks?.[effMarketplace] || null} onGoImport={goImport} />
                {isCompareMode && compareOn && (
                  <div className="mt-3"><MovementView products={productsWithQuadrant} dark /></div>
                )}
              </>
            )}
            {currentTab === 'prioritas' && (
              <PriorityView
                products={filteredProducts}
                benchmark={derivedMeta?.benchmark || effectiveSettings}
                marketplaceMode={effMarketplace}
                periodValue={periodValue}
                savedItems={priorities}
                onCreateLog={createPriorityFor}
                onUpdate={updatePriorityStatus}
              />
            )}
          </>
        )}
      </div>

      {showMapping && (
        <MappingManager
          suggestions={derivedMeta?.suggestions || []}
          merged={productsWithQuadrant.filter(p => p.merged)}
          onClose={() => setShowMapping(false)}
          onChanged={refreshMappings}
        />
      )}

    </div>
  )
}
