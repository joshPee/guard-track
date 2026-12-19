'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import { useSession } from 'next-auth/react'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardContent } from '@/components/ui/card'
import { StatusBadge } from '@/components/ui/status-badge'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/ui/empty-state'
import { NumberTicker } from '@/components/magicui/number-ticker'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Radar, MapPin, Users, AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'

interface Shift {
  id: string
  name: string
  startTime: string
  endTime: string
  graceMinutes: number
}

interface DutyPointRef {
  id: string
  name: string
}

interface GuardRef {
  id: string
  fullName: string
  badgeId: string
  designation?: string | null
  photoUrl?: string | null
}

interface Assignment {
  id: string
  guardId?: string
  guard: GuardRef
  dutyPoint: (DutyPointRef & { zone?: { name?: string } | null; isActive?: boolean }) | null
  shift: { id: string; name: string }
  date: string
  excused?: boolean
  excuseType?: string | null
  excuseReason?: string | null
}

interface AttendanceRecord {
  id: string
  guardId: string
  status: string
  signInTime: string | null
  signOutTime?: string | null
  minutesLate: number
  guard: GuardRef
  dutyPoint?: { id: string; name: string } | null
}

interface DutyPointInfo {
  id: string
  name: string
  zoneId: string
  requiredGuards?: number | null
  zone?: { id: string; name: string } | null
}

interface LeaveRecord {
  guardId: string
  type: string
  reason?: string | null
}

type LiveStatus = 'PRESENT' | 'LATE' | 'ABSENT' | 'AWOL' | 'NOT_SIGNED_IN' | 'ON_LEAVE' | 'EXCUSED' | 'OFF_DUTY' | 'UNASSIGNED'

interface RosterEntry {
  guard: GuardRef
  dutyPointName: string
  dutyPointId: string | null
  zoneName: string
  status: LiveStatus
  signInTime: string | null
  minutesLate: number
  excuseLabel?: string | null
  isExcusedAssignment?: boolean
}

const STATUS_ORDER: LiveStatus[] = ['NOT_SIGNED_IN', 'LATE', 'ABSENT', 'AWOL', 'PRESENT', 'ON_LEAVE', 'EXCUSED', 'OFF_DUTY', 'UNASSIGNED']

function isOffDuty(dp: { id: string; name: string } | null | undefined): boolean {
  if (!dp) return false
  const n = dp.name.toLowerCase()
  return dp.id === 'off-duty' || dp.id === 'excused' || n.includes('off duty') || n.includes('off day')
}

