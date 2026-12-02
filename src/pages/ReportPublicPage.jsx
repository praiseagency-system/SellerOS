// Link baca-saja report untuk brand/client: /report?t=<32 hex>. TANPA login —
// satu-satunya pintu adalah RPC report_public (migrasi 0072) yang hanya
// mengembalikan isi snapshot + teks tim dari report berstatus final dengan
// token yang cocok. Token bisa dicabut tim kapan saja.
import { useEffect, useState } from 'react'
import { Lock, Printer, FileX } from 'lucide-react'
import ReportDocument from '../components/report/ReportDocument'
import { getPublicReport } from '../data/reports'

const tokenFromUrl = () => new URLSearchParams(window.location.search).get('t') || ''

function Shell({ children, onPrint }) {
  return (
    <div className="min-h-screen bg-gray-100 text-gray-900 px-3 sm:px-4 py-6">
      <div className="mx-auto" style={{ maxWidth: 'calc(210mm + 2rem)' }}>
        <div className="flex items-center gap-2.5 mb-5 no-print">
          <span className="w-9 h-9 rounded-xl bg-gray-900 flex items-center justify-center flex-shrink-0">
            <img src="/logo-selleros.svg" alt="" className="w-full h-full object-contain p-2" />
          </span>
          <span className="min-w-0">
            <span className="block text-[10px] font-bold text-gray-500 uppercase tracking-[0.15em] leading-tight">SellerOS</span>
            <span className="block text-[13px] font-bold text-gray-900 leading-tight">Report baca-saja</span>
          </span>
          <span className="ml-auto flex items-center gap-2">
            {onPrint && (
              <button type="button" onClick={onPrint}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50">
                <Printer className="w-3.5 h-3.5" /> Cetak / PDF
              </button>
            )}
            <span className="text-[11px] text-gray-500 hidden sm:inline-flex items-center gap-1 border border-gray-300 rounded-full px-2 py-0.5">
              <Lock className="w-3 h-3" /> Hanya baca
            </span>
          </span>
        </div>
        {children}
      </div>
    </div>
  )
}

function Notice({ title, body }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center max-w-sm mx-auto">
      <div className="w-11 h-11 rounded-2xl bg-gray-100 flex items-center justify-center mx-auto mb-3"><FileX className="w-5 h-5 text-gray-500" /></div>
      <p className="text-sm font-semibold">{title}</p>
      <p className="text-xs text-gray-500 mt-1">{body}</p>
    </div>
  )
}

export default function ReportPublicPage() {
  const token = tokenFromUrl()
  const valid = /^[0-9a-f]{32}$/.test(token)
  const [state, setState] = useState({ loading: valid, data: null, err: valid ? null : 'invalid' })

  useEffect(() => {
    if (!valid) return
    let alive = true
    getPublicReport(token)
      .then(d => { if (alive) setState({ loading: false, data: d, err: null }) })
      .catch(e => { if (alive) setState({ loading: false, data: null, err: /invalid token/i.test(e?.message || '') ? 'invalid' : 'error' }) })
    return () => { alive = false }
  }, [token, valid])

  useEffect(() => {
    if (state.data?.name) document.title = `${state.data.name} · SellerOS`
  }, [state.data])

  if (state.loading) {
    return <Shell><div className="flex justify-center py-16"><span className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" /></div></Shell>
  }
  if (state.err === 'invalid') return <Shell><Notice title="Link tidak ditemukan" body="Link report tidak valid, sudah dicabut, atau report-nya sedang dibuka kuncinya. Minta link baru dari tim." /></Shell>
  if (state.err) return <Shell><Notice title="Gagal memuat report" body="Periksa koneksi lalu muat ulang halaman ini." /></Shell>

  return (
    <Shell onPrint={() => window.print()}>
      <ReportDocument report={state.data} texts={state.data.texts} />
    </Shell>
  )
}
