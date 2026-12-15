import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import bcrypt from 'bcryptjs'
import { randomBytes } from 'crypto'

const KIOSK_EMAIL = 'kiosk@guardtrack.local'
const KIOSK_NAME = 'Gate Kiosk'
const MAIN_GATE_DP = 'main-gate'
const KIOSK_REMARKS = 'Self check-in (kiosk)'

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

function nowMinutes(): number {
  const d = new Date()
  return d.getHours() * 60 + d.getMinutes()
}

// A shift is "active" if current time falls inside [start, end), wrapping midnight.
function shiftContains(shift: { startTime: string; endTime: string }, mins: number): boolean {
  const s = toMinutes(shift.startTime)
  const e = toMinutes(shift.endTime)
  if (s === e) return true
  if (s < e) return mins >= s && mins < e
  return mins >= s || mins < e // overnight
}

async function detectShift() {
  const shifts = await prisma.shift.findMany({ orderBy: { startTime: 'asc' } })
  const mins = nowMinutes()
  return shifts.find((s) => shiftContains(s, mins)) || shifts[0] || null
}

function shiftDateFor(signIn: Date, shiftStartTime: string, shiftEndTime?: string): Date {
  const d = new Date(signIn)
  const [h, m] = shiftStartTime.split(':').map(Number)
  const start = new Date(d)
  start.setHours(h, m, 0, 0)
  // Only overnight shifts (e.g. 18:00 -> 06:00) belong to yesterday's shift before startTime.
  // Early arrivals on Day Shift (e.g. 05:49 before 06:00) belong to today's Day Shift.
  const isOvernight = shiftEndTime ? shiftStartTime > shiftEndTime : h >= 12
  if (isOvernight && signIn < start) start.setDate(start.getDate() - 1)
  return start
}

function dayBoundsFor(shiftDate: Date): { dayStart: Date; dayEnd: Date } {
  const dayStart = new Date(shiftDate)
  dayStart.setHours(0, 0, 0, 0)
  const dayEnd = new Date(shiftDate)
  dayEnd.setHours(23, 59, 59, 999)
  return { dayStart, dayEnd }
}

function isOffDutyName(name: string | null | undefined): boolean {
  if (!name) return false
  const n = name.toLowerCase()
  return n.includes('off duty') || n.includes('off day')
}

async function getKioskUser() {
  return prisma.user.upsert({
    where: { email: KIOSK_EMAIL },
    update: {},
    create: {
      name: KIOSK_NAME,
      email: KIOSK_EMAIL,
      passwordHash: await bcrypt.hash(randomBytes(24).toString('hex'), 10),
      role: 'VIEWER',
    },
  })
}

async function resolveDutyPointId(
  guardId: string,
  shiftId: string,
  shiftDate: Date
): Promise<string | null> {
  const { dayStart, dayEnd } = dayBoundsFor(shiftDate)
  const assignment = await prisma.dailyDutyAssignment.findFirst({
    where: {
      guardId,
      shiftId,
      date: { gte: dayStart, lte: dayEnd },
    },
    include: { dutyPoint: { select: { id: true, name: true, isActive: true } } },
  })

  if (
    assignment?.dutyPoint &&
    assignment.dutyPoint.isActive &&
    assignment.dutyPoint.id !== 'off-duty' &&
    !isOffDutyName(assignment.dutyPoint.name)
  ) {
    return assignment.dutyPoint.id
  }

  const guard = await prisma.guard.findUnique({
    where: { id: guardId },
    select: { defaultDutyPointId: true },
  })
  if (guard?.defaultDutyPointId && guard.defaultDutyPointId !== 'off-duty') {
    return guard.defaultDutyPointId
  }
  const mainGate = await prisma.dutyPoint.findUnique({ where: { id: MAIN_GATE_DP } })
  if (mainGate?.isActive) return mainGate.id
  const first = await prisma.dutyPoint.findFirst({ where: { isActive: true }, orderBy: { name: 'asc' } })
  return first?.id || null
}

