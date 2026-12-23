// Import Pesanan Toko (Performa Toko) — panel di menu Import Data terpusat.
// Dipindah apa adanya dari modal di StorePerformancePage (2026-12-03): alur
// 3 langkah platform → bulan → file, periksa dulu, baru simpan per file.
// Penyimpanan (saveFileBlob) membuang cache dataset, jadi Performa Toko
// memuat data baru saat dibuka.
import { useState, useRef, useEffect } from 'react'
import { Upload, FileSpreadsheet, X, AlertTriangle, BookOpen, ChevronDown, Check } from 'lucide-react'
import { ingestFile } from '../../utils/storeIngest'
import { loadStore, saveFileBlob, deleteFileBlob, clearStore } from '../../data/storeDataset'
import MonthPicker from '../MonthPicker'
import { PlatformIcon } from '../PlatformIcon'
import SegmentedControl from '../ui/SegmentedControl'
import { confirmDialog, toast, pesanError } from '../ui/feedback'

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const monthKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const monthLabel = (ym) => { const [y, m] = ym.split('-'); return `${MONTHS_ID[+m - 1]} ${y}` }
const PLATFORM_LABEL = { shopee: 'Shopee', tiktok: 'TikTok/Tokopedia' }
const supaErr = (e) => [e?.message, e?.code && `(${e.code})`, e?.hint].filter(Boolean).join(' ') || 'error tak dikenal'
const fmtNum = n => (typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('id-ID') : '—')
// Pesan parser (Indonesia, spesifik) apa adanya; pesan library mentah →
// kalimat yang menyarankan tindakan.
const pesanBaca = (e) => {
  const m = e?.message || ''
  if (/tidak|kolom|sheet|kosong|gunakan|ditemukan|header|format/i.test(m)) return m
  return pesanError('File tidak bisa dibaca — pastikan ini ekspor pesanan asli (.xlsx/.csv) dari Seller Center.', e)
}
const monthsSummary = (months) => {
  if (!months || !months.length) return '—'
  const s = [...months].sort()
  return s.length <= 2 ? s.join(', ') : `${s[0]} … ${s[s.length - 1]} (${s.length} bln)`
}

