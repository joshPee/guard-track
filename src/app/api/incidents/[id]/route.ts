import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit'
import { sessionCan } from '@/lib/permissions'
import { z } from 'zod'

const patchSchema = z.object({
  action: z.enum(['update_status', 'assign', 'respond', 'resolve', 'close', 'reopen', 'edit']).optional(),
  status: z.enum(['REPORTED', 'INVESTIGATING', 'RESPONDING', 'RESOLVED', 'CLOSED']).optional(),
  assignedToId: z.string().nullable().optional(),
  assignedGuardId: z.string().nullable().optional(),
  responseNotes: z.string().max(2000).nullable().optional(),
  resolutionNotes: z.string().max(2000).nullable().optional(),
  title: z.string().max(200).optional(),
  summary: z.string().min(1).max(2000).optional(),
  description: z.string().max(5000).nullable().optional(),
  category: z.string().max(60).nullable().optional(),
  severity: z.enum(['INFO', 'WARNING', 'CRITICAL']).optional(),
  dutyPointId: z.string().nullable().optional(),
  dutyPointName: z.string().max(120).nullable().optional(),
  guardId: z.string().nullable().optional(),
  guardName: z.string().max(120).nullable().optional(),
})

const includeRelations = {
  shift: { select: { id: true, name: true, startTime: true, endTime: true } },
  dutyPoint: { select: { id: true, name: true } },
  guard: { select: { id: true, fullName: true, badgeId: true } },
  reportedBy: { select: { id: true, name: true } },
  assignedTo: { select: { id: true, name: true } },
  assignedGuard: { select: { id: true, fullName: true, badgeId: true } },
} as const

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const incident = await prisma.incident.findUnique({
      where: { id: params.id },
      include: includeRelations,
    })
    if (!incident) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json(incident)
  } catch (error) {
    console.error('incident GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const data = patchSchema.parse(body)
    const now = new Date()

    const existing = await prisma.incident.findUnique({ where: { id: params.id } })
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    // Status transitions that dispatch/resolve response require the response permission;
    // everything else requires incident write access.
    const needsResponse = ['respond', 'resolve', 'close'].includes(data.action || '')
    const required = needsResponse ? 'ops.response.manage' : 'ops.incidents.write'
    if (!(await sessionCan(session.user, required))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const update: Record<string, any> = {}

    // Field edits
    for (const key of ['title', 'summary', 'description', 'category', 'severity', 'dutyPointName', 'guardName'] as const) {
      if (data[key] !== undefined) update[key] = data[key]
    }
    if (data.dutyPointId !== undefined) {
      update.dutyPointId = data.dutyPointId || null
      if (data.dutyPointId) {
        const dp = await prisma.dutyPoint.findUnique({ where: { id: data.dutyPointId }, select: { name: true } })
        if (dp && data.dutyPointName === undefined) update.dutyPointName = dp.name
      }
    }
    if (data.guardId !== undefined) {
      update.guardId = data.guardId || null
      if (data.guardId) {
        const g = await prisma.guard.findUnique({ where: { id: data.guardId }, select: { fullName: true } })
        if (g && data.guardName === undefined) update.guardName = g.fullName
      }
    }
    if (data.assignedToId !== undefined) update.assignedToId = data.assignedToId || null
    if (data.assignedGuardId !== undefined) update.assignedGuardId = data.assignedGuardId || null
    if (data.responseNotes !== undefined) update.responseNotes = data.responseNotes
    if (data.resolutionNotes !== undefined) update.resolutionNotes = data.resolutionNotes

    // Status transitions with lifecycle timestamps
    const nextStatus = data.status ?? null
    if (nextStatus) {
      update.status = nextStatus
      if (nextStatus === 'RESPONDING' && !existing.respondedAt) update.respondedAt = now
      if (nextStatus === 'RESOLVED' && !existing.resolvedAt) update.resolvedAt = now
      if (nextStatus === 'CLOSED') {
        update.closedAt = now
        if (!existing.resolvedAt) update.resolvedAt = now
      }
      if (nextStatus === 'REPORTED' || nextStatus === 'INVESTIGATING') {
        // reopening clears terminal timestamps only when going back to REPORTED
        if (nextStatus === 'REPORTED' && existing.status === 'CLOSED') {
          update.closedAt = null
          update.resolvedAt = null
          update.respondedAt = null
        }
      }
    }

    // Convenience actions
    if (data.action === 'respond') {
      update.status = 'RESPONDING'
      if (!existing.respondedAt) update.respondedAt = now
      if (data.assignedGuardId !== undefined) update.assignedGuardId = data.assignedGuardId || null
      if (data.responseNotes !== undefined) update.responseNotes = data.responseNotes
    }
    if (data.action === 'resolve') {
      update.status = 'RESOLVED'
      if (!existing.resolvedAt) update.resolvedAt = now
      if (data.resolutionNotes !== undefined) update.resolutionNotes = data.resolutionNotes
    }
    if (data.action === 'close') {
      update.status = 'CLOSED'
      update.closedAt = now
      if (!existing.resolvedAt) update.resolvedAt = now
    }
    if (data.action === 'reopen') {
      update.status = 'INVESTIGATING'
      update.closedAt = null
      update.resolvedAt = null
    }

    const incident = await prisma.incident.update({
      where: { id: params.id },
      data: update,
      include: includeRelations,
    })

    if (update.status && update.status !== existing.status) {
      await logAudit({
        actorId: session.user.id,
        actorName: session.user.name || session.user.email || null,
        action: `INCIDENT_${update.status}`,
        entityType: 'incident',
        entityId: incident.id,
        summary: `Incident "${incident.title}" → ${update.status}`,
        metadata: { from: existing.status, to: update.status, action: data.action || null },
      })
    }

    return NextResponse.json(incident)
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid payload', details: error.errors }, { status: 400 })
    }
    console.error('incident PATCH error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'ops.incidents.write'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    await prisma.incident.delete({ where: { id: params.id } })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('incident DELETE error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
