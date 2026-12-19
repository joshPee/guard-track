import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit'
import { sessionCan } from '@/lib/permissions'
import { z } from 'zod'

const generateSchema = z.object({
  reportDate: z.string().optional(),
  date: z.string().optional(),
  shiftId: z.string().min(1),
  remarks: z.string().max(4000).optional().nullable(),
})

const includeRelations = {
  shift: { select: { id: true, name: true, startTime: true, endTime: true } },
  preparedBy: { select: { id: true, name: true } },
  approvedBy: { select: { id: true, name: true } },
} as const

async function buildSnapshot(reportDate: Date, shiftId: string) {
  const dayStart = new Date(reportDate)
  dayStart.setHours(0, 0, 0, 0)
  const dayEnd = new Date(reportDate)
  dayEnd.setHours(23, 59, 59, 999)

  const [attendance, incidents, occurrences, assignments, leaves] = await Promise.all([
    prisma.attendanceRecord.findMany({
      where: { shiftDate: { gte: dayStart, lte: dayEnd }, shiftId },
      select: { status: true, minutesLate: true },
    }),
    prisma.incident.findMany({
      where: { incidentDate: { gte: dayStart, lte: dayEnd }, shiftId },
      select: { severity: true, status: true },
    }),
    prisma.occurrenceEntry.count({
      where: { entryDate: { gte: dayStart, lte: dayEnd }, shiftId },
    }),
    prisma.dailyDutyAssignment.count({
      where: { date: { gte: dayStart, lte: dayEnd }, shiftId },
    }),
    prisma.leaveRecord.count({
      where: {
        status: 'APPROVED',
        startDate: { lte: dayEnd },
        endDate: { gte: dayStart },
      },
    }),
  ])

  const byStatus: Record<string, number> = {}
  let totalLateMinutes = 0
  attendance.forEach((r) => {
    byStatus[r.status] = (byStatus[r.status] || 0) + 1
    totalLateMinutes += r.minutesLate || 0
  })

  const incidentsBySeverity: Record<string, number> = {}
  let openIncidents = 0
  incidents.forEach((i) => {
    incidentsBySeverity[i.severity] = (incidentsBySeverity[i.severity] || 0) + 1
    if (!['RESOLVED', 'CLOSED'].includes(i.status)) openIncidents++
  })

  return {
    attendance: {
      total: attendance.length,
      byStatus,
      totalLateMinutes,
      present: byStatus.PRESENT || 0,
      late: byStatus.LATE || 0,
      absent: (byStatus.ABSENT || 0) + (byStatus.AWOL || 0),
    },
    deployment: { assigned: assignments },
    incidents: {
      total: incidents.length,
      bySeverity: incidentsBySeverity,
      open: openIncidents,
    },
    occurrences: { total: occurrences },
    leave: { approvedOverlapping: leaves },
    generatedAt: new Date().toISOString(),
  }
}

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const date = searchParams.get('date')
    const shiftId = searchParams.get('shiftId')
    const status = searchParams.get('status')

    const reports = await prisma.dailyReport.findMany({
      where: {
        ...(date
          ? {
              reportDate: {
                gte: new Date(`${date}T00:00:00`),
                lte: new Date(`${date}T23:59:59.999`),
              },
            }
          : {}),
        ...(shiftId ? { shiftId } : {}),
        ...(status && status !== 'ALL' ? { status } : {}),
      },
      include: includeRelations,
      orderBy: [{ reportDate: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    })

    return NextResponse.json(reports)
  } catch (error) {
    console.error('daily-reports GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'ops.reports.manage'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const data = generateSchema.parse(body)

    const shift = await prisma.shift.findUnique({ where: { id: data.shiftId }, select: { id: true } })
    if (!shift) {
      return NextResponse.json({ error: 'Shift not found' }, { status: 404 })
    }

    const reportDate = new Date(data.reportDate || data.date || new Date().toISOString().split('T')[0])
    const snapshot = await buildSnapshot(reportDate, data.shiftId)

    const report = await prisma.dailyReport.upsert({
      where: {
        reportDate_shiftId: {
          reportDate: new Date(reportDate.toISOString().split('T')[0]),
          shiftId: data.shiftId,
        },
      },
      update: {
        snapshot,
        remarks: data.remarks ?? undefined,
        preparedById: session.user.id,
      },
      create: {
        reportDate: new Date(reportDate.toISOString().split('T')[0]),
        shiftId: data.shiftId,
        status: 'DRAFT',
        snapshot,
        remarks: data.remarks || null,
        preparedById: session.user.id,
      },
      include: includeRelations,
    })

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name || session.user.email || null,
      action: 'DAILY_REPORT_GENERATED',
      entityType: 'daily_report',
      entityId: report.id,
      summary: `Daily report generated for ${report.shift?.name || data.shiftId} on ${report.reportDate.toISOString().split('T')[0]}`,
    })

    return NextResponse.json(report, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid payload', details: error.errors }, { status: 400 })
    }
    console.error('daily-reports POST error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
