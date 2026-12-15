import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { logAudit } from '@/lib/audit'
import { sessionCan } from '@/lib/permissions'
import { z } from 'zod'

const incidentSchema = z.object({
  title: z.string().max(200).optional(),
  summary: z.string().min(1).max(2000),
  description: z.string().max(5000).optional().nullable(),
  category: z.string().max(60).optional().nullable(),
  severity: z.enum(['INFO', 'WARNING', 'CRITICAL']).default('INFO'),
  date: z.string().optional(),
  incidentDate: z.string().optional(),
  shiftId: z.string().optional().nullable(),
  dutyPointId: z.string().optional().nullable(),
  dutyPointName: z.string().max(120).optional().nullable(),
  guardId: z.string().optional().nullable(),
  guardName: z.string().max(120).optional().nullable(),
})

const includeRelations = {
  shift: { select: { id: true, name: true, startTime: true, endTime: true } },
  dutyPoint: { select: { id: true, name: true } },
  guard: { select: { id: true, fullName: true, badgeId: true } },
  reportedBy: { select: { id: true, name: true } },
  assignedTo: { select: { id: true, name: true } },
  assignedGuard: { select: { id: true, fullName: true, badgeId: true } },
} as const

function serialize(i: any) {
  return {
    ...i,
    // Legacy-compatible fields consumed by the public /directory portal
    date: i.incidentDate ? new Date(i.incidentDate).toISOString().split('T')[0] : null,
    reportedBy: i.reportedByName || i.reportedBy?.name || null,
    createdAt: i.createdAt instanceof Date ? i.createdAt.toISOString() : i.createdAt,
    updatedAt: i.updatedAt instanceof Date ? i.updatedAt.toISOString() : i.updatedAt,
  }
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const date = searchParams.get('date')
    const shiftId = searchParams.get('shiftId')
    const status = searchParams.get('status')
    const severity = searchParams.get('severity')
    const search = searchParams.get('search')?.trim()

    const dayStart = date ? new Date(`${date}T00:00:00`) : null
    const dayEnd = date ? new Date(`${date}T23:59:59.999`) : null

    const incidents = await prisma.incident.findMany({
      where: {
        ...(dayStart && dayEnd ? { incidentDate: { gte: dayStart, lte: dayEnd } } : {}),
        ...(shiftId ? { shiftId } : {}),
        ...(status && status !== 'ALL' ? { status: status as any } : {}),
        ...(severity && severity !== 'ALL' ? { severity: severity as any } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: 'insensitive' } },
                { summary: { contains: search, mode: 'insensitive' } },
                { guardName: { contains: search, mode: 'insensitive' } },
                { dutyPointName: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: includeRelations,
      orderBy: [{ incidentDate: 'desc' }, { createdAt: 'desc' }],
      take: 500,
    })

    return NextResponse.json(incidents.map(serialize))
  } catch (error) {
    console.error('incidents GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'ops.incidents.write'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await req.json()
    const data = incidentSchema.parse(body)

    const incidentDate = new Date(data.incidentDate || data.date || new Date().toISOString().split('T')[0])
    const reportedByName = session.user.name || session.user.email || 'Supervisor'

    // Resolve optional relations
    let dutyPointName = data.dutyPointName?.trim() || null
    if (data.dutyPointId) {
      const dp = await prisma.dutyPoint.findUnique({ where: { id: data.dutyPointId }, select: { name: true } })
      if (dp) dutyPointName = dp.name
    }
    let guardName = data.guardName?.trim() || null
    if (data.guardId) {
      const g = await prisma.guard.findUnique({ where: { id: data.guardId }, select: { fullName: true } })
      if (g) guardName = g.fullName
    }
    const shiftOk = data.shiftId
      ? !!(await prisma.shift.findUnique({ where: { id: data.shiftId }, select: { id: true } }))
      : false

    const incident = await prisma.incident.create({
      data: {
        title: data.title?.trim() || data.summary.trim().slice(0, 80),
        summary: data.summary.trim(),
        description: data.description?.trim() || null,
        category: data.category?.trim() || null,
        severity: data.severity,
        status: 'REPORTED',
        incidentDate,
        shiftId: shiftOk ? data.shiftId : null,
        dutyPointId: data.dutyPointId || null,
        dutyPointName,
        guardId: data.guardId || null,
        guardName,
        reportedById: session.user.id,
        reportedByName,
      },
      include: includeRelations,
    })

    await logAudit({
      actorId: session.user.id,
      actorName: reportedByName,
      action: 'INCIDENT_CREATED',
      entityType: 'incident',
      entityId: incident.id,
      summary: `Incident logged: ${incident.title} (${incident.severity})`,
      metadata: { severity: incident.severity, shiftId: incident.shiftId, dutyPointName },
    })

    return NextResponse.json(serialize(incident), { status: 201 })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid incident payload' }, { status: 400 })
    }
    console.error('incidents POST error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session || !(await sessionCan(session.user, 'ops.incidents.write'))) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const id = searchParams.get('id')
    if (!id) {
      return NextResponse.json({ error: 'Incident ID required' }, { status: 400 })
    }

    const deleted = await prisma.incident.delete({ where: { id } })
    await logAudit({
      actorId: session.user.id,
      actorName: session.user.name || session.user.email || null,
      action: 'INCIDENT_DELETED',
      entityType: 'incident',
      entityId: id,
      summary: `Incident deleted: ${deleted.title}`,
    })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('incidents DELETE error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
