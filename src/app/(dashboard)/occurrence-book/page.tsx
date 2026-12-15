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
import { BookOpen, Plus, Search, MapPin, User, Clock, Hash } from 'lucide-react'

interface Occurrence {
  id: string
  entryNumber: string
  entryDate: string
  category: string
  description: string
  status: string
  shift?: { id: string; name: string } | null
  dutyPoint?: { id: string; name: string } | null
  guard?: { id: string; fullName: string; badgeId: string } | null
  reportedBy?: { id: string; name: string } | null
  reportedByName?: string | null
  createdAt: string
}

interface Option { id: string; name: string }
interface GuardOption { id: string; fullName: string; badgeId: string }

const CATEGORIES = [
  { value: 'OBSERVATION', label: 'Observation' },
  { value: 'ACTION', label: 'Action Taken' },
  { value: 'INSTRUCTION', label: 'Instruction' },
  { value: 'INCIDENT_REF', label: 'Incident Reference' },
  { value: 'HAZARD', label: 'Hazard' },
  { value: 'OTHER', label: 'Other' },
]

const CATEGORY_STYLE: Record<string, string> = {
  OBSERVATION: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  ACTION: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-400',
  INSTRUCTION: 'bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-400',
  INCIDENT_REF: 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-400',
  HAZARD: 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
  OTHER: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
}

