import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import {
  computeMonthlyOverall,
  attendancePercent,
  performanceRating,
  MIN_MONTHLY_ASSESSMENTS,
} from '@/lib/performance'

export const dynamic = 'force-dynamic'

function monthRange(month: string) {
  const start = new Date(`${month}-01T00:00:00`)
  const end = new Date(start)
  end.setMonth(end.getMonth() + 1)
  return { start, end }
}

function prevMonth(month: string) {
  const d = new Date(`${month}-01T00:00:00`)
  d.setMonth(d.getMonth() - 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { searchParams } = new URL(req.url)
    const month = searchParams.get('month') || new Date().toISOString().slice(0, 7)
    const shiftId = searchParams.get('shiftId')
    const dutyPointId = searchParams.get('dutyPointId')
    const guardId = searchParams.get('guardId')

    if (!/^\d{4}-\d{2}$/.test(month)) {
      return NextResponse.json({ error: 'month must be YYYY-MM' }, { status: 400 })
    }

    const { start, end } = monthRange(month)
    const prev = prevMonth(month)
    const prevRange = monthRange(prev)

    const assessmentWhere: any = {
      assessmentDate: { gte: start, lt: end },
      status: { not: 'REJECTED' },
      ...(shiftId ? { shiftId } : {}),
      ...(dutyPointId ? { dutyPointId } : {}),
      ...(guardId ? { guardId } : {}),
    }

    const [assessments, prevAssessments, activeGuardCount, awards, shifts, dutyPoints] = await Promise.all([
      prisma.guardAssessment.findMany({
        where: assessmentWhere,
        include: {
          guard: { select: { id: true, fullName: true, badgeId: true, designation: true, photoUrl: true, status: true } },
          shift: { select: { id: true, name: true } },
          dutyPoint: { select: { id: true, name: true } },
        },
      }),
      prisma.guardAssessment.findMany({
        where: {
          assessmentDate: { gte: prevRange.start, lt: prevRange.end },
          status: { not: 'REJECTED' },
          ...(shiftId ? { shiftId } : {}),
          ...(dutyPointId ? { dutyPointId } : {}),
          ...(guardId ? { guardId } : {}),
        },
        select: { guardId: true, totalScore: true },
      }),
      prisma.guard.count({ where: { status: 'ACTIVE', excludeFromDuty: false } }),
      prisma.monthlyAward.findMany({
        where: { month },
        include: { guard: { select: { id: true, fullName: true, badgeId: true } }, approvedBy: { select: { name: true } } },
      }),
      prisma.shift.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      prisma.dutyPoint.findMany({
        where: { isActive: true },
        select: { id: true, name: true, zone: { select: { name: true } } },
        orderBy: { name: 'asc' },
      }),
    ])

    // Attendance for assessed guards in the month (filtered by duty point when set)
    const guardIds = Array.from(new Set(assessments.map((a) => a.guardId)))
    const attendanceRecords = guardIds.length
      ? await prisma.attendanceRecord.findMany({
          where: {
            guardId: { in: guardIds },
            shiftDate: { gte: start, lt: end },
            ...(dutyPointId ? { dutyPointId } : {}),
          },
          select: { guardId: true, status: true },
        })
      : []

    const attendanceByGuard = new Map<string, string[]>()
    for (const r of attendanceRecords) {
      const list = attendanceByGuard.get(r.guardId) || []
      list.push(r.status)
      attendanceByGuard.set(r.guardId, list)
    }

    // Previous-month overall per guard (assessment avg only — attendance delta
    // would need prev attendance too; assessment avg is the stable comparator)
    const prevByGuard = new Map<string, { sum: number; n: number }>()
    for (const a of prevAssessments) {
      const cur = prevByGuard.get(a.guardId) || { sum: 0, n: 0 }
      cur.sum += a.totalScore
      cur.n += 1
      prevByGuard.set(a.guardId, cur)
    }

    // Group assessments per guard
    const byGuard = new Map<string, typeof assessments>()
    for (const a of assessments) {
      const list = byGuard.get(a.guardId) || []
      list.push(a)
      byGuard.set(a.guardId, list)
    }

    const guards = Array.from(byGuard.entries()).map(([gid, list]) => {
      const g = list[0].guard
      const avg = Math.round((list.reduce((s, a) => s + a.totalScore, 0) / list.length) * 10) / 10
      const attPct = attendancePercent(attendanceByGuard.get(gid) || [])
      const overall = computeMonthlyOverall(avg, attPct)
      const prev = prevByGuard.get(gid)
      const prevAvg = prev ? prev.sum / prev.n : null
      const dayScores = list.filter((a) => a.shift.name.toLowerCase().includes('day')).map((a) => a.totalScore)
      const nightScores = list.filter((a) => a.shift.name.toLowerCase().includes('night')).map((a) => a.totalScore)
      const points = Array.from(new Set(list.map((a) => a.dutyPoint?.id).filter(Boolean)))
        .map((id) => {
          const dp = list.find((a) => a.dutyPoint?.id === id)?.dutyPoint
          return { id: id as string, name: dp?.name || '', count: list.filter((a) => a.dutyPoint?.id === id).length }
        })

      return {
        guardId: gid,
        fullName: g.fullName,
        badgeId: g.badgeId,
        designation: g.designation,
        photoUrl: g.photoUrl,
        status: g.status,
        assessmentAvg: avg,
        assessmentCount: list.length,
        attendancePct: attPct,
        overall,
        rating: performanceRating(overall),
        eligible: list.length >= MIN_MONTHLY_ASSESSMENTS,
        improvement: prevAvg !== null ? Math.round((avg - prevAvg) * 10) / 10 : null,
        dayShiftAvg: dayScores.length ? Math.round((dayScores.reduce((s, v) => s + v, 0) / dayScores.length) * 10) / 10 : null,
        nightShiftAvg: nightScores.length ? Math.round((nightScores.reduce((s, v) => s + v, 0) / nightScores.length) * 10) / 10 : null,
        dutyPoints: points,
      }
    })

    guards.sort((a, b) => b.overall - a.overall)

    // Assessor distribution stats — flags officers whose scoring diverges
    const byAssessor = new Map<string, { sum: number; n: number }>()
    for (const a of assessments) {
      const key = a.assessedByName || 'Unknown'
      const cur = byAssessor.get(key) || { sum: 0, n: 0 }
      cur.sum += a.totalScore
      cur.n += 1
      byAssessor.set(key, cur)
    }
    const assessorStats = Array.from(byAssessor.entries()).map(([name, v]) => ({
      name,
      count: v.n,
      avgScore: Math.round((v.sum / v.n) * 10) / 10,
      deviation: 0,
    }))
    assessorStats.sort((a, b) => b.count - a.count)
    const globalAvg = assessments.length ? assessments.reduce((s, a) => s + a.totalScore, 0) / assessments.length : 0
    for (const s of assessorStats) s.deviation = Math.round((s.avgScore - globalAvg) * 10) / 10

    const eligibleGuards = guards.filter((g) => g.eligible)
    const deptAvg = guards.length ? Math.round((guards.reduce((s, g) => s + g.overall, 0) / guards.length) * 10) / 10 : 0

    // Award recommendations (eligible guards only)
    const top = eligibleGuards[0] || null
    const bestDay = eligibleGuards.filter((g) => g.dayShiftAvg !== null).sort((a, b) => (b.dayShiftAvg ?? 0) - (a.dayShiftAvg ?? 0))[0] || null
    const bestNight = eligibleGuards.filter((g) => g.nightShiftAvg !== null).sort((a, b) => (b.nightShiftAvg ?? 0) - (a.nightShiftAvg ?? 0))[0] || null
    const mostPunctual = eligibleGuards.filter((g) => g.attendancePct !== null).sort((a, b) => (b.attendancePct ?? 0) - (a.attendancePct ?? 0))[0] || null
    const mostImproved = eligibleGuards.filter((g) => g.improvement !== null && g.improvement > 0).sort((a, b) => (b.improvement ?? 0) - (a.improvement ?? 0))[0] || null

    const recommendations = {
      OFFICER_OF_MONTH: top ? { guardId: top.guardId, fullName: top.fullName, badgeId: top.badgeId, score: top.overall } : null,
      BEST_DAY_SHIFT: bestDay ? { guardId: bestDay.guardId, fullName: bestDay.fullName, badgeId: bestDay.badgeId, score: bestDay.dayShiftAvg } : null,
      BEST_NIGHT_SHIFT: bestNight ? { guardId: bestNight.guardId, fullName: bestNight.fullName, badgeId: bestNight.badgeId, score: bestNight.nightShiftAvg } : null,
      MOST_PUNCTUAL: mostPunctual ? { guardId: mostPunctual.guardId, fullName: mostPunctual.fullName, badgeId: mostPunctual.badgeId, score: mostPunctual.attendancePct } : null,
      MOST_IMPROVED: mostImproved ? { guardId: mostImproved.guardId, fullName: mostImproved.fullName, badgeId: mostImproved.badgeId, score: mostImproved.improvement } : null,
    }

    return NextResponse.json({
      month,
      prevMonth: prev,
      minAssessments: MIN_MONTHLY_ASSESSMENTS,
      summary: {
        guardsAssessed: guards.length,
        eligibleCount: eligibleGuards.length,
        activeGuards: activeGuardCount,
        coveragePct: activeGuardCount ? Math.round((guards.length / activeGuardCount) * 100) : 0,
        deptAvg,
        totalAssessments: assessments.length,
      },
      guards,
      assessorStats,
      awards,
      recommendations,
      filters: { shifts, dutyPoints },
    })
  } catch (error) {
    console.error('performance monthly GET error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
