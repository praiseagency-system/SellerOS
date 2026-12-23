import { useId, useRef, useState } from 'react'
import {
  Upload, CheckCircle2, Plus,
  BookOpen, AlertCircle, X
} from 'lucide-react'
import { pesanError } from '../components/ui/feedback'
import { useQuadrant } from '../contexts/QuadrantContext'
import ImportPreviewModal from '../components/ImportPreviewModal'
import { previewImportFile } from '../utils/importPreview'
import { useLang } from '../contexts/LanguageContext'
import { PlatformIcon } from '../components/PlatformIcon'
import MonthPicker from '../components/MonthPicker'

// Warna platform dari token (index.css): Shopee oranye, TikTok cyan — dulu
// Shopee biru di sini tapi oranye di tempat lain. Pilihan aktif = latar tipis
// + teks warna platform, bukan isian penuh.
const PLATFORMS = [
  { id: 'shopee', label: 'Shopee', active: 'bg-shopee/10 text-shopee border-shopee/40' },
  { id: 'tiktok', label: 'TikTok', active: 'bg-tiktok/10 text-tiktok border-tiktok/40' },
]

// Pesan parser kita sudah berbahasa Indonesia & spesifik (kolom/sheet yang
// hilang) → tampilkan apa adanya. Pesan lain (library xlsx, jaringan) bahasa
// Inggris mentah → kalimat yang menjelaskan apa yang harus dilakukan.
function pesanImport(e) {
  const m = e?.message || ''
  if (/tidak|kolom|sheet|kosong|gunakan|ditemukan|header/i.test(m)) return m
  return pesanError('File tidak bisa dibaca. Pastikan ini file ekspor asli (.xlsx/.csv) dari Seller Center dan belum diubah.', e)
}

const MONTHS_ID = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember']

// Impor Kuadran hanya per BULAN (opsi mingguan dihapus). value "2026-05".
function buildPeriod(value) {
  if (!value) return null
  const [y, m] = value.split('-')
  return { label: `${MONTHS_ID[+m - 1]} ${y}`, periodValue: value, periodDays: 30 }
}

