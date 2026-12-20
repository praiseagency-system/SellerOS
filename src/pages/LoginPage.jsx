import { useId, useState } from 'react'
import { Mail, Lock, AlertCircle, CheckCircle2, Eye, EyeOff } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { isSupabaseConfigured } from '../lib/supabase'

export default function LoginPage() {
  const { signInWithPassword, signUp, signInWithGoogle, resetPassword, updatePassword, recovery } = useAuth()
  // 'login' | 'signup' | 'forgot'; saat `recovery` aktif, layar diambil alih
  // form "atur sandi baru" (user datang dari link email).
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [info, setInfo] = useState(null)
  const emailId = useId()

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null); setInfo(null)
    if (mode === 'forgot') {
      if (!email.trim()) { setError('Email wajib diisi.'); return }
      setBusy(true)
      try {
        const { error } = await resetPassword(email.trim())
        if (error) throw error
        // Sengaja tak membedakan email terdaftar / tidak — mencegah orang
        // memakai form ini untuk menebak siapa saja yang punya akun.
        setInfo('Kalau email itu terdaftar, link untuk mengatur ulang sandi sudah dikirim. Cek kotak masuk (dan folder spam).')
      } catch (err) {
        setError(translateAuthError(err?.message))
      } finally { setBusy(false) }
      return
    }
    if (!email.trim() || !password) { setError('Email dan kata sandi wajib diisi.'); return }
    if (mode === 'signup' && password.length < 6) {
      setError('Kata sandi minimal 6 karakter.'); return
    }
    setBusy(true)
    try {
      if (mode === 'login') {
        const { error } = await signInWithPassword(email.trim(), password)
        if (error) throw error
        // onAuthStateChange akan menggerakkan App ke halaman utama.
      } else {
        const { data, error } = await signUp(email.trim(), password)
        if (error) throw error
        if (data?.user && !data.session) {
          // Alamatnya ikut ditampilkan: salah ketik email adalah cara paling
          // umum "email konfirmasi tidak sampai", dan tanpa ditampilkan orang
          // menunggu di alamat yang benar sementara emailnya ke alamat lain.
          setInfo(`Akun dibuat. Kami mengirim tautan konfirmasi ke ${email.trim()} — buka tautan itu dulu, baru bisa masuk. Cek juga folder spam.`)
        }
      }
    } catch (err) {
      setError(translateAuthError(err?.message))
    } finally {
      setBusy(false)
    }
  }

  async function handleSetNewPassword(e) {
    e.preventDefault()
    setError(null); setInfo(null)
    if (password.length < 6) { setError('Kata sandi minimal 6 karakter.'); return }
    setBusy(true)
    try {
      const { error } = await updatePassword(password)
      if (error) throw error
      // updatePassword melepas penanda recovery → App membuka halaman utama.
    } catch (err) {
      setError(translateAuthError(err?.message))
    } finally { setBusy(false) }
  }

  if (recovery) {
    return (
      <AuthShell title="Atur sandi baru" subtitle="Masukkan kata sandi baru untuk akunmu">
        <form onSubmit={handleSetNewPassword} className="space-y-3">
          <PasswordField label="Kata Sandi Baru" value={password} onChange={setPassword}
            autoComplete="new-password" hint="Minimal 6 karakter." />
          <Banner error={error} info={info} />
          <button type="submit" disabled={busy}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl font-semibold text-sm bg-accent text-white hover:bg-accent-hover disabled:opacity-50 transition-colors">
            {busy
              ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" aria-hidden="true" />Menyimpan…</>
              : 'Simpan sandi baru'}
          </button>
        </form>
      </AuthShell>
    )
  }

  async function handleGoogle() {
    setError(null); setBusy(true)
    try {
      const { error } = await signInWithGoogle()
      if (error) throw error
      // Redirect ditangani Supabase; halaman akan pindah.
    } catch (err) {
      setError(translateAuthError(err?.message))
      setBusy(false)
    }
  }

  return (
    <AuthShell
      title="SellerOS"
      subtitle={
        mode === 'login' ? 'Masuk untuk melanjutkan'
          : mode === 'signup' ? 'Buat akun baru'
            : 'Kami kirim link untuk mengatur ulang sandi'
      }
    >
      {!isSupabaseConfigured && (
        <div role="alert" className="flex items-start gap-2 tone-warning border rounded-xl p-3">
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-xs">
            Supabase belum dikonfigurasi. Set <code>VITE_SUPABASE_URL</code> dan{' '}
            <code>VITE_SUPABASE_ANON_KEY</code> di <code>.env.local</code>.
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label htmlFor={emailId} className="block text-xs font-medium text-ink-muted mb-1.5">Email</label>
          <div className="relative flex items-center">
            <Mail className="absolute left-3 w-4 h-4 text-ink-faint" aria-hidden="true" />
            <input id={emailId} type="email" value={email} required onChange={e => setEmail(e.target.value)}
              autoComplete="email" placeholder="kamu@contoh.com"
              className="w-full bg-fill/5 border border-line/10 rounded-xl pl-10 pr-3 py-2.5 text-base sm:text-sm text-ink-strong focus:outline-none focus:ring-2 focus:ring-accent/50" />
          </div>
        </div>
        {mode !== 'forgot' && (
          <PasswordField label="Kata Sandi" value={password} onChange={setPassword}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            hint={mode === 'signup' ? 'Minimal 6 karakter.' : null}
            extra={mode === 'login' && (
              <button type="button"
                onClick={() => { setMode('forgot'); setPassword(''); setError(null); setInfo(null) }}
                className="text-xs text-blue-400 font-medium hover:underline">
                Lupa sandi?
              </button>
            )} />
        )}

        <Banner error={error} info={info} />

        <button type="submit" disabled={busy}
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl font-semibold text-sm bg-accent text-white hover:bg-accent-hover disabled:opacity-50 transition-colors">
          {busy
            ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" aria-hidden="true" />Memproses…</>
            : (mode === 'login' ? 'Masuk' : mode === 'signup' ? 'Daftar' : 'Kirim link reset')}
        </button>
      </form>

      {mode === 'forgot' ? (
        <p className="text-center text-xs text-ink-muted">
          <button type="button" onClick={() => { setMode('login'); setError(null); setInfo(null) }}
            className="text-blue-400 font-semibold hover:underline">
            Kembali ke halaman masuk
          </button>
        </p>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-line/10" />
            <span className="text-xs text-ink-faint">atau</span>
            <div className="flex-1 h-px bg-line/10" />
          </div>

          <button type="button" onClick={handleGoogle} disabled={busy}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl font-semibold text-sm border border-line/15 text-ink hover:bg-fill/5 disabled:opacity-50 transition-colors">
            <GoogleIcon />Lanjut dengan Google
          </button>

          <p className="text-center text-xs text-ink-muted">
            {mode === 'login' ? 'Belum punya akun? ' : 'Sudah punya akun? '}
            <button type="button" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(null); setInfo(null) }}
              className="text-blue-400 font-semibold hover:underline">
              {mode === 'login' ? 'Daftar' : 'Masuk'}
            </button>
          </p>
        </>
      )}
    </AuthShell>
  )
}

