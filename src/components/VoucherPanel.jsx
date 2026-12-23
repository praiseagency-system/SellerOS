import { useState, useEffect, useCallback, useMemo, useRef, useId } from 'react'
import {
  Ticket, Plus, Pencil, Trash2, X, ChevronDown, ChevronRight, Search, Package, ArrowRight,
} from 'lucide-react'
import { listVouchers, saveVoucher, deleteVoucher } from '../data/vouchers'
import { voucherCost, voucherSummary } from '../utils/voucher'
import { computeCalc } from '../utils/calc'
import { fmtRp, fmtPersen, MINUS } from '../utils/format'
import Button from './ui/Button'
import { toast, confirmDialog, pesanError } from './ui/feedback'
import useDialogA11y from './ui/useDialogA11y'

const PLATFORM_LABEL = { shopee: 'Shopee', tiktok: 'TikTok' }

// Satu pemformat (audit UI 2026-12-20) — dulu salinan fmt() lokal.
const fmt = fmtRp
function marginCls(m) {
  if (m == null || isNaN(m)) return 'text-ink-faint'
  return m >= 30 ? 'text-success' : m >= 20 ? 'text-warning-fg' : 'text-danger'
}

export default function VoucherPanel({ products }) {
  const [vouchers, setVouchers] = useState([])
  const [editing, setEditing]   = useState(null)  // voucher object / {} (baru) / null (tutup)
  const [expanded, setExpanded] = useState(null)  // id voucher yang dibuka

  const [loadErr, setLoadErr] = useState(false)
  const reload = useCallback(async () => {
    try { setVouchers(await listVouchers()); setLoadErr(false) }
    catch (e) { console.error(e); setLoadErr(true) }
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { reload() }, [reload])

  const productMap = useMemo(
    () => Object.fromEntries(products.map(p => [p.id, p])), [products]
  )

  async function handleSave(form) {
    try { await saveVoucher(form); setEditing(null); await reload(); toast.success('Voucher tersimpan.') }
    catch (e) { console.error(e); toast.error(pesanError('Gagal menyimpan voucher.', e)) }
  }
  async function handleDelete(v) {
    const ok = await confirmDialog({
      title: 'Hapus voucher?',
      message: <>
        Voucher <span className="font-semibold text-ink-strong">{v.name}</span> akan dihapus dan biayanya
        tidak lagi dihitung pada {v.productIds.length} produk terkait.
      </>,
      confirmLabel: 'Hapus',
      danger: true,
    })
    if (!ok) return
    try { await deleteVoucher(v.id); await reload(); toast.success('Voucher dihapus.') }
    catch (e) { console.error(e); toast.error(pesanError('Gagal menghapus voucher.', e)) }
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-4">
        <p className="text-sm text-ink-muted">
          {vouchers.length} voucher · biaya voucher otomatis jadi komponen biaya pada produk yang berlaku
        </p>
        <Button variant="primary" icon={Plus} onClick={() => setEditing({})}>Voucher Baru</Button>
      </div>

      {loadErr && (
        <div role="alert" className="mb-3 px-4 py-3 rounded-xl tone-warning border text-xs">
          Tabel <code>vouchers</code> belum tersedia. Jalankan migrasi <code>0006_vouchers.sql</code> di Supabase → SQL Editor terlebih dahulu.
        </div>
      )}

      {vouchers.length === 0 ? (
        <div className="bg-surface border border-line/8 rounded-2xl flex flex-col items-center justify-center text-center p-12 min-h-[240px]">
          <div className="w-12 h-12 rounded-2xl tone-accent flex items-center justify-center mb-3">
            <Ticket className="w-6 h-6" aria-hidden="true" />
          </div>
          <p className="text-sm font-medium text-ink">Belum ada voucher</p>
          <p className="text-xs text-ink-faint mt-1 max-w-[280px]">
            Buat voucher (persentase / nominal), tentukan minimum pembelian, lalu pilih produk yang berlaku.
          </p>
          {!loadErr && <Button variant="primary" icon={Plus} onClick={() => setEditing({})} className="mt-4">Buat voucher</Button>}
        </div>
      ) : (
        <div className="space-y-3">
          {vouchers.map(v => (
            <VoucherCard key={v.id} v={v} productMap={productMap}
              expanded={expanded === v.id}
              onToggle={() => setExpanded(x => x === v.id ? null : v.id)}
              onEdit={() => setEditing(v)}
              onDelete={() => handleDelete(v)} />
          ))}
        </div>
      )}

      {editing && (
        <VoucherModal initial={editing} products={products}
          onSave={handleSave} onClose={() => setEditing(null)} />
      )}
    </div>
  )
}

function VoucherCard({ v, productMap, expanded, onToggle, onEdit, onDelete }) {
  const linked = v.productIds.map(id => productMap[id]).filter(Boolean)
  const missing = v.productIds.length - linked.length
  const Chevron = expanded ? ChevronDown : ChevronRight

  return (
    <div className="bg-surface border border-line/8 rounded-2xl overflow-hidden">
      <div className="flex items-center gap-3 p-4">
        <button onClick={onToggle} aria-expanded={expanded} className="flex items-center gap-3 flex-1 min-w-0 text-left">
          <Chevron className="w-4 h-4 text-ink-faint flex-shrink-0" aria-hidden="true" />
          <div className="w-9 h-9 rounded-xl tone-accent flex items-center justify-center flex-shrink-0">
            <Ticket className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink-strong truncate">{v.name}</p>
            <p className="text-2xs text-ink-faint truncate">
              {voucherSummary(v)} · {v.productIds.length} produk
            </p>
          </div>
        </button>
        <div className="flex items-center gap-1 flex-shrink-0">
          <span className="text-2xs font-semibold px-2 py-1 rounded-lg tone-muted">
            {v.discountType === 'nominal' ? 'Nominal' : 'Persen'}
          </span>
          <button type="button" title={`Edit ${v.name}`} aria-label={`Edit ${v.name}`} onClick={onEdit}
            className="p-2 rounded-lg text-ink-faint hover:text-ink hover:bg-fill/8 transition-colors"><Pencil className="w-3.5 h-3.5" /></button>
          <button type="button" title={`Hapus ${v.name}`} aria-label={`Hapus ${v.name}`} onClick={onDelete}
            className="p-2 rounded-lg text-ink-faint hover:text-red-400 hover:bg-red-500/10 transition-colors"><Trash2 className="w-3.5 h-3.5" /></button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-line/8 px-4 py-3 space-y-2">
          {linked.length === 0 ? (
            <p className="text-xs text-ink-faint py-2">Belum ada produk terkait. Klik edit untuk memilih produk.</p>
          ) : linked.map(p => {
            const harga = p.calc?.h ?? (+p.state?.jual || 0)
            const { eligible, cost } = voucherCost(v, harga)
            const before = p.calc?.marginNoAd
            const after = eligible && p.calc
              ? computeCalc({ ...p.state, voucher: (+p.state?.voucher || 0) + cost })?.marginNoAd
              : before
            return (
              <div key={p.id} className="flex items-center gap-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="text-ink-strong truncate text-body-sm">{p.name}</p>
                  <p className="text-2xs text-ink-faint truncate num">
                    {PLATFORM_LABEL[p.platform] || p.platform} · {fmt(harga)}
                  </p>
                </div>
                {eligible ? (
                  <>
                    <div className="text-right flex-shrink-0">
                      <p className="text-2xs text-ink-faint leading-none mb-0.5">Biaya Voucher</p>
                      <p className="text-body-sm font-semibold text-ink num">{MINUS}{fmt(cost)}</p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0 w-[120px] justify-end" aria-label={`Margin ${fmtPersen(before)} menjadi ${fmtPersen(after)}`}>
                      <span className={`text-xs font-semibold num ${marginCls(before)}`}>{fmtPersen(before)}</span>
                      <ArrowRight className="w-3 h-3 text-ink-faint" aria-hidden="true" />
                      <span className={`text-xs font-semibold num ${marginCls(after)}`}>{fmtPersen(after)}</span>
                    </div>
                  </>
                ) : (
                  <span className="text-2xs text-ink-faint flex-shrink-0">Tidak memenuhi min. belanja</span>
                )}
              </div>
            )
          })}
          {missing > 0 && (
            <p className="text-2xs text-ink-faint pt-1">{missing} produk terkait sudah dihapus.</p>
          )}
        </div>
      )}
    </div>
  )
}

