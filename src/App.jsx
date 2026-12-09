import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import Layout from './components/Layout'
import OverviewPage from './pages/OverviewPage'
import QuadrantPage from './pages/QuadrantPage'
import CalculatorPage from './pages/CalculatorPage'
import ProductsPage from './pages/ProductsPage'
import StorePerformancePage from './pages/StorePerformancePage'
import CampaignPage from './pages/CampaignPage'
import SettingsPage from './pages/SettingsPage'
import ImportCenterPage from './pages/ImportCenterPage'
import NextTodoPage from './pages/NextTodoPage'
import ReportPage from './pages/ReportPage'
import ReportPublicPage from './pages/ReportPublicPage'
import DailyTaskPopup from './components/DailyTaskPopup'
import DailyTaskBuilder from './components/DailyTaskBuilder'
import GmvMaxModule from './pages/gmvmax/GmvMaxModule'
import { GmvMaxProvider } from './contexts/GmvMaxContext'
import { QuadrantProvider } from './contexts/QuadrantContext'
import { useLang } from './contexts/LanguageContext'
import { useAuth } from './contexts/AuthContext'
import LoginPage from './pages/LoginPage'
import ApprovalPage from './pages/ApprovalPage'
import PortalPage from './pages/PortalPage'
import TiktokCallback from './components/TiktokCallback'
import JoinTeam from './components/JoinTeam'
import Tentang from './pages/publik/Tentang'
import Privasi from './pages/publik/Privasi'
import Ketentuan from './pages/publik/Ketentuan'
import { listWorkspaces, createWorkspace } from './data/workspaces'
import { getCurrentWorkspaceId, setCurrentWorkspace, PRESET_COLORS } from './utils/workspace'

// Pratinjau komponen ui/ (redesign Pikat) — hanya dev. `import.meta.env.DEV`
// diganti konstanta saat build, jadi chunk-nya tidak ikut ke produksi.
const UiPreviewPage = import.meta.env.DEV ? lazy(() => import('./pages/dev/UiPreviewPage')) : null

const PAGE_KEYS = ['overview', 'quadrant', 'calculator', 'products', 'performance', 'campaign', 'reports', 'ai']
// Halaman tanpa key i18n — judul ditetapkan manual.
const PAGE_META = {
  settings: { title: 'Pengaturan', subtitle: 'Akun & privasi data' },
  next_todo: { title: 'Next To-do', subtitle: 'Daftar kerja dari iklan, campaign & produk — tindakan paling penting di atas' },
  import: { title: 'Import Data', subtitle: 'Satu tempat untuk semua upload — iklan GMV Max, pesanan toko, performa produk & katalog' },
  report: { title: 'Report', subtitle: 'Dokumen A4 Bulanan Toko & Iklan GMV Max — cetak ke PDF atau bagikan link baca-saja' },
  gmv_dashboard: { title: 'GMV Max Ads', subtitle: 'Ringkasan performa GMV MAX' },
  gmv_campaign:  { title: 'Campaign Ads', subtitle: 'Budget, target ROAS & auto-budget per campaign + riwayat perubahan' },
  gmv_overview:  { title: 'Performa Video', subtitle: 'Semua video: filter status/kandidat scale + rekomendasi aksi' },
  gmv_creator:   { title: 'Creator', subtitle: 'Leaderboard kreator per performa' },
  gmv_product:   { title: 'Performa Produk', subtitle: 'Rollup GMV Max per produk (nama dari menu Produk)' },
  gmv_insight:   { title: 'AI Insight', subtitle: 'Rekomendasi otomatis berbasis data' },
  gmv_boost:     { title: 'Boost Center', subtitle: 'Rekomendasi & pipeline kode boost video jempolan' },
  gmv_features:  { title: 'Feature Registry', subtitle: 'Kapabilitas GMV Max terverifikasi read-only per workspace (Phase 1)' },
  gmv_log:       { title: 'Log Optimasi', subtitle: 'Jurnal tindakan optimasi ber-timestamp' },
  gmv_input:     { title: 'Import Data', subtitle: 'Upload, tabel mentah & riwayat upload GMV Max' },
}

