import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

// Public read-only endpoint powering attendance status badges on the
// public /assignments roster. Returns only the fields needed to render
// a status chip — no personal data beyond what the roster already shows.
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const date = searchParams.get('date')
    const shiftId = searchParams.get('shiftId')

    if (!date || !shiftId) {
      return NextResponse.json({ error: 'date and shiftId are required' }, { status: 400 })
    }

    const dayStart = new Date(date)
    dayStart.setHours(0, 0, 0, 0)
    const dayEnd = new Date(date)
    dayEnd.setHours(23, 59, 59, 999)

    const records = await prisma.attendanceRecord.findMany({
      where: {
        shiftId,
        shiftDate: { gte: dayStart, lte: dayEnd },
      },
      select: {
        guardId: true,
        status: true,
        signInTime: true,
        minutesLate: true,
      },
    })

    return NextResponse.json(records)
  } catch (error) {
    console.error('Error fetching duty status:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
