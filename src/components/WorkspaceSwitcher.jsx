import { useState, useRef, useEffect, useId } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Check, Plus, X, Store, Trash2 } from 'lucide-react'
import { PRESET_COLORS, clearWorkspaceLocalData } from '../utils/workspace'
import { createWorkspace, deleteWorkspace } from '../data/workspaces'
import { useIdentity } from '../contexts/IdentityContext'
import { toast, confirmDialog, pesanError } from './ui/feedback'
import useDialogA11y from './ui/useDialogA11y'
import Button from './ui/Button'

// Avatar workspace: pakai LOGO BRAND bila ada (diatur di Settings › Brand),
// jatuh ke inisial berwarna bila belum diset.
function WsAvatar({ ws, brand, size = 'sm' }) {
  const dim = size === 'md' ? 'w-9 h-9 text-2xs' : 'w-7 h-7 text-2xs'
  if (brand?.logo) {
    // Latar putih seperti tile brand di Pikat — logo transparan tetap terbaca di dark.
    return (
      <div className={`${dim} rounded-lg overflow-hidden flex-shrink-0 bg-white`}>
        <img src={brand.logo} alt="" className="w-full h-full object-cover" />
      </div>
    )
  }
  const initials = ws.name.slice(0, 2).toUpperCase()
  return (
    <div className={`${dim} rounded-lg flex items-center justify-center flex-shrink-0 font-bold text-white`}
      style={{ background: ws.color }}>
      {initials}
    </div>
  )
}

