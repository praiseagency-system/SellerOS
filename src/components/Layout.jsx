import { useState, useRef, useMemo } from 'react'
import { createPortal } from 'react-dom'
import {
  LayoutGrid, Calculator, TrendingUp,
  ChevronsLeft, ChevronsRight, ChevronDown,
  Menu, Package, Megaphone, Home, Settings, Sparkles, Store, Zap, LogOut,
  LayoutDashboard, PlaySquare, Users, Upload, LineChart, ClipboardList, Rocket, ListTodo, FileText
} from 'lucide-react'
import WorkspaceSwitcher from './WorkspaceSwitcher'
import HeaderControls from './HeaderControls'
import ApprovalBell from './gmvmax/ApprovalBell'
import HistoryPanel from './HistoryPanel'
import AiAssistant from './AiAssistant'
import PageHeader from './ui/PageHeader'
import { HeaderSlotContext } from './ui/headerSlotContext'
import { useLang } from '../contexts/LanguageContext'
import { useQuadrant } from '../contexts/QuadrantContext'
import { useAuth } from '../contexts/AuthContext'
import { useIdentity } from '../contexts/IdentityContext'

// Struktur menu. Sejak redesign Pikat Tahap 2 (2026-12-02):
//   - grup `flat` (MAIN) dirender sebagai item level-1 berbentuk pill di atas,
//   - grup lain jadi accordion HURUF BESAR ber-ikon (`icon`) seperti Pikat,
//   - Pengaturan ditaruh di ujung nav (dulu di kaki sidebar; kaki kini kartu user).
// id & kunci i18n tidak berubah, jadi breadcrumb/judul halaman tetap sama.
const NAV = [
  {
    section: 'MAIN',
    flat: true,
    items: [
      { id: 'overview', icon: Home },
      // Daftar kerja lintas modul (iklan & campaign) — gaya Next to-do Pikat.
      { id: 'next_todo', icon: ListTodo },
      // Dokumen A4 untuk brand (Bulanan Toko, Iklan GMV Max) — gaya Report Pikat.
      { id: 'report', icon: FileText },
      // Satu menu untuk semua upload (gaya Import Data Pikat, 2026-12-03).
      { id: 'import', icon: Upload },
    ],
  },
  {
    section: 'GMV MAX ADS',
    icon: Zap,
    items: [
      { id: 'gmv_dashboard', icon: LayoutDashboard },
      { id: 'gmv_campaign',  icon: Megaphone },
      { id: 'gmv_monitoring', icon: LineChart, children: [
        { id: 'gmv_overview', icon: PlaySquare },
        { id: 'gmv_product',  icon: Package },
        { id: 'gmv_creator',  icon: Users },
      ] },
      { id: 'gmv_insight',   icon: Sparkles },
      { id: 'gmv_boost',     icon: Rocket },
      // 'gmv_features' (Feature Registry) SENGAJA tidak di nav: isinya kosakata
      // mesin (SCHEMA_ONLY/NOT_RETURNED/confidence) tanpa aksi bagi pengguna —
      // konsumen sebenarnya adalah pipeline skill (dailyFacts feature.X.available).
      // Rutenya tetap hidup di GmvMaxModule → buka via URL saat mendiagnosis.
      // Sinyal yang memang berguna (eligibility tenant) diangkat ke
      // Pengaturan → Integrasi lewat <EligibilityAlert>.
      { id: 'gmv_log',       icon: ClipboardList },
      // 'ads' (Ads Performance) DILEPAS dari nav 8 Sep 2026 — stub display-only
      // tanpa route, tak terhubung worker/sync. Selagi ini alat internal, tanda
      // "Soon" itu penanda roadmap; sejak pendaftaran dibuka untuk umum
      // (31 Agu 2026) ia jadi janji kepada orang yang tak bisa kita jelaskan.
      // Kembalikan barisnya begitu halamannya benar-benar ada.
    ],
  },
  {
    // Toko sendiri: analitik (Performa Toko, Kuadran Traffic) + alat (Kalkulator,
    // Produk, Campaign). Traffic Quadrant & Store Performance BUKAN affiliate —
    // dipindah ke sini (2026-07-12).
    section: 'MARKETPLACE',
    icon: Store,
    items: [
      { id: 'performance', icon: TrendingUp },
      { id: 'quadrant',    icon: LayoutGrid, hasSub: true },
      { id: 'calculator',  icon: Calculator },
      { id: 'products',    icon: Package },
      { id: 'campaign',    icon: Megaphone },
      // 'reports' (Laporan Penjualan) dilepas dengan alasan yang sama dgn 'ads'.
    ],
  },
]

