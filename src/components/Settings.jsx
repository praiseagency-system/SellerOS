import { useId } from 'react'
import { Settings2 } from 'lucide-react'

// Catatan: komponen ini saat ini tidak diimpor di mana pun (pengaturan
// benchmark kini di QuadrantPage). Tetap dirapikan agar tidak menyebarkan pola
// lama bila dipakai lagi: token tema (dulu bg-white/gray mentah), label
// terhubung, "7 hari" bukan "7h", desimal koma.
export default function Settings({ settings, onChange }) {
  const id = useId()
  function update(key, value) {
    onChange({ ...settings, [key]: value })
  }
  const inputCls = 'w-full bg-surface2 border border-line/12 rounded-lg px-3 py-2 text-base sm:text-sm text-ink num focus:outline-none focus:ring-2 focus:ring-accent/50'

  return (
    <div className="bg-surface rounded-2xl border border-line/10 p-5 w-72 flex-shrink-0">
      <div className="flex items-center gap-2 mb-4">
        <Settings2 className="w-4 h-4 text-ink-muted" aria-hidden="true" />
        <h3 className="font-semibold text-ink-strong text-sm">Pengaturan Benchmark</h3>
      </div>

      <div className="space-y-4">
        <div>
          <p id={`${id}-p`} className="block text-xs font-medium text-ink-faint mb-1.5">
            Periode Data
          </p>
          <div className="flex gap-2" role="group" aria-labelledby={`${id}-p`}>
            {[7, 14, 30].map(d => (
              <button
                key={d}
                type="button"
                aria-pressed={settings.periodDays === d}
                onClick={() => update('periodDays', d)}
                className={`flex-1 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  settings.periodDays === d
                    ? 'bg-fill/10 text-ink-strong ring-1 ring-inset ring-line/10'
                    : 'bg-fill/5 text-ink-faint hover:bg-fill/10'
                }`}
              >
                {d} hari
              </button>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor={`${id}-t`} className="block text-xs font-medium text-ink-faint mb-1.5">
            Batas Traffic (Pengunjung)
          </label>
          <input
            id={`${id}-t`}
            type="number"
            value={settings.trafficThreshold}
            onChange={e => update('trafficThreshold', Number(e.target.value))}
            className={inputCls}
            min={0}
            step={100}
            aria-describedby={`${id}-th`}
          />
          <p id={`${id}-th`} className="text-xs text-ink-muted mt-1">
            per {settings.periodDays} hari · ≥ nilai ini = "High Traffic"
          </p>
        </div>

        <div>
          <label htmlFor={`${id}-c`} className="block text-xs font-medium text-ink-faint mb-1.5">
            Batas Konversi (%)
          </label>
          <input
            id={`${id}-c`}
            type="number"
            value={settings.conversionThreshold}
            onChange={e => update('conversionThreshold', Number(e.target.value))}
            className={inputCls}
            min={0}
            step={0.1}
            aria-describedby={`${id}-ch`}
          />
          <p id={`${id}-ch`} className="text-xs text-ink-muted mt-1">
            ≥ nilai ini = "High Conversion"
          </p>
        </div>

        <div className="pt-1 border-t border-line/10">
          <p className="text-xs text-ink-muted leading-relaxed">
            <span className="font-medium text-ink-muted">Panduan:</span> Produk harga &lt;30 rb → 2–3%, 30–100 rb → 1,5%, &gt;100 rb → 0,5–1%
          </p>
        </div>
      </div>
    </div>
  )
}
