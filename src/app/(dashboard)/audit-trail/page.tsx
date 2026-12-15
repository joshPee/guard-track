'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { PageHeader } from '@/components/ui/page-header'
import { Breadcrumb } from '@/components/ui/breadcrumb'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { NumberTicker } from '@/components/magicui/number-ticker'
import {
  ScrollText, Search, CalendarDays, User, ShieldAlert, ClipboardList,
  ArrowLeftRight, FileText, GraduationCap, Gavel, Settings, RefreshCw,
} from 'lucide-react'
import { cn } from '@/lib/utils'

interface Entry {
  id: string
  source: string
  action: string
  entityType: string
  entityId?: string | null
  summary: string
  actor?: { id: string | null; name: string; role: string | null } | null
  detail?: any
  at: string
}

const ENTITY_META: Record<string, { label: string; icon: any; tone: string }> = {
  incident: { label: 'Incident', icon: ShieldAlert, tone: 'text-rose-500 bg-rose-50 dark:bg-rose-950/40' },
  occurrence: { label: 'Occurrence', icon: ClipboardList, tone: 'text-amber-500 bg-amber-50 dark:bg-amber-950/40' },
  handover: { label: 'Handover', icon: ArrowLeftRight, tone: 'text-indigo-500 bg-indigo-50 dark:bg-indigo-950/40' },
  daily_report: { label: 'Daily Report', icon: FileText, tone: 'text-blue-500 bg-blue-50 dark:bg-blue-950/40' },
  disciplinary: { label: 'Disciplinary', icon: Gavel, tone: 'text-orange-500 bg-orange-50 dark:bg-orange-950/40' },
  training: { label: 'Training', icon: GraduationCap, tone: 'text-violet-500 bg-violet-50 dark:bg-violet-950/40' },
  attendance: { label: 'Attendance', icon: CalendarDays, tone: 'text-emerald-500 bg-emerald-50 dark:bg-emerald-950/40' },
  system: { label: 'System', icon: Settings, tone: 'text-slate-500 bg-slate-100 dark:bg-slate-800' },
}

const ACTION_TONE: Record<string, string> = {
  CREATED: 'text-emerald-600',
  DELETED: 'text-rose-600',
}

function actionLabel(action: string) {
  return action.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
}

export default function AuditTrailPage() {
  const [entries, setEntries] = useState<Entry[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [entityFilter, setEntityFilter] = useState('ALL')
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [lastUpdated, setLastUpdated] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (entityFilter !== 'ALL') params.set('entityType', entityFilter)
      if (search.trim()) params.set('search', search.trim())
      if (from) params.set('from', from)
      if (to) params.set('to', to)
      const res = await fetch(`/api/audit-trail?${params}`, { cache: 'no-store' })
      const data = res.ok ? await res.json() : { entries: [], counts: {} }
      setEntries(Array.isArray(data.entries) ? data.entries : [])
      setCounts(data.counts || {})
    } finally {
      setLoading(false)
      setLastUpdated(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
    }
  }, [entityFilter, search, from, to])

  useEffect(() => { load() }, [load])

  const filterChips = useMemo(() => {
    const types = Object.keys(counts).sort()
    return types.map((t) => ({ key: t, ...ENTITY_META[t] || { label: t, icon: ScrollText, tone: 'text-slate-500 bg-slate-100 dark:bg-slate-800' } }))
  }, [counts])

  const todayCount = entries.filter((e) => new Date(e.at).toDateString() === new Date().toDateString()).length

  return (
    <div className="space-y-4 sm:space-y-6 font-ibm-plex-sans">
      <Breadcrumb items={[{ label: 'Administration & Insights' }, { label: 'Audit Trail' }]} backHref="/dashboard" backLabel="Dashboard" />

      <PageHeader
        icon={ScrollText}
        title="Audit Trail"
        description="Unified activity log across incidents, operations, HR records and attendance changes"
        color="slate"
        stats={[
          { label: 'Events', value: <NumberTicker value={entries.length} /> },
          { label: 'Today', value: <NumberTicker value={todayCount} />, highlight: todayCount > 0 },
          { label: 'Categories', value: <NumberTicker value={filterChips.length} /> },
        ]}
        actions={
          <div className="flex items-center gap-2">
            {lastUpdated && <span className="text-[10px] text-slate-400 hidden sm:inline">Updated {lastUpdated}</span>}
            <Button variant="outline" size="sm" onClick={load} className="gap-1.5 h-8 text-xs">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
          </div>
        }
      />

      {/* Filters */}
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
        <CardContent className="p-3 space-y-2">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search activity…" className="pl-9 h-10 text-sm" />
            </div>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-10 sm:w-40 text-sm" title="From date" />
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-10 sm:w-40 text-sm" title="To date" />
            <Select value={entityFilter} onValueChange={setEntityFilter}>
              <SelectTrigger className="h-10 w-full sm:w-48 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Categories</SelectItem>
                {[...Array.from(new Set([...Object.keys(ENTITY_META), ...Object.keys(counts)]))].map((t) => (
                  <SelectItem key={t} value={t}>{ENTITY_META[t]?.label || t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {filterChips.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setEntityFilter('ALL')}
                className={cn(
                  'px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors',
                  entityFilter === 'ALL' ? 'bg-slate-800 text-white border-slate-800 dark:bg-slate-200 dark:text-slate-900' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                )}
              >
                All ({entries.length})
              </button>
              {filterChips.map((c) => (
                <button
                  key={c.key}
                  onClick={() => setEntityFilter(entityFilter === c.key ? 'ALL' : c.key)}
                  className={cn(
                    'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors',
                    entityFilter === c.key ? 'bg-slate-800 text-white border-slate-800 dark:bg-slate-200 dark:text-slate-900' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                  )}
                >
                  <c.icon className="h-3 w-3" /> {c.label} ({counts[c.key]})
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Feed */}
      {loading ? (
        <div className="space-y-2">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
      ) : entries.length === 0 ? (
        <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
          <EmptyState icon={ScrollText} title="No audit events" description="System activity will be recorded here as users perform actions." />
        </Card>
      ) : (
        <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold text-slate-900 dark:text-white">Activity Feed</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {entries.map((e) => {
                const meta = ENTITY_META[e.entityType] || ENTITY_META.system
                const Icon = meta.icon
                const isDelete = e.action.includes('DELETE') || e.action.includes('DELETED')
                return (
                  <li key={e.id} className="flex items-start gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <div className={cn('h-8 w-8 rounded-lg flex items-center justify-center shrink-0', meta.tone)}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-slate-800 dark:text-slate-200">
                        <span className={cn('font-bold', isDelete ? 'text-rose-600' : ACTION_TONE[e.action.split('_').pop() || ''] || 'text-slate-900 dark:text-white')}>
                          {actionLabel(e.action)}
                        </span>
                        <span className="text-slate-500"> — {e.summary}</span>
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1"><User className="h-3 w-3" />{e.actor?.name || 'System'}</span>
                        <span>· {meta.label}</span>
                        <span>· {new Date(e.at).toLocaleString()}</span>
                      </p>
                    </div>
                  </li>
                )
              })}
            </ul>
          </CardContent>
        </Card>
      )}

      <p className="text-[11px] text-slate-400 text-center">
        Audit events are recorded for incidents, occurrences, handovers, daily reports, disciplinary and training records,
        plus all attendance changes. Entries are append-only.
      </p>
    </div>
  )
}
