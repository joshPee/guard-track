'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { PageHeader } from '@/components/ui/page-header'
import { Breadcrumb } from '@/components/ui/breadcrumb'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { StatusBadge } from '@/components/ui/status-badge'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { NumberTicker } from '@/components/magicui/number-ticker'
import { ClipboardList, RefreshCw, FileCheck, Send, CheckCheck, Clock, Users, ShieldAlert, BookOpen } from 'lucide-react'

interface Shift { id: string; name: string; startTime: string; endTime: string }

interface Report {
  id: string
  reportDate: string
  status: 'DRAFT' | 'SUBMITTED' | 'APPROVED'
  remarks?: string | null
  snapshot?: any
  shift?: { id: string; name: string } | null
  preparedBy?: { id: string; name: string } | null
  approvedBy?: { id: string; name: string } | null
  submittedAt?: string | null
  approvedAt?: string | null
  createdAt: string
  updatedAt: string
}

const STATUS_MAP: Record<string, string> = { DRAFT: 'pending', SUBMITTED: 'issued', APPROVED: 'completed' }

function snapshotOf(r: Report) {
  return (r.snapshot || {}) as {
    attendance?: { total: number; present: number; late: number; absent: number; byStatus?: Record<string, number>; totalLateMinutes?: number }
    deployment?: { assigned: number }
    incidents?: { total: number; open: number; bySeverity?: Record<string, number> }
    occurrences?: { total: number }
    leave?: { approvedOverlapping: number }
    generatedAt?: string
  }
}

