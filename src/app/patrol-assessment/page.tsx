'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { PortalNavbar } from '@/components/PortalNavbar'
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
} from 'lucide-react'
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
import { signOut } from 'next-auth/react'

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
}

function todayStr() {
  return new Date().toISOString().split('T')[0]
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

  const selectPost = (post: PatrolPost) => {
    setSelected(post)
    setScores({})
    setComments('')
    setSubmitted(false)
  }

  const previewScore = useMemo(() => {
    const officer = computeAssessmentScore(scores)
    const att = selected ? attendanceScoreForStatus(selected.attendance?.status) : null
    return { officer, attendance: att, total: computeDailyTotal(officer, selected?.attendance?.status ?? null) }
  }, [scores, selected])

  const ratedCount = ASSESSMENT_CRITERIA.filter((c) => typeof scores[c.key] === 'number').length
  const allRated = ratedCount === ASSESSMENT_CRITERIA.length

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

    setSubmitting(true)
    try {
      const res = await fetch('/api/patrol/assessments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date,
          shiftId,
          dutyPointId: selected.dutyPoint.id,
          guardId: selected.guard.id,
          assessedByName: officerName.trim(),
          scores,
          comments: comments.trim() || null,
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (res.status === 401) {
        router.replace('/patrol-login')
        return
      }
      if (!res.ok) throw new Error(data.error || 'Submission failed')

      setSubmitted(true)
      toast.success(`Assessment submitted — ${data.totalScore ?? previewScore.total}/100`, 'Well done')
      setPosts((prev) =>
        prev.map((p) =>
          p.assignmentId === selected.assignmentId
            ? { ...p, assessed: true, assessmentCount: p.assessmentCount + 1 }
            : p
        )
      )
    } catch (e: any) {
      toast.error(e.message || 'Failed to submit assessment')
    } finally {
      setSubmitting(false)
    }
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

  return (
    <div className="min-h-screen bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans">
      <PortalNavbar subtitle="Patrol Performance Assessment" />

      <main className="flex-1 w-full max-w-lg mx-auto px-4 py-4 pb-28">
        {/* Header */}
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ClipboardCheck className="h-6 w-6 text-emerald-600" />
              Patrol Assessment
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Tap a post to assess the guard on duty.
            </p>
          </div>
          <button
            onClick={() => signOut({ callbackUrl: '/patrol-login' })}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 border border-slate-200 dark:border-slate-700 shrink-0"
            title={`Signed in as ${session?.user?.name || session?.user?.email}`}
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden min-[400px]:inline">{session?.user?.name?.split(' ')[0] || 'Sign out'}</span>
          </button>
        </div>

        {/* Shift + date selectors */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 mb-4 shadow-sm">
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
                  </div>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    {attendanceBadge(post.attendance?.status)}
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
        <div className="fixed inset-0 z-50 bg-slate-50 dark:bg-slate-950 flex flex-col">
          {/* Sticky header */}
          <div className="shrink-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 py-3">
            <div className="flex items-center gap-3 max-w-lg mx-auto">
              <button
                onClick={() => setSelected(null)}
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
            <div className="max-w-lg mx-auto px-4 py-4 space-y-4">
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
                  <p className="text-[11px] text-slate-400 mt-0.5">{format(new Date(date), 'EEE, MMM d, yyyy')}</p>
                </div>
              </div>

              {selected.assessmentCount > 0 && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl px-3 py-2">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {selected.assessmentCount} assessment(s) already logged for this post on this date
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

                  {/* Criteria */}
                  <div className="space-y-2.5">
                    {ASSESSMENT_CRITERIA.map((c, idx) => {
                      const rating = scores[c.key]
                      const pts = rating ? ratingToPoints(rating, c.weight) : null
                      return (
                        <div key={c.key} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-sm">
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
                                onClick={() => setScores((prev) => ({ ...prev, [c.key]: r }))}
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
              <div className="max-w-lg mx-auto flex items-center gap-4">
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
                  className="h-12 px-6 bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-2 rounded-xl shrink-0"
                >
                  {submitting ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  {submitting ? 'Sending…' : 'Submit'}
                </Button>
              </div>
              {!allRated && (
                <p className="text-[10px] text-slate-400 text-center mt-1.5 flex items-center justify-center gap-1">
                  <Star className="h-3 w-3" /> Rate all {ASSESSMENT_CRITERIA.length} criteria to submit
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
