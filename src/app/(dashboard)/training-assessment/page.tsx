'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { PageHeader } from '@/components/ui/page-header'
import { Breadcrumb } from '@/components/ui/breadcrumb'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { StatusBadge } from '@/components/ui/status-badge'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { NumberTicker } from '@/components/magicui/number-ticker'
import { GraduationCap, Plus, Search, User, Calendar, Award, AlertTriangle, Trash2, Archive } from 'lucide-react'
import { cn } from '@/lib/utils'

interface TrainingRec {
  id: string
  title: string
  provider?: string | null
  category?: string | null
  conductedBy?: string | null
  trainingDate: string
  expiryDate?: string | null
  score?: number | null
  result: string
  remarks?: string | null
  status: string
  recordedByName?: string | null
  guard?: { id: string; fullName: string; badgeId: string; designation?: string | null } | null
  recordedBy?: { id: string; name: string } | null
}

interface GuardOption { id: string; fullName: string; badgeId: string }

const RESULTS = ['COMPLETED', 'PASSED', 'FAILED', 'ONGOING']
const CATEGORIES = ['FIRST_AID', 'FIRE_SAFETY', 'CROWD_CONTROL', 'SECURITY_LAW', 'DRIVER_SAFETY', 'COMMUNICATION', 'OTHER']

const RESULT_STYLE: Record<string, string> = {
  PASSED: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400',
  COMPLETED: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-400',
  ONGOING: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
  FAILED: 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-400',
}

const emptyForm = {
  guardId: '', title: '', provider: '', category: 'OTHER', conductedBy: '',
  date: new Date().toISOString().split('T')[0], expiryDate: '', score: '',
  result: 'COMPLETED' as const, remarks: '',
}

function daysUntil(dateStr?: string | null) {
  if (!dateStr) return null
  return Math.ceil((new Date(dateStr).getTime() - Date.now()) / 86400000)
}

