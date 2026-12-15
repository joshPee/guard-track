'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { PageHeader } from '@/components/ui/page-header'
import { Breadcrumb } from '@/components/ui/breadcrumb'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { NumberTicker } from '@/components/magicui/number-ticker'
import { Siren, MapPin, User, Truck, CheckCircle2, Clock, Flame } from 'lucide-react'
import { cn } from '@/lib/utils'

interface Incident {
  id: string
  title: string
  summary: string
  severity: 'INFO' | 'WARNING' | 'CRITICAL'
  status: 'REPORTED' | 'INVESTIGATING' | 'RESPONDING' | 'RESOLVED' | 'CLOSED'
  incidentDate: string
  date?: string
  shift?: { id: string; name: string } | null
  dutyPoint?: { id: string; name: string } | null
  dutyPointName?: string | null
  guard?: { id: string; fullName: string; badgeId: string } | null
  guardName?: string | null
  assignedGuard?: { id: string; fullName: string; badgeId: string } | null
  assignedGuardId?: string | null
  assignedTo?: { id: string; name: string } | null
  respondedAt?: string | null
  responseNotes?: string | null
}

interface GuardOption { id: string; fullName: string; badgeId: string }

const COLUMNS: { key: string; label: string; statuses: string[] }[] = [
  { key: 'REPORTED', label: 'Awaiting Dispatch', statuses: ['REPORTED'] },
  { key: 'INVESTIGATING', label: 'Investigating', statuses: ['INVESTIGATING'] },
  { key: 'RESPONDING', label: 'Response Active', statuses: ['RESPONDING'] },
]

const SEV_DOT: Record<string, string> = {
  INFO: 'bg-blue-500',
  WARNING: 'bg-amber-500',
  CRITICAL: 'bg-rose-500',
}

