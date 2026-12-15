import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { sessionCan } from '@/lib/permissions'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { evaluateSignInLateness } from '@/lib/shift-utils'

const shiftSchema = z.object({
  name: z.string().min(1),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM format'),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM format'),
  graceMinutes: z.number().int().min(0).max(240),
})

export async function PUT(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'admin.masterdata.manage'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const validatedData = shiftSchema.parse(body)

    const shift = await prisma.shift.update({
      where: { id: params.id },
      data: {
        name: validatedData.name.trim(),
        startTime: validatedData.startTime,
        endTime: validatedData.endTime,
        graceMinutes: validatedData.graceMinutes,
      },
    })

    // Re-evaluate existing check-ins against the new timings so reports and
    // dashboards reflect the updated grace period retroactively.
    const records = await prisma.attendanceRecord.findMany({
      where: {
        shiftId: params.id,
        signInTime: { not: null },
        status: { in: ['PRESENT', 'LATE'] },
      },
      select: { id: true, signInTime: true, status: true, minutesLate: true },
    })

    let recalculatedRecords = 0
    for (const record of records) {
      if (!record.signInTime) continue
      const calc = evaluateSignInLateness(record.signInTime, shift)
      if (calc.status !== record.status || calc.minutesLate !== record.minutesLate) {
        await prisma.attendanceRecord.update({
          where: { id: record.id },
          data: { status: calc.status, minutesLate: calc.minutesLate },
        })
        recalculatedRecords++
      }
    }

    return NextResponse.json({ ...shift, recalculatedRecords })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid data', details: error.errors }, { status: 400 })
    }
    console.error('Error updating shift:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'admin.masterdata.manage'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    await prisma.shift.delete({
      where: { id: params.id },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === 'P2003' || error.code === 'P2014')) {
      return NextResponse.json(
        { error: 'This shift has attendance or assignment records and cannot be deleted.' },
        { status: 409 }
      )
    }
    console.error('Error deleting shift:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
