import { useState, useMemo, useEffect, useRef, useId } from 'react'
import { TrendingUp, ChevronDown, Truck, Save, X, AlertTriangle, ImagePlus, Trash2, Layers, Check, ShoppingBag, Music } from 'lucide-react'
import CategoryPicker from '../components/CategoryPicker'
import OngkirPicker from '../components/OngkirPicker'
import CalcBreakdown from '../components/CalcBreakdown'
import RoasIntelligence from '../components/RoasIntelligence'
import TikTokPicker from '../components/TikTokPicker'
import { tiktokPlatformRate } from '../utils/tiktokFeeData'
import { computeCalc, computePriceTiers, productStatus } from '../utils/calc'
import { saveProduct } from '../data/calcProducts'
import { uploadProductImage, deleteProductImage } from '../data/productImages'
import { blendedLogistics } from '../utils/storeData'
import { loadStore } from '../data/storeDataset'
import { fmtRp, fmtPersen, fmtDesimal, fmtRoas } from '../utils/format'
import Button from '../components/ui/Button'
import SegmentedControl from '../components/ui/SegmentedControl'
import { toast, pesanError } from '../components/ui/feedback'
import useDialogA11y from '../components/ui/useDialogA11y'

// Satu pemformat untuk seluruh halaman (audit UI 2026-12-20): dulu salinan
// fmt()/pct() lokal + `toFixed` bertitik ("1.8%" di samping "1,8%").
const fmt = fmtRp
const pct = (n, digits = 1) => fmtPersen(n, digits)
// Tarif dari data biaya: 2 desimal ("6,50%"), seperti tampilan lama.
const pct2 = (n) => fmtPersen(Number(n) || 0, 2)
// Tarif bulat tanpa desimal ("3%"), pecahan satu desimal ("4,5%").
const pctAuto = (n) => fmtPersen(Number(n), Number.isInteger(Number(n)) ? 0 : 1)
// Batas biaya ditulis satu gaya: "maks. Rp 50.000".
const maks = (n) => `maks. ${fmtRp(n)}`
const BIAYA_PROSES = fmtRp(1250)

const inputCls = 'w-full bg-fill/5 border border-line/10 rounded-xl text-base sm:text-sm text-ink-strong focus:outline-none focus:ring-2 focus:ring-accent/50'

// Angka Rupiah di input: saat tidak difokus ditampilkan dengan pemisah ribuan
// ("1.250.000"); saat difokus tampil mentah supaya mudah diedit. Nilai yang
// disimpan TETAP string angka mentah ("1250000") — perhitungan tidak berubah.
const nfInput = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 })
function tampilRp(v) {
  if (v === '' || v == null) return ''
  const n = Number(v)
  return Number.isFinite(n) ? nfInput.format(n) : String(v)
}
function bersihkanRp(raw) {
  // Hanya digit + satu titik desimal; koma diperlakukan sebagai desimal.
  const t = String(raw).replace(',', '.').replace(/[^\d.]/g, '')
  const i = t.indexOf('.')
  return i < 0 ? t : t.slice(0, i + 1) + t.slice(i + 1).replace(/\./g, '')
}

function NumInput({ label, value, onChange, suffix, hint, badge }) {
  const id = useId()
  const hintId = useId()
  const [focused, setFocused] = useState(false)
  const isRp = !suffix
  return (
    <div>
      <label htmlFor={id} className="flex items-center gap-2 text-xs font-medium text-ink-muted mb-1.5">
        {label}{badge}
      </label>
      <div className="relative flex items-center">
        {isRp && (
          <span className="absolute left-3 text-xs text-ink-faint font-medium select-none" aria-hidden="true">Rp</span>
        )}
        {isRp ? (
          <input
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={focused ? (value ?? '') : tampilRp(value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={e => onChange(bersihkanRp(e.target.value))}
            placeholder="0"
            aria-describedby={hint ? hintId : undefined}
            className={`${inputCls} num py-2.5 pl-10 pr-4`}
          />
        ) : (
          <input
            id={id}
            type="number"
            min="0"
            inputMode="decimal"
            value={value}
            onChange={e => onChange(e.target.value)}
            placeholder="0"
            aria-describedby={hint ? hintId : undefined}
            className={`${inputCls} num py-2.5 pl-4 pr-10`}
          />
        )}
        {suffix && (
          <span className="absolute right-3 text-xs text-ink-faint select-none" aria-hidden="true">{suffix}</span>
        )}
      </div>
      {hint && <p id={hintId} className="text-xs text-ink-faint mt-1">{hint}</p>}
    </div>
  )
}

function Row({ label, value, className = '' }) {
  return (
    <div className={`flex justify-between items-baseline gap-3 text-sm ${className}`}>
      <span className="text-ink-muted">{label}</span>
      <span className="num text-right">{value}</span>
    </div>
  )
}

// Ikon tab platform berwarna merek (token shopee/tiktok); tab aktif sendiri
// netral (SegmentedControl) — dulu isian penuh biru (Shopee) / abu (TikTok).
const ShopeeTabIcon = ({ className }) => <ShoppingBag className={`${className} text-shopee`} />
const TiktokTabIcon = ({ className }) => <Music className={`${className} text-tiktok`} />
const PLATFORM_OPTS = [
  { value: 'shopee', label: 'Shopee', icon: ShopeeTabIcon },
  { value: 'tiktok', label: 'TikTok Shop', icon: TiktokTabIcon },
]

function ProgramToggle({ label, desc, value, isOn, onToggle, accent = 'orange' }) {
  const onColor  = accent === 'blue' ? 'bg-blue-500' : 'bg-orange-500'
  const onBorder = accent === 'blue' ? 'border-blue-500/25 bg-blue-500/5' : 'border-orange-500/25 bg-orange-500/5'
  return (
    <div className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
      isOn ? onBorder : 'border-line/8 hover:border-line/15'
    }`}>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <p className={`text-sm font-medium leading-snug ${isOn ? 'text-ink-strong' : 'text-ink-muted'}`}>{label}</p>
          {value && (
            <span className={`text-xs font-bold num ${isOn ? (accent === 'blue' ? 'text-blue-400' : 'text-orange-400') : 'text-ink-faint'}`}>{value}</span>
          )}
        </div>
        <p className="text-2xs text-ink-faint mt-0.5 leading-relaxed">{desc}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={isOn}
        aria-label={label}
        onClick={onToggle}
        className={`relative inline-flex flex-shrink-0 h-5 w-9 items-center rounded-full transition-colors duration-200 ${isOn ? onColor : 'bg-fill/25'}`}
      >
        <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${isOn ? 'translate-x-[18px]' : 'translate-x-[3px]'}`} />
      </button>
    </div>
  )
}

