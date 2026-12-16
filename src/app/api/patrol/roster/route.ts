import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { isNonDutyGuard, shiftTypeEligibleForShift } from '@/lib/duty-roster'

export const dynamic = 'force-dynamic'

// Authenticated read endpoint for the patrol assessment portal
// (/patrol-assessment). Returns the duty roster for a date+shift — the same
// set of guards supervisors assign via /directory: active duty guards whose
// shiftType matches the shift, excluding OUTSIDE deployments and non-duty
// designations. Officers scoped to a shift (User.shiftScope) can only view
// their own shift's roster.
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

    const shift = await prisma.shift.findUnique({ where: { id: shiftId }, select: { id: true, name: true } })
    if (!shift) {
      return NextResponse.json({ error: 'Shift not found' }, { status: 404 })
    }

    // Enforce the officer's shift scope (same rule as /directory supervisors).
    const scope = session.user?.shiftScope as string | null | undefined
    if ((scope === 'DAY' || scope === 'NIGHT') && !shift.name.toLowerCase().includes(scope.toLowerCase())) {
      return NextResponse.json({ error: `Your account is scoped to the ${scope.toLowerCase()} shift` }, { status: 403 })
    }

    const dayStart = new Date(date)
    dayStart.setHours(0, 0, 0, 0)
    const dayEnd = new Date(date)
    dayEnd.setHours(23, 59, 59, 999)

    const [allAssignments, attendance, assessments] = await Promise.all([
      prisma.dailyDutyAssignment.findMany({
        where: { date: day, shiftId },
        include: {
          guard: {
            select: {
              id: true, fullName: true, badgeId: true, photoUrl: true,
              designation: true, status: true, shiftType: true, excludeFromDuty: true,
            },
          },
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

    // Same roster rule as /directory: only guards supervisors could actually
    // assign to this shift appear on the patrol portal.
    const assignments = allAssignments.filter(
      (a) =>
        a.guard.status === 'ACTIVE' &&
        !isNonDutyGuard(a.guard) &&
        shiftTypeEligibleForShift(a.guard.shiftType, shift.name)
    )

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