export default function DailyActivityReportsPage() {
  const { data: session } = useSession()
  const isSupervisor = session?.user?.role === 'SUPERVISOR'

  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [shiftId, setShiftId] = useState('')
  const [shifts, setShifts] = useState<Shift[]>([])
  const [report, setReport] = useState<Report | null>(null)
  const [reports, setReports] = useState<Report[]>([])
  const [remarks, setRemarks] = useState('')
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [actionLoading, setActionLoading] = useState(false)

  const loadReports = useCallback(async () => {
    const res = await fetch('/api/daily-reports', { cache: 'no-store' })
    const data = res.ok ? await res.json() : []
    setReports(Array.isArray(data) ? data : [])
  }, [])

  const loadForSelection = useCallback(async () => {
    if (!shiftId) return
    const res = await fetch(`/api/daily-reports?date=${date}&shiftId=${shiftId}`, { cache: 'no-store' })
    const data = res.ok ? await res.json() : []
    const found = Array.isArray(data) ? data[0] || null : null
    setReport(found)
    setRemarks(found?.remarks || '')
  }, [date, shiftId])

  useEffect(() => {
    if (!session) return
    fetch('/api/shifts', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => {
        const list = Array.isArray(d) ? d : []
        setShifts(list)
        setShiftId((p) => p || list[0]?.id || '')
      })
      .catch(() => {})
    loadReports().finally(() => setLoading(false))
  }, [session, loadReports])

  useEffect(() => { if (shiftId) loadForSelection() }, [shiftId, date, loadForSelection])

  const generate = async () => {
    if (!shiftId) return
    setGenerating(true)
    try {
      const res = await fetch('/api/daily-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportDate: date, shiftId, remarks: remarks || undefined }),
      })
      if (!res.ok) throw new Error()
      const saved = await res.json()
      setReport(saved)
      setRemarks(saved.remarks || '')
      toast.success(report ? 'Report refreshed' : 'Report generated')
      await loadReports()
    } catch {
      toast.error('Failed to generate report')
    } finally {
      setGenerating(false)
    }
  }

  const act = async (action: string) => {
    if (!report) return
    setActionLoading(true)
    try {
      const res = await fetch(`/api/daily-reports/${report.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, remarks: remarks || null }),
      })
      if (!res.ok) throw new Error()
      const updated = await res.json()
      setReport(updated)
      toast.success(`Report ${action === 'approve' ? 'approved' : action === 'submit' ? 'submitted' : 'updated'}`)
      await loadReports()
    } catch {
      toast.error('Action failed')
    } finally {
      setActionLoading(false)
    }
  }

  const snap = report ? snapshotOf(report) : null

  const stats = useMemo(() => ({
    total: reports.length,
    drafts: reports.filter((r) => r.status === 'DRAFT').length,
    submitted: reports.filter((r) => r.status === 'SUBMITTED').length,
    approved: reports.filter((r) => r.status === 'APPROVED').length,
  }), [reports])

  return (
    <div className="space-y-4 sm:space-y-6 font-ibm-plex-sans">
      <Breadcrumb items={[{ label: 'Operations & Response' }, { label: 'Daily Activity Reports' }]} backHref="/dashboard" backLabel="Dashboard" />

      <PageHeader
        icon={ClipboardList}
        title="Daily Activity Reports"
        description="Supervisor-approved daily activity summaries compiled from live operational data"
        color="blue"
        stats={[
          { label: 'Reports', value: <NumberTicker value={stats.total} /> },
          { label: 'Drafts', value: <NumberTicker value={stats.drafts} /> },
          { label: 'Pending Approval', value: <NumberTicker value={stats.submitted} />, highlight: stats.submitted > 0 },
          { label: 'Approved', value: <NumberTicker value={stats.approved} /> },
        ]}
      />

      {/* Generator */}
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
        <CardContent className="p-4 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
            <div>
              <Label className="text-xs">Date</Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10 mt-1 text-sm" />
            </div>
            <div>
              <Label className="text-xs">Shift</Label>
              <Select value={shiftId} onValueChange={setShiftId}>
                <SelectTrigger className="h-10 mt-1 text-sm"><SelectValue placeholder="Select shift" /></SelectTrigger>
                <SelectContent>{shifts.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Button onClick={generate} disabled={!shiftId || generating} className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white gap-1.5">
                <RefreshCw className={generating ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
                {generating ? 'Compiling…' : report ? 'Refresh Report' : 'Generate Report'}
              </Button>
            </div>
          </div>
          {report && (
            <div>
              <Label className="text-xs">Supervisor Remarks</Label>
              <Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={2} className="mt-1 text-sm" placeholder="Overall assessment, notable events, recommendations…" />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Snapshot preview */}
      {report && snap && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
              <CardContent className="p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1"><Users className="h-3 w-3" /> Deployed</p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1"><NumberTicker value={snap.deployment?.assigned ?? 0} /></p>
              </CardContent>
            </Card>
            <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
              <CardContent className="p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1"><CheckCheck className="h-3 w-3" /> Attendance</p>
                <p className="text-2xl font-bold text-emerald-600 mt-1"><NumberTicker value={snap.attendance?.present ?? 0} /></p>
                <p className="text-[10px] text-slate-500">present · {snap.attendance?.late ?? 0} late · {snap.attendance?.absent ?? 0} absent</p>
              </CardContent>
            </Card>
            <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
              <CardContent className="p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1"><ShieldAlert className="h-3 w-3" /> Incidents</p>
                <p className="text-2xl font-bold text-rose-600 mt-1"><NumberTicker value={snap.incidents?.total ?? 0} /></p>
                <p className="text-[10px] text-slate-500">{snap.incidents?.open ?? 0} open</p>
              </CardContent>
            </Card>
            <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
              <CardContent className="p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1"><BookOpen className="h-3 w-3" /> Occurrences</p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1"><NumberTicker value={snap.occurrences?.total ?? 0} /></p>
                <p className="text-[10px] text-slate-500">{snap.leave?.approvedOverlapping ?? 0} on approved leave</p>
              </CardContent>
            </Card>
          </div>

          <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {report.shift?.name} Report — {new Date(report.reportDate).toLocaleDateString()}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Prepared by {report.preparedBy?.name || '—'}
                    {report.approvedBy?.name ? ` · Approved by ${report.approvedBy.name}` : ''}
                    {snap.generatedAt ? ` · Data as of ${new Date(snap.generatedAt).toLocaleString()}` : ''}
                  </p>
                </div>
                <StatusBadge status={STATUS_MAP[report.status] || 'pending'} />
              </div>

              {report.remarks && (
                <p className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 rounded-lg p-3 whitespace-pre-wrap">{report.remarks}</p>
              )}

              {isSupervisor && (
                <div className="flex flex-wrap gap-2">
                  {report.status === 'DRAFT' && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => act('submit')} disabled={actionLoading} className="gap-1.5">
                        <Send className="h-3.5 w-3.5" /> Submit for Approval
                      </Button>
                      <Button size="sm" onClick={generate} disabled={generating} variant="outline" className="gap-1.5">
                        <RefreshCw className="h-3.5 w-3.5" /> Save Remarks & Refresh
                      </Button>
                    </>
                  )}
                  {report.status === 'SUBMITTED' && (
                    <Button size="sm" onClick={() => act('approve')} disabled={actionLoading} className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5">
                      <FileCheck className="h-3.5 w-3.5" /> Approve Report
                    </Button>
                  )}
                  {report.status === 'APPROVED' && (
                    <Button size="sm" variant="outline" onClick={() => act('reopen')} disabled={actionLoading} className="gap-1.5">
                      <Clock className="h-3.5 w-3.5" /> Reopen
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Report history */}
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-bold text-slate-900 dark:text-white">Report History</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4 space-y-2">{[0, 1].map((i) => <Skeleton key={i} className="h-14" />)}</div>
          ) : reports.length === 0 ? (
            <div className="p-4"><EmptyState icon={ClipboardList} title="No reports yet" description="Generate a daily activity report for a shift above." size="sm" /></div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {reports.slice(0, 20).map((r) => (
                <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {r.shift?.name || 'Shift'} · {new Date(r.reportDate).toLocaleDateString()}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {r.preparedBy?.name || '—'}{r.approvedBy?.name ? ` → ${r.approvedBy.name}` : ''} · updated {new Date(r.updatedAt).toLocaleString()}
                    </p>
                  </div>
                  <StatusBadge status={STATUS_MAP[r.status] || 'pending'} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
