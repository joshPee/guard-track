import { prisma } from '@/lib/prisma'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { SummaryCard } from '@/components/ui/summary-card'
import { PageHeader } from '@/components/ui/page-header'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CampusCoverageMap } from '@/components/ui/campus-coverage-map'
import { DashboardAutoRefresh } from '@/components/DashboardAutoRefresh'
import { PortalOverviewStrip } from '@/components/PortalOverviewStrip'
import dynamic from 'next/dynamic'
import { NeedsAttentionCard } from '@/components/dashboard/needs-attention-card'
import { ShiftNotesWidget } from '@/components/dashboard/shift-notes-widget'
import { IncidentAlertBanner } from '@/components/dashboard/incident-alert-banner'
import { GuardPerformanceHighlights } from '@/components/dashboard/guard-performance-highlights'
import { DailyBriefing } from '@/components/dashboard/daily-briefing'
import { WeatherWidget } from '@/components/dashboard/weather-widget'
import { ZoneCoverageBreakdown } from '@/components/dashboard/zone-coverage-breakdown'
import { GuardAttendanceStreaks } from '@/components/dashboard/guard-attendance-streaks'
import { Skeleton, SkeletonCard, SkeletonChart } from '@/components/ui/skeleton'
import { DateRangeFilter } from '@/components/dashboard/date-range-filter'

const AttendanceBreakdownCard = dynamic(
  () => import('@/components/dashboard/attendance-breakdown-card').then((m) => m.AttendanceBreakdownCard),
  { ssr: false, loading: () => <SkeletonChart /> }
)
import { NumberTicker } from '@/components/magicui/number-ticker'
import {
  Shield,
  Clock,
  UserX,
  Users,
  CheckCircle,
  MapPin,
  ArrowRight,
  Sun,
  Moon,
  AlertTriangle,
  Building,
  CalendarCheck,
  Plus,
  FileText
} from 'lucide-react'
import Link from 'next/link'

