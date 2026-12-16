'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { PageHeader } from '@/components/ui/page-header'
import { Breadcrumb } from '@/components/ui/breadcrumb'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { NumberTicker } from '@/components/magicui/number-ticker'
import {
  ClipboardCheck, Trophy, Medal, TrendingUp, TrendingDown, Minus,
  ShieldCheck, Search, ChevronLeft, ChevronRight,
  Award, Star, Flag, CheckCheck, XCircle, BarChart3, Users,
  Sun, Moon, Clock,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { format } from 'date-fns'

// ─── Types ──────────────────────────────────────────────────────────────────

interface GuardPerf {
  guardId: string
  fullName: string
  badgeId: string
  designation: string | null
  photoUrl: string | null
  status: string
  assessmentAvg: number
  assessmentCount: number
  attendancePct: number | null
  overall: number
  rating: string
  eligible: boolean
  improvement: number | null
  dayShiftAvg: number | null
  nightShiftAvg: number | null
  dutyPoints: { id: string; name: string; count: number }[]
}

interface MonthlyData {
  month: string
  prevMonth: string
  minAssessments: number
  summary: {
    guardsAssessed: number
    eligibleCount: number
    activeGuards: number
    coveragePct: number
    deptAvg: number
    totalAssessments: number
  }
  guards: GuardPerf[]
  assessorStats: { name: string; count: number; avgScore: number; deviation: number }[]
  awards: { id: string; month: string; category: string; score: number | null; notes: string | null; guard: { id: string; fullName: string; badgeId: string }; approvedBy: { name: string } | null }[]
  recommendations: Record<string, { guardId: string; fullName: string; badgeId: string; score: number | null } | null>
  filters: {
    shifts: { id: string; name: string }[]
    dutyPoints: { id: string; name: string; zone: { name: string } | null }[]
  }
}

interface Assessment {
  id: string
  assessmentDate: string
  totalScore: number
  status: string
  comments: string | null
  reviewNotes: string | null
  assessedByName: string
  scores: Record<string, number>
  guard: { id: string; fullName: string; badgeId: string; photoUrl: string | null }
  dutyPoint: { id: string; name: string } | null
  shift: { id: string; name: string } | null
  reviewedBy: { name: string } | null
  reviewedAt: string | null
}

const AWARD_CATEGORIES: { key: string; label: string; desc: string; icon: any }[] = [
  { key: 'OFFICER_OF_MONTH', label: 'Officer of the Month', desc: 'Highest eligible overall performance', icon: Trophy },
  { key: 'BEST_DAY_SHIFT', label: 'Best Day Shift Officer', desc: 'Highest day-shift assessment average', icon: Sun },
  { key: 'BEST_NIGHT_SHIFT', label: 'Best Night Shift Officer', desc: 'Highest night-shift assessment average', icon: Moon },
  { key: 'MOST_PUNCTUAL', label: 'Most Punctual Officer', desc: 'Highest attendance compliance', icon: Clock },
  { key: 'MOST_IMPROVED', label: 'Most Improved Officer', desc: 'Biggest gain vs previous month', icon: TrendingUp },
  { key: 'OUTSTANDING_SERVICE', label: 'Outstanding Service', desc: 'Verified exceptional contribution — manual selection', icon: Star },
]

const RATING_STYLE: Record<string, string> = {
  Outstanding: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  Excellent: 'bg-teal-100 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300',
  Good: 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
  Fair: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  'Needs Improvement': 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
}

const ASSESSMENT_STATUS_STYLE: Record<string, string> = {
  SUBMITTED: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  FLAGGED: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  REVIEWED: 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
  REJECTED: 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
}

function shiftMonth(month: string, delta: number) {
  const d = new Date(`${month}-01T00:00:00`)
  d.setMonth(d.getMonth() + delta)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export default function PerformancePage() {
  const [tab, setTab] = useState<'overview' | 'leaderboard' | 'assessments' | 'recognition'>('overview')
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7))
  const [shiftId, setShiftId] = useState('ALL')
  const [dutyPointId, setDutyPointId] = useState('ALL')
  const [data, setData] = useState<MonthlyData | null>(null)
  const [loading, setLoading] = useState(true)
  const [canReview, setCanReview] = useState(false)
  const [guardSearch, setGuardSearch] = useState('')

  // Assessments tab
  const [assessments, setAssessments] = useState<Assessment[]>([])
  const [assessmentsLoading, setAssessmentsLoading] = useState(false)
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [reviewTarget, setReviewTarget] = useState<Assessment | null>(null)
  const [reviewStatus, setReviewStatus] = useState<'FLAGGED' | 'REVIEWED' | 'REJECTED'>('REVIEWED')
  const [reviewNotes, setReviewNotes] = useState('')
  const [reviewSaving, setReviewSaving] = useState(false)

  // Recognition tab
  const [awardGuardId, setAwardGuardId] = useState<Record<string, string>>({})
  const [awardSaving, setAwardSaving] = useState<string | null>(null)
  const [pendingReview, setPendingReview] = useState(0)

  // Alert: assessments submitted but not yet reviewed (admin portal badge).
  useEffect(() => {
    fetch('/api/performance/assessments?status=SUBMITTED', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => setPendingReview(Array.isArray(list) ? list.length : 0))
      .catch(() => {})
  }, [])

  useEffect(() => {
    fetch('/api/users/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((u) => {
        if (u?.permissions) setCanReview(u.permissions.includes('hr.performance.review') || u.role === 'SUPERVISOR')
      })
      .catch(() => {})
  }, [])

  const loadMonthly = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ month })
      if (shiftId !== 'ALL') params.set('shiftId', shiftId)
      if (dutyPointId !== 'ALL') params.set('dutyPointId', dutyPointId)
      const res = await fetch(`/api/performance/monthly?${params}`, { cache: 'no-store' })
      if (res.ok) setData(await res.json())
      else toast.error('Failed to load performance data')
    } catch {
      toast.error('Failed to load performance data')
    } finally {
      setLoading(false)
    }
  }, [month, shiftId, dutyPointId])

  useEffect(() => { loadMonthly() }, [loadMonthly])

  const loadAssessments = useCallback(async () => {
    setAssessmentsLoading(true)
    try {
      const params = new URLSearchParams({ month, status: statusFilter })
      const res = await fetch(`/api/performance/assessments?${params}`, { cache: 'no-store' })
      if (res.ok) setAssessments(await res.json())
    } finally {
      setAssessmentsLoading(false)
    }
  }, [month, statusFilter])

  useEffect(() => {
    if (tab === 'assessments') loadAssessments()
  }, [tab, loadAssessments])

  const filteredGuards = useMemo(() => {
    if (!data) return []
    const q = guardSearch.trim().toLowerCase()
    if (!q) return data.guards
    return data.guards.filter((g) => g.fullName.toLowerCase().includes(q) || g.badgeId.toLowerCase().includes(q))
  }, [data, guardSearch])

  const submitReview = async () => {
    if (!reviewTarget) return
    setReviewSaving(true)
    try {
      const res = await fetch(`/api/performance/assessments/${reviewTarget.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: reviewStatus, reviewNotes: reviewNotes.trim() || null }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Review failed')
      toast.success(`Assessment marked ${reviewStatus.toLowerCase()}`)
      setReviewTarget(null)
      setReviewNotes('')
      loadAssessments()
      loadMonthly()
    } catch (e: any) {
      toast.error(e.message || 'Review failed')
    } finally {
      setReviewSaving(false)
    }
  }

  const approveAward = async (category: string) => {
    const rec = data?.recommendations?.[category]
    const guardId = awardGuardId[category] || rec?.guardId
    if (!guardId) {
      toast.error('Select a guard for this award')
      return
    }
    setAwardSaving(category)
    try {
      const res = await fetch('/api/performance/awards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month,
          category,
          guardId,
          score: rec?.guardId === guardId ? rec.score : null,
        }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Failed to approve award')
      toast.success('Award approved')
      loadMonthly()
    } catch (e: any) {
      toast.error(e.message || 'Failed to approve award')
    } finally {
      setAwardSaving(null)
    }
  }

  const tabs = [
    { id: 'overview' as const, label: 'Overview', icon: BarChart3 },
    { id: 'leaderboard' as const, label: 'Leaderboard', icon: Medal },
    { id: 'assessments' as const, label: 'Assessments', icon: ClipboardCheck },
    { id: 'recognition' as const, label: 'Recognition', icon: Award },
  ]

  const monthLabel = data ? format(new Date(`${data.month}-01T00:00:00`), 'MMMM yyyy') : month

  return (
    <div className="space-y-4 sm:space-y-6 font-ibm-plex-sans">
      <Breadcrumb items={[{ label: 'Administration & Insights' }, { label: 'Guard Performance' }]} backHref="/dashboard" backLabel="Dashboard" />

      <PageHeader
        icon={ClipboardCheck}
        title="Guard Performance & Assessment"
        description="Daily patrol assessments, monthly performance scoring and officer recognition"
        color="emerald"
        stats={data ? [
          { label: 'Guards Assessed', value: <NumberTicker value={data.summary.guardsAssessed} /> },
          { label: 'Coverage', value: `${data.summary.coveragePct}%` },
          { label: 'Dept Average', value: data.summary.deptAvg },
          { label: 'Assessments', value: <NumberTicker value={data.summary.totalAssessments} /> },
        ] : []}
        actions={
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => setMonth(shiftMonth(month, -1))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 w-36 text-sm" />
            <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => setMonth(shiftMonth(month, 1))}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        }
      />

      {/* Filters */}
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
        <CardContent className="p-3 flex flex-col sm:flex-row gap-2">
          <Select value={shiftId} onValueChange={setShiftId}>
            <SelectTrigger className="h-10 sm:w-44 text-sm"><SelectValue placeholder="All Shifts" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Shifts</SelectItem>
              {(data?.filters.shifts || []).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={dutyPointId} onValueChange={setDutyPointId}>
            <SelectTrigger className="h-10 sm:w-64 text-sm"><SelectValue placeholder="All Duty Points" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Duty Points</SelectItem>
              {(data?.filters.dutyPoints || []).map((d) => (
                <SelectItem key={d.id} value={d.id}>{d.name}{d.zone ? ` · ${d.zone.name}` : ''}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {tab === 'leaderboard' && (
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input value={guardSearch} onChange={(e) => setGuardSearch(e.target.value)} placeholder="Search guard…" className="pl-9 h-10 text-sm" />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all border',
              tab === t.id
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            )}
          >
            <t.icon className="h-4 w-4" /> {t.label}
            {t.id === 'assessments' && pendingReview > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[9px] font-bold">
                {pendingReview}
              </span>
            )}
          </button>
        ))}
      </div>

      {loading && tab !== 'assessments' ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40 rounded-xl" />)}</div>
      ) : !data ? (
        <Card><EmptyState icon={ClipboardCheck} title="No data" description="Select a month to view performance data." /></Card>
      ) : tab === 'overview' ? (
        <OverviewTab data={data} monthLabel={monthLabel} />
      ) : tab === 'leaderboard' ? (
        <LeaderboardTab guards={filteredGuards} minAssessments={data.minAssessments} />
      ) : tab === 'assessments' ? (
        <AssessmentsTab
          assessments={assessments}
          loading={assessmentsLoading}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          canReview={canReview}
          pendingReview={pendingReview}
          onReview={(a, status) => { setReviewTarget(a); setReviewStatus(status); setReviewNotes(a.reviewNotes || '') }}
        />
      ) : (
        <RecognitionTab
          data={data}
          monthLabel={monthLabel}
          canReview={canReview}
          awardGuardId={awardGuardId}
          setAwardGuardId={setAwardGuardId}
          awardSaving={awardSaving}
          onApprove={approveAward}
        />
      )}

      {/* Review Dialog */}
      <Dialog open={!!reviewTarget} onOpenChange={(v) => !v && setReviewTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Review Assessment</DialogTitle>
            <DialogDescription>
              {reviewTarget?.guard.fullName} · {reviewTarget?.dutyPoint?.name} · {reviewTarget?.totalScore}/100 · {reviewTarget?.assessedByName}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Outcome</Label>
              <Select value={reviewStatus} onValueChange={(v) => setReviewStatus(v as any)}>
                <SelectTrigger className="h-10 mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="REVIEWED">Reviewed — verified</SelectItem>
                  <SelectItem value="FLAGGED">Flagged — needs follow-up</SelectItem>
                  <SelectItem value="REJECTED">Rejected — invalid assessment</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Review Notes</Label>
              <textarea
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="Reason for flagging/rejection or verification notes…"
                className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewTarget(null)}>Cancel</Button>
            <Button onClick={submitReview} disabled={reviewSaving} className="bg-emerald-600 hover:bg-emerald-700 text-white">
              {reviewSaving ? 'Saving…' : 'Submit Review'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ─── Overview Tab ───────────────────────────────────────────────────────────

function OverviewTab({ data, monthLabel }: { data: MonthlyData; monthLabel: string }) {
  const deptAvg = data.summary.deptAvg
  const flagged = data.assessorStats.filter((a) => Math.abs(a.deviation) >= 8)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Guards Assessed', value: data.summary.guardsAssessed, sub: `of ${data.summary.activeGuards} active`, cls: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Assessment Coverage', value: `${data.summary.coveragePct}%`, sub: 'guards with ≥1 assessment', cls: 'text-blue-600 dark:text-blue-400' },
          { label: 'Department Average', value: deptAvg, sub: monthLabel, cls: 'text-violet-600 dark:text-violet-400' },
          { label: 'Total Assessments', value: data.summary.totalAssessments, sub: `min ${data.minAssessments}/guard for ranking`, cls: 'text-amber-600 dark:text-amber-400' },
        ].map((s) => (
          <Card key={s.label} className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
            <CardContent className="p-4">
              <p className={cn('text-2xl font-bold', s.cls)}>{typeof s.value === 'number' ? <NumberTicker value={s.value} /> : s.value}</p>
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mt-1">{s.label}</p>
              <p className="text-[10px] text-slate-400">{s.sub}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top performers */}
        <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-bold flex items-center gap-2"><Trophy className="h-4 w-4 text-amber-500" /> Top Performers</CardTitle></CardHeader>
          <CardContent className="p-0">
            {data.guards.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">No assessments this month.</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.guards.slice(0, 5).map((g, i) => (
                  <li key={g.guardId} className="flex items-center gap-3 px-4 py-2.5">
                    <span className={cn('w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold',
                      i === 0 ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800')}>{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{g.fullName}</p>
                      <p className="text-[10px] text-slate-400">{g.badgeId} · {g.assessmentCount} assessments</p>
                    </div>
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{g.overall}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Assessor distribution */}
        <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Users className="h-4 w-4 text-blue-500" /> Assessor Activity
              {flagged.length > 0 && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300 font-bold">{flagged.length} outlier{flagged.length > 1 ? 's' : ''}</span>}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {data.assessorStats.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">No assessments this month.</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
                {data.assessorStats.map((a) => (
                  <li key={a.name} className="flex items-center gap-3 px-4 py-2.5">
                    <ShieldCheck className={cn('h-4 w-4 shrink-0', Math.abs(a.deviation) >= 8 ? 'text-rose-500' : 'text-slate-400')} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{a.name}</p>
                      <p className="text-[10px] text-slate-400">{a.count} assessments</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{a.avgScore}</p>
                      <p className={cn('text-[10px] font-semibold', a.deviation > 0 ? 'text-emerald-600' : a.deviation < 0 ? 'text-rose-600' : 'text-slate-400')}>
                        {a.deviation > 0 ? '+' : ''}{a.deviation} vs avg
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Rating distribution */}
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
        <CardHeader className="pb-2"><CardTitle className="text-sm font-bold">Performance Distribution</CardTitle></CardHeader>
        <CardContent>
          {(() => {
            const dist = data.guards.reduce((acc, g) => { acc[g.rating] = (acc[g.rating] || 0) + 1; return acc }, {} as Record<string, number>)
            const order = ['Outstanding', 'Excellent', 'Good', 'Fair', 'Needs Improvement']
            const total = data.guards.length || 1
            return (
              <div className="space-y-2">
                {order.map((r) => {
                  const n = dist[r] || 0
                  return (
                    <div key={r} className="flex items-center gap-3">
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 w-32 shrink-0">{r}</span>
                      <div className="flex-1 h-5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className={cn('h-full rounded-full', RATING_STYLE[r]?.split(' ')[0])} style={{ width: `${(n / total) * 100}%` }} />
                      </div>
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300 w-8 text-right">{n}</span>
                    </div>
                  )
                })}
              </div>
            )
          })()}
        </CardContent>
      </Card>
    </div>
  )
}

// ─── Leaderboard Tab ────────────────────────────────────────────────────────

function LeaderboardTab({ guards, minAssessments }: { guards: GuardPerf[]; minAssessments: number }) {
  if (guards.length === 0) {
    return <Card><EmptyState icon={Medal} title="No ranked guards" description="Guards appear here once assessments are submitted for the selected month." /></Card>
  }
  return (
    <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left">
                <th className="py-3 px-4 text-[10px] font-bold uppercase tracking-wider text-slate-400">#</th>
                <th className="py-3 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Guard</th>
                <th className="py-3 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 text-center">Assessments</th>
                <th className="py-3 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 text-center">Avg Score</th>
                <th className="py-3 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 text-center">Attendance</th>
                <th className="py-3 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 text-center">Overall</th>
                <th className="py-3 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 text-center">Rating</th>
                <th className="py-3 px-4 text-[10px] font-bold uppercase tracking-wider text-slate-400 text-right">Trend</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {guards.map((g, i) => (
                <tr key={g.guardId} className={cn('hover:bg-slate-50 dark:hover:bg-slate-800/40', !g.eligible && 'opacity-70')}>
                  <td className="py-3 px-4">
                    <span className={cn('inline-flex w-7 h-7 rounded-full items-center justify-center text-xs font-bold',
                      i === 0 ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                      : i === 1 ? 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                      : i === 2 ? 'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800')}>
                      {i + 1}
                    </span>
                  </td>
                  <td className="py-3 px-2">
                    <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      {g.fullName}
                      {!g.eligible && <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-500 font-bold" title={`Needs ${minAssessments} assessments to rank`}>INELIGIBLE</span>}
                    </p>
                    <p className="text-[10px] text-slate-400 font-mono">{g.badgeId}{g.designation ? ` · ${g.designation}` : ''}</p>
                  </td>
                  <td className="py-3 px-2 text-center text-slate-600 dark:text-slate-400">{g.assessmentCount}</td>
                  <td className="py-3 px-2 text-center font-semibold text-slate-800 dark:text-slate-200">{g.assessmentAvg}</td>
                  <td className="py-3 px-2 text-center text-slate-600 dark:text-slate-400">{g.attendancePct !== null ? `${g.attendancePct}%` : '—'}</td>
                  <td className="py-3 px-2 text-center">
                    <span className="text-base font-black text-slate-900 dark:text-white">{g.overall}</span>
                  </td>
                  <td className="py-3 px-2 text-center">
                    <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold', RATING_STYLE[g.rating] || RATING_STYLE.Fair)}>{g.rating}</span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    {g.improvement === null ? <Minus className="h-4 w-4 text-slate-300 inline" />
                      : g.improvement > 0 ? <span className="inline-flex items-center gap-0.5 text-emerald-600 font-bold text-xs"><TrendingUp className="h-3.5 w-3.5" />+{g.improvement}</span>
                      : g.improvement < 0 ? <span className="inline-flex items-center gap-0.5 text-rose-600 font-bold text-xs"><TrendingDown className="h-3.5 w-3.5" />{g.improvement}</span>
                      : <Minus className="h-4 w-4 text-slate-300 inline" />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[10px] text-slate-400 px-4 py-2.5 border-t border-slate-100 dark:border-slate-800">
          Overall = assessment average × 0.85 + attendance × 0.15. Guards need {minAssessments}+ valid assessments to be ranking-eligible.
        </p>
      </CardContent>
    </Card>
  )
}

// ─── Assessments Tab ────────────────────────────────────────────────────────

function AssessmentsTab({
  assessments, loading, statusFilter, setStatusFilter, canReview, pendingReview, onReview,
}: {
  assessments: Assessment[]
  loading: boolean
  statusFilter: string
  setStatusFilter: (v: string) => void
  canReview: boolean
  pendingReview: number
  onReview: (a: Assessment, status: 'FLAGGED' | 'REVIEWED' | 'REJECTED') => void
}) {
  return (
    <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
      <CardHeader className="pb-2 flex flex-row items-center justify-between">
        <CardTitle className="text-sm font-bold flex items-center gap-2">
          Submitted Assessments
          {pendingReview > 0 && (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 font-bold">
              {pendingReview} awaiting review
            </span>
          )}
        </CardTitle>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-8 w-36 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            {['ALL', 'SUBMITTED', 'FLAGGED', 'REVIEWED', 'REJECTED'].map((s) => <SelectItem key={s} value={s}>{s === 'ALL' ? 'All Statuses' : s}</SelectItem>)}
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent className="p-0">
        {loading ? (
          <div className="p-4 space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14 rounded-lg" />)}</div>
        ) : assessments.length === 0 ? (
          <EmptyState icon={ClipboardCheck} title="No assessments" description="Patrol assessments for this month will appear here." />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {assessments.map((a) => (
              <li key={a.id} className="px-4 py-3 flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{a.guard.fullName}</p>
                    <span className="text-[10px] font-mono text-slate-400">{a.guard.badgeId}</span>
                    <span className={cn('px-1.5 py-0.5 rounded text-[9px] font-bold uppercase', ASSESSMENT_STATUS_STYLE[a.status] || ASSESSMENT_STATUS_STYLE.SUBMITTED)}>{a.status}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                    <span>{a.dutyPoint?.name || '—'}</span>
                    <span>·</span>
                    <span>{a.shift?.name || '—'}</span>
                    <span>·</span>
                    <span>{format(new Date(a.assessmentDate), 'MMM d, yyyy')}</span>
                    <span>·</span>
                    <span>by {a.assessedByName}</span>
                    {a.reviewedBy && <span>· reviewed by {a.reviewedBy.name}</span>}
                  </p>
                  {a.comments && <p className="text-xs text-slate-500 mt-1 italic line-clamp-1">“{a.comments}”</p>}
                  {a.reviewNotes && <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">Review: {a.reviewNotes}</p>}
                </div>
                <div className="text-right shrink-0">
                  <p className="text-lg font-black text-slate-900 dark:text-white">{a.totalScore}</p>
                  {canReview && a.status !== 'REJECTED' && (
                    <div className="flex gap-1 mt-1 justify-end">
                      <button onClick={() => onReview(a, 'REVIEWED')} className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40" title="Mark reviewed"><CheckCheck className="h-4 w-4" /></button>
                      <button onClick={() => onReview(a, 'FLAGGED')} className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40" title="Flag"><Flag className="h-4 w-4" /></button>
                      <button onClick={() => onReview(a, 'REJECTED')} className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40" title="Reject"><XCircle className="h-4 w-4" /></button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

// ─── Recognition Tab ────────────────────────────────────────────────────────

function RecognitionTab({
  data, monthLabel, canReview, awardGuardId, setAwardGuardId, awardSaving, onApprove,
}: {
  data: MonthlyData
  monthLabel: string
  canReview: boolean
  awardGuardId: Record<string, string>
  setAwardGuardId: (fn: (prev: Record<string, string>) => Record<string, string>) => void
  awardSaving: string | null
  onApprove: (category: string) => void
}) {
  const awardFor = (cat: string) => data.awards.find((a) => a.category === cat)

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">
        Recommendations are generated automatically for {monthLabel} from verified scores. Management gives final approval.
      </p>
      {AWARD_CATEGORIES.map((cat) => {
        const award = awardFor(cat.key)
        const rec = data.recommendations[cat.key]
        const selectedId = awardGuardId[cat.key] || rec?.guardId || ''
        const eligibleGuards = data.guards.filter((g) => g.eligible)
        return (
          <Card key={cat.key} className={cn('border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80', award && 'border-emerald-300 dark:border-emerald-800')}>
            <CardContent className="p-4">
              <div className="flex items-start gap-3">
                <div className={cn('h-10 w-10 rounded-xl flex items-center justify-center shrink-0',
                  award ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400' : 'bg-amber-100 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400')}>
                  <cat.icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{cat.label}</p>
                    {award && <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 font-bold uppercase">Approved</span>}
                  </div>
                  <p className="text-[11px] text-slate-500">{cat.desc}</p>

                  {award ? (
                    <p className="text-sm mt-2 font-semibold text-emerald-700 dark:text-emerald-300">
                      🏆 {award.guard.fullName} <span className="text-xs font-mono text-slate-400">({award.guard.badgeId})</span>
                      {award.score !== null && <span className="text-xs text-slate-500"> — {award.score}</span>}
                      {award.approvedBy && <span className="text-[10px] text-slate-400 font-normal"> · approved by {award.approvedBy.name}</span>}
                    </p>
                  ) : rec ? (
                    <p className="text-sm mt-2 text-slate-700 dark:text-slate-300">
                      Recommended: <span className="font-bold">{rec.fullName}</span>{' '}
                      <span className="text-xs font-mono text-slate-400">({rec.badgeId})</span>
                      {rec.score !== null && <span className="text-xs text-slate-500"> — {rec.score}</span>}
                    </p>
                  ) : (
                    <p className="text-xs mt-2 text-slate-400">No eligible candidate — not enough verified assessments.</p>
                  )}

                  {canReview && !award && (
                    <div className="flex items-center gap-2 mt-2.5 flex-wrap">
                      {cat.key === 'OUTSTANDING_SERVICE' || !rec ? (
                        <Select value={selectedId} onValueChange={(v) => setAwardGuardId((p) => ({ ...p, [cat.key]: v }))}>
                          <SelectTrigger className="h-8 w-56 text-xs"><SelectValue placeholder="Select guard…" /></SelectTrigger>
                          <SelectContent>
                            {eligibleGuards.map((g) => <SelectItem key={g.guardId} value={g.guardId}>{g.fullName} ({g.overall})</SelectItem>)}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Select value={selectedId} onValueChange={(v) => setAwardGuardId((p) => ({ ...p, [cat.key]: v }))}>
                          <SelectTrigger className="h-8 w-56 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {eligibleGuards.map((g) => <SelectItem key={g.guardId} value={g.guardId}>{g.fullName} ({g.overall})</SelectItem>)}
                          </SelectContent>
                        </Select>
                      )}
                      <Button size="sm" onClick={() => onApprove(cat.key)} disabled={awardSaving === cat.key || !selectedId} className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1">
                        {awardSaving === cat.key ? 'Approving…' : <><CheckCheck className="h-3.5 w-3.5" /> Approve</>}
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