// Kerangka kartu auth (dipakai login/daftar/lupa sandi/atur sandi baru).
function AuthShell({ title, subtitle, children }) {
  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-app">
      <div className="w-full max-w-sm">
        {/* Identitas "satu keluarga" dgn Pikat (redesign Tahap 4): tile logo
            gelap + petir biru + label SELLEROS, sama dgn kepala sidebar. */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gray-900 mb-3 shadow-card">
            <img src="/logo-selleros.svg" alt="" className="w-full h-full object-contain p-3" />
          </div>
          <p className="text-2xs font-bold text-ink-faint uppercase tracking-[0.15em]">Seller Operating System</p>
          <h1 className="text-2xl font-bold text-ink-strong tracking-tight mt-0.5">{title}</h1>
          <p className="text-ink-muted mt-1 text-sm">{subtitle}</p>
        </div>
        <div className="bg-surface rounded-2xl border border-line/10 shadow-pop p-6 space-y-4">
          {children}
        </div>
        {/* Dokumen publik wajib bisa ditemukan tanpa login — selain syarat
            consent screen Google, orang berhak tahu isinya SEBELUM membuat akun. */}
        <p className="mt-5 text-center text-2xs text-ink-faint">
          <a href="/privasi" className="hover:text-ink">Kebijakan Privasi</a>
          <span className="mx-2">·</span>
          <a href="/ketentuan" className="hover:text-ink">Ketentuan Layanan</a>
          <span className="mx-2">·</span>
          <a href="/tentang" className="hover:text-ink">Tentang</a>
        </p>
      </div>
    </div>
  )
}

