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
import {
  ShieldAlert, Plus, Search, MapPin, User, Clock, CheckCircle2,
  AlertTriangle, Siren, Info, Trash2, UserCheck, MessageSquare,
} from 'lucide-react'
import { cn } from '@/lib/utils'

interface Incident {
  id: string
  title: string
  summary: string
  description?: string | null
  category?: string | null
  severity: 'INFO' | 'WARNING' | 'CRITICAL'
  status: 'REPORTED' | 'INVESTIGATING' | 'RESPONDING' | 'RESOLVED' | 'CLOSED'
  incidentDate: string
  date?: string
  shiftId?: string | null
  shift?: { id: string; name: string } | null
  dutyPointId?: string | null
  dutyPoint?: { id: string; name: string } | null
  dutyPointName?: string | null
  guardId?: string | null
  guard?: { id: string; fullName: string; badgeId: string } | null
  guardName?: string | null
  reportedById?: string | null
  reportedByName?: string | null
  reportedBy?: { id: string; name: string } | null
  assignedToId?: string | null
  assignedTo?: { id: string; name: string } | null
  assignedGuardId?: string | null
  assignedGuard?: { id: string; fullName: string; badgeId: string } | null
  respondedAt?: string | null
  responseNotes?: string | null
  resolvedAt?: string | null
  resolutionNotes?: string | null
  closedAt?: string | null
  createdAt: string
}

interface Option { id: string; name: string }
interface GuardOption { id: string; fullName: string; badgeId: string }

const SEVERITY_ICON = { INFO: Info, WARNING: AlertTriangle, CRITICAL: Siren } as const
const SEVERITY_STYLE: Record<string, string> = {
  INFO: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950 dark:text-blue-400 dark:border-blue-800',
  WARNING: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-400 dark:border-amber-800',
  CRITICAL: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950 dark:text-rose-400 dark:border-rose-800',
}
const NEXT_STATUS: Record<string, { label: string; to: string }[]> = {
  REPORTED: [{ label: 'Start Investigation', to: 'INVESTIGATING' }],
  INVESTIGATING: [{ label: 'Dispatch Response', to: 'RESPONDING' }, { label: 'Mark Resolved', to: 'RESOLVED' }],
  RESPONDING: [{ label: 'Mark Resolved', to: 'RESOLVED' }],
  RESOLVED: [{ label: 'Close', to: 'CLOSED' }, { label: 'Reopen', to: 'INVESTIGATING' }],
  CLOSED: [{ label: 'Reopen', to: 'INVESTIGATING' }],
}

const emptyForm = {
  title: '', summary: '', description: '', category: '', severity: 'INFO' as const,
  date: new Date().toISOString().split('T')[0], shiftId: '', dutyPointId: '', guardId: '',
}

