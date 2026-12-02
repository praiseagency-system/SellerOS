// Rekap — kerja to-do per PIC (khusus Owner). Angka dari utils/nextTodoRekap.js:
// selesai / tunda / naik / terlewat per kategori, hasil yang dipilih, hasil cek 7 hari.
import { useState, useEffect, useMemo } from 'react'
import { Users } from 'lucide-react'
import { SectionCard, SegmentedControl, SkeletonRows, Badge } from '../../components/ui'
import { loadTodoLog, loadDailyLists } from '../../data/nextTodo'
import { listMembers } from '../../data/team'
import { rekapPic, riwayatRekap, KATEGORI_REKAP } from '../../utils/nextTodoRekap'
import { labelHasil, labelAlasan } from '../../utils/nextTodo'
import { wibNow } from '../../utils/nextTodoDaily'

const RENTANG = [{ value: 7, label: '7 hari' }, { value: 30, label: '30 hari' }]
const KAT_LABEL = { iklan: 'Iklan', campaign: 'Campaign', produk: 'Produk/Toko' }
const AKSI = { selesai: 'Selesai', tunda: 'Tunda', naik: 'Naik ke Owner' }
const CEK = { membaik: ['Membaik', 'green'], belum: ['Belum membaik', 'red'], tak_terukur: ['Tak terukur', 'muted'] }
const DAY = 86400000

export default function RekapTab() {
  const [days, setDays] = useState(7)
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let alive = true
    const since = new Date(Date.now() - days * DAY)
    Promise.all([
      loadTodoLog(since.toISOString()),
      loadDailyLists(wibNow(since).date).catch(() => []),   // 0071 belum dijalankan → tanpa "terlewat"
      listMembers().catch(() => []),
    ]).then(([logs, daftar, members]) => { if (alive) { setData({ logs, daftar, members }); setErr('') } })
      .catch(e => { if (alive) setErr(e.message || 'Gagal memuat rekap.') })
    return () => { alive = false }
  }, [days])

  const rekap = useMemo(() => {
    if (!data) return null
    const nama = new Map(data.members.map(m => [m.user_id, m.email]))
    return rekapPic(data.logs, data.daftar, nama, wibNow().date)
  }, [data])
  const riwayat = useMemo(() => (data ? riwayatRekap(data.logs, 50) : []), [data])
  const namaOf = useMemo(() => new Map((rekap || []).map(r => [r.userId, r.nama])), [rekap])

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-sm text-ink-muted max-w-2xl">
          Siapa mengerjakan apa. <b className="text-ink">Terlewat</b> = tugas di daftar "Tugas hari ini" seseorang yang habis harinya
          tak ditangani siapa pun (hari ini belum dihitung).
        </p>
        <SegmentedControl size="sm" ariaLabel="Rentang rekap" value={days} onChange={setDays} options={RENTANG} />
      </div>
      {err && <p className="text-xs tone-red rounded-lg px-3 py-2">{err}</p>}

      <SectionCard flush icon={Users} title="Per PIC" subtitle={`${days} hari terakhir`}>
        {!rekap ? <div className="px-5 pb-5"><SkeletonRows rows={3} /></div>
          : rekap.length === 0 ? <p className="px-5 pb-6 text-sm text-ink-faint">Belum ada kerja to-do di rentang ini.</p>
            : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-ink-faint">
                    <tr className="border-y border-line/10">
                      <th className="text-left font-medium px-5 py-2">PIC</th>
                      <th className="text-right font-medium px-2 py-2" title="Hari daftar tugasnya terbentuk">Hari</th>
                      <th className="text-right font-medium px-2 py-2">Selesai</th>
                      <th className="text-right font-medium px-2 py-2">Tunda</th>
                      <th className="text-right font-medium px-2 py-2">Naik</th>
                      <th className="text-right font-medium px-2 py-2">Terlewat</th>
                      {KATEGORI_REKAP.map(k => (
                        <th key={k} className="text-right font-medium px-2 py-2" title="selesai / terlewat">{KAT_LABEL[k]}</th>
                      ))}
                      <th className="text-left font-medium px-2 py-2">Hasil</th>
                      <th className="text-left font-medium px-5 py-2">Cek 7 hari</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/10">
                    {rekap.map(r => (
                      <tr key={r.userId}>
                        <td className="px-5 py-2.5 font-semibold text-ink-strong [overflow-wrap:anywhere]">{r.nama}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{r.hari}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums font-semibold">{r.selesai}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{r.tunda}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{r.naik}</td>
                        <td className={`px-2 py-2.5 text-right tabular-nums ${r.terlewat ? 'text-red-500 font-semibold' : ''}`}>{r.terlewat}</td>
                        {KATEGORI_REKAP.map(k => {
                          const c = r.kategori[k]
                          return <td key={k} className="px-2 py-2.5 text-right tabular-nums text-ink-muted">{c ? `${c.selesai} / ${c.terlewat}` : '—'}</td>
                        })}
                        <td className="px-2 py-2.5 text-ink-muted">
                          {Object.entries(r.hasil).map(([h, n]) => `${labelHasil(h)} ${n}`).join(' · ') || '—'}
                        </td>
                        <td className="px-5 py-2.5 text-ink-muted whitespace-nowrap">
                          <span className="text-green-500">{r.cek.membaik} membaik</span> · <span className="text-red-500">{r.cek.belum} belum</span>
                          {' '}· {r.cek.menunggu} menunggu{r.cek.takTerukur ? ` · ${r.cek.takTerukur} tak terukur` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
      </SectionCard>

      <SectionCard flush title="Rincian terbaru" subtitle="50 tindakan terakhir">
        {!data ? <div className="px-5 pb-5"><SkeletonRows rows={4} /></div>
          : riwayat.length === 0 ? <p className="px-5 pb-6 text-sm text-ink-faint">Belum ada.</p>
            : (
              <ul className="divide-y divide-line/10 border-t border-line/10">
                {riwayat.map(l => (
                  <li key={l.id} className="px-5 py-2.5 text-xs flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-ink-faint tabular-nums">{new Date(l.created_at).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                    <span className="font-semibold text-ink">{namaOf.get(l.user_id) || l.user_name || 'Tanpa nama'}</span>
                    <Badge size="xs" tone={l.action === 'selesai' ? 'green' : l.action === 'naik' ? 'red' : 'amber'}>{AKSI[l.action] || l.action}</Badge>
                    <span className="text-ink-muted min-w-0 [overflow-wrap:anywhere]">{l.title || l.kind || l.todo_key}</span>
                    <span className="text-ink-faint">— {l.action === 'selesai' ? labelHasil(l.detail) : labelAlasan(l.detail)}</span>
                    {CEK[l.check_result] && <Badge size="xs" outline tone={CEK[l.check_result][1]}>{CEK[l.check_result][0]}</Badge>}
                  </li>
                ))}
              </ul>
            )}
      </SectionCard>
    </div>
  )
}
