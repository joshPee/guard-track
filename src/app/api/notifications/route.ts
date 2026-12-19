import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { sessionCan } from '@/lib/permissions'

export interface NotificationItem {
  id: string
  type: 'INCIDENT' | 'LEAVE' | 'HANDOVER' | 'UNDERSTAFFED' | 'ALERT'
  severity: 'CRITICAL' | 'WARNING' | 'INFO'
  title: string
  description: string
  href: string
  createdAt: string
}

// Aggregates the key operational alerts into a single feed for the top-bar bell.
// Role-aware: permission-gated sections only appear for users who can act on them.
export async function GET() {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const tomorrow = new Date(today)
    tomorrow.setDate(tomorrow.getDate() + 1)

    const [canApproveLeave, canManageHandovers] = await Promise.all([
      sessionCan(session.user, 'hr.leave.approve'),
      sessionCan(session.user, 'ops.handovers.write'),
    ])

    const [openIncidents, pendingLeaves, pendingHandovers, assignmentsToday, dutyPoints, alertSettings, todayAttendance] = await Promise.all([
      prisma.incident.findMany({
        where: { status: { in: ['REPORTED', 'INVESTIGATING', 'RESPONDING'] } },
        orderBy: [{ severity: 'desc' }, { incidentDate: 'desc' }],
        take: 20,
        select: {
          id: true, severity: true, status: true, summary: true,
          dutyPointName: true, incidentDate: true, createdAt: true,
        },
      }),
      canApproveLeave
        ? prisma.$queryRawUnsafe<{ id: string; type: string; "guardId": string; "startDate": Date; "endDate": Date; reason: string | null }[]>(
            `SELECT id, type, "guardId", "startDate", "endDate", reason FROM leave_records WHERE status = 'PENDING' ORDER BY "createdAt" DESC LIMIT 20`
          )
        : Promise.resolve([]),
      canManageHandovers
        ? prisma.shiftHandover.findMany({
            where: { status: 'SUBMITTED' },
            orderBy: { submittedAt: 'desc' },
            take: 10,
            include: {
              shift: { select: { name: true } },
              outgoingUser: { select: { name: true } },
            },
          })
        : Promise.resolve([]),
      prisma.dailyDutyAssignment.groupBy({
        by: ['dutyPointId'],
        where: { date: { gte: today, lt: tomorrow } },
        _count: { _all: true },
      }),
      prisma.dutyPoint.findMany({
        where: { isActive: true, requiredGuards: { not: null } },
        select: { id: true, name: true, requiredGuards: true, zone: { select: { name: true } } },
      }),
      prisma.setting.findUnique({ where: { key: 'alert_settings' } }),
      prisma.attendanceRecord.groupBy({
        by: ['status'],
        where: { shiftDate: { gte: today, lt: tomorrow } },
        _count: { _all: true },
      }),
    ])

    const items: NotificationItem[] = []

    for (const i of openIncidents) {
      items.push({
        id: `incident-${i.id}`,
        type: 'INCIDENT',
        severity: i.severity === 'CRITICAL' ? 'CRITICAL' : i.severity === 'WARNING' ? 'WARNING' : 'INFO',
        title: `${i.severity === 'CRITICAL' ? 'Critical incident' : i.severity === 'WARNING' ? 'Warning incident' : 'Incident'} — ${i.dutyPointName || 'General'}`,
        description: i.summary,
        href: '/incidents',
        createdAt: (i.incidentDate || i.createdAt).toISOString(),
      })
    }

    for (const l of pendingLeaves) {
      items.push({
        id: `leave-${l.id}`,
        type: 'LEAVE',
        severity: 'WARNING',
        title: `${l.type.replace(/_/g, ' ')} request pending`,
        description: l.reason || 'Awaiting approval',
        href: '/leave',
        createdAt: new Date(l.startDate).toISOString(),
      })
    }

    for (const h of pendingHandovers) {
      items.push({
        id: `handover-${h.id}`,
        type: 'HANDOVER',
        severity: 'INFO',
        title: `Shift handover awaiting acknowledgement — ${h.shift.name}`,
        description: h.outgoingUser?.name ? `Submitted by ${h.outgoingUser.name}` : 'Pending acknowledgement',
        href: '/shift-handover',
        createdAt: (h.submittedAt || h.createdAt).toISOString(),
      })
    }

    // Understaffed posts — only meaningful once today's roster exists
    if (assignmentsToday.length > 0) {
      const assignedByDp = new Map(assignmentsToday.map((a) => [a.dutyPointId, a._count._all]))
      for (const dp of dutyPoints) {
        const assigned = assignedByDp.get(dp.id) || 0
        const required = dp.requiredGuards || 0
        if (required > 0 && assigned < required) {
          items.push({
            id: `understaffed-${dp.id}`,
            type: 'UNDERSTAFFED',
            severity: assigned === 0 ? 'CRITICAL' : 'WARNING',
            title: `${dp.name} understaffed`,
            description: `${assigned} of ${required} guards assigned today${dp.zone?.name ? ` · ${dp.zone.name}` : ''}`,
            href: '/duty-points',
            createdAt: today.toISOString(),
          })
        }
      }
    }

    // Configurable threshold alerts (formerly the dashboard banner) — from alert_settings
    try {
      const settings = alertSettings ? JSON.parse(alertSettings.value) : null
      if (settings?.enableAlerts) {
        const countFor = (s: string) => todayAttendance.find((r) => r.status === s)?._count._all || 0
        const totalActive = await prisma.guard.count({ where: { status: 'ACTIVE' } })
        const present = countFor('PRESENT') + countFor('LATE')
        const absent = countFor('ABSENT') + countFor('AWOL')
        const late = countFor('LATE')
        const attendanceRate = totalActive > 0 ? (present / totalActive) * 100 : 0
        const absentRate = totalActive > 0 ? (absent / totalActive) * 100 : 0
        const lateRate = totalActive > 0 ? (late / totalActive) * 100 : 0

        const push = (severity: NotificationItem['severity'], title: string, description: string) =>
          items.push({
            id: `alert-${severity}-${title.slice(0, 24)}`,
            type: 'ALERT', severity, title, description,
            href: '/settings', createdAt: new Date().toISOString(),
          })

        if (absentRate > (settings.highAbsenteeismThreshold ?? 100)) {
          push('CRITICAL', 'High absenteeism rate', `${absentRate.toFixed(0)}% exceeds threshold of ${settings.highAbsenteeismThreshold}%`)
        }
        if (lateRate > (settings.highLateThreshold ?? 100)) {
          push('WARNING', 'High late arrival rate', `${lateRate.toFixed(0)}% exceeds threshold of ${settings.highLateThreshold}%`)
        }
        if (attendanceRate < (settings.lowAttendanceThreshold ?? -1)) {
          push('WARNING', 'Low attendance rate', `${attendanceRate.toFixed(0)}% below threshold of ${settings.lowAttendanceThreshold}%`)
        }
        const activeDutyPoints = await prisma.dutyPoint.count({ where: { isActive: true } })
        const coveredCount = assignmentsToday.length > 0
          ? new Set(assignmentsToday.map((a) => a.dutyPointId)).size
          : 0
        if (activeDutyPoints > 0 && assignmentsToday.length > 0 && coveredCount < activeDutyPoints * 0.8) {
          push('INFO', 'Duty point coverage low', `${activeDutyPoints - coveredCount} duty points have no guards assigned today`)
        }
      }
    } catch {
      // Malformed alert_settings JSON shouldn't break the feed
    }

    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    return NextResponse.json({ items: items.slice(0, 30), generatedAt: new Date().toISOString() })
  } catch (error) {
    console.error('notifications GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
