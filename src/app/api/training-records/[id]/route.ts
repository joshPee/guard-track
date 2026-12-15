import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { sessionCan } from '@/lib/permissions'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const patchSchema = z.object({
  action: z.enum(['archive', 'restore', 'update']).optional(),
  status: z.enum(['ACTIVE', 'ARCHIVED']).optional(),
  result: z.enum(['COMPLETED', 'PASSED', 'FAILED', 'ONGOING']).optional(),
  score: z.number().int().min(0).max(100).nullable().optional(),
  remarks: z.string().max(2000).nullable().optional(),
})

const includeRelations = {
  guard: { select: { id: true, fullName: true, badgeId: true, designation: true } },
  recordedBy: { select: { id: true, name: true } },
} as const

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'hr.training.manage'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const data = patchSchema.parse(body)
    const update: Record<string, any> = {}

    if (data.score !== undefined) update.score = data.score
    if (data.remarks !== undefined) update.remarks = data.remarks
    if (data.result !== undefined) update.result = data.result

    const target = data.action === 'archive' ? 'ARCHIVED' : data.action === 'restore' ? 'ACTIVE' : data.status
    if (target) update.status = target

    const record = await prisma.trainingRecord.update({
      where: { id: params.id },
      data: update,
      include: includeRelations,
    })

    const { logAudit } = await import('@/lib/audit')
    if (update.status || update.result) {
      await logAudit({
        actorId: session.user.id,
        actorName: session.user.name || session.user.email || null,
        action: 'TRAINING_UPDATED',
        entityType: 'training',
        entityId: record.id,
        summary: `Training record for ${record.guard.fullName} updated (${record.title})`,
      })
    }

    return NextResponse.json(record)
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid payload', details: error.errors }, { status: 400 })
    }
    console.error('training PATCH error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'hr.training.manage'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const deleted = await prisma.trainingRecord.delete({ where: { id: params.id } })

    const { logAudit } = await import('@/lib/audit')
    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name || session.user.email || null,
      action: 'TRAINING_DELETED',
      entityType: 'training',
      entityId: params.id,
      summary: `Training record deleted for guard ${deleted.guardId}: ${deleted.title}`,
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('training DELETE error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
