import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { sessionCan } from '@/lib/permissions'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'

let outsideEnumEnsured = false
async function ensureOutsideShiftEnum() {
  if (outsideEnumEnsured) return
  await prisma.$executeRawUnsafe(`ALTER TYPE "GuardShiftType" ADD VALUE IF NOT EXISTS 'OUTSIDE'`)
  outsideEnumEnsured = true
}

const guardUpdateSchema = z.object({
  fullName: z.string().min(1).optional(),
  badgeId: z.string().min(1).optional(),
  phone: z.string().nullish(),
  defaultDutyPointId: z.string().nullish(),
  photoUrl: z.string().nullish(),
  shiftType: z.enum(['DAY', 'NIGHT', 'BOTH', 'OUTSIDE']).optional(),
  designation: z.string().nullish(),
  excludeFromDuty: z.boolean().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  startDate: z.string().nullish(),
})

export async function GET(
  req: Request,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const guard = await prisma.guard.findUnique({
      where: { id: params.id },
      include: {
        defaultDutyPoint: true,
      },
    })

    if (!guard) {
      return NextResponse.json({ error: 'Guard not found' }, { status: 404 })
    }

    return NextResponse.json(guard)
  } catch (error) {
    console.error('Error fetching guard:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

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
    const validatedData = guardUpdateSchema.parse(body)

    // Normalize empty strings to null for nullable columns
    const data: any = {}
    for (const [key, value] of Object.entries(validatedData)) {
      data[key] = value === '' ? null : value
    }
    if (data.startDate) {
      data.startDate = new Date(data.startDate)
    }
    if (data.shiftType === 'OUTSIDE') {
      await ensureOutsideShiftEnum()
    }

    const guard = await prisma.guard.update({
      where: { id: params.id },
      data,
    })

    return NextResponse.json(guard)
  } catch (error) {
    if (error instanceof z.ZodError) {
      const msg = error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ')
      return NextResponse.json({ error: `Invalid data (${msg})`, details: error.errors }, { status: 400 })
    }
    console.error('Error updating guard:', error)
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

    const existing = await prisma.guard.findUnique({
      where: { id: params.id },
      select: { id: true, status: true },
    })
    if (!existing) {
      return NextResponse.json({ error: 'Guard not found' }, { status: 404 })
    }

    // If the guard is already INACTIVE, permanently delete them and their related records
    if (existing.status === 'INACTIVE') {
      await prisma.$transaction(async (tx) => {
        await tx.attendanceAudit.deleteMany({
          where: { record: { guardId: params.id } },
        })
        await tx.attendanceRecord.deleteMany({
          where: { guardId: params.id },
        })
        await tx.dailyDutyAssignment.deleteMany({
          where: { guardId: params.id },
        })
        await tx.leaveRecord.deleteMany({
          where: { guardId: params.id },
        })
        await tx.guard.delete({
          where: { id: params.id },
        })
      })
      return NextResponse.json({ success: true, deleted: true })
    }

    try {
      await prisma.guard.delete({
        where: { id: params.id },
      })
      return NextResponse.json({ success: true, deleted: true })
    } catch (deleteError: any) {
      // If an active guard has related records (leave, assignments, attendance),
      // preserve history by deactivating instead of hard-deleting.
      if (deleteError?.code === 'P2003') {
        await prisma.guard.update({
          where: { id: params.id },
          data: { status: 'INACTIVE' },
        })
        return NextResponse.json({ success: true, deactivated: true })
      }
      throw deleteError
    }
  } catch (error) {
    console.error('Error deleting guard:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
