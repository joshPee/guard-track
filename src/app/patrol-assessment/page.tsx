'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { signOut } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import {
  ClipboardCheck,
  MapPin,
  Shield,
  Clock,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Send,
  Star,
  RefreshCw,
  User,
  Lock,
  LogOut,
  Search,
  Printer,
  CloudOff,
  Wifi,
  QrCode,
  X,
} from 'lucide-react'
import Link from 'next/link'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import {
  ASSESSMENT_CRITERIA,
  RATING_LABELS,
  ratingToPoints,
  attendanceScoreForStatus,
  computeAssessmentScore,
  computeDailyTotal,
} from '@/lib/performance'
import { format } from 'date-fns'

interface Shift {
  id: string
  name: string
  startTime: string
  endTime: string
}

interface PatrolPost {
  assignmentId: string
  guard: {
    id: string
    fullName: string
    badgeId: string
    photoUrl: string | null
    designation: string | null
    status: string
  }
  dutyPoint: { id: string; name: string; zone?: { name: string } | null }
  shift: { id: string; name: string; startTime: string; endTime: string }
  attendance: { status: string; signInTime: string | null } | null
  assessmentCount: number
  assessed: boolean
  todayScores: { score: number; by: string }[]
  recentScores: { score: number; date: string }[]
}

interface PendingSubmission {
  id: string
  date: string
  shiftId: string
  dutyPointId: string
  guardId: string
  guardName: string
  assessedByName: string
  scores: Record<string, number>
  comments: string | null
  queuedAt: number
}

const QUEUE_KEY = 'patrol-assessments-queue'
const DRAFT_PREFIX = 'patrol-draft-'

function todayStr() {
  return format(new Date(), 'yyyy-MM-dd')
}

function buzz(pattern: number | number[] = 15) {
  try {
    navigator.vibrate?.(pattern)
  } catch {}
}

// Pick the shift whose window contains "now"; falls back to first shift.
function pickCurrentShift(shifts: Shift[]): string {
  const now = new Date()
  const mins = now.getHours() * 60 + now.getMinutes()
  const toMin = (t: string) => {
    const [h, m] = t.split(':').map(Number)
    return h * 60 + m
  }
  for (const s of shifts) {
    const start = toMin(s.startTime)
    const end = toMin(s.endTime)
    if (start <= end ? mins >= start && mins <= end : mins >= start || mins <= end) return s.id
  }
  return shifts[0]?.id || ''
}

const ATTENDANCE_STYLES: Record<string, string> = {
  PRESENT: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  LATE: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  ABSENT: 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
  AWOL: 'bg-red-200 text-red-800 dark:bg-red-950/60 dark:text-red-200',
  OFF: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
  LEAVE: 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
  EXCUSED: 'bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300',
}

function attendanceBadge(status: string | null | undefined) {
  if (!status) return null
  return (
    <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold uppercase', ATTENDANCE_STYLES[status] || 'bg-slate-100 text-slate-600')}>
      {status}
    </span>
  )
}

function scoreColor(score: number) {
  if (score >= 85) return 'text-emerald-600 dark:text-emerald-400'
  if (score >= 70) return 'text-blue-600 dark:text-blue-400'
  if (score >= 55) return 'text-amber-600 dark:text-amber-400'
  return 'text-rose-600 dark:text-rose-400'
}