async function getDashboardStats() {
  try {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const startOfToday = new Date(today)
    const endOfToday = new Date(today)
    endOfToday.setHours(23, 59, 59, 999)

    const yesterday = new Date(today)
    yesterday.setDate(yesterday.getDate() - 1)

    // Get last 7 days for sparklines
    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today)
      d.setDate(d.getDate() - (6 - i))
      d.setHours(0, 0, 0, 0)
      return d
    })

    const [totalGuards, allDutyPoints, records, yesterdayRecords, recentRecords, alertSettings, onLeaveRows, pendingLeaveRows, sparklineData, dailyAssignments] = await Promise.all([
      prisma.guard.count({
        where: { status: 'ACTIVE' },
      }),
      prisma.dutyPoint.findMany({
        where: { isActive: true },
        include: { zone: true },
        orderBy: { name: 'asc' },
      }),
      prisma.attendanceRecord.findMany({
        where: {
          shiftDate: today,
        },
        include: {
          guard: true,
        },
      }),
      prisma.attendanceRecord.findMany({
        where: {
          shiftDate: yesterday,
        },
        select: { status: true },
      }),
      prisma.attendanceRecord.findMany({
        where: {
          shiftDate: today,
        },
        include: {
          guard: true,
          dutyPoint: true,
          shift: true,
        },
        orderBy: {
          createdAt: 'desc',
        },
        take: 6,
      }),
      prisma.setting.findUnique({
        where: { key: 'alert_settings' },
      }),
      // Approved leave overlapping today + pending approvals count
      prisma.$queryRawUnsafe<any[]>(`
        SELECT l.id, l.type, g."fullName" AS "guardName", g."badgeId" AS "guardBadgeId"
        FROM leave_records l
        JOIN guards g ON l."guardId" = g.id
        WHERE l.status = 'APPROVED'
          AND l."startDate" <= $1::timestamp
          AND l."endDate" >= $2::timestamp
        ORDER BY g."fullName" ASC;
      `, endOfToday.toISOString(), startOfToday.toISOString()),
      prisma.$queryRawUnsafe<any[]>(`
        SELECT COUNT(*)::int AS count FROM leave_records WHERE status = 'PENDING';
      `),
      // Sparkline data for last 7 days
      prisma.attendanceRecord.groupBy({
        by: ['shiftDate', 'status'],
        where: {
          shiftDate: {
            gte: last7Days[0],
            lte: endOfToday,
          },
        },
        _count: {
          status: true,
        },
      }),
      // Daily assignments for today
      prisma.dailyDutyAssignment.findMany({
        where: {
          date: today,
        },
        include: {
          guard: true,
          dutyPoint: true,
          shift: true,
        },
      }),
    ])

    const present = records.filter((r) => r.status === 'PRESENT').length
    const late = records.filter((r) => r.status === 'LATE').length
    const absent = records.filter((r) => r.status === 'ABSENT').length
    const notSignedIn = Math.max(0, totalGuards - records.length)

    // Yesterday's counts for delta comparisons
    const yPresent = yesterdayRecords.filter((r) => r.status === 'PRESENT').length
    const yLate = yesterdayRecords.filter((r) => r.status === 'LATE').length
    const yAbsent = yesterdayRecords.filter((r) => r.status === 'ABSENT').length
    const yNotSignedIn = Math.max(0, totalGuards - yesterdayRecords.length)

    // Process sparkline data for last 7 days
    const sparklinePresent = last7Days.map((date) => {
      const dayRecords = sparklineData.filter(
        (r) => new Date(r.shiftDate).toDateString() === date.toDateString() && r.status === 'PRESENT'
      )
      return dayRecords.reduce((sum, r) => sum + r._count.status, 0)
    })

    const sparklineLate = last7Days.map((date) => {
      const dayRecords = sparklineData.filter(
        (r) => new Date(r.shiftDate).toDateString() === date.toDateString() && r.status === 'LATE'
      )
      return dayRecords.reduce((sum, r) => sum + r._count.status, 0)
    })

    const sparklineAbsent = last7Days.map((date) => {
      const dayRecords = sparklineData.filter(
        (r) => new Date(r.shiftDate).toDateString() === date.toDateString() && r.status === 'ABSENT'
      )
      return dayRecords.reduce((sum, r) => sum + r._count.status, 0)
    })

    const sparklineNotSignedIn = last7Days.map((date, index) => {
      const dayRecords = sparklineData.filter(
        (r) => new Date(r.shiftDate).toDateString() === date.toDateString()
      )
      const totalRecords = dayRecords.reduce((sum, r) => sum + r._count.status, 0)
      return Math.max(0, totalGuards - totalRecords)
    })

    // Hourly check-in histogram (0-23) for the analytics chart
    const hourlyCheckIns = new Array(24).fill(0) as number[]
    records.forEach((r) => {
      if (r.signInTime) {
        hourlyCheckIns[new Date(r.signInTime).getHours()]++
      }
    })

    // Calculate unique duty points covered today (either assigned or checked in)
    const coveredDutyPoints = new Set([
      ...records.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').map((r) => r.dutyPointId),
      ...dailyAssignments.map((a) => a.dutyPointId),
    ].filter(Boolean)).size

    // Map each official duty point for the visual map using daily assignments
    const mappedDutyPoints = allDutyPoints.map((dp) => {
      // Find all assignments for this duty point
      const assignments = dailyAssignments.filter((a) => a.dutyPointId === dp.id)
      // Find attendance records for this duty point
      const attendanceRecords = records.filter(
        (r) => r.dutyPointId === dp.id && (r.status === 'PRESENT' || r.status === 'LATE')
      )

      // Get guard count (prefer assignments, fallback to attendance)
      const guardCount = assignments.length > 0 ? assignments.length : attendanceRecords.length
      const firstAssignment = assignments[0]
      const firstAttendance = attendanceRecords[0]

      return {
        id: dp.id,
        name: dp.name,
        zoneName: dp.zone?.name || 'Unassigned',
        isCovered: guardCount > 0,
        assignedGuardName: guardCount > 1 ? `${guardCount} Guards` : (firstAssignment?.guard?.fullName || firstAttendance?.guard?.fullName),
        assignedGuardBadge: firstAssignment?.guard?.badgeId || firstAttendance?.guard?.badgeId,
        signInTime: firstAttendance?.signInTime
          ? new Date(firstAttendance.signInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : undefined,
        status: firstAttendance?.status,
        isAssigned: assignments.length > 0,
        guardCount,
      }
    })

    // Parse alert settings and generate alerts
    let alerts: Array<{ type: 'warning' | 'error' | 'info'; message: string }> = []
    const settings = alertSettings ? JSON.parse(alertSettings.value) : null

    if (settings?.enableAlerts) {
      const attendanceRate = totalGuards > 0 ? ((present + late) / totalGuards) * 100 : 0
      const absentRate = totalGuards > 0 ? (absent / totalGuards) * 100 : 0
      const lateRate = totalGuards > 0 ? (late / totalGuards) * 100 : 0

      if (absentRate > settings.highAbsenteeismThreshold) {
        alerts.push({
          type: 'error',
          message: `High absenteeism rate: ${absentRate.toFixed(0)}% exceeds threshold of ${settings.highAbsenteeismThreshold}%`,
        })
      }

      if (lateRate > settings.highLateThreshold) {
        alerts.push({
          type: 'warning',
          message: `High late arrival rate: ${lateRate.toFixed(0)}% exceeds threshold of ${settings.highLateThreshold}%`,
        })
      }

      if (attendanceRate < settings.lowAttendanceThreshold) {
        alerts.push({
          type: 'warning',
          message: `Low attendance rate: ${attendanceRate.toFixed(0)}% below threshold of ${settings.lowAttendanceThreshold}%`,
        })
      }

      if (coveredDutyPoints < allDutyPoints.length * 0.8) {
        alerts.push({
          type: 'info',
          message: `${allDutyPoints.length - coveredDutyPoints} duty points not covered today`,
        })
      }
    }

    return {
      present,
      late,
      absent,
      notSignedIn,
      total: totalGuards,
      totalDutyPoints: allDutyPoints.length,
      coveredDutyPoints,
      mappedDutyPoints,
      recentRecords,
      alerts,
      onLeaveToday: onLeaveRows ?? [],
      pendingLeaveCount: pendingLeaveRows?.[0]?.count ?? 0,
      hourlyCheckIns,
      yesterday: { present: yPresent, late: yLate, absent: yAbsent, notSignedIn: yNotSignedIn },
      sparklines: {
        present: sparklinePresent,
        late: sparklineLate,
        absent: sparklineAbsent,
        notSignedIn: sparklineNotSignedIn,
      },
    }
  } catch (error) {
    console.error('Error fetching dashboard stats:', error)
    return {
      present: 0,
      late: 0,
      absent: 0,
      notSignedIn: 0,
      total: 0,
      totalDutyPoints: 0,
      coveredDutyPoints: 0,
      mappedDutyPoints: [],
      recentRecords: [],
      alerts: [],
      onLeaveToday: [],
      pendingLeaveCount: 0,
      hourlyCheckIns: new Array(24).fill(0),
      yesterday: { present: 0, late: 0, absent: 0, notSignedIn: 0 },
      sparklines: {
        present: [0, 0, 0, 0, 0, 0, 0],
        late: [0, 0, 0, 0, 0, 0, 0],
        absent: [0, 0, 0, 0, 0, 0, 0],
        notSignedIn: [0, 0, 0, 0, 0, 0, 0],
      },
    }
  }
}