export default function TrainingAssessmentPage() {
  const { data: session } = useSession()
  const isSupervisor = session?.user?.role === 'SUPERVISOR'

  const [records, setRecords] = useState<TrainingRec[]>([])
  const [guards, setGuards] = useState<GuardOption[]>([])
  const [loading, setLoading] = useState(true)
  const [resultFilter, setResultFilter] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState('ACTIVE')
  const [expiringOnly, setExpiringOnly] = useState(false)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<TrainingRec | null>(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (resultFilter !== 'ALL') params.set('result', resultFilter)
      if (statusFilter !== 'ALL') params.set('status', statusFilter)
      if (expiringOnly) params.set('expiringWithin', '90')
      if (search.trim()) params.set('search', search.trim())
      const res = await fetch(`/api/training-records?${params}`, { cache: 'no-store' })
      const data = res.ok ? await res.json() : []
      setRecords(Array.isArray(data) ? data : [])
    } finally {
      setLoading(false)
    }
  }, [resultFilter, statusFilter, expiringOnly, search])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!session) return
    fetch('/api/guards?status=ACTIVE', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setGuards(Array.isArray(d) ? d : []))
      .catch(() => {})
  }, [session])

  const stats = useMemo(() => {
    const active = records.filter((r) => r.status === 'ACTIVE')
    const expiring = active.filter((r) => {
      const d = daysUntil(r.expiryDate)
      return d !== null && d <= 90
    })
    return {
      total: records.length,
      passed: records.filter((r) => r.result === 'PASSED' || r.result === 'COMPLETED').length,
      failed: records.filter((r) => r.result === 'FAILED').length,
      expiring,
    }
  }, [records])

  const openCreate = () => {
    setForm({ ...emptyForm, date: new Date().toISOString().split('T')[0] })
    setCreateOpen(true)
  }

  const submitCreate = async () => {
    if (!form.guardId) { toast.error('Select a guard'); return }
    if (!form.title.trim()) { toast.error('Course title is required'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/training-records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guardId: form.guardId,
          title: form.title,
          provider: form.provider || undefined,
          category: form.category || undefined,
          conductedBy: form.conductedBy || undefined,
          trainingDate: form.date,
          expiryDate: form.expiryDate || undefined,
          score: form.score === '' ? undefined : Number(form.score),
          result: form.result,
          remarks: form.remarks || undefined,
        }),
      })
      if (!res.ok) throw new Error()
      toast.success('Training record saved')
      setCreateOpen(false)
      await load()
    } catch {
      toast.error('Failed to save training record')
    } finally {
      setSaving(false)
    }
  }

  const act = async (id: string, payload: Record<string, any>, msg: string) => {
    setSaving(true)
    try {
      const res = await fetch(`/api/training-records/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error()
      toast.success(msg)
      setSelected(null)
      await load()
    } catch {
      toast.error('Action failed')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (id: string) => {
    if (!confirm('Delete this training record permanently?')) return
    try {
      const res = await fetch(`/api/training-records/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error()
      toast.success('Record deleted')
      setSelected(null)
      await load()
    } catch {
      toast.error('Delete failed')
    }
  }

  const expiryBadge = (r: TrainingRec) => {
    const d = daysUntil(r.expiryDate)
    if (d === null || r.status !== 'ACTIVE') return null
    if (d < 0) return <span className="text-[10px] font-bold text-rose-600">EXPIRED</span>
    if (d <= 30) return <span className="text-[10px] font-bold text-rose-600">EXPIRES {d}d</span>
    if (d <= 90) return <span className="text-[10px] font-bold text-amber-600">EXPIRES {d}d</span>
    return null
  }

  return (
    <div className="space-y-4 sm:space-y-6 font-ibm-plex-sans">
      <Breadcrumb items={[{ label: 'Administration & Insights' }, { label: 'Training & Assessment' }]} backHref="/dashboard" backLabel="Dashboard" />

      <PageHeader
        icon={GraduationCap}
        title="Training & Assessment"
        description="Guard training records, certifications, scores and expiry tracking"
        color="violet"
        stats={[
          { label: 'Records', value: <NumberTicker value={stats.total} /> },
          { label: 'Completed/Passed', value: <NumberTicker value={stats.passed} /> },
          { label: 'Failed', value: <NumberTicker value={stats.failed} />, highlight: stats.failed > 0 },
          { label: 'Expiring ≤90d', value: <NumberTicker value={stats.expiring.length} />, highlight: stats.expiring.length > 0 },
        ]}
        actions={isSupervisor ? (
          <Button onClick={openCreate} className="bg-violet-600 hover:bg-violet-700 text-white shadow-sm gap-2">
            <Plus className="h-4 w-4" /> Record Training
          </Button>
        ) : undefined}
      />

      {/* Filters */}
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
        <CardContent className="p-3 flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search training…" className="pl-9 h-10 text-sm" />
          </div>
          <Select value={resultFilter} onValueChange={setResultFilter}>
            <SelectTrigger className="h-10 w-full sm:w-40 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {['ALL', ...RESULTS].map((s) => <SelectItem key={s} value={s}>{s === 'ALL' ? 'All Results' : s}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-10 w-full sm:w-36 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {['ALL', 'ACTIVE', 'ARCHIVED'].map((s) => <SelectItem key={s} value={s}>{s === 'ALL' ? 'All Records' : s}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button
            variant={expiringOnly ? 'default' : 'outline'}
            size="sm"
            onClick={() => setExpiringOnly((p) => !p)}
            className={cn('h-10 text-xs gap-1.5', expiringOnly && 'bg-amber-600 hover:bg-amber-700 text-white')}
          >
            <AlertTriangle className="h-3.5 w-3.5" /> Expiring ≤90d
          </Button>
        </CardContent>
      </Card>

      {/* List */}
      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
      ) : records.length === 0 ? (
        <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
          <EmptyState icon={GraduationCap} title="No training records" description="Courses, certifications and assessments for guards will appear here." />
        </Card>
      ) : (
        <div className="space-y-2">
          {records.map((r) => (
            <Card
              key={r.id}
              onClick={() => setSelected(r)}
              className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 cursor-pointer hover:shadow-md transition-shadow"
            >
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <div className="h-10 w-10 rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800 flex items-center justify-center shrink-0">
                    <GraduationCap className="h-5 w-5 text-violet-600 dark:text-violet-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{r.title}</p>
                      <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold', RESULT_STYLE[r.result] || RESULT_STYLE.COMPLETED)}>{r.result}</span>
                      {r.score != null && <span className="text-[10px] font-bold text-slate-500">Score: {r.score}%</span>}
                      {expiryBadge(r)}
                      {r.status === 'ARCHIVED' && <StatusBadge status="returned" />}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                      {r.guard?.fullName || 'Unknown guard'} <span className="text-slate-400">({r.guard?.badgeId})</span>
                      {r.category ? ` · ${r.category.replace(/_/g, ' ').toLowerCase()}` : ''}
                      {r.provider ? ` · ${r.provider}` : ''}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1"><Calendar className="h-3 w-3" />{new Date(r.trainingDate).toLocaleDateString()}</span>
                      {r.expiryDate && <span>· expires {new Date(r.expiryDate).toLocaleDateString()}</span>}
                      {(r.recordedByName || r.recordedBy?.name) && <span className="inline-flex items-center gap-1"><User className="h-3 w-3" />by {r.recordedByName || r.recordedBy?.name}</span>}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Record Training</DialogTitle>
            <DialogDescription>Log a course, certification or assessment for a guard.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Guard *</Label>
                <Select value={form.guardId} onValueChange={(v) => setForm({ ...form, guardId: v })}>
                  <SelectTrigger className="h-10 mt-1"><SelectValue placeholder="Select guard" /></SelectTrigger>
                  <SelectContent>{guards.map((g) => <SelectItem key={g.id} value={g.id}>{g.fullName} ({g.badgeId})</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Date</Label>
                <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="h-10 mt-1" />
              </div>
            </div>
            <div>
              <Label className="text-xs">Course / Certification Title *</Label>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Fire Safety & Evacuation" className="h-10 mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Category</Label>
                <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                  <SelectTrigger className="h-10 mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c.replace(/_/g, ' ')}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Result</Label>
                <Select value={form.result} onValueChange={(v: any) => setForm({ ...form, result: v })}>
                  <SelectTrigger className="h-10 mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>{RESULTS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label className="text-xs">Provider</Label>
                <Input value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} placeholder="e.g. NADMO" className="h-10 mt-1" />
              </div>
              <div>
                <Label className="text-xs">Conducted By</Label>
                <Input value={form.conductedBy} onChange={(e) => setForm({ ...form, conductedBy: e.target.value })} placeholder="Instructor" className="h-10 mt-1" />
              </div>
              <div>
                <Label className="text-xs">Score %</Label>
                <Input type="number" min={0} max={100} value={form.score} onChange={(e) => setForm({ ...form, score: e.target.value })} placeholder="—" className="h-10 mt-1" />
              </div>
            </div>
            <div>
              <Label className="text-xs">Expiry Date (certifications)</Label>
              <Input type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} className="h-10 mt-1" />
            </div>
            <div>
              <Label className="text-xs">Remarks</Label>
              <Textarea value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} rows={2} className="mt-1" placeholder="Notes, certificate number, refresher due…" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={submitCreate} disabled={saving} className="bg-violet-600 hover:bg-violet-700 text-white">
              {saving ? 'Saving…' : 'Save Record'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Detail Dialog */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="sm:max-w-lg">
          {selected && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2 flex-wrap">
                  <DialogTitle>{selected.title}</DialogTitle>
                  <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold', RESULT_STYLE[selected.result] || RESULT_STYLE.COMPLETED)}>{selected.result}</span>
                  {selected.status === 'ARCHIVED' && <StatusBadge status="returned" />}
                </div>
                <DialogDescription>
                  {selected.guard?.fullName} ({selected.guard?.badgeId}) · {new Date(selected.trainingDate).toLocaleDateString()}
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-slate-300">
                <span>Category: <b>{selected.category?.replace(/_/g, ' ') || '—'}</b></span>
                <span>Provider: <b>{selected.provider || '—'}</b></span>
                <span>Conducted by: <b>{selected.conductedBy || '—'}</b></span>
                <span>Score: <b>{selected.score != null ? `${selected.score}%` : '—'}</b></span>
                <span>Expiry: <b>{selected.expiryDate ? new Date(selected.expiryDate).toLocaleDateString() : '—'}</b></span>
                <span>Recorded by: <b>{selected.recordedByName || selected.recordedBy?.name || '—'}</b></span>
              </div>
              {selected.remarks && (
                <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 rounded-lg p-3 whitespace-pre-wrap">{selected.remarks}</p>
              )}

              <DialogFooter className="flex-wrap gap-2">
                {isSupervisor && (
                  <>
                    <Button variant="outline" size="sm" className="text-rose-600 border-rose-200 hover:bg-rose-50" onClick={() => remove(selected.id)}>
                      <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete
                    </Button>
                    {selected.status === 'ACTIVE' ? (
                      <Button size="sm" variant="outline" disabled={saving} onClick={() => act(selected.id, { action: 'archive' }, 'Record archived')} className="gap-1.5">
                        <Archive className="h-3.5 w-3.5" /> Archive
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" disabled={saving} onClick={() => act(selected.id, { action: 'restore' }, 'Record restored')} className="gap-1.5">
                        <Award className="h-3.5 w-3.5" /> Restore
                      </Button>
                    )}
                  </>
                )}
                <Button variant="outline" onClick={() => setSelected(null)}>Close</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
