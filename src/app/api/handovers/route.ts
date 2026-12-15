import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit'
import { sessionCan } from '@/lib/permissions'
import { z } from 'zod'

const createSchema = z.object({
  handoverDate: z.string().optional(),
  date: z.string().optional(),
  shiftId: z.string().min(1),
  outgoingNotes: z.string().max(4000).optional().nullable(),
  pendingItems: z.string().max(4000).optional().nullable(),
  incomingUserId: z.string().optional().nullable(),
})

const includeRelations = {
  shift: { select: { id: true, name: true, startTime: true, endTime: true } },
  outgoingUser: { select: { id: true, name: true } },
  incomingUser: { select: { id: true, name: true } },
} as const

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

    const handovers = await prisma.shiftHandover.findMany({
      where: {
        ...(date
          ? {
              handoverDate: {
                gte: new Date(`${date}T00:00:00`),
                lte: new Date(`${date}T23:59:59.999`),
              },
            }
          : {}),
        ...(shiftId ? { shiftId } : {}),
        ...(status && status !== 'ALL' ? { status } : {}),
      },
      include: includeRelations,
      orderBy: [{ handoverDate: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    })

    return NextResponse.json(handovers)
  } catch (error) {
    console.error('handovers GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'ops.handovers.write'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const data = createSchema.parse(body)

    const shift = await prisma.shift.findUnique({ where: { id: data.shiftId }, select: { id: true } })
    if (!shift) {
      return NextResponse.json({ error: 'Shift not found' }, { status: 404 })
    }

    const handoverDate = new Date(data.handoverDate || data.date || new Date().toISOString().split('T')[0])

    const handover = await prisma.shiftHandover.create({
      data: {
        handoverDate,
        shiftId: data.shiftId,
        outgoingUserId: session.user.id,
        incomingUserId: data.incomingUserId || null,
        outgoingNotes: data.outgoingNotes?.trim() || null,
        pendingItems: data.pendingItems?.trim() || null,
        status: 'SUBMITTED',
        submittedAt: new Date(),
      },
      include: includeRelations,
    })

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name || session.user.email || null,
      action: 'HANDOVER_SUBMITTED',
      entityType: 'handover',
      entityId: handover.id,
      summary: `Shift handover submitted for ${handover.shift?.name || data.shiftId} on ${handoverDate.toISOString().split('T')[0]}`,
    })

    return NextResponse.json(handover, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid payload', details: error.errors }, { status: 400 })
    }
    console.error('handovers POST error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
