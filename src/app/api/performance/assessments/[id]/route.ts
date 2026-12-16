import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit'
import { sessionCan } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

const patchSchema = z.object({
  status: z.enum(['SUBMITTED', 'FLAGGED', 'REVIEWED', 'REJECTED']),
  reviewNotes: z.string().max(2000).optional().nullable(),
})

// Review workflow: Response Officer submits → Supervisor reviews. Only
// flagged/reviewed/rejected transitions are allowed here; scores themselves
// are immutable (corrections happen via a new assessment, preserving history).
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'hr.performance.review'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const data = patchSchema.parse(body)

    const existing = await prisma.guardAssessment.findUnique({ where: { id: params.id } })
    if (!existing) return NextResponse.json({ error: 'Assessment not found' }, { status: 404 })

    const updated = await prisma.guardAssessment.update({
      where: { id: params.id },
      data: {
        status: data.status,
        reviewNotes: data.reviewNotes?.trim() || null,
        reviewedById: session.user.id,
        reviewedAt: new Date(),
      },
      include: {
        guard: { select: { id: true, fullName: true, badgeId: true } },
        dutyPoint: { select: { id: true, name: true } },
        shift: { select: { id: true, name: true } },
      },
    })

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name || session.user.email || null,
      action: `ASSESSMENT_${data.status}`,
      entityType: 'guard_assessment',
      entityId: updated.id,
      summary: `Assessment for ${updated.guard.fullName} marked ${data.status} (${updated.totalScore}/100)`,
      metadata: { previousStatus: existing.status, reviewNotes: data.reviewNotes || null },
    })

    return NextResponse.json(updated)
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid payload', details: error.errors }, { status: 400 })
    }
    console.error('performance assessment PATCH error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
