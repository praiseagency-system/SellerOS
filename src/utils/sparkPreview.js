// Aturan pratinjau kode spark (murni) — dipakai browser (data/pikatSpark.js)
// DAN pemeriksa harian di server (scripts/pikat-spark-check.mjs), supaya
// keputusan "cocok / kode salah / milik video lain / sudah terikat" sama persis
// di mana pun kode diperiksa.
export const pickItemId = (info) => info?.item_id || info?.item_info?.item_id || info?.video_info?.item_id || null
export const pickTitle = (info) => info?.text || info?.item_info?.text || info?.video_info?.title || info?.title || ''
export const pickAuthor = (info) => info?.user_name || info?.item_info?.user_name || info?.author_name || ''

// Keputusan pratinjau — supaya aturannya teruji tanpa TikTok.
export function judgePreview(row, info, error, boundIds) {
  if (boundIds?.has(String(row.video_id))) return { status: 'ALREADY', preview: { note: 'sudah terikat ke ad account' } }
  if (error) return { status: 'INVALID', preview: { error: String(error).slice(0, 200) } }
  const itemId = pickItemId(info)
  const preview = { item_id: itemId, title: pickTitle(info).slice(0, 200), author: pickAuthor(info) }
  // TikTok tak selalu mengembalikan item_id pada info — tanpa itu tak bisa
  // dibuktikan beda, jadi dianggap cocok (sama dengan jalur tempel manual).
  if (itemId && String(itemId) !== String(row.video_id)) return { status: 'MISMATCH', preview }
  return { status: 'READY', preview }
}