export default function IncidentsPage() {
  const { data: session } = useSession()
  const isSupervisor = session?.user?.role === 'SUPERVISOR'

  const [incidents, setIncidents] = useState<Incident[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [severityFilter, setSeverityFilter] = useState('ALL')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Incident | null>(null)

  const [shifts, setShifts] = useState<Option[]>([])
  const [dutyPoints, setDutyPoints] = useState<Option[]>([])
  const [guards, setGuards] = useState<GuardOption[]>([])
  const [users, setUsers] = useState<Option[]>([])

  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [detailNotes, setDetailNotes] = useState('')
  const [assignUserId, setAssignUserId] = useState('')
  const [assignGuardId, setAssignGuardId] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (statusFilter !== 'ALL') params.set('status', statusFilter)
      if (severityFilter !== 'ALL') params.set('severity', severityFilter)
      if (search.trim()) params.set('search', search.trim())
      const res = await fetch(`/api/incidents?${params}`, { cache: 'no-store' })
      const data = res.ok ? await res.json() : []
      setIncidents(Array.isArray(data) ? data : [])
    } finally {
      setLoading(false)
    }
  }, [statusFilter, severityFilter, search])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!session) return
    fetch('/api/shifts', { cache: 'no-store' }).then((r) => r.ok ? r.json() : []).then((d) => setShifts(Array.isArray(d) ? d : [])).catch(() => {})
    fetch('/api/duty-points', { cache: 'no-store' }).then((r) => r.ok ? r.json() : []).then((d) => setDutyPoints(Array.isArray(d) ? d.map((x: any) => ({ id: x.id, name: x.name })) : [])).catch(() => {})
    fetch('/api/guards?status=ACTIVE', { cache: 'no-store' }).then((r) => r.ok ? r.json() : []).then((d) => setGuards(Array.isArray(d) ? d : [])).catch(() => {})
    if (isSupervisor) {
      fetch('/api/users', { cache: 'no-store' }).then((r) => r.ok ? r.json() : []).then((d) => {
        const list = Array.isArray(d) ? d : d?.users || []
        setUsers(list.filter((u: any) => u.isActive !== false).map((u: any) => ({ id: u.id, name: u.name })))
      }).catch(() => {})
    }
  }, [session, isSupervisor])

  const stats = useMemo(() => {
    const open = incidents.filter((i) => !['RESOLVED', 'CLOSED'].includes(i.status))
    return {
      total: incidents.length,
      open: open.length,
      critical: open.filter((i) => i.severity === 'CRITICAL').length,
      investigating: incidents.filter((i) => i.status === 'INVESTIGATING' || i.status === 'RESPONDING').length,
      resolved: incidents.filter((i) => i.status === 'RESOLVED' || i.status === 'CLOSED').length,
    }
  }, [incidents])

  const openCreate = () => {
    setForm({ ...emptyForm, date: new Date().toISOString().split('T')[0] })
    setCreateOpen(true)
  }

  const submitCreate = async () => {
    if (!form.summary.trim()) { toast.error('Summary is required'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: form.title || undefined,
          summary: form.summary,
          description: form.description || undefined,
          category: form.category || undefined,
          severity: form.severity,
          date: form.date,
          shiftId: form.shiftId || undefined,
          dutyPointId: form.dutyPointId || undefined,
          guardId: form.guardId || undefined,
        }),
      })
      if (!res.ok) throw new Error()
      toast.success('Incident logged')
      setCreateOpen(false)
      await load()
    } catch {
      toast.error('Failed to log incident')
    } finally {
      setSaving(false)
    }
  }

  const patchIncident = async (id: string, payload: Record<string, any>, successMsg?: string) => {
    try {
      const res = await fetch(`/api/incidents/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error()
      if (successMsg) toast.success(successMsg)
      await load()
      if (selected?.id === id) {
        const fresh = await fetch(`/api/incidents/${id}`, { cache: 'no-store' })
        if (fresh.ok) setSelected(await fresh.json())
      }
    } catch {
      toast.error('Action failed')
    }
  }

  const removeIncident = async (id: string) => {
    if (!confirm('Delete this incident permanently?')) return
    try {
      const res = await fetch(`/api/incidents?id=${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error()
      toast.success('Incident deleted')
      setSelected(null)
      await load()
    } catch {
      toast.error('Delete failed')
    }
  }

  const openDetail = (inc: Incident) => {
    setSelected(inc)
    setDetailNotes(inc.resolutionNotes || inc.responseNotes || '')
    setAssignUserId(inc.assignedToId || '')
    setAssignGuardId(inc.assignedGuardId || '')
  }

  const sevBadge = (sev: string) => (
    <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border', SEVERITY_STYLE[sev] || SEVERITY_STYLE.INFO)}>
      {sev}
    </span>
  )

  return (
    <div className="space-y-4 sm:space-y-6 font-ibm-plex-sans">
      <Breadcrumb items={[{ label: 'Operations & Response' }, { label: 'Incident Management' }]} backHref="/dashboard" backLabel="Dashboard" />

      <PageHeader
        icon={ShieldAlert}
        title="Incident Management"
        description="Log, track, investigate and resolve security incidents"
        color="rose"
        stats={[
          { label: 'Open', value: <NumberTicker value={stats.open} />, highlight: stats.open > 0 },
          { label: 'Critical', value: <NumberTicker value={stats.critical} />, highlight: stats.critical > 0 },
          { label: 'In Progress', value: <NumberTicker value={stats.investigating} /> },
          { label: 'Resolved', value: <NumberTicker value={stats.resolved} /> },
        ]}
        actions={isSupervisor ? (
          <Button onClick={openCreate} className="bg-rose-600 hover:bg-rose-700 text-white shadow-sm gap-2">
            <Plus className="h-4 w-4" /> Log Incident
          </Button>
        ) : undefined}
      />

      {/* Filters */}
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
        <CardContent className="p-3 flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search incidents…" className="pl-9 h-10 text-sm" />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-10 w-full sm:w-44 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {['ALL', 'REPORTED', 'INVESTIGATING', 'RESPONDING', 'RESOLVED', 'CLOSED'].map((s) => (
                <SelectItem key={s} value={s}>{s === 'ALL' ? 'All Statuses' : s.replace('_', ' ')}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={severityFilter} onValueChange={setSeverityFilter}>
            <SelectTrigger className="h-10 w-full sm:w-36 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {['ALL', 'INFO', 'WARNING', 'CRITICAL'].map((s) => (
                <SelectItem key={s} value={s}>{s === 'ALL' ? 'All Severities' : s}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* List */}
      {loading ? (
        <div className="space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)}</div>
      ) : incidents.length === 0 ? (
        <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
          <EmptyState icon={ShieldAlert} title="No incidents found" description="Logged incidents will appear here." />
        </Card>
      ) : (
        <div className="space-y-2">
          {incidents.map((inc) => {
            const SevIcon = SEVERITY_ICON[inc.severity] || Info
            return (
              <Card
                key={inc.id}
                onClick={() => openDetail(inc)}
                className={cn(
                  'border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 cursor-pointer hover:shadow-md transition-shadow',
                  inc.severity === 'CRITICAL' && !['RESOLVED', 'CLOSED'].includes(inc.status) && 'border-rose-300/70 dark:border-rose-800/60'
                )}
              >
                <CardContent className="p-4 flex items-start gap-3">
                  <div className={cn('h-10 w-10 rounded-xl flex items-center justify-center shrink-0', SEVERITY_STYLE[inc.severity]?.split(' ').slice(0, 2).join(' '))}>
                    <SevIcon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{inc.title}</p>
                      {sevBadge(inc.severity)}
                      <StatusBadge status={inc.status === 'REPORTED' ? 'pending' : inc.status === 'INVESTIGATING' ? 'issued' : inc.status === 'RESPONDING' ? 'in progress' : inc.status === 'RESOLVED' ? 'completed' : 'returned'} />
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{inc.summary}</p>
                    <p className="text-[10px] text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{inc.date || new Date(inc.incidentDate).toISOString().split('T')[0]}</span>
                      {inc.shift?.name && <span>· {inc.shift.name}</span>}
                      {(inc.dutyPoint?.name || inc.dutyPointName) && <span className="inline-flex items-center gap-0.5"><MapPin className="h-3 w-3" />{inc.dutyPoint?.name || inc.dutyPointName}</span>}
                      {(inc.guard?.fullName || inc.guardName) && <span className="inline-flex items-center gap-0.5"><User className="h-3 w-3" />{inc.guard?.fullName || inc.guardName}</span>}
                      {(inc.assignedGuard || inc.assignedTo) && (
                        <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                          <UserCheck className="h-3 w-3" />
                          {inc.assignedGuard?.fullName || inc.assignedTo?.name}
                        </span>
                      )}
                    </p>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Create Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Log Incident</DialogTitle>
            <DialogDescription>Record a security incident for investigation and response.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Date</Label>
                <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="h-10 mt-1" />
              </div>
              <div>
                <Label className="text-xs">Shift</Label>
                <Select value={form.shiftId} onValueChange={(v) => setForm({ ...form, shiftId: v })}>
                  <SelectTrigger className="h-10 mt-1"><SelectValue placeholder="Select shift" /></SelectTrigger>
                  <SelectContent>{shifts.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Severity</Label>
                <Select value={form.severity} onValueChange={(v: any) => setForm({ ...form, severity: v })}>
                  <SelectTrigger className="h-10 mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INFO">INFO</SelectItem>
                    <SelectItem value="WARNING">WARNING</SelectItem>
                    <SelectItem value="CRITICAL">CRITICAL</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Category</Label>
                <Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="e.g. Theft, Intrusion" className="h-10 mt-1" />
              </div>
            </div>
            <div>
              <Label className="text-xs">Title</Label>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Short title (optional)" className="h-10 mt-1" />
            </div>
            <div>
              <Label className="text-xs">Summary *</Label>
              <Textarea value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} placeholder="What happened?" rows={3} className="mt-1" />
            </div>
            <div>
              <Label className="text-xs">Description</Label>
              <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Additional details…" rows={2} className="mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Duty Point</Label>
                <Select value={form.dutyPointId} onValueChange={(v) => setForm({ ...form, dutyPointId: v })}>
                  <SelectTrigger className="h-10 mt-1"><SelectValue placeholder="Select post" /></SelectTrigger>
                  <SelectContent>{dutyPoints.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Involved Guard</Label>
                <Select value={form.guardId} onValueChange={(v) => setForm({ ...form, guardId: v })}>
                  <SelectTrigger className="h-10 mt-1"><SelectValue placeholder="Select guard" /></SelectTrigger>
                  <SelectContent>{guards.map((g) => <SelectItem key={g.id} value={g.id}>{g.fullName}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={submitCreate} disabled={saving} className="bg-rose-600 hover:bg-rose-700 text-white">
              {saving ? 'Saving…' : 'Log Incident'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Detail Dialog */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="sm:max-w-xl">
          {selected && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2 flex-wrap">
                  <DialogTitle>{selected.title}</DialogTitle>
                  {sevBadge(selected.severity)}
                  <StatusBadge status={selected.status === 'REPORTED' ? 'pending' : selected.status === 'INVESTIGATING' ? 'issued' : selected.status === 'RESPONDING' ? 'in progress' : selected.status === 'RESOLVED' ? 'completed' : 'returned'} />
                </div>
                <DialogDescription>
                  Reported {new Date(selected.createdAt).toLocaleString()}
                  {selected.reportedByName || selected.reportedBy?.name ? ` by ${selected.reportedByName || selected.reportedBy?.name}` : ''}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 text-sm">
                <p className="text-slate-700 dark:text-slate-300">{selected.summary}</p>
                {selected.description && <p className="text-xs text-slate-500">{selected.description}</p>}
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-slate-500">
                  <span>Date: <b className="text-slate-700 dark:text-slate-300">{selected.date || new Date(selected.incidentDate).toISOString().split('T')[0]}</b></span>
                  <span>Shift: <b className="text-slate-700 dark:text-slate-300">{selected.shift?.name || '—'}</b></span>
                  <span>Post: <b className="text-slate-700 dark:text-slate-300">{selected.dutyPoint?.name || selected.dutyPointName || '—'}</b></span>
                  <span>Guard: <b className="text-slate-700 dark:text-slate-300">{selected.guard?.fullName || selected.guardName || '—'}</b></span>
                  <span>Category: <b className="text-slate-700 dark:text-slate-300">{selected.category || '—'}</b></span>
                  <span>Investigator: <b className="text-slate-700 dark:text-slate-300">{selected.assignedTo?.name || '—'}</b></span>
                  <span>Responder: <b className="text-slate-700 dark:text-slate-300">{selected.assignedGuard?.fullName || '—'}</b></span>
                  {selected.respondedAt && <span>Responded: <b className="text-slate-700 dark:text-slate-300">{new Date(selected.respondedAt).toLocaleString()}</b></span>}
                  {selected.resolvedAt && <span>Resolved: <b className="text-slate-700 dark:text-slate-300">{new Date(selected.resolvedAt).toLocaleString()}</b></span>}
                </div>
                {selected.responseNotes && (
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3 text-xs">
                    <p className="font-semibold text-slate-600 dark:text-slate-300 mb-1 flex items-center gap-1"><MessageSquare className="h-3 w-3" /> Response notes</p>
                    <p className="text-slate-600 dark:text-slate-400">{selected.responseNotes}</p>
                  </div>
                )}
                {selected.resolutionNotes && (
                  <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs">
                    <p className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1 flex items-center gap-1"><CheckCircle2 className="h-3 w-3" /> Resolution</p>
                    <p className="text-slate-600 dark:text-slate-400">{selected.resolutionNotes}</p>
                  </div>
                )}
              </div>

              {isSupervisor && (
                <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-xs">Assign Investigator</Label>
                      <Select value={assignUserId} onValueChange={setAssignUserId}>
                        <SelectTrigger className="h-9 mt-1 text-xs"><SelectValue placeholder="Select user" /></SelectTrigger>
                        <SelectContent>{users.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs">Assign Responder (Guard)</Label>
                      <Select value={assignGuardId} onValueChange={setAssignGuardId}>
                        <SelectTrigger className="h-9 mt-1 text-xs"><SelectValue placeholder="Select guard" /></SelectTrigger>
                        <SelectContent>{guards.map((g) => <SelectItem key={g.id} value={g.id}>{g.fullName}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs">Notes</Label>
                    <Textarea value={detailNotes} onChange={(e) => setDetailNotes(e.target.value)} rows={2} className="mt-1 text-xs" placeholder="Response / resolution notes…" />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm" variant="outline"
                      onClick={() => patchIncident(selected.id, { assignedToId: assignUserId || null, assignedGuardId: assignGuardId || null }, 'Assignment saved')}
                    >Save Assignment</Button>
                    {(NEXT_STATUS[selected.status] || []).map((n) => (
                      <Button
                        key={n.to} size="sm"
                        className={cn(
                          n.to === 'RESOLVED' || n.to === 'CLOSED' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' :
                          n.to === 'RESPONDING' ? 'bg-amber-600 hover:bg-amber-700 text-white' :
                          'bg-slate-700 hover:bg-slate-600 text-white'
                        )}
                        onClick={() => patchIncident(selected.id, {
                          action: n.to === 'RESPONDING' ? 'respond' : n.to === 'RESOLVED' ? 'resolve' : n.to === 'CLOSED' ? 'close' : n.to === 'INVESTIGATING' ? 'reopen' : 'update_status',
                          status: n.to,
                          ...(detailNotes ? (n.to === 'RESOLVED' ? { resolutionNotes: detailNotes } : n.to === 'RESPONDING' ? { responseNotes: detailNotes } : {}) : {}),
                        }, `Marked ${n.to.replace('_', ' ').toLowerCase()}`)}
                      >{n.label}</Button>
                    ))}
                    <Button size="sm" variant="ghost" className="text-rose-600 hover:bg-rose-50 ml-auto" onClick={() => removeIncident(selected.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