export default function StoreImportPanel() {
  const [store, setStore] = useState({ files: [], lines: [] })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [warning, setWarning] = useState(null)
  const [showFiles, setShowFiles] = useState(false)
  const [importMonth, setImportMonth] = useState(null)
  const [importPlatform, setImportPlatform] = useState(null)
  const [pending, setPending] = useState(null)
  const [done, setDone] = useState(null)
  const fileRef = useRef(null)

  // Daftar file terimport (riwayat) + deteksi "menggantikan file bernama sama".
  useEffect(() => {
    let active = true
    loadStore().then(s => { if (active) setStore(s) }).catch(e => { if (active) setError(`Gagal memuat riwayat file: ${supaErr(e)}`) })
    return () => { active = false }
  }, [])

  // Langkah 3a — baca & periksa file, BELUM disimpan. Hasilnya ditampilkan
  // sebagai ringkasan; data baru masuk setelah tombol "Import" diklik.
  async function handleFiles(fileList) {
    const files = Array.from(fileList || [])
    if (!files.length) return
    // Platform & bulan WAJIB dipilih dulu.
    if (!importPlatform) { setError('Pilih platform dulu.'); return }
    if (!importMonth) { setError('Pilih bulan dulu sebelum upload file.'); return }
    setBusy(true); setError(null); setWarning(null); setDone(null)
    try {
      const checked = []
      for (const f of files) {
        try {
          const res = await ingestFile(f)
          // Validasi platform: file harus sesuai marketplace yang dipilih.
          if (res.source !== importPlatform) { checked.push({ name: f.name, status: 'platform', source: res.source }); continue }
          // Hanya baris pesanan di bulan terpilih yang diimpor.
          const lines = res.lines.filter(l => monthKey(l.t) === importMonth)
          if (!lines.length) { checked.push({ name: f.name, status: 'nomonth', total: res.lines.length }); continue }
          const months = [...new Set(lines.map(l => monthKey(l.t)))]
          const replaces = store.files.some(x => x.name === f.name)
          checked.push({ name: f.name, status: 'ok', source: res.source, months, lines, total: res.lines.length, replaces })
        } catch (e) {
          checked.push({ name: f.name, status: 'error', message: pesanBaca(e) })
        }
      }
      setPending({ platform: importPlatform, month: importMonth, files: checked })
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  // Langkah 3b — simpan file yang lolos pemeriksaan.
  async function confirmImport() {
    const ok = (pending?.files || []).filter(f => f.status === 'ok')
    if (!ok.length) return
    setBusy(true); setError(null)
    try {
      for (const f of ok) {
        // Simpan per file (upsert 1 baris) — nama file jadi kunci.
        await saveFileBlob({ name: f.name, source: f.source, months: f.months, lines: f.lines })
      }
      setStore(await loadStore())
      const skipped = pending.files.length - ok.length
      setDone(`${ok.length} file diimport · ${fmtNum(ok.reduce((s, f) => s + f.lines.length, 0))} baris ${monthLabel(pending.month)}`
        + (skipped ? ` · ${skipped} file dilewati` : ''))
      setPending(null)
    } catch (e) {
      setError(pesanError('Gagal menyimpan file.', e))
    } finally {
      setBusy(false)
    }
  }

  async function handleRemove(name) {
    const ok = await confirmDialog({
      title: 'Hapus file ini?',
      message: <>Pesanan dari <span className="font-semibold text-ink">{name}</span> akan hilang dari Performa Toko. File bisa diimport ulang kapan saja.</>,
      confirmLabel: 'Hapus file', danger: true,
    })
    if (!ok) return
    try { await deleteFileBlob(name); setStore(await loadStore()); setError(null); toast.success('File dihapus.') }
    catch (e) { console.error(e); setError(`Gagal menghapus file: ${supaErr(e)}`) }
  }
  async function handleClear() {
    // Menghapus SELURUH data Performa Toko — dulu tanpa konfirmasi sama sekali.
    const ok = await confirmDialog({
      title: 'Hapus semua data toko?',
      message: `${store.files.length} file (${fmtNum(store.lines.length)} baris pesanan) akan dihapus dari workspace ini. Tindakan ini tidak bisa dibatalkan.`,
      confirmLabel: 'Hapus semua', danger: true,
    })
    if (!ok) return
    try { await clearStore(); setStore({ files: [], lines: [] }); setError(null); toast.success('Semua data toko dihapus.') }
    catch (e) { console.error(e); setError(`Gagal menghapus data: ${supaErr(e)}`) }
  }


  return (
    <div>
    <div className="p-5">
      {/* Import 3 langkah: (1) platform → (2) bulan → (3) upload. WAJIB
          pilih platform & bulan; data yang masuk hanya baris pesanan di
          bulan terpilih & sesuai platform. */}
      {/* Langkah 1 — Pilih platform */}
      <div className="flex items-center gap-2.5 mb-2.5">
        <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold flex-shrink-0 ${
          importPlatform ? 'bg-green-600 text-white' : 'bg-accent text-white'}`}>
          {importPlatform ? <Check className="w-3.5 h-3.5" aria-label="Selesai" /> : '1'}
        </span>
        <p className="text-sm font-semibold text-ink">Pilih platform <span className="text-red-400" aria-label="wajib">*</span></p>
      </div>
      {/* Warna platform dari token (Shopee oranye, TikTok cyan) — dulu Shopee
          biru di sini. Aktif = latar tipis + teks warna, bukan isian penuh. */}
      <div className="flex gap-2 mb-4 ml-[34px]" role="group" aria-label="Platform">
        {[{ id: 'shopee', label: 'Shopee', cls: 'bg-shopee/10 text-shopee border-shopee/40' }, { id: 'tiktok', label: 'TikTok / Tokopedia', cls: 'bg-tiktok/10 text-tiktok border-tiktok/40' }].map(p => (
          <button key={p.id} type="button" aria-pressed={importPlatform === p.id} onClick={() => { setImportPlatform(p.id); setPending(null) }}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border transition-colors ${
              importPlatform === p.id ? p.cls : 'border-line/10 text-ink-muted hover:border-line/20'
            }`}>
            <PlatformIcon id={p.id} />{p.label}
          </button>
        ))}
      </div>

      {/* Langkah 2 — Pilih bulan (aktif setelah platform dipilih) */}
      <div className={`flex items-center justify-between gap-3 mb-4 ${importPlatform ? '' : 'opacity-50 pointer-events-none'}`}>
        <div className="flex items-center gap-2.5">
          <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold flex-shrink-0 ${
            importMonth ? 'bg-green-600 text-white' : importPlatform ? 'bg-accent text-white' : 'bg-fill/10 text-ink-faint'}`}>
            {importMonth ? <Check className="w-3.5 h-3.5" aria-label="Selesai" /> : '2'}
          </span>
          <div>
            <p className={`text-sm font-semibold ${importPlatform ? 'text-ink' : 'text-ink-faint'}`}>Pilih bulan periode <span className="text-red-400" aria-label="wajib">*</span></p>
            <p className="text-2xs text-ink-faint mt-0.5">Hanya baris pesanan di bulan ini yang diimpor.</p>
          </div>
        </div>
        <div className="w-44 flex-shrink-0">
          <MonthPicker
            value={{ mode: importMonth ? 'month' : null, month: importMonth }}
            onChange={v => { setImportMonth(v.month); setPending(null) }}
            placeholder="Pilih bulan"
            align="right" />
        </div>
      </div>

      {/* Langkah 3 — Upload file (aktif setelah platform & bulan dipilih) */}
      <div className="flex items-center gap-2.5 mb-2.5">
        <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold flex-shrink-0 ${
          importPlatform && importMonth ? 'bg-accent text-white' : 'bg-fill/10 text-ink-faint'}`}>3</span>
        <p className={`text-sm font-semibold ${importPlatform && importMonth ? 'text-ink' : 'text-ink-faint'}`}>Upload file</p>
      </div>
      <div
        onDragOver={e => { if (importPlatform && importMonth) e.preventDefault() }}
        onDrop={e => { e.preventDefault(); if (importPlatform && importMonth) handleFiles(e.dataTransfer.files) }}
        className={`border-2 border-dashed rounded-2xl p-6 text-center transition-colors ${
          importPlatform && importMonth ? 'border-line/15 hover:border-accent/40' : 'border-line/10 opacity-50 pointer-events-none'}`}
      >
        <input ref={fileRef} type="file" accept=".xlsx,.csv" multiple className="hidden"
          onChange={e => handleFiles(e.target.files)} />
        <div className="w-11 h-11 rounded-2xl bg-accent/10 flex items-center justify-center mx-auto mb-2">
          <Upload className="w-5 h-5 text-blue-400" aria-hidden="true" />
        </div>
        <p className="text-sm font-medium text-ink-strong" aria-live="polite">{busy ? 'Membaca file…' : 'Upload Laporan Pesanan Bulanan'}</p>
        <p className="text-xs text-ink-faint mt-1" id="store-import-reason">
          {importPlatform && importMonth
            ? `${PLATFORM_LABEL[importPlatform]} · ${monthLabel(importMonth)} · tarik & lepas atau pilih manual`
            : 'Selesaikan langkah 1 & 2 dulu'}
        </p>
        <button type="button" onClick={() => fileRef.current?.click()} disabled={busy || !importPlatform || !importMonth}
          aria-describedby="store-import-reason"
          className="mt-3 px-4 py-2 text-sm font-semibold bg-accent text-white rounded-xl hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
          Pilih File
        </button>
      </div>

      {/* Ringkasan file terpilih — data BELUM masuk sampai tombol Import diklik */}
      {pending && (
        <div className="mt-3 rounded-2xl border border-accent/35 bg-accent/5 p-4">
          <p className="text-sm font-semibold text-ink-strong">Periksa sebelum import</p>
          <p className="text-2xs text-ink-faint mt-0.5">{PLATFORM_LABEL[pending.platform]} · {monthLabel(pending.month)}</p>
          <ul className="mt-3 flex flex-col gap-1.5">
            {pending.files.map(f => (
              <li key={f.name} className="flex items-start gap-2 text-xs">
                {f.status === 'ok'
                  ? <Check className="w-3.5 h-3.5 text-success flex-shrink-0 mt-0.5" aria-label="Siap" />
                  : <AlertTriangle className="w-3.5 h-3.5 text-warning flex-shrink-0 mt-0.5" aria-label="Dilewati" />}
                <span className="min-w-0">
                  <span className="font-medium text-ink break-all">{f.name}</span>
                  <span className={`block ${f.status === 'ok' ? 'text-ink-muted' : 'text-warning-fg'}`}>
                    {f.status === 'ok'
                      ? `${fmtNum(f.lines.length)} baris ${monthLabel(pending.month)} akan diimport${f.total > f.lines.length ? ` (${fmtNum(f.total - f.lines.length)} baris bulan lain dilewati)` : ''}${f.replaces ? ' · menggantikan file bernama sama' : ''}`
                      : f.status === 'platform'
                        ? `Bukan file ${PLATFORM_LABEL[pending.platform]}${f.source ? ` (terbaca sebagai ${PLATFORM_LABEL[f.source] || f.source})` : ''} — dilewati`
                        : f.status === 'nomonth'
                          ? `Tidak ada pesanan di ${monthLabel(pending.month)} — dilewati`
                          : `${f.message} — dilewati`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-end gap-2 mt-4">
            <button type="button" onClick={() => setPending(null)} disabled={busy}
              className="px-3 py-2 rounded-xl text-sm font-semibold border border-line/15 text-ink-muted hover:text-ink disabled:opacity-40">
              Batal
            </button>
            <button type="button" onClick={confirmImport} disabled={busy || !pending.files.some(f => f.status === 'ok')}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-accent text-white hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
              <Upload className="w-4 h-4" aria-hidden="true" />
              {busy ? 'Mengimport…' : `Import ${pending.files.filter(f => f.status === 'ok').length} file`}
            </button>
          </div>
          {!pending.files.some(f => f.status === 'ok') && (
            <p className="text-xs text-ink-faint text-right mt-2">Tidak ada file yang lolos pemeriksaan — pilih file lain.</p>
          )}
        </div>
      )}
      {done && !pending && (
        <div role="status" className="mt-3 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-success/10 border border-success/25 text-sm text-ink">
          <Check className="w-4 h-4 flex-shrink-0 text-success" aria-hidden="true" />{done}
        </div>
      )}

      {error && (
        <div role="alert" className="mt-3 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-danger/10 border border-danger/25 text-sm text-ink">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 text-danger" aria-hidden="true" />{error}
        </div>
      )}
      {warning && (
        <div role="status" className="mt-3 flex items-center gap-2 px-4 py-2.5 rounded-xl tone-warning border text-sm">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />{warning}
        </div>
      )}

      {/* Riwayat file terimport — toggle (default tertutup agar modal ringkas) */}
      {store.files.length > 0 && (
        <div className="mt-4 rounded-xl border border-line/10 bg-fill/5 overflow-hidden">
          <button type="button" onClick={() => setShowFiles(s => !s)} aria-expanded={showFiles}
            className="w-full flex items-center justify-between gap-2 px-4 py-2.5 text-left hover:bg-fill/8 transition-colors">
            <span className="flex items-center gap-2 text-xs">
              <FileSpreadsheet className="w-4 h-4 text-blue-400" />
              <span className="font-semibold text-ink">{store.files.length} file terimport</span>
              <span className="text-ink-faint">· {fmtNum(store.lines.length)} baris</span>
            </span>
            <ChevronDown className={`w-4 h-4 text-ink-muted transition-transform ${showFiles ? 'rotate-180' : ''}`} />
          </button>
          {showFiles && (
            <div className="px-3 pb-3 pt-2 border-t border-line/8 flex flex-wrap items-center gap-2">
              {store.files.map(f => (
                <span key={f.name} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-fill/5 border border-line/10 text-xs text-ink-muted">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-blue-400" />
                  <span className="font-medium text-ink">{f.source === 'shopee' ? 'Shopee' : 'TikTok/Tokopedia'}</span>
                  · {monthsSummary(f.months)} · {fmtNum(f.count)} baris
                  <button type="button" onClick={() => handleRemove(f.name)} aria-label={`Hapus file ${f.name}`} title={f.name}
                    className="w-5 h-5 flex items-center justify-center rounded text-ink-faint hover:text-red-400"><X className="w-3.5 h-3.5" /></button>
                </span>
              ))}
              <button type="button" onClick={handleClear} className="text-xs text-ink-faint hover:text-red-400 ml-1">Hapus semua</button>
            </div>
          )}
        </div>
      )}

      <ExportGuide key={importPlatform || 'none'} platform={importPlatform} />
    </div>
    </div>
  )
}

// Panduan "Cara Export Data" di modal import (collapsible, tab Shopee/TikTok).
// Menerima file EKSPOR PESANAN mentah; sumber dideteksi dari kolom, bukan nama file.
const GUIDE = {
  shopee: {
    label: 'Shopee',
    steps: [
      'Buka Shopee Seller Center → menu Pesanan → Semua Pesanan.',
      '(Opsional) atur rentang tanggal / status pesanan.',
      'Klik Ekspor → Ekspor Data Pesanan, tunggu siap, lalu Download (.xlsx).',
      'Di form di atas: pilih Shopee + bulannya, klik Pilih File, cek ringkasannya, lalu klik Import.',
    ],
    cols: 'No. Pesanan · Waktu Pesanan Dibuat · Nama Produk · Nomor Referensi SKU · Jumlah · Harga Setelah Diskon · Provinsi · Kota/Kabupaten',
  },
  tiktok: {
    label: 'TikTok / Tokopedia',
    steps: [
      'Buka TikTok Shop Seller Center → menu Pesanan → Kelola Pesanan (Manage Orders).',
      'Pilih tab Semua, lalu atur filter tanggal pesanan dibuat ke bulan yang mau diimport (boleh lebih lebar; baris bulan lain otomatis dilewati).',
      'Klik Ekspor (Export) → pilih format Excel/CSV → Ekspor. Satu file berisi pesanan TikTok Shop dan Tokopedia sekaligus.',
      'Tunggu sampai file siap, lalu Download dari daftar/riwayat ekspor.',
      'Di form di atas: pilih TikTok / Tokopedia + bulannya, klik Pilih File, cek ringkasannya, lalu klik Import. Order Tokopedia dipisah otomatis.',
    ],
    cols: 'Order ID · Created Time · Product Name · Seller SKU · SKU ID · Quantity · SKU Subtotal After Discount · Province · Product Category · Purchase Channel',
  },
}
// Tab panduan mengikuti platform yang dipilih di langkah 1 (dipasang ulang
// lewat `key` saat platform berganti), dan langsung terbuka begitu dipilih.
function ExportGuide({ platform }) {
  const [open, setOpen] = useState(!!platform)
  const [tab, setTab] = useState(platform && GUIDE[platform] ? platform : 'shopee')
  const g = GUIDE[tab]
  return (
    <div className="mt-4 rounded-2xl border border-line/10 bg-fill/5 overflow-hidden">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="w-full flex items-center gap-2 px-4 py-3 text-sm font-medium text-ink hover:bg-fill/5 transition-colors">
        <BookOpen className="w-4 h-4 text-blue-400" aria-hidden="true" /> Cara Export Data
        <ChevronDown className={`w-4 h-4 text-ink-faint ml-auto transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="px-4 pb-4">
          <SegmentedControl size="sm" className="mb-3" ariaLabel="Panduan platform" value={tab} onChange={setTab}
            options={Object.entries(GUIDE).map(([k, v]) => ({ value: k, label: v.label }))} />
          <ol className="text-sm text-ink-muted space-y-1.5 list-decimal list-inside">
            {g.steps.map((s, i) => <li key={i}>{s}</li>)}
          </ol>
          <p className="text-2xs text-ink-faint mt-3 leading-relaxed">
            Format XLSX atau CSV, boleh beberapa file / bulan sekaligus. Pastikan kolom kunci ikut ter-export:
            <span className="text-ink-muted"> {g.cols}</span>.
          </p>
        </div>
      )}
    </div>
  )
}
