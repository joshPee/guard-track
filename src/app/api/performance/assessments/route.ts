import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

const includeRelations = {
  guard: { select: { id: true, fullName: true, badgeId: true, photoUrl: true, designation: true } },
  dutyPoint: { select: { id: true, name: true } },
  shift: { select: { id: true, name: true } },
  assessedBy: { select: { id: true, name: true } },
  reviewedBy: { select: { id: true, name: true } },
} as const

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { searchParams } = new URL(req.url)
    const month = searchParams.get('month')
    const guardId = searchParams.get('guardId')
    const status = searchParams.get('status')
    const assessor = searchParams.get('assessor')?.trim()
    const dutyPointId = searchParams.get('dutyPointId')
    const shiftId = searchParams.get('shiftId')
    const from = searchParams.get('from')
    const to = searchParams.get('to')

    const where: any = {}
    if (month && /^\d{4}-\d{2}$/.test(month)) {
      const start = new Date(`${month}-01T00:00:00`)
      const end = new Date(start)
      end.setMonth(end.getMonth() + 1)
      where.assessmentDate = { gte: start, lt: end }
    } else if (from || to) {
      where.assessmentDate = {
        ...(from ? { gte: new Date(`${from}T00:00:00`) } : {}),
        ...(to ? { lte: new Date(`${to}T23:59:59.999`) } : {}),
      }
    }
    if (guardId) where.guardId = guardId
    if (status && status !== 'ALL') where.status = status
    if (dutyPointId) where.dutyPointId = dutyPointId
    if (shiftId) where.shiftId = shiftId
    if (assessor) where.assessedByName = { contains: assessor, mode: 'insensitive' }

    const assessments = await prisma.guardAssessment.findMany({
      where,
      include: includeRelations,
      orderBy: { assessmentDate: 'desc' },
      take: 500,
    })

    return NextResponse.json(assessments)
  } catch (error) {
    console.error('performance assessments GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