export default function ResponseOperationsPage() {
  const { data: session } = useSession()
  const isSupervisor = session?.user?.role === 'SUPERVISOR'

  const [incidents, setIncidents] = useState<Incident[]>([])
  const [guards, setGuards] = useState<GuardOption[]>([])
  const [loading, setLoading] = useState(true)
  const [dispatchTarget, setDispatchTarget] = useState<Incident | null>(null)
  const [resolveTarget, setResolveTarget] = useState<Incident | null>(null)
  const [guardId, setGuardId] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/incidents?status=ALL', { cache: 'no-store' })
      const data = res.ok ? await res.json() : []
      setIncidents(Array.isArray(data) ? data : [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!session) return
    fetch('/api/guards?status=ACTIVE', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setGuards(Array.isArray(d) ? d : []))
      .catch(() => {})
  }, [session])

  const { columns, stats } = useMemo(() => {
    const active = incidents.filter((i) => !['RESOLVED', 'CLOSED'].includes(i.status))
    const cols = COLUMNS.map((c) => ({
      ...c,
      items: active
        .filter((i) => c.statuses.includes(i.status))
        .sort((a, b) => (a.severity === 'CRITICAL' ? -1 : 0) - (b.severity === 'CRITICAL' ? -1 : 0)),
    }))
    return {
      columns: cols,
      stats: {
        active: active.length,
        critical: active.filter((i) => i.severity === 'CRITICAL').length,
        awaiting: active.filter((i) => i.status === 'REPORTED').length,
        dispatched: active.filter((i) => i.status === 'RESPONDING').length,
      },
    }
  }, [incidents])

  const act = async (id: string, payload: Record<string, any>, msg: string) => {
    setSaving(true)
    try {
      const res = await fetch(`/api/incidents/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error()
      toast.success(msg)
      setDispatchTarget(null)
      setResolveTarget(null)
      setGuardId('')
      setNotes('')
      await load()
    } catch {
      toast.error('Action failed')
    } finally {
      setSaving(false)
    }
  }

  const dispatch = () => {
    if (!dispatchTarget) return
    act(dispatchTarget.id, {
      action: 'respond',
      status: 'RESPONDING',
      assignedGuardId: guardId || null,
      responseNotes: notes || undefined,
    }, 'Response dispatched')
  }

  const resolve = () => {
    if (!resolveTarget) return
    act(resolveTarget.id, {
      action: 'resolve',
      status: 'RESOLVED',
      resolutionNotes: notes || undefined,
    }, 'Incident resolved')
  }

  return (
    <div className="space-y-4 sm:space-y-6 font-ibm-plex-sans">
      <Breadcrumb items={[{ label: 'Operations & Response' }, { label: 'Response Operations' }]} backHref="/dashboard" backLabel="Dashboard" />

      <PageHeader
        icon={Siren}
        title="Response Operations"
        description="Dispatch guard response to active incidents and track resolution"
        color="rose"
        stats={[
          { label: 'Active', value: <NumberTicker value={stats.active} />, highlight: stats.active > 0 },
          { label: 'Critical', value: <NumberTicker value={stats.critical} />, highlight: stats.critical > 0 },
          { label: 'Awaiting Dispatch', value: <NumberTicker value={stats.awaiting} /> },
          { label: 'Responding', value: <NumberTicker value={stats.dispatched} /> },
        ]}
      />

      {loading ? (
        <div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-64 rounded-2xl" />)}</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {columns.map((col) => (
            <div key={col.key} className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{col.label}</h3>
                <span className="text-xs font-bold text-slate-400">{col.items.length}</span>
              </div>
              {col.items.length === 0 ? (
                <Card className="border-dashed border-slate-300 dark:border-slate-700 bg-white/50 dark:bg-slate-900/40">
                  <CardContent className="p-6">
                    <EmptyState icon={CheckCircle2} title="All clear" description="No incidents in this stage." size="sm" />
                  </CardContent>
                </Card>
              ) : (
                col.items.map((inc) => (
                  <Card
                    key={inc.id}
                    className={cn(
                      'border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 shadow-sm',
                      inc.severity === 'CRITICAL' && 'border-rose-300/70 dark:border-rose-800/60'
                    )}
                  >
                    <CardContent className="p-4 space-y-2">
                      <div className="flex items-start gap-2">
                        <span className={cn('mt-1.5 h-2.5 w-2.5 rounded-full shrink-0', SEV_DOT[inc.severity])} />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug">{inc.title}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{inc.summary}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-slate-400 flex-wrap">
                        <span className="inline-flex items-center gap-0.5"><Clock className="h-3 w-3" />{inc.date || new Date(inc.incidentDate).toISOString().split('T')[0]}</span>
                        {inc.shift?.name && <span>· {inc.shift.name}</span>}
                        {(inc.dutyPoint?.name || inc.dutyPointName) && <span className="inline-flex items-center gap-0.5"><MapPin className="h-3 w-3" />{inc.dutyPoint?.name || inc.dutyPointName}</span>}
                        {(inc.guard?.fullName || inc.guardName) && <span className="inline-flex items-center gap-0.5"><User className="h-3 w-3" />{inc.guard?.fullName || inc.guardName}</span>}
                      </div>
                      {inc.status === 'RESPONDING' && (inc.assignedGuard || inc.assignedTo) && (
                        <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <Truck className="h-3 w-3" /> {inc.assignedGuard?.fullName || inc.assignedTo?.name}
                          {inc.respondedAt ? ` · ${new Date(inc.respondedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                        </p>
                      )}
                      {isSupervisor && (
                        <div className="flex gap-1.5 pt-1">
                          {inc.status !== 'RESPONDING' && (
                            <Button size="sm" variant="outline" className="h-7 text-[11px] flex-1" onClick={() => { setDispatchTarget(inc); setNotes(''); setGuardId(inc.assignedGuardId || ''); }}>
                              <Truck className="h-3 w-3 mr-1" /> Dispatch
                            </Button>
                          )}
                          <Button size="sm" variant="outline" className="h-7 text-[11px] flex-1 text-emerald-700 border-emerald-300 hover:bg-emerald-50" onClick={() => { setResolveTarget(inc); setNotes(''); }}>
                            <CheckCircle2 className="h-3 w-3 mr-1" /> Resolve
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          ))}
        </div>
      )}

      {/* Recently resolved strip */}
      {!loading && incidents.some((i) => ['RESOLVED', 'CLOSED'].includes(i.status)) && (
        <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
          <CardContent className="p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
              <Flame className="h-3.5 w-3.5" /> Recently Resolved
            </p>
            <div className="flex flex-wrap gap-2">
              {incidents.filter((i) => ['RESOLVED', 'CLOSED'].includes(i.status)).slice(0, 8).map((inc) => (
                <button
                  key={inc.id}
                  onClick={() => act(inc.id, { action: 'reopen', status: 'INVESTIGATING' }, 'Reopened for investigation')}
                  className="text-[11px] px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 transition-colors"
                  title="Click to reopen"
                >
                  {inc.title} · {inc.status === 'CLOSED' ? 'Closed' : 'Resolved'}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Dispatch Dialog */}
      <Dialog open={!!dispatchTarget} onOpenChange={(o) => !o && setDispatchTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Dispatch Response</DialogTitle>
            <DialogDescription>{dispatchTarget?.title}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Responder Guard</Label>
              <Select value={guardId} onValueChange={setGuardId}>
                <SelectTrigger className="h-10 mt-1"><SelectValue placeholder="Select guard" /></SelectTrigger>
                <SelectContent>{guards.map((g) => <SelectItem key={g.id} value={g.id}>{g.fullName} ({g.badgeId})</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Dispatch Notes</Label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className="mt-1" placeholder="Instructions for the responder…" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDispatchTarget(null)}>Cancel</Button>
            <Button onClick={dispatch} disabled={saving} className="bg-amber-600 hover:bg-amber-700 text-white">{saving ? 'Dispatching…' : 'Dispatch'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Resolve Dialog */}
      <Dialog open={!!resolveTarget} onOpenChange={(o) => !o && setResolveTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Resolve Incident</DialogTitle>
            <DialogDescription>{resolveTarget?.title}</DialogDescription>
          </DialogHeader>
          <div>
            <Label className="text-xs">Resolution Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className="mt-1" placeholder="How was it resolved?" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResolveTarget(null)}>Cancel</Button>
            <Button onClick={resolve} disabled={saving} className="bg-emerald-600 hover:bg-emerald-700 text-white">{saving ? 'Saving…' : 'Mark Resolved'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