function CreateModal({ onClose, onCreated }) {
  const [name, setName] = useState('')
  const [color, setColor] = useState(PRESET_COLORS[0])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const panelRef = useRef(null)
  const nameId = useId()
  const titleId = useId()
  // Escape + focus trap + fokus kembali ke pemicu (dulu hanya Escape).
  useDialogA11y(panelRef, onClose)

  async function submit() {
    if (!name.trim() || busy) return
    setBusy(true); setErr(null)
    try {
      const ws = await createWorkspace({ name, color })
      await onCreated(ws)
      onClose()
    } catch (e) {
      console.error(e)
      setErr('Gagal membuat workspace. Coba lagi.')
      setBusy(false)
    }
  }

  // Portal ke <body>: overlay `fixed inset-0` HARUS lepas dari sidebar yang
  // ber-`backdrop-filter` (glass-panel), kalau tidak ia terjebak di kotak
  // sidebar → latar tak ter-dim & panel meleset (lihat pola createPortal di Layout).
  return createPortal(
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[60] flex items-center justify-center p-4">
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}
        className="bg-surface border border-line/10 rounded-2xl shadow-pop w-full max-w-sm p-6 outline-none">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Store className="w-4 h-4 text-accent" aria-hidden="true" />
            <h2 id={titleId} className="font-bold text-ink-strong">Buat Workspace</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup"
            className="w-8 h-8 -mr-2 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-fill/5 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor={nameId} className="block text-xs font-medium text-ink-muted mb-1.5">Nama toko / brand</label>
            <input id={nameId} data-autofocus="" type="text" value={name}
              onChange={e => setName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && submit()}
              placeholder="cth: AsterixSty Official"
              className="w-full bg-fill/5 border border-line/10 rounded-xl px-3 py-2.5 text-base sm:text-sm text-ink-strong placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-accent/50" />
          </div>

          <div>
            <p id={`${nameId}-warna`} className="block text-xs font-medium text-ink-muted mb-2">Warna</p>
            {/* Swatch: punya nama (aria-label) + status terpilih (aria-pressed);
                cincin pemilih ikut tema (dulu offset #1b1b1f + putih — hilang di terang). */}
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby={`${nameId}-warna`}>
              {PRESET_COLORS.map((c, i) => (
                <button key={c} type="button" onClick={() => setColor(c)}
                  aria-label={`Warna ${i + 1} (${c})`}
                  aria-pressed={color === c}
                  className={`w-7 h-7 rounded-lg transition-shadow ${color === c ? 'ring-2 ring-offset-2 ring-offset-surface ring-ink-strong' : ''}`}
                  style={{ background: c }} />
              ))}
            </div>
          </div>

          {/* Preview */}
          <div className="flex items-center gap-2 bg-fill/3 rounded-xl p-3">
            <div className="w-9 h-9 rounded-lg flex items-center justify-center font-bold text-white text-xs"
              style={{ background: color }}>
              {(name || 'WS').slice(0, 2).toUpperCase()}
            </div>
            <span className="text-sm text-ink truncate">{name || 'Workspace Baru'}</span>
          </div>

          {err && <p role="alert" className="text-xs text-danger">{err}</p>}

          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose} disabled={busy} className="flex-1">
              Batal
            </Button>
            <Button variant="primary" onClick={submit} disabled={!name.trim() || busy} className="flex-1">
              {busy ? 'Membuat…' : 'Buat'}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default function WorkspaceSwitcher({ workspaces, current, onSwitch, onChange, collapsed }) {
  const [open, setOpen] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const ref = useRef(null)
  const { brandFor } = useIdentity()

  useEffect(() => {
    function onClick(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  // Hapus workspace = hapus SEMUA periode & riwayatnya. Dialog menyebut nama
  // workspace dan meminta nama itu diketik ulang (dulu confirm() generik).
  async function handleDelete(ws) {
    if (workspaces.length <= 1) {
      toast.warning('Tidak bisa menghapus workspace terakhir.')
      return
    }
    const nama = brandFor(ws.id).name || ws.name
    setOpen(false)
    const ok = await confirmDialog({
      title: `Hapus workspace "${nama}"?`,
      message: 'Semua periode, produk, dan riwayat di workspace ini ikut terhapus dan tidak bisa dikembalikan.',
      confirmLabel: 'Hapus workspace',
      danger: true,
      requireText: nama,
    })
    if (!ok) return
    try {
      await deleteWorkspace(ws.id)
      clearWorkspaceLocalData(ws.id)
      await onChange()
      toast.success(`Workspace "${nama}" dihapus.`)
    } catch (err) {
      console.error(err)
      toast.error(pesanError('Gagal menghapus workspace. Coba lagi.', err))
    }
  }

  if (!current) return null

  const currentBrand = brandFor(current.id)

  return (
    <>
      <div ref={ref} className="relative">
        {/* Kartu workspace gaya Pikat (redesign Tahap 2): ber-border saat lebar,
            avatar saja saat sidebar diciutkan. */}
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-haspopup="true"
          title={collapsed ? (currentBrand.name || current.name) : undefined}
          aria-label={collapsed ? `Workspace: ${currentBrand.name || current.name}` : undefined}
          className={collapsed
            ? 'w-11 h-11 mx-auto flex items-center justify-center rounded-xl hover:bg-fill/5 transition-colors'
            : `w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl border bg-surface transition-colors ${
              open ? 'border-accent/40' : 'border-line/10 hover:border-line/20'}`}>
          <WsAvatar ws={current} brand={currentBrand} size="md" />
          {!collapsed && (
            <>
              <div className="flex-1 min-w-0 text-left">
                <p className="font-bold text-ink-strong text-body-sm leading-tight truncate">{currentBrand.name || current.name}</p>
                <p className="text-2xs text-ink-faint truncate leading-tight mt-0.5">{currentBrand.name ? current.name : 'Workspace'}</p>
              </div>
              <ChevronDown className={`w-4 h-4 text-ink-muted transition-transform ${open ? 'rotate-180' : ''}`} />
            </>
          )}
        </button>

        {/* Dropdown */}
        {open && (
          <div className="absolute top-full left-0 right-0 mt-2 bg-surface border border-line/10 rounded-xl shadow-pop py-1.5 z-50 min-w-56"
            onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}>
            <p className="text-xs text-ink-faint px-3 py-1.5 font-semibold uppercase tracking-wider">Workspace</p>
            <div className="max-h-64 overflow-y-auto">
              {workspaces.map(ws => {
                const b = brandFor(ws.id)
                const nama = b.name || ws.name
                // Baris = tombol pindah + tombol hapus BERSEBELAHAN (dulu <span
                // onClick> di dalam <button>: tak bisa difokus keyboard & HTML
                // tak valid). Tombol hapus selalu terlihat di layar sentuh.
                return (
                <div key={ws.id} className="flex items-center hover:bg-fill/5 transition-colors group pr-1.5">
                  <button type="button" onClick={() => { onSwitch(ws.id); setOpen(false) }}
                    aria-current={ws.id === current.id ? 'true' : undefined}
                    className="flex-1 min-w-0 flex items-center gap-2.5 pl-3 pr-1 py-2">
                    <WsAvatar ws={ws} brand={b} />
                    <span className="flex-1 text-left text-sm text-ink truncate">{nama}</span>
                    {ws.id === current.id && <Check className="w-3.5 h-3.5 text-accent flex-shrink-0" aria-label="Aktif" />}
                  </button>
                  {ws.id !== current.id && workspaces.length > 1 && (
                    <button type="button" onClick={() => handleDelete(ws)}
                      aria-label={`Hapus workspace ${nama}`} title="Hapus workspace"
                      className="w-8 h-8 flex items-center justify-center rounded-lg flex-shrink-0 text-ink-faint hover:text-danger hover:bg-danger/10 transition-[opacity,color,background-color] [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ) })}
            </div>
            <div className="border-t border-line/5 mt-1 pt-1">
              <button type="button" onClick={() => { setShowCreate(true); setOpen(false) }}
                className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-fill/5 transition-colors text-blue-400">
                <div className="w-7 h-7 rounded-lg border border-dashed border-blue-400/40 flex items-center justify-center flex-shrink-0">
                  <Plus className="w-3.5 h-3.5" />
                </div>
                <span className="text-sm font-medium">Buat workspace baru</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {showCreate && (
        <CreateModal
          onClose={() => setShowCreate(false)}
          onCreated={async (ws) => { await onChange(); onSwitch(ws.id) }}
        />
      )}
    </>
  )
}
