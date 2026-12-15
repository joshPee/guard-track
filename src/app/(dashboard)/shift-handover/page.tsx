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
import { ArrowLeftRight, Plus, Clock, UserCheck, FileText, CheckCheck } from 'lucide-react'

interface Handover {
  id: string
  handoverDate: string
  status: 'DRAFT' | 'SUBMITTED' | 'ACKNOWLEDGED'
  outgoingNotes?: string | null
  incomingNotes?: string | null
  pendingItems?: string | null
  submittedAt?: string | null
  acknowledgedAt?: string | null
  shift?: { id: string; name: string; startTime: string; endTime: string } | null
  outgoingUser?: { id: string; name: string } | null
  incomingUser?: { id: string; name: string } | null
}

interface Option { id: string; name: string }

const STATUS_MAP: Record<string, string> = {
  DRAFT: 'pending',
  SUBMITTED: 'issued',
  ACKNOWLEDGED: 'completed',
}

export default function ShiftHandoverPage() {
  const { data: session } = useSession()
  const isSupervisor = session?.user?.role === 'SUPERVISOR'

  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [shiftId, setShiftId] = useState('ALL')
  const [shifts, setShifts] = useState<Option[]>([])
  const [users, setUsers] = useState<Option[]>([])
  const [handovers, setHandovers] = useState<Handover[]>([])
  const [selected, setSelected] = useState<Handover | null>(null)
  const [loading, setLoading] = useState(true)

  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState({ handoverDate: date, shiftId: '', outgoingNotes: '', pendingItems: '', incomingUserId: '' })
  const [ackNotes, setAckNotes] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (date) params.set('date', date)
      if (shiftId && shiftId !== 'ALL') params.set('shiftId', shiftId)
      const res = await fetch(`/api/handovers?${params}`, { cache: 'no-store' })
      const data = res.ok ? await res.json() : []
      setHandovers(Array.isArray(data) ? data : [])
    } finally {
      setLoading(false)
    }
  }, [date, shiftId])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!session) return
    fetch('/api/shifts', { cache: 'no-store' }).then((r) => r.ok ? r.json() : []).then((d) => {
      const list = Array.isArray(d) ? d : []
      setShifts(list)
      setShiftId((p) => (p === 'ALL' ? 'ALL' : p || list[0]?.id || 'ALL'))
    }).catch(() => {})
    if (isSupervisor) {
      fetch('/api/users', { cache: 'no-store' }).then((r) => r.ok ? r.json() : []).then((d) => {
        const list = Array.isArray(d) ? d : d?.users || []
        setUsers(list.filter((u: any) => u.isActive !== false).map((u: any) => ({ id: u.id, name: u.name })))
      }).catch(() => {})
    }
  }, [session, isSupervisor])

  const stats = useMemo(() => ({
    total: handovers.length,
    pending: handovers.filter((h) => h.status !== 'ACKNOWLEDGED').length,
    acknowledged: handovers.filter((h) => h.status === 'ACKNOWLEDGED').length,
  }), [handovers])

  const openCreate = () => {
    setForm({ handoverDate: date, shiftId: shiftId !== 'ALL' ? shiftId : (shifts[0]?.id || ''), outgoingNotes: '', pendingItems: '', incomingUserId: '' })
    setCreateOpen(true)
  }

  const submitCreate = async () => {
    if (!form.shiftId) { toast.error('Select a shift'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/handovers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handoverDate: form.handoverDate,
          shiftId: form.shiftId,
          outgoingNotes: form.outgoingNotes || undefined,
          pendingItems: form.pendingItems || undefined,
          incomingUserId: form.incomingUserId || undefined,
        }),
      })
      if (!res.ok) throw new Error()
      toast.success('Handover submitted')
      setCreateOpen(false)
      await load()
    } catch {
      toast.error('Failed to submit handover')
    } finally {
      setSaving(false)
    }
  }

  const acknowledge = async (h: Handover) => {
    setSaving(true)
    try {
      const res = await fetch(`/api/handovers/${h.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'acknowledge', incomingNotes: ackNotes || undefined }),
      })
      if (!res.ok) throw new Error()
      toast.success('Handover acknowledged')
      setSelected(null)
      setAckNotes('')
      await load()
    } catch {
      toast.error('Acknowledgement failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6 font-ibm-plex-sans">
      <Breadcrumb items={[{ label: 'Operations & Response' }, { label: 'Shift Handover' }]} backHref="/dashboard" backLabel="Dashboard" />

      <PageHeader
        icon={ArrowLeftRight}
        title="Shift Handover"
        description="Outgoing-to-incoming shift briefings with pending items and acknowledgement"
        color="indigo"
        stats={[
          { label: 'Total', value: <NumberTicker value={stats.total} /> },
          { label: 'Awaiting Ack', value: <NumberTicker value={stats.pending} />, highlight: stats.pending > 0 },
          { label: 'Acknowledged', value: <NumberTicker value={stats.acknowledged} /> },
        ]}
        actions={isSupervisor ? (
          <Button onClick={openCreate} className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm gap-2">
            <Plus className="h-4 w-4" /> New Handover
          </Button>
        ) : undefined}
      />

      {/* Filters */}
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
        <CardContent className="p-3 grid grid-cols-2 gap-2">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10 text-sm" />
          <Select value={shiftId} onValueChange={setShiftId}>
            <SelectTrigger className="h-10 text-sm"><SelectValue placeholder="All shifts" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Shifts</SelectItem>
              {shifts.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* List */}
      {loading ? (
        <div className="space-y-3">{[0, 1].map((i) => <Skeleton key={i} className="h-28 rounded-xl" />)}</div>
      ) : handovers.length === 0 ? (
        <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
          <EmptyState icon={ArrowLeftRight} title="No handovers" description="Submit a shift handover to brief the incoming team." />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {handovers.map((h) => (
            <Card
              key={h.id}
              onClick={() => { setSelected(h); setAckNotes(h.incomingNotes || '') }}
              className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 cursor-pointer hover:shadow-md transition-shadow"
            >
              <CardContent className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {h.shift?.name || 'Shift'} · {new Date(h.handoverDate).toLocaleDateString()}
                  </p>
                  <StatusBadge status={STATUS_MAP[h.status] || 'pending'} />
                </div>
                <div className="text-[11px] text-slate-500 space-y-0.5">
                  <p className="flex items-center gap-1"><UserCheck className="h-3 w-3" /> Out: {h.outgoingUser?.name || '—'}</p>
                  <p className="flex items-center gap-1"><UserCheck className="h-3 w-3" /> In: {h.incomingUser?.name || '—'}</p>
                  {h.submittedAt && <p className="flex items-center gap-1"><Clock className="h-3 w-3" /> Submitted {new Date(h.submittedAt).toLocaleString()}</p>}
                  {h.acknowledgedAt && <p className="flex items-center gap-1 text-emerald-600"><CheckCheck className="h-3 w-3" /> Ack {new Date(h.acknowledgedAt).toLocaleString()}</p>}
                </div>
                {h.pendingItems && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 rounded-lg px-2.5 py-1.5 line-clamp-2">
                    Pending: {h.pendingItems}
                  </p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Detail Dialog */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="sm:max-w-lg">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.shift?.name || 'Shift'} Handover — {new Date(selected.handoverDate).toLocaleDateString()}</DialogTitle>
                <DialogDescription>
                  {selected.outgoingUser?.name || 'Outgoing'} → {selected.incomingUser?.name || 'Incoming'} · {selected.status}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-sm">
                {selected.outgoingNotes && (
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Outgoing Notes</p>
                    <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap bg-slate-50 dark:bg-slate-800/60 rounded-lg p-3 text-xs">{selected.outgoingNotes}</p>
                  </div>
                )}
                {selected.pendingItems && (
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-600 mb-1 flex items-center gap-1"><FileText className="h-3 w-3" /> Pending Items</p>
                    <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap bg-amber-50 dark:bg-amber-950/30 rounded-lg p-3 text-xs">{selected.pendingItems}</p>
                  </div>
                )}
                {selected.incomingNotes && (
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-600 mb-1">Incoming Acknowledgement</p>
                    <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap bg-emerald-50 dark:bg-emerald-950/30 rounded-lg p-3 text-xs">{selected.incomingNotes}</p>
                  </div>
                )}
                {selected.status !== 'ACKNOWLEDGED' && (
                  <div>
                    <Label className="text-xs">Incoming Notes (optional)</Label>
                    <Textarea value={ackNotes} onChange={(e) => setAckNotes(e.target.value)} rows={3} className="mt-1" placeholder="Notes from the incoming supervisor…" />
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setSelected(null)}>Close</Button>
                {selected.status !== 'ACKNOWLEDGED' && (
                  <Button onClick={() => acknowledge(selected)} disabled={saving} className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5">
                    <CheckCheck className="h-4 w-4" /> {saving ? 'Saving…' : 'Acknowledge Handover'}
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Create Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New Shift Handover</DialogTitle>
            <DialogDescription>Brief the incoming shift on status, issues and pending items.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Date</Label>
                <Input type="date" value={form.handoverDate} onChange={(e) => setForm({ ...form, handoverDate: e.target.value })} className="h-10 mt-1" />
              </div>
              <div>
                <Label className="text-xs">Shift *</Label>
                <Select value={form.shiftId} onValueChange={(v) => setForm({ ...form, shiftId: v })}>
                  <SelectTrigger className="h-10 mt-1"><SelectValue placeholder="Select shift" /></SelectTrigger>
                  <SelectContent>{shifts.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs">Incoming Supervisor (optional)</Label>
              <Select value={form.incomingUserId} onValueChange={(v) => setForm({ ...form, incomingUserId: v })}>
                <SelectTrigger className="h-10 mt-1"><SelectValue placeholder="Select user" /></SelectTrigger>
                <SelectContent>{users.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Outgoing Notes</Label>
              <Textarea value={form.outgoingNotes} onChange={(e) => setForm({ ...form, outgoingNotes: e.target.value })} rows={4} className="mt-1" placeholder="Shift summary, incidents, observations…" />
            </div>
            <div>
              <Label className="text-xs">Pending Items</Label>
              <Textarea value={form.pendingItems} onChange={(e) => setForm({ ...form, pendingItems: e.target.value })} rows={3} className="mt-1" placeholder="Unresolved items the incoming shift must action…" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={submitCreate} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700 text-white">
              {saving ? 'Submitting…' : 'Submit Handover'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