// Jejak lokasi utk eyebrow judul halaman: [label seksi, id induk | null].
// null → halaman di luar NAV (mis. settings), eyebrow tak dirender.
function findCrumb(page) {
  for (const g of NAV) {
    for (const it of g.items) {
      if (it.id === page) return { section: g.section, parent: null }
      if (it.children?.some(c => c.id === page)) return { section: g.section, parent: it.id }
    }
  }
  return null
}

const containsPage = (item, page) => item.id === page || !!item.children?.some(c => c.id === page)

// ─── Rail (sidebar ciut): ikon 44px + tooltip ────────────────────────────────
function RailButton({ icon: Icon, label, active, soft, onClick, btnRef }) {
  return (
    <button
      ref={btnRef}
      onClick={onClick}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      title={label}
      className={`flex items-center justify-center w-11 h-11 mx-auto rounded-xl transition-colors ${
        active ? 'bg-accent text-white shadow-card'
          : soft ? 'tone-accent'
            : 'text-ink-muted hover:bg-fill/5 hover:text-ink'
      }`}
    >
      <Icon className="w-4 h-4" />
    </button>
  )
}

// ─── Item level-1 (Overview): pill biru solid saat aktif, gaya Pikat ─────────
function TopItem({ item, label, active, collapsed, onClick }) {
  if (collapsed) return <RailButton icon={item.icon} label={label} active={active} onClick={onClick} />
  return (
    <button
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-semibold text-left transition-colors ${
        active ? 'bg-accent text-white shadow-card' : 'text-ink hover:bg-fill/5'
      }`}
    >
      <item.icon className={`w-4 h-4 flex-shrink-0 ${active ? 'text-white/85' : 'text-ink-faint'}`} />
      <span className="truncate">{label}</span>
    </button>
  )
}

// ─── Anak grup: baris tipis, aktif = aksen tipis + garis kiri ────────────────
function ChildItem({ item, label, sub, active, onClick, small = false }) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`relative w-full flex items-center gap-2.5 rounded-lg text-left font-medium transition-colors ${
        small ? 'px-2.5 py-1.5 text-body-sm' : 'px-2.5 py-[7px] text-sm'
      } ${active ? 'tone-accent' : 'text-ink-muted hover:bg-fill/5 hover:text-ink'}`}
    >
      {active && !small && <span className="absolute -left-[11px] w-0.5 h-5 bg-accent rounded-full" aria-hidden="true" />}
      <item.icon className={`w-4 h-4 flex-shrink-0 ${active ? '' : 'text-ink-faint'}`} />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{label}</span>
        {sub && <span className="block text-[11px] text-ink-faint truncate font-normal">{sub}</span>}
      </span>
    </button>
  )
}

// Anak yang punya cucu (Monitoring): baris + chevron, cucu menjorok di bawahnya.
function ChildParent({ item, t, currentPage, open, onToggle, onNavigate }) {
  const childActive = item.children.some(c => c.id === currentPage)
  const expanded = open || childActive
  return (
    <div>
      <button
        onClick={onToggle}
        className={`w-full flex items-center gap-2.5 px-2.5 py-[7px] rounded-lg text-sm font-medium text-left transition-colors ${
          childActive ? 'text-ink-strong' : 'text-ink-muted hover:bg-fill/5 hover:text-ink'
        }`}
      >
        <item.icon className={`w-4 h-4 flex-shrink-0 ${childActive ? 'text-blue-400' : 'text-ink-faint'}`} />
        <span className="flex-1 truncate">{t(`nav.${item.id}.label`)}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-ink-faint transition-transform duration-200 ${expanded ? '' : '-rotate-90'}`} />
      </button>
      {expanded && (
        <div className="ml-3 mb-1 pl-2 border-l border-line/10 space-y-0.5">
          {item.children.map(c => (
            <ChildItem key={c.id} item={c} small label={t(`nav.${c.id}.label`)}
              active={currentPage === c.id} onClick={() => onNavigate(c.id)} />
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Grup accordion (GMV MAX ADS, MARKETPLACE) ───────────────────────────────
// Lebar: kepala HURUF BESAR ber-ikon; menyala aksen tipis + titik bila salah
// satu anaknya aktif. Ciut: satu ikon grup + flyout anak saat hover — flyout
// dirender via portal + position:fixed supaya tidak terpotong overflow nav.
function NavGroup({ group, t, currentPage, collapsed, open, onToggle, openSubs, toggleSub, onNavigate,
  fly, openFly, closeFlySoon, cancelFlyClose, closeFlyNow }) {
  const btnRef = useRef(null)
  const label = t(`nav.${group.section}`)
  const childActive = group.items.some(it => containsPage(it, currentPage))

  if (collapsed) {
    const openThis = () => {
      const r = btnRef.current?.getBoundingClientRect()
      openFly(group.section, r ? r.top : 0)
    }
    const go = (id) => { closeFlyNow(); onNavigate(id) }
    return (
      <div className="relative" onMouseEnter={openThis} onMouseLeave={closeFlySoon}>
        <RailButton btnRef={btnRef} icon={group.icon} label={label} soft={childActive} onClick={openThis} />
        {fly?.id === group.section && createPortal(
          <div
            style={{ position: 'fixed', top: fly.top, left: 64, zIndex: 100 }}
            onMouseEnter={cancelFlyClose}
            onMouseLeave={closeFlySoon}
            className="min-w-[220px] max-h-[80vh] overflow-y-auto bg-surface border border-line/10 rounded-xl shadow-pop py-1.5 px-1.5"
          >
            <p className="px-2.5 pt-0.5 pb-1.5 text-2xs font-semibold text-ink-faint uppercase tracking-wider">{label}</p>
            <div className="space-y-0.5">
              {group.items.map(it => it.children ? (
                <div key={it.id} className="pt-1">
                  <p className="px-2.5 pb-1 text-[11px] font-medium text-ink-faint">{t(`nav.${it.id}.label`)}</p>
                  <div className="ml-2 pl-1.5 border-l border-line/10 space-y-0.5">
                    {it.children.map(c => (
                      <ChildItem key={c.id} item={c} small label={t(`nav.${c.id}.label`)}
                        active={currentPage === c.id} onClick={() => go(c.id)} />
                    ))}
                  </div>
                </div>
              ) : (
                <ChildItem key={it.id} item={it} small label={t(`nav.${it.id}.label`)}
                  active={currentPage === it.id} onClick={() => go(it.id)} />
              ))}
            </div>
          </div>,
          document.body
        )}
      </div>
    )
  }

  // Default (belum pernah di-klik): hanya grup halaman aktif yang terbuka, seperti
  // Pikat — menu muat satu layar. Pilihan buka/tutup user dihormati sesudahnya.
  const expanded = open ?? childActive
  return (
    <div>
      <button
        onClick={() => onToggle(expanded)}
        aria-expanded={expanded}
        className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold uppercase tracking-wider text-left transition-colors mb-0.5 group ${
          childActive ? 'tone-accent' : 'text-ink-faint hover:text-ink-muted hover:bg-fill/5'
        }`}
      >
        <group.icon className="w-4 h-4 flex-shrink-0" />
        <span className="flex-1 truncate">{label}</span>
        {childActive && <span className="w-1.5 h-1.5 rounded-full bg-current flex-shrink-0" aria-hidden="true" />}
        <ChevronDown className={`w-3.5 h-3.5 flex-shrink-0 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`} />
      </button>
      {expanded && (
        <div className="relative ml-4 pl-2.5 pb-1 border-l border-line/10 space-y-0.5">
          {group.items.map(it => it.children
            ? <ChildParent key={it.id} item={it} t={t} currentPage={currentPage}
                open={openSubs[it.id] ?? true} onToggle={() => toggleSub(it.id)} onNavigate={onNavigate} />
            : <ChildItem key={it.id} item={it} label={t(`nav.${it.id}.label`)}
                sub={it.hasSub ? t(`nav.${it.id}.sub`) : null}
                active={currentPage === it.id} onClick={() => onNavigate(it.id)} />
          )}
        </div>
      )}
    </div>
  )
}

// ─── Kaki sidebar: kartu user (Pikat) ────────────────────────────────────────
function UserAvatar({ user, profile, size = 'w-8 h-8' }) {
  if (profile.avatar) {
    return <img src={profile.avatar} alt="" className={`${size} rounded-full border border-line/10 object-cover flex-shrink-0`} />
  }
  return (
    <span className={`${size} rounded-full bg-gradient-to-br from-blue-500 to-violet-500 flex items-center justify-center flex-shrink-0 text-white text-xs font-semibold uppercase`}>
      {(profile.name || user?.email || '?').slice(0, 1)}
    </span>
  )
}

function SidebarFooter({ collapsed, onNavigate, setMobileOpen }) {
  const { user, signOut } = useAuth()
  const { profile } = useIdentity()
  if (!user) return null
  const name = profile.name || 'Akun SellerOS'
  const openProfile = () => { onNavigate('settings', { tab: 'profil' }); setMobileOpen(false) }
  const logout = (
    <button
      onClick={() => signOut()}
      title="Keluar" aria-label="Keluar"
      className={`${collapsed ? 'w-8 h-8' : 'w-7 h-7'} flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-fill/5 transition-colors flex-shrink-0`}
    >
      <LogOut className="w-4 h-4" />
    </button>
  )
  if (collapsed) {
    return (
      <div className="border-t border-line/5 px-2 py-3 flex flex-col items-center gap-2">
        <button onClick={openProfile} title={name} aria-label={`Profil ${name}`}><UserAvatar user={user} profile={profile} /></button>
        {logout}
      </div>
    )
  }
  return (
    <div className="border-t border-line/5 px-3 py-3">
      <div className="flex items-center gap-2.5 px-2 py-2">
        <button onClick={openProfile} className="flex items-center gap-2.5 flex-1 min-w-0 text-left rounded-lg" title="Buka profil">
          <UserAvatar user={user} profile={profile} />
          <span className="min-w-0">
            <span className="block text-xs font-semibold text-ink-strong truncate leading-tight">{name}</span>
            <span className="block text-2xs text-ink-faint truncate leading-tight">{user.email}</span>
          </span>
        </button>
        {logout}
      </div>
      <div className="flex items-center justify-between px-2 mt-1">
        <p className="text-2xs text-ink-faint">by Praise · SellerOS</p>
        <span className="w-1.5 h-1.5 rounded-full bg-success" title="Sistem online" role="img" aria-label="Sistem online" />
      </div>
    </div>
  )
}

function SidebarContent({
  collapsed, toggleSidebar, onClose, openSections, toggleSection, openSubs, toggleSub,
  currentPage, onNavigate,
  workspaces, currentWorkspace, onSwitchWorkspace, onWorkspaceChange, setMobileOpen, t,
  fly, openFly, closeFlySoon, cancelFlyClose, closeFlyNow,
}) {
  const go = (id) => { onNavigate(id); setMobileOpen(false) }
  return (
    <div className="flex flex-col h-full">
      {/* Kepala brand gaya Pikat: tile logo gelap + label kecil + nama sistem */}
      <div className={`border-b border-line/5 flex ${collapsed
        ? 'flex-col items-center gap-2 px-2 py-3'
        : 'items-center gap-2.5 px-4 py-4'}`}
      >
        <div className="w-9 h-9 rounded-xl overflow-hidden flex-shrink-0 bg-gray-900 flex items-center justify-center">
          <img src="/logo-selleros.svg" alt="SellerOS" className="w-full h-full object-contain p-2" />
        </div>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="text-2xs font-bold text-ink-faint uppercase tracking-[0.15em] truncate leading-tight">SellerOS</p>
            <p className="text-[13px] font-bold text-ink-strong leading-tight tracking-tight truncate">Seller Operating System</p>
          </div>
        )}
        {toggleSidebar && (
          <button
            onClick={toggleSidebar}
            aria-label={collapsed ? 'Lebarkan menu' : 'Ciutkan menu'}
            title={collapsed ? 'Lebarkan' : 'Ciutkan'}
            className="hidden lg:flex w-7 h-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-fill/5 transition-colors flex-shrink-0"
          >
            {collapsed ? <ChevronsRight className="w-4 h-4" /> : <ChevronsLeft className="w-4 h-4" />}
          </button>
        )}
        {onClose && (
          <button onClick={onClose} aria-label="Tutup menu"
            className="lg:hidden w-8 h-8 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-fill/5 transition-colors flex-shrink-0">
            <ChevronsLeft className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Workspace — kartu ber-border (lebar) / avatar saja (ciut) */}
      <div className={`border-b border-line/5 ${collapsed ? 'px-2 py-2' : 'px-3 py-3'}`}>
        <WorkspaceSwitcher
          workspaces={workspaces}
          current={currentWorkspace}
          onSwitch={onSwitchWorkspace}
          onChange={onWorkspaceChange}
          collapsed={collapsed}
        />
      </div>

      {/* Nav */}
      <nav aria-label="Menu utama" className={`flex-1 py-3 overflow-y-auto space-y-0.5 ${collapsed ? 'px-2' : 'px-3'}`}>
        {NAV.filter(g => g.flat).flatMap(g => g.items).map(item => (
          <TopItem key={item.id} item={item} collapsed={collapsed} label={t(`nav.${item.id}.label`)}
            active={currentPage === item.id} onClick={() => go(item.id)} />
        ))}
        <div className="h-px bg-line/10 mx-1 !my-2" aria-hidden="true" />
        {NAV.filter(g => !g.flat).map(group => (
          <NavGroup
            key={group.section}
            group={group}
            t={t}
            currentPage={currentPage}
            collapsed={collapsed}
            open={openSections[group.section]}
            onToggle={(cur) => toggleSection(group.section, cur)}
            openSubs={openSubs}
            toggleSub={toggleSub}
            onNavigate={go}
            fly={fly}
            openFly={openFly}
            closeFlySoon={closeFlySoon}
            cancelFlyClose={cancelFlyClose}
            closeFlyNow={closeFlyNow}
          />
        ))}
        {/* Pengaturan: baris gaya kepala grup (Pikat punya grup SETTINGS) */}
        {collapsed ? (
          <RailButton icon={Settings} label={t('nav.settings.label')} active={currentPage === 'settings'} onClick={() => go('settings')} />
        ) : (
          <button
            onClick={() => go('settings')}
            aria-current={currentPage === 'settings' ? 'page' : undefined}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold uppercase tracking-wider text-left transition-colors ${
              currentPage === 'settings' ? 'tone-accent' : 'text-ink-faint hover:text-ink-muted hover:bg-fill/5'
            }`}
          >
            <Settings className="w-4 h-4 flex-shrink-0" />
            <span className="flex-1 truncate">{t('nav.settings.label')}</span>
          </button>
        )}
      </nav>

      <SidebarFooter collapsed={collapsed} onNavigate={onNavigate} setMobileOpen={setMobileOpen} />
    </div>
  )
}

// Halaman yang memakai pemilih periode Kuadran (MonthPicker + Riwayat) di
// kanan atas. Halaman lain punya pemilih sendiri di konten (GMV Max: date
// range; Performa Toko: Lifetime) — disatukan ke kanan atas di Tahap 4.
const usesQuadrantPeriod = (page) =>
  !page.startsWith('gmv_') && !['overview', 'next_todo', 'report', 'import', 'calculator', 'products', 'performance', 'settings'].includes(page)

export default function Layout({
  currentPage, onNavigate,
  children, pageTitle, pageSubtitle,
  workspaces, currentWorkspace, onSwitchWorkspace, onWorkspaceChange,
}) {
  // Lebar/ciut sidebar persist per-device (gaya Praise: localStorage).
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try { return localStorage.getItem('sq_sidebar_collapsed') !== '1' } catch { return true }
  })
  function toggleSidebar() {
    setSidebarOpen(v => {
      const next = !v
      try { localStorage.setItem('sq_sidebar_collapsed', next ? '0' : '1') } catch { /* ignore */ }
      return next
    })
  }
  // Flyout submenu saat sidebar ciut — satu yang terbuka, close ditunda 160ms
  // supaya kursor sempat menyeberang dari ikon ke panel flyout.
  const [fly, setFly] = useState(null)
  const flyTimer = useRef(null)
  const openFly = (id, top) => { clearTimeout(flyTimer.current); setFly({ id, top }) }
  const closeFlySoon = () => { clearTimeout(flyTimer.current); flyTimer.current = setTimeout(() => setFly(null), 160) }
  const cancelFlyClose = () => clearTimeout(flyTimer.current)
  const closeFlyNow = () => { clearTimeout(flyTimer.current); setFly(null) }
  const [mobileOpen, setMobileOpen] = useState(false)
  // Elemen slot kanan atas header — diisi halaman via <HeaderSlot> (portal):
  // `actions` sederet kontrol, `meta` baris kecil di bawahnya.
  const [slotActions, setSlotActions] = useState(null)
  const [slotMeta, setSlotMeta] = useState(null)
  const headerSlots = useMemo(() => ({ actions: slotActions, meta: slotMeta }), [slotActions, slotMeta])
  // Kunci tanpa nilai = belum disentuh user → NavGroup memakai default "buka
  // bila berisi halaman aktif". Setelah diklik, pilihan user yang berlaku.
  const [openSections, setOpenSections] = useState({})
  const [openSubs, setOpenSubs] = useState({ gmv_monitoring: true })
  const { t } = useLang()

  function toggleSection(section, current) {
    setOpenSections(prev => ({ ...prev, [section]: !current }))
  }
  function toggleSub(id) {
    setOpenSubs(prev => ({ ...prev, [id]: !(prev[id] ?? true) }))
  }
  const { sessions, showHistory, setShowHistory, refreshSessions, loadSession } = useQuadrant()
  const crumb = findCrumb(currentPage)
  // Eyebrow hanya bila menambah info (grup › induk); "UTAMA" utk Overview tak perlu.
  const eyebrow = crumb && crumb.section !== 'MAIN'
    ? <>{t(`nav.${crumb.section}`)}{crumb.parent && <> <span className="opacity-60">›</span> {t(`nav.${crumb.parent}.label`)}</>}</>
    : null

  function handleLoadSession(session) {
    loadSession(session)
    setShowHistory(false)
    onNavigate('quadrant')
  }

  const sidebarProps = {
    openSections, toggleSection, openSubs, toggleSub, currentPage, onNavigate,
    workspaces, currentWorkspace, onSwitchWorkspace, onWorkspaceChange, setMobileOpen, t,
  }

  return (
    // Tinggi shell dikunci ke viewport (h-screen + overflow-hidden) agar sidebar
    // TETAP di tempat; hanya <main> yang scroll (overflow-auto).
    <div className="app-glow flex h-screen overflow-hidden bg-app text-ink">
      {/* Lompat ke konten: pengguna keyboard tidak perlu menelusuri ±20 item
          menu di tiap halaman. */}
      <a href="#konten-utama" className="skip-link">Lompat ke konten</a>
      {/* Desktop sidebar */}
      <aside
        className={`hidden lg:flex flex-col glass-panel border-r border-line/10 relative z-10 transition-[width] duration-200 ${
          sidebarOpen ? 'w-64' : 'w-16'
        } flex-shrink-0`}
      >
        <SidebarContent
          {...sidebarProps}
          collapsed={!sidebarOpen}
          toggleSidebar={toggleSidebar}
          fly={fly}
          openFly={openFly}
          closeFlySoon={closeFlySoon}
          cancelFlyClose={cancelFlyClose}
          closeFlyNow={closeFlyNow}
        />
      </aside>

      {/* Mobile sidebar overlay */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Menu"
          onKeyDown={e => { if (e.key === 'Escape') setMobileOpen(false) }}>
          {/* Drawer solid (bukan glass): overlay di atas konten, wajib opaque biar
              isi halaman tidak "berbayang" tembus. */}
          <div className="w-64 max-w-[85vw] bg-sidebar border-r border-line/10 flex flex-col">
            <SidebarContent {...sidebarProps} collapsed={false} toggleSidebar={null} onClose={() => setMobileOpen(false)} />
          </div>
          <div className="flex-1 bg-black/60" onClick={() => setMobileOpen(false)} aria-hidden="true" />
        </div>
      )}

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        {/* Bar atas HANYA di mobile (seperti AppShell Pikat): menu + logo + lonceng.
            Di desktop tidak ada topbar — judul ada di dalam konten. */}
        <header className="lg:hidden flex items-center gap-3 px-4 h-14 border-b border-line/10 glass-panel flex-shrink-0">
          <button onClick={() => setMobileOpen(true)} aria-label="Buka menu" aria-expanded={mobileOpen}
            className="w-10 h-10 -ml-2 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink">
            <Menu className="w-5 h-5" />
          </button>
          <div className="w-7 h-7 rounded-lg overflow-hidden flex-shrink-0 bg-gray-900 flex items-center justify-center">
            <img src="/logo-selleros.svg" alt="" className="w-full h-full object-contain p-1.5" />
          </div>
          <p className="flex-1 min-w-0 text-sm font-bold text-ink-strong truncate">SellerOS</p>
          <ApprovalBell />
        </header>

        {/* Page content */}
        {/* Frame konten disamakan dgn web affiliate Praise (AppShell): satu
            container di SHELL — 1440px saat sidebar lebar, FULL saat sidebar
            ciut. Halaman tak lagi memasang max-w sendiri (kecuali form). */}
        <main id="konten-utama" tabIndex={-1} className="flex-1 overflow-auto outline-none">
          <HeaderSlotContext.Provider value={headerSlots}>
          <div className={`mx-auto w-full transition-[max-width] duration-200 ${sidebarOpen ? 'max-w-[1440px]' : 'max-w-none'}`}>
            <div className="px-4 sm:px-6 pt-5 sm:pt-6">
              <PageHeader
                eyebrow={eyebrow}
                title={pageTitle}
                subtitle={pageSubtitle}
                actions={<>
                  <HeaderControls
                    bell={<span className="hidden lg:flex"><ApprovalBell /></span>}
                    showPeriod={usesQuadrantPeriod(currentPage)}
                  />
                  {/* display:contents → isi portal ikut baris flex kontrol */}
                  <div ref={setSlotActions} className="contents" />
                </>}
                meta={<span ref={setSlotMeta} className="inline-flex items-center gap-2 flex-wrap justify-end empty:hidden" />}
              />
            </div>
            {children}
          </div>
          </HeaderSlotContext.Provider>
        </main>
      </div>

      {/* Riwayat Periode — global, dibuka dari header atau tombol Riwayat */}
      {showHistory && (
        <HistoryPanel
          sessions={sessions}
          onClose={() => setShowHistory(false)}
          onSessionsChange={refreshSessions}
          onLoad={handleLoadSession}
        />
      )}

      {/* AI Assistant — tombol melayang + panel chat, global di semua halaman */}
      <AiAssistant key={currentWorkspace?.id ?? 'none'} currentPage={currentPage} currentWorkspace={currentWorkspace} />
    </div>
  )
}
