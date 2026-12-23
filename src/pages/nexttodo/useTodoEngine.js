// Mesin Next To-do — memuat bahan, menghitung to-do ketiga tab, menggabung
// keadaan tunda/selesai, menjalankan cek 7 hari, dan (bila diminta) membekukan
// "Tugas hari ini". Dipakai halaman Next To-do dan DailyTaskBuilder (popup).
//
// Butuh GmvMaxProvider (tab Iklan) & QuadrantProvider (tab Produk) di atasnya.
// Aturan to-do tetap di utils/nextTodo*.js (murni); di sini hanya pemuatan.
import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useGmvMax } from '../../contexts/GmvMaxContext'
import { useQuadrant } from '../../contexts/QuadrantContext'
import { useAuth } from '../../contexts/AuthContext'
import { buildRecommendations } from '../../utils/gmvmaxRecommendations'
import { loadCampaignSettingsHistory, latestPerCampaign } from '../../data/gmvmaxCampaignSettings'
import { loadLatestSparkAuth } from '../../data/gmvmaxSparkAuth'
import { loadCreativeExcludeState, APPROVAL_EVENT } from '../../data/gmvmaxApprovals'
import { listCampaigns } from '../../data/campaigns'
import { listProducts } from '../../data/calcProducts'
import { loadStore } from '../../data/storeDataset'
import { getProfile } from '../../data/identity'
import { getSeenAt } from '../../utils/campaignActivity'
import { getCurrentWorkspaceId } from '../../utils/workspace'
import {
  loadTodoStates, actOnTodo, loadMyAccess, loadPikatOpen, loadMyDaily, saveMyDaily,
  loadPendingChecks, saveCheck, videoRevenueWindows, emitTodoChanged, TODO_EVENT,
} from '../../data/nextTodo'
import {
  iklanTodos, campaignTodos, produkTodos, applyStates, sortTodos, actionLogEntry, entityOf,
} from '../../utils/nextTodo'
import { pickDaily, snapshotOf, jendelaBuka, wibNow } from '../../utils/nextTodoDaily'
import { nilaiCek, cekJenis, jendelaCek, catatanCek, hariWib, logPerluDicek } from '../../utils/nextTodoCheck'

const monthEnd = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) }

