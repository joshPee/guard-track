import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const date = searchParams.get('date') || new Date().toISOString().split('T')[0]
    const shiftId = searchParams.get('shiftId')

    const [byStatus, totalGuards] = await Promise.all([
      prisma.attendanceRecord.groupBy({
        by: ['status'],
        where: {
          shiftDate: new Date(date),
          shiftId: shiftId || undefined,
        },
        _count: { _all: true },
      }),
      prisma.guard.count({ where: { status: 'ACTIVE' } }),
    ])

    const countFor = (s: string) => byStatus.find((r) => r.status === s)?._count._all || 0
    const signedIn = byStatus.reduce((sum, r) => sum + r._count._all, 0)

    return NextResponse.json({
      present: countFor('PRESENT'),
      late: countFor('LATE'),
      absent: countFor('ABSENT') + countFor('AWOL'),
      notSignedIn: totalGuards - signedIn,
      total: totalGuards,
    })
  } catch (error) {
    console.error('Error fetching dashboard stats:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
