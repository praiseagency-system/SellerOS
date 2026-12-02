// Nada warna komponen ui/ (redesign Pikat). Kelasnya `.tone-<nama>` ditulis
// sebagai CSS biasa di index.css (bukan utility Tailwind), jadi aman dirangkai
// dinamis: `tone-${tone}` tidak akan dibuang purge.
export const TONES = ['blue', 'indigo', 'cyan', 'violet', 'green', 'amber', 'orange', 'pink', 'red', 'muted', 'accent']

export const toneClass = (tone) => `tone-${TONES.includes(tone) ? tone : 'blue'}`
