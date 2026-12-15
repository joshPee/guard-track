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
  category: z.string().min(1).max(80),
  severity: z.enum(['MINOR', 'MODERATE', 'SERIOUS', 'GRAVE']).default('MINOR'),
  incidentDate: z.string().optional(),
  date: z.string().optional(),
  description: z.string().min(1).max(4000),
  actionTaken: z.string().max(2000).optional().nullable(),
  status: z.enum(['ACTIVE', 'RESOLVED', 'CLOSED']).default('ACTIVE'),
})

const includeRelations = {
  guard: { select: { id: true, fullName: true, badgeId: true, designation: true } },
  issuedBy: { select: { id: true, name: true } },
} as const

async function requireSession() {
  return getServerSession(authOptions)
}

export async function GET(req: Request) {
  try {
    const session = await requireSession()
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { searchParams } = new URL(req.url)
    const guardId = searchParams.get('guardId')
    const status = searchParams.get('status')
    const severity = searchParams.get('severity')
    const search = searchParams.get('search')?.trim()

    const records = await prisma.disciplinaryRecord.findMany({
      where: {
        ...(guardId ? { guardId } : {}),
        ...(status && status !== 'ALL' ? { status } : {}),
        ...(severity && severity !== 'ALL' ? { severity } : {}),
        ...(search
          ? {
              OR: [
                { description: { contains: search, mode: 'insensitive' } },
                { category: { contains: search, mode: 'insensitive' } },
                { actionTaken: { contains: search, mode: 'insensitive' } },
                { guard: { fullName: { contains: search, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      include: includeRelations,
      orderBy: [{ incidentDate: 'desc' }, { createdAt: 'desc' }],
      take: 300,
    })

    return NextResponse.json(records)
  } catch (error) {
    console.error('disciplinary GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireSession()
    if (!session || !(await sessionCan(session.user, 'hr.disciplinary.manage'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const data = recordSchema.parse(body)

    const guard = await prisma.guard.findUnique({ where: { id: data.guardId }, select: { id: true, fullName: true } })
    if (!guard) return NextResponse.json({ error: 'Guard not found' }, { status: 404 })

    const record = await prisma.disciplinaryRecord.create({
      data: {
        guardId: data.guardId,
        category: data.category.trim(),
        severity: data.severity,
        incidentDate: new Date(data.incidentDate || data.date || new Date().toISOString().split('T')[0]),
        description: data.description.trim(),
        actionTaken: data.actionTaken?.trim() || null,
        status: data.status,
        issuedById: session.user.id,
        issuedByName: session.user.name || session.user.email || 'Supervisor',
      },
      include: includeRelations,
    })

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name || session.user.email || null,
      action: 'DISCIPLINARY_CREATED',
      entityType: 'disciplinary',
      entityId: record.id,
      summary: `Disciplinary record for ${guard.fullName}: ${record.category} (${record.severity})`,
    })

    return NextResponse.json(record, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid payload', details: error.errors }, { status: 400 })
    }
    console.error('disciplinary POST error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
