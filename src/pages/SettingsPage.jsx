import { useState, useRef, useEffect, useCallback } from 'react'
import {
  ShieldCheck, ShieldOff, LogOut, AlertCircle, CheckCircle2,
  User, Palette, Users, Camera, Save, Store, Mail, UserPlus,
  Plug, Loader2, Link2Off, RefreshCw,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useIdentity } from '../contexts/IdentityContext'
import { fileToAvatarDataUrl } from '../data/localIdentity'
import { supabase } from '../lib/supabase'
import { createPkce, buildAuthorizeUrl, stashOAuthSession, fetchAdvertisers, startOfficialConnect } from '../lib/tiktokOAuth'
import { postJson } from '../lib/apiClient'
import { listMembers, listPendingInvites, inviteMember, setMemberRole, removeMember, revokeInvite } from '../data/team'
import { getConnection, getOfficialConnection, deleteConnection, saveAdvertiser } from '../data/tiktokConnection'
import { getExecutionSettings, saveExecutionSettings, createApproval } from '../data/gmvmaxApprovals'
import EligibilityAlert from '../components/gmvmax/EligibilityAlert'
import PikatIntegrasiSection from '../components/gmvmax/PikatIntegrasiSection'
import SegmentedControl from '../components/ui/SegmentedControl'
import Button from '../components/ui/Button'
import { confirmDialog, toast } from '../components/ui/feedback'

// Status simpan yang seragam ("Tersimpan", tanpa titik) di wilayah live yang
// selalu ada di DOM, supaya pembaca layar mengumumkannya (audit UI 2026-12-20).
function SaveStatus({ saved, error, busy, okText = 'Tersimpan', className = '' }) {
  return (
    <span aria-live="polite" className={`inline-flex items-center gap-1.5 text-xs ${className}`}>
      {busy && <span className="text-ink-muted">Menyimpan…</span>}
      {!busy && error && <span role="alert" className="inline-flex items-center gap-1.5 text-red-300"><AlertCircle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />{error}</span>}
      {!busy && !error && saved && <span className="inline-flex items-center gap-1.5 text-green-400"><CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />{saved === true ? okText : saved}</span>}
    </span>
  )
}

const TABS = [
  { id: 'profil', label: 'Profil', icon: User },
  { id: 'brand', label: 'Brand', icon: Palette },
  { id: 'integrasi', label: 'Integrasi', icon: Plug },
  { id: 'team', label: 'Team', icon: Users },
]

export default function SettingsPage({ initialTab = 'profil', currentWorkspace }) {
  const [tab, setTab] = useState(initialTab)
  // Loncat ke tab yang diminta dari menu profil (Profil/Brand/Team).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setTab(initialTab) }, [initialTab])

  return (
    <div className="px-4 sm:px-6 py-5 sm:py-6 max-w-3xl space-y-5">
      {/* Tab bar (Akun · Brand · Tim), gaya Praise */}
      <SegmentedControl ariaLabel="Bagian Pengaturan" value={tab} onChange={setTab}
        options={TABS.map(({ id, label, icon }) => ({ value: id, label, icon }))} />

      {tab === 'profil' && <ProfilTab />}
      {tab === 'brand' && <BrandTab currentWorkspace={currentWorkspace} />}
      {tab === 'integrasi' && (
        <div className="space-y-6">
          <IntegrasiTab currentWorkspace={currentWorkspace} />
          <PikatIntegrasiSection currentWorkspace={currentWorkspace} />
          <ExecutionSection currentWorkspace={currentWorkspace} />
        </div>
      )}
      {tab === 'team' && <TeamTab currentWorkspace={currentWorkspace} />}
    </div>
  )
}

