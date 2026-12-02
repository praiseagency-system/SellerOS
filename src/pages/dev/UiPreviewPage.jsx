// Pratinjau komponen ui/ redesign Pikat — HANYA mode dev (`/ui-preview`,
// tanpa login, tanpa data asli). Angka di bawah adalah contoh statis.
// Dipakai untuk menilai komponen di dark & light sebelum dipasang ke halaman.
import { useState } from 'react'
import {
  Wallet, Video, ShoppingCart, Radio, Users, Package, Coins, Moon, Sun, Bell,
  Download, BarChart3, Plus, Trash2, TrendingUp, Trophy, LayoutGrid, Table2,
} from 'lucide-react'
import {
  PageHeader, KpiCard, SectionCard, PeriodChip, Badge, Button, SegmentedControl,
  PeriodButton, Skeleton, SkeletonKpi, SkeletonRows, IconTile, TONES,
} from '../../components/ui'
import { useTheme } from '../../contexts/ThemeContext'
import { fmtAngka, fmtPersen, fmtRpRingkas, fmtRp } from '../../utils/format'

const KPI = [
  { label: 'Total GMV', icon: Wallet, tone: 'indigo', cur: 612_400_000, prev: 298_100_000 },
  { label: 'GMV Video', icon: Video, tone: 'blue', cur: 118_500_000, prev: 126_900_000 },
  { label: 'GMV Kartu Produk', icon: ShoppingCart, tone: 'cyan', cur: 98_200_000, prev: 81_300_000 },
  { label: 'GMV Live', icon: Radio, tone: 'violet', cur: 395_700_000, prev: 89_900_000 },
  { label: 'Creator Aktif', icon: Users, tone: 'green', cur: 840, prev: 801, sub: 'GMV > Rp 0', angka: true },
  { label: 'Total Orders', icon: Package, tone: 'orange', cur: 3712, prev: 1958, angka: true },
  { label: 'Ad Spend', icon: Coins, tone: 'pink', cur: 42_600_000, prev: 30_100_000, goodDown: true },
]

const ROWS = [
  { nama: 'Parfum Aroma Laut — Extrait 50ml', tag: 'TikTok', video: 1840, rev: 196_400_000, roas: 12.4 },
  { nama: 'Parfum Kayu Manis — Extrait 30ml', tag: 'TikTok', video: 702, rev: 48_900_000, roas: 9.6 },
  { nama: '[Bundling] Paket Hemat Dua Aroma', tag: 'Shopee', video: 150, rev: 161_250_000, roas: 64.1 },
]

