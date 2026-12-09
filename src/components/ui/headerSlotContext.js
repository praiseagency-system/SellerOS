// Slot kanan atas PageHeader (redesign Pikat Tahap 3). Layout merender header
// di LUAR provider halaman (mis. GmvMaxProvider), jadi kontrol yang butuh
// konteks halaman — pemilih periode GMV Max — tidak bisa dirender Layout.
// Layout menyediakan dua elemen DOM lewat konteks ini; halaman mengisinya
// dengan <HeaderSlot> (portal), sehingga konteks React halaman tetap berlaku:
//   actions → sederet dengan tema/bahasa/lonceng (mis. kartu periode)
//   meta    → baris kecil di bawah deret itu (mis. "Perbandingan vs …")
// File ini sengaja tidak bernama headerSlot.js: di macOS (filesystem tak peka
// huruf) nama itu bentrok dengan HeaderSlot.jsx saat impor tanpa ekstensi.
import { createContext, useContext } from 'react'

export const HeaderSlotContext = createContext({ actions: null, meta: null })

export const useHeaderSlotEls = () => useContext(HeaderSlotContext)
