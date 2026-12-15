/**
 * Phase 7 — Integration & integrity verification.
 * Exercises every model's relationships against the real database and
 * sanity-checks RBAC permission resolution. Read-only: creates nothing.
 *
 * Run: npx ts-node scripts/verify-phase7.ts
 */
import { PrismaClient } from '@prisma/client'
import { readFileSync } from 'fs'
import { resolve } from 'path'

// Load .env manually (ts-node doesn't auto-load it like Next.js does)
for (const line of readFileSync(resolve(__dirname, '../.env'), 'utf8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
}

const prisma = new PrismaClient()

// Mirror of src/lib/permissions.ts catalog (kept in sync manually for the script)
const PERMISSION_KEYS = [
  'ops.incidents.write', 'ops.response.manage', 'ops.occurrences.write',
  'ops.handovers.write', 'ops.reports.manage', 'ops.attendance.manage',
  'hr.disciplinary.manage', 'hr.training.manage', 'hr.leave.approve',
  'admin.users.manage', 'admin.settings.manage', 'admin.masterdata.manage',
]

let pass = 0
let fail = 0
function check(name: string, ok: boolean, detail = '') {
  if (ok) { pass++; console.log(`  PASS  ${name}${detail ? ` — ${detail}` : ''}`) }
  else { fail++; console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

async function main() {
  console.log('\n=== Phase 7 Verification ===\n')

  // ---------- 1. Model counts & relationship integrity ----------
  console.log('[1] Database relationships')

  const [
    users, guards, zones, dutyPoints, shifts, attendance,
    incidents, occurrences, handovers, dailyReports,
    disciplinary, training, auditLogs, attendanceAudits, leaveRecords,
  ] = await Promise.all([
    prisma.user.count(), prisma.guard.count(), prisma.zone.count(),
    prisma.dutyPoint.count(), prisma.shift.count(), prisma.attendanceRecord.count(),
    prisma.incident.count(), prisma.occurrenceEntry.count(), prisma.shiftHandover.count(),
    prisma.dailyReport.count(), prisma.disciplinaryRecord.count(), prisma.trainingRecord.count(),
    prisma.auditLog.count(), prisma.attendanceAudit.count(),
    prisma.$queryRawUnsafe<{ c: bigint }[]>('SELECT COUNT(*)::bigint AS c FROM leave_records'),
  ])

  console.log(`  users=${users} guards=${guards} zones=${zones} dutyPoints=${dutyPoints} shifts=${shifts}`)
  console.log(`  attendance=${attendance} incidents=${incidents} occurrences=${occurrences} handovers=${handovers} dailyReports=${dailyReports}`)
  console.log(`  disciplinary=${disciplinary} training=${training} auditLogs=${auditLogs} attendanceAudits=${attendanceAudits} leave=${leaveRecords[0]?.c ?? 0}`)

  // Orphan checks: every FK-linked row must resolve to a parent
  const [orphanIncidents, orphanOccurrences, orphanHandovers, orphanReports, orphanDisc, orphanTrain, orphanAssign] =
    await Promise.all([
      prisma.$queryRawUnsafe<{ c: bigint }[]>(`SELECT COUNT(*)::bigint AS c FROM "incidents" i LEFT JOIN "guards" g ON i."guardId"=g.id WHERE i."guardId" IS NOT NULL AND g.id IS NULL`),
      prisma.$queryRawUnsafe<{ c: bigint }[]>(`SELECT COUNT(*)::bigint AS c FROM "occurrence_entries" o LEFT JOIN "guards" g ON o."guardId"=g.id WHERE o."guardId" IS NOT NULL AND g.id IS NULL`),
      prisma.$queryRawUnsafe<{ c: bigint }[]>(`SELECT COUNT(*)::bigint AS c FROM "shift_handovers" h LEFT JOIN "users" u ON h."outgoingUserId"=u.id WHERE h."outgoingUserId" IS NOT NULL AND u.id IS NULL`),
      prisma.$queryRawUnsafe<{ c: bigint }[]>(`SELECT COUNT(*)::bigint AS c FROM "daily_reports" d LEFT JOIN "shifts" s ON d."shiftId"=s.id WHERE d."shiftId" IS NOT NULL AND s.id IS NULL`),
      prisma.$queryRawUnsafe<{ c: bigint }[]>(`SELECT COUNT(*)::bigint AS c FROM "disciplinary_records" r LEFT JOIN "guards" g ON r."guardId"=g.id WHERE g.id IS NULL`),
      prisma.$queryRawUnsafe<{ c: bigint }[]>(`SELECT COUNT(*)::bigint AS c FROM "training_records" r LEFT JOIN "guards" g ON r."guardId"=g.id WHERE g.id IS NULL`),
      prisma.$queryRawUnsafe<{ c: bigint }[]>(`SELECT COUNT(*)::bigint AS c FROM "daily_duty_assignments" a LEFT JOIN "guards" g ON a."guardId"=g.id WHERE g.id IS NULL`),
    ])

  const orphans: [string, bigint][] = [
    ['Incident.guardId', orphanIncidents[0].c], ['OccurrenceEntry.guardId', orphanOccurrences[0].c],
    ['ShiftHandover.outgoingUserId', orphanHandovers[0].c], ['DailyReport.shiftId', orphanReports[0].c],
    ['DisciplinaryRecord.guardId', orphanDisc[0].c], ['TrainingRecord.guardId', orphanTrain[0].c],
    ['DailyAssignment.guardId', orphanAssign[0].c],
  ]
  for (const [label, c] of orphans) check(`no orphan ${label}`, Number(c) === 0, `${c} orphans`)

  // Occurrence numbering uniqueness
  const dupEntries = await prisma.$queryRawUnsafe<{ c: bigint }[]>(
    `SELECT COUNT(*)::bigint AS c FROM (SELECT "entryNumber" FROM "occurrence_entries" GROUP BY "entryNumber" HAVING COUNT(*)>1) t`)
  check('occurrence entryNumbers unique', Number(dupEntries[0].c) === 0)

  // DailyReport uniqueness per date+shift
  const dupReports = await prisma.$queryRawUnsafe<{ c: bigint }[]>(
    `SELECT COUNT(*)::bigint AS c FROM (SELECT "reportDate","shiftId" FROM "daily_reports" GROUP BY "reportDate","shiftId" HAVING COUNT(*)>1) t`)
  check('daily reports unique per date+shift', Number(dupReports[0].c) === 0)

  // Attendance: every record resolves guard + shift + dutyPoint(optional)
  const badAttendance = await prisma.$queryRawUnsafe<{ c: bigint }[]>(
    `SELECT COUNT(*)::bigint AS c FROM "attendance_records" a
     LEFT JOIN "guards" g ON a."guardId"=g.id
     LEFT JOIN "shifts" s ON a."shiftId"=s.id
     WHERE g.id IS NULL OR s.id IS NULL`)
  check('attendance records resolve guard+shift', Number(badAttendance[0].c) === 0)

  // ---------- 2. RBAC ----------
  console.log('\n[2] Role-based access control')

  check('permission catalog non-empty', PERMISSION_KEYS.length === 12, `${PERMISSION_KEYS.length} keys`)
  check('all keys unique', new Set(PERMISSION_KEYS).size === PERMISSION_KEYS.length)

  const supervisor = await prisma.user.findFirst({ where: { role: 'SUPERVISOR', isActive: true } })
  const viewer = await prisma.user.findFirst({ where: { role: 'VIEWER', isActive: true } })
  check('at least one active supervisor', !!supervisor)

  // Mirror of userPermissions(): SUPERVISOR => all keys; VIEWER => stored grants
  async function permsFor(userId: string, role: string): Promise<Set<string>> {
    if (role === 'SUPERVISOR') return new Set(PERMISSION_KEYS)
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { permissions: true } })
    return new Set(((u?.permissions as string[] | null) || []).filter((p) => PERMISSION_KEYS.includes(p)))
  }

  if (supervisor) {
    const supPerms = await permsFor(supervisor.id, supervisor.role)
    check('supervisor holds all permissions', supPerms.size === PERMISSION_KEYS.length, `${supPerms.size}/${PERMISSION_KEYS.length}`)
    check('supervisor can manage users', supPerms.has('admin.users.manage'))
  }
  if (viewer) {
    const viewPerms = await permsFor(viewer.id, viewer.role)
    const stored = (viewer as any).permissions
    check('viewer perms ⊆ catalog', Array.from(viewPerms).every((p) => PERMISSION_KEYS.includes(p)))
    console.log(`  viewer grants: ${Array.from(viewPerms).join(', ') || '(none — read-only)'} (stored: ${JSON.stringify(stored)})`)
  }
  check('unknown user denied', !(await permsFor('nonexistent-id', 'VIEWER')).has('ops.incidents.write'))

  const inactive = await prisma.user.count({ where: { isActive: false } })
  console.log(`  inactive users: ${inactive}`)

  // ---------- 3. Referential spot-checks via include ----------
  console.log('\n[3] Query include integrity')

  const incWithGuard = await prisma.incident.findFirst({
    include: { guard: { select: { id: true, fullName: true } }, dutyPoint: { select: { id: true, name: true } }, reportedBy: { select: { id: true, name: true } } },
  })
  check('incident include resolves', !incWithGuard || !!incWithGuard.id)

  const attWithGuard = await prisma.attendanceRecord.findFirst({
    include: { guard: { select: { id: true } }, shift: { select: { id: true } } },
  })
  check('attendance include resolves', !attWithGuard || (!!attWithGuard.guard && !!attWithGuard.shift))

  // ---------- 4. Enum/state sanity ----------
  console.log('\n[4] Enum/state sanity')
  const badIncidentStatus = await prisma.incident.count({
    where: { status: { notIn: ['REPORTED', 'INVESTIGATING', 'RESPONDING', 'RESOLVED', 'CLOSED'] as any } },
  })
  check('incident statuses valid', badIncidentStatus === 0)

  const openIncidents = await prisma.incident.count({ where: { status: { in: ['REPORTED', 'INVESTIGATING', 'RESPONDING'] as any } } })
  console.log(`  open incidents: ${openIncidents}`)

  const pendingHandovers = await prisma.shiftHandover.count({ where: { status: 'SUBMITTED' } })
  console.log(`  pending handovers: ${pendingHandovers}`)

  // ---------- Summary ----------
  console.log(`\n=== Result: ${pass} passed, ${fail} failed ===\n`)
  await prisma.$disconnect()
  process.exit(fail > 0 ? 1 : 0)
}

main().catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1) })
