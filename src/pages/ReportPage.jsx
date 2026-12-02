// Report — dokumen A4 siap kirim ke brand (fase 1: Bulanan Toko & Iklan GMV Max).
// Meniru Report Generator Pikat: daftar report + "Buat report" (pilih jenis &
// periode → draft), dokumen A4 dengan halaman bisa dinyalakan/dimatikan,
// Print-to-PDF, dan link baca-saja yang bisa dicabut.
//
// Angka report = SNAPSHOT beku (utils/reportSnapshot.js, migrasi 0072): dihitung
// sekali saat dibuat; teks tim boleh diubah selagi draft, lalu report dikunci.
import { useState } from 'react'
import ReportList from './report/ReportList'
import ReportDetail from './report/ReportDetail'

export default function ReportPage({ currentWorkspace }) {
  const [openId, setOpenId] = useState(null)
  const [listKey, setListKey] = useState(0)
  if (openId) {
    return <ReportDetail id={openId} onBack={() => { setOpenId(null); setListKey(k => k + 1) }} />
  }
  return <ReportList key={listKey} brandName={currentWorkspace?.name || ''} onOpen={setOpenId} />
}
