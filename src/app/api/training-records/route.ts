import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { sessionCan } from '@/lib/permissions'
import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const recordSchema = z.object({
  guardId: z.string().min(1),
  title: z.string().min(1).max(200),
  provider: z.string().max(120).optional().nullable(),
  category: z.string().max(80).optional().nullable(),
  conductedBy: z.string().max(120).optional().nullable(),
  trainingDate: z.string().optional(),
  date: z.string().optional(),
  expiryDate: z.string().optional().nullable(),
  score: z.number().int().min(0).max(100).optional().nullable(),
  result: z.enum(['COMPLETED', 'PASSED', 'FAILED', 'ONGOING']).default('COMPLETED'),
  remarks: z.string().max(2000).optional().nullable(),
  status: z.enum(['ACTIVE', 'ARCHIVED']).default('ACTIVE'),
})

const includeRelations = {
  guard: { select: { id: true, fullName: true, badgeId: true, designation: true } },
  recordedBy: { select: { id: true, name: true } },
} as const

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { searchParams } = new URL(req.url)
    const guardId = searchParams.get('guardId')
    const result = searchParams.get('result')
    const status = searchParams.get('status')
    const expiringWithin = searchParams.get('expiringWithin')
    const search = searchParams.get('search')?.trim()

    const now = new Date()
    const expiryLimit = expiringWithin ? new Date(now.getTime() + Number(expiringWithin) * 86400000) : null

    const records = await prisma.trainingRecord.findMany({
      where: {
        ...(guardId ? { guardId } : {}),
        ...(result && result !== 'ALL' ? { result } : {}),
        ...(status && status !== 'ALL' ? { status } : {}),
        ...(expiryLimit ? { expiryDate: { gte: now, lte: expiryLimit } } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: 'insensitive' } },
                { provider: { contains: search, mode: 'insensitive' } },
                { category: { contains: search, mode: 'insensitive' } },
                { guard: { fullName: { contains: search, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      include: includeRelations,
      orderBy: [{ trainingDate: 'desc' }, { createdAt: 'desc' }],
      take: 300,
    })

    return NextResponse.json(records)
  } catch (error) {
    console.error('training GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'hr.training.manage'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const data = recordSchema.parse(body)

    const guard = await prisma.guard.findUnique({ where: { id: data.guardId }, select: { id: true, fullName: true } })
    if (!guard) return NextResponse.json({ error: 'Guard not found' }, { status: 404 })

    const record = await prisma.trainingRecord.create({
      data: {
        guardId: data.guardId,
        title: data.title.trim(),
        provider: data.provider?.trim() || null,
        category: data.category?.trim() || null,
        conductedBy: data.conductedBy?.trim() || null,
        trainingDate: new Date(data.trainingDate || data.date || new Date().toISOString().split('T')[0]),
        expiryDate: data.expiryDate ? new Date(data.expiryDate) : null,
        score: data.score ?? null,
        result: data.result,
        remarks: data.remarks?.trim() || null,
        status: data.status,
        recordedById: session.user.id,
        recordedByName: session.user.name || session.user.email || 'Supervisor',
      },
      include: includeRelations,
    })

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name || session.user.email || null,
      action: 'TRAINING_RECORDED',
      entityType: 'training',
      entityId: record.id,
      summary: `Training recorded for ${guard.fullName}: ${record.title} (${record.result})`,
    })

    return NextResponse.json(record, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid payload', details: error.errors }, { status: 400 })
    }
    console.error('training POST error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