export default function OccurrenceBookPage() {
  const { data: session } = useSession()
  const isSupervisor = session?.user?.role === 'SUPERVISOR'

  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [entries, setEntries] = useState<Occurrence[]>([])
  const [loading, setLoading] = useState(true)
  const [categoryFilter, setCategoryFilter] = useState('ALL')
  const [search, setSearch] = useState('')

  const [shifts, setShifts] = useState<Option[]>([])
  const [dutyPoints, setDutyPoints] = useState<Option[]>([])
  const [guards, setGuards] = useState<GuardOption[]>([])

  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState({ entryDate: date, shiftId: '', dutyPointId: '', guardId: '', category: 'OBSERVATION', description: '' })
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ date })
      if (categoryFilter !== 'ALL') params.set('category', categoryFilter)
      if (search.trim()) params.set('search', search.trim())
      const res = await fetch(`/api/occurrences?${params}`, { cache: 'no-store' })
      const data = res.ok ? await res.json() : []
      setEntries(Array.isArray(data) ? data : [])
    } finally {
      setLoading(false)
    }
  }, [date, categoryFilter, search])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!session) return
    fetch('/api/shifts', { cache: 'no-store' }).then((r) => r.ok ? r.json() : []).then((d) => setShifts(Array.isArray(d) ? d : [])).catch(() => {})
    fetch('/api/duty-points', { cache: 'no-store' }).then((r) => r.ok ? r.json() : []).then((d) => setDutyPoints(Array.isArray(d) ? d.map((x: any) => ({ id: x.id, name: x.name })) : [])).catch(() => {})
    fetch('/api/guards?status=ACTIVE', { cache: 'no-store' }).then((r) => r.ok ? r.json() : []).then((d) => setGuards(Array.isArray(d) ? d : [])).catch(() => {})
  }, [session])

  const stats = useMemo(() => ({
    total: entries.length,
    observations: entries.filter((e) => e.category === 'OBSERVATION').length,
    actions: entries.filter((e) => e.category === 'ACTION').length,
    hazards: entries.filter((e) => e.category === 'HAZARD' || e.category === 'INCIDENT_REF').length,
  }), [entries])

  const openCreate = () => {
    setForm({ entryDate: date, shiftId: '', dutyPointId: '', guardId: '', category: 'OBSERVATION', description: '' })
    setCreateOpen(true)
  }

  const submit = async () => {
    if (!form.description.trim()) { toast.error('Description is required'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/occurrences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entryDate: form.entryDate,
          shiftId: form.shiftId || undefined,
          dutyPointId: form.dutyPointId || undefined,
          guardId: form.guardId || undefined,
          category: form.category,
          description: form.description,
        }),
      })
      if (!res.ok) throw new Error()
      toast.success('Occurrence logged')
      setCreateOpen(false)
      await load()
    } catch {
      toast.error('Failed to log occurrence')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6 font-ibm-plex-sans">
      <Breadcrumb items={[{ label: 'Operations & Response' }, { label: 'Occurrence Book' }]} backHref="/dashboard" backLabel="Dashboard" />

      <PageHeader
        icon={BookOpen}
        title="Occurrence Book"
        description="Sequential daily register of observations, actions and instructions"
        color="amber"
        stats={[
          { label: 'Entries Today', value: <NumberTicker value={stats.total} /> },
          { label: 'Observations', value: <NumberTicker value={stats.observations} /> },
          { label: 'Actions', value: <NumberTicker value={stats.actions} /> },
          { label: 'Hazards / Incidents', value: <NumberTicker value={stats.hazards} /> },
        ]}
        actions={isSupervisor ? (
          <Button onClick={openCreate} className="bg-amber-600 hover:bg-amber-700 text-white shadow-sm gap-2">
            <Plus className="h-4 w-4" /> New Entry
          </Button>
        ) : undefined}
      />

      {/* Controls */}
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
        <CardContent className="p-3 flex flex-col sm:flex-row gap-2">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10 sm:w-44 text-sm" />
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search entries…" className="pl-9 h-10 text-sm" />
          </div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="h-10 w-full sm:w-48 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Categories</SelectItem>
              {CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Entries */}
      {loading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
      ) : entries.length === 0 ? (
        <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
          <EmptyState icon={BookOpen} title="No occurrences logged" description="Entries for the selected date will appear here." />
        </Card>
      ) : (
        <div className="space-y-2">
          {entries.map((e) => (
            <Card key={e.id} className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <div className="h-9 w-9 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-center shrink-0">
                    <Hash className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono font-bold text-slate-500">{e.entryNumber}</span>
                      <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${CATEGORY_STYLE[e.category] || CATEGORY_STYLE.OTHER}`}>
                        {CATEGORIES.find((c) => c.value === e.category)?.label || e.category}
                      </span>
                      <StatusBadge status={e.status === 'LOGGED' ? 'pending' : e.status === 'ACKNOWLEDGED' ? 'completed' : 'issued'} />
                    </div>
                    <p className="text-sm text-slate-800 dark:text-slate-200 mt-1.5 whitespace-pre-wrap">{e.description}</p>
                    <p className="text-[10px] text-slate-400 mt-1.5 flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{new Date(e.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      {e.shift?.name && <span>· {e.shift.name}</span>}
                      {e.dutyPoint?.name && <span className="inline-flex items-center gap-0.5"><MapPin className="h-3 w-3" />{e.dutyPoint.name}</span>}
                      {e.guard?.fullName && <span className="inline-flex items-center gap-0.5"><User className="h-3 w-3" />{e.guard.fullName}</span>}
                      {(e.reportedBy?.name || e.reportedByName) && <span>· by {e.reportedBy?.name || e.reportedByName}</span>}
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
            <DialogTitle>New Occurrence Entry</DialogTitle>
            <DialogDescription>Logged as the next sequential OB entry for the selected date.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Date</Label>
                <Input type="date" value={form.entryDate} onChange={(e) => setForm({ ...form, entryDate: e.target.value })} className="h-10 mt-1" />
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
                <Label className="text-xs">Category</Label>
                <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                  <SelectTrigger className="h-10 mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Duty Point</Label>
                <Select value={form.dutyPointId} onValueChange={(v) => setForm({ ...form, dutyPointId: v })}>
                  <SelectTrigger className="h-10 mt-1"><SelectValue placeholder="Select post" /></SelectTrigger>
                  <SelectContent>{dutyPoints.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label className="text-xs">Guard (optional)</Label>
              <Select value={form.guardId} onValueChange={(v) => setForm({ ...form, guardId: v })}>
                <SelectTrigger className="h-10 mt-1"><SelectValue placeholder="Select guard" /></SelectTrigger>
                <SelectContent>{guards.map((g) => <SelectItem key={g.id} value={g.id}>{g.fullName}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Description *</Label>
              <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={4} className="mt-1" placeholder="Describe the occurrence…" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={submit} disabled={saving} className="bg-amber-600 hover:bg-amber-700 text-white">
              {saving ? 'Saving…' : 'Log Entry'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
