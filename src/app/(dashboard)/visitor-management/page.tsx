'use client'

import { useCallback, useEffect, useState } from 'react'
import { PageHeader } from '@/components/ui/page-header'
import { Breadcrumb } from '@/components/ui/breadcrumb'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { NumberTicker } from '@/components/magicui/number-ticker'
import { IdCard, Users, LogIn, LogOut, CalendarClock, ShieldCheck, ShieldAlert, ExternalLink, Eye, RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'

interface VisitorSummary {
  available: boolean
  stats: {
    onSite: number
    checkedInToday: number
    checkedOutToday: number
    expectedToday: number
    pendingApprovals: number
    openIncidents: number
    watchlistActive: number
  }
  onSiteNow: any[]
  todayCheckIns: any[]
  expectedTodayList: any[]
  pendingApprovalsList: any[]
  openIncidentsList: any[]
  watchlist: any[]
}

const TABS = [
  { key: 'onsite', label: 'On Site Now', icon: Eye },
  { key: 'today', label: "Today's Check-ins", icon: LogIn },
  { key: 'expected', label: 'Expected', icon: CalendarClock },
  { key: 'approvals', label: 'Pending Approvals', icon: ShieldCheck },
  { key: 'watchlist', label: 'Watchlist', icon: ShieldAlert },
  { key: 'incidents', label: 'Open Incidents', icon: ShieldAlert },
] as const

type TabKey = (typeof TABS)[number]['key']

const fmtTime = (v?: string | null) => (v ? new Date(v).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—')
const fmtDateTime = (v?: string | null) => (v ? new Date(v).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—')

const sevStyle: Record<string, string> = {
  CRITICAL: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-400',
  HIGH: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-400',
  MEDIUM: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
  WARNING: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400',
  LOW: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400',
}

function VisitorTable({ rows, emptyTitle }: { rows: any[]; emptyTitle: string }) {
  if (rows.length === 0) {
    return <EmptyState icon={Users} title={emptyTitle} description="No visitor records for this view." size="sm" />
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-200 dark:border-slate-800">
            <th className="pb-2 pr-3 font-bold">Visitor</th>
            <th className="pb-2 pr-3 font-bold">Organisation</th>
            <th className="pb-2 pr-3 font-bold">Type / Purpose</th>
            <th className="pb-2 pr-3 font-bold">Host</th>
            <th className="pb-2 font-bold">Time</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((r: any, i: number) => (
            <tr key={r.id ?? i} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
              <td className="py-2.5 pr-3">
                <p className="font-semibold text-slate-900 dark:text-white">{r.full_name}</p>
                {r.badge_number && <p className="text-[10px] text-slate-400">Badge {r.badge_number}</p>}
              </td>
              <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">{r.organisation || '—'}</td>
              <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">
                {r.visitor_type || r.visit_purpose || '—'}
                {r.expected_arrival && <p className="text-[10px] text-slate-400">ETA {fmtTime(r.expected_arrival)}</p>}
              </td>
              <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">{r.host_name || '—'}</td>
              <td className="py-2.5 text-slate-500">{fmtTime(r.check_in_time ?? r.check_in_date)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function VisitorManagementPage() {
  const [data, setData] = useState<VisitorSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<TabKey>('onsite')
  const [lastUpdated, setLastUpdated] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/visitor-management', { cache: 'no-store' })
      if (res.ok) setData(await res.json())
    } finally {
      setLoading(false)
      setLastUpdated(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
    }
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const t = setInterval(load, 60000)
    return () => clearInterval(t)
  }, [load])

  const s = data?.stats

  return (
    <div className="space-y-4 sm:space-y-6 font-ibm-plex-sans">
      <Breadcrumb items={[{ label: 'Asset & Access Control' }, { label: 'Visitor Management' }]} backHref="/dashboard" backLabel="Dashboard" />

      <PageHeader
        icon={IdCard}
        title="Visitor Management"
        description="Live visitor summaries from the PCC Visitor Management System"
        color="cyan"
        stats={[
          { label: 'On Site', value: <NumberTicker value={s?.onSite ?? 0} />, highlight: (s?.onSite ?? 0) > 0 },
          { label: "Today's In", value: <NumberTicker value={s?.checkedInToday ?? 0} /> },
          { label: 'Expected', value: <NumberTicker value={s?.expectedToday ?? 0} /> },
          { label: 'Pending Approvals', value: <NumberTicker value={s?.pendingApprovals ?? 0} />, highlight: (s?.pendingApprovals ?? 0) > 0 },
          { label: 'Watchlist', value: <NumberTicker value={s?.watchlistActive ?? 0} />, highlight: (s?.watchlistActive ?? 0) > 0 },
        ]}
        actions={
          <div className="flex items-center gap-2">
            {lastUpdated && <span className="text-[10px] text-slate-400 hidden sm:inline">Updated {lastUpdated}</span>}
            <Button variant="outline" size="sm" onClick={load} className="gap-1.5 h-8 text-xs">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
            <Button variant="outline" size="sm" asChild className="gap-1.5 h-8 text-xs">
              <a href="https://pcc-vms.vercel.app" target="_blank" rel="noopener noreferrer">
                Open Visitor Portal <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </Button>
          </div>
        }
      />

      {loading && !data ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}</div>
      ) : !data?.available ? (
        <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
          <EmptyState
            icon={IdCard}
            title="Visitor portal unavailable"
            description="The Visitor Management database is not configured or unreachable. Set VMS_DATABASE_URL to enable live summaries."
          />
        </Card>
      ) : (
        <>
          {/* Quick stats strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {[
              { label: 'On Site', value: s!.onSite, icon: Eye, tone: 'text-cyan-600' },
              { label: "In Today", value: s!.checkedInToday, icon: LogIn, tone: 'text-emerald-600' },
              { label: 'Out Today', value: s!.checkedOutToday, icon: LogOut, tone: 'text-slate-500' },
              { label: 'Expected', value: s!.expectedToday, icon: CalendarClock, tone: 'text-blue-600' },
              { label: 'Approvals', value: s!.pendingApprovals, icon: ShieldCheck, tone: 'text-amber-600' },
              { label: 'Incidents', value: s!.openIncidents, icon: ShieldAlert, tone: 'text-rose-600' },
              { label: 'Watchlist', value: s!.watchlistActive, icon: ShieldAlert, tone: 'text-rose-600' },
            ].map((st) => (
              <Card key={st.label} className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
                <CardContent className="p-3 flex items-center gap-2.5">
                  <st.icon className={cn('h-4 w-4 shrink-0', st.tone)} />
                  <div>
                    <p className="text-lg font-bold text-slate-900 dark:text-white leading-none"><NumberTicker value={st.value} /></p>
                    <p className="text-[10px] text-slate-400 mt-0.5">{st.label}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Tabs */}
          <div className="flex flex-wrap gap-1.5">
            {TABS.map((t) => {
              const count =
                t.key === 'onsite' ? s!.onSite :
                t.key === 'today' ? s!.checkedInToday :
                t.key === 'expected' ? s!.expectedToday :
                t.key === 'approvals' ? s!.pendingApprovals :
                t.key === 'watchlist' ? s!.watchlistActive : s!.openIncidents
              const active = tab === t.key
              return (
                <button
                  key={t.key}
                  onClick={() => setTab(t.key)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors',
                    active
                      ? 'bg-cyan-600 text-white border-cyan-600'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-cyan-400'
                  )}
                >
                  <t.icon className="h-3.5 w-3.5" /> {t.label}
                  <span className={cn('px-1.5 py-0.5 rounded-full text-[10px]', active ? 'bg-white/20' : 'bg-slate-100 dark:bg-slate-800')}>{count}</span>
                </button>
              )
            })}
          </div>

          <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold text-slate-900 dark:text-white">
                {TABS.find((t) => t.key === tab)?.label}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {tab === 'onsite' && <VisitorTable rows={data.onSiteNow} emptyTitle="No visitors on site" />}
              {tab === 'today' && <VisitorTable rows={data.todayCheckIns} emptyTitle="No check-ins today" />}
              {tab === 'expected' && <VisitorTable rows={data.expectedTodayList} emptyTitle="No expected visitors today" />}
              {tab === 'approvals' && <VisitorTable rows={data.pendingApprovalsList} emptyTitle="No pending approvals" />}

              {tab === 'watchlist' && (
                data.watchlist.length === 0 ? (
                  <EmptyState icon={ShieldAlert} title="Watchlist clear" description="No active watchlist entries." size="sm" />
                ) : (
                  <div className="space-y-2">
                    {data.watchlist.map((w: any) => (
                      <div key={w.id} className="flex items-start gap-3 p-3 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/60 dark:bg-rose-950/20">
                        <ShieldAlert className="h-4 w-4 text-rose-500 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">{w.full_name}</p>
                          <p className="text-xs text-slate-600 dark:text-slate-300">{w.reason || 'No reason recorded'}</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            Added {fmtDateTime(w.date_added)}{w.phone ? ` · ${w.phone}` : ''}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}

              {tab === 'incidents' && (
                data.openIncidentsList.length === 0 ? (
                  <EmptyState icon={ShieldAlert} title="No open visitor incidents" description="Visitor-portal incidents will appear here." size="sm" />
                ) : (
                  <div className="space-y-2">
                    {data.openIncidentsList.map((inc: any) => (
                      <div key={inc.id} className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-bold text-slate-900 dark:text-white">{inc.title}</p>
                            {inc.severity && (
                              <span className={cn('px-1.5 py-0.5 rounded text-[10px] font-bold uppercase', sevStyle[String(inc.severity).toUpperCase()] || sevStyle.LOW)}>
                                {inc.severity}
                              </span>
                            )}
                            {inc.incident_type && <Badge variant="outline" className="text-[10px]">{inc.incident_type}</Badge>}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{inc.description}</p>
                          <p className="text-[10px] text-slate-400 mt-1">
                            {inc.location ? `${inc.location} · ` : ''}{fmtDateTime(inc.created_at)}{inc.reported_by ? ` · ${inc.reported_by}` : ''}
                          </p>
                        </div>
                        <span className="text-[10px] font-bold uppercase text-amber-600 shrink-0">{inc.status || 'OPEN'}</span>
                      </div>
                    ))}
                  </div>
                )
              )}
            </CardContent>
          </Card>

          <p className="text-[11px] text-slate-400 text-center">
            Read-only summary — visitor registration, approvals and check-in/out are managed in the{' '}
            <a href="https://pcc-vms.vercel.app" target="_blank" rel="noopener noreferrer" className="text-cyan-600 hover:underline">Visitor Portal</a>.
            {' '}Auto-refreshes every 60 seconds.
          </p>
        </>
      )}
    </div>
  )
}
