'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import {
  Clock,
  LogIn,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertCircle,
  Sun,
  Moon,
  Sparkles,
  X,
  ShieldCheck,
  Users,
  Calendar,
  MapPin,
  WifiOff,
  RotateCcw,
  CloudUpload,
} from 'lucide-react'

interface KioskGuard {
  id: string
  fullName: string
  badgeId: string
  designation: string | null
  photoUrl: string | null
  shiftType: string
  dutyPointName: string | null
  offDuty: boolean
  excused: boolean
  excuseReason: string | null
  inTime: string | null
  status: string | null
  minutesLate: number
}

interface KioskData {
  shift: { id: string; name: string; startTime: string; endTime: string; graceMinutes: number }
  shiftDate: string
  serverTime: string
  guards: KioskGuard[]
}

interface QueuedPunch {
  guardId: string
  guardName: string
  shiftId: string
  queuedAt: string
}

interface ToastState {
  ok: boolean
  msg: string
  undo?: { guardId: string; guardName: string; shiftId: string }
}

const CACHE_KEY = 'guardtrack_kiosk_cache_v1'
const QUEUE_KEY = 'guardtrack_kiosk_queue_v1'

function fmtTime(iso: string | null) {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

function fmtLate(mins: number) {
  if (mins < 60) return `${mins}m late`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m > 0 ? `${h}h ${m}m late` : `${h}h late`
}

function getInitials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

export default function CheckInPage() {
  const [data, setData] = useState<KioskData | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [shiftFilter, setShiftFilter] = useState<string>('') // '' = auto
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'IN'>('ALL')
  const [query, setQuery] = useState('')
  const [now, setNow] = useState(new Date())
  const [selected, setSelected] = useState<KioskGuard | null>(null)
  const [punching, setPunching] = useState(false)
  const [undoing, setUndoing] = useState(false)
  const [toast, setToast] = useState<ToastState | null>(null)
  const [isOnline, setIsOnline] = useState(true)
  const [offlineQueue, setOfflineQueue] = useState<QueuedPunch[]>([])
  const [syncingQueue, setSyncingQueue] = useState(false)

  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true)
    try {
      const rawQueue = localStorage.getItem(QUEUE_KEY)
      if (rawQueue) {
        const parsed = JSON.parse(rawQueue)
        if (Array.isArray(parsed)) setOfflineQueue(parsed)
      }
      const rawCache = localStorage.getItem(CACHE_KEY)
      if (rawCache) {
        const cached = JSON.parse(rawCache)
        if (cached?.guards) setData(cached)
      }
    } catch {
      // Ignore storage errors
    }
    const onOnline = () => setIsOnline(true)
    const onOffline = () => setIsOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  const persistQueue = useCallback((next: QueuedPunch[]) => {
    setOfflineQueue(next)
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(next))
    } catch {
      // Ignore storage errors
    }
  }, [])

  const load = useCallback(async (shift?: string, isSilent = false) => {
    if (isSilent) setRefreshing(true)
    try {
      const url = shift ? `/api/check-in?shift=${shift}` : '/api/check-in'
      const res = await fetch(url, { cache: 'no-store' })
      if (!res.ok) throw new Error('Failed to load roster')
      const json: KioskData = await res.json()
      setData(json)
      setError('')
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(json))
      } catch {
        // Ignore storage errors
      }
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Failed to load'
      setError(message)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  const flushQueue = useCallback(async () => {
    if (syncingQueue || offlineQueue.length === 0 || !isOnline) return
    setSyncingQueue(true)
    const remaining: QueuedPunch[] = []
    let syncedCount = 0

    for (const item of offlineQueue) {
      try {
        const res = await fetch('/api/check-in', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            guardId: item.guardId,
            action: 'IN',
            shiftId: item.shiftId,
            queuedAt: item.queuedAt,
          }),
        })
        if (res.ok) {
          syncedCount++
        } else if (res.status >= 500) {
          remaining.push(item)
        }
      } catch {
        remaining.push(item)
      }
    }

    persistQueue(remaining)
    setSyncingQueue(false)
    if (syncedCount > 0) {
      setToast({ ok: true, msg: `Synced ${syncedCount} offline check-in${syncedCount !== 1 ? 's' : ''}` })
      await load(shiftFilter || undefined, true)
    }
  }, [syncingQueue, offlineQueue, isOnline, persistQueue, load, shiftFilter])

  useEffect(() => {
    if (isOnline && offlineQueue.length > 0) {
      flushQueue()
    }
  }, [isOnline, offlineQueue.length, flushQueue])

  useEffect(() => {
    load(shiftFilter || undefined)
    const t = setInterval(() => load(shiftFilter || undefined, true), 60000)
    return () => clearInterval(t)
  }, [load, shiftFilter])

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    if (!toast) return
    const ms = toast.undo ? 10000 : 4000
    const t = setTimeout(() => setToast(null), ms)
    return () => clearTimeout(t)
  }, [toast])

  const mergedGuards = useMemo(() => {
    if (!data) return []
    const queuedMap = new Map(offlineQueue.map((q) => [q.guardId, q]))
    return data.guards.map((g) => {
      const q = queuedMap.get(g.id)
      if (q && !g.inTime) {
        return { ...g, inTime: q.queuedAt, status: 'QUEUED' }
      }
      return g
    })
  }, [data, offlineQueue])

  const counts = useMemo(() => {
    const activeRoster = mergedGuards.filter((x) => !x.offDuty && !x.excused)
    const inCount = activeRoster.filter((x) => x.inTime).length
    const pendingCount = activeRoster.length - inCount
    const pct = activeRoster.length > 0 ? Math.round((inCount / activeRoster.length) * 100) : 0
    return { total: activeRoster.length, in: inCount, pending: pendingCount, pct }
  }, [mergedGuards])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = mergedGuards.filter((g) => {
      const matchesQuery =
        !q ||
        g.fullName.toLowerCase().includes(q) ||
        g.badgeId.toLowerCase().includes(q) ||
        (g.designation && g.designation.toLowerCase().includes(q)) ||
        (g.dutyPointName && g.dutyPointName.toLowerCase().includes(q))

      const isIn = !!g.inTime
      const isUnavailable = g.offDuty || g.excused
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'PENDING' && !isIn && !isUnavailable) ||
        (statusFilter === 'IN' && isIn)

      return matchesQuery && matchesStatus
    })

    return [...list].sort((a, b) => {
      const rank = (x: KioskGuard) => (x.offDuty || x.excused ? 2 : x.inTime ? 1 : 0)
      const diff = rank(a) - rank(b)
      if (diff !== 0) return diff
      return a.fullName.localeCompare(b.fullName)
    })
  }, [mergedGuards, query, statusFilter])

  async function punch() {
    if (!selected || punching) return
    setPunching(true)
    const targetShiftId = data?.shift.id || ''
    const guardSnapshot = selected
    const tapIso = new Date().toISOString()

    const queueOffline = () => {
      const next = [
        ...offlineQueue.filter((q) => q.guardId !== guardSnapshot.id),
        {
          guardId: guardSnapshot.id,
          guardName: guardSnapshot.fullName,
          shiftId: targetShiftId,
          queuedAt: tapIso,
        },
      ]
      persistQueue(next)
      setToast({
        ok: true,
        msg: `Saved offline — ${guardSnapshot.fullName} will sync when online`,
        undo: { guardId: guardSnapshot.id, guardName: guardSnapshot.fullName, shiftId: targetShiftId },
      })
    }

    if (!isOnline) {
      queueOffline()
      setPunching(false)
      setSelected(null)
      return
    }

    try {
      const res = await fetch('/api/check-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guardId: guardSnapshot.id, action: 'IN', shiftId: targetShiftId }),
      })
      const json = await res.json()
      if (!res.ok) {
        setToast({ ok: false, msg: json.error || 'Punch failed' })
      } else if (json.already) {
        setToast({ ok: false, msg: `${guardSnapshot.fullName} already checked in for this shift` })
      } else {
        setToast({
          ok: true,
          msg: `Checked in — ${guardSnapshot.fullName} at ${fmtTime(tapIso)}`,
          undo: { guardId: guardSnapshot.id, guardName: guardSnapshot.fullName, shiftId: targetShiftId },
        })
        await load(shiftFilter || undefined, true)
      }
    } catch {
      queueOffline()
    } finally {
      setPunching(false)
      setSelected(null)
    }
  }

  async function handleUndo() {
    if (!toast?.undo || undoing) return
    const { guardId, guardName, shiftId } = toast.undo

    if (offlineQueue.some((q) => q.guardId === guardId)) {
      persistQueue(offlineQueue.filter((q) => q.guardId !== guardId))
      setToast({ ok: true, msg: `Undid offline check-in for ${guardName}` })
      return
    }

    setUndoing(true)
    try {
      const res = await fetch('/api/check-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guardId, action: 'UNDO', shiftId }),
      })
      const json = await res.json()
      if (!res.ok) {
        setToast({ ok: false, msg: json.error || 'Could not undo check-in' })
      } else {
        setToast({ ok: true, msg: `Undid check-in for ${guardName}` })
        await load(shiftFilter || undefined, true)
      }
    } catch {
      setToast({ ok: false, msg: 'Network error — could not undo' })
    } finally {
      setUndoing(false)
    }
  }

  const timeStr = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const dateStr = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const shortDateStr = now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  const shiftDateLabel = data?.shiftDate
    ? new Date(`${data.shiftDate}T00:00:00`).toLocaleDateString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : shortDateStr
  const isDayShift = data?.shift.name.toLowerCase().includes('day') ?? true

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans">
      <header className="sticky top-0 z-30 backdrop-blur-xl bg-white/85 dark:bg-slate-900/85 border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="h-1 flex">
          <div className="flex-1 bg-[#0b2d64]" />
          <div className="flex-1 bg-[#e5a823]" />
          <div className="flex-1 bg-[#cc1f2e]" />
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shadow-xs flex items-center justify-center p-1.5 shrink-0">
              <img src="/pcc.png" alt="PCC" className="w-full h-full object-contain" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
                  Guard Check-In Kiosk
                </h1>
                {isOnline ? (
                  <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Live
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60">
                    <WifiOff className="w-3 h-3" />
                    Offline
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Pentecost Convention Centre · Gate Attendance
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div
              suppressHydrationWarning
              className="text-lg sm:text-2xl font-mono font-bold text-slate-900 dark:text-white tabular-nums tracking-tight"
            >
              {timeStr}
            </div>
            <div suppressHydrationWarning className="text-[11px] text-slate-500 dark:text-slate-400">
              <span className="sm:hidden">{shortDateStr}</span>
              <span className="hidden sm:inline">{dateStr}</span>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-5 flex-1 space-y-5">
        <div className="rounded-2xl bg-white dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 shadow-xs p-4 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search guard name, badge, or duty post…"
                  className="w-full h-10 pl-10 pr-9 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/60 text-slate-900 dark:text-white text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 transition-all"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    title="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/60 dark:border-slate-700/60 shrink-0">
                {[
                  { v: '', label: 'Auto', Icon: Sparkles },
                  { v: 'day-shift', label: 'Day', Icon: Sun },
                  { v: 'night-shift', label: 'Night', Icon: Moon },
                ].map(({ v, label, Icon }) => {
                  const active = shiftFilter === v
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setShiftFilter(v)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
              {offlineQueue.length > 0 && (
                <button
                  type="button"
                  onClick={flushQueue}
                  disabled={!isOnline || syncingQueue}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-200 text-xs font-semibold hover:bg-amber-100 transition-colors disabled:opacity-60 cursor-pointer"
                  title={isOnline ? 'Sync queued offline check-ins now' : 'Waiting for internet connection'}
                >
                  <CloudUpload className={`w-3.5 h-3.5 ${syncingQueue ? 'animate-bounce' : ''}`} />
                  <span>Sync ({offlineQueue.length})</span>
                </button>
              )}

              <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/60 dark:border-slate-700/60">
                {[
                  { key: 'ALL' as const, label: `All (${mergedGuards.length})` },
                  { key: 'PENDING' as const, label: `Pending (${counts.pending})` },
                  { key: 'IN' as const, label: `Checked In (${counts.in})` },
                ].map((tab) => {
                  const active = statusFilter === tab.key
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setStatusFilter(tab.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        active
                          ? tab.key === 'IN'
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : tab.key === 'PENDING'
                            ? 'bg-amber-500 text-white shadow-xs'
                            : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  )
                })}
              </div>

              <button
                type="button"
                onClick={() => load(shiftFilter || undefined, true)}
                className="w-9 h-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0"
                title="Refresh roster"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing || loading ? 'animate-spin text-emerald-600' : ''}`} />
              </button>
            </div>
          </div>

          {data && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-semibold text-slate-800 dark:text-slate-200">
                  <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  {shiftDateLabel}
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-semibold text-slate-800 dark:text-slate-200">
                  {isDayShift ? (
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                  ) : (
                    <Moon className="w-3.5 h-3.5 text-indigo-400" />
                  )}
                  {data.shift.name} Shift
                </span>
                <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 font-mono">
                  <Clock className="w-3.5 h-3.5" />
                  {data.shift.startTime} – {data.shift.endTime}
                </span>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span className="text-slate-500 dark:text-slate-400">
                  Grace: {data.shift.graceMinutes}m
                </span>
              </div>

              <div className="flex items-center gap-3 sm:min-w-[240px]">
                <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
                    style={{ width: `${counts.pct}%` }}
                  />
                </div>
                <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                  {counts.in}/{counts.total} ({counts.pct}%)
                </span>
              </div>
            </div>
          )}
        </div>

        {error && !isOnline && (
          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200 text-xs font-medium flex items-center gap-2.5">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>Offline mode — showing last cached roster. Check-ins will be queued and synced automatically when online.</span>
          </div>
        )}
        {error && isOnline && (
          <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-sm flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading && !data ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {Array.from({ length: 10 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[3/4] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 animate-pulse"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 py-20 text-center space-y-2.5">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center">
              <Users className="w-6 h-6" />
            </div>
            <p className="text-base font-semibold text-slate-900 dark:text-white">No guards found</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {query
                ? 'Try a different name, badge number, or duty post'
                : statusFilter !== 'ALL'
                ? 'No guards in this status category'
                : 'No active guards rostered for this shift'}
            </p>
          </div>
        ) : (
          <div
            className={`grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 transition-opacity ${
              refreshing ? 'opacity-65' : ''
            }`}
          >
            {filtered.map((g) => {
              const punchedIn = !!g.inTime
              const isQueued = g.status === 'QUEUED'
              const isLate = g.status === 'LATE'
              const isUnavailable = g.offDuty || g.excused
              const disabled = punchedIn || isUnavailable

              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => !disabled && setSelected(g)}
                  disabled={disabled}
                  className={`group relative aspect-[3/4] rounded-2xl overflow-hidden border text-left transition-all duration-200 ${
                    disabled
                      ? 'border-slate-200/80 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 cursor-default'
                      : 'border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:border-emerald-500 hover:ring-2 hover:ring-emerald-500/25 hover:shadow-xl hover:-translate-y-1 cursor-pointer active:scale-[0.98]'
                  }`}
                >
                  {g.photoUrl ? (
                    <Image
                      src={g.photoUrl}
                      alt={g.fullName}
                      fill
                      sizes="(max-width: 640px) 50vw, 25vw"
                      className={`object-cover object-top transition-transform duration-300 ${
                        disabled ? 'grayscale-[45%] opacity-60' : 'group-hover:scale-105'
                      }`}
                    />
                  ) : (
                    <div
                      className={`absolute inset-0 bg-gradient-to-br from-slate-200 via-slate-300 to-slate-400 dark:from-slate-800 dark:via-slate-800 dark:to-slate-700 flex items-center justify-center ${
                        disabled ? 'opacity-60' : ''
                      }`}
                    >
                      <span className="text-4xl font-bold text-slate-600/70 dark:text-slate-300/70 tracking-wider">
                        {getInitials(g.fullName)}
                      </span>
                    </div>
                  )}

                  <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-1.5">
                    {punchedIn ? (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-white text-[10px] font-bold shadow-sm backdrop-blur-md ${
                          isQueued
                            ? 'bg-blue-600/90'
                            : isLate
                            ? 'bg-amber-600/90'
                            : 'bg-emerald-600/90'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>{isQueued ? `QUEUED ${fmtTime(g.inTime)}` : `IN ${fmtTime(g.inTime)}`}</span>
                      </span>
                    ) : g.excused ? (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-violet-600/90 backdrop-blur-md text-white text-[10px] font-bold">
                        Excused
                      </span>
                    ) : g.offDuty ? (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-700/90 backdrop-blur-md text-white text-[10px] font-bold">
                        Off Duty
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-950/60 backdrop-blur-md text-white/95 text-[10px] font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                        Pending
                      </span>
                    )}

                    {g.shiftType === 'BOTH' && (
                      <span className="px-1.5 py-0.5 rounded-md bg-blue-600/90 backdrop-blur-md text-white text-[9px] font-bold shadow-xs">
                        BOTH
                      </span>
                    )}
                  </div>

                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/95 via-slate-950/80 to-transparent pt-12 pb-3 px-3">
                    <p className="text-white font-semibold text-sm leading-snug truncate">
                      {g.fullName}
                    </p>
                    {g.dutyPointName && !g.offDuty && (
                      <p className="text-emerald-300/90 text-[11px] font-medium flex items-center gap-1 truncate mt-0.5">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{g.dutyPointName}</span>
                      </p>
                    )}
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <span className="text-white/75 text-[11px] font-mono truncate">
                        {g.badgeId}
                      </span>
                      {punchedIn && isLate ? (
                        <span className="text-amber-300 text-[10px] font-semibold shrink-0">
                          {fmtLate(g.minutesLate)}
                        </span>
                      ) : !disabled ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300 opacity-90 group-hover:opacity-100 shrink-0">
                          <LogIn className="w-3 h-3" />
                          Tap
                        </span>
                      ) : null}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </main>

      {selected && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => !punching && setSelected(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl overflow-hidden w-full max-w-sm shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-400" />
            <div className="p-6 flex flex-col items-center text-center">
              {selected.photoUrl ? (
                <span className="relative block w-24 h-24">
                  <Image
                    src={selected.photoUrl}
                    alt={selected.fullName}
                    fill
                    sizes="96px"
                    className="rounded-full object-cover object-top ring-4 ring-emerald-500/20 border-2 border-white dark:border-slate-800 shadow-md"
                  />
                </span>
              ) : (
                <div className="w-24 h-24 rounded-full bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-700 ring-4 ring-emerald-500/20 flex items-center justify-center text-2xl font-bold text-slate-600 dark:text-slate-300 shadow-md">
                  {getInitials(selected.fullName)}
                </div>
              )}

              <h2 className="mt-4 text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                {selected.fullName}
              </h2>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
                <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {selected.badgeId}
                </span>
                {selected.designation && (
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300">
                    ★ {selected.designation}
                  </span>
                )}
              </div>

              <div className="mt-4 w-full rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Check In · {data?.shift.name} Shift</span>
                </div>
                {selected.dutyPointName && (
                  <div className="flex items-center justify-center gap-1 text-emerald-700 dark:text-emerald-300 font-medium">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Post: {selected.dutyPointName}</span>
                  </div>
                )}
                <p suppressHydrationWarning className="text-slate-500 dark:text-slate-400 font-mono">
                  {dateStr} · {timeStr}
                </p>
              </div>

              <div className="mt-5 flex gap-2.5 w-full">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  disabled={punching}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 font-semibold text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={punch}
                  disabled={punching}
                  className="flex-1 py-2.5 rounded-xl font-bold text-sm text-white bg-emerald-600 hover:bg-emerald-700 shadow-sm flex items-center justify-center gap-2 disabled:opacity-50 transition-all cursor-pointer"
                >
                  {punching ? <RefreshCw className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                  <span>Confirm In</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-3 rounded-2xl shadow-2xl backdrop-blur-md flex items-center gap-3 text-sm font-semibold text-white border max-w-[92vw] ${
            toast.ok
              ? 'bg-emerald-600/95 border-emerald-400/40'
              : 'bg-rose-600/95 border-rose-400/40'
          }`}
        >
          {toast.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span className="truncate">{toast.msg}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoing}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-white text-xs font-bold transition-colors shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className={`w-3 h-3 ${undoing ? 'animate-spin' : ''}`} />
              <span>Undo</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}