function eligibleShiftTypes(shiftName: string): string[] {
  const n = shiftName.toUpperCase()
  if (n.includes('NIGHT')) return ['NIGHT', 'BOTH']
  if (n.includes('DAY')) return ['DAY', 'BOTH']
  return ['DAY', 'NIGHT', 'BOTH']
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const shiftParam = searchParams.get('shift')

    let shift = shiftParam ? await prisma.shift.findUnique({ where: { id: shiftParam } }) : null
    if (!shift) shift = await detectShift()
    if (!shift) return NextResponse.json({ error: 'No shifts configured' }, { status: 500 })

    const now = new Date()
    const shiftDate = shiftDateFor(now, shift.startTime, shift.endTime)
    const { dayStart, dayEnd } = dayBoundsFor(shiftDate)
    const types = eligibleShiftTypes(shift.name)
    const isOvernightShift = shift.startTime > shift.endTime
    const earlyDayStart = new Date(dayStart)
    earlyDayStart.setHours(4, 0, 0, 0)

    const [guards, assignments, leaves] = await Promise.all([
      prisma.guard.findMany({
        where: {
          status: 'ACTIVE',
          excludeFromDuty: false,
          shiftType: { in: types as any },
        },
        select: {
          id: true,
          fullName: true,
          badgeId: true,
          designation: true,
          photoUrl: true,
          shiftType: true,
          defaultDutyPoint: { select: { id: true, name: true } },
        },
        orderBy: { fullName: 'asc' },
      }),
      prisma.dailyDutyAssignment.findMany({
        where: { shiftId: shift.id, date: { gte: dayStart, lte: dayEnd } },
        include: { dutyPoint: { select: { id: true, name: true } } },
      }),
      prisma.leaveRecord.findMany({
        where: {
          status: 'APPROVED',
          startDate: { lte: dayEnd },
          endDate: { gte: dayStart },
        },
        select: { guardId: true, type: true, reason: true },
      }),
    ])

    const dayCutoff = new Date(dayStart)
    dayCutoff.setHours(18, 0, 0, 0)
    const records = await prisma.attendanceRecord.findMany({
      where: isOvernightShift
        ? { shiftId: shift.id, shiftDate }
        : {
            OR: [
              { shiftId: shift.id, shiftDate },
              {
                guardId: { in: guards.map((g) => g.id) },
                signInTime: { gte: earlyDayStart, lt: dayCutoff },
              },
            ],
          },
      select: { guardId: true, signInTime: true, status: true, minutesLate: true },
    })

    const recMap = new Map(records.map((r) => [r.guardId, r]))
    const assignMap = new Map(assignments.map((a) => [a.guardId, a.dutyPoint]))
    const leaveMap = new Map(leaves.map((l) => [l.guardId, l]))

    return NextResponse.json({
      shift: {
        id: shift.id,
        name: shift.name,
        startTime: shift.startTime,
        endTime: shift.endTime,
        graceMinutes: shift.graceMinutes,
      },
      shiftDate: shiftDate.toISOString().split('T')[0],
      serverTime: now.toISOString(),
      guards: guards.map((g) => {
        const r = recMap.get(g.id)
        const assignedDp = assignMap.get(g.id)
        const leave = leaveMap.get(g.id)
        const dutyPointName = assignedDp?.name || g.defaultDutyPoint?.name || null
        const offDuty = assignedDp ? assignedDp.id === 'off-duty' || isOffDutyName(assignedDp.name) : false

        return {
          id: g.id,
          fullName: g.fullName,
          badgeId: g.badgeId,
          designation: g.designation,
          photoUrl: g.photoUrl,
          shiftType: g.shiftType,
          dutyPointName,
          offDuty,
          excused: !!leave,
          excuseReason: leave?.reason || leave?.type || null,
          inTime: r?.signInTime || null,
          status: r?.status || null,
          minutesLate: r?.minutesLate || 0,
        }
      }),
    })
  } catch (error) {
    console.error('check-in GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// Simple in-memory rate limit for the public kiosk endpoint (per client IP).
const hitMap = new Map<string, { count: number; resetAt: number }>()
const RATE_LIMIT = 30
const RATE_WINDOW_MS = 60_000

function rateLimited(req: Request): boolean {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const now = Date.now()
  const entry = hitMap.get(ip)
  if (!entry || now > entry.resetAt) {
    hitMap.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS })
    return false
  }
  entry.count += 1
  return entry.count > RATE_LIMIT
}