// Gate auth: cek sesi dulu, tampilkan login bila belum masuk.
export default function App() {
  const { loading, user, recovery } = useAuth()
  // Callback OAuth TikTok — tangani sebelum gate biasa (sesi Supabase persist).
  // Path 1 segmen ('/tiktok-callback') agar aset relative-base tetap resolve.
  if (window.location.pathname === '/tiktok-callback') return <TiktokCallback />
  // Halaman approval publik (atasan/client) — lolos gate login, kelola auth
  // (magic link) sendiri. Token di query `?t=`.
  if (window.location.pathname === '/approve') return <ApprovalPage />
  // Portal client: seluruh campaign satu workspace (status jadwal + persetujuan).
  if (window.location.pathname === '/portal') return <PortalPage />
  // Link baca-saja report untuk brand (tanpa login). Token di query `?t=`.
  if (window.location.pathname === '/report') return <ReportPublicPage />
  // Undangan tim: butuh sesi, tapi JoinTeam yang mengurus layar masuknya sendiri
  // (token disimpan dulu agar tak hilang saat login).
  if (window.location.pathname === '/join-team') return <JoinTeam />
  // Halaman publik (tanpa login). Melengkapi consent screen Google menuntut
  // alamat homepage & kebijakan privasi yang bisa dibuka tanpa akun; sampai
  // sekarang domain ini langsung menuju layar masuk.
  if (window.location.pathname === '/tentang') return <Tentang />
  if (window.location.pathname === '/privasi') return <Privasi />
  if (window.location.pathname === '/ketentuan') return <Ketentuan />
  if (UiPreviewPage && window.location.pathname === '/ui-preview') {
    return <Suspense fallback={null}><UiPreviewPage /></Suspense>
  }
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-app">
        <span className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }
  if (!user) return <LoginPage />
  // Datang dari link "lupa sandi": sesi sudah aktif, tapi tahan di layar atur
  // sandi baru — jangan biarkan link pemulihan jadi jalan masuk tanpa ganti sandi.
  if (recovery) return <LoginPage />
  return <MainApp />
}