export default async function DashboardPage() {
  const session = await getServerSession(authOptions)

  if (!session) {
    redirect('/login')
  }

  const stats = await getDashboardStats()
  const isSupervisor = session.user.role === 'SUPERVISOR'

  // Determine current active shift by hour
  const currentHour = new Date().getHours()
  const isDayShift = currentHour >= 6 && currentHour < 18
  const currentShiftName = isDayShift ? 'Day Shift' : 'Night Shift'
  const currentShiftHours = isDayShift ? '05:30 – 17:30' : '17:30 – 05:30'

  const coveragePercent = stats.totalDutyPoints > 0
    ? Math.round((stats.coveredDutyPoints / stats.totalDutyPoints) * 100)
    : 0

  const attendanceRate = stats.total > 0
    ? Math.round(((stats.present + stats.late) / stats.total) * 100)
    : 0

  const hasAlerts = stats.alerts && stats.alerts.length > 0

  // Delta vs yesterday — lowerIsBetter inverts sentiment for late/absent/pending
  const deltaFor = (todayValue: number, yesterdayValue: number, lowerIsBetter = false) => {
    const diff = todayValue - yesterdayValue
    if (diff === 0) return { text: 'Same as yesterday', sentiment: 'neutral' as const }
    const improved = lowerIsBetter ? diff < 0 : diff > 0
    return {
      text: `${diff > 0 ? '+' : ''}${diff} vs yesterday`,
      sentiment: (improved ? 'positive' : 'negative') as 'positive' | 'negative',
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6 pb-6">
      {/* Page Header */}
      <PageHeader
        icon={Shield}
        title="Security Command Center"
        color="emerald"
        livePulse
        stats={[
          { label: 'Total Guards', value: <NumberTicker value={stats.total} /> },
          { label: 'Present Today', value: <NumberTicker value={stats.present} /> },
          { label: 'Late', value: <NumberTicker value={stats.late} />, highlight: stats.late > 0 },
          { label: 'Absent', value: <NumberTicker value={stats.absent} />, highlight: stats.absent > 0 },
        ]}
        actions={
          <>
            <DateRangeFilter />
            {isSupervisor && (
              <>
                <Link
                  href="/attendance"
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition-all"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Record Attendance
                </Link>
                <Link
                  href="/guards"
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold shadow-sm transition-all"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Guard
                </Link>
                <Link
                  href="/reports"
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold shadow-sm transition-all"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Reports
                </Link>
              </>
            )}
          </>
        }
      />
      <DashboardAutoRefresh />

      {/* Daily Briefing */}
      <DailyBriefing />

      {/* Needs Attention Widget */}
      <NeedsAttentionCard />

      {/* Incident Alerts */}
      <IncidentAlertBanner />

      {/* Alerts Banner */}
      {hasAlerts && (
        <div className="space-y-2 font-ibm-plex-sans">
          {stats.alerts.map((alert, idx) => (
            <div
              key={idx}
              className={`flex items-center gap-3 p-4 rounded-xl border-2 shadow-lg ${
                alert.type === 'error'
                  ? 'bg-rose-600 text-white border-rose-700 dark:bg-rose-900 dark:border-rose-800'
                  : alert.type === 'warning'
                  ? 'bg-amber-500 text-white border-amber-600 dark:bg-amber-700 dark:border-amber-800'
                  : 'bg-blue-600 text-white border-blue-700 dark:bg-blue-900 dark:border-blue-800'
              }`}
            >
              {alert.type === 'error' ? (
                <AlertTriangle className="h-6 w-6 shrink-0" />
              ) : alert.type === 'warning' ? (
                <AlertTriangle className="h-6 w-6 shrink-0" />
              ) : (
                <AlertTriangle className="h-6 w-6 shrink-0" />
              )}
              <p className="text-sm font-bold flex-1">{alert.message}</p>
              {isSupervisor && (
                <Link
                  href="/settings"
                  className="text-xs font-semibold bg-white/20 hover:bg-white/30 px-3 py-1.5 rounded-lg transition-colors ml-auto"
                >
                  Configure alerts
                </Link>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Operational Shift Status Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 sm:p-5 rounded-2xl border border-slate-200/50 dark:border-slate-700/50 bg-white/70 dark:bg-slate-900/70 backdrop-blur-md shadow-lg gap-4 font-ibm-plex-sans">
        <div className="flex items-center gap-3">
          <div className={`p-2.5 rounded-xl ${isDayShift ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'}`}>
            {isDayShift ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Current Operation</span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Active Shift
              </span>
            </div>
            <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              {currentShiftName} <span className="text-xs font-normal text-slate-500">({currentShiftHours})</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs sm:text-sm self-end sm:self-center">
          <div>
            <p className="text-slate-500 text-right text-[11px] font-medium">Duty Coverage</p>
            <p className="font-bold text-slate-900 dark:text-white text-right">
              {stats.coveredDutyPoints} / {stats.totalDutyPoints} Posts ({coveragePercent}%)
            </p>
          </div>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-stretch">
        <SummaryCard
          title="Present"
          value={<NumberTicker value={stats.present} />}
          subtitle="On Schedule"
          icon={CheckCircle}
          badge={{ text: `${attendanceRate}% Rate`, variant: 'emerald' }}
          delta={deltaFor(stats.present, stats.yesterday.present)}
          footerText={`${stats.total} total guards`}
          href="/attendance"
          className="animate-fade-in-up animation-delay-0"
          sparklineData={stats.sparklines.present}
          sparklineColor="#ffffff"
        />

        <SummaryCard
          title="Late"
          value={<NumberTicker value={stats.late} />}
          subtitle="Past Grace Period"
          icon={Clock}
          badge={{ text: stats.late > 0 ? 'Attention' : 'On Schedule', variant: 'violet' }}
          delta={deltaFor(stats.late, stats.yesterday.late, true)}
          footerText="Today's shift"
          href="/attendance"
          className="animate-fade-in-up animation-delay-1"
          sparklineData={stats.sparklines.late}
          sparklineColor="#ffffff"
        />

        <SummaryCard
          title="Absent"
          value={<NumberTicker value={stats.absent} />}
          subtitle="Unexcused / Missing"
          icon={UserX}
          badge={{ text: stats.absent > 0 ? 'Follow Up' : 'None Today', variant: 'rose' }}
          delta={deltaFor(stats.absent, stats.yesterday.absent, true)}
          footerText="Review required"
          href="/attendance"
          className="animate-fade-in-up animation-delay-2"
          sparklineData={stats.sparklines.absent}
          sparklineColor="#ffffff"
        />

        <SummaryCard
          title="Not Signed In"
          value={<NumberTicker value={stats.notSignedIn} />}
          subtitle="No Record Yet"
          icon={Users}
          badge={{ text: stats.notSignedIn > 0 ? 'Pending' : 'Complete', variant: 'orange' }}
          delta={deltaFor(stats.notSignedIn, stats.yesterday.notSignedIn, true)}
          footerText="Awaiting sign-in"
          href="/attendance"
          className="animate-fade-in-up animation-delay-3"
          sparklineData={stats.sparklines.notSignedIn}
          sparklineColor="#ffffff"
        />
      </div>

      {/* Interactive Visual Campus Map & Patrol Grid */}
      <CampusCoverageMap
        dutyPoints={stats.mappedDutyPoints}
        totalPoints={stats.totalDutyPoints}
        coveredCount={stats.coveredDutyPoints}
        className="animate-fade-in-up"
      />

      {/* Attendance Analytics Chart */}
      <AttendanceBreakdownCard
        present={stats.present}
        late={stats.late}
        absent={stats.absent}
        notSignedIn={stats.notSignedIn}
        hourlyCheckIns={stats.hourlyCheckIns}
      />

      {/* Cross-portal live stats (visitors + equipment) */}
      <PortalOverviewStrip />

      {/* Leave & Exeat Strip */}
      {(stats.onLeaveToday.length > 0 || (isSupervisor && stats.pendingLeaveCount > 0)) && (
        <Card className="border-sky-200 dark:border-sky-900 bg-sky-50/60 dark:bg-sky-950/20 shadow-sm font-ibm-plex-sans">
          <CardContent className="p-3.5 sm:p-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex items-center gap-2.5 shrink-0">
                <div className="p-2 rounded-lg bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300">
                  <CalendarCheck className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {stats.onLeaveToday.length > 0
                      ? `${stats.onLeaveToday.length} guard${stats.onLeaveToday.length !== 1 ? 's' : ''} on approved leave today`
                      : 'Leave & Exeats'}
                  </p>
                  {isSupervisor && stats.pendingLeaveCount > 0 && (
                    <p className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                      {stats.pendingLeaveCount} pending approval{stats.pendingLeaveCount !== 1 ? 's' : ''}
                    </p>
                  )}
                </div>
              </div>

              {stats.onLeaveToday.length > 0 && (
                <div className="flex flex-wrap gap-1.5 flex-1 min-w-0">
                  {stats.onLeaveToday.map((l: any) => (
                    <span
                      key={l.id}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-slate-800 border border-sky-200 dark:border-sky-800 text-[11px] font-medium text-slate-700 dark:text-slate-300"
                      title={l.guardBadgeId}
                    >
                      <span className="font-semibold">{l.guardName}</span>
                      <span className="text-slate-400">·</span>
                      <span className="text-sky-700 dark:text-sky-300 font-semibold">{l.type?.replace(/_/g, ' ')}</span>
                    </span>
                  ))}
                </div>
              )}

              <Link
                href="/leave"
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300 text-xs font-semibold hover:bg-sky-100 dark:hover:bg-sky-900/40 transition-colors shrink-0 self-start sm:self-center"
              >
                <span>Manage Leave</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Two Column Grid: Recent Activity, Quick Actions & Widgets */}
      <div className="grid gap-4 lg:grid-cols-1 xl:grid-cols-3 pb-6">
        {/* Recent Attendance Activity */}
        <Card className="lg:col-span-2 xl:col-span-2 border-slate-200/50 dark:border-slate-700/50 shadow-lg animate-fade-in-up font-ibm-plex-sans backdrop-blur-sm bg-white/80 dark:bg-slate-900/80">
          <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
              <Shield className="h-4 w-4 text-emerald-600" />
              Recent Attendance Check-Ins Today
            </CardTitle>
            <Link
              href="/attendance"
              className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 flex items-center gap-1"
            >
              <span>View Full Roster</span>
              <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="pt-4">
            {stats.recentRecords.length === 0 ? (
              <div className="py-12 text-center">
                <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-slate-100 dark:bg-slate-800 mb-4">
                  <Clock className="h-8 w-8 text-slate-400" />
                </div>
                <p className="text-base font-semibold text-slate-900 dark:text-white mb-1">No check-ins yet</p>
                <p className="text-sm text-slate-500 mb-4">Guards haven't started checking in for today's shift.</p>
                <Link
                  href="/attendance"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
                >
                  <Plus className="h-4 w-4" />
                  Record First Check-in
                </Link>
              </div>
            ) : (
              <div className="relative">
                <div className="absolute left-4 top-0 bottom-0 w-0.5 bg-slate-200 dark:bg-slate-700" />
                <div className="space-y-4">
                  {stats.recentRecords.map((rec: any) => (
                    <div key={rec.id} className="relative flex items-start gap-4">
                      <div className="relative z-10 flex items-center justify-center w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400 shrink-0">
                        <Shield className="h-4 w-4" />
                      </div>
                      <div className="flex-1 min-w-0 bg-white dark:bg-slate-800 rounded-lg p-3 border border-slate-200 dark:border-slate-700">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-[10px] font-bold shrink-0">
                              {rec.guard?.fullName?.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase() || 'GD'}
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                                {rec.guard?.fullName || 'Guard'}
                              </p>
                              <p className="text-xs text-slate-500 truncate flex items-center gap-1">
                                <MapPin className="h-3 w-3" />
                                {rec.dutyPoint?.name || 'Unassigned Post'}
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                                rec.status === 'PRESENT'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                  : rec.status === 'LATE'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                  : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                              }`}
                            >
                              {rec.status}
                            </span>
                            {rec.signInTime && (
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                {new Date(rec.signInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Quick Management Shortcuts & Widgets */}
        <div className="space-y-4">
          <Card className="border-slate-200/50 dark:border-slate-700/50 shadow-lg animate-fade-in-up font-ibm-plex-sans backdrop-blur-sm bg-white/80 dark:bg-slate-900/80">
            <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
              <CardTitle className="text-base font-semibold text-slate-900 dark:text-white">
                Command Center Shortcuts
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-3 space-y-2">
              <Link
                href="/attendance"
                className="flex items-center justify-between p-2.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <CheckCircle className="h-4 w-4 text-emerald-600" />
                  Take Shift Attendance
                </span>
                <ArrowRight className="h-3 w-3 text-slate-400" />
              </Link>
              <Link
                href="/duty-points"
                className="flex items-center justify-between p-2.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Building className="h-4 w-4 text-teal-600" />
                  {stats.totalDutyPoints} Campus Posts Roster
                </span>
                <ArrowRight className="h-3 w-3 text-slate-400" />
              </Link>
              <Link
                href="/guards"
                className="flex items-center justify-between p-2.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-blue-600" />
                  Manage Personnel ({stats.total})
                </span>
                <ArrowRight className="h-3 w-3 text-slate-400" />
              </Link>
              <Link
                href="/reports"
                className="flex items-center justify-between p-2.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-violet-600" />
                  Export Daily / Monthly PDF
                </span>
                <ArrowRight className="h-3 w-3 text-slate-400" />
              </Link>
            </CardContent>
          </Card>

          {/* Shift Notes Widget */}
          <ShiftNotesWidget />

          {/* Guard Performance Highlights */}
          <GuardPerformanceHighlights />

          {/* Attendance Streaks */}
          <GuardAttendanceStreaks />

          {/* Weather Widget */}
          <WeatherWidget />
        </div>
      </div>

      {/* Zone Coverage Breakdown */}
      <ZoneCoverageBreakdown />
    </div>
  )
}