export default function PatrolAssessmentPage() {
  const { data: session, status: sessionStatus } = useSession()
  const router = useRouter()
  const [shifts, setShifts] = useState<Shift[]>([])
  const [shiftId, setShiftId] = useState('')
  const [date, setDate] = useState(todayStr())
  const [posts, setPosts] = useState<PatrolPost[]>([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<PatrolPost | null>(null)
  const [rosterFilter, setRosterFilter] = useState<'ALL' | 'PENDING' | 'DONE'>('ALL')
  const [guardQuery, setGuardQuery] = useState('')

  const [scores, setScores] = useState<Record<string, number>>({})
  const [comments, setComments] = useState('')
  const [officerName, setOfficerName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [dupAck, setDupAck] = useState(false)
  const [checkpointVerified, setCheckpointVerified] = useState(false)
  const [scanOpen, setScanOpen] = useState(false)
  const [scanCode, setScanCode] = useState('')
  const [scanError, setScanError] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const scanStreamRef = useRef<MediaStream | null>(null)

  // Offline queue
  const [queue, setQueue] = useState<PendingSubmission[]>([])
  const [online, setOnline] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const flushing = useRef(false)

  // Pull-to-refresh
  const [pull, setPull] = useState(0)
  const pullStartY = useRef<number | null>(null)

  const authenticated = sessionStatus === 'authenticated'

  // Redirect unauthenticated visitors to the patrol sign-in page. The page
  // itself is public (middleware whitelist) — all data APIs still require a
  // session, so nothing sensitive is exposed.
  useEffect(() => {
    if (sessionStatus === 'unauthenticated') {
      router.replace('/patrol-login')
    }
  }, [sessionStatus, router])

  useEffect(() => {
    if (session?.user?.name) setOfficerName(session.user.name)
  }, [session?.user?.name])

  // ── Offline queue helpers ────────────────────────────────────────────────
  const readQueue = useCallback((): PendingSubmission[] => {
    try {
      const raw = localStorage.getItem(QUEUE_KEY)
      const parsed = raw ? JSON.parse(raw) : []
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }, [])

  const writeQueue = useCallback(
    (q: PendingSubmission[]) => {
      try {
        localStorage.setItem(QUEUE_KEY, JSON.stringify(q))
      } catch {}
      setQueue(q)
    },
    []
  )

  const enqueue = useCallback(
    (item: Omit<PendingSubmission, 'id' | 'queuedAt'>) => {
      const q = readQueue()
      q.push({ ...item, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, queuedAt: Date.now() })
      writeQueue(q)
    },
    [readQueue, writeQueue]
  )

  const postAssessment = useCallback(
    async (payload: {
      date: string; shiftId: string; dutyPointId: string; guardId: string
      assessedByName: string; scores: Record<string, number>; comments: string | null
    }) => {
      const res = await fetch('/api/patrol/assessments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json().catch(() => ({}))
      return { res, data }
    },
    []
  )

  const flushQueue = useCallback(async () => {
    if (flushing.current || !navigator.onLine) return
    const pending = readQueue()
    if (pending.length === 0) return
    flushing.current = true
    setSyncing(true)
    const remaining: PendingSubmission[] = []
    let sent = 0
    for (const item of pending) {
      try {
        const { res, data } = await postAssessment({
          date: item.date,
          shiftId: item.shiftId,
          dutyPointId: item.dutyPointId,
          guardId: item.guardId,
          assessedByName: item.assessedByName,
          scores: item.scores,
          comments: item.comments,
        })
        if (res.ok) {
          sent++
          continue
        }
        if (res.status === 401) {
          remaining.push(item, ...pending.slice(pending.indexOf(item) + 1))
          break
        }
        if (res.status >= 500) {
          remaining.push(item)
          continue
        }
        // 4xx — permanent failure, drop it but tell the officer
        toast.error(`Queued assessment for ${item.guardName} rejected: ${data.error || 'invalid'}`, 'Sync issue')
      } catch {
        remaining.push(item, ...pending.slice(pending.indexOf(item) + 1))
        break
      }
    }
    writeQueue(remaining)
    flushing.current = false
    setSyncing(false)
    if (sent > 0) {
      buzz([40, 40, 40])
      toast.success(`${sent} queued assessment${sent > 1 ? 's' : ''} synced`, 'Sync complete')
      loadRosterRef.current?.()
    }
  }, [readQueue, writeQueue, postAssessment])

  // Load queue + online listeners
  useEffect(() => {
    setQueue(readQueue())
    setOnline(navigator.onLine)
    const onOnline = () => {
      setOnline(true)
      flushQueue()
    }
    const onOffline = () => setOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [readQueue, flushQueue])

  // Auto-flush shortly after mount (covers app reopen with pending items)
  useEffect(() => {
    if (authenticated && queue.length > 0) {
      const t = setTimeout(flushQueue, 1500)
      return () => clearTimeout(t)
    }
  }, [authenticated, queue.length, flushQueue])

  // Officers scoped to a shift (User.shiftScope) only see their own shift —
  // same rule supervisors have in /directory.
  const scope = session?.user?.shiftScope as string | null | undefined
  const allowedShifts = useMemo(() => {
    if (scope !== 'DAY' && scope !== 'NIGHT') return shifts
    const needle = scope.toLowerCase()
    return shifts.filter((s) => s.name.toLowerCase().includes(needle))
  }, [shifts, scope])

  useEffect(() => {
    if (!authenticated) return
    fetch('/api/shifts')
      .then((r) => (r.ok ? r.json() : []))
      .then((data: Shift[]) => {
        const list = Array.isArray(data) ? data : []
        setShifts(list)
        const scoped = scope === 'DAY' || scope === 'NIGHT'
          ? list.filter((s) => s.name.toLowerCase().includes(scope.toLowerCase()))
          : list
        const pool = scoped.length > 0 ? scoped : list
        if (pool.length > 0) setShiftId(pickCurrentShift(pool))
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [authenticated, scope])

  const loadRoster = useCallback(async () => {
    if (!shiftId || !date) return
    setLoading(true)
    try {
      const res = await fetch(`/api/patrol/roster?date=${date}&shiftId=${shiftId}`, { cache: 'no-store' })
      if (res.status === 401) {
        router.replace('/patrol-login')
        return
      }
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || 'Failed to load patrol roster')
        setPosts([])
        return
      }
      setPosts(Array.isArray(data.posts) ? data.posts : [])
    } catch {
      toast.error('Failed to load patrol roster')
    } finally {
      setLoading(false)
    }
  }, [shiftId, date, router])

  const loadRosterRef = useRef(loadRoster)
  loadRosterRef.current = loadRoster

  useEffect(() => {
    if (authenticated) loadRoster()
  }, [authenticated, loadRoster])

  const assessedCount = posts.filter((p) => p.assessed).length
  const progressPct = posts.length ? Math.round((assessedCount / posts.length) * 100) : 0

  const filteredPosts = useMemo(() => {
    const q = guardQuery.trim().toLowerCase()
    return posts.filter((p) => {
      if (rosterFilter === 'PENDING' && p.assessed) return false
      if (rosterFilter === 'DONE' && !p.assessed) return false
      if (q && !p.guard.fullName.toLowerCase().includes(q) && !p.guard.badgeId.toLowerCase().includes(q) && !p.dutyPoint.name.toLowerCase().includes(q)) return false
      return true
    })
  }, [posts, rosterFilter, guardQuery])

  const draftKeyFor = useCallback(
    (post: PatrolPost) => `${DRAFT_PREFIX}${post.guard.id}:${post.dutyPoint.id}:${date}:${shiftId}`,
    [date, shiftId]
  )

  const [draftPostIds, setDraftPostIds] = useState<Set<string>>(new Set())

  const refreshDrafts = useCallback(
    (list: PatrolPost[]) => {
      const next = new Set<string>()
      const now = Date.now()
      for (const p of list) {
        try {
          const raw = localStorage.getItem(draftKeyFor(p))
          if (!raw) continue
          const d = JSON.parse(raw)
          if (d && typeof d.ts === 'number' && now - d.ts < 24 * 3600 * 1000 && d.scores) {
            next.add(p.assignmentId)
          }
        } catch {}
      }
      setDraftPostIds(next)
    },
    [draftKeyFor]
  )

  useEffect(() => {
    if (!selected) refreshDrafts(posts)
  }, [posts, selected, refreshDrafts])

  const ratedCount = ASSESSMENT_CRITERIA.filter((c) => typeof scores[c.key] === 'number').length
  const allRated = ratedCount === ASSESSMENT_CRITERIA.length

  const previewScore = useMemo(() => {
    const officer = computeAssessmentScore(scores)
    const att = selected ? attendanceScoreForStatus(selected.attendance?.status) : null
    return { officer, attendance: att, total: computeDailyTotal(officer, selected?.attendance?.status ?? null) }
  }, [scores, selected])

  const selectPost = useCallback((post: PatrolPost, verified = false) => {
    setSelected(post)
    setScores({})
    setComments('')
    setSubmitted(false)
    setDupAck(false)
    setCheckpointVerified(verified)

    // Restore any saved draft for this post/date/shift (24h expiry).
    try {
      const raw = localStorage.getItem(draftKeyFor(post))
      if (raw) {
        const d = JSON.parse(raw)
        if (d && typeof d.ts === 'number' && Date.now() - d.ts < 24 * 3600 * 1000 && d.scores) {
          setScores(d.scores)
          setComments(d.comments || '')
          toast.info('Draft restored', 'Welcome back')
        }
      }
    } catch {}
  }, [draftKeyFor])

  // Auto-select post when arriving from a QR checkpoint URL (?post=<dutyPointId>)
  useEffect(() => {
    if (!posts.length || selected) return
    const param = new URLSearchParams(window.location.search).get('post')
    if (!param) return
    const match = posts.find((p) => p.dutyPoint.id === param)
    if (match) {
      selectPost(match, true)
      buzz([30, 30])
      toast.success(`Checkpoint verified: ${match.dutyPoint.name}`)
    }
  }, [posts, selected, selectPost])

  const matchAndVerifyCheckpoint = useCallback((rawValue: string) => {
    const cleaned = rawValue.trim()
    if (!cleaned) return false
    let targetId = cleaned
    try {
      if (cleaned.includes('post=')) {
        const u = new URL(cleaned, window.location.origin)
        targetId = u.searchParams.get('post') || cleaned
      }
    } catch {}
    const match = posts.find(
      (p) => p.dutyPoint.id === targetId || p.dutyPoint.name.toLowerCase() === targetId.toLowerCase()
    )
    if (!match) {
      setScanError('No assigned post on this shift matches that QR code.')
      return false
    }
    setScanOpen(false)
    setScanCode('')
    setScanError(null)
    selectPost(match, true)
    buzz([40, 30, 40])
    toast.success(`Checkpoint verified: ${match.dutyPoint.name}`)
    return true
  }, [posts, selectPost])

  useEffect(() => {
    if (!scanOpen) {
      scanStreamRef.current?.getTracks().forEach((t) => t.stop())
      scanStreamRef.current = null
      return
    }
    let cancelled = false
    let rafId = 0
    const startScanner = async () => {
      setScanError(null)
      if (!navigator.mediaDevices?.getUserMedia) {
        setScanError('Camera unavailable — enter the post code below.')
        return
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        scanStreamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play().catch(() => {})
        }
        const Detector = (window as any).BarcodeDetector
        if (!Detector) {
          setScanError('Live QR scan not supported in this browser — enter post code below.')
          return
        }
        const detector = new Detector({ formats: ['qr_code'] })
        const tick = async () => {
          if (cancelled || !videoRef.current) return
          try {
            const codes = await detector.detect(videoRef.current)
            if (codes?.length > 0 && codes[0].rawValue) {
              if (matchAndVerifyCheckpoint(codes[0].rawValue)) return
            }
          } catch {}
          rafId = requestAnimationFrame(tick)
        }
        rafId = requestAnimationFrame(tick)
      } catch {
        if (!cancelled) setScanError('Camera permission denied — enter the post code below.')
      }
    }
    startScanner()
    return () => {
      cancelled = true
      if (rafId) cancelAnimationFrame(rafId)
      scanStreamRef.current?.getTracks().forEach((t) => t.stop())
      scanStreamRef.current = null
    }
  }, [scanOpen, matchAndVerifyCheckpoint])

  // Autosave the in-progress assessment so an interruption doesn't lose work.
  useEffect(() => {
    if (!selected || submitted) return
    if (ratedCount === 0 && !comments.trim()) return
    try {
      localStorage.setItem(
        draftKeyFor(selected),
        JSON.stringify({ scores, comments, ts: Date.now() })
      )
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scores, comments, selected, submitted, ratedCount, date, shiftId])

  const clearDraft = (post: PatrolPost) => {
    try {
      localStorage.removeItem(draftKeyFor(post))
    } catch {}
  }

  const submit = async () => {
    if (!selected) return
    if (!officerName.trim()) {
      toast.error('Enter your name as the assessing officer')
      return
    }
    if (!allRated) {
      toast.error('Rate every criterion before submitting')
      return
    }

    // Second assessment for the same post/day requires an explicit confirm —
    // assessments are immutable once submitted.
    if (selected.assessmentCount > 0 && !dupAck) {
      setDupAck(true)
      buzz([30, 60, 30])
      return
    }

    setSubmitting(true)
    const cleanComments = comments.trim()
    const finalComments = checkpointVerified
      ? cleanComments
        ? `[QR Checkpoint Verified] ${cleanComments}`
        : '[QR Checkpoint Verified]'
      : cleanComments || null

    const payload = {
      date,
      shiftId,
      dutyPointId: selected.dutyPoint.id,
      guardId: selected.guard.id,
      assessedByName: officerName.trim(),
      scores,
      comments: finalComments,
    }

    try {
      const { res, data } = await postAssessment(payload)

      if (res.status === 401) {
        router.replace('/patrol-login')
        return
      }
      if (res.ok) {
        buzz([50, 40, 50])
        clearDraft(selected)
        setSubmitted(true)
        toast.success(`Assessment submitted — ${data.totalScore ?? previewScore.total}/100`, 'Well done')
        setPosts((prev) =>
          prev.map((p) =>
            p.assignmentId === selected.assignmentId
              ? { ...p, assessed: true, assessmentCount: p.assessmentCount + 1 }
              : p
          )
        )
        return
      }

      // Server rejected it — queue only retryable failures (5xx / network),
      // 4xx means the payload itself is invalid.
      if (res.status >= 500) throw new Error('server')
      toast.error(data.error || 'Submission failed')
    } catch {
      enqueue({
        ...payload,
        guardName: selected.guard.fullName,
      })
      buzz(200)
      clearDraft(selected)
      toast.success('No connection — assessment queued and will sync automatically', 'Saved offline')
      setSelected(null)
      setPosts((prev) =>
        prev.map((p) =>
          p.assignmentId === selected.assignmentId
            ? { ...p, assessed: true, assessmentCount: p.assessmentCount + 1 }
            : p
        )
      )
    } finally {
      setSubmitting(false)
    }
  }

  // ── Pull-to-refresh ──────────────────────────────────────────────────────
  const onTouchStart = (e: React.TouchEvent) => {
    if (window.scrollY > 0 || selected) return
    pullStartY.current = e.touches[0].clientY
  }
  const onTouchMove = (e: React.TouchEvent) => {
    if (pullStartY.current === null || window.scrollY > 0) return
    const dy = e.touches[0].clientY - pullStartY.current
    if (dy > 0) setPull(Math.min(dy, 110))
  }
  const onTouchEnd = () => {
    if (pull > 70 && !loading) {
      loadRoster()
    }
    pullStartY.current = null
    setPull(0)
  }

  // ── Session gate ──────────────────────────────────────────────────────────
  if (sessionStatus === 'loading' || sessionStatus === 'unauthenticated') {
    return (
      <div className="min-h-screen bg-slate-50/70 dark:bg-slate-950 flex items-center justify-center">
        {sessionStatus === 'loading' ? (
          <div className="w-full max-w-sm space-y-3 p-6">
            <Skeleton className="h-10 w-48 mx-auto rounded-xl" />
            <Skeleton className="h-20 rounded-xl" />
            <Skeleton className="h-20 rounded-xl" />
            <Skeleton className="h-20 rounded-xl" />
          </div>
        ) : (
          <div className="text-center text-slate-400">
            <Lock className="h-8 w-8 mx-auto mb-2 opacity-50" />
            <p className="text-sm font-medium">Redirecting to sign in…</p>
          </div>
        )}
      </div>
    )
  }

  const shiftName = shifts.find((s) => s.id === shiftId)?.name || ''

  return (
    <div className="min-h-screen bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans print:bg-white">
      {/* Compact patrol header */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 print:hidden">
        <div className="flex items-center gap-2.5 h-14 px-4 max-w-2xl mx-auto">
          <img src="/pcc.png" alt="PCC" className="w-8 h-8 object-contain shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-white leading-tight">Patrol Assessment</p>
            <p className="text-[10px] text-slate-400 leading-tight">PCC SecOps</p>
          </div>
          <div className="ml-auto flex items-center gap-1">
            {queue.length > 0 && (
              <button
                onClick={flushQueue}
                disabled={syncing}
                className={cn(
                  'flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors',
                  online
                    ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/50'
                    : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                )}
                title={online ? 'Tap to sync queued assessments' : 'Offline — will sync when connected'}
              >
                {online ? <Wifi className="h-3.5 w-3.5" /> : <CloudOff className="h-3.5 w-3.5" />}
                {queue.length}
              </button>
            )}
            <button
              onClick={() => window.print()}
              className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Print assessment sheet"
            >
              <Printer className="h-4 w-4" />
            </button>
            {/* Profile menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className="ml-1 h-9 w-9 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0"
                  title={session?.user?.name || session?.user?.email || 'Account'}
                >
                  {session?.user?.photoUrl ? (
                    <img src={session.user.photoUrl} alt="" className="w-full h-full object-cover object-top" />
                  ) : (
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-300">
                      {(session?.user?.name || session?.user?.email || 'U').charAt(0).toUpperCase()}
                    </span>
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
                <DropdownMenuLabel className="font-normal">
                  <div className="flex flex-col space-y-1">
                    <p className="text-sm font-medium leading-none text-slate-900 dark:text-white truncate">
                      {session?.user?.name || 'Officer'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {session?.user?.email}
                    </p>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/account" className="cursor-pointer">
                    <User className="mr-2 h-4 w-4" />
                    My Profile
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-red-600 dark:text-red-400 cursor-pointer"
                  onClick={() => signOut({ callbackUrl: '/patrol-login' })}
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      {/* Pull-to-refresh indicator */}
      {pull > 10 && !selected && (
        <div
          className="flex justify-center transition-all print:hidden"
          style={{ height: Math.min(pull * 0.6, 60), marginTop: -Math.min(pull * 0.6, 60) }}
        >
          <div className={cn('flex items-center gap-1.5 text-xs font-semibold', pull > 70 ? 'text-emerald-600' : 'text-slate-400')}>
            <RefreshCw className={cn('h-4 w-4', pull > 70 && 'animate-spin')} />
            {pull > 70 ? 'Release to refresh' : 'Pull to refresh'}
          </div>
        </div>
      )}

      <main
        className="flex-1 w-full max-w-2xl mx-auto px-4 py-4 pb-28 print:hidden"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {/* Header */}
        <div className="mb-3">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-emerald-600" />
            Patrol Roster
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {session?.user?.name ? `${session.user.name.split(' ')[0]} · ` : ''}tap a post to assess.
          </p>
        </div>

        {/* Shift + date selectors */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 mb-4 shadow-sm">
          {allowedShifts.length <= 1 ? (
            <div className="px-4 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 text-white border border-emerald-600 shadow-sm inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              {allowedShifts[0]?.name || 'Shift'}
              {(scope === 'DAY' || scope === 'NIGHT') && (
                <span className="text-[9px] font-semibold opacity-80">· your shift</span>
              )}
            </div>
          ) : (
            <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
              {allowedShifts.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setShiftId(s.id)}
                  className={cn(
                    'px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap border transition-all active:scale-95',
                    shiftId === s.id
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  )}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}
          <div className="mt-2.5 flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-slate-400 shrink-0" />
            <Input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-10 text-sm flex-1"
            />
            <button
              onClick={loadRoster}
              className="p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              title="Refresh roster"
            >
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
            </button>
          </div>
        </div>

        {/* Progress */}
        {!loading && posts.length > 0 && (
          <div className="mb-3">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {assessedCount} of {posts.length} posts assessed
              </span>
              <span className={cn('font-bold', progressPct === 100 ? 'text-emerald-600' : 'text-slate-500')}>
                {progressPct}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Roster filters */}
        {!loading && posts.length > 0 && (
          <div className="mb-3 space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input
                value={guardQuery}
                onChange={(e) => setGuardQuery(e.target.value)}
                placeholder="Search guard, badge or post…"
                className="h-10 text-sm pl-9 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 rounded-xl"
              />
            </div>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex gap-1.5">
                {([
                  { id: 'ALL' as const, label: `All (${posts.length})` },
                  { id: 'PENDING' as const, label: `Pending (${posts.length - assessedCount})` },
                  { id: 'DONE' as const, label: `Done (${assessedCount})` },
                ]).map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setRosterFilter(f.id)}
                    className={cn(
                      'px-3 py-1.5 rounded-full text-[11px] font-bold border transition-all active:scale-95',
                      rosterFilter === f.id
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                        : 'bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setScanOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/50 active:scale-95"
              >
                <QrCode className="h-3.5 w-3.5" /> Scan Post QR
              </button>
            </div>
          </div>
        )}

        {/* Post list */}
        {loading ? (
          <div className="space-y-2.5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}</div>
        ) : posts.length === 0 ? (
          <div className="text-center py-16 text-slate-400">
            <MapPin className="h-12 w-12 mx-auto mb-3 opacity-40" />
            <p className="text-sm font-semibold">No guards assigned</p>
            <p className="text-xs mt-1">No duty assignments found for this shift and date.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredPosts.length === 0 && (
              <div className="text-center py-10 text-slate-400">
                <Search className="h-8 w-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm font-medium">No posts match</p>
                <p className="text-xs mt-1">Try a different filter or search term.</p>
              </div>
            )}
            {filteredPosts.map((post) => (
              <button
                key={post.assignmentId}
                onClick={() => selectPost(post)}
                className={cn(
                  'w-full text-left rounded-2xl border bg-white dark:bg-slate-900 p-4 shadow-sm transition-all active:scale-[0.98]',
                  post.assessed
                    ? 'border-emerald-200 dark:border-emerald-900/60'
                    : 'border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-600'
                )}
              >
                <div className="flex items-center gap-3">
                  <div className="relative shrink-0">
                    {post.guard.photoUrl ? (
                      <img src={post.guard.photoUrl} alt="" className="w-14 h-14 rounded-2xl object-cover object-top border border-slate-200 dark:border-slate-700" />
                    ) : (
                      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-700 flex items-center justify-center text-lg font-bold text-slate-500 dark:text-slate-300">
                        {post.guard.fullName.charAt(0)}
                      </div>
                    )}
                    {post.assessed && (
                      <span className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900 flex items-center justify-center">
                        <CheckCircle2 className="h-3 w-3 text-white" />
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-bold text-slate-900 dark:text-white truncate flex items-center gap-2">
                      {post.guard.fullName}
                      <span className="font-mono text-[10px] text-slate-400 font-normal">{post.guard.badgeId}</span>
                    </p>
                    <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-1">
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">
                        {post.dutyPoint.name}
                        {post.dutyPoint.zone?.name && <span className="text-slate-400"> · {post.dutyPoint.zone.name}</span>}
                      </span>
                    </p>
                    {/* Recent scores — rating context */}
                    {post.recentScores.length > 0 && (
                      <p className="text-[10px] text-slate-400 mt-1 flex items-center gap-1">
                        <Star className="h-2.5 w-2.5 text-amber-400" />
                        recent:
                        {post.recentScores.map((r, i) => (
                          <span key={i} className={cn('font-bold', scoreColor(r.score))}>
                            {r.score}
                            {i < post.recentScores.length - 1 ? ',' : ''}
                          </span>
                        ))}
                        <span className="text-slate-300 dark:text-slate-600">·</span>
                        <span>{format(new Date(`${post.recentScores[0].date}T00:00:00`), 'MMM d')}</span>
                      </p>
                    )}
                    {post.assessed && post.todayScores.length > 0 && (
                      <p className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5 font-semibold">
                        today: {post.todayScores.map((s) => s.score).join(', ')}/100
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    {attendanceBadge(post.attendance?.status)}
                    {draftPostIds.has(post.assignmentId) && (
                      <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 px-1.5 py-0.5 rounded">
                        Draft
                      </span>
                    )}
                    {post.assessed ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Done
                      </span>
                    ) : post.assessmentCount > 0 ? (
                      <span className="text-[10px] font-bold text-amber-600 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded">
                        {post.assessmentCount}× logged
                      </span>
                    ) : null}
                    <ChevronRight className="h-5 w-5 text-slate-300 dark:text-slate-600" />
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        <p className="text-[10px] text-slate-400 text-center mt-6 flex items-center justify-center gap-1">
          <Shield className="h-3 w-3" /> Assessments are recorded against the verified duty roster and roll-call data.
        </p>
      </main>

      {/* ── Full-screen assessment sheet ─────────────────────────────────── */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-50 dark:bg-slate-950 flex flex-col print:hidden">
          {/* Sticky header */}
          <div className="shrink-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 py-3">
            <div className="flex items-center gap-3 max-w-2xl mx-auto">
              <button
                onClick={() => { setSelected(null); if (submitted) loadRoster() }}
                className="p-2 -ml-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                aria-label="Back to posts"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{selected.guard.fullName}</p>
                <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <MapPin className="h-3 w-3" /> {selected.dutyPoint.name}
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <Clock className="h-3 w-3" /> {selected.shift.name}
                </p>
              </div>
              {attendanceBadge(selected.attendance?.status)}
            </div>
          </div>

          {/* Scrollable body */}
          <div className="flex-1 overflow-y-auto overscroll-contain">
            <div className="max-w-2xl mx-auto px-4 py-4 space-y-4">
              {/* Guard summary */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm flex items-center gap-3">
                {selected.guard.photoUrl ? (
                  <img src={selected.guard.photoUrl} alt="" className="w-16 h-16 rounded-2xl object-cover object-top border border-slate-200 dark:border-slate-700" />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-700 flex items-center justify-center text-xl font-bold text-slate-500 dark:text-slate-300">
                    {selected.guard.fullName.charAt(0)}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-900 dark:text-white text-[15px]">{selected.guard.fullName}</p>
                  <p className="text-xs font-mono text-slate-500">{selected.guard.badgeId}</p>
                  {selected.guard.designation && <p className="text-[11px] text-slate-400">{selected.guard.designation}</p>}
                  <p className="text-[11px] text-slate-400 mt-0.5">{format(new Date(`${date}T00:00:00`), 'EEE, MMM d, yyyy')}</p>
                  {selected.recentScores.length > 0 && (
                    <p className="text-[10px] text-slate-400 mt-1">
                      Last scores:{' '}
                      {selected.recentScores.map((r, i) => (
                        <span key={i} className={cn('font-bold', scoreColor(r.score))}>
                          {r.score}
                          {i < selected.recentScores.length - 1 ? ' · ' : ''}
                        </span>
                      ))}
                    </p>
                  )}
                </div>
              </div>

              {checkpointVerified && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <QrCode className="h-4 w-4 shrink-0" />
                  QR Checkpoint Verified — physical post visit logged
                </div>
              )}

              {selected.assessmentCount > 0 && (
                <p className={cn(
                  'text-[11px] flex items-center gap-1.5 rounded-xl px-3 py-2 border',
                  dupAck
                    ? 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/50'
                    : 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/50'
                )}>
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {dupAck
                    ? 'Confirm below to submit a second assessment — the first one cannot be edited.'
                    : `${selected.assessmentCount} assessment(s) already logged for this post on this date — submitting again requires confirmation.`}
                </p>
              )}

              {submitted ? (
                <div className="text-center py-12">
                  <div className="h-20 w-20 rounded-full bg-emerald-100 dark:bg-emerald-950/50 flex items-center justify-center mx-auto mb-4">
                    <CheckCircle2 className="h-10 w-10 text-emerald-600" />
                  </div>
                  <p className="text-lg font-bold text-slate-900 dark:text-white">Assessment Submitted</p>
                  <p className="text-sm text-slate-500 mt-1">Final score: {previewScore.total}/100</p>
                  <Button className="mt-6 h-12 px-8" onClick={() => { setSelected(null); loadRoster() }}>
                    Assess Another Post
                  </Button>
                </div>
              ) : (
                <>
                  {/* Rating legend */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 shadow-sm">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">Rating scale</p>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((r) => (
                        <div key={r} className="flex-1 text-center">
                          <div className={cn(
                            'h-7 rounded-lg flex items-center justify-center text-[11px] font-black mb-0.5',
                            r <= 2 ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                              : r === 3 ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                          )}>{r}</div>
                          <p className="text-[8px] font-semibold text-slate-400 leading-tight">{RATING_LABELS[r]}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Quick-fill + criteria */}
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Rate each criterion</p>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => { setScores(Object.fromEntries(ASSESSMENT_CRITERIA.map((c) => [c.key, 5]))); buzz(10) }}
                        className="px-2 py-1 rounded-lg text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/50 active:scale-95"
                      >
                        All Excellent
                      </button>
                      <button
                        type="button"
                        onClick={() => { setScores(Object.fromEntries(ASSESSMENT_CRITERIA.map((c) => [c.key, 3]))); buzz(10) }}
                        className="px-2 py-1 rounded-lg text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 active:scale-95"
                      >
                        All Satisfactory
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {ASSESSMENT_CRITERIA.map((c, idx) => {
                      const rating = scores[c.key]
                      const pts = rating ? ratingToPoints(rating, c.weight) : null
                      return (
                        <div key={c.key} id={`criterion-${c.key}`} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-sm">
                          <div className="flex items-start justify-between gap-2 mb-1">
                            <p className="text-[13px] font-bold text-slate-800 dark:text-slate-200 leading-snug">
                              {idx + 1}. {c.label}
                            </p>
                            <span className={cn(
                              'text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0',
                              pts !== null ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' : 'bg-slate-100 text-slate-400 dark:bg-slate-800'
                            )}>
                              {pts !== null ? `+${pts} pts` : `wt ${c.weight}`}
                            </span>
                          </div>
                          {c.hint && <p className="text-[10px] text-slate-400 mb-2.5">{c.hint}</p>}
                          <div className="grid grid-cols-5 gap-1.5">
                            {[1, 2, 3, 4, 5].map((r) => (
                              <button
                                key={r}
                                type="button"
                                onClick={() => { setScores((prev) => ({ ...prev, [c.key]: r })); buzz(8) }}
                                className={cn(
                                  'h-11 rounded-xl text-sm font-black border-2 transition-all active:scale-95',
                                  rating === r
                                    ? r <= 2
                                      ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                                      : r === 3
                                        ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                                        : 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                    : 'bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                                )}
                              >
                                {r}
                              </button>
                            ))}
                          </div>
                          <p className={cn('text-[10px] mt-2 font-semibold', rating ? 'text-slate-500' : 'text-slate-400')}>
                            {rating ? `${RATING_LABELS[rating]} · ${pts} pts` : 'Tap a score 1–5'}
                          </p>
                        </div>
                      )
                    })}
                  </div>

                  {/* Attendance note */}
                  <div className="rounded-2xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/60 dark:bg-blue-950/20 p-3.5 text-xs text-blue-800 dark:text-blue-300 flex items-start gap-2.5">
                    <Shield className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      Attendance is scored automatically from roll-call records
                      {selected.attendance?.status
                        ? ` — this guard is marked ${selected.attendance.status}.`
                        : ' — no attendance record yet, attendance points may not apply.'}
                    </span>
                  </div>

                  {/* Comments */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-sm">
                    <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Comments / Observations</Label>
                    <textarea
                      value={comments}
                      onChange={(e) => setComments(e.target.value)}
                      rows={3}
                      maxLength={2000}
                      placeholder="Optional notes about the inspection…"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
                    />
                  </div>

                  {/* Officer identity */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-sm">
                    <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Assessing Officer *</Label>
                    <Input
                      value={officerName}
                      onChange={(e) => setOfficerName(e.target.value)}
                      placeholder="Your full name"
                      className="mt-1.5 h-11 text-sm"
                    />
                    <p className="text-[10px] text-slate-400 mt-1.5 flex items-center gap-1">
                      <User className="h-3 w-3" /> Signed in as {session?.user?.name || session?.user?.email}
                    </p>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Sticky footer: live score + submit */}
          {!submitted && (
            <div className="shrink-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 px-4 py-3">
              <div className="max-w-2xl mx-auto flex items-center gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Est. Score</p>
                  <p className="text-xl font-black text-slate-900 dark:text-white leading-tight">
                    {previewScore.total}<span className="text-xs text-slate-400 font-semibold">/100</span>
                  </p>
                  <p className="text-[9px] text-slate-400 truncate">
                    Obs {previewScore.officer}/90 · Att {previewScore.attendance ?? '—'}/10 · {ratedCount}/{ASSESSMENT_CRITERIA.length} rated
                  </p>
                </div>
                <Button
                  onClick={submit}
                  disabled={submitting || !allRated}
                  className={cn(
                    'h-12 px-6 text-white font-bold gap-2 rounded-xl shrink-0',
                    dupAck ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
                  )}
                >
                  {submitting ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  {submitting ? 'Sending…' : dupAck ? 'Confirm Submit' : 'Submit'}
                </Button>
              </div>
              {!allRated ? (
                <button
                  type="button"
                  onClick={() => {
                    const missing = ASSESSMENT_CRITERIA.find((c) => typeof scores[c.key] !== 'number')
                    if (missing) document.getElementById(`criterion-${missing.key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                  }}
                  className="w-full text-[10px] text-slate-500 hover:text-emerald-600 text-center mt-1.5 flex items-center justify-center gap-1"
                >
                  <Star className="h-3 w-3" /> Rate all {ASSESSMENT_CRITERIA.length} criteria to submit — tap to jump to next
                </button>
              ) : dupAck ? (
                <p className="text-[10px] text-rose-500 text-center mt-1.5 font-semibold">
                  Tap &quot;Confirm Submit&quot; to log a second assessment for this post
                </p>
              ) : null}
            </div>
          )}
        </div>
      )}

      {/* ── QR Checkpoint Scanner Modal ─────────────────────────────────── */}
      {scanOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <QrCode className="h-4 w-4 text-emerald-600" /> Scan Post Checkpoint
              </h2>
              <button onClick={() => setScanOpen(false)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="relative rounded-xl overflow-hidden bg-slate-950 aspect-video flex items-center justify-center">
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            </div>
            {scanError && <p className="text-[11px] text-amber-600 dark:text-amber-400">{scanError}</p>}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                matchAndVerifyCheckpoint(scanCode)
              }}
              className="flex gap-2"
            >
              <Input
                value={scanCode}
                onChange={(e) => setScanCode(e.target.value)}
                placeholder="Or enter post name / ID…"
                className="h-10 text-sm flex-1"
              />
              <Button type="submit" size="sm" className="h-10 bg-emerald-600 hover:bg-emerald-700 text-white">
                Verify
              </Button>
            </form>
          </div>
        </div>
      )}

      {/* ── Print-only assessment sheet ──────────────────────────────────── */}
      <div className="hidden print:block text-black">
        <div className="p-6 max-w-3xl mx-auto">
          <div className="flex items-center justify-between border-b-2 border-slate-800 pb-3 mb-4">
            <div>
              <h1 className="text-lg font-bold">PCC SecOps — Patrol Assessment Sheet</h1>
              <p className="text-xs text-slate-600 mt-0.5">
                {format(new Date(`${date}T00:00:00`), 'EEEE, MMMM d, yyyy')} · {shiftName || 'All shifts'}
              </p>
            </div>
            <img src="/pcc.png" alt="PCC" className="h-10 object-contain" />
          </div>
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-400 text-left">
                <th className="py-1.5 pr-2 font-bold">#</th>
                <th className="py-1.5 pr-2 font-bold">Guard</th>
                <th className="py-1.5 pr-2 font-bold">Badge</th>
                <th className="py-1.5 pr-2 font-bold">Duty Point</th>
                <th className="py-1.5 pr-2 font-bold">Attendance</th>
                <th className="py-1.5 pr-2 font-bold">Assessments</th>
                <th className="py-1.5 font-bold">Scores (today)</th>
              </tr>
            </thead>
            <tbody>
              {posts.map((p, i) => (
                <tr key={p.assignmentId} className="border-b border-slate-200">
                  <td className="py-1.5 pr-2">{i + 1}</td>
                  <td className="py-1.5 pr-2 font-semibold">{p.guard.fullName}</td>
                  <td className="py-1.5 pr-2 font-mono">{p.guard.badgeId}</td>
                  <td className="py-1.5 pr-2">{p.dutyPoint.name}</td>
                  <td className="py-1.5 pr-2">{p.attendance?.status || '—'}</td>
                  <td className="py-1.5 pr-2">{p.assessmentCount || '—'}</td>
                  <td className="py-1.5">
                    {p.todayScores.length > 0
                      ? p.todayScores.map((s) => `${s.score} (${s.by})`).join(', ')
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-6 flex justify-between text-[10px] text-slate-500">
            <p>Generated by {session?.user?.name || session?.user?.email} · {format(new Date(), 'MMM d, yyyy h:mm a')}</p>
            <p>Assessing officer signature: ____________________</p>
          </div>
        </div>
      </div>
    </div>
  )
}