export function useTodoEngine({ buildDaily = false } = {}) {
  const gmv = useGmvMax()
  const quad = useQuadrant()
  const { user } = useAuth()
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick(t => t + 1), [])

  // ── Bahan Iklan yang tak ada di context (sama dengan InsightPage) ─────────
  const [settings, setSettings] = useState(null)
  const [sparkAuth, setSparkAuth] = useState([])
  const [excludes, setExcludes] = useState(null)
  const [pikatOpen, setPikatOpen] = useState([])
  const [settingsErr, setSettingsErr] = useState(false)
  useEffect(() => {
    let alive = true
    loadCampaignSettingsHistory({ days: 30 })
      .then(rows => { if (alive) { setSettings(latestPerCampaign(rows)); setSettingsErr(false) } })
      .catch(() => { if (alive) { setSettings([]); setSettingsErr(true) } })
    loadLatestSparkAuth().then(r => { if (alive) setSparkAuth(r) }).catch(() => {})
    loadPikatOpen().then(r => { if (alive) setPikatOpen(r) }).catch(() => {})   // tabel 0064 belum ada → kosong
    return () => { alive = false }
  }, [tick])
  const muatExcludes = useCallback(() => { loadCreativeExcludeState().then(setExcludes).catch(() => {}) }, [])
  useEffect(() => {
    muatExcludes()
    window.addEventListener(APPROVAL_EVENT, muatExcludes)
    return () => window.removeEventListener(APPROVAL_EVENT, muatExcludes)
  }, [muatExcludes, tick])

  // ── Bahan Campaign & Produk ───────────────────────────────────────────────
  const [campaigns, setCampaigns] = useState(null)
  const [products, setProducts] = useState(null)
  const [campErr, setCampErr] = useState(false)
  useEffect(() => {
    let alive = true
    Promise.all([listCampaigns(), listProducts()])
      .then(([cs, ps]) => { if (alive) { setCampaigns(cs); setProducts(ps); setCampErr(false) } })
      .catch(() => { if (alive) { setCampaigns([]); setProducts([]); setCampErr(true) } })
    return () => { alive = false }
  }, [tick])
  // Data toko: SATU pemuatan bersama (loadStore di-cache per workspace).
  const [store, setStore] = useState(null)        // null = belum selesai
  const [storeErr, setStoreErr] = useState('')
  useEffect(() => {
    let alive = true
    loadStore({ force: tick > 0 && !!storeErr })
      .then(s => { if (alive) { setStore(s); setStoreErr('') } })
      .catch(e => { if (alive) { setStore({ files: [], lines: [] }); setStoreErr(e?.message || 'gagal dimuat') } })
    return () => { alive = false }
  }, [tick]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Peran & nama ──────────────────────────────────────────────────────────
  const [access, setAccess] = useState({ canWrite: false, isOwner: false, loaded: false })
  const [myName, setMyName] = useState('')
  useEffect(() => {
    loadMyAccess().then(a => setAccess({ ...a, loaded: true })).catch(() => setAccess(a => ({ ...a, loaded: true })))
    if (user?.id) getProfile(user.id).then(p => setMyName(p?.name || '')).catch(() => {})
  }, [user?.id])

  // ── To-do mentah (murni) ──────────────────────────────────────────────────
  const iklanRaw = useMemo(() => {
    if (!gmv.hasData) return iklanTodos({ freshness: gmv.freshness, pikatOpen })
    const groups = buildRecommendations({ videos: gmv.videos, thresholds: gmv.thresholds, settings: settings || [], sparkAuth, excludes })
    return iklanTodos({ groups, freshness: gmv.freshness, pikatOpen, videos: gmv.videos })
  }, [gmv.hasData, gmv.videos, gmv.thresholds, gmv.freshness, settings, sparkAuth, excludes, pikatOpen])
  const campaignRaw = useMemo(() => {
    if (!campaigns) return []
    const productMap = Object.fromEntries((products || []).map(p => [p.id, p]))
    return campaignTodos({ campaigns, productMap, seenAt: getSeenAt(getCurrentWorkspaceId()), selfEmail: user?.email || '' })
  }, [campaigns, products, user?.email])
  const produkRaw = useMemo(() => produkTodos({
    quadrant: { products: quad.productsWithQuadrant, benchmark: quad.derivedMeta?.benchmark || quad.effectiveSettings, periodValue: quad.periodValue || quad.effRange?.month || '' },
    trendViews: quad.trendViews || [], calcProducts: products || [], store,
  }), [quad.productsWithQuadrant, quad.derivedMeta, quad.effectiveSettings, quad.periodValue, quad.effRange, quad.trendViews, products, store])

  const ready = {
    iklan: !gmv.loading && !gmv.creativesLoading && !gmv.loadFailed && settings !== null,
    campaign: campaigns !== null,
    produk: products !== null && store !== null,
  }

  // ── Keadaan tersimpan (todo_states) ───────────────────────────────────────
  const [states, setStates] = useState(new Map())
  const [statesLoaded, setStatesLoaded] = useState(false)
  const [stateErr, setStateErr] = useState('')
  const allKeys = useMemo(() => [...iklanRaw, ...campaignRaw, ...produkRaw].map(t => t.key).sort().join('\n'), [iklanRaw, campaignRaw, produkRaw])
  const [stateTick, setStateTick] = useState(0)
  useEffect(() => {
    const onChanged = () => setStateTick(t => t + 1)
    window.addEventListener(TODO_EVENT, onChanged)
    return () => window.removeEventListener(TODO_EVENT, onChanged)
  }, [])
  useEffect(() => {
    if (!allKeys) return
    let alive = true
    loadTodoStates(allKeys.split('\n'))
      .then(rows => { if (alive) { setStates(new Map(rows.map(r => [r.todo_key, r]))); setStateErr(''); setStatesLoaded(true) } })
      .catch(e => { if (alive) { setStateErr(e.message || 'Gagal memuat keadaan to-do.'); setStatesLoaded(true) } })
    return () => { alive = false }
  }, [allKeys, tick, stateTick])

  const lists = useMemo(() => {
    const st = [...states.values()]
    return {
      iklan: sortTodos(applyStates(iklanRaw, st)),
      campaign: sortTodos(applyStates(campaignRaw, st)),
      produk: sortTodos(applyStates(produkRaw, st)),
    }
  }, [iklanRaw, campaignRaw, produkRaw, states])

  // ── Aksi ──────────────────────────────────────────────────────────────────
  const act = useCallback(async (todo, action, detail) => {
    const res = await actOnTodo(todo, action, detail, myName)
    setStates(prev => new Map(prev).set(todo.key, res.state))
    let warn = ''
    if (action === 'resolve') {
      const entry = actionLogEntry(todo, detail)
      if (entry) {
        try { await gmv.logAction(entry) } catch { warn = 'To-do selesai, tapi belum tercatat di Log Optimasi.' }
      }
    }
    emitTodoChanged()
    return { result: res.result, warn }
  }, [gmv, myName])

  const allReady = ready.iklan && ready.campaign && ready.produk && statesLoaded && access.loaded

  // ── Cek 7 hari: sekali per pemuatan, hanya bila boleh menulis ─────────────
  const checked = useRef(false)
  useEffect(() => {
    if (!allReady || !access.canWrite || checked.current) return
    checked.current = true
    const now = Date.now()
    const today = wibNow(now).date
    const masihAda = new Set([...iklanRaw, ...campaignRaw, ...produkRaw].map(t => entityOf(t.key)))
    const lines = store?.lines || []
    const storeSampai = lines.length ? hariWib(lines.reduce((m, l) => Math.max(m, new Date(l.t).getTime()), 0)) : null
    const quadMonth = (quad.availableMonths || []).at(-1)
    const quadSampai = quadMonth ? [monthEnd(quadMonth), today].sort()[0] : null
    const sampaiOf = (key) => {
      const [tab, kind] = key.split(':')
      // Sumber yang GAGAL dimuat tak boleh dibaca "masalahnya hilang" → menunggu.
      if (tab === 'iklan') return kind === 'stale' ? today : (kind === 'idle' && settingsErr) ? null : gmv.freshness?.date || null
      if (tab === 'campaign') return campErr ? null : today
      if (kind === 'batal') return storeSampai
      if (kind === 'q3' || kind === 'turun') return quadSampai
      return campErr ? null : today   // produk Kalkulator: data hidup (dimuat bersama campaign)
    }
    ;(async () => {
      let pending
      try { pending = await loadPendingChecks(now) } catch { return }   // 0071 belum dijalankan
      let reopened = false
      // Sama dengan Rekap: hanya hasil "dikerjakan"/"diteruskan" yang dibuktikan.
      for (const lg of logPerluDicek(pending)) {
        const base = { todoKey: lg.todo_key, selesai: lg.created_at, now, dataSampai: sampaiOf(lg.todo_key) }
        let r
        if (cekJenis(lg.todo_key) === 'naik') {
          const videoId = lg.todo_key.split(':')[2]
          let w = { before: null, after: null }
          try { w = await videoRevenueWindows(videoId, jendelaCek(lg.created_at)) } catch { /* biarkan menunggu */ }
          r = nilaiCek({ ...base, ...w })
        } else {
          const [, kind] = lg.todo_key.split(':')
          r = nilaiCek({ ...base, masih: kind === 'stale' ? !!gmv.freshness?.stale : masihAda.has(entityOf(lg.todo_key)) })
        }
        if (!r) continue
        try {
          await saveCheck(lg.id, r.hasil, { before: r.before ?? null, after: r.after ?? null, note: catatanCek(lg.todo_key, lg.user_name, lg.created_at) })
          if (r.hasil === 'belum') reopened = true
        } catch { /* coba lagi pemuatan berikutnya */ }
      }
      if (reopened) emitTodoChanged()
    })()
  }, [allReady]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Bekukan "Tugas hari ini" ──────────────────────────────────────────────
  const [dailySaved, setDailySaved] = useState(false)
  const dailyTried = useRef(false)
  useEffect(() => {
    if (!buildDaily || !allReady || dailyTried.current) return
    dailyTried.current = true
    const boleh = access.canWrite && !!user?.id && jendelaBuka()
    const day = wibNow().date
    ;(async () => {
      if (!boleh) { setDailySaved(true); return }
      try {
        const have = await loadMyDaily(day, user.id)
        if (have == null) {
          const all = [...lists.iklan, ...lists.campaign, ...lists.produk]
          const tasks = pickDaily(all, { isOwner: access.isOwner }).map(snapshotOf)
          // Daftar kosong pun disimpan: hari itu tercatat "dibuka" di Rekap dan tak disusun ulang.
          await saveMyDaily(day, tasks); emitTodoChanged()
        }
      } catch { /* 0071 belum dijalankan — popup diam */ }
      setDailySaved(true)
    })()
  }, [buildDaily, allReady]) // eslint-disable-line react-hooks/exhaustive-deps

  return {
    gmv, quad, lists, ready, access, act, reload, stateErr, campErr, storeErr, dailySaved,
  }
}