function Swatch({ title, children }) {
  return (
    <div className="space-y-2">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-faint">{title}</p>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

export default function UiPreviewPage() {
  const { theme, setTheme } = useTheme()
  const [lang, setLang] = useState('id')
  const [tab, setTab] = useState('semua')
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  const themeToggle = (
    <SegmentedControl
      size="sm" ariaLabel="Tema" value={theme} onChange={setTheme}
      options={[{ value: 'dark', icon: Moon, title: 'Gelap' }, { value: 'light', icon: Sun, title: 'Terang' }]}
    />
  )

  return (
    <div className="min-h-screen bg-app text-ink">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-5">
        <PageHeader
          eyebrow="Pratinjau komponen · redesign Pikat · Tahap 1"
          title="Dashboard"
          subtitle="GMV Max Ads · Toko Contoh (data contoh statis)"
          actions={<>
            {themeToggle}
            <SegmentedControl size="sm" ariaLabel="Bahasa" value={lang} onChange={setLang}
              options={[{ value: 'en', label: 'EN' }, { value: 'id', label: 'ID' }]} />
            <Button variant="ghost" iconOnly icon={Bell} aria-label="Notifikasi" />
            <PeriodButton label="Bulanan" value="Oktober 2026" open={open} onClick={() => setOpen(o => !o)} />
          </>}
          meta="Perbandingan vs September 2026"
        />

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <SegmentedControl
            ariaLabel="Filter video" value={tab} onChange={setTab}
            options={[
              { value: 'semua', label: 'Semua', count: 3853 },
              { value: 'scale', label: 'Scale', count: 31 },
              { value: 'kandidat', label: 'Kandidat Scale', count: 187 },
              { value: 'watch', label: 'Watch / Potensi', count: 3770 },
              { value: 'kill', label: 'Kill', count: 27 },
            ]}
          />
          <Button size="sm" onClick={() => setLoading(l => !l)}>{loading ? 'Tampilkan data' : 'Tampilkan skeleton'}</Button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          {loading
            ? KPI.map(k => <SkeletonKpi key={k.label} />)
            : KPI.map(k => (
              <KpiCard
                key={k.label} icon={k.icon} tone={k.tone} label={k.label} sub={k.sub}
                value={k.angka ? fmtAngka(k.cur) : fmtRpRingkas(k.cur)}
                cur={k.cur} prev={k.prev} goodDown={k.goodDown}
                fmtDelta={k.angka ? fmtAngka : fmtRpRingkas}
              />
            ))}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
          <SectionCard
            className="xl:col-span-3" flush icon={BarChart3} title="Performa Produk"
            subtitle="Rollup GMV Max per produk" right={<PeriodChip>Oktober 2026</PeriodChip>}
          >
            {loading ? <SkeletonRows rows={3} /> : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-y border-line/10 text-left">
                    <th className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">Produk</th>
                    <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-faint text-right">Video</th>
                    <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-faint text-right">
                      Revenue<span className="block normal-case tracking-normal font-normal">vs Sep 2026</span>
                    </th>
                    <th className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-faint text-right">ROAS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/5">
                  {ROWS.map(r => (
                    <tr key={r.nama} className="hover:bg-fill/3">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-ink-strong truncate max-w-[18rem]">{r.nama}</p>
                        <Badge size="xs" outline tone={r.tag === 'TikTok' ? 'violet' : 'orange'} className="mt-1">{r.tag}</Badge>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">{fmtAngka(r.video)}</td>
                      <td className="px-3 py-3 text-right">
                        <p className="font-semibold tabular-nums">{fmtRpRingkas(r.rev)}</p>
                        <p className="text-[11px] text-ink-faint tabular-nums">{fmtRp(r.rev)}</p>
                      </td>
                      <td className="px-5 py-3 text-right"><Badge tone={r.roas >= 20 ? 'green' : 'blue'}>{r.roas.toFixed(1).replace('.', ',')}x</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </SectionCard>

          <SectionCard className="xl:col-span-2" icon={Trophy} title="Top Creator" subtitle="Oktober 2026" right={<Badge tone="blue">Top 3</Badge>}>
            <ol className="space-y-3">
              {[['@kreator.satu', 31_200_000, 1], ['@kreator.dua', 19_800_000, 0.63], ['@kreator.tiga', 4_700_000, 0.15]].map(([n, v, w], i) => (
                <li key={n} className="flex items-center gap-3">
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${i === 0 ? 'bg-amber-400 text-black' : i === 1 ? 'bg-gray-300 text-black' : 'bg-orange-600 text-white'}`}>{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink-strong truncate">{n}</span>
                      <span className="text-sm font-bold text-blue-500 tabular-nums">{fmtRpRingkas(v)}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-fill/8 mt-1.5"><div className="h-full rounded-full bg-blue-500" style={{ width: `${w * 100}%` }} /></div>
                  </div>
                </li>
              ))}
            </ol>
          </SectionCard>
        </div>

        <SectionCard icon={LayoutGrid} title="Katalog komponen" subtitle="Semua varian untuk dicek di dark & light">
          <div className="grid gap-6 md:grid-cols-2">
            <Swatch title="Button">
              <Button variant="primary" icon={Plus}>Campaign Baru</Button>
              <Button icon={Download}>Export CSV</Button>
              <Button variant="ghost">Batal</Button>
              <Button variant="soft" tone="amber">Lihat daftarnya</Button>
              <Button variant="danger" icon={Trash2}>Hapus</Button>
              <Button variant="primary" size="sm">Kecil</Button>
              <Button disabled>Nonaktif</Button>
            </Swatch>
            <Swatch title="Badge">
              {TONES.map(t => <Badge key={t} tone={t}>{t}</Badge>)}
              <Badge tone="green" dot>Delivering</Badge>
              <Badge tone="violet" outline>Program Afiliasi Mus…</Badge>
            </Swatch>
            <Swatch title="IconTile">
              {TONES.map(t => <IconTile key={t} icon={TrendingUp} tone={t} />)}
            </Swatch>
            <Swatch title="Segmented (tab & ikon)">
              <SegmentedControl ariaLabel="Tampilan" value="visual" options={[{ value: 'visual', label: 'Visual', icon: LayoutGrid }, { value: 'tabel', label: 'Tabel', icon: Table2 }]} />
              {themeToggle}
            </Swatch>
            <Swatch title="Format angka">
              <span className="text-sm tabular-nums">{fmtRpRingkas(950)} · {fmtRpRingkas(456_700)} · {fmtRpRingkas(12_340_000)} · {fmtRpRingkas(3_210_987_654)} · {fmtPersen(15.12)}</span>
            </Swatch>
            <Swatch title="Digit lebar-sama (tabular-nums)">
              <span className="text-lg font-bold tabular-nums leading-tight" data-tnum="1">1.111.111</span>
              <span className="text-lg font-bold tabular-nums leading-tight" data-tnum="8">8.888.888</span>
            </Swatch>
            <Swatch title="Skeleton">
              <Skeleton className="w-40 h-4" /><Skeleton className="w-24 h-4" /><Skeleton className="w-9 h-9" />
            </Swatch>
          </div>
        </SectionCard>
      </div>
    </div>
  )
}
