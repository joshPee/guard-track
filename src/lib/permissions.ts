import { prisma } from '@/lib/prisma'

// ---------------------------------------------------------------------------
// Role-based access control.
//
// UserRole (SUPERVISOR / VIEWER) is the coarse role. SUPERVISOR implicitly
// holds every permission. VIEWER users hold only read access plus any extra
// permissions granted individually via User.permissions (stored as an array
// of permission keys below).
// ---------------------------------------------------------------------------

export interface PermissionDef {
  key: string
  label: string
  description: string
  group: string
}

export const PERMISSIONS: PermissionDef[] = [
  // Operations & Response
  { key: 'ops.incidents.write', label: 'Manage Incidents', description: 'Log, update and resolve incidents', group: 'Operations & Response' },
  { key: 'ops.response.manage', label: 'Manage Response', description: 'Dispatch responders and close incidents', group: 'Operations & Response' },
  { key: 'ops.occurrences.write', label: 'Log Occurrences', description: 'Create occurrence book entries', group: 'Operations & Response' },
  { key: 'ops.handovers.write', label: 'Manage Handovers', description: 'Submit and acknowledge shift handovers', group: 'Operations & Response' },
  { key: 'ops.reports.manage', label: 'Manage Daily Reports', description: 'Generate, submit and approve daily activity reports', group: 'Operations & Response' },
  { key: 'ops.attendance.manage', label: 'Manage Attendance', description: 'Correct attendance, manage duty assignments and shift notes', group: 'Operations & Response' },
  { key: 'ops.assessments.write', label: 'Conduct Patrol Assessments', description: 'Submit daily guard performance assessments during patrols', group: 'Operations & Response' },
  { key: 'hr.performance.review', label: 'Review Performance Assessments', description: 'Review, flag and correct guard performance assessments', group: 'Administration & Insights' },
  // Administration & Insights
  { key: 'hr.disciplinary.manage', label: 'Manage Disciplinary Records', description: 'Create and update disciplinary records', group: 'Administration & Insights' },
  { key: 'hr.training.manage', label: 'Manage Training Records', description: 'Record and update training & assessments', group: 'Administration & Insights' },
  { key: 'hr.leave.approve', label: 'Approve Leave', description: 'Approve or reject leave and exeat requests', group: 'Administration & Insights' },
  // System
  { key: 'admin.users.manage', label: 'Manage Users', description: 'Create, edit and deactivate user accounts', group: 'System' },
  { key: 'admin.settings.manage', label: 'Manage Settings', description: 'Change shifts, thresholds and system configuration', group: 'System' },
  { key: 'admin.masterdata.manage', label: 'Manage Master Data', description: 'Manage guards, zones, duty points and shift definitions', group: 'System' },
]

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key)

export const PERMISSION_GROUPS = Array.from(new Set(PERMISSIONS.map((p) => p.group)))

export function isValidPermission(key: string): boolean {
  return PERMISSION_KEYS.includes(key)
}

export function sanitizePermissions(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  return Array.from(new Set(input.filter((p): p is string => typeof p === 'string' && isValidPermission(p))))
}

// SUPERVISOR implicitly holds every permission; VIEWER holds only explicit grants.
export async function userPermissions(userId: string, role: string): Promise<Set<string>> {
  if (role === 'SUPERVISOR') return new Set(PERMISSION_KEYS)
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { permissions: true } })
  return new Set((user?.permissions as string[] | null) || [])
}

export async function can(userId: string, role: string, permission: string): Promise<boolean> {
  if (role === 'SUPERVISOR') return true
  const perms = await userPermissions(userId, role)
  return perms.has(permission)
}

// Session-aware variant: accepts the NextAuth session user shape.
export async function sessionCan(
  sessionUser: { id?: string; role?: string } | null | undefined,
  permission: string
): Promise<boolean> {
  if (!sessionUser?.id || !sessionUser.role) return false
  return can(sessionUser.id, sessionUser.role, permission)
}