export default function ImportPage({ onImported, embedded = false }) {
  const { handleUpload, isLoading, error, sessions } = useQuadrant()
  const { t } = useLang()

  const [platform, setPlatform] = useState('shopee')
  const periodType = 'bulanan'   // Impor Kuadran hanya per bulan
  const [periodInput, setPeriodInput] = useState('')
  const [perf, setPerf] = useState(null)
  const [iklan, setIklan] = useState(null)
  const [iklanFiles, setIklanFiles] = useState([])
  const [localErr, setLocalErr] = useState(null)
  const [previewData, setPreviewData] = useState(null)   // hasil parse, belum disimpan

  const fileRef = useRef(null)
  const adRef = useRef(null)
  const [drag, setDrag] = useState(false)
  const perfId = useId()
  const adId = useId()
  const reasonId = useId()

  const isTikTok = platform === 'tiktok'
  const period = buildPeriod(periodInput)
  const ready = !!perf && !!period
  const steps = [1, 2, 3, 4, 5].map(n => t(`import.${isTikTok ? 'tiktok' : 'shopee'}.s${n}`))

  function addAdFiles(list) {
    const arr = Array.from(list)
    setIklanFiles(prev => {
      const seen = new Set(prev.map(f => f.name))
      return [...prev, ...arr.filter(f => !seen.has(f.name))]
    })
  }

  // Tahap 1: parse & tampilkan preview. TIDAK menyimpan.
  async function submit() {
    setLocalErr(null)
    if (!perf) { setLocalErr(t('import.errNoFile')); return }
    if (!period) { setLocalErr(t('import.errNoPeriod')); return }
    try {
      const data = await previewImportFile(perf, platform)
      setPreviewData(data)
    } catch (e) {
      setLocalErr(pesanImport(e))
    }
  }

  // Tahap 2: user menekan Konfirmasi Import — baru data disimpan.
  async function confirmImport() {
    const ok = await handleUpload({
      platform,
      perf,
      iklan: isTikTok ? null : iklan,
      iklanFiles: isTikTok ? iklanFiles : [],
      periodLabel: period.label,
      periodValue: period.periodValue,
      periodDays: period.periodDays,
      periodType,
    })
    setPreviewData(null)
    if (ok) onImported?.()
  }

  // Alasan tombol Import nonaktif — ditampilkan di bawah tombol, bukan
  // dibiarkan abu tanpa penjelasan.
  const reason = !period ? t('import.errNoPeriod') : !perf ? t('import.errNoFile') : null
  const clearPerf = () => { setPerf(null); if (fileRef.current) fileRef.current.value = '' }

  const replacing = !!(period && sessions?.some(s =>
    s.platform === platform && s.periodValue === period.periodValue))

  return (
    <div className={embedded ? 'p-5' : 'px-4 sm:px-6 py-5 sm:py-6 max-w-3xl'}>
      {previewData && (
        <ImportPreviewModal data={previewData} replacing={replacing}
          onConfirm={confirmImport}
          onBack={() => setPreviewData(null)}
          onCancel={() => setPreviewData(null)} />
      )}

      {/* Panduan DI ATAS form (dulu di bawah — dibaca setelah gagal). */}
      <div className="mb-5 bg-accent/5 border border-accent/15 rounded-2xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <BookOpen className="w-4 h-4 text-blue-400" aria-hidden="true" />
          <h2 className="font-semibold text-ink-strong text-sm">{t('import.howTitle')}</h2>
        </div>
        <ol className="space-y-1.5 text-sm text-ink-muted list-decimal list-inside">
          {steps.map((s, i) => <li key={i}>{s}</li>)}
        </ol>
        <p className="text-xs text-ink-faint mt-3 pt-3 border-t border-accent/15">
          {t('import.footer')}
        </p>
      </div>

      {/* Form card */}
      <div className={embedded
        ? 'space-y-6'
        : 'bg-surface border border-line/8 rounded-2xl p-6 space-y-6'}>

        {/* Platform */}
        <div>
          <p className="text-sm font-semibold text-ink mb-2" id={`${perfId}-pl`}>{t('import.platform')}</p>
          <div className="flex gap-2" role="group" aria-labelledby={`${perfId}-pl`}>
            {PLATFORMS.map(p => (
              <button key={p.id} type="button" aria-pressed={platform === p.id}
                onClick={() => { setPlatform(p.id); clearPerf(); setIklan(null); setIklanFiles([]) }}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border transition-colors ${
                  platform === p.id ? p.active : 'border-line/10 text-ink-muted hover:border-line/20'
                }`}>
                <PlatformIcon id={p.id} />{p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Periode Bulan */}
        <div>
          <p className="text-sm font-semibold text-ink mb-2">{t('import.periodMonth')}</p>
          <div className="flex items-center gap-3 flex-wrap">
            <div className="w-64">
              <MonthPicker
                value={{ mode: 'month', month: periodInput || null }}
                onChange={v => setPeriodInput(v.month || '')}
                align="left"
                placeholder="Pilih bulan"
              />
            </div>
            {period && (
              <span className="text-xs text-ink-muted">→ {t('import.savedAs')} <span className="text-ink font-medium">{period.label}</span></span>
            )}
          </div>
        </div>

        {/* File Data — <label> + input sr-only: bisa difokus Tab dan dibuka
            Enter/Spasi (dulu div onClick, tak terjangkau keyboard). */}
        <div>
          <p className="text-sm font-semibold text-ink mb-2">
            {isTikTok ? t('import.fileTikTok') : t('import.filePerf')}
            <span className="text-blue-400 ml-1.5 text-xs font-normal">{t('import.required')}</span>
          </p>
          <label
            htmlFor={perfId}
            onDragOver={e => { e.preventDefault(); setDrag(true) }}
            onDragLeave={() => setDrag(false)}
            onDrop={e => { e.preventDefault(); setDrag(false); setPerf(e.dataTransfer.files[0]) }}
            className={`block border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors
              focus-within:ring-2 focus-within:ring-accent/60 focus-within:ring-offset-2 focus-within:ring-offset-surface
              ${perf ? 'border-success/40 bg-success/5'
                : drag ? 'border-accent/50 bg-accent/5'
                : 'border-line/10 hover:border-accent/40 hover:bg-fill/3'}`}
          >
            <input id={perfId} ref={fileRef} type="file" accept=".xlsx,.xls,.csv,.tsv" className="sr-only"
              onChange={e => setPerf(e.target.files[0] || null)} />
            {perf ? (
              <span className="flex items-center justify-center gap-2 min-w-0">
                <CheckCircle2 className="w-5 h-5 text-success flex-shrink-0" aria-hidden="true" />
                <span className="text-sm text-ink font-medium truncate" title={perf.name}>{perf.name}</span>
                <button type="button" onClick={e => { e.preventDefault(); e.stopPropagation(); clearPerf() }}
                  aria-label={`Hapus file ${perf.name}`}
                  className="ml-1 w-7 h-7 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-fill/5 flex-shrink-0">
                  <X className="w-4 h-4" />
                </button>
              </span>
            ) : (
              <>
                <Upload className="w-7 h-7 text-ink-faint mx-auto mb-2" aria-hidden="true" />
                <span className="block text-sm text-ink-muted">{t('import.dragDrop')} <span className="text-blue-400 font-medium">{t('import.chooseFile')}</span></span>
                <span className="block text-xs text-ink-faint mt-1">{t('import.format')}</span>
              </>
            )}
          </label>
        </div>

        {/* Ads (optional) */}
        <div>
          <p className="text-sm font-semibold text-ink mb-2">
            {isTikTok ? t('import.adTikTok') : t('import.adShopee')}
            <span className="text-ink-muted ml-1.5 text-xs font-normal">{t('import.optionalRoas')}</span>
          </p>
          {isTikTok ? (
            <div>
              {iklanFiles.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {iklanFiles.map((f, i) => (
                    <span key={i} className="flex items-center gap-1 bg-success/10 border border-success/20 rounded px-2 py-1 text-xs text-ink">
                      <span className="truncate max-w-[160px]" title={f.name}>{f.name.replace(/\.xlsx?$/i, '')}</span>
                      <button type="button" onClick={() => setIklanFiles(prev => prev.filter((_, j) => j !== i))}
                        aria-label={`Hapus file ${f.name}`}
                        className="w-5 h-5 flex items-center justify-center rounded text-ink-muted hover:text-ink">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <label htmlFor={adId}
                className="inline-flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg border border-dashed border-line/15 text-ink-muted hover:border-accent/40 hover:text-ink transition-colors cursor-pointer focus-within:ring-2 focus-within:ring-accent/60">
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />{iklanFiles.length ? t('import.addCampaign') : t('import.addCampaignFirst')}
                <input id={adId} ref={adRef} type="file" accept=".xlsx,.xls" multiple className="sr-only"
                  onChange={e => { addAdFiles(e.target.files); e.target.value = '' }} />
              </label>
            </div>
          ) : (
            <label htmlFor={adId}
              className={`block border border-dashed rounded-xl px-4 py-3 cursor-pointer text-xs transition-colors focus-within:ring-2 focus-within:ring-accent/60 ${
                iklan ? 'border-success/30 bg-success/5' : 'border-line/10 hover:border-accent/40'
              }`}>
              <input id={adId} ref={adRef} type="file" accept=".csv" className="sr-only"
                onChange={e => setIklan(e.target.files[0] || null)} />
              {iklan ? (
                <span className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-success flex-shrink-0" aria-hidden="true" />
                  <span className="text-ink truncate flex-1" title={iklan.name}>{iklan.name}</span>
                  <button type="button"
                    onClick={e => { e.preventDefault(); e.stopPropagation(); setIklan(null); if (adRef.current) adRef.current.value = '' }}
                    aria-label={`Hapus file ${iklan.name}`}
                    className="w-6 h-6 flex items-center justify-center rounded text-ink-muted hover:text-ink flex-shrink-0">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ) : (
                <span className="text-ink-muted">{t('import.pickAdCsv')}</span>
              )}
            </label>
          )}
        </div>

        {/* Error — role="alert" supaya diumumkan pembaca layar */}
        {(localErr || error) && (
          <div role="alert" className="flex items-start gap-2 bg-danger/10 border border-danger/20 rounded-xl p-3">
            <AlertCircle className="w-4 h-4 text-danger flex-shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-sm text-ink">{localErr || error}</p>
          </div>
        )}

        {/* Submit */}
        <div>
          <button type="button" onClick={submit} disabled={!ready || isLoading}
            aria-describedby={reason ? reasonId : undefined}
            className={`w-full flex items-center justify-center gap-2 py-3 rounded-xl font-semibold text-sm transition-colors ${
              ready && !isLoading
                ? 'bg-accent text-white hover:bg-accent-hover'
                : 'bg-fill/5 text-ink-faint cursor-not-allowed'
            }`}>
            {isLoading
              ? <><div className="w-4 h-4 border-2 border-current/40 border-t-current rounded-full animate-spin" aria-hidden="true" />{t('import.processing').replace(/\.\.\.$/, '…')}</>
              : <><Upload className="w-4 h-4" aria-hidden="true" />{t('import.submit')}</>}
          </button>
          {reason && !isLoading && (
            <p id={reasonId} className="text-xs text-ink-faint mt-2 text-center">{reason}</p>
          )}
          <p className="sr-only" aria-live="polite">{isLoading ? 'Memproses file…' : ''}</p>
        </div>
      </div>
    </div>
  )
}
