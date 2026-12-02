// Cache baris Performa Toko PER FILE di IndexedDB browser.
//
// Kenapa: data toko satu workspace ±28 MB (73 rb baris) dan diambil ulang dari
// Supabase setiap kali app dibuka — oleh Overview, Performa Toko, Campaign,
// Kalkulator, Next To-do, dan Report. Beban itu yang mendorong Supabase ke
// batas waktu statement (57014, 2 Des 2026). File toko jarang berubah (satu
// file = satu bulan × marketplace), jadi isinya disimpan di perangkat dan hanya
// diunduh ulang bila file itu berubah.
//
// Kunci kesegaran = (workspace, nama file, saved_at, count) dari metadata yang
// SELALU diambil dari server (±200 ms). Re-upload mengubah saved_at → cache file
// itu otomatis basi. File yang sudah dihapus di server dibuang dari cache.
//
// Keamanan data: cache dihapus saat logout (AuthContext) supaya data bisnis tak
// tertinggal di perangkat bersama. Semua operasi GAGAL DIAM: tanpa IndexedDB
// (mode privat, kuota penuh, tes Node) app jatuh ke unduhan biasa.
const DB = 'selleros-cache'
const STORE = 'store-files'
const VERSION = 1

// Backend bisa diganti (tes) — bentuknya { get, put, del, keys, clear }.
let backend = null

function idbBackend() {
  if (typeof indexedDB === 'undefined') return null
  let dbp = null
  const open = () => (dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION)
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE) }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => { dbp = null; reject(req.error) }
  }))
  const tx = async (mode, fn) => {
    const db = await open()
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode)
      const r = fn(t.objectStore(STORE))
      t.oncomplete = () => resolve(r?.result)
      t.onerror = () => reject(t.error)
      t.onabort = () => reject(t.error)
    })
  }
  return {
    get: (k) => tx('readonly', s => s.get(k)),
    put: (k, v) => tx('readwrite', s => s.put(v, k)),
    del: (k) => tx('readwrite', s => s.delete(k)),
    keys: () => tx('readonly', s => s.getAllKeys()),
    clear: () => tx('readwrite', s => s.clear()),
  }
}
const be = () => (backend ??= idbBackend())
export function __setStoreCacheBackend(b) { backend = b }

const key = (wsId, fileName) => `${wsId}|${fileName}`
const fresh = (entry, meta) => !!entry && entry.savedAt === meta.saved_at && entry.count === (meta.count || 0) && Array.isArray(entry.lines)

/** Baris file dari cache bila masih segar menurut metadata server; null bila tidak. */
export async function cachedLines(wsId, meta) {
  try {
    const e = await be()?.get(key(wsId, meta.file_name))
    return fresh(e, meta) ? e.lines : null
  } catch { return null }
}

export async function putLines(wsId, meta, lines) {
  try { await be()?.put(key(wsId, meta.file_name), { savedAt: meta.saved_at, count: meta.count || 0, lines }) } catch { /* kuota penuh dsb. — abaikan */ }
}

/** Buang entri workspace ini yang filenya tak ada lagi di server. */
export async function pruneFiles(wsId, keepNames) {
  try {
    const b = be(); if (!b) return
    const keep = new Set(keepNames.map(n => key(wsId, n)))
    const prefix = `${wsId}|`
    for (const k of (await b.keys()) || []) if (String(k).startsWith(prefix) && !keep.has(k)) await b.del(k)
  } catch { /* abaikan */ }
}

export async function evictFile(wsId, fileName) {
  try { await be()?.del(key(wsId, fileName)) } catch { /* abaikan */ }
}

export async function evictWorkspace(wsId) { return pruneFiles(wsId, []) }

/** Hapus SEMUA cache toko di perangkat ini (logout). */
export async function clearStoreCache() {
  try { await be()?.clear() } catch { /* abaikan */ }
}
