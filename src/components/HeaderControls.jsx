import { Moon, Sun, History } from 'lucide-react'
import { useTheme } from '../contexts/ThemeContext'
import { useLang } from '../contexts/LanguageContext'
import { useQuadrant } from '../contexts/QuadrantContext'
import SegmentedControl from './ui/SegmentedControl'
import Button from './ui/Button'
import MonthPicker from './MonthPicker'
import HeaderSlot from './ui/HeaderSlot'

const isMonth = (v) => /^\d{4}-\d{2}$/.test(v || '')

// Kontrol kanan atas judul halaman, urutan seperti dashboard Pikat:
// tema · EN/ID · lonceng · kartu periode (+ Riwayat).
// Sejak redesign Pikat Tahap 2 (2026-12-02) tema & bahasa keluar dari dropdown
// avatar ke sini; avatar + Keluar pindah ke kartu user di kaki sidebar.
export default function HeaderControls({ showPeriod = true, bell = null }) {
  const { theme, setTheme } = useTheme()
  const { lang, setLang, t } = useLang()
  const { periodValue, prevLabel, isCompareMode, setShowHistory, sessions, platform, loadSession,
    effRange, setRange, derivedMeta } = useQuadrant()

  // Bulan yang punya sesi tersimpan (periode mingguan lama diabaikan di picker;
  // tetap bisa dibuka via panel Riwayat).
  const monthOptions = [...new Set((sessions || []).map(s => s.periodValue).filter(isMonth))].sort()
  // Pilih bulan → muat sesi bulan itu (utamakan platform aktif, kalau tidak yang terbaru).
  function pickMonth(month) {
    const inMonth = (sessions || []).filter(s => s.periodValue === month)
    if (!inMonth.length) return
    loadSession(inMonth.find(s => s.platform === platform) || inMonth[0], sessions)
  }

  const compareText = derivedMeta
    ? `${derivedMeta.periods} periode digabung${derivedMeta.hasPrev ? ' · vs rentang sebelumnya' : ''}`
    : isCompareMode && prevLabel ? `${t('header.compareVs')} ${prevLabel}` : null

  return (
    <>
      <SegmentedControl
        size="sm" ariaLabel="Tema" value={theme} onChange={setTheme}
        options={[
          { value: 'dark', icon: Moon, title: t('header.themeDark') },
          { value: 'light', icon: Sun, title: t('header.themeLight') },
        ]}
      />
      <SegmentedControl
        size="sm" ariaLabel="Bahasa" value={lang} onChange={setLang}
        options={[{ value: 'en', label: 'EN' }, { value: 'id', label: 'ID' }]}
      />
      {bell}

      {/* Pemilih periode — MonthPicker (lompat langsung ke bulan tersimpan) +
          tombol Riwayat (buka panel lengkap). Hanya di halaman Kuadran/Campaign. */}
      {showPeriod && (
        <>
          <div className="flex items-center gap-1.5">
            <MonthPicker
              enabledMonths={monthOptions}
              allowLifetime allowCustom
              value={effRange?.mode === 'month'
                ? { mode: isMonth(periodValue) ? 'month' : null, month: isMonth(periodValue) ? periodValue : null }
                : effRange}
              onChange={v => {
                // Per bulan tetap memuat sesi (jalur lama); lifetime & custom
                // hanya mengubah rentang tampilan — data digabung dari sesi tersimpan.
                if (v.mode === 'month' && v.month) { setRange(null); pickMonth(v.month) }
                else setRange(v)
              }}
              placeholder={t('period.empty')}
              align="right"
            />
            <Button iconOnly icon={History} onClick={() => setShowHistory(true)}
              title="Riwayat Periode" aria-label="Riwayat Periode" className="!h-[50px] !w-11 rounded-xl" />
          </div>
          {/* Baris "Perbandingan vs …" di bawah deret kontrol, seperti Pikat */}
          <HeaderSlot meta={compareText} />
        </>
      )}
    </>
  )
}
