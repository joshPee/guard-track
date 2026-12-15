import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit'
import { sessionCan } from '@/lib/permissions'
import { z } from 'zod'

const patchSchema = z.object({
  action: z.enum(['acknowledge', 'add_incoming_notes', 'reopen']).optional(),
  incomingNotes: z.string().max(4000).optional().nullable(),
  incomingUserId: z.string().optional().nullable(),
  status: z.enum(['DRAFT', 'SUBMITTED', 'ACKNOWLEDGED']).optional(),
})

const includeRelations = {
  shift: { select: { id: true, name: true, startTime: true, endTime: true } },
  outgoingUser: { select: { id: true, name: true } },
  incomingUser: { select: { id: true, name: true } },
} as const

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'ops.handovers.write'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const data = patchSchema.parse(body)
    const now = new Date()

    const existing = await prisma.shiftHandover.findUnique({ where: { id: params.id } })
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const update: Record<string, any> = {}
    if (data.incomingNotes !== undefined) update.incomingNotes = data.incomingNotes

    if (data.action === 'acknowledge' || data.status === 'ACKNOWLEDGED') {
      update.status = 'ACKNOWLEDGED'
      update.acknowledgedAt = now
      update.incomingUserId = data.incomingUserId || session.user.id
      if (data.incomingNotes !== undefined) update.incomingNotes = data.incomingNotes
    } else if (data.action === 'reopen' || data.status === 'SUBMITTED') {
      update.status = 'SUBMITTED'
      update.acknowledgedAt = null
    } else if (data.status) {
      update.status = data.status
    }

    const handover = await prisma.shiftHandover.update({
      where: { id: params.id },
      data: update,
      include: includeRelations,
    })

    if (update.status && update.status !== existing.status) {
      await logAudit({
        actorId: session.user.id,
        actorName: session.user.name || session.user.email || null,
        action: `HANDOVER_${update.status}`,
        entityType: 'handover',
        entityId: handover.id,
        summary: `Handover ${update.status.toLowerCase()} for ${handover.shift?.name || 'shift'}`,
      })
    }

    return NextResponse.json(handover)
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid payload', details: error.errors }, { status: 400 })
    }
    console.error('handover PATCH error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'ops.handovers.write'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    await prisma.shiftHandover.delete({ where: { id: params.id } })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('handover DELETE error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
