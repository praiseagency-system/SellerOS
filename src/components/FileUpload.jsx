import { useId, useRef, useState } from 'react'
import { Upload, FileSpreadsheet, CheckCircle2, AlertCircle, ArrowRight, GitCompare, BarChart2, X } from 'lucide-react'
import { PlatformIcon } from './PlatformIcon'

const PLATFORMS = [
  {
    id: 'shopee',
    label: 'Shopee',
    // Token platform (index.css): Shopee oranye — dulu biru di sini.
    active: 'bg-shopee/10 text-shopee border-shopee/50',
    files: [
      { key: 'perf',  label: 'Data Performa Produk', required: true,  accept: '.xlsx,.xls,.csv', hint: 'Seller Center → Performa Toko → Produk → Performa Produk → Download' },
      { key: 'iklan', label: 'Data Iklan Shopee',    required: false, accept: '.csv',             hint: 'Iklan Shopee → Laporan → Data Keseluruhan Iklan → Download CSV' },
    ],
  },
  {
    id: 'tiktok',
    label: 'TikTok Shop',
    active: 'bg-tiktok/10 text-tiktok border-tiktok/50',
    files: [
      { key: 'perf', label: 'Products Card List', required: true, accept: '.xlsx,.xls,.csv', hint: 'Seller Center → Analitik Produk → Kartu Produk → Export' },
    ],
  },
]

function UploadZone({ label, hint, required, accept, file, onFile }) {
  const ref = useRef(null)
  const id = useId()
  const [dragging, setDragging] = useState(false)
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold text-ink">{label}</span>
        {required
          ? <span className="text-xs bg-accent/15 text-blue-400 px-1.5 py-0.5 rounded-full">Wajib</span>
          : <span className="text-xs bg-fill/5 text-ink-muted px-1.5 py-0.5 rounded-full">Opsional</span>}
      </div>
      {/* <label> + input sr-only: bisa difokus Tab & dibuka Enter/Spasi. */}
      <label
        htmlFor={id}
        onDragOver={e => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); onFile(e.dataTransfer.files[0]) }}
        className={`block border-2 border-dashed rounded-xl p-3 text-center cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-accent/60
          ${file ? 'border-success/40 bg-success/5' : dragging ? 'border-accent/60 bg-accent/5' : 'border-line/10 hover:border-accent/40 hover:bg-fill/5'}`}
      >
        <input id={id} ref={ref} type="file" accept={accept} className="sr-only" aria-describedby={`${id}-hint`}
          onChange={e => onFile(e.target.files[0] || null)} />
        {file ? (
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-success flex-shrink-0" aria-hidden="true" />
            <span className="text-xs font-medium text-ink truncate flex-1" title={file.name}>{file.name}</span>
            <button type="button" onClick={e => { e.preventDefault(); e.stopPropagation(); onFile(null); if (ref.current) ref.current.value = '' }}
              aria-label={`Hapus file ${file.name}`}
              className="w-6 h-6 flex items-center justify-center rounded text-ink-muted hover:text-ink flex-shrink-0">
              <X className="w-3.5 h-3.5" />
            </button>
          </span>
        ) : (
          <span className="flex items-center justify-center gap-2 py-1">
            <Upload className="w-3.5 h-3.5 text-ink" aria-hidden="true" />
            <span className="text-xs text-ink-muted">Klik atau drop</span>
          </span>
        )}
      </label>
      <p id={`${id}-hint`} className="text-xs text-ink-muted leading-snug">{hint}</p>
    </div>
  )
}

function PeriodeBlock({ label, accent, fileKeys, files, setFiles, platformFiles }) {
  return (
    <div className={`space-y-3 p-4 rounded-xl border ${accent}`}>
      <div className="flex items-center gap-2">
        <div className={`w-2 h-2 rounded-full ${accent.includes('accent') ? 'bg-accent' : 'bg-fill/40'}`} aria-hidden="true" />
        <span className={`text-xs font-bold uppercase tracking-wide ${accent.includes('accent') ? 'text-blue-400' : 'text-ink-muted'}`}>
          {label}
        </span>
      </div>
      {platformFiles.map(f => (
        <UploadZone key={f.key} label={f.label} hint={f.hint} required={f.required} accept={f.accept}
          file={files[fileKeys[f.key]]}
          onFile={v => setFiles(prev => ({ ...prev, [fileKeys[f.key]]: v }))} />
      ))}
    </div>
  )
}

