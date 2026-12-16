import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

// Authenticated read endpoint for the patrol assessment portal
// (/patrol-assessment). Returns the duty roster for a date+shift with the
// assigned guard, their attendance status, and whether an assessment already
// exists for the day.
export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const date = searchParams.get('date')
    const shiftId = searchParams.get('shiftId')

    if (!date || !shiftId) {
      return NextResponse.json({ error: 'date and shiftId are required' }, { status: 400 })
    }

    const day = new Date(date)
    if (isNaN(day.getTime())) {
      return NextResponse.json({ error: 'Invalid date' }, { status: 400 })
    }

    const dayStart = new Date(date)
    dayStart.setHours(0, 0, 0, 0)
    const dayEnd = new Date(date)
    dayEnd.setHours(23, 59, 59, 999)

    const [assignments, attendance, assessments] = await Promise.all([
      prisma.dailyDutyAssignment.findMany({
        where: { date: day, shiftId },
        include: {
          guard: { select: { id: true, fullName: true, badgeId: true, photoUrl: true, designation: true, status: true } },
          dutyPoint: { select: { id: true, name: true, zone: { select: { name: true } } } },
          shift: { select: { id: true, name: true, startTime: true, endTime: true } },
        },
        orderBy: { dutyPoint: { name: 'asc' } },
      }),
      prisma.attendanceRecord.findMany({
        where: { shiftDate: { gte: dayStart, lte: dayEnd }, shiftId },
        select: { guardId: true, status: true, signInTime: true },
      }),
      prisma.guardAssessment.findMany({
        where: { assessmentDate: { gte: dayStart, lte: dayEnd }, shiftId },
        select: { guardId: true, dutyPointId: true },
      }),
    ])

    const attendanceByGuard = new Map(attendance.map((a) => [a.guardId, a]))
    const assessedKeys = new Set(assessments.map((a) => `${a.guardId}:${a.dutyPointId}`))

    const posts = assignments.map((a) => {
      const att = attendanceByGuard.get(a.guard.id)
      return {
        assignmentId: a.id,
        guard: a.guard,
        dutyPoint: a.dutyPoint,
        shift: a.shift,
        attendance: att ? { status: att.status, signInTime: att.signInTime } : null,
        assessmentCount: assessments.filter((s) => s.guardId === a.guard.id && s.dutyPointId === a.dutyPointId).length,
        assessed: assessedKeys.has(`${a.guard.id}:${a.dutyPointId}`),
      }
    })

    return NextResponse.json({ date, shiftId, posts })
  } catch (error) {
    console.error('patrol roster GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
