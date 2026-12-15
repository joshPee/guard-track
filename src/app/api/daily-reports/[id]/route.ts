import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit'
import { sessionCan } from '@/lib/permissions'
import { z } from 'zod'

const patchSchema = z.object({
  action: z.enum(['submit', 'approve', 'reject', 'reopen']).optional(),
  status: z.enum(['DRAFT', 'SUBMITTED', 'APPROVED']).optional(),
  remarks: z.string().max(4000).optional().nullable(),
  regenerate: z.boolean().optional(),
})

const includeRelations = {
  shift: { select: { id: true, name: true, startTime: true, endTime: true } },
  preparedBy: { select: { id: true, name: true } },
  approvedBy: { select: { id: true, name: true } },
} as const

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'ops.reports.manage'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const data = patchSchema.parse(body)
    const now = new Date()

    const existing = await prisma.dailyReport.findUnique({ where: { id: params.id } })
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const update: Record<string, any> = {}
    if (data.remarks !== undefined) update.remarks = data.remarks

    const action = data.action
    const target = data.status
    if (action === 'submit' || target === 'SUBMITTED') {
      update.status = 'SUBMITTED'
      update.submittedAt = now
      update.preparedById = session.user.id
    } else if (action === 'approve' || target === 'APPROVED') {
      update.status = 'APPROVED'
      update.approvedAt = now
      update.approvedById = session.user.id
    } else if (action === 'reject') {
      update.status = 'DRAFT'
      update.approvedAt = null
      update.approvedById = null
    } else if (action === 'reopen' || target === 'DRAFT') {
      update.status = 'DRAFT'
      update.submittedAt = null
      update.approvedAt = null
      update.approvedById = null
    } else if (target) {
      update.status = target
    }

    const report = await prisma.dailyReport.update({
      where: { id: params.id },
      data: update,
      include: includeRelations,
    })

    if ((update.status && update.status !== existing.status) || action === 'reject') {
      await logAudit({
        actorId: session.user.id,
        actorName: session.user.name || session.user.email || null,
        action: `DAILY_REPORT_${update.status || existing.status}`,
        entityType: 'daily_report',
        entityId: report.id,
        summary: `Daily report ${update.status?.toLowerCase() || 'updated'} for ${report.shift?.name || 'shift'}`,
      })
    }

    return NextResponse.json(report)
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid payload', details: error.errors }, { status: 400 })
    }
    console.error('daily-report PATCH error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'ops.reports.manage'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    await prisma.dailyReport.delete({ where: { id: params.id } })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('daily-report DELETE error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
