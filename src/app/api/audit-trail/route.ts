import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

// Unified audit feed: general AuditLog entries + AttendanceAudit changes.
export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const entityType = searchParams.get('entityType')
    const actorId = searchParams.get('actorId')
    const search = searchParams.get('search')?.trim()
    const from = searchParams.get('from')
    const to = searchParams.get('to')

    const dateFilter = {
      ...(from ? { gte: new Date(`${from}T00:00:00`) } : {}),
      ...(to ? { lte: new Date(`${to}T23:59:59.999`) } : {}),
    }
    const hasDateFilter = from || to

    const [logs, attendanceAudits] = await Promise.all([
      prisma.auditLog.findMany({
        where: {
          ...(hasDateFilter ? { createdAt: dateFilter } : {}),
          ...(actorId ? { actorId } : {}),
          ...(entityType && entityType !== 'ALL' ? { entityType } : {}),
          ...(search
            ? {
                OR: [
                  { summary: { contains: search, mode: 'insensitive' } },
                  { action: { contains: search, mode: 'insensitive' } },
                  { actorName: { contains: search, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        include: { actor: { select: { id: true, name: true, role: true } } },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      prisma.attendanceAudit.findMany({
        where: {
          ...(hasDateFilter ? { changedAt: dateFilter } : {}),
          ...(actorId ? { changedById: actorId } : {}),
          // Attendance audits are only included when no specific non-attendance
          // entity type is selected (they surface under the 'attendance' filter).
          ...(entityType && entityType !== 'ALL' && entityType !== 'attendance' && entityType !== 'ATTENDANCE'
            ? { id: '__none__' }
            : {}),
        },
        include: {
          changedBy: { select: { id: true, name: true, role: true } },
          record: {
            select: {
              id: true, shiftDate: true, status: true,
              guard: { select: { id: true, fullName: true, badgeId: true } },
              shift: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { changedAt: 'desc' },
        take: 200,
      }),
    ])

    const unified = [
      ...logs.map((l) => ({
        id: `log-${l.id}`,
        source: 'system',
        action: l.action,
        entityType: l.entityType || 'system',
        entityId: l.entityId,
        summary: l.summary,
        actor: l.actor ? { id: l.actor.id, name: l.actor.name, role: l.actor.role } : l.actorName ? { id: null, name: l.actorName, role: null } : null,
        detail: l.metadata,
        at: l.createdAt,
      })),
      ...attendanceAudits.map((a) => ({
        id: `att-${a.id}`,
        source: 'attendance',
        action: 'ATTENDANCE_CHANGED',
        entityType: 'attendance',
        entityId: a.recordId,
        summary: `Attendance ${a.record.status} updated for ${a.record.guard.fullName} (${a.record.shift.name}, ${a.record.shiftDate.toISOString().split('T')[0]})`,
        actor: a.changedBy ? { id: a.changedBy.id, name: a.changedBy.name, role: a.changedBy.role } : null,
        detail: { oldValue: a.oldValue, newValue: a.newValue },
        at: a.changedAt,
      })),
    ]
      .filter((e) => {
        if (!search) return true
        const hay = `${e.action} ${e.summary} ${e.actor?.name || ''} ${e.entityType}`.toLowerCase()
        return hay.includes(search.toLowerCase())
      })
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .slice(0, 200)

    // Entity-type counts for filter chips
    const counts: Record<string, number> = {}
    unified.forEach((e) => { counts[e.entityType] = (counts[e.entityType] || 0) + 1 })

    return NextResponse.json({ entries: unified, counts })
  } catch (error) {
    console.error('audit-trail GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
