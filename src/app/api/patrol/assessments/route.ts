import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit'
import { sessionCan } from '@/lib/permissions'
import { ASSESSMENT_CRITERIA, computeAssessmentScore, attendanceScoreForStatus, computeDailyTotal } from '@/lib/performance'
import { isNonDutyGuard, shiftTypeEligibleForShift } from '@/lib/duty-roster'

export const dynamic = 'force-dynamic'

const CRITERION_KEYS = ASSESSMENT_CRITERIA.map((c) => c.key) as [string, ...string[]]

const submitSchema = z.object({
  date: z.string().min(1),
  shiftId: z.string().min(1),
  dutyPointId: z.string().min(1),
  guardId: z.string().min(1),
  assessedByName: z.string().min(1).max(120),
  scores: z.record(z.string(), z.number().int().min(1).max(5)),
  comments: z.string().max(2000).optional().nullable(),
})

// Writes require an authenticated session holding ops.assessments.write
// (SUPERVISOR implicitly holds it; officers get it via Users & Roles).
async function isWriteAuthorized(session: { user?: { id?: string; role?: string } } | null): Promise<boolean> {
  if (!session?.user?.id || !session.user.role) return false
  return sessionCan(session.user, 'ops.assessments.write')
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!(await isWriteAuthorized(session))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const data = submitSchema.parse(body)

    // Integrity: every criterion must be rated.
    const missing = CRITERION_KEYS.filter((k) => typeof data.scores[k] !== 'number')
    if (missing.length > 0) {
      return NextResponse.json({ error: `Missing scores for: ${missing.join(', ')}` }, { status: 400 })
    }

    const day = new Date(data.date)
    if (isNaN(day.getTime())) {
      return NextResponse.json({ error: 'Invalid date' }, { status: 400 })
    }
    const dayStart = new Date(data.date)
    dayStart.setHours(0, 0, 0, 0)
    const dayEnd = new Date(data.date)
    dayEnd.setHours(23, 59, 59, 999)

    // The guard must actually be assigned to this duty point + shift + date —
    // assessments cannot be created for arbitrary guard/post combinations.
    const assignment = await prisma.dailyDutyAssignment.findFirst({
      where: {
        guardId: data.guardId,
        dutyPointId: data.dutyPointId,
        shiftId: data.shiftId,
        date: day,
      },
      include: {
        guard: { select: { id: true, fullName: true, status: true, shiftType: true, excludeFromDuty: true, designation: true } },
        dutyPoint: { select: { id: true, name: true } },
        shift: { select: { id: true, name: true } },
      },
    })
    if (!assignment) {
      return NextResponse.json({ error: 'No duty assignment found for this guard, post and shift on that date' }, { status: 400 })
    }
    if (assignment.guard.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Cannot assess an inactive guard' }, { status: 400 })
    }

    // Same roster rule as /directory: the guard must be one supervisors could
    // actually assign to this shift (not OUTSIDE, not a non-duty designation,
    // shiftType matching the shift).
    if (
      isNonDutyGuard(assignment.guard) ||
      !shiftTypeEligibleForShift(assignment.guard.shiftType, assignment.shift.name)
    ) {
      return NextResponse.json({ error: 'This guard is not on the duty roster for this shift' }, { status: 400 })
    }

    // The officer's account may be scoped to a single shift (same rule as
    // supervisors in /directory) — they cannot assess outside their shift.
    const scope = session?.user?.shiftScope as string | null | undefined
    if ((scope === 'DAY' || scope === 'NIGHT') && !assignment.shift.name.toLowerCase().includes(scope.toLowerCase())) {
      return NextResponse.json({ error: `Your account is scoped to the ${scope.toLowerCase()} shift` }, { status: 403 })
    }

    // Verified attendance status feeds the attendance component automatically.
    const attendance = await prisma.attendanceRecord.findFirst({
      where: {
        guardId: data.guardId,
        shiftId: data.shiftId,
        shiftDate: { gte: dayStart, lte: dayEnd },
      },
      select: { status: true },
    })

    const scores = Object.fromEntries(CRITERION_KEYS.map((k) => [k, data.scores[k]]))
    const assessmentScore = computeAssessmentScore(scores)
    const totalScore = computeDailyTotal(assessmentScore, attendance?.status ?? null)

    const assessment = await prisma.guardAssessment.create({
      data: {
        guardId: data.guardId,
        dutyPointId: data.dutyPointId,
        shiftId: data.shiftId,
        assessmentDate: day,
        assessedById: session?.user?.id || null,
        assessedByName: data.assessedByName.trim() || session?.user?.name || 'Officer',
        scores,
        totalScore,
        comments: data.comments?.trim() || null,
      },
      include: {
        guard: { select: { id: true, fullName: true, badgeId: true } },
        dutyPoint: { select: { id: true, name: true } },
        shift: { select: { id: true, name: true } },
      },
    })

    await logAudit({
      actorId: session?.user?.id || null,
      actorName: session?.user?.name || data.assessedByName.trim(),
      action: 'ASSESSMENT_SUBMITTED',
      entityType: 'guard_assessment',
      entityId: assessment.id,
      summary: `Patrol assessment for ${assignment.guard.fullName} at ${assignment.dutyPoint.name}: ${totalScore}/100`,
      metadata: { guardId: data.guardId, dutyPointId: data.dutyPointId, shiftId: data.shiftId, date: data.date, totalScore },
    })

    return NextResponse.json(assessment, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid payload', details: error.errors }, { status: 400 })
    }
    console.error('patrol assessments POST error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