export async function POST(req: Request) {
  try {
    if (rateLimited(req)) {
      return NextResponse.json({ error: 'Too many requests — please wait a moment' }, { status: 429 })
    }

    const body = await req.json()
    const { guardId, action, shiftId, queuedAt } = body as {
      guardId?: string
      action?: 'IN' | 'UNDO'
      shiftId?: string
      queuedAt?: string
    }

    if (!guardId || (action !== 'IN' && action !== 'UNDO')) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }

    const guard = await prisma.guard.findUnique({ where: { id: guardId } })
    if (!guard || guard.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Guard not found or inactive' }, { status: 404 })
    }

    const shift = shiftId ? await prisma.shift.findUnique({ where: { id: shiftId } }) : await detectShift()
    if (!shift) return NextResponse.json({ error: 'No shift found' }, { status: 404 })

    const now = new Date()
    let punchTime = now
    if (queuedAt) {
      const parsed = new Date(queuedAt)
      if (!Number.isNaN(parsed.getTime()) && parsed <= now && now.getTime() - parsed.getTime() <= 12 * 3600_000) {
        punchTime = parsed
      }
    }

    const shiftDate = shiftDateFor(punchTime, shift.startTime, shift.endTime)

    if (action === 'UNDO') {
      const existing = await prisma.attendanceRecord.findUnique({
        where: { guardId_shiftId_shiftDate: { guardId, shiftId: shift.id, shiftDate } },
      })
      if (!existing?.signInTime) {
        return NextResponse.json({ ok: true, undone: false })
      }
      if (existing.remarks !== KIOSK_REMARKS) {
        return NextResponse.json({ error: 'Only recent kiosk check-ins can be undone' }, { status: 403 })
      }
      if (now.getTime() - existing.signInTime.getTime() > 120_000) {
        return NextResponse.json({ error: 'Undo window expired (2 minutes)' }, { status: 400 })
      }
      await prisma.attendanceRecord.delete({ where: { id: existing.id } })
      return NextResponse.json({ ok: true, undone: true })
    }

    const types = eligibleShiftTypes(shift.name)
    if (!types.includes(guard.shiftType)) {
      return NextResponse.json(
        { error: `${guard.fullName} is not rostered for the ${shift.name} shift` },
        { status: 400 }
      )
    }

    const existing = await prisma.attendanceRecord.findUnique({
      where: { guardId_shiftId_shiftDate: { guardId, shiftId: shift.id, shiftDate } },
    })
    if (existing?.signInTime) {
      return NextResponse.json({ ok: true, already: true, record: existing })
    }

    const kiosk = await getKioskUser()

    const [sh, sm] = shift.startTime.split(':').map(Number)
    const shiftStart = new Date(shiftDate)
    shiftStart.setHours(sh, sm, 0, 0)
    const diffMin = Math.floor((punchTime.getTime() - shiftStart.getTime()) / 60000)
    const status = diffMin <= shift.graceMinutes ? 'PRESENT' : 'LATE'
    const minutesLate = status === 'LATE' ? diffMin : 0

    const dutyPointId = await resolveDutyPointId(guardId, shift.id, shiftDate)
    if (!dutyPointId) {
      return NextResponse.json({ error: 'No duty point available for check-in' }, { status: 500 })
    }

    const data = {
      signInTime: punchTime,
      status: status as 'PRESENT' | 'LATE',
      minutesLate,
      dutyPointId,
      remarks: KIOSK_REMARKS,
    }

    const record = existing
      ? await prisma.attendanceRecord.update({ where: { id: existing.id }, data })
      : await prisma.attendanceRecord.create({
          data: {
            guardId,
            shiftId: shift.id,
            shiftDate,
            recordedById: kiosk.id,
            ...data,
          },
        })

    return NextResponse.json({ ok: true, record })
  } catch (error) {
    console.error('check-in POST error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
