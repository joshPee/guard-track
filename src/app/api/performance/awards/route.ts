import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit'
import { sessionCan } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { searchParams } = new URL(req.url)
    const guardId = searchParams.get('guardId')
    const month = searchParams.get('month')

    const where: any = {}
    if (guardId) where.guardId = guardId
    if (month) where.month = month

    const awards = await prisma.monthlyAward.findMany({
      where,
      include: {
        guard: { select: { id: true, fullName: true, badgeId: true } },
        approvedBy: { select: { id: true, name: true } },
      },
      orderBy: { month: 'desc' },
      take: 100,
    })

    return NextResponse.json(awards)
  } catch (error) {
    console.error('awards GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

const awardSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'month must be YYYY-MM'),
  category: z.enum([
    'OFFICER_OF_MONTH',
    'BEST_DAY_SHIFT',
    'BEST_NIGHT_SHIFT',
    'MOST_PUNCTUAL',
    'MOST_IMPROVED',
    'OUTSTANDING_SERVICE',
  ]),
  guardId: z.string().min(1),
  score: z.number().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
})

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'hr.performance.review'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const data = awardSchema.parse(await req.json())

    const guard = await prisma.guard.findUnique({ where: { id: data.guardId }, select: { id: true, fullName: true } })
    if (!guard) return NextResponse.json({ error: 'Guard not found' }, { status: 404 })

    const award = await prisma.monthlyAward.upsert({
      where: { month_category: { month: data.month, category: data.category } },
      update: {
        guardId: data.guardId,
        score: data.score ?? null,
        notes: data.notes?.trim() || null,
        approvedById: session.user.id,
      },
      create: {
        month: data.month,
        category: data.category,
        guardId: data.guardId,
        score: data.score ?? null,
        notes: data.notes?.trim() || null,
        approvedById: session.user.id,
      },
      include: {
        guard: { select: { id: true, fullName: true, badgeId: true } },
        approvedBy: { select: { id: true, name: true } },
      },
    })

    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name || session.user.email || null,
      action: 'AWARD_APPROVED',
      entityType: 'monthly_award',
      entityId: award.id,
      summary: `${data.category.replace(/_/g, ' ')} award ${data.month} → ${guard.fullName}`,
    })

    return NextResponse.json(award, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid payload', details: error.errors }, { status: 400 })
    }
    console.error('awards POST error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
