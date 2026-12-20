// Pencarian Boost Center (20 Des 2026) — satu kotak cari untuk semua tahap:
// video ID, nama/akun kreator, judul/caption, atau potongan kode spark.
// Murni, supaya aturannya teruji.
//
// Aturan:
//  - huruf besar/kecil diabaikan; "@" dan "#" di depan kata diabaikan
//    ("@zanii" = "zanii", "#asterixsty" = "asterixsty")
//  - beberapa kata = SEMUA harus ketemu (di kolom mana pun)
//  - tempel link TikTok → yang dicari video ID-nya saja

const URL_VIDEO = /\/(?:video|photo)\/(\d{8,})/

export function siapkanCari(q) {
  const s = String(q || '').trim()
  if (!s) return null
  const dariLink = s.match(URL_VIDEO)
  if (dariLink) return [dariLink[1]]
  const kata = s.toLowerCase().split(/\s+/).map(k => k.replace(/^[@#]+/, '')).filter(Boolean)
  return kata.length ? kata : null
}

// `kata` hasil siapkanCari (null = tak ada pencarian → semua cocok).
export function cocokCari(kata, ...kolom) {
  if (!kata) return true
  const teks = kolom.filter(v => v != null && v !== '').map(v => String(v).toLowerCase()).join(' \u0001 ')
  return kata.every(k => teks.includes(k))
}