export default function FileUpload({ onUpload, isLoading, error, pendingPrevSession, onClearPending }) {
  const [platform, setPlatform] = useState('shopee')
  const [mode, setMode] = useState('single')
  const [files, setFiles] = useState({})

  const plat = PLATFORMS.find(p => p.id === platform)

  // Check if ready to submit
  const ready = mode === 'single'
    ? !!files.perf
    : (!!files.perf && !!files.prevPerf)

  function handleSubmit() {
    if (!ready) return
    onUpload({
      platform,
      mode,
      perf:     files.perf  || null,
      iklan:    files.iklan || null,
      prevPerf: files.prevPerf  || null,
      prevIklan: files.prevIklan || null,
    })
  }

  // Reset files when platform changes
  function switchPlatform(id) {
    setPlatform(id)
    setFiles({})
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-transparent">
      <div className="w-full max-w-2xl">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-blue-600/15 mb-3">
            <FileSpreadsheet className="w-6 h-6 text-blue-500" />
          </div>
          <h1 className="text-xl font-bold text-ink-strong">Kuadran Traffic Conversion</h1>
          <p className="text-ink-muted mt-1 text-sm">Pilih platform dan upload data untuk memulai analisis</p>
        </div>

        {/* Banner: comparing from history */}
        {pendingPrevSession && (
          <div className="tone-violet rounded-2xl px-4 py-3 flex items-center gap-3 mb-4">
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold">Membandingkan dengan sesi tersimpan</p>
              <p className="text-xs text-ink-muted truncate mt-0.5">Periode Lalu: <strong>{pendingPrevSession.label}</strong></p>
            </div>
            <button type="button" onClick={onClearPending} aria-label="Batalkan perbandingan" className="flex-shrink-0 hover:opacity-80">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="bg-surface rounded-2xl border border-line/8 shadow-xl p-5 space-y-4">

          {/* Platform selector */}
          <div>
            <p className="text-xs font-semibold text-ink-muted uppercase tracking-wide mb-2">Platform</p>
            <div className="flex gap-2">
              {PLATFORMS.map(p => (
                <button key={p.id} type="button" aria-pressed={platform === p.id} onClick={() => switchPlatform(p.id)}
                  className={`flex items-center gap-2 flex-1 justify-center py-2.5 rounded-xl text-sm font-semibold border-2 transition-colors ${
                    platform === p.id
                      ? p.active
                      : 'border-line/10 text-ink-muted hover:border-line/20 bg-fill/5'
                  }`}>
                  <PlatformIcon id={p.id} />{p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-line/10" />

          {/* Mode toggle */}
          <div>
            <p className="text-xs font-semibold text-ink-muted uppercase tracking-wide mb-2">Mode</p>
            <div className="flex gap-2">
              {[
                { id: 'single',  label: 'Satu Periode',           icon: BarChart2 },
                { id: 'compare', label: 'Bandingkan Dua Periode',  icon: GitCompare },
              ].map(({ id, label, icon: Icon }) => (
                <button key={id} type="button" aria-pressed={mode === id} onClick={() => { setMode(id); setFiles({}) }}
                  className={`flex items-center gap-2 flex-1 justify-center py-2 rounded-xl text-sm font-medium border transition-colors ${
                    mode === id
                      ? 'bg-fill/10 text-ink-strong border-line/20'
                      : 'border-line/10 text-ink-muted hover:border-line/20 hover:text-ink'
                  }`}>
                  <Icon className="w-4 h-4" />{label}
                </button>
              ))}
            </div>
          </div>

          {/* Upload zones */}
          {mode === 'single' ? (
            <div className="space-y-4">
              {plat.files.map(f => (
                <UploadZone key={f.key} label={f.label} hint={f.hint} required={f.required} accept={f.accept}
                  file={files[f.key]}
                  onFile={v => setFiles(prev => ({ ...prev, [f.key]: v }))} />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <PeriodeBlock label="Periode Lalu" accent="bg-fill/3 border-line/8"
                fileKeys={{ perf: 'prevPerf', iklan: 'prevIklan' }}
                files={files} setFiles={setFiles} platformFiles={plat.files} />
              <PeriodeBlock label="Periode Ini" accent="bg-accent/5 border-accent/15"
                fileKeys={{ perf: 'perf', iklan: 'iklan' }}
                files={files} setFiles={setFiles} platformFiles={plat.files} />
            </div>
          )}

          {error && (
            <div role="alert" className="flex items-start gap-2 bg-danger/10 border border-danger/20 rounded-xl p-3">
              <AlertCircle className="w-4 h-4 text-danger flex-shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-xs text-ink">{error}</p>
            </div>
          )}

          <button type="button" onClick={handleSubmit} disabled={!ready || isLoading}
            className={`w-full flex items-center justify-center gap-2 py-3 rounded-xl font-semibold text-sm transition-colors ${
              ready && !isLoading
                ? 'bg-accent text-white shadow-sm hover:bg-accent-hover'
                : 'bg-fill/5 text-ink-faint cursor-not-allowed'
            }`}>
            {isLoading
              ? <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" aria-hidden="true" />Memproses…</>
              : <>{mode === 'compare' ? 'Bandingkan Periode' : 'Mulai Analisis'}<ArrowRight className="w-4 h-4" /></>
            }
          </button>
          {!ready && !isLoading && (
            <p className="text-xs text-ink-faint text-center -mt-2">
              {mode === 'compare' ? 'Pilih file data wajib untuk kedua periode dulu.' : 'Pilih file data wajib dulu.'}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
