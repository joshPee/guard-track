'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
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
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  ASSESSMENT_CRITERIA,
  RATING_LABELS,
  ratingToPoints,
  attendanceScoreForStatus,
  computeAssessmentScore,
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

export default function PatrolAssessmentPage() {
  const { data: session } = useSession()
  const [shifts, setShifts] = useState<Shift[]>([])
  const [shiftId, setShiftId] = useState('')
  const [date, setDate] = useState(todayStr())
  const [posts, setPosts] = useState<PatrolPost[]>([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<PatrolPost | null>(null)

  const [scores, setScores] = useState<Record<string, number>>({})
  const [comments, setComments] = useState('')
  const [officerName, setOfficerName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  useEffect(() => {
    if (session?.user?.name) setOfficerName(session.user.name)
  }, [session?.user?.name])

  useEffect(() => {
    fetch('/api/shifts')
      .then((r) => (r.ok ? r.json() : []))
      .then((data: Shift[]) => {
        setShifts(Array.isArray(data) ? data : [])
        if (Array.isArray(data) && data.length > 0) setShiftId(pickCurrentShift(data))
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const loadRoster = useCallback(async () => {
    if (!shiftId || !date) return
    setLoading(true)
    try {
      const res = await fetch(`/api/patrol/roster?date=${date}&shiftId=${shiftId}`, { cache: 'no-store' })
      const data = res.ok ? await res.json() : { posts: [] }
      setPosts(Array.isArray(data.posts) ? data.posts : [])
    } catch {
      toast.error('Failed to load patrol roster')
    } finally {
      setLoading(false)
    }
  }, [shiftId, date])

  useEffect(() => {
    loadRoster()
  }, [loadRoster])

  const assessedCount = posts.filter((p) => p.assessed).length

  const selectPost = (post: PatrolPost) => {
    setSelected(post)
    setScores({})
    setComments('')
    setSubmitted(false)
  }

  const previewScore = useMemo(() => {
    const officer = computeAssessmentScore(scores)
    const att = selected ? attendanceScoreForStatus(selected.attendance?.status) : null
    return { officer, attendance: att, total: officer + (att ?? 0) }
  }, [scores, selected])

  const allRated = ASSESSMENT_CRITERIA.every((c) => typeof scores[c.key] === 'number')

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
      if (!res.ok) throw new Error(data.error || 'Submission failed')

      setSubmitted(true)
      toast.success(`Assessment submitted — ${data.totalScore ?? previewScore.total}/100`, 'Well done')
      setPosts((prev) => prev.map((p) => (p.assignmentId === selected.assignmentId ? { ...p, assessed: true, assessmentCount: p.assessmentCount + 1 } : p)))
    } catch (e: any) {
      toast.error(e.message || 'Failed to submit assessment')
    } finally {
      setSubmitting(false)
    }
  }

  const attendanceBadge = (status: string | null | undefined) => {
    if (!status) return null
    const map: Record<string, string> = {
      PRESENT: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
      LATE: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
      ABSENT: 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
      OFF: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
      LEAVE: 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
      EXCUSED: 'bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300',
    }
    return (
      <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold uppercase', map[status] || 'bg-slate-100 text-slate-600')}>
        {status}
      </span>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans">
      <PortalNavbar subtitle="Patrol Performance Assessment" />

      <main className="flex-1 w-full max-w-lg mx-auto px-4 py-5 pb-24">
        {/* Header */}
        <div className="mb-4">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ClipboardCheck className="h-6 w-6 text-emerald-600" />
            Guard Performance Assessment
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Patrol inspection — select a post to assess the guard on duty. Attendance is pulled automatically.
          </p>
        </div>

        {/* Shift + date selectors */}
        <div className="grid grid-cols-2 gap-2 mb-4">
          <div>
            <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Shift</Label>
            <div className="mt-1 flex gap-1 overflow-x-auto">
              {shifts.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setShiftId(s.id)}
                  className={cn(
                    'px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors',
                    shiftId === s.id
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  )}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>
          <div>
            <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Date</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1 h-9 text-sm" />
          </div>
        </div>

        {/* Progress strip */}
        {!loading && posts.length > 0 && (
          <div className="flex items-center gap-2 mb-3 text-xs text-slate-500">
            <span className="font-semibold text-slate-700 dark:text-slate-300">{posts.length} posts</span>
            <span>·</span>
            <span className="text-emerald-600 font-semibold">{assessedCount} assessed</span>
            <button onClick={loadRoster} className="ml-auto p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800" title="Refresh">
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            </button>
          </div>
        )}

        {/* Post list */}
        {loading ? (
          <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>
        ) : posts.length === 0 ? (
          <div className="text-center py-14 text-slate-400">
            <MapPin className="h-10 w-10 mx-auto mb-3 opacity-40" />
            <p className="text-sm font-medium">No guards assigned</p>
            <p className="text-xs mt-1">No duty assignments found for this shift and date.</p>
          </div>
        ) : selected ? (
          /* ── Assessment form ─────────────────────────────── */
          <div className="space-y-4">
            <button
              onClick={() => setSelected(null)}
              className="flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              <ChevronLeft className="h-4 w-4" /> Back to posts
            </button>

            {/* Guard card */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
              <div className="flex items-center gap-3">
                {selected.guard.photoUrl ? (
                  <img src={selected.guard.photoUrl} alt="" className="w-14 h-14 rounded-full object-cover object-top border border-slate-200 dark:border-slate-700" />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-lg font-bold text-slate-500">
                    {selected.guard.fullName.charAt(0)}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-slate-900 dark:text-white truncate">{selected.guard.fullName}</p>
                  <p className="text-xs text-slate-500 font-mono">{selected.guard.badgeId}</p>
                  {selected.guard.designation && <p className="text-[11px] text-slate-400">{selected.guard.designation}</p>}
                </div>
                {attendanceBadge(selected.attendance?.status)}
              </div>
              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-2 text-xs">
                <div className="flex items-center gap-1.5 text-slate-500">
                  <MapPin className="h-3.5 w-3.5" /> {selected.dutyPoint.name}
                  {selected.dutyPoint.zone?.name && <span className="text-slate-400">· {selected.dutyPoint.zone.name}</span>}
                </div>
                <div className="flex items-center gap-1.5 text-slate-500">
                  <Clock className="h-3.5 w-3.5" /> {selected.shift.name} ({selected.shift.startTime}–{selected.shift.endTime})
                </div>
              </div>
              {selected.assessmentCount > 0 && (
                <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" /> {selected.assessmentCount} assessment(s) already logged for this post today
                </p>
              )}
            </div>

            {submitted ? (
              <div className="text-center py-10">
                <CheckCircle2 className="h-14 w-14 text-emerald-500 mx-auto mb-3" />
                <p className="font-bold text-slate-900 dark:text-white">Assessment Submitted</p>
                <p className="text-sm text-slate-500 mt-1">Score: {previewScore.total}/100</p>
                <Button className="mt-5" onClick={() => { setSelected(null); loadRoster() }}>
                  Assess Another Post
                </Button>
              </div>
            ) : (
              <>
                {/* Criteria */}
                <div className="space-y-2.5">
                  {ASSESSMENT_CRITERIA.map((c, idx) => {
                    const rating = scores[c.key]
                    return (
                      <div key={c.key} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            {idx + 1}. {c.label}
                          </p>
                          <span className="text-[10px] font-bold text-slate-400 shrink-0">wt {c.weight}</span>
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                          {[1, 2, 3, 4, 5].map((r) => (
                            <button
                              key={r}
                              type="button"
                              onClick={() => setScores((prev) => ({ ...prev, [c.key]: r }))}
                              className={cn(
                                'py-2 rounded-lg text-[11px] font-bold border transition-all',
                                rating === r
                                  ? r <= 2
                                    ? 'bg-rose-600 text-white border-rose-600'
                                    : r === 3
                                      ? 'bg-amber-500 text-white border-amber-500'
                                      : 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                              )}
                            >
                              {r}
                            </button>
                          ))}
                        </div>
                        <p className={cn('text-[10px] mt-1.5 font-medium', rating ? 'text-slate-500' : 'text-slate-400')}>
                          {rating ? `${RATING_LABELS[rating]} · ${ratingToPoints(rating, c.weight)} pts` : 'Tap a score 1–5'}
                        </p>
                      </div>
                    )
                  })}
                </div>

                {/* Attendance note */}
                <div className="rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/60 dark:bg-blue-950/20 p-3 text-xs text-blue-800 dark:text-blue-300 flex items-start gap-2">
                  <Shield className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    Attendance is scored automatically from roll-call records
                    {selected.attendance?.status
                      ? ` — this guard is marked ${selected.attendance.status}.`
                      : ' — no attendance record yet, attendance points may not apply.'}
                  </span>
                </div>

                {/* Comments */}
                <div>
                  <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Comments / Observations</Label>
                  <textarea
                    value={comments}
                    onChange={(e) => setComments(e.target.value)}
                    rows={3}
                    maxLength={2000}
                    placeholder="Optional notes about the inspection…"
                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {/* Officer identity */}
                <div>
                  <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Assessing Officer *</Label>
                  <Input
                    value={officerName}
                    onChange={(e) => setOfficerName(e.target.value)}
                    placeholder="Your full name"
                    className="mt-1 h-10 text-sm"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    Signed in as {session?.user?.name || session?.user?.email} — change only if assessing on behalf of another officer.
                  </p>
                </div>

                {/* Score preview + submit */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Estimated Score</p>
                      <p className="text-2xl font-black text-slate-900 dark:text-white">
                        {previewScore.total}<span className="text-sm text-slate-400 font-semibold">/100</span>
                      </p>
                    </div>
                    <div className="text-right text-[11px] text-slate-500 space-y-0.5">
                      <p>Observations: <span className="font-bold text-slate-700 dark:text-slate-300">{previewScore.officer}/90</span></p>
                      <p>Attendance: <span className="font-bold text-slate-700 dark:text-slate-300">{previewScore.attendance ?? '—'}/10</span></p>
                      <p className="text-slate-400">{format(new Date(date), 'EEE, MMM d, yyyy')}</p>
                    </div>
                  </div>
                  <Button
                    onClick={submit}
                    disabled={submitting || !allRated}
                    className="w-full mt-3 h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-2"
                  >
                    {submitting ? (
                      <RefreshCw className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    {submitting ? 'Submitting…' : allRated ? 'Submit Assessment' : `Rate all criteria (${ASSESSMENT_CRITERIA.filter((c) => scores[c.key]).length}/${ASSESSMENT_CRITERIA.length})`}
                  </Button>
                  {!allRated && (
                    <p className="text-[10px] text-slate-400 text-center mt-1.5 flex items-center justify-center gap-1">
                      <Star className="h-3 w-3" /> All {ASSESSMENT_CRITERIA.length} criteria must be rated
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        ) : (
          /* ── Post picker ──────────────────────────────────── */
          <div className="space-y-2">
            {posts.map((post) => (
              <button
                key={post.assignmentId}
                onClick={() => selectPost(post)}
                className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-sm hover:border-emerald-400 dark:hover:border-emerald-600 transition-colors active:scale-[0.99]"
              >
                <div className="flex items-center gap-3">
                  {post.guard.photoUrl ? (
                    <img src={post.guard.photoUrl} alt="" className="w-11 h-11 rounded-full object-cover object-top border border-slate-200 dark:border-slate-700" />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-bold text-slate-500">
                      {post.guard.fullName.charAt(0)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate flex items-center gap-2">
                      {post.guard.fullName}
                      <span className="font-mono text-[10px] text-slate-400 font-normal">{post.guard.badgeId}</span>
                    </p>
                    <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                      <MapPin className="h-3 w-3" /> {post.dutyPoint.name}
                      {post.dutyPoint.zone?.name && <span className="text-slate-400">· {post.dutyPoint.zone.name}</span>}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    {attendanceBadge(post.attendance?.status)}
                    {post.assessed ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3 w-3" /> Assessed
                      </span>
                    ) : post.assessmentCount > 0 ? (
                      <span className="text-[10px] font-bold text-amber-600">{post.assessmentCount}×</span>
                    ) : null}
                    <ChevronRight className="h-4 w-4 text-slate-300 dark:text-slate-600" />
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        <p className="text-[10px] text-slate-400 text-center mt-6 flex items-center justify-center gap-1">
          <User className="h-3 w-3" /> Assessments are recorded against the verified duty roster and roll-call data.
        </p>
      </main>
    </div>
  )
}