function VoucherModal({ initial, products, onSave, onClose }) {
  const [name, setName]           = useState(initial.name ?? '')
  const [type, setType]           = useState(initial.discountType ?? 'percent')
  const [value, setValue]         = useState(initial.discountValue ?? '')
  const [maxDiscount, setMaxDisc] = useState(initial.maxDiscount ?? '')
  const [minPurchase, setMinPur]  = useState(initial.minPurchase ?? '')
  const [productIds, setIds]      = useState(initial.productIds ?? [])
  const [q, setQ]                 = useState('')
  const [busy, setBusy]           = useState(false)

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    return s ? products.filter(p => p.name.toLowerCase().includes(s)) : products
  }, [products, q])

  function toggle(id) {
    setIds(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id])
  }

  const dlgRef = useRef(null)
  useDialogA11y(dlgRef, busy ? undefined : onClose)
  const fid = useId()

  async function submit(e) {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    await onSave({
      id: initial.id,
      name: name.trim(),
      discountType: type,
      discountValue: value,
      maxDiscount: type === 'percent' ? maxDiscount : '',
      minPurchase,
      productIds,
    })
    setBusy(false)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <form ref={dlgRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={`${fid}-judul`}
        onSubmit={submit} onClick={e => e.stopPropagation()}
        className="bg-surface w-full max-w-md rounded-2xl border border-line/10 shadow-2xl flex flex-col max-h-[88vh] outline-none">
        <div className="flex items-center justify-between px-5 py-4 border-b border-line/8 flex-shrink-0">
          <h2 id={`${fid}-judul`} className="font-semibold text-ink-strong">{initial.id ? 'Edit Voucher' : 'Voucher Baru'}</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="text-ink-muted hover:text-ink"><X className="w-5 h-5" /></button>
        </div>

        <div className="overflow-auto px-5 py-4 space-y-4">
          <div>
            <label htmlFor={`${fid}-nama`} className="block text-xs font-medium text-ink-muted mb-1.5">Nama Voucher <span className="text-red-400" aria-hidden="true">*</span></label>
            <input id={`${fid}-nama`} data-autofocus="" required value={name} onChange={e => setName(e.target.value)} placeholder="mis. Diskon Gajian 10%"
              className="w-full bg-fill/5 border border-line/10 rounded-xl px-3 py-2.5 text-base sm:text-sm text-ink-strong focus:outline-none focus:ring-2 focus:ring-accent/50" />
          </div>

          <div>
            <p id={`${fid}-tipe`} className="block text-xs font-medium text-ink-muted mb-1.5">Tipe Diskon</p>
            <div className="grid grid-cols-2 gap-1.5" role="group" aria-labelledby={`${fid}-tipe`}>
              {[['percent', 'Persentase (%)'], ['nominal', 'Nominal (Rp)']].map(([id, label]) => (
                <button type="button" key={id} onClick={() => setType(id)} aria-pressed={type === id}
                  className={`py-2 text-xs font-medium rounded-xl border transition-colors ${
                    type === id ? 'bg-blue-600/20 text-blue-400 border-blue-600/30' : 'border-line/10 text-ink-muted hover:border-line/20 hover:text-ink'
                  }`}>{label}</button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label={type === 'percent' ? 'Besar Diskon (%)' : 'Nominal Diskon (Rp)'}
              value={value} onChange={setValue} prefix={type === 'nominal' ? 'Rp' : null} suffix={type === 'percent' ? '%' : null} />
            {type === 'percent' && (
              <Field label="Maks. Potongan (Rp)" value={maxDiscount} onChange={setMaxDisc} prefix="Rp" hint="kosongkan = tanpa batas" />
            )}
          </div>

          <Field label="Minimum Pembelian (Rp)" value={minPurchase} onChange={setMinPur} prefix="Rp"
            hint="Produk dengan harga jual di bawah ini dianggap tidak memenuhi syarat" />

          <div>
            <label htmlFor={`${fid}-cari`} className="block text-xs font-medium text-ink-muted mb-1.5">
              Produk yang Berlaku <span className="text-ink-faint font-normal num">({productIds.length} dipilih)</span>
            </label>
            <div className="relative mb-2">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-faint" aria-hidden="true" />
              <input id={`${fid}-cari`} type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Cari produk…"
                className="w-full bg-fill/5 border border-line/10 rounded-xl pl-9 pr-3 py-2 text-base sm:text-xs text-ink focus:outline-none focus:ring-2 focus:ring-accent/40" />
            </div>
            <div className="border border-line/10 rounded-xl divide-y divide-line/8 max-h-48 overflow-auto">
              {filtered.length === 0 ? (
                <p className="text-xs text-ink-faint text-center py-6 flex flex-col items-center gap-1">
                  <Package className="w-4 h-4" aria-hidden="true" />{products.length === 0 ? 'Belum ada produk tersimpan' : 'Tidak ada produk cocok'}
                </p>
              ) : filtered.map(p => (
                <label key={p.id} className="flex items-center gap-2.5 px-3 py-2 cursor-pointer hover:bg-fill/5">
                  <input type="checkbox" checked={productIds.includes(p.id)} onChange={() => toggle(p.id)}
                    className="accent-blue-600 w-4 h-4 flex-shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-body-sm text-ink-strong truncate">{p.name}</p>
                    <p className="text-2xs text-ink-faint truncate">
                      {PLATFORM_LABEL[p.platform] || p.platform}{p.calc ? ` · ${fmt(p.calc.h)}` : ''}
                    </p>
                  </div>
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 px-5 py-3 border-t border-line/8 flex-shrink-0">
          <Button variant="secondary" onClick={onClose}>Batal</Button>
          <Button type="submit" variant="primary" disabled={!name.trim() || busy}>
            {busy ? 'Menyimpan…' : 'Simpan'}
          </Button>
        </div>
      </form>
    </div>
  )
}

function Field({ label, value, onChange, prefix, suffix, hint }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-ink-muted mb-1.5">{label}</label>
      <div className="relative flex items-center">
        {prefix && <span className="absolute left-3 text-xs text-ink-faint font-medium select-none" aria-hidden="true">{prefix}</span>}
        <input id={id} type="number" min="0" inputMode="decimal" value={value} onChange={e => onChange(e.target.value)} placeholder="0"
          aria-describedby={hint ? `${id}-hint` : undefined}
          className={`w-full bg-fill/5 border border-line/10 rounded-xl py-2.5 text-base sm:text-sm text-ink-strong num focus:outline-none focus:ring-2 focus:ring-accent/50 ${prefix ? 'pl-9' : 'pl-3'} ${suffix ? 'pr-8' : 'pr-3'}`} />
        {suffix && <span className="absolute right-3 text-xs text-ink-faint select-none" aria-hidden="true">{suffix}</span>}
      </div>
      {hint && <p id={`${id}-hint`} className="text-2xs text-ink-faint mt-1">{hint}</p>}
    </div>
  )
}