function MainApp() {
  const { t } = useLang()
  // Deep-link `?page=<id>`. Dua peran:
  //   1. Pasca-connect TikTok: `?connected=tiktok` / `?page=integrasi` → Settings→Integrasi.
  //   2. Halaman yang SENGAJA tak ada di nav (mis. `?page=gmv_features`,
  //      Feature Registry — diagnostik operator). Navigasi app ini berbasis state,
  //      bukan URL, jadi tanpa pintu ini halaman tsb mustahil dibuka sama sekali.
  // Query dibersihkan di efek di bawah.
  const deepLink = (() => {
    const q = new URLSearchParams(window.location.search)
    const wantsIntegrasi = q.get('connected') === 'tiktok' || q.get('page') === 'integrasi'
    const asked = q.get('page')
    // Hanya id yang dikenal PAGE_META/PAGE_KEYS yang diterima — query sembarang
    // tidak boleh mendudukkan app di halaman yang tak ada.
    let page = !wantsIntegrasi && asked && (PAGE_KEYS.includes(asked) || PAGE_META[asked]) ? asked : null
    // Import GMV Max pindah ke menu Import Data terpusat — link lama tetap jalan.
    let tipe = q.get('tipe')
    if (page === 'gmv_input') { page = 'import'; tipe = 'gmvmax' }
    return { wantsIntegrasi, page, tipe }
  })()
  const wantsIntegrasi = deepLink.wantsIntegrasi
  // Landing default: Overview (command center). Data periode tetap di-restore
  // otomatis oleh QuadrantContext di latar belakang, terlepas halaman awal.
  const [currentPage, setCurrentPage] = useState(wantsIntegrasi ? 'settings' : (deepLink.page || 'overview'))

  // Produk yang sedang dibuka di kalkulator (null = produk baru/kosong).
  // calcKey membump-remount CalculatorPage agar field ter-reset/terisi sesuai produk.
  const [editingProduct, setEditingProduct] = useState(null)
  const [calcKey, setCalcKey] = useState(0)
  const [settingsTab, setSettingsTab] = useState(wantsIntegrasi ? 'integrasi' : 'profil')
  // Tipe awal menu Import Data (gmvmax|toko|kuadran|katalog); importKey memasang
  // ulang halaman itu tiap kali dibuka dari tombol "Import" halaman lain.
  const [importType, setImportType] = useState(deepLink.tipe || null)
  const [importKey, setImportKey] = useState(0)

  // Bersihkan query deep-link sekali agar refresh tak mengulang.
  useEffect(() => {
    if (window.location.search) window.history.replaceState({}, '', '/')
  }, [])

  // Scroll horizontal pakai roda mouse (tanpa trackpad): saat kursor di atas
  // tabel/area yang meluber ke samping, roda vertikal menggeser ke samping.
  // Edge-aware — di ujung kiri/kanan, scroll halaman lanjut normal. Shift+roda
  // (native horizontal) & gerak trackpad horizontal dibiarkan apa adanya.
  useEffect(() => {
    function onWheel(e) {
      if (e.shiftKey || e.deltaY === 0 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
      let el = e.target
      while (el && el.nodeType === 1 && el !== document.body) {
        if (el.scrollWidth > el.clientWidth + 1) {
          // Tabel ber-<TableScroll> punya rel geser sendiri; membajak roda di
          // sana bikin gulir halaman terasa nyangkut. Lewati, jangan berhenti —
          // induknya masih boleh menangani roda seperti biasa.
          if (el.hasAttribute('data-no-wheel-x')) { el = el.parentElement; continue }
          const ox = getComputedStyle(el).overflowX
          if (ox === 'auto' || ox === 'scroll') {
            const atStart = el.scrollLeft <= 0
            const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1
            if ((e.deltaY > 0 && !atEnd) || (e.deltaY < 0 && !atStart)) {
              el.scrollLeft += e.deltaY
              e.preventDefault()
            }
            return
          }
        }
        el = el.parentElement
      }
    }
    window.addEventListener('wheel', onWheel, { passive: false })
    return () => window.removeEventListener('wheel', onWheel)
  }, [])

  function openProduct(product) {
    setEditingProduct(product)
    setCalcKey(k => k + 1)
    setCurrentPage('calculator')
  }
  function newProduct() {
    setEditingProduct(null)
    setCalcKey(k => k + 1)
    setCurrentPage('calculator')
  }

  // Navigasi sidebar: buka kalkulator selalu sebagai produk BARU. Tanpa ini,
  // editingProduct yang basi (dari edit/duplikat sebelumnya) ikut terbawa,
  // sehingga "Simpan" malah menimpa produk lama, bukan membuat yang baru.
  function handleNavigate(target, opts) {
    if (target === 'calculator') { newProduct(); return }
    if (target === 'gmv_input') { target = 'import'; opts = { tipe: 'gmvmax' } }
    if (target === 'import') { setImportType(opts?.tipe || null); setImportKey(k => k + 1) }
    if (target === 'settings' && opts?.tab) setSettingsTab(opts.tab)
    setCurrentPage(target)
  }

  // Workspaces dari Supabase (async). Pointer workspace aktif disimpan
  // per-device di localStorage. wsKey membump-remount QuadrantProvider saat
  // ganti workspace agar data workspace lama tidak nyangkut.
  const [workspaces, setWorkspaces] = useState([])
  const [currentId, setCurrentId] = useState(() => getCurrentWorkspaceId())
  const [wsLoading, setWsLoading] = useState(true)
  const [wsKey, setWsKey] = useState(0)

  // Muat daftar workspace saat mount; buat default "Toko Utama" bila kosong.
  // didInit menjamin bootstrap jalan SEKALI — mencegah StrictMode (dev) /
  // double-invoke membuat workspace default ganda.
  const didInit = useRef(false)
  useEffect(() => {
    if (didInit.current) return
    didInit.current = true
    ;(async () => {
      try {
        let list = await listWorkspaces()
        if (list.length === 0) {
          list = [await createWorkspace({ name: 'Toko Utama', color: PRESET_COLORS[0] })]
        }
        const stored = getCurrentWorkspaceId()
        const cur = list.some(w => w.id === stored) ? stored : list[0].id
        setCurrentWorkspace(cur)
        setWorkspaces(list)
        setCurrentId(cur)
      } catch (e) {
        console.error('Gagal memuat workspace:', e)
      } finally {
        setWsLoading(false)
      }
    })()
  }, [])

  const currentWorkspace = workspaces.find(w => w.id === currentId) || null

  const page = (PAGE_KEYS.includes(currentPage) || PAGE_META[currentPage]) ? currentPage : 'quadrant'
  const meta = PAGE_META[page] ?? { title: t(`page.${page}.title`), subtitle: t(`page.${page}.subtitle`) }

  // Re-fetch daftar workspace dari Supabase (mis. setelah buat/hapus), lalu
  // rekonsiliasi pointer aktif & remount provider.
  async function refreshWorkspaces() {
    const list = await listWorkspaces()
    const stored = getCurrentWorkspaceId()
    const cur = list.some(w => w.id === stored) ? stored : (list[0]?.id ?? null)
    setCurrentWorkspace(cur)
    setWorkspaces(list)
    setCurrentId(cur)
    setWsKey(k => k + 1)
  }

  function handleSwitchWorkspace(id) {
    setCurrentWorkspace(id)
    setCurrentId(id)
    setWsKey(k => k + 1)
  }

  if (wsLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-app">
        <span className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <QuadrantProvider key={wsKey}>
      <Layout
        currentPage={currentPage}
        onNavigate={handleNavigate}
        pageTitle={meta.title}
        pageSubtitle={meta.subtitle}
        workspaces={workspaces}
        currentWorkspace={currentWorkspace}
        onSwitchWorkspace={handleSwitchWorkspace}
        onWorkspaceChange={refreshWorkspaces}
      >
        {currentPage === 'quadrant' && <QuadrantPage onNavigate={handleNavigate} />}
        {currentPage === 'calculator' && (
          <CalculatorPage
            key={calcKey}
            initialProduct={editingProduct}
            onAfterSave={() => setCurrentPage('products')}
          />
        )}
        {currentPage === 'products' && (
          <ProductsPage onOpenProduct={openProduct} onNewProduct={newProduct} onNavigate={handleNavigate} />
        )}
        {currentPage === 'performance' && <StorePerformancePage onNavigate={handleNavigate} />}
        {currentPage === 'campaign' && <CampaignPage onOpenProduct={openProduct} />}
        {currentPage === 'report' && <ReportPage key={currentWorkspace?.id ?? 'none'} currentWorkspace={currentWorkspace} />}
        {currentPage === 'settings' && (
          <SettingsPage initialTab={settingsTab} currentWorkspace={currentWorkspace} />
        )}
        {/* Overview ikut provider GMV Max (baca-saja) supaya data tidak
            dimuat ulang saat berpindah Overview ↔ halaman gmv_*. */}
        {/* Next To-do ikut provider yang sama: tab Iklan memakai video & ambang GMV Max. */}
        {/* Import Data ikut provider GMV Max: tipe "Iklan GMV Max" memakai
            upload & riwayat snapshot dari konteks yang sama. */}
        {(currentPage === 'overview' || currentPage === 'next_todo' || currentPage === 'import' || currentPage.startsWith('gmv_')) && (
          <GmvMaxProvider key="gmv">
            {/* Menyusun "Tugas hari ini" di latar; Next To-do menyusunnya sendiri. */}
            {currentPage !== 'next_todo' && <DailyTaskBuilder />}
            {currentPage === 'overview'
              ? <OverviewPage onNavigate={handleNavigate} />
              : currentPage === 'import'
                ? <ImportCenterPage key={importKey} initialType={importType} onNavigate={handleNavigate} />
              : currentPage === 'next_todo'
                ? <NextTodoPage onNavigate={handleNavigate} />
                : <GmvMaxModule page={currentPage} onNavigate={handleNavigate} />}
          </GmvMaxProvider>
        )}
        {currentPage !== 'overview' && !currentPage.startsWith('gmv_') &&
          !['overview', 'next_todo', 'import', 'report', 'quadrant', 'calculator', 'products', 'performance', 'campaign', 'settings'].includes(currentPage) && (
          <div className="flex items-center justify-center min-h-[60vh]">
            <p className="text-ink-faint text-sm">{t('page.wip')}</p>
          </div>
        )}
        {/* Popup "Tugas hari ini" — di halaman mana pun, 09–19 WIB. */}
        <DailyTaskPopup onNavigate={handleNavigate} />
      </Layout>
    </QuadrantProvider>
  )
}
