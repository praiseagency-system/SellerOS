// Warna grafik Recharts yang terbaca di dark & light (QA redesign Tahap 5).
// Atribut SVG (stroke/fill) tak bisa membaca CSS variable, jadi grid & sumbu
// memakai abu semi-transparan yang netral di kedua tema; tooltip (HTML) memakai
// token tema langsung. Dulu: tooltip '#1a1a1a' & grid '#ffffff10' (gelap saja).
export const CHART_GRID = '#8882'
export const CHART_AXIS = '#8a8a93'
export const CHART_TOOLTIP = {
  background: 'rgb(var(--c-surface))',
  border: '1px solid rgb(var(--c-line) / 0.12)',
  borderRadius: 12,
  fontSize: 12,
  color: 'var(--c-ink)',
  boxShadow: 'var(--shadow-pop)',
}
