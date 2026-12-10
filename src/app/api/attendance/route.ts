import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'

const attendanceRecordSchema = z.object({
  guardId: z.string(),
  shiftId: z.string(),
  dutyPointId: z.string(),
  shiftDate: z.string(),
  signInTime: z.string().optional(),
  status: z.enum(['PRESENT', 'LATE', 'ABSENT', 'OFF', 'LEAVE', 'EXCUSED']).optional(),
  minutesLate: z.number().default(0),
  remarks: z.string().optional(),
})

function calculateStatus(
  signInTime: string | null,
  shiftStartTime: string,
  shiftEndTime: string,
  graceMinutes: number
): { status: string; minutesLate: number } {
  if (!signInTime) {
    return { status: 'ABSENT', minutesLate: 0 }
  }

  const signIn = new Date(signInTime)
  const [hours, minutes] = shiftStartTime.split(':').map(Number)
  const shiftStart = new Date(signIn)
  shiftStart.setHours(hours, minutes, 0, 0)

  const isOvernight = shiftStartTime > shiftEndTime
  if (isOvernight && signIn < shiftStart) {
    // Only roll shiftStart back to yesterday if signIn is after midnight (before shift end)
    const [endH, endM] = shiftEndTime.split(':').map(Number)
    const shiftEnd = new Date(signIn)
    shiftEnd.setHours(endH, endM, 0, 0)
    if (signIn <= shiftEnd) {
      shiftStart.setDate(shiftStart.getDate() - 1)
    }
  }

  const diffMinutes = Math.floor((signIn.getTime() - shiftStart.getTime()) / 60000)
  if (diffMinutes > graceMinutes) {
    return { status: 'LATE', minutesLate: diffMinutes }
  }

  return { status: 'PRESENT', minutesLate: 0 }
}

function calculateShiftDate(signInTime: string, shiftStartTime: string, shiftEndTime?: string): string {
  const signIn = new Date(signInTime)
  const [hours, minutes] = shiftStartTime.split(':').map(Number)
  const shiftStart = new Date(signIn)
  shiftStart.setHours(hours, minutes, 0, 0)

  // Only roll back to yesterday for overnight shifts (e.g. 18:00 -> 06:00).
  // Early arrivals for Day Shift (e.g. 05:49 before 06:00) belong to today's shift.
  const isOvernight = shiftEndTime ? shiftStartTime > shiftEndTime : hours >= 12
  if (isOvernight && signIn < shiftStart) {
    shiftStart.setDate(shiftStart.getDate() - 1)
  }

  return shiftStart.toISOString().split('T')[0]
}

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const date = searchParams.get('date')
    const shiftId = searchParams.get('shiftId')
    const guardId = searchParams.get('guardId')

    const records = await prisma.attendanceRecord.findMany({
      where: {
        ...(date
          ? {
              OR: [
                {
                  shiftDate: {
                    gte: new Date(`${date}T00:00:00.000Z`),
                    lte: new Date(`${date}T23:59:59.999Z`),
                  },
                },
                {
                  shift: { startTime: { lt: '12:00' } },
                  signInTime: {
                    gte: new Date(`${date}T04:00:00.000Z`),
                    lte: new Date(`${date}T23:59:59.999Z`),
                  },
                },
              ],
            }
          : {}),
        shiftId: shiftId || undefined,
        guardId: guardId || undefined,
      },
      include: {
        guard: true,
        shift: true,
        dutyPoint: true,
        recordedBy: {
          select: {
            name: true,
          },
        },
      },
      orderBy: [
        { shiftDate: 'desc' },
        { guard: { fullName: 'asc' } },
      ],
    })

    return NextResponse.json(records)
  } catch (error) {
    console.error('Error fetching attendance records:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || session.user.role !== 'SUPERVISOR') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const validatedData = attendanceRecordSchema.parse(body)

    const shift = await prisma.shift.findUnique({
      where: { id: validatedData.shiftId },
    })

    if (!shift) {
      return NextResponse.json({ error: 'Shift not found' }, { status: 404 })
    }

    let finalStatus = validatedData.status
    let finalMinutesLate = validatedData.minutesLate
    let finalShiftDate = validatedData.shiftDate

    if (
      validatedData.signInTime &&
      (!validatedData.status || validatedData.status === 'PRESENT' || validatedData.status === 'LATE')
    ) {
      const calculated = calculateStatus(
        validatedData.signInTime,
        shift.startTime,
        shift.endTime,
        shift.graceMinutes
      )
      finalStatus = calculated.status as any
      finalMinutesLate = calculated.minutesLate
      finalShiftDate = calculateShiftDate(validatedData.signInTime, shift.startTime, shift.endTime)
    }

    const existingRecord = await prisma.attendanceRecord.findUnique({
      where: {
        guardId_shiftId_shiftDate: {
          guardId: validatedData.guardId,
          shiftId: validatedData.shiftId,
          shiftDate: new Date(finalShiftDate),
        },
      },
    })

    let record

    if (existingRecord) {
      const oldValue = {
        signInTime: existingRecord.signInTime,
        status: existingRecord.status,
        minutesLate: existingRecord.minutesLate,
        remarks: existingRecord.remarks,
      }

      record = await prisma.attendanceRecord.update({
        where: { id: existingRecord.id },
        data: {
          signInTime: validatedData.signInTime ? new Date(validatedData.signInTime) : null,
          status: finalStatus || validatedData.status,
          minutesLate: finalMinutesLate,
          remarks: validatedData.remarks,
          dutyPointId: validatedData.dutyPointId,
        },
      })

      await prisma.attendanceAudit.create({
        data: {
          recordId: record.id,
          changedById: session.user.id,
          oldValue,
          newValue: {
            ...validatedData,
            status: finalStatus,
            minutesLate: finalMinutesLate,
          },
        },
      })
    } else {
      record = await prisma.attendanceRecord.create({
        data: {
          ...validatedData,
          shiftDate: new Date(finalShiftDate),
          signInTime: validatedData.signInTime ? new Date(validatedData.signInTime) : null,
          status: finalStatus || 'ABSENT',
          minutesLate: finalMinutesLate,
          recordedById: session.user.id,
        },
      })
    }

    return NextResponse.json(record, { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid data', details: error.errors }, { status: 400 })
    }
    console.error('Error creating attendance record:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