export default function CalculatorPage({ initialProduct = null, onAfterSave }) {
  // Config biaya bersama: produk baru-model pakai `fees`; produk lama pakai `state`.
  const init = initialProduct?.fees || initialProduct?.state || {}

  // Biaya Logistik (LSF) hanya berlaku di TikTok Shop, tidak ada di Shopee.
  // Blended dihitung sekali dari data toko; fallback Rp990 (Jawa Non-Jakarta
  // ≤1kg) bila belum ada import.
  // Blended LSF dimuat async dari dataset toko (Supabase); lsfDefault dipakai
  // saat ganti platform ke TikTok. Fallback Rp990 sebelum termuat / tanpa data.
  const [storeLSF, setStoreLSF] = useState(null)
  useEffect(() => {
    let active = true
    loadStore().then(s => { if (active) setStoreLSF(blendedLogistics(s)) }).catch(() => {})
    return () => { active = false }
  }, [])
  const lsfDefault = storeLSF?.hasData ? String(storeLSF.blended) : '990'

  const [platform, setPlatform] = useState(init.platform ?? 'shopee')
  const isTikTok = platform === 'tiktok'

  // Varian: 1 produk = banyak varian, tiap varian punya harga & HPP sendiri.
  // Produk lama/baru = 1 varian. Field harga di bawah selalu menunjuk varian
  // AKTIF; config biaya (platform/kategori/program/iklan) bersama antar-varian.
  const [variations, setVariations] = useState(() =>
    (initialProduct?.variations?.length)
      ? initialProduct.variations.map(v => ({ ...v }))
      : [{
          name: '', sku: initialProduct?.sku ?? '',
          hpp: init.hpp ?? '', hargaCoret: init.hargaCoret ?? '',
          jual: init.jual ?? '', jualCampaign: init.jualCampaign ?? '', jualFlash: init.jualFlash ?? '',
        }]
  )
  const [activeIdx, setActiveIdx] = useState(0)
  const [showBulkModal, setShowBulkModal] = useState(false)
  const ai = Math.min(activeIdx, variations.length - 1)
  const av = variations[ai] || {}
  const setVarField = (field, val) => setVariations(vs => vs.map((v, i) => i === ai ? { ...v, [field]: val } : v))
  function removeVariation(idx) {
    if (variations.length <= 1) return
    setVariations(vs => vs.filter((_, i) => i !== idx))
    setActiveIdx(i => Math.max(0, (idx <= i ? i - 1 : i)))
  }
  // Set harga massal: terapkan field harga terisi ke varian terpilih.
  function applyBulk(fields, targetIdxs) {
    const set = new Set(targetIdxs)
    setVariations(vs => vs.map((v, i) => set.has(i) ? { ...v, ...fields } : v))
  }
  const hpp = av.hpp ?? ''
  const hargaCoret = av.hargaCoret ?? ''
  const jual = av.jual ?? ''
  const jualCampaign = av.jualCampaign ?? ''
  const jualFlash = av.jualFlash ?? ''
  const setHpp = v => setVarField('hpp', v)
  const setHargaCoret = v => setVarField('hargaCoret', v)
  const setJual = v => setVarField('jual', v)
  const setJualCampaign = v => setVarField('jualCampaign', v)
  const setJualFlash = v => setVarField('jualFlash', v)

  const [adCost,  setAdCost]  = useState(init.adCost ?? '')
  const [voucher, setVoucher] = useState(init.voucher ?? '')
  // Default LSF hanya saat platform TikTok; Shopee mulai kosong (manual).
  const [ongkir,  setOngkir]  = useState(init.ongkir ?? (init.platform === 'tiktok' ? lsfDefault : ''))

  // Shopee — category picker (admin fee)
  const [selectedCat, setSelectedCat] = useState(init.selectedCat ?? null) // { label, fee }
  const [showPicker,  setShowPicker]  = useState(false)
  const [cAdminManual, setCAdminManual] = useState(init.cAdminManual ?? '')

  // Shopee — GO XTRA fee
  const [selectedGox,   setSelectedGox]   = useState(init.selectedGox ?? null) // { label, fee, size }
  const [showGoxPicker, setShowGoxPicker] = useState(false)
  const [cGoxManual,    setCGoxManual]    = useState(init.cGoxManual ?? '')

  // Shopee — tipe toko & program opsional
  const [sellerType,    setSellerType]    = useState(init.sellerType ?? 'nonstar') // 'nonstar'|'star'|'mall'
  const [promoXtraOn,   setPromoXtraOn]   = useState(init.promoXtraOn ?? false)
  const [liveXtraOn,    setLiveXtraOn]    = useState(init.liveXtraOn ?? false)
  const [preOrderOn,    setPreOrderOn]    = useState(init.preOrderOn ?? false)

  // TikTok — Komisi Dinamis (per kategori) + program
  const [ttSeller,      setTtSeller]      = useState(init.ttSeller ?? 'marketplace') // 'marketplace'|'mall'
  const [selectedTtCat, setSelectedTtCat] = useState(init.selectedTtCat ?? null)
  const [showTtPicker,  setShowTtPicker]  = useState(false)
  const [ttKomisiManual, setTtKomisiManual] = useState(init.ttKomisiManual ?? '')
  const [ttGmvMax,      setTtGmvMax]      = useState(init.ttGmvMax ?? false)
  const [ttGxp,         setTtGxp]         = useState(init.ttGxp ?? false)
  const [ttPreOrder,    setTtPreOrder]    = useState(init.ttPreOrder ?? false)
  const [cComm,         setCComm]         = useState(init.cComm ?? '')             // komisi afiliasi manual

  // Simpan Produk
  const [showSaveModal, setShowSaveModal] = useState(false)

  const shopeeAdminRate = selectedCat ? selectedCat.fee : (+cAdminManual || 0)
  const shopeeGoxRate   = selectedGox  ? selectedGox.fee  : (+cGoxManual  || 0)

  const isMall = ttSeller === 'mall'
  const ttPlatformRate = selectedTtCat
    ? tiktokPlatformRate(selectedTtCat, isMall, ttGmvMax, ttGxp)
    : (+ttKomisiManual || 0)
  const ttDinamisRate = selectedTtCat ? selectedTtCat.dinamis : 0

  // Snapshot seluruh input yang menentukan perhitungan & bisa disimpan sebagai produk
  const calcState = useMemo(() => ({
    platform, hpp, hargaCoret, jual, jualCampaign, jualFlash, adCost, voucher, ongkir,
    selectedCat, cAdminManual, selectedGox, cGoxManual,
    sellerType, promoXtraOn, liveXtraOn, preOrderOn,
    ttSeller, selectedTtCat, ttKomisiManual, ttGmvMax, ttGxp, ttPreOrder, cComm,
  }), [platform, hpp, hargaCoret, jual, jualCampaign, jualFlash, adCost, voucher, ongkir,
       selectedCat, cAdminManual, selectedGox, cGoxManual,
       sellerType, promoXtraOn, liveXtraOn, preOrderOn,
       ttSeller, selectedTtCat, ttKomisiManual, ttGmvMax, ttGxp, ttPreOrder, cComm])

  // Diskon dari harga coret (referensi, tidak mempengaruhi margin).
  const coretPct = (+hargaCoret > 0 && +jual > 0 && +hargaCoret > +jual)
    ? Math.round((1 - (+jual) / (+hargaCoret)) * 100) : null

  const c = useMemo(() => computeCalc(calcState), [calcState])
  const tiers = useMemo(() => computePriceTiers(calcState), [calcState])

  const profitCls = c ? (c.profit >= 0 ? 'text-success' : 'text-danger') : 'text-ink-faint'
  const profitBg  = c ? (c.profit >= 0 ? 'bg-success/8 border-success/20' : 'bg-danger/8 border-danger/20') : ''
  // Warna ROAS iklan relatif ke ROAS BEP yang sudah dihitung computeCalc
  // (dulu ambang tetap ≥3 hijau — hijau walau di bawah BEP). Batas "tipis"
  // = 1,3× BEP, kelipatan level "Aman" di RoasIntelligence.
  const roasStatus = !c || c.roas == null ? null
    : c.roasBep == null || c.roas < c.roasBep
      ? { cls: 'text-danger', note: c.roasBep == null ? 'Produk rugi sebelum iklan' : `Di bawah BEP ${fmtRoas(c.roasBep, 1)} — iklan bikin rugi` }
      : c.roas < c.roasBep * 1.3
        ? { cls: 'text-warning-fg', note: `Di atas BEP ${fmtRoas(c.roasBep, 1)}, tapi tipis` }
        : { cls: 'text-success', note: `Aman di atas BEP ${fmtRoas(c.roasBep, 1)}` }

  function switchPlatform(id) {
    setPlatform(id)
    setSelectedCat(null); setCAdminManual('')
    setSelectedGox(null); setCGoxManual('')
    setSellerType('nonstar')
    setPromoXtraOn(false); setLiveXtraOn(false); setPreOrderOn(false)
    setTtSeller('marketplace'); setSelectedTtCat(null); setTtKomisiManual('')
    setTtGmvMax(false); setTtGxp(false); setTtPreOrder(false); setCComm('')
    // Biaya Logistik (LSF) khusus TikTok: isi blended saat ke TikTok, kosong di Shopee.
    setOngkir(id === 'tiktok' ? lsfDefault : '')
  }

  const catLabel = isTikTok ? (selectedTtCat?.label || null) : (selectedCat?.label || null)

  async function handleSave({ name, sku, targetMargin, targetRoas, imageFile, removeImage }) {
    try {
      let image     = initialProduct?.image ?? null
      let imagePath = initialProduct?.imagePath ?? null
      if (removeImage && imagePath) {
        await deleteProductImage(imagePath)
        image = null; imagePath = null
      }
      if (imageFile) {
        if (imagePath) await deleteProductImage(imagePath) // ganti: hapus yang lama
        const up = await uploadProductImage(imageFile)
        image = up.url; imagePath = up.path
      }
      // Config biaya bersama (tanpa field harga; harga ada di tiap varian).
      const feeConfig = {
        platform, adCost, voucher, ongkir,
        selectedCat, cAdminManual, selectedGox, cGoxManual,
        sellerType, promoXtraOn, liveXtraOn, preOrderOn,
        ttSeller, selectedTtCat, ttKomisiManual, ttGmvMax, ttGxp, ttPreOrder, cComm,
      }
      // Hanya simpan field varian yang asli (buang field terhitung mis. `calc`).
      const cleanVar = v => ({
        name: v.name ?? '', sku: v.sku ?? '', variationId: v.variationId ?? '',
        hpp: v.hpp ?? '', hargaCoret: v.hargaCoret ?? '',
        jual: v.jual ?? '', jualCampaign: v.jualCampaign ?? '', jualFlash: v.jualFlash ?? '',
      })
      // Produk single: SKU produk dari modal disalin ke varian tunggal.
      const vars = (variations.length === 1
        ? [{ ...variations[0], sku: variations[0].sku || sku }]
        : variations).map(cleanVar)
      await saveProduct({
        id: initialProduct?.id,
        name, sku,
        platform,
        categoryLabel: catLabel,
        catalog: initialProduct?.catalog,
        image, imagePath,
        targetMargin: targetMargin === '' ? null : +targetMargin,
        targetRoas:   targetRoas === '' ? null : +targetRoas,
        fees: feeConfig,
        variations: vars,
      })
      setShowSaveModal(false)
      toast.success(initialProduct ? 'Produk diperbarui.' : 'Produk tersimpan.')
      onAfterSave?.()
    } catch (e) {
      console.error(e)
      toast.error(pesanError('Gagal menyimpan produk.', e))
    }
  }

  return (
    <div className="px-4 sm:px-6 py-5 sm:py-6">
      {/* Header produk — nama produk yang sedang diedit (dari menu Produk) */}
      {initialProduct && (
        <div className="flex items-center gap-3 mb-4">
          {initialProduct.image && (
            <img src={initialProduct.image} alt=""
              className="w-11 h-11 rounded-xl object-cover border border-line/10 flex-shrink-0" />
          )}
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-ink-strong truncate">{initialProduct.name}</h2>
            <p className="text-2xs text-ink-faint truncate">
              {initialProduct.sku ? `SKU ${initialProduct.sku}` : 'Tanpa SKU'}
              {catLabel ? ` · ${catLabel}` : ''}
              {variations.length > 1 ? ` · ${variations.length} varian` : ''}
            </p>
          </div>
        </div>
      )}

      {/* Platform tabs + Simpan Produk */}
      <div className="flex items-center gap-2 mb-6 flex-wrap">
        <SegmentedControl ariaLabel="Platform" options={PLATFORM_OPTS} value={platform} onChange={switchPlatform} />
        {/* Aksi utama halaman = primary biru (dulu hijau, beda dari primary lain). */}
        <Button variant="primary" icon={Save} onClick={() => setShowSaveModal(true)} className="ml-auto">
          {initialProduct ? 'Perbarui Produk' : 'Simpan Produk'}
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* ── LEFT: Inputs ── */}
        <div className="space-y-5">

          <section className="bg-surface rounded-2xl border border-line/10 shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">Harga &amp; Modal</h3>
              {variations.length > 1 && <span className="text-2xs text-ink-faint num">Varian {ai + 1}/{variations.length}</span>}
            </div>

            {/* Selektor varian — hanya muncul saat produk punya >1 varian.
                Menambah varian dilakukan dari menu Produk, bukan di sini. */}
            {variations.length > 1 && (
              <div className="space-y-3">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {/* Chip varian: tombol pilih + tombol hapus bersebelahan (dulu
                      <span onClick> "×" di dalam <button> — tak bisa keyboard). */}
                  {variations.map((v, i) => {
                    const nama = v.name?.trim() || `Varian ${i + 1}`
                    return (
                      <span key={i} className={`inline-flex items-center rounded-lg text-xs font-medium border transition-colors ${
                        i === ai ? 'bg-blue-600/20 text-blue-400 border-blue-600/30' : 'border-line/10 text-ink-muted hover:border-line/20 hover:text-ink'
                      }`}>
                        <button type="button" onClick={() => setActiveIdx(i)} aria-pressed={i === ai}
                          className="pl-2.5 pr-1 py-1.5 rounded-l-lg">
                          {nama}
                        </button>
                        <button type="button" onClick={() => removeVariation(i)} aria-label={`Hapus ${nama}`}
                          className="pr-2 pl-1 py-1.5 rounded-r-lg text-ink-faint hover:text-red-400">×</button>
                      </span>
                    )
                  })}
                  <button type="button" onClick={() => setShowBulkModal(true)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-dashed border-blue-600/30 text-blue-400 hover:bg-blue-600/10 transition-colors ml-auto">
                    <Layers className="w-3.5 h-3.5" aria-hidden="true" /> Set Harga Massal
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="calc-var-nama" className="block text-xs font-medium text-ink-muted mb-1.5">Nama Varian</label>
                    <input id="calc-var-nama" value={av.name ?? ''} onChange={e => setVarField('name', e.target.value)} placeholder="mis. 50ml"
                      className={`${inputCls} px-3 py-2`} />
                  </div>
                  <div>
                    <label htmlFor="calc-var-sku" className="block text-xs font-medium text-ink-muted mb-1.5">SKU Varian</label>
                    <input id="calc-var-sku" value={av.sku ?? ''} onChange={e => setVarField('sku', e.target.value)} placeholder="mis. MNR-50"
                      className={`${inputCls} px-3 py-2`} />
                  </div>
                </div>
              </div>
            )}

            <NumInput label="HPP / Modal" value={hpp} onChange={setHpp} hint="Termasuk biaya packaging &amp; pengiriman ke gudang" />
            <NumInput label="Harga Sebelum Diskon (coret)" value={hargaCoret} onChange={setHargaCoret} hint="Opsional — harga normal yang dicoret. Hanya referensi, tidak dipakai hitung margin." />
            <NumInput label="Harga Jual (setelah diskon)" value={jual} onChange={setJual} hint={coretPct != null ? `Diskon ${coretPct}% dari harga coret` : undefined} />
            <div className="pt-1 border-t border-line/8 space-y-4">
              <p className="text-2xs text-ink-faint -mb-1">Harga promo <span className="font-normal">(opsional)</span> — biaya & program ikut konfigurasi di bawah, hanya harga yang berbeda.</p>
              <NumInput label="Harga Campaign"   value={jualCampaign} onChange={setJualCampaign} hint="Harga saat ikut campaign (mis. 6.6, payday sale)" />
              <NumInput label="Harga Flash Sale"  value={jualFlash}    onChange={setJualFlash}    hint="Harga saat slot Flash Sale" />
            </div>
          </section>

          <section className="bg-surface rounded-2xl border border-line/10 shadow-sm p-5 space-y-4">
            <h3 className="text-sm font-semibold text-ink">Biaya Platform</h3>

            {isTikTok ? (
              <>
                {/* Tipe Penjual */}
                <div>
                  <p className="text-xs font-medium text-ink-muted mb-2">Tipe Penjual</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { id: 'marketplace', label: 'Marketplace' },
                      { id: 'mall',        label: 'Mall' },
                    ].map(t => (
                      <button key={t.id} onClick={() => setTtSeller(t.id)} aria-pressed={ttSeller === t.id}
                        className={`py-2 text-xs font-medium rounded-xl border transition-colors ${
                          ttSeller === t.id
                            ? 'bg-gray-500/20 text-ink-strong border-gray-400/30'
                            : 'border-line/10 text-ink-muted hover:border-line/20 hover:text-ink'
                        }`}>
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Kategori Produk — picker (menentukan Biaya Platform + Komisi Dinamis) */}
                <div>
                  <p className="text-xs font-medium text-ink-muted mb-1.5">Kategori Produk</p>
                  <button
                    onClick={() => setShowTtPicker(true)}
                    className="w-full flex items-center justify-between bg-fill/5 border border-line/10 rounded-xl px-4 py-3 hover:border-blue-600/40 hover:bg-fill/8 transition-colors group"
                  >
                    <div className="text-left">
                      <p className={`text-sm font-medium ${selectedTtCat ? 'text-ink-strong' : 'text-ink-faint'}`}>
                        {selectedTtCat ? selectedTtCat.label : 'Pilih kategori produk…'}
                      </p>
                      {selectedTtCat && (
                        <p className="text-2xs text-ink-faint mt-0.5 num">Platform {pct2(ttPlatformRate)} + Dinamis {pct2(ttDinamisRate)}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className={`text-lg font-bold num ${selectedTtCat ? 'text-blue-400' : 'text-ink-faint'}`}>
                        {pct2(selectedTtCat ? ttPlatformRate + ttDinamisRate : 0)}
                      </span>
                      <ChevronDown className="w-4 h-4 text-ink-faint group-hover:text-ink-muted transition-colors" aria-hidden="true" />
                    </div>
                  </button>
                  {selectedTtCat ? (
                    <button onClick={() => setSelectedTtCat(null)}
                      className="text-xs text-ink-faint hover:text-ink-muted mt-1 transition-colors">Hapus kategori</button>
                  ) : (
                    <div className="mt-2">
                      <NumInput label="Atau Biaya Platform manual (%)" value={ttKomisiManual} onChange={setTtKomisiManual} suffix="%" />
                    </div>
                  )}
                </div>

                {/* Komisi Afiliasi opsional */}
                <NumInput label="Komisi Afiliasi (%)" value={cComm} onChange={setCComm} suffix="%" hint="Isi jika produk dipromosikan via afiliasi/kreator" />

                {/* Program TikTok */}
                <div className="pt-1">
                  <p className="text-xs font-medium text-ink-muted mb-2">Program & Penghematan <span className="text-ink-faint font-normal">(opsional)</span></p>
                  <div className="space-y-2">
                    <ProgramToggle
                      label="GMV Max ≥ 3%"
                      desc="Penghematan komisi tingkat toko (rasio iklan GMV Max ≥ 3% dari GMV 30 hari)"
                      isOn={ttGmvMax}
                      onToggle={() => setTtGmvMax(v => !v)}
                      accent="blue"
                    />
                    <ProgramToggle
                      label="Growth Xtra (GXP)"
                      value={ttGxp && selectedTtCat ? `+${pctAuto(selectedTtCat.gxpFee)}` : null}
                      desc={ttGxp && selectedTtCat
                        ? `Komisi turun, + biaya layanan ${pctAuto(selectedTtCat.gxpFee)} (${maks(20000)}/produk)`
                        : 'Diskon komisi tingkat toko + biaya layanan GXP per kategori'}
                      isOn={ttGxp}
                      onToggle={() => setTtGxp(v => !v)}
                    />
                    <ProgramToggle
                      label="Pre-Order"
                      value={pct(3, 0)}
                      desc="Biaya layanan pre-order per produk"
                      isOn={ttPreOrder}
                      onToggle={() => setTtPreOrder(v => !v)}
                    />
                  </div>
                </div>

                {/* Summary TikTok */}
                <div className="bg-fill/5 rounded-xl p-3 space-y-1.5 text-xs">
                  <Row label={`Biaya Platform${ttGmvMax || ttGxp ? ' (hemat)' : ''}`} value={pct2(ttPlatformRate)} />
                  {ttDinamisRate > 0 && <Row label="Biaya Komisi Dinamis" value={`${pct2(ttDinamisRate)} (${maks(650000)})`} />}
                  {(+cComm || 0) > 0 && <Row label="Komisi Afiliasi" value={pct2(+cComm)} />}
                  <Row label="Biaya Pemrosesan Order" value={`${BIAYA_PROSES} / pesanan`} className="text-ink-muted" />
                  {ttGxp && selectedTtCat && <Row label="Biaya Layanan GXP" value={`${pct2(selectedTtCat.gxpFee)} (${maks(20000)})`} />}
                  {ttPreOrder && <Row label="Pre-Order" value={pct(3, 0)} />}
                  <Row label="Total Komisi & Biaya %"
                       value={<span className="text-blue-400 font-semibold">{pct2(
                         ttPlatformRate + ttDinamisRate + (+cComm || 0) +
                         (ttGxp && selectedTtCat ? selectedTtCat.gxpFee : 0) +
                         (ttPreOrder ? 3 : 0)
                       )} + {BIAYA_PROSES}</span>}
                       className="border-t border-line/10 pt-1.5 font-semibold" />
                </div>
              </>
            ) : (
              <>
                {/* Tipe Toko */}
                <div>
                  <p className="text-xs font-medium text-ink-muted mb-2">Tipe Toko</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'nonstar', label: 'Non-Star' },
                      { id: 'star',    label: 'Star / Star+' },
                      { id: 'mall',    label: 'Shopee Mall' },
                    ].map(t => (
                      <button key={t.id} onClick={() => setSellerType(t.id)} aria-pressed={sellerType === t.id}
                        className={`py-2 text-xs font-medium rounded-xl border transition-colors ${
                          sellerType === t.id
                            ? 'bg-blue-600/20 text-blue-400 border-blue-600/30'
                            : 'border-line/10 text-ink-muted hover:border-line/20 hover:text-ink'
                        }`}>
                        {t.label}
                      </button>
                    ))}
                  </div>
                  {sellerType === 'mall' && (
                    <p className="text-xs text-blue-400/80 mt-1.5">
                      + Biaya Pembayaran 1,8% ({maks(50000)}/produk) ditambahkan otomatis
                    </p>
                  )}
                </div>

                {/* Shopee — Biaya Admin via Category Picker */}
                <div>
                  <p className="text-xs font-medium text-ink-muted mb-1.5">Biaya Administrasi (dari Kategori Produk)</p>
                  <button
                    onClick={() => setShowPicker(true)}
                    className="w-full flex items-center justify-between bg-fill/5 border border-line/10 rounded-xl px-4 py-3 hover:border-blue-600/40 hover:bg-fill/8 transition-colors group"
                  >
                    <div className="text-left">
                      <p className={`text-sm font-medium ${selectedCat ? 'text-ink-strong' : 'text-ink-faint'}`}>
                        {selectedCat ? selectedCat.label : 'Pilih kategori produk…'}
                      </p>
                      {selectedCat && (
                        <p className="text-xs text-ink-muted mt-0.5 flex items-center gap-1">
                          {selectedCat.special
                            ? <><AlertTriangle className="w-3 h-3 text-amber-400 flex-shrink-0" aria-hidden="true" /> Ada ketentuan tambahan</>
                            : 'Biaya Administrasi resmi Shopee'}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className={`text-lg font-bold num ${selectedCat ? (selectedCat.special ? 'text-amber-400' : 'text-blue-400') : 'text-ink-faint'}`}>
                        {pct2(selectedCat ? selectedCat.fee : 0)}
                      </span>
                      <ChevronDown className="w-4 h-4 text-ink-faint group-hover:text-ink-muted transition-colors" aria-hidden="true" />
                    </div>
                  </button>
                  {!selectedCat && (
                    <p className="text-xs text-ink-faint mt-1.5">Atau masukkan manual di bawah</p>
                  )}
                </div>

                {/* Manual override */}
                <div className="space-y-3">
                  <NumInput
                    label={selectedCat ? 'Biaya Admin (override manual)' : 'Biaya Admin (%)'}
                    value={selectedCat ? selectedCat.fee.toString() : cAdminManual}
                    onChange={v => { setSelectedCat(null); setCAdminManual(v) }}
                    suffix="%"
                    hint={selectedCat ? 'Edit untuk override nilai dari kategori' : ''}
                  />
                </div>

                {/* GO XTRA fee */}
                <div>
                  <div className="flex items-center gap-2 mb-1.5">
                    <Truck className="w-3.5 h-3.5 text-orange-400" aria-hidden="true" />
                    <p className="text-xs font-medium text-ink-muted">Biaya GO XTRA <span className="text-ink-faint font-normal">(opsional)</span></p>
                  </div>
                  <button
                    onClick={() => setShowGoxPicker(true)}
                    className="w-full flex items-center justify-between bg-fill/5 border border-line/10 rounded-xl px-4 py-3 hover:border-orange-500/40 hover:bg-fill/8 transition-colors group"
                  >
                    <p className={`text-sm font-medium ${selectedGox ? 'text-ink-strong' : 'text-ink-faint'}`}>
                      {selectedGox ? selectedGox.label : 'Pilih program GO XTRA…'}
                    </p>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className={`text-lg font-bold num ${selectedGox ? 'text-orange-400' : 'text-ink-faint'}`}>
                        {pct2(selectedGox ? selectedGox.fee : 0)}
                      </span>
                      <ChevronDown className="w-4 h-4 text-ink-faint group-hover:text-ink-muted transition-colors" aria-hidden="true" />
                    </div>
                  </button>
                  {selectedGox && (
                    <button onClick={() => { setSelectedGox(null); setCGoxManual('') }}
                      className="text-xs text-ink-faint hover:text-ink-muted mt-1 transition-colors">
                      Hapus GO XTRA
                    </button>
                  )}
                </div>

                {/* Program Opsional — gabung di kartu Biaya Platform */}
                <div className="pt-1">
                  <p className="text-xs font-medium text-ink-muted mb-2">Program Shopee <span className="text-ink-faint font-normal">(opsional)</span></p>
                  <div className="space-y-2">
                    <ProgramToggle
                      label="Promo XTRA"
                      value={pct(4.5)}
                      desc={`${maks(60000)}/produk`}
                      isOn={promoXtraOn}
                      onToggle={() => setPromoXtraOn(v => !v)}
                    />
                    <ProgramToggle
                      label="Shopee Live XTRA"
                      value={pct(promoXtraOn ? 2 : 3, 0)}
                      desc={promoXtraOn ? `${maks(20000)}/produk (diskon karena Promo XTRA aktif)` : `${maks(20000)}/produk`}
                      isOn={liveXtraOn}
                      onToggle={() => setLiveXtraOn(v => !v)}
                    />
                    <ProgramToggle
                      label="Pre-Order"
                      value={pct(3, 0)}
                      desc="per kuantitas produk pre-order aktif"
                      isOn={preOrderOn}
                      onToggle={() => setPreOrderOn(v => !v)}
                    />
                  </div>
                </div>

                {/* Summary */}
                <div className="bg-fill/5 rounded-xl p-3 space-y-1.5 text-xs">
                  <Row label="Biaya Admin"          value={pct2(shopeeAdminRate)} />
                  <Row label="Biaya Proses Pesanan" value={`${BIAYA_PROSES} / transaksi`} className="text-ink-muted" />
                  {shopeeGoxRate > 0 && <Row label="Biaya GO XTRA" value={pct2(shopeeGoxRate)} />}
                  {sellerType === 'mall' && <Row label="Biaya Pembayaran (Mall)" value={`${pct(1.8)} (${maks(50000)})`} />}
                  {promoXtraOn && <Row label="Promo XTRA" value={`${pct(4.5)} (${maks(60000)})`} />}
                  {liveXtraOn && <Row label="Shopee Live XTRA" value={`${pct(promoXtraOn ? 2 : 3, 0)} (${maks(20000)})`} />}
                  {preOrderOn && <Row label="Pre-Order" value={pct(3, 0)} />}
                  <Row label="Total Potongan Platform"
                       value={<span className="text-blue-400 font-semibold">{pct2(
                         shopeeAdminRate + shopeeGoxRate +
                         (sellerType === 'mall' ? 1.8 : 0) +
                         (promoXtraOn ? 4.5 : 0) +
                         (liveXtraOn ? (promoXtraOn ? 2 : 3) : 0) +
                         (preOrderOn ? 3 : 0)
                       )} + {BIAYA_PROSES}</span>}
                       className="border-t border-line/10 pt-1.5 font-semibold" />
                </div>
              </>
            )}
          </section>

          <section className="bg-surface rounded-2xl border border-line/10 shadow-sm p-5 space-y-4">
            <h3 className="text-sm font-semibold text-ink">
              Biaya Tambahan <span className="text-ink-faint text-xs font-normal">(opsional)</span>
            </h3>
            <NumInput label="Biaya Iklan"     value={adCost}  onChange={setAdCost}  hint="Biaya iklan yang dialokasikan per unit terjual" />
            <NumInput label="Voucher Seller"  value={voucher} onChange={setVoucher} hint="Nominal voucher yang kamu tanggung sendiri" />
            <NumInput
              label={isTikTok ? 'Biaya Logistik' : 'Subsidi Ongkir'}
              value={ongkir} onChange={setOngkir}
              hint={isTikTok ? 'Biaya Layanan Logistik (LSF) yang ditanggung seller' : 'Ongkos kirim yang ditanggung seller'}
              badge={isTikTok && storeLSF?.hasData && (
                <span
                  title="Estimasi berbasis tarif Standard ≤1kg dari Jawa. Order berbobot >1kg atau layanan lain bisa berbeda."
                  className="inline-flex items-center text-2xs font-semibold text-blue-400 bg-blue-500/10 border border-blue-500/20 rounded-full px-1.5 py-0.5 cursor-help">
                  auto dari data toko
                </span>
              )} />
          </section>
        </div>

        {/* ── RIGHT: Results ── */}
        <div className="space-y-5">
          {c ? (
            <>
              {/* Profit highlight — menempel di atas (desktop) selama kolom
                  input digulir, supaya hasil terlihat saat mengisi. Latar
                  surface solid di bawah tint agar isi yang lewat tidak tembus. */}
              <div className="lg:sticky lg:top-4 z-10 rounded-2xl bg-surface">
              <div className={`rounded-2xl p-5 border ${profitBg}`}>
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-1">Profit bersih</p>
                <p className={`text-4xl font-bold num ${profitCls}`}>{fmt(c.profit)}</p>
                <div className="flex gap-5 mt-3">
                  <div>
                    <p className="text-xs text-ink-faint">Margin dari Harga Jual</p>
                    <p className={`text-sm font-bold num ${profitCls}`}>{pct(c.margin)}</p>
                  </div>
                  {c.rom != null && (
                    <div>
                      <p className="text-xs text-ink-faint">Return on Modal</p>
                      <p className={`text-sm font-bold num ${profitCls}`}>{pct(c.rom)}</p>
                    </div>
                  )}
                </div>
              </div>
              </div>

              {/* Perbandingan tier harga (Normal/Campaign/Flash Sale) */}
              {tiers.length > 1 && (
                <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-5">
                  <h3 className="text-sm font-semibold text-ink mb-1">Perbandingan Harga</h3>
                  <p className="text-2xs text-ink-faint mb-3">Profit &amp; margin per unit (sebelum iklan) — biaya sama, hanya harga berbeda</p>
                  <div className="space-y-2">
                    {tiers.map(ti => {
                      const st = productStatus(ti.calc.marginNoAd)
                      const txt = st.color === 'green' ? 'text-success' : st.color === 'yellow' ? 'text-warning-fg' : 'text-danger'
                      const dot = st.color === 'green' ? 'bg-success' : st.color === 'yellow' ? 'bg-warning' : 'bg-danger'
                      return (
                        <div key={ti.key} className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-fill/5">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className={`w-1.5 h-1.5 rounded-full ${dot}`} aria-hidden="true" />
                              <p className="text-sm font-medium text-ink-strong">{ti.label}</p>
                              {ti.belowBep && <span className="text-2xs font-semibold text-danger bg-danger/10 rounded px-1.5 py-0.5">di bawah BEP</span>}
                            </div>
                            <p className="text-2xs text-ink-faint mt-0.5 ml-3 num">{fmt(ti.price)}</p>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <p className={`text-sm font-bold num ${ti.calc.profitNoAd >= 0 ? 'text-ink-strong' : 'text-danger'}`}>{fmt(ti.calc.profitNoAd)}</p>
                            <p className={`text-2xs font-medium num ${txt}`}>{pct(ti.calc.marginNoAd)}</p>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* ROAS Intelligence */}
              <RoasIntelligence
                hargaJual={c.h}
                profit={c.profitNoAd}
                margin={c.marginNoAd}
                roasBep={c.roasBep}
              />

              {/* Breakdown */}
              <CalcBreakdown c={c} isTikTok={isTikTok} profitCls={profitCls} />

              {/* BEP & ROAS cards */}
              <div className="grid grid-cols-2 gap-3">
                {c.bep != null && (
                  <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
                    <p className="text-xs text-ink-faint mb-0.5">Harga BEP (titik impas)</p>
                    <p className="text-lg font-bold text-ink-strong num">{fmt(Math.ceil(c.bep))}</p>
                    <p className="text-xs text-ink-faint mt-1.5">Harga jual minimal agar tidak rugi</p>
                  </div>
                )}
                {c.roas != null && (
                  <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
                    <p className="text-xs text-ink-faint mb-0.5">ROAS Iklan</p>
                    <p className={`text-lg font-bold num ${roasStatus.cls}`}>
                      {fmtRoas(c.roas)}
                    </p>
                    <p className="text-xs text-ink-faint mt-1.5">{roasStatus.note}</p>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="bg-surface rounded-2xl border border-line/10 shadow-sm flex flex-col items-center justify-center text-center p-12 min-h-[300px]">
              <div className="w-12 h-12 rounded-2xl tone-accent flex items-center justify-center mb-3">
                <TrendingUp className="w-6 h-6" aria-hidden="true" />
              </div>
              <p className="text-sm font-medium text-ink">Masukkan Harga Jual</p>
              <p className="text-xs text-ink-faint mt-1 max-w-[200px]">
                Hasil kalkulasi muncul di sini secara real-time
              </p>
            </div>
          )}
        </div>
      </div>

      {/* HP: ringkasan profit menempel di bawah layar — kolom hasil baru muncul
          setelah semua input. pr-20 memberi ruang tombol AI melayang. */}
      {c && (
        <div className="lg:hidden sticky bottom-0 z-20 -mx-4 sm:-mx-6 mt-5 px-4 sm:px-6 pr-20 py-3 bg-surface/95 backdrop-blur border-t border-line/10 flex items-center gap-4">
          <div className="min-w-0">
            <p className="text-2xs font-semibold uppercase tracking-wider text-ink-faint">Profit bersih</p>
            <p className={`text-lg font-bold num leading-tight truncate ${profitCls}`}>{fmt(c.profit)}</p>
          </div>
          <div className="min-w-0">
            <p className="text-2xs font-semibold uppercase tracking-wider text-ink-faint">Margin</p>
            <p className={`text-sm font-bold num leading-tight ${profitCls}`}>{pct(c.margin)}</p>
          </div>
        </div>
      )}

      {showPicker && (
        <CategoryPicker
          onSelect={item => { setSelectedCat(item); setCAdminManual('') }}
          onClose={() => setShowPicker(false)}
        />
      )}
      {showGoxPicker && (
        <OngkirPicker
          onSelect={item => { setSelectedGox(item); setCGoxManual('') }}
          onClose={() => setShowGoxPicker(false)}
        />
      )}
      {showTtPicker && (
        <TikTokPicker
          isMall={isMall} gmvMax={ttGmvMax} gxp={ttGxp}
          onSelect={item => { setSelectedTtCat(item); setTtKomisiManual('') }}
          onClose={() => setShowTtPicker(false)}
        />
      )}
      {showSaveModal && (
        <SaveProductModal
          initialProduct={initialProduct}
          calc={c}
          defaultMargin={c ? c.marginNoAd : null}
          onSave={handleSave}
          onClose={() => setShowSaveModal(false)}
        />
      )}
      {showBulkModal && (
        <BulkPriceModal
          variations={variations}
          activeIdx={ai}
          onApply={applyBulk}
          onClose={() => setShowBulkModal(false)}
        />
      )}
    </div>
  )
}

// Set harga massal — isi field yang ingin diubah, pilih varian target.
// Field kosong = tidak diubah. Bisa salin cepat dari varian aktif.
const BULK_FIELDS = [
  { key: 'hpp',          label: 'HPP / Modal' },
  { key: 'hargaCoret',   label: 'Harga Coret' },
  { key: 'jual',         label: 'Harga Jual' },
  { key: 'jualCampaign', label: 'Harga Campaign' },
  { key: 'jualFlash',    label: 'Harga Flash Sale' },
]
function BulkPriceModal({ variations, activeIdx, onApply, onClose }) {
  const [vals, setVals] = useState({ hpp: '', hargaCoret: '', jual: '', jualCampaign: '', jualFlash: '' })
  const [targets, setTargets] = useState(() => new Set(variations.map((_, i) => i)))
  const setVal = (k, v) => setVals(s => ({ ...s, [k]: v }))

  const allSelected = targets.size === variations.length
  function toggleTarget(i) {
    setTargets(s => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n })
  }
  function toggleAll() {
    setTargets(allSelected ? new Set() : new Set(variations.map((_, i) => i)))
  }
  function copyFromActive() {
    const a = variations[activeIdx] || {}
    setVals({
      hpp: a.hpp ?? '', hargaCoret: a.hargaCoret ?? '', jual: a.jual ?? '',
      jualCampaign: a.jualCampaign ?? '', jualFlash: a.jualFlash ?? '',
    })
  }

  // Hanya field yang diisi (non-kosong) yang diterapkan.
  const filled = Object.fromEntries(Object.entries(vals).filter(([, v]) => v !== '' && v != null))
  const nFilled = Object.keys(filled).length
  const canApply = nFilled > 0 && targets.size > 0

  function submit() {
    if (!canApply) return
    onApply(filled, [...targets])
    onClose()
  }

  const dlgRef = useRef(null)
  useDialogA11y(dlgRef, onClose)
  const fid = useId()

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div ref={dlgRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={`${fid}-judul`}
        className="bg-surface w-full max-w-lg rounded-2xl border border-line/10 shadow-2xl flex flex-col max-h-[90vh] outline-none">
        <div className="flex items-center justify-between px-5 py-4 border-b border-line/8">
          <div>
            <h2 id={`${fid}-judul`} className="font-semibold text-ink-strong flex items-center gap-2"><Layers className="w-4 h-4 text-blue-400" aria-hidden="true" /> Set Harga Massal</h2>
            <p className="text-2xs text-ink-faint mt-0.5">Isi field yang ingin diubah, kosongkan yang lain. Pilih varian target di bawah.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup" className="text-ink-muted hover:text-ink"><X className="w-5 h-5" /></button>
        </div>

        <div className="px-5 py-4 space-y-4 overflow-y-auto">
          {/* Field harga */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-ink-muted">Harga yang akan diset</p>
              <button type="button" onClick={copyFromActive}
                className="text-2xs text-blue-400 hover:text-blue-300 font-medium">
                Salin dari varian aktif
              </button>
            </div>
            {BULK_FIELDS.map(f => (
              <div key={f.key} className="flex items-center gap-3">
                <label htmlFor={`${fid}-${f.key}`} className="text-xs text-ink-muted w-32 flex-shrink-0">{f.label}</label>
                <div className="relative flex items-center flex-1">
                  <span className="absolute left-3 text-xs text-ink-faint select-none" aria-hidden="true">Rp</span>
                  <input id={`${fid}-${f.key}`} type="number" min="0" inputMode="decimal" value={vals[f.key]} onChange={e => setVal(f.key, e.target.value)}
                    placeholder="biarkan kosong = tidak diubah"
                    className={`${inputCls} num pl-10 pr-3 py-2`} />
                </div>
              </div>
            ))}
          </div>

          {/* Varian target */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-ink-muted">Terapkan ke varian ({targets.size}/{variations.length})</p>
              <button type="button" onClick={toggleAll}
                className="text-2xs text-blue-400 hover:text-blue-300 font-medium">
                {allSelected ? 'Kosongkan semua' : 'Pilih semua'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {variations.map((v, i) => {
                const on = targets.has(i)
                return (
                  <button type="button" key={i} onClick={() => toggleTarget(i)} aria-pressed={on}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border transition-colors text-left ${
                      on ? 'bg-blue-600/15 text-blue-400 border-blue-600/30' : 'border-line/10 text-ink-muted hover:border-line/20'
                    }`}>
                    <span className={`w-4 h-4 rounded flex items-center justify-center flex-shrink-0 border ${
                      on ? 'bg-accent border-accent' : 'border-line/25'
                    }`} aria-hidden="true">
                      {on && <Check className="w-3 h-3 text-white" />}
                    </span>
                    <span className="truncate">{v.name?.trim() || `Varian ${i + 1}`}{i === activeIdx ? ' (aktif)' : ''}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 px-5 py-3 border-t border-line/8">
          {/* Alasan tombol nonaktif ditulis di sini, bukan disembunyikan. */}
          <p className="text-2xs text-ink-faint" aria-live="polite">
            {canApply ? `${nFilled} harga → ${targets.size} varian` : 'Isi minimal 1 harga & pilih 1 varian'}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>Batal</Button>
            <Button variant="primary" onClick={submit} disabled={!canApply}>Terapkan</Button>
          </div>
        </div>
      </div>
    </div>
  )
}

function SaveProductModal({ initialProduct, calc, defaultMargin, onSave, onClose }) {
  const [name, setName] = useState(initialProduct?.name ?? '')
  const [sku,  setSku]  = useState(initialProduct?.sku ?? '')
  const [targetMargin, setTargetMargin] = useState(initialProduct?.targetMargin ?? '')
  const [targetRoas,   setTargetRoas]   = useState(initialProduct?.targetRoas ?? '')

  // Foto: preview lokal (objectURL) saat pilih file baru; upload sebenarnya
  // terjadi di handleSave. `removed` menandai hapus foto lama yang sudah ada.
  const [imageFile, setImageFile] = useState(null)
  const [removed, setRemoved] = useState(false)
  const [busy, setBusy] = useState(false)
  const imgRef = useRef(null)
  const localPreview = useMemo(() => (imageFile ? URL.createObjectURL(imageFile) : null), [imageFile])
  useEffect(() => () => { if (localPreview) URL.revokeObjectURL(localPreview) }, [localPreview])
  const shownImage = localPreview || (removed ? null : initialProduct?.image) || null

  const dlgRef = useRef(null)
  useDialogA11y(dlgRef, busy ? undefined : onClose)
  const fid = useId()

  function pickFile(file) {
    if (!file) return
    if (!file.type.startsWith('image/')) { toast.error('File harus berupa gambar (JPG, PNG, atau WebP).'); return }
    setImageFile(file); setRemoved(false)
  }
  function clearImage() {
    setImageFile(null)
    setRemoved(!!initialProduct?.image) // tandai hapus hanya bila ada foto tersimpan
    if (imgRef.current) imgRef.current.value = ''
  }

  async function submit(e) {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    try {
      await onSave({ name: name.trim(), sku: sku.trim(), targetMargin, targetRoas, imageFile, removeImage: removed })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <form ref={dlgRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={`${fid}-judul`}
        onSubmit={submit} className="bg-surface w-full max-w-md rounded-2xl border border-line/10 shadow-2xl flex flex-col outline-none">
        <div className="flex items-center justify-between px-5 py-4 border-b border-line/8">
          <h2 id={`${fid}-judul`} className="font-semibold text-ink-strong">{initialProduct ? 'Perbarui Produk' : 'Simpan Produk'}</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="text-ink-muted hover:text-ink"><X className="w-5 h-5" /></button>
        </div>
        <div className="px-5 py-4 space-y-3">
          {/* Foto produk */}
          <div>
            <p className="block text-xs font-medium text-ink-muted mb-1.5">Foto Produk</p>
            <div className="flex items-center gap-3">
              <div className="w-16 h-16 rounded-xl border border-line/10 bg-fill/5 overflow-hidden flex items-center justify-center flex-shrink-0">
                {shownImage
                  ? <img src={shownImage} alt="" className="w-full h-full object-cover" />
                  : <ImagePlus className="w-5 h-5 text-ink-faint" aria-hidden="true" />}
              </div>
              <div className="flex flex-col gap-1.5">
                <button type="button" onClick={() => imgRef.current?.click()}
                  className="text-xs px-3 py-1.5 rounded-lg border border-line/10 text-ink-muted hover:text-ink hover:border-line/20 transition-colors w-fit">
                  {shownImage ? 'Ganti Foto' : 'Pilih Foto'}
                </button>
                {shownImage && (
                  <button type="button" onClick={clearImage}
                    className="flex items-center gap-1 text-xs text-ink-faint hover:text-red-400 transition-colors w-fit">
                    <Trash2 className="w-3 h-3" aria-hidden="true" /> Hapus foto
                  </button>
                )}
              </div>
              <input ref={imgRef} type="file" accept="image/*" className="hidden" aria-label="Pilih foto produk"
                onChange={e => pickFile(e.target.files[0])} />
            </div>
          </div>
          <div>
            <label htmlFor={`${fid}-nama`} className="block text-xs font-medium text-ink-muted mb-1.5">Nama Produk <span className="text-red-400" aria-hidden="true">*</span></label>
            <input id={`${fid}-nama`} data-autofocus="" required value={name} onChange={e => setName(e.target.value)} placeholder="mis. Kaos Polos Premium"
              className={`${inputCls} px-3 py-2.5`} />
          </div>
          <div>
            <label htmlFor={`${fid}-sku`} className="block text-xs font-medium text-ink-muted mb-1.5">SKU</label>
            <input id={`${fid}-sku`} value={sku} onChange={e => setSku(e.target.value)} placeholder="mis. KP-001"
              className={`${inputCls} px-3 py-2.5`} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${fid}-margin`} className="block text-xs font-medium text-ink-muted mb-1.5">Target Margin (%)</label>
              <input id={`${fid}-margin`} type="number" inputMode="decimal" value={targetMargin} onChange={e => setTargetMargin(e.target.value)} placeholder="mis. 30"
                className={`${inputCls} num px-3 py-2.5`} />
            </div>
            <div>
              <label htmlFor={`${fid}-roas`} className="block text-xs font-medium text-ink-muted mb-1.5">Target ROAS (×)</label>
              <input id={`${fid}-roas`} type="number" inputMode="decimal" value={targetRoas} onChange={e => setTargetRoas(e.target.value)} placeholder={calc?.roasBep ? `BEP ${fmtDesimal(calc.roasBep, 1)}` : 'mis. 4'}
                className={`${inputCls} num px-3 py-2.5`} />
            </div>
          </div>
          {defaultMargin != null && (
            <p className="text-2xs text-ink-faint">Margin bersih saat ini: <span className="text-ink-muted font-medium num">{pct(defaultMargin)}</span>{calc?.roasBep ? ` · ROAS BEP ${fmtRoas(calc.roasBep, 1)}` : ''}</p>
          )}
        </div>
        <div className="flex justify-end gap-2 px-5 py-3 border-t border-line/8">
          <Button variant="secondary" onClick={onClose} disabled={busy}>Batal</Button>
          {/* Primary biru seperti aksi utama lain (dulu hijau). */}
          <Button type="submit" variant="primary" disabled={!name.trim() || busy}>{busy ? 'Menyimpan…' : 'Simpan'}</Button>
        </div>
      </form>
    </div>
  )
}
