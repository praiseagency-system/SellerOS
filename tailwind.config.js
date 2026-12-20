// Warna yang nilainya tidak bisa diberi <alpha-value> (CSS variable berisi hex,
// atau currentColor). Tanpa ini, Tailwind diam-diam MEMBUANG kelas ber-modifier
// seperti `text-ink-faint/50` atau `ring-current/20`. Dengan modifier → color-mix
// ke transparent; tanpa modifier → nilai aslinya, persis seperti sebelumnya.
const mixable = (value) => ({ opacityValue, opacityVariable }) =>
  opacityVariable !== undefined || opacityValue === undefined
    ? value
    : `color-mix(in srgb, ${value} calc(${opacityValue} * 100%), transparent)`

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      // Skala default hanya kelipatan 5; nilai di luar skala (mis. `bg-fill/8`,
      // `bg-amber-500/12`) tidak di-generate sama sekali. Tambahkan nilai yang
      // dipakai di src/ — cek dengan `node scripts/check-tailwind-opacity.mjs`.
      opacity: {
        3: '0.03',
        4: '0.04',
        6: '0.06',
        8: '0.08',
        12: '0.12',
      },
      // Skala tipe bernama (audit UI 2026-12-20). Ukuran bawaan Tailwind tetap
      // dipakai (xs 12 · sm 14 · base 16 · xl 20 · 2xl 24); tiga nama ini
      // menggantikan ukuran arbitrer yang paling sering: `text-[11px]` →
      // `text-2xs` (batas bawah — jangan lebih kecil dari 11px), `text-[13px]`
      // → `text-body-sm`, angka hero → `text-hero` (32px).
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
        'body-sm': ['0.8125rem', { lineHeight: '1.25rem' }],
        hero: ['2rem', { lineHeight: '2.25rem', letterSpacing: '-0.02em' }],
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', 'Arial', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      // Redesign Pikat (Tahap 1): bayangan kartu & popover ikut tema (index.css).
      boxShadow: {
        card: 'var(--shadow-card)',
        pop: 'var(--shadow-pop)',
      },
      // Token semantik berbasis CSS variable → otomatis ikut tema (lihat index.css).
      colors: {
        app: 'rgb(var(--c-app) / <alpha-value>)',
        sidebar: 'rgb(var(--c-sidebar) / <alpha-value>)',
        surface: 'rgb(var(--c-surface) / <alpha-value>)',
        surface2: 'rgb(var(--c-surface2) / <alpha-value>)',
        line: 'rgb(var(--c-line) / <alpha-value>)',
        fill: 'rgb(var(--c-fill) / <alpha-value>)',
        accent: {
          DEFAULT: 'rgb(var(--c-accent) / <alpha-value>)',
          hover: 'rgb(var(--c-accent-hover) / <alpha-value>)',
        },
        // Token semantik status & platform (index.css). Pakai ini, bukan
        // green-500/red-500/blue-600 mentah, supaya ikut tema & lolos kontras.
        success: 'rgb(var(--c-success) / <alpha-value>)',
        danger: 'rgb(var(--c-danger) / <alpha-value>)',
        warning: {
          DEFAULT: 'rgb(var(--c-warning) / <alpha-value>)',
          fg: 'rgb(var(--c-warning-fg) / <alpha-value>)',
        },
        shopee: 'rgb(var(--c-shopee) / <alpha-value>)',
        tiktok: 'rgb(var(--c-tiktok) / <alpha-value>)',
        current: mixable('currentColor'),
        ink: {
          DEFAULT: mixable('var(--c-ink)'),
          strong: mixable('var(--c-ink-strong)'),
          muted: mixable('var(--c-ink-muted)'),
          faint: mixable('var(--c-ink-faint)'),
        },
      },
    },
  },
  plugins: [],
}
