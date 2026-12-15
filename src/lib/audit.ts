import { prisma } from '@/lib/prisma'

// Fire-and-forget audit logging for administrative actions.
// Never throws — audit failures must not break the primary operation.
export async function logAudit(entry: {
  actorId?: string | null
  actorName?: string | null
  action: string
  entityType?: string | null
  entityId?: string | null
  summary: string
  metadata?: Record<string, any> | null
}) {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: entry.actorId || null,
        actorName: entry.actorName || null,
        action: entry.action,
        entityType: entry.entityType || null,
        entityId: entry.entityId || null,
        summary: entry.summary,
        metadata: entry.metadata ?? undefined,
      },
    })
  } catch (error) {
    console.error('[audit] failed to write log:', error)
  }
}