function fmtTime(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export default function LiveOperationsPage() {
  const { data: session } = useSession()
  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [shiftId, setShiftId] = useState('')
  const [shifts, setShifts] = useState<Shift[]>([])
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [records, setRecords] = useState<AttendanceRecord[]>([])
  const [leaves, setLeaves] = useState<LeaveRecord[]>([])
  const [dutyPoints, setDutyPoints] = useState<DutyPointInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)

  const load = useCallback(async (showSpinner = false) => {
    if (!session || !shiftId) return
    if (showSpinner) setLoading(true)
    try {
      const [aRes, rRes, lRes, dpRes] = await Promise.all([
        fetch(`/api/daily-assignments?date=${date}&shiftId=${shiftId}&includeExcused=1`, { cache: 'no-store' }),
        fetch(`/api/attendance?date=${date}&shiftId=${shiftId}`, { cache: 'no-store' }),
        fetch('/api/leave?status=APPROVED', { cache: 'no-store' }),
        fetch('/api/duty-points', { cache: 'no-store' }),
      ])
      const [aData, rData, lData, dpData] = await Promise.all([
        aRes.ok ? aRes.json() : [],
        rRes.ok ? rRes.json() : [],
        lRes.ok ? lRes.json() : { records: [] },
        dpRes.ok ? dpRes.json() : [],
      ])
      setAssignments(Array.isArray(aData) ? aData : [])
      setRecords(Array.isArray(rData) ? rData : [])
      setLeaves(Array.isArray(lData?.records) ? lData.records : [])
      setDutyPoints(Array.isArray(dpData) ? dpData : [])
      setLastUpdated(new Date())
    } catch {
      // keep previous data on transient failures
    } finally {
      setLoading(false)
    }
  }, [session, shiftId, date])

  useEffect(() => {
    if (!session) return
    let cancelled = false
    fetch('/api/shifts', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (cancelled) return
        const list: Shift[] = Array.isArray(data) ? data : []
        setShifts(list)
        setShiftId((prev) => prev || list[0]?.id || '')
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [session])

  useEffect(() => {
    if (shiftId) load(true)
  }, [shiftId, date, load])

  // Live auto-refresh every 60 seconds
  useEffect(() => {
    if (!shiftId) return
    const t = setInterval(() => load(false), 60_000)
    return () => clearInterval(t)
  }, [shiftId, load])

  const dpInfo = useMemo(() => {
    const m = new Map<string, DutyPointInfo>()
    dutyPoints.forEach((d) => m.set(d.id, d))
    return m
  }, [dutyPoints])

  const { groups, unassigned, stats } = useMemo(() => {
    const recMap = new Map(records.map((r) => [r.guardId, r]))
    const leaveMap = new Map(leaves.map((l) => [l.guardId, l]))

    const resolveStatus = (guardId: string, excusedFlag: boolean | undefined, dp: Assignment['dutyPoint']): { status: LiveStatus; excuseLabel?: string | null } => {
      const leave = leaveMap.get(guardId)
      if (excusedFlag || leave) {
        return { status: leave ? 'ON_LEAVE' : 'EXCUSED', excuseLabel: leave?.type || leave?.reason || null }
      }
      if (isOffDuty(dp)) return { status: 'OFF_DUTY' }
      const rec = recMap.get(guardId)
      if (!rec) return { status: 'NOT_SIGNED_IN' }
      const s = rec.status?.toUpperCase()
      if (s === 'PRESENT' || s === 'LATE') return { status: s as LiveStatus }
      if (s === 'ABSENT') return { status: 'ABSENT' }
      if (s === 'AWOL') return { status: 'AWOL' }
      if (s === 'OFF') return { status: 'OFF_DUTY' }
      if (s === 'LEAVE' || s === 'EXCUSED') return { status: 'ON_LEAVE' }
      return { status: 'NOT_SIGNED_IN' }
    }

    const entriesByDp = new Map<string, { name: string; zone: string; required: number | null; entries: RosterEntry[] }>()
    const unassignedEntries: RosterEntry[] = []
    const assignedGuardIds = new Set<string>()

    assignments.forEach((a) => {
      const gid = a.guard?.id || a.guardId
      if (!gid || !a.guard) return
      assignedGuardIds.add(gid)
      const dp = a.dutyPoint
      const { status, excuseLabel } = resolveStatus(gid, a.excused, dp)
      const info = dp?.id ? dpInfo.get(dp.id) : undefined
      const zoneName = info?.zone?.name || dp?.zone?.name || 'Unzoned'
      const entry: RosterEntry = {
        guard: a.guard,
        dutyPointName: dp?.name || 'Unassigned',
        dutyPointId: dp?.id || null,
        zoneName,
        status,
        signInTime: recMap.get(gid)?.signInTime || null,
        minutesLate: recMap.get(gid)?.minutesLate || 0,
        excuseLabel,
        isExcusedAssignment: a.excused,
      }
      const key = dp?.id || 'unassigned'
      if (!entriesByDp.has(key)) {
        entriesByDp.set(key, { name: dp?.name || 'Unassigned', zone: zoneName, required: info?.requiredGuards ?? null, entries: [] })
      }
      entriesByDp.get(key)!.entries.push(entry)
    })

    // Guards with attendance records today but no assignment
    records.forEach((r) => {
      if (assignedGuardIds.has(r.guardId) || !r.guard) return
      const s = r.status?.toUpperCase()
      const status: LiveStatus = s === 'PRESENT' || s === 'LATE' ? s : s === 'ABSENT' ? 'ABSENT' : s === 'AWOL' ? 'AWOL' : 'UNASSIGNED'
      unassignedEntries.push({
        guard: r.guard,
        dutyPointName: r.dutyPoint?.name || '—',
        dutyPointId: r.dutyPoint?.id || null,
        zoneName: 'Unassigned',
        status,
        signInTime: r.signInTime,
        minutesLate: r.minutesLate || 0,
      })
    })

    const groups = Array.from(entriesByDp.entries())
      .map(([id, g]) => ({
        id,
        ...g,
        entries: g.entries.sort((x, y) => STATUS_ORDER.indexOf(x.status) - STATUS_ORDER.indexOf(y.status) || x.guard.fullName.localeCompare(y.guard.fullName)),
      }))
      .sort((a, b) => a.zone.localeCompare(b.zone) || a.name.localeCompare(b.name))

    unassignedEntries.sort((x, y) => x.guard.fullName.localeCompare(y.guard.fullName))

    const allEntries = [...groups.flatMap((g) => g.entries), ...unassignedEntries]
    const count = (s: LiveStatus) => allEntries.filter((e) => e.status === s).length
    const stats = {
      deployed: allEntries.filter((e) => !['OFF_DUTY', 'ON_LEAVE', 'EXCUSED'].includes(e.status)).length,
      onDuty: count('PRESENT') + count('LATE'),
      late: count('LATE'),
      absent: count('ABSENT') + count('AWOL'),
      notSignedIn: count('NOT_SIGNED_IN'),
      onLeave: count('ON_LEAVE') + count('EXCUSED'),
      offDuty: count('OFF_DUTY'),
      unassigned: unassignedEntries.length,
    }

    return { groups, unassigned: unassignedEntries, stats }
  }, [assignments, records, leaves, dpInfo])

  const activeShift = shifts.find((s) => s.id === shiftId)

  return (
    <div className="space-y-5">
      <PageHeader
        icon={Radar}
        title="Live Operations"
        description={activeShift ? `${activeShift.name} shift · live guard status by duty point` : 'Live guard status by duty point'}
        color="blue"
        livePulse
        badge={lastUpdated ? `Updated ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'Connecting…'}
        stats={[
          { label: 'Deployed', value: <NumberTicker value={stats.deployed} /> },
          { label: 'On Duty', value: <NumberTicker value={stats.onDuty} />, highlight: true },
          { label: 'Late', value: <NumberTicker value={stats.late} /> },
          { label: 'Not Signed In', value: <NumberTicker value={stats.notSignedIn} />, highlight: stats.notSignedIn > 0 },
          { label: 'On Leave', value: <NumberTicker value={stats.onLeave} /> },
        ]}
      />

      {/* Controls */}
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm">
        <CardContent className="p-3 sm:p-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 block">Date</Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10 text-sm font-medium" />
            </div>
            <div>
              <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 block">Shift</Label>
              <Select value={shiftId} onValueChange={setShiftId}>
                <SelectTrigger className="h-10 text-sm font-medium"><SelectValue placeholder="Select shift" /></SelectTrigger>
                <SelectContent>
                  {shifts.map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.name} ({s.startTime}–{s.endTime})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-48 rounded-2xl" />)}
        </div>
      ) : groups.length === 0 && unassigned.length === 0 ? (
        <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80">
          <EmptyState
            icon={Users}
            title="No deployments for this shift"
            description="Assign guards to duty points from the Duty Roster to see live status here."
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => {
            const onPost = g.entries.filter((e) => e.status === 'PRESENT' || e.status === 'LATE').length
            const understaffed = g.required != null && onPost < g.required
            return (
              <Card key={g.id} className={cn(
                'border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm overflow-hidden',
                understaffed && 'border-amber-300/70 dark:border-amber-800/60'
              )}>
                <CardContent className="p-0">
                  <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        {g.name}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">{g.zone}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {understaffed && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                          <AlertTriangle className="h-3 w-3" />
                          {onPost}/{g.required}
                        </span>
                      )}
                      <StatusBadge status={onPost > 0 ? 'present' : 'absent'} className="!text-[10px] !px-2 !py-0.5" />
                    </div>
                  </div>
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {g.entries.map((e) => (
                      <li key={`${e.guard.id}-${g.id}`} className="flex items-center gap-3 px-4 py-2.5">
                        <div className="relative h-8 w-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[10px] font-bold text-slate-500 overflow-hidden shrink-0">
                          {e.guard.photoUrl ? (
                            <Image src={e.guard.photoUrl} alt={e.guard.fullName} fill sizes="32px" className="object-cover object-top" />
                          ) : (
                            e.guard.fullName.split(' ').map((n) => n[0]).slice(0, 2).join('')
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">{e.guard.fullName}</p>
                          <p className="text-[10px] text-slate-500 truncate">
                            {e.guard.badgeId}{e.guard.designation ? ` · ${e.guard.designation}` : ''}
                            {e.signInTime ? ` · In ${fmtTime(e.signInTime)}` : ''}
                            {e.minutesLate > 0 ? ` · ${e.minutesLate}m late` : ''}
                          </p>
                        </div>
                        <StatusBadge
                          status={e.status === 'NOT_SIGNED_IN' ? 'pending' : e.status === 'ON_LEAVE' || e.status === 'EXCUSED' ? 'warning' : e.status}
                          className="!text-[10px] !px-2 !py-0.5 shrink-0"
                        />
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )
          })}

          {unassigned.length > 0 && (
            <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm overflow-hidden md:col-span-2 xl:col-span-3">
              <CardContent className="p-0">
                <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                  <Users className="h-3.5 w-3.5 text-slate-400" />
                  <p className="text-sm font-bold text-slate-900 dark:text-white">Signed in without a posting</p>
                  <span className="text-[11px] text-slate-500">({unassigned.length})</span>
                </div>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {unassigned.map((e) => (
                    <li key={e.guard.id} className="flex items-center gap-3 px-4 py-2.5">
                      <div className="relative h-8 w-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[10px] font-bold text-slate-500 overflow-hidden shrink-0">
                        {e.guard.photoUrl ? (
                          <Image src={e.guard.photoUrl} alt={e.guard.fullName} fill sizes="32px" className="object-cover object-top" />
                        ) : (
                          e.guard.fullName.split(' ').map((n) => n[0]).slice(0, 2).join('')
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">{e.guard.fullName}</p>
                        <p className="text-[10px] text-slate-500 truncate">
                          {e.guard.badgeId} · {e.dutyPointName}
                          {e.signInTime ? ` · In ${fmtTime(e.signInTime)}` : ''}
                        </p>
                      </div>
                      <StatusBadge status={e.status === 'UNASSIGNED' ? 'pending' : e.status} className="!text-[10px] !px-2 !py-0.5 shrink-0" />
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  )
}
