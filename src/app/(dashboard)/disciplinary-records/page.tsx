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
import { Gavel, Plus, Search, User, Calendar, AlertTriangle, CheckCircle2, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'

interface DiscRecord {
  id: string
  category: string
  severity: string
  incidentDate: string
  description: string
  actionTaken?: string | null
  status: string
  issuedByName?: string | null
  guard?: { id: string; fullName: string; badgeId: string; designation?: string | null } | null
  issuedBy?: { id: string; name: string } | null
}

interface GuardOption { id: string; fullName: string; badgeId: string }

const CATEGORIES = ['LATE_ARRIVAL', 'ABSENTEEISM', 'MISCONDUCT', 'INSUBORDINATION', 'PROPERTY_DAMAGE', 'UNIFORM', 'OTHER']
const SEVERITIES = ['MINOR', 'MODERATE', 'SERIOUS', 'GRAVE']

const SEV_STYLE: Record<string, string> = {
  MINOR: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  MODERATE: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
  SERIOUS: 'bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-400',
  GRAVE: 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-400',
}

const STATUS_MAP: Record<string, string> = { ACTIVE: 'issued', RESOLVED: 'completed', CLOSED: 'returned' }
const NEXT_ACTION: Record<string, { label: string; to: string }[]> = {
  ACTIVE: [{ label: 'Resolve', to: 'RESOLVED' }, { label: 'Close', to: 'CLOSED' }],
  RESOLVED: [{ label: 'Reopen', to: 'ACTIVE' }],
  CLOSED: [{ label: 'Reopen', to: 'ACTIVE' }],
}

const emptyForm = { guardId: '', category: 'MISCONDUCT', severity: 'MINOR' as const, date: new Date().toISOString().split('T')[0], description: '', actionTaken: '' }

export default function DisciplinaryRecordsPage() {
  const { data: session } = useSession()
  const isSupervisor = session?.user?.role === 'SUPERVISOR'

  const [records, setRecords] = useState<DiscRecord[]>([])
  const [guards, setGuards] = useState<GuardOption[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [severityFilter, setSeverityFilter] = useState('ALL')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<DiscRecord | null>(null)

  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [actionTakenEdit, setActionTakenEdit] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (statusFilter !== 'ALL') params.set('status', statusFilter)
      if (severityFilter !== 'ALL') params.set('severity', severityFilter)
      if (search.trim()) params.set('search', search.trim())
      const res = await fetch(`/api/disciplinary-records?${params}`, { cache: 'no-store' })
      const data = res.ok ? await res.json() : []
      setRecords(Array.isArray(data) ? data : [])
    } finally {
      setLoading(false)
    }
  }, [statusFilter, severityFilter, search])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!session) return
    fetch('/api/guards?status=ACTIVE', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setGuards(Array.isArray(d) ? d : []))
      .catch(() => {})
  }, [session])

  const stats = useMemo(() => ({
    total: records.length,
    active: records.filter((r) => r.status === 'ACTIVE').length,
    serious: records.filter((r) => r.severity === 'SERIOUS' || r.severity === 'GRAVE').length,
    resolved: records.filter((r) => r.status !== 'ACTIVE').length,
  }), [records])

  const openCreate = () => {
    setForm({ ...emptyForm, date: new Date().toISOString().split('T')[0] })
    setCreateOpen(true)
  }

  const submitCreate = async () => {
    if (!form.guardId) { toast.error('Select a guard'); return }
    if (!form.description.trim()) { toast.error('Description is required'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/disciplinary-records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guardId: form.guardId,
          category: form.category,
          severity: form.severity,
          incidentDate: form.date,
          description: form.description,
          actionTaken: form.actionTaken || undefined,
        }),
      })
      if (!res.ok) throw new Error()
      toast.success('Disciplinary record created')
      setCreateOpen(false)
      await load()
    } catch {
      toast.error('Failed to create record')
    } finally {
      setSaving(false)
    }
  }

  const act = async (id: string, payload: Record<string, any>, msg: string) => {
    setSaving(true)
    try {
      const res = await fetch(`/api/disciplinary-records/${id}`, {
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
    if (!confirm('Delete this disciplinary record permanently?')) return
    try {
      const res = await fetch(`/api/disciplinary-records/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error()
      toast.success('Record deleted')
      setSelected(null)
      await load()
    } catch {
      toast.error('Delete failed')
    }
  }

  const openDetail = (r: DiscRecord) => {
    setSelected(r)
    setActionTakenEdit(r.actionTaken || '')
  }

  return (
    <div className="space-y-4 sm:space-y-6 font-ibm-plex-sans">
      <Breadcrumb items={[{ label: 'Administration & Insights' }, { label: 'Disciplinary Records' }]} backHref="/dashboard" backLabel="Dashboard" />

      <PageHeader
        icon={Gavel}
        title="Disciplinary Records"
        description="Formal disciplinary actions, hearings and corrective measures for guards"
        color="rose"
        stats={[
          { label: 'Records', value: <NumberTicker value={stats.total} /> },
          { label: 'Active', value: <NumberTicker value={stats.active} />, highlight: stats.active > 0 },
          { label: 'Serious+', value: <NumberTicker value={stats.serious} />, highlight: stats.serious > 0 },
          { label: 'Closed', value: <NumberTicker value={stats.resolved} /> },
        ]}
        actions={isSupervisor ? (
          <Button onClick={openCreate} className="bg-rose-600 hover:bg-rose-700 text-white shadow-sm gap-2">
            <Plus className="h-4 w-4" /> New Record
          </Button>
        ) : undefined}
      />

      {/* Filters */}
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
        <CardContent className="p-3 flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search records…" className="pl-9 h-10 text-sm" />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-10 w-full sm:w-40 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {['ALL', 'ACTIVE', 'RESOLVED', 'CLOSED'].map((s) => <SelectItem key={s} value={s}>{s === 'ALL' ? 'All Statuses' : s}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={severityFilter} onValueChange={setSeverityFilter}>
            <SelectTrigger className="h-10 w-full sm:w-40 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {['ALL', ...SEVERITIES].map((s) => <SelectItem key={s} value={s}>{s === 'ALL' ? 'All Severities' : s}</SelectItem>)}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* List */}
      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
      ) : records.length === 0 ? (
        <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
          <EmptyState icon={Gavel} title="No disciplinary records" description="Formal actions taken against guards will appear here." />
        </Card>
      ) : (
        <div className="space-y-2">
          {records.map((r) => (
            <Card
              key={r.id}
              onClick={() => openDetail(r)}
              className={cn(
                'border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 cursor-pointer hover:shadow-md transition-shadow',
                (r.severity === 'SERIOUS' || r.severity === 'GRAVE') && r.status === 'ACTIVE' && 'border-rose-300/70 dark:border-rose-800/60'
              )}
            >
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <div className={cn('h-10 w-10 rounded-xl flex items-center justify-center shrink-0', SEV_STYLE[r.severity]?.split(' ').slice(0, 2).join(' '))}>
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{r.guard?.fullName || 'Unknown guard'}</p>
                      <span className="text-[10px] text-slate-400">{r.guard?.badgeId}</span>
                      <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold', SEV_STYLE[r.severity] || SEV_STYLE.MINOR)}>{r.severity}</span>
                      <StatusBadge status={STATUS_MAP[r.status] || 'pending'} />
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                      <b>{r.category.replace(/_/g, ' ')}</b> — {r.description}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1"><Calendar className="h-3 w-3" />{new Date(r.incidentDate).toLocaleDateString()}</span>
                      {(r.actionTaken || r.issuedByName || r.issuedBy?.name) && (
                        <span className="inline-flex items-center gap-1"><User className="h-3 w-3" />by {r.issuedByName || r.issuedBy?.name || '—'}</span>
                      )}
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
            <DialogTitle>New Disciplinary Record</DialogTitle>
            <DialogDescription>Record a formal disciplinary action against a guard.</DialogDescription>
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
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Category</Label>
                <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                  <SelectTrigger className="h-10 mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c.replace(/_/g, ' ')}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Severity</Label>
                <Select value={form.severity} onValueChange={(v: any) => setForm({ ...form, severity: v })}>
                  <SelectTrigger className="h-10 mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>{SEVERITIES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs">Description *</Label>
              <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} className="mt-1" placeholder="What happened? Include dates, witnesses, prior warnings…" />
            </div>
            <div>
              <Label className="text-xs">Action Taken</Label>
              <Textarea value={form.actionTaken} onChange={(e) => setForm({ ...form, actionTaken: e.target.value })} rows={2} className="mt-1" placeholder="Warning issued, suspension, hearing outcome…" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={submitCreate} disabled={saving} className="bg-rose-600 hover:bg-rose-700 text-white">
              {saving ? 'Saving…' : 'Create Record'}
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
                  <DialogTitle>{selected.guard?.fullName || 'Guard'}</DialogTitle>
                  <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold', SEV_STYLE[selected.severity] || SEV_STYLE.MINOR)}>{selected.severity}</span>
                  <StatusBadge status={STATUS_MAP[selected.status] || 'pending'} />
                </div>
                <DialogDescription>
                  {selected.category.replace(/_/g, ' ')} · {new Date(selected.incidentDate).toLocaleDateString()}
                  {selected.issuedByName || selected.issuedBy?.name ? ` · by ${selected.issuedByName || selected.issuedBy?.name}` : ''}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 text-sm">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Incident</p>
                  <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap bg-slate-50 dark:bg-slate-800/60 rounded-lg p-3 text-xs">{selected.description}</p>
                </div>
                {isSupervisor && selected.status === 'ACTIVE' && (
                  <div>
                    <Label className="text-xs">Action Taken</Label>
                    <Textarea value={actionTakenEdit} onChange={(e) => setActionTakenEdit(e.target.value)} rows={2} className="mt-1" placeholder="Record the corrective action…" />
                  </div>
                )}
                {selected.actionTaken && selected.status !== 'ACTIVE' && (
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-600 mb-1">Action Taken</p>
                    <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap bg-emerald-50 dark:bg-emerald-950/30 rounded-lg p-3 text-xs">{selected.actionTaken}</p>
                  </div>
                )}
              </div>

              <DialogFooter className="flex-wrap gap-2">
                {isSupervisor && (
                  <>
                    <Button variant="outline" size="sm" className="text-rose-600 border-rose-200 hover:bg-rose-50" onClick={() => remove(selected.id)}>
                      <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete
                    </Button>
                    {(NEXT_ACTION[selected.status] || []).map((a) => (
                      <Button
                        key={a.to}
                        size="sm"
                        variant={a.to === 'CLOSED' ? 'outline' : 'default'}
                        disabled={saving}
                        onClick={() => act(selected.id, {
                          status: a.to,
                          ...(actionTakenEdit !== (selected.actionTaken || '') ? { actionTaken: actionTakenEdit } : {}),
                        }, `Record ${a.to.toLowerCase()}`)}
                        className={a.to === 'RESOLVED' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : ''}
                      >
                        {a.label === 'Resolve' && <CheckCircle2 className="h-3.5 w-3.5 mr-1" />}
                        {a.label}
                      </Button>
                    ))}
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
