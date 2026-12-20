// Penanda marketplace pada baris produk. Untuk baris hasil penggabungan
// lintas platform, tampilkan semuanya + tanda bahwa rupiah-nya dijumlah.
// Warna platform dari token (index.css): Shopee oranye, TikTok cyan — sama
// di semua layar (dulu TikTok abu di sini, cyan di Performa Toko).
const CLS = {
  tiktok: 'bg-tiktok/10 text-tiktok',
  shopee: 'bg-shopee/10 text-shopee',
}
const NAME = { tiktok: 'TikTok', shopee: 'Shopee' }
const STATUS_BADGE = {
  verified:     { label: 'digabung · terverifikasi', cls: 'tone-green' },
  auto_matched: { label: 'digabung · otomatis',      cls: 'tone-blue' },
  needs_review: { label: 'perlu review',             cls: 'tone-warning' },
}

export default function PlatformTag({ product }) {
  const list = product?.platforms
  if (!Array.isArray(list) || !list.length) return null
  // Satu platform: cukup tampil kalau tampilan sedang menggabungkan (merged
  // false + satu platform tetap berguna di mode "Semua").
  return (
    <span className="inline-flex items-center gap-1 ml-1.5 align-middle">
      {list.map(m => (
        <span key={m.platform} className={`text-2xs font-semibold px-1.5 py-0.5 rounded ${CLS[m.platform] || CLS.tiktok}`}>
          {NAME[m.platform] || m.platform}
        </span>
      ))}
      {product.merged && (() => {
        const st = STATUS_BADGE[product.mappingStatus] || STATUS_BADGE.auto_matched
        return (
          <span title={`Semua metrik dihitung ulang dari cacah kedua marketplace. Dasar: ${(product.mappingReasons || []).join(' · ') || 'mapping tersimpan'}`}
            className={`text-2xs font-semibold px-1.5 py-0.5 rounded ${st.cls}`}>
            {st.label}
          </span>
        )
      })()}
      {!product.merged && Array.isArray(product.platforms) && product.platforms.length === 1 && product.mappingStatus === 'unmatched' && (
        <span title="Produk ini hanya ditemukan di satu marketplace" className="text-2xs text-ink-faint px-1">hanya 1 marketplace</span>
      )}
    </span>
  )
}