// ── Tab Profil: foto + nama + email + no. WA + privasi + keluar ────────────
function ProfilTab() {
  const { user, profile: acct, isAdmin, refreshProfile, signOut } = useAuth()
  const { profile, saveProfile } = useIdentity()
  const fileRef = useRef(null)
  const [name, setName] = useState(profile.name || '')
  const [phone, setPhone] = useState(profile.phone || '')
  const [dirty, setDirty] = useState(false)
  const [savedProfile, setSavedProfile] = useState(false)
  const [imgErr, setImgErr] = useState(null)

  async function onPickPhoto(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setImgErr(null)
    if (file.size > 2 * 1024 * 1024) { setImgErr('Ukuran maksimal 2 MB.'); return }
    try {
      const dataUrl = await fileToAvatarDataUrl(file, 256)
      await saveProfile({ avatar: dataUrl })
    } catch (err) { setImgErr(err?.message || 'Gagal memproses gambar.') }
  }

  // Sejak profil pindah ke DB, simpan bisa GAGAL. Jangan menampilkan
  // "Tersimpan" sebelum server benar-benar menerima — itu kebohongan yang
  // membuat orang mengira datanya aman.
  async function saveInfo() {
    setImgErr(null)
    try {
      await saveProfile({ name: name.trim(), phone: phone.trim() })
      setDirty(false); setSavedProfile(true)
      setTimeout(() => setSavedProfile(false), 2500)
    } catch (err) { setImgErr(err?.message || 'Gagal menyimpan profil.') }
  }

  return (
    <div className="space-y-5">
      <section className="bg-surface rounded-xl border border-line/10 shadow-card p-5">
        <h2 className="text-sm font-semibold text-ink-strong mb-4 flex items-center gap-2">
          <User className="w-4 h-4 text-blue-500" /> Informasi Profil
        </h2>

        {/* Foto profil */}
        <div className="flex items-center gap-4 mb-5">
          <button type="button" onClick={() => fileRef.current?.click()} aria-label="Ganti foto profil"
            className="relative w-16 h-16 rounded-2xl overflow-hidden bg-fill/5 border border-line/10 flex items-center justify-center group flex-shrink-0">
            {profile.avatar
              ? <img src={profile.avatar} alt="Foto profil" className="w-full h-full object-cover" />
              : <span className="text-xl font-bold text-ink-muted uppercase">{(name || user?.email || '?')[0]}</span>}
            <span className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
              <Camera className="w-5 h-5 text-white" />
            </span>
          </button>
          <div>
            <p className="text-sm font-medium text-ink">Foto Profil</p>
            <p className="text-xs text-ink-faint">JPG / PNG / WEBP · maks 2 MB</p>
            {imgErr && <p role="alert" className="text-xs text-red-400 mt-1">{imgErr}</p>}
          </div>
          <input ref={fileRef} type="file" accept="image/*" onChange={onPickPhoto} className="hidden" tabIndex={-1} aria-hidden="true" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Nama">
            <input value={name} onChange={e => { setName(e.target.value); setDirty(true) }}
              placeholder="Nama tampilan" className={inputCls} />
          </Field>
          <Field label="No. WhatsApp / Telepon">
            <input value={phone} onChange={e => { setPhone(e.target.value); setDirty(true) }}
              placeholder="08xxxxxxxxxx" inputMode="tel" className={inputCls} />
          </Field>
        </div>
        <div className="mt-4">
          <Field label="Email">
            <input value={user?.email || ''} disabled className={`${inputCls} opacity-60 cursor-not-allowed`} />
          </Field>
          <p className="text-xs text-ink-faint mt-1">Email login. Tidak bisa diubah dari sini.</p>
        </div>

        <div className="flex items-center gap-3 mt-5">
          <Button variant="primary" icon={Save} onClick={saveInfo} disabled={!dirty}>Simpan Profil</Button>
          <SaveStatus saved={savedProfile} />
          <span className="ml-auto text-2xs text-ink-faint uppercase tracking-wide">
            {isAdmin ? 'Admin' : 'Pengguna'}
          </span>
        </div>
      </section>

      <PrivacySection user={user} profile={acct} refreshProfile={refreshProfile} />

      <section className="bg-surface rounded-xl border border-line/10 shadow-card p-5">
        <button type="button" onClick={() => signOut()}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-red-500/25 text-red-400 hover:bg-red-500/10 transition-colors">
          <LogOut className="w-4 h-4" /> Keluar
        </button>
      </section>
    </div>
  )
}

// ── Tab Brand: logo + nama brand per workspace aktif → tampil di sidebar ───
function BrandTab({ currentWorkspace }) {
  const { brandFor, saveBrand } = useIdentity()
  const wsId = currentWorkspace?.id || null
  const brand = brandFor(wsId)
  const fileRef = useRef(null)
  const [name, setName] = useState(brand.name || '')
  const [dirty, setDirty] = useState(false)
  const [saved, setSaved] = useState(false)
  const [imgErr, setImgErr] = useState(null)

  // Sinkronkan field saat ganti workspace.
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { setName(brandFor(wsId).name || ''); setDirty(false) }, [wsId])

  if (!wsId) {
    return <section className="bg-surface rounded-xl border border-line/10 shadow-card p-8 text-center">
      <p className="text-sm text-ink-faint">Pilih workspace dulu untuk mengatur brand.</p>
    </section>
  }

  async function onPickLogo(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setImgErr(null)
    if (file.size > 2 * 1024 * 1024) { setImgErr('Ukuran maksimal 2 MB.'); return }
    try { await saveBrand(wsId, { logo: await fileToAvatarDataUrl(file, 256) }) }
    catch (err) { setImgErr(pesanBrand(err)) }
  }
  async function saveName() {
    setImgErr(null)
    try {
      await saveBrand(wsId, { name: name.trim() })
      setDirty(false); setSaved(true); setTimeout(() => setSaved(false), 2500)
    } catch (err) { setImgErr(pesanBrand(err)) }
  }

  return (
    <section className="bg-surface rounded-xl border border-line/10 shadow-card p-5">
      <h2 className="text-sm font-semibold text-ink-strong mb-1 flex items-center gap-2">
        <Palette className="w-4 h-4 text-blue-500" /> Brand Workspace
      </h2>
      <p className="text-xs text-ink-muted mb-4">
        Logo & nama brand untuk <span className="text-ink font-medium">{currentWorkspace.name}</span> —
        tampil di pemilih workspace pada sidebar.
      </p>

      <div className="flex items-center gap-4 mb-5">
        <button type="button" onClick={() => fileRef.current?.click()} aria-label="Ganti logo brand"
          className="relative w-16 h-16 rounded-2xl overflow-hidden bg-fill/5 border border-line/10 flex items-center justify-center group flex-shrink-0">
          {brand.logo
            ? <img src={brand.logo} alt="Logo brand" className="w-full h-full object-cover" />
            : <Store className="w-6 h-6 text-ink-muted" />}
          <span className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <Camera className="w-5 h-5 text-white" />
          </span>
        </button>
        <div>
          <p className="text-sm font-medium text-ink">Logo Brand</p>
          <p className="text-xs text-ink-faint">JPG / PNG / WEBP · maks 2 MB</p>
          {imgErr && <p role="alert" className="text-xs text-red-400 mt-1">{imgErr}</p>}
        </div>
        <input ref={fileRef} type="file" accept="image/*" onChange={onPickLogo} className="hidden" tabIndex={-1} aria-hidden="true" />
      </div>

      <Field label="Nama Brand">
        <input value={name} onChange={e => { setName(e.target.value); setDirty(true) }}
          placeholder={currentWorkspace.name} className={inputCls} />
      </Field>

      <div className="flex items-center gap-3 mt-5">
        <Button variant="primary" icon={Save} onClick={saveName} disabled={!dirty}>Simpan Brand</Button>
        <SaveStatus saved={saved} />
      </div>
    </section>
  )
}

