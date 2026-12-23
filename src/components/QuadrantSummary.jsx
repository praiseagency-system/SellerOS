import { QUADRANT_CONFIG } from '../utils/quadrantUtils'

// Chip filter kuadran. Urut 1→2→3→4 (dulu 3-1-4-2 meniru posisi peta, padahal
// di baris chip urutan itu terbaca acak), dengan nomor + nama terbaca.
// Cabang non-compact lama (kartu bg-white, tak dipakai di mana pun) dihapus;
// prop `compact`/`dark` dari pemanggil lama cukup diabaikan.
export default function QuadrantSummary({ products, activeQuadrant, onQuadrantClick }) {
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 }
  products.forEach(p => { counts[p.quadrant] = (counts[p.quadrant] || 0) + 1 })
  const activeCfg = activeQuadrant ? QUADRANT_CONFIG[activeQuadrant] : null

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 flex-wrap" role="group" aria-label="Saring menurut kuadran">
        {[1, 2, 3, 4].map(q => {
          const cfg = QUADRANT_CONFIG[q]
          const active = activeQuadrant === q
          return (
            <button
              key={q}
              type="button"
              onClick={() => onQuadrantClick(q)}
              aria-pressed={active}
              title={cfg.desc}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs transition-colors ${
                active
                  ? `${cfg.tone} border-current`
                  : 'border-line/10 text-ink-muted hover:border-line/20 hover:text-ink bg-fill/5'
              }`}
            >
              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: cfg.color }} aria-hidden="true" />
              <span className="font-medium">Q{q} · {cfg.short}</span>
              <span className={`font-bold text-sm num ${active ? '' : 'text-ink-strong'}`}>{counts[q]}</span>
            </button>
          )
        })}
        {activeQuadrant && (
          <button
            type="button"
            onClick={() => onQuadrantClick(activeQuadrant)}
            className="text-xs text-ink-muted hover:text-ink px-2 py-1.5 rounded-lg hover:bg-fill/5 transition-colors"
          >
            <span aria-hidden="true">×</span> Reset filter
          </button>
        )}
      </div>
      {/* Arti kuadran + aksi yang disarankan (dari `desc`), untuk filter aktif. */}
      {activeCfg && (
        <p className="text-xs text-ink-muted" aria-live="polite">
          <span className="font-semibold text-ink">Q{activeQuadrant} · {activeCfg.short}:</span> {activeCfg.desc}
        </p>
      )}
    </div>
  )
}
