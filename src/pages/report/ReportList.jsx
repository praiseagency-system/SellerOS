// Daftar report (gaya Pikat): KPI jumlah report + tabel nama/jenis/periode/
// status/dibuat oleh/tanggal. "Buat report" ada di kanan atas (HeaderSlot).
import { useEffect, useState } from 'react'
import { Files, CalendarCheck, FilePen, Lock, FilePlus2, FileText, Link2, RefreshCw } from 'lucide-react'
import { KpiCard, SectionCard, Badge, Button, HeaderSlot, SkeletonRows } from '../../components/ui'
import { listReports, friendlyReportError } from '../../data/reports'
import { loadMyAccess } from '../../data/nextTodo'
import { REPORT_TYPES } from '../../utils/reportSnapshot'
import CreateReportModal from './CreateReportModal'

const tgl = (iso) => (iso ? new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')

export function StatusBadge({ status }) {
  return status === 'final'
    ? <Badge tone="green" dot>Dikunci</Badge>
    : <Badge tone="amber" dot>Draft</Badge>
}

export default function ReportList({ brandName, onOpen }) {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState(null)
  const [access, setAccess] = useState({ canWrite: false })
  const [creating, setCreating] = useState(false)
  const [typeFilter, setTypeFilter] = useState('')

  const [ver, setVer] = useState(0)
  const load = () => { setRows(null); setVer(v => v + 1) }
  useEffect(() => {
    let alive = true
    listReports()
      .then(r => { if (alive) { setRows(r); setErr(null) } })
      .catch(e => { if (alive) { setErr(friendlyReportError(e)); setRows([]) } })
    return () => { alive = false }
  }, [ver])
  useEffect(() => {
    loadMyAccess().then(setAccess).catch(() => setAccess({ canWrite: false }))
  }, [])

  const all = rows || []
  const now = new Date()
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const shown = typeFilter ? all.filter(r => r.report_type === typeFilter) : all

  return (
    <div className="px-4 sm:px-6 pb-8 space-y-5">
      <HeaderSlot>
        {access.canWrite && <Button variant="primary" icon={FilePlus2} onClick={() => setCreating(true)}>Buat report</Button>}
      </HeaderSlot>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard icon={Files} tone="blue" label="Total report" value={rows ? all.length : '…'} />
        <KpiCard icon={CalendarCheck} tone="indigo" label="Dibuat bulan ini" value={rows ? all.filter(r => (r.created_at || '').slice(0, 7) === ym).length : '…'} />
        <KpiCard icon={FilePen} tone="amber" label="Draft" value={rows ? all.filter(r => r.status === 'draft').length : '…'} />
        <KpiCard icon={Lock} tone="green" label="Dikunci" value={rows ? all.filter(r => r.status === 'final').length : '…'}
          sub={rows ? `${all.filter(r => r.share_token && r.status === 'final').length} punya link brand` : null} />
      </div>

      <SectionCard flush icon={FileText} title="Semua report"
        subtitle="Angka tiap report dibekukan saat dibuat — tak berubah walau data sumber diperbarui."
        right={<>
          {all.length > 0 && (
            <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} aria-label="Filter jenis report"
              className="h-8 px-2 rounded-lg border border-line/10 bg-surface text-xs text-ink">
              <option value="">Semua jenis</option>
              {Object.entries(REPORT_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          )}
          <Button size="sm" variant="ghost" icon={RefreshCw} iconOnly aria-label="Muat ulang" onClick={load} />
        </>}
      >
        {!rows ? <SkeletonRows rows={4} cols={6} /> : err ? (
          <div className="px-5 pb-6 text-sm text-amber-500">{err}</div>
        ) : shown.length === 0 ? (
          <div className="py-14 text-center px-5">
            <FileText className="w-10 h-10 mx-auto mb-3 text-ink-faint" />
            <p className="font-semibold text-ink-strong mb-1">{all.length ? 'Tidak ada report jenis ini.' : 'Belum ada report.'}</p>
            <p className="text-sm text-ink-faint mb-4">Buat report Bulanan Toko atau Iklan GMV Max — siap di-print ke PDF atau dibagikan lewat link.</p>
            {access.canWrite && <Button variant="primary" icon={FilePlus2} onClick={() => setCreating(true)}>Buat report</Button>}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-y border-line/10 bg-fill/3 text-left">
                  {['Nama report', 'Jenis', 'Periode', 'Status', 'Dibuat oleh', 'Dibuat'].map(h => (
                    <th key={h} className="px-5 py-2.5 text-[11px] font-semibold text-ink-faint uppercase tracking-wide whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line/5">
                {shown.map(r => (
                  <tr key={r.id} className="hover:bg-fill/3 cursor-pointer" onClick={() => onOpen(r.id)}>
                    <td className="px-5 py-3">
                      <button type="button" className="font-semibold text-ink-strong hover:text-accent text-left" onClick={(e) => { e.stopPropagation(); onOpen(r.id) }}>{r.name}</button>
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap"><Badge tone={r.report_type === 'ads_gmvmax' ? 'violet' : 'blue'} outline>{REPORT_TYPES[r.report_type]?.label || r.report_type}</Badge></td>
                    <td className="px-5 py-3 whitespace-nowrap text-ink-muted">{r.period_label}</td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5"><StatusBadge status={r.status} />
                        {r.share_token && r.status === 'final' && <Link2 className="w-3.5 h-3.5 text-ink-faint" aria-label="Punya link baca-saja" />}
                      </span>
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap text-ink-muted">{r.created_by_name || '—'}</td>
                    <td className="px-5 py-3 whitespace-nowrap text-ink-muted tabular-nums">{tgl(r.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {creating && (
        <CreateReportModal brandName={brandName} onClose={() => setCreating(false)}
          onCreated={(id) => { setCreating(false); onOpen(id) }} />
      )}
    </div>
  )
}