// Field kata sandi: label terhubung (htmlFor), tombol lihat/sembunyikan, dan
// syarat (mis. minimal 6 karakter) sebagai teks terlihat + aria-describedby —
// dulu hanya placeholder yang hilang begitu mengetik.
function PasswordField({ label, value, onChange, autoComplete, hint, extra }) {
  const id = useId()
  const [show, setShow] = useState(false)
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label htmlFor={id} className="block text-xs font-medium text-ink-muted">{label}</label>
        {extra}
      </div>
      <div className="relative flex items-center">
        <Lock className="absolute left-3 w-4 h-4 text-ink-faint" aria-hidden="true" />
        <input id={id} type={show ? 'text' : 'password'} value={value} onChange={e => onChange(e.target.value)}
          autoComplete={autoComplete} aria-describedby={hint ? `${id}-hint` : undefined}
          className="w-full bg-fill/5 border border-line/10 rounded-xl pl-10 pr-11 py-2.5 text-base sm:text-sm text-ink-strong focus:outline-none focus:ring-2 focus:ring-accent/50" />
        <button type="button" onClick={() => setShow(v => !v)}
          aria-label={show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'} aria-pressed={show}
          className="absolute right-1.5 w-8 h-8 flex items-center justify-center rounded-lg text-ink-faint hover:text-ink hover:bg-fill/5 transition-colors">
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
      {hint && <p id={`${id}-hint`} className="text-2xs text-ink-faint mt-1.5">{hint}</p>}
    </div>
  )
}

// Wilayah live SELALU dirender (kosong bila tak ada pesan) supaya pembaca layar
// mengumumkan error/info yang muncul setelah submit async.
function Banner({ error, info }) {
  return (
    <div aria-live="polite" className="empty:hidden space-y-2">
      {error && (
        <div role="alert" className="flex items-start gap-2 bg-danger/10 border border-danger/25 rounded-xl p-3">
          <AlertCircle className="w-4 h-4 text-danger flex-shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-xs text-ink">{error}</p>
        </div>
      )}
      {info && (
        <div className="flex items-start gap-2 bg-success/10 border border-success/25 rounded-xl p-3">
          <CheckCircle2 className="w-4 h-4 text-success flex-shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-xs text-ink">{info}</p>
        </div>
      )}
    </div>
  )
}

function GoogleIcon() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
    </svg>
  )
}

// Terjemahkan pesan error Supabase yang umum ke Bahasa Indonesia.
function translateAuthError(msg) {
  if (!msg) return 'Terjadi kesalahan. Coba lagi.'
  const m = msg.toLowerCase()
  if (m.includes('invalid login credentials')) return 'Email atau kata sandi salah.'
  if (m.includes('email not confirmed')) return 'Email belum dikonfirmasi. Cek kotak masuk kamu.'
  if (m.includes('user already registered')) return 'Email sudah terdaftar. Silakan masuk.'
  if (m.includes('rate limit') || m.includes('too many requests')) return 'Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.'
  if (m.includes('failed to fetch') || m.includes('network') || m.includes('load failed')) return 'Tidak bisa terhubung ke server. Periksa koneksi internet lalu coba lagi.'
  if (m.includes('password should be at least') || m.includes('weak password')) return 'Kata sandi terlalu pendek atau lemah — minimal 6 karakter.'
  if (m.includes('unable to validate email') || m.includes('invalid email') || (m.includes('email address') && m.includes('invalid'))) return 'Format email tidak valid.'
  if (m.includes('signups not allowed') || m.includes('signup is disabled')) return 'Pendaftaran akun baru sedang ditutup.'
  if (m.includes('same as the old') || m.includes('should be different')) return 'Kata sandi baru harus berbeda dari yang lama.'
  if (m.includes('expired') || (m.includes('invalid') && m.includes('token'))) return 'Tautan sudah kedaluwarsa. Minta tautan baru.'
  // Pesan lain: tetap tampilkan (bisa penting untuk dukungan), tapi diberi
  // kalimat Indonesia di depannya, bukan teks Inggris mentah sendirian.
  return `Terjadi kesalahan. Coba lagi. (${msg})`
}
