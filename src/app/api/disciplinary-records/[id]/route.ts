import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { sessionCan } from '@/lib/permissions'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const patchSchema = z.object({
  action: z.enum(['resolve', 'close', 'reopen', 'update']).optional(),
  status: z.enum(['ACTIVE', 'RESOLVED', 'CLOSED']).optional(),
  actionTaken: z.string().max(2000).optional().nullable(),
  description: z.string().max(4000).optional(),
  severity: z.enum(['MINOR', 'MODERATE', 'SERIOUS', 'GRAVE']).optional(),
})

const includeRelations = {
  guard: { select: { id: true, fullName: true, badgeId: true, designation: true } },
  issuedBy: { select: { id: true, name: true } },
} as const

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'hr.disciplinary.manage'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const data = patchSchema.parse(body)
    const update: Record<string, any> = {}

    if (data.actionTaken !== undefined) update.actionTaken = data.actionTaken
    if (data.description !== undefined) update.description = data.description
    if (data.severity !== undefined) update.severity = data.severity

    const target = data.action === 'resolve' ? 'RESOLVED' : data.action === 'close' ? 'CLOSED' : data.action === 'reopen' ? 'ACTIVE' : data.status
    if (target) update.status = target

    const record = await prisma.disciplinaryRecord.update({
      where: { id: params.id },
      data: update,
      include: includeRelations,
    })

    const { logAudit } = await import('@/lib/audit')
    if (update.status) {
      await logAudit({
        actorId: session.user.id,
        actorName: session.user.name || session.user.email || null,
        action: `DISCIPLINARY_${update.status}`,
        entityType: 'disciplinary',
        entityId: record.id,
        summary: `Disciplinary record for ${record.guard.fullName} → ${update.status}`,
      })
    }

    return NextResponse.json(record)
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid payload', details: error.errors }, { status: 400 })
    }
    console.error('disciplinary PATCH error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'hr.disciplinary.manage'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const deleted = await prisma.disciplinaryRecord.delete({ where: { id: params.id } })

    const { logAudit } = await import('@/lib/audit')
    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name || session.user.email || null,
      action: 'DISCIPLINARY_DELETED',
      entityType: 'disciplinary',
      entityId: params.id,
      summary: `Disciplinary record deleted for guard ${deleted.guardId}: ${deleted.category}`,
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('disciplinary DELETE error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