// ── Tab Integrasi: koneksi TikTok Ads MCP (OAuth PKCE) per workspace ───────
function IntegrasiTab({ currentWorkspace }) {
  const wsId = currentWorkspace?.id || null
  const [conn, setConn] = useState(null)
  const [official, setOfficial] = useState(null)
  const [tokenExpired, setExpired] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [okMsg, setOkMsg] = useState(null)

  // Terapkan koneksi + hitung kedaluwarsa (Date.now di luar render = murni).
  function applyConn(c) {
    setConn(c)
    setExpired(!!c && Date.parse(c.expires_at) <= Date.now())
  }

  useEffect(() => {
    let active = true
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true); setError(null)
    Promise.all([getConnection(wsId), getOfficialConnection(wsId)])
      .then(([c, o]) => { if (active) { applyConn(c); setOfficial(o) } })
      .catch(e => { if (active) setError(e.message || 'Gagal memuat koneksi.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [wsId])

  async function connect() {
    if (!wsId) return
    setBusy(true); setError(null)
    try {
      const { verifier, challenge, state } = await createPkce()
      stashOAuthSession({ verifier, state, wsId })
      window.location.assign(buildAuthorizeUrl({ challenge, state }))
    } catch (e) {
      setError(e.message || 'Gagal memulai koneksi.'); setBusy(false)
    }
  }

  async function disconnect() {
    const ok = await confirmDialog({
      title: 'Putuskan koneksi TikTok Ads?',
      message: `Sinkron otomatis GMV Max untuk ${currentWorkspace?.name || 'workspace ini'} berhenti sampai disambungkan lagi. Data yang sudah tersinkron tetap tersimpan.`,
      confirmLabel: 'Putuskan', danger: true,
    })
    if (!ok) return
    setBusy(true); setError(null); setOkMsg(null)
    try { await deleteConnection(wsId); applyConn(null); setOkMsg('Koneksi diputus.') }
    catch (e) { setError(e.message || 'Gagal memutus koneksi.') }
    finally { setBusy(false) }
  }

  async function renew() {
    setBusy(true); setError(null); setOkMsg(null)
    try {
      // Perpanjangan dikerjakan server: browser tak lagi memegang refresh_token,
      // cukup menyebut workspace-nya (api/tiktok/renew).
      await postJson('/api/tiktok/renew', { workspace_id: wsId })
      applyConn(await getConnection(wsId))
      setOkMsg('Token diperbarui.')
    } catch (e) {
      const msg = String(e?.message || '')
      // Refresh token TikTok punya masa hidup sendiri; kalau ikut hangus,
      // satu-satunya jalan adalah OAuth ulang — arahkan ke "Sambungkan ulang".
      setError(/expired|invalid_grant/i.test(msg)
        ? 'Refresh token sudah hangus — klik "Sambungkan ulang" untuk login TikTok lagi (koneksi & pemetaan toko tetap tersimpan).'
        : msg || 'Gagal memperbarui token.')
    } finally { setBusy(false) }
  }

  if (!wsId) {
    return <section className="bg-surface rounded-xl border border-line/10 shadow-card p-8 text-center">
      <p className="text-sm text-ink-faint">Pilih workspace dulu untuk mengatur integrasi.</p>
    </section>
  }

  // Saat API resmi aktif, token MCP tak lagi dipakai — umurnya bukan masalah.
  const viaOfficial = !!official?.is_active
  const expired = tokenExpired && !viaOfficial
  const expLabel = conn ? new Date(conn.expires_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : ''

  return (
    <section className="bg-surface rounded-xl border border-line/10 shadow-card p-5">
      <h2 className="text-sm font-semibold text-ink-strong mb-1 flex items-center gap-2">
        <Plug className="w-4 h-4 text-blue-500" /> TikTok Ads (GMV Max)
      </h2>
      <p className="text-xs text-ink-muted mb-4 leading-relaxed">
        Sambungkan akun TikTok Ads untuk <span className="text-ink font-medium">{currentWorkspace.name}</span> agar
        data GMV Max tersinkron otomatis — tanpa upload manual. Login dilakukan langsung di TikTok; token
        disimpan aman & diperpanjang otomatis.
      </p>

      {loading ? (
        <div role="status" className="flex items-center gap-2 text-sm text-ink-faint py-4">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Memuat status…
        </div>
      ) : conn ? (
        <div className="space-y-3">
        <div className={`rounded-xl border p-4 ${expired ? 'border-amber-500/25 bg-amber-500/5' : 'border-green-500/25 bg-green-500/5'}`}>
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${expired ? 'bg-amber-500/15' : 'bg-green-500/15'}`}>
                <CheckCircle2 className={`w-4 h-4 ${expired ? 'text-amber-400' : 'text-green-400'}`} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink-strong">
                  {conn.advertiser_name || conn.advertiser_id || 'Akun TikTok tersambung'}
                </p>
                <p className="text-xs text-ink-muted mt-0.5">
                  {viaOfficial ? 'Aktif · API resmi, tanpa kedaluwarsa' : `${expired ? 'Token kedaluwarsa — perbarui.' : 'Aktif'} · berlaku s/d ${expLabel}`}
                </p>
                <p className="text-2xs text-ink-faint mt-0.5">scope {conn.scope || '—'}</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 mt-4">
            {/* Primary hanya saat token kedaluwarsa (aksi yang memang dibutuhkan);
                selebihnya sekunder — satu tombol biru penuh per layar. */}
            <Button size="sm" variant={expired ? 'primary' : 'secondary'} onClick={renew} disabled={busy}
              icon={busy ? Loader2 : RefreshCw} className={busy ? '[&>svg]:animate-spin' : ''}>
              Perbarui token
            </Button>
            {/* OAuth ulang di atas baris koneksi yang SAMA (saveConnection upsert
                by workspace_id) — id koneksi tak berubah, jadi aman dari FK
                gmvmax_tenant_adv_conn_same_ws dan pemetaan tenant tetap valid.
                Ini jalur wajib bila refresh_token ikut kedaluwarsa. */}
            <Button size="sm" variant="secondary" icon={Plug} onClick={connect} disabled={busy}>Sambungkan ulang</Button>
            <Button size="sm" variant="danger" icon={Link2Off} onClick={disconnect} disabled={busy}>Putuskan</Button>
          </div>
        </div>

        {/* Eligibility tenant dari Feature Registry — hanya muncul bila TERBLOKIR.
            Diletakkan tepat di atas pemetaan akun karena itulah kendalinya. */}
        <EligibilityAlert wsId={wsId} />

        <OfficialApiSection wsId={wsId} off={official} />

        {/* Pemetaan advertiser/toko: 1 workspace ↔ 1 advertiser */}
        <AdvertiserSection conn={conn} wsId={wsId} onSaved={async () => applyConn(await getConnection(wsId))} />
        </div>
      ) : (
        <Button variant="primary" onClick={connect} disabled={busy}
          icon={busy ? Loader2 : Plug} className={busy ? '[&>svg]:animate-spin' : ''}>
          Sambungkan TikTok Ads
        </Button>
      )}

      <SaveStatus error={error} saved={okMsg} className="mt-3 empty:mt-0 flex" />
    </section>
  )
}

// Marketing API resmi: disambungkan berdampingan dengan MCP, dan baru dipakai
// setelah angkanya dibandingkan (scripts/gmvmax-official-parity.mjs --activate).
function OfficialApiSection({ wsId, off }) {
  const status = !off ? 'Belum tersambung. Data masih lewat MCP.'
    : off.is_active ? 'Aktif. Data diambil lewat API resmi, token tidak kedaluwarsa.'
      : 'Tersambung, menunggu diaktifkan. Data masih lewat MCP.'

  return (
    <div className="rounded-xl border border-line/10 bg-fill/5 p-4">
      <div className="flex items-center gap-2 mb-1">
        <Plug className="w-4 h-4 text-blue-400" aria-hidden="true" />
        <p className="text-sm font-semibold text-ink-strong">TikTok Marketing API resmi</p>
      </div>
      <p className="text-xs text-ink-muted mb-3">{status}</p>
      <Button size="sm" variant="secondary" icon={Plug} onClick={() => startOfficialConnect(wsId)}>
        {off ? 'Sambungkan ulang API resmi' : 'Sambungkan API resmi'}
      </Button>
    </div>
  )
}

// Pemetaan advertiser/toko untuk workspace (1 workspace ↔ 1 advertiser).
// Enumerasi lewat proxy serverless (MCP kena CORS dari browser).
function AdvertiserSection({ conn, wsId, onSaved }) {
  const [list, setList] = useState(null)
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)

  async function load() {
    setPicking(true); setErr(null); setBusy(true)
    try { setList(await fetchAdvertisers(conn.workspace_id)) }
    catch (e) { setErr(e.message || 'Gagal memuat daftar akun.') }
    finally { setBusy(false) }
  }
  async function choose(a) {
    setBusy(true); setErr(null)
    try { await saveAdvertiser(a, wsId); await onSaved(); setPicking(false); setList(null) }
    catch (e) { setErr(e.message || 'Gagal menyimpan pilihan.') }
    finally { setBusy(false) }
  }

  return (
    <div className="rounded-xl border border-line/10 bg-fill/5 p-4">
      <div className="flex items-center gap-2 mb-2">
        <Store className="w-4 h-4 text-blue-400" aria-hidden="true" />
        <p className="text-sm font-semibold text-ink-strong">Akun / Toko TikTok Ads</p>
      </div>

      {conn.advertiser_id ? (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-ink truncate">{conn.advertiser_name || conn.advertiser_id}</p>
            <p className="text-2xs text-ink-faint font-mono">{conn.advertiser_id}</p>
          </div>
          <button type="button" onClick={load} disabled={busy} aria-label="Ubah akun/toko TikTok Ads" className="text-xs text-blue-400 hover:underline disabled:opacity-40">Ubah</button>
        </div>
      ) : !picking ? (
        <>
          <p className="text-xs text-ink-muted mb-3">Pilih akun/toko mana yang datanya disinkron untuk workspace ini.</p>
          <Button size="sm" variant="secondary" onClick={load} disabled={busy}
            icon={busy ? Loader2 : Store} className={busy ? '[&>svg]:animate-spin' : ''}>
            Pilih toko
          </Button>
        </>
      ) : null}

      {picking && (
        <div className="mt-3 space-y-1.5">
          {busy && !list && <p role="status" className="text-xs text-ink-faint flex items-center gap-2"><Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Memuat akun…</p>}
          {list?.map(a => {
            const active = conn.advertiser_id === a.advertiser_id
            return (
              <button type="button" key={a.advertiser_id} onClick={() => choose(a)} disabled={busy} aria-pressed={active}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left text-sm border transition-colors ${active ? 'border-accent/50 bg-accent/10' : 'border-line/10 hover:bg-fill/10'}`}>
                <span className="min-w-0 truncate"><span className="text-ink font-medium">{a.advertiser_name}</span><span className="text-2xs text-ink-faint font-mono"> · {a.advertiser_id}</span></span>
                {active && <CheckCircle2 className="w-4 h-4 text-blue-400 flex-shrink-0" />}
              </button>
            )
          })}
          {list && list.length === 0 && <p className="text-xs text-ink-faint">Tak ada akun advertiser terlihat oleh token ini.</p>}
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-xs text-red-300 flex items-center gap-1.5"><AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />{err}</p>}
    </div>
  )
}

// ── Tab Team: anggota & undangan ───────────────────────────────────────────
// Baca langsung dari Supabase (RLS menjaga), tulis selalu lewat server —
// workspace_members sengaja tak bisa ditulis browser (lihat src/data/team.js).
function TeamTab({ currentWorkspace }) {
  const { user } = useAuth()
  const wsId = currentWorkspace?.id || null
  const [members, setMembers] = useState([])
  const [invites, setInvites] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('editor')
  const [link, setLink] = useState(null)
  const [copied, setCopied] = useState(false)

  const muat = useCallback(async () => {
    if (!wsId) { setLoading(false); return }
    setLoading(true); setErr(null)
    try {
      const [m, i] = await Promise.all([listMembers(wsId), listPendingInvites(wsId)])
      setMembers(m); setInvites(i)
    } catch (e) { setErr(e.message || 'Gagal memuat anggota.') }
    finally { setLoading(false) }
  }, [wsId])

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { muat() }, [muat])

  const akuOwner = members.find(m => m.user_id === user?.id)?.role === 'owner'

  async function jalankan(fn, sesudah) {
    setBusy(true); setErr(null)
    // Bersihkan tautan undangan terakhir dulu: setelah dibatalkan atau setelah
    // aksi lain, tautan lama sudah mati tapi kotaknya masih mengajak
    // "kirim tautan ini" — orang bisa mengirim tautan yang tak berguna.
    setLink(null)
    try { const r = await fn(); sesudah?.(r); await muat() }
    catch (e) { setErr(e.message || 'Gagal.') }
    finally { setBusy(false) }
  }

  if (!wsId) {
    return <section className="bg-surface rounded-xl border border-line/10 shadow-card p-8 text-center">
      <p className="text-sm text-ink-muted">Pilih workspace dulu.</p>
    </section>
  }

  return (
    <section className="bg-surface rounded-xl border border-line/10 shadow-card p-5 space-y-5">
      <div>
        <h2 className="text-sm font-semibold text-ink-strong flex items-center gap-2">
          <Users className="w-4 h-4 text-blue-500" /> Anggota Tim
        </h2>
        <p className="text-2xs text-ink-faint mt-1">
          Anggota melihat data workspace ini. <b>Editor</b> bisa mengubah, <b>viewer</b> hanya membaca.
          Koneksi TikTok & pengelolaan anggota tetap milik pemilik.
        </p>
      </div>

      {err && (
        <div role="alert" className="flex items-start gap-2 bg-danger/10 border border-danger/25 rounded-xl p-3">
          <AlertCircle className="w-4 h-4 text-danger flex-shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-xs text-ink">{err}</p>
        </div>
      )}

      {loading ? (
        <p role="status" className="text-xs text-ink-faint flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Memuat…
        </p>
      ) : (
        <div className="space-y-2">
          {members.map(m => (
            <div key={m.user_id} className="flex items-center gap-3 p-3 rounded-xl bg-fill/5 border border-line/10">
              {/* Avatar inisial: nada aksen tipis, bukan isian biru penuh per baris. */}
              <div className="w-9 h-9 rounded-xl tone-accent flex items-center justify-center text-sm font-bold uppercase flex-shrink-0" aria-hidden="true">
                {(m.email || '?')[0]}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink truncate">{m.email}</p>
                {m.user_id === user?.id && <p className="text-2xs text-ink-faint">kamu</p>}
              </div>
              {m.role === 'owner' || !akuOwner || m.user_id === user?.id ? (
                <span className="text-2xs font-semibold uppercase tracking-wide px-2 py-1 rounded-md bg-blue-500/15 text-blue-400">
                  {m.role === 'owner' ? 'Pemilik' : m.role === 'editor' ? 'Editor' : 'Viewer'}
                </span>
              ) : (
                <>
                  <select value={m.role} disabled={busy} aria-label={`Peran ${m.email}`}
                    onChange={e => jalankan(() => setMemberRole(m.user_id, e.target.value, wsId))}
                    className="bg-fill/5 border border-line/10 rounded-lg px-2 py-1.5 text-xs text-ink">
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </select>
                  <button type="button" disabled={busy}
                    onClick={async () => {
                      const ok = await confirmDialog({
                        title: 'Keluarkan anggota?',
                        message: <><span className="font-semibold text-ink">{m.email}</span> tidak bisa lagi membuka data {currentWorkspace?.name || 'workspace ini'}. Bisa diundang ulang nanti.</>,
                        confirmLabel: 'Keluarkan', danger: true,
                      })
                      if (ok) jalankan(() => removeMember(m.user_id, wsId), () => toast.success(`${m.email} dikeluarkan.`))
                    }}
                    className="text-xs text-red-400 hover:underline disabled:opacity-40">Keluarkan</button>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {invites.length > 0 && (
        <div className="space-y-2">
          <p className="text-2xs font-semibold uppercase tracking-wide text-ink-faint">Menunggu diterima</p>
          {invites.map(i => (
            <div key={i.token} className="flex items-center gap-3 p-3 rounded-xl bg-amber-500/5 border border-amber-500/20">
              <Mail className="w-4 h-4 text-amber-400 flex-shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-ink truncate">{i.email}</p>
                <p className="text-2xs text-ink-faint">
                  {i.role} · berlaku s/d {new Date(i.expires_at).toLocaleDateString('id-ID', { dateStyle: 'medium' })}
                </p>
              </div>
              <button type="button" disabled={busy} aria-live="polite"
                onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}/join-team?t=${i.token}`); setCopied(i.token); setTimeout(() => setCopied(false), 2000) }}
                className="text-xs text-blue-400 hover:underline">{copied === i.token ? 'Tersalin' : 'Salin tautan'}</button>
              {akuOwner && (
                <button type="button" disabled={busy} onClick={async () => {
                  const ok = await confirmDialog({
                    title: 'Batalkan undangan?',
                    message: `Tautan undangan untuk ${i.email} berhenti berfungsi.`,
                    confirmLabel: 'Batalkan undangan', cancelLabel: 'Kembali', danger: true,
                  })
                  if (ok) jalankan(() => revokeInvite(i.token, wsId))
                }}
                  className="text-xs text-red-400 hover:underline disabled:opacity-40">Batalkan</button>
              )}
            </div>
          ))}
        </div>
      )}

      {akuOwner ? (
        <div className="space-y-3 pt-1">
          <div className="flex gap-2">
            <input value={email} onChange={e => setEmail(e.target.value)} type="email" aria-label="Email anggota baru"
              placeholder="email anggota baru" className={`${inputCls} flex-1`} />
            <select value={role} onChange={e => setRole(e.target.value)} aria-label="Peran anggota baru"
              className="bg-fill/5 border border-line/10 rounded-xl px-3 text-base sm:text-sm text-ink">
              <option value="editor">Editor</option>
              <option value="viewer">Viewer</option>
            </select>
            <Button variant="primary" icon={UserPlus} disabled={busy || !email.trim()} className="!h-auto self-stretch"
              onClick={() => jalankan(() => inviteMember(email.trim(), role, wsId), r => { setLink(r.url); setEmail('') })}>
              Undang
            </Button>
          </div>

          {link && (
            <div role="status" className="bg-green-500/10 border border-green-500/25 rounded-xl p-3 space-y-2">
              <p className="text-xs text-green-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Undangan dibuat — kirim tautan ini ke orangnya.
              </p>
              <div className="flex gap-2">
                <input readOnly value={link} aria-label="Tautan undangan" className={`${inputCls} !text-2xs font-mono`} />
                <button type="button" onClick={() => { navigator.clipboard?.writeText(link); setCopied('baru'); setTimeout(() => setCopied(false), 2000) }}
                  className="px-3 rounded-xl text-xs font-semibold bg-green-600/20 text-green-300 hover:bg-green-600/30">
                  {copied === 'baru' ? 'Tersalin' : 'Salin'}
                </button>
              </div>
              <p className="text-2xs text-ink-faint">
                Tautan hanya bisa dipakai oleh pemilik email itu, dan berlaku 7 hari.
                Email tidak dikirim otomatis — kirim sendiri lewat WhatsApp.
              </p>
            </div>
          )}
        </div>
      ) : (
        <p className="text-2xs text-ink-faint">Hanya pemilik workspace yang bisa mengundang atau mengubah anggota.</p>
      )}
    </section>
  )
}

function PrivacySection({ user, profile, refreshProfile }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)
  const shared = profile?.share_with_admin ?? false

  async function toggleShare(next) {
    setSaving(true); setError(null); setSaved(false)
    const { error } = await supabase.from('profiles').update({ share_with_admin: next }).eq('id', user.id)
    if (error) setError('Gagal menyimpan izin. Coba lagi.')
    else { await refreshProfile(); setSaved(true); setTimeout(() => setSaved(false), 2500) }
    setSaving(false)
  }

  return (
    <section className="bg-surface rounded-xl border border-line/10 shadow-card p-5">
      <h2 className="text-sm font-semibold text-ink-strong mb-1">Privasi Data</h2>
      <p className="text-xs text-ink-muted mb-4">
        Atur apakah tim Praise Agency boleh melihat data toko kamu untuk membantu analisis.
      </p>
      <div className={`rounded-xl border p-4 ${shared ? 'border-green-500/25 bg-green-500/5' : 'border-line/10 bg-fill/5'}`}>
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${shared ? 'bg-green-500/15' : 'bg-fill/10'}`}>
              {shared ? <ShieldCheck className="w-4 h-4 text-green-400" /> : <ShieldOff className="w-4 h-4 text-ink-muted" />}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink-strong">Izinkan tim Praise Agency melihat data saya</p>
              <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                {shared
                  ? 'AKTIF — admin Praise Agency bisa melihat seluruh workspace & data kuadran kamu (hanya baca). Kamu bisa mematikan ini kapan saja.'
                  : 'NONAKTIF — tidak ada admin yang bisa melihat data kamu. Hanya kamu yang punya akses.'}
              </p>
            </div>
          </div>
          <button type="button" role="switch" aria-checked={shared} disabled={saving}
            aria-label="Izinkan tim Praise Agency melihat data saya"
            onClick={() => toggleShare(!shared)}
            className={`relative inline-flex flex-shrink-0 h-6 w-11 items-center rounded-full transition-colors disabled:opacity-50 ${shared ? 'bg-green-500' : 'bg-fill/25'}`}>
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${shared ? 'translate-x-6' : 'translate-x-1'}`} />
          </button>
        </div>
        <SaveStatus busy={saving} error={error} saved={saved} className="mt-3 empty:mt-0 flex" />
      </div>
    </section>
  )
}

// Brand hanya boleh diubah owner (policy ws_owner_modify, migrasi 0053).
// RLS menolaknya dengan 0 baris terpengaruh atau galat privilege — pesan mentah
// itu tak berarti apa-apa bagi user, jadi diterjemahkan.
function pesanBrand(err) {
  const m = String(err?.message || '')
  if (/row-level security|permission denied|violates/i.test(m)) {
    return 'Hanya pemilik workspace yang bisa mengubah brand.'
  }
  return m || 'Gagal menyimpan brand.'
}

// text-base di HP: input <16px memicu zoom otomatis iOS saat difokus.
const inputCls = 'w-full bg-fill/5 border border-line/10 rounded-xl px-3 py-2.5 text-base sm:text-sm text-ink-strong placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-accent/50'
// Execute Layer E0 — kill switch + bounds + cooldown + uji alur approval.
// Eksekusi nyata ke TikTok = Fase E1+; panel ini mengatur pagarnya duluan.
function ExecutionSection({ currentWorkspace }) {
  const wsId = currentWorkspace?.id || null
  const [s, setS] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!wsId) return
    getExecutionSettings(wsId).then(setS).catch(e => setError(e.message))
  }, [wsId])

  async function patch(p) {
    setBusy(true); setError(null); setMsg(null)
    try { await saveExecutionSettings(p, wsId); setS(await getExecutionSettings(wsId)); setMsg('Tersimpan') }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  async function sendTest() {
    setBusy(true); setError(null); setMsg(null)
    try {
      await createApproval({
        actionType: 'TEST',
        target: { campaign_name: 'Uji alur — tanpa efek apa pun' },
        currentValue: { status: 'sebelum' }, proposedValue: { status: 'sesudah' },
        reason: 'Kartu uji E0: pastikan antrean, kartu, dan log otomatis bekerja.',
        source: 'MANUAL', risk: 'LOW',
      })
      setMsg('Approval uji dibuat — cek ikon 🔔 di topbar.')
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  if (!wsId || !s) return null
  const num = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d }

  return (
    <section className="bg-surface rounded-xl border border-line/10 shadow-card p-5">
      <h2 className="text-sm font-semibold text-ink-strong mb-1 flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 text-blue-500" /> Eksekusi ke TikTok Ads
        <span className={`ml-1 px-2 py-0.5 rounded-full text-2xs font-bold ${s.enabled ? 'bg-green-500/15 text-green-400' : 'bg-red-500/15 text-red-400'}`}>
          {s.enabled ? 'AKTIF' : 'DIMATIKAN'}
        </span>
      </h2>
      <p className="text-xs text-ink-muted mb-4 leading-relaxed">
        Pagar untuk lapisan eksekusi: semua aksi (budget, ROI, spark, exclude) wajib lewat persetujuan
        dan tunduk pada batas di bawah. Kill switch menghentikan seluruh eksekusi seketika.
      </p>

      <div className="space-y-3 text-sm">
        <div className="flex items-center justify-between gap-4">
          <span className="text-ink">Kill switch — matikan semua eksekusi</span>
          <Button size="sm" variant={s.enabled ? 'danger' : 'primary'} disabled={busy}
            onClick={() => patch({ enabled: !s.enabled })}>
            {s.enabled ? 'Matikan' : 'Nyalakan kembali'}
          </Button>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-ink">Batas kenaikan budget per hari per campaign</span>
          <div className="flex items-center gap-1.5">
            <input type="number" min="0" max="500" defaultValue={s.max_budget_increase_pct} disabled={busy} aria-label="Batas kenaikan budget per hari (persen)"
              onBlur={(e) => num(e.target.value, s.max_budget_increase_pct) !== s.max_budget_increase_pct && patch({ max_budget_increase_pct: num(e.target.value, 50) })}
              className="w-20 bg-surface2 border border-line/15 rounded-lg px-2 py-1.5 text-right text-base sm:text-xs text-ink num" />
            <span className="text-xs text-ink-faint">%</span>
          </div>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-ink">Cooldown antar aksi per campaign</span>
          <div className="flex items-center gap-1.5">
            <input type="number" min="0" max="10080" defaultValue={s.cooldown_minutes} disabled={busy} aria-label="Cooldown antar aksi (menit)"
              onBlur={(e) => num(e.target.value, s.cooldown_minutes) !== s.cooldown_minutes && patch({ cooldown_minutes: num(e.target.value, 360) })}
              className="w-20 bg-surface2 border border-line/15 rounded-lg px-2 py-1.5 text-right text-base sm:text-xs text-ink num" />
            <span className="text-xs text-ink-faint">menit</span>
          </div>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-ink">Approval kedaluwarsa setelah</span>
          <div className="flex items-center gap-1.5">
            <input type="number" min="1" max="168" defaultValue={s.approval_ttl_hours} disabled={busy} aria-label="Approval kedaluwarsa setelah (jam)"
              onBlur={(e) => num(e.target.value, s.approval_ttl_hours) !== s.approval_ttl_hours && patch({ approval_ttl_hours: num(e.target.value, 24) })}
              className="w-20 bg-surface2 border border-line/15 rounded-lg px-2 py-1.5 text-right text-base sm:text-xs text-ink num" />
            <span className="text-xs text-ink-faint">jam</span>
          </div>
        </div>
      </div>

      <div className="mt-4 pt-4 border-t border-line/10 flex items-center gap-3">
        <Button size="sm" variant="secondary" disabled={busy || !s.enabled} onClick={sendTest}
          icon={busy ? Loader2 : CheckCircle2} className={busy ? '[&>svg]:animate-spin' : ''}>
          Kirim approval uji
        </Button>
        <span className="text-2xs text-ink-faint">Membuat kartu TEST di antrean 🔔 — tanpa menyentuh TikTok.</span>
      </div>

      <SaveStatus error={error} saved={msg} className="mt-3 empty:mt-0 flex" />
    </section>
  )
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-ink-muted mb-1.5">{label}</span>
      {children}
    </label>
  )
}
