'use client'

import { useEffect, useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { FileText, TrendingUp, TrendingDown, Minus } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'

interface DailyBriefingData {
  present: number
  late: number
  absent: number
  notSignedIn: number
  total: number
  coveragePercent: number
  attendanceRate: number
  onLeaveCount: number
  pendingLeaveCount: number
}

export function DailyBriefing() {
  const [data, setData] = useState<DailyBriefingData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchBriefing = async () => {
      try {
        // Fetch dashboard stats
        const res = await fetch('/api/dashboard/stats')
        if (res.ok) {
          const stats = await res.json()

          // Fetch leave data
          const leaveRes = await fetch('/api/leave?status=PENDING')
          const leaveData = leaveRes.ok ? await leaveRes.json() : null

          const onLeaveCount = stats.onLeaveToday?.length || 0
          const pendingLeaveCount = leaveData?.requests?.filter((r: any) => r.status === 'PENDING').length || 0

          const attendanceRate = stats.total > 0
            ? Math.round(((stats.present + stats.late) / stats.total) * 100)
            : 0

          const coveragePercent = stats.totalDutyPoints > 0
            ? Math.round((stats.coveredDutyPoints / stats.totalDutyPoints) * 100)
            : 0

          setData({
            present: stats.present,
            late: stats.late,
            absent: stats.absent,
            notSignedIn: stats.notSignedIn,
            total: stats.total,
            coveragePercent,
            attendanceRate,
            onLeaveCount,
            pendingLeaveCount,
          })
        }
      } catch (error) {
        console.error('Error fetching briefing:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchBriefing()
  }, [])

  if (loading) {
    return (
      <Card className="border-slate-200/50 dark:border-slate-700/50 shadow-lg font-ibm-plex-sans backdrop-blur-sm bg-white/80 dark:bg-slate-900/80">
        <CardContent className="p-4">
          <div className="flex items-start gap-3">
            <Skeleton className="h-10 w-10 rounded-lg" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-full" />
            </div>
          </div>
        </CardContent>
      </Card>
    )
  }

  if (!data) return null

  const generateBriefing = () => {
    const parts: string[] = []

    // Attendance summary
    parts.push(`Today: ${data.present}/${data.total} guards present`)

    if (data.late > 0) {
      parts.push(`${data.late} late`)
    }

    if (data.absent > 0) {
      parts.push(`${data.absent} absent`)
    }

    if (data.notSignedIn > 0) {
      parts.push(`${data.notSignedIn} not signed in`)
    }

    // Coverage
    parts.push(`Coverage at ${data.coveragePercent}%`)

    // Leave
    if (data.onLeaveCount > 0) {
      parts.push(`${data.onLeaveCount} on leave`)
    }

    if (data.pendingLeaveCount > 0) {
      parts.push(`${data.pendingLeaveCount} pending leave requests`)
    }

    // Overall status
    if (data.attendanceRate >= 90) {
      parts.push('Excellent attendance')
    } else if (data.attendanceRate >= 75) {
      parts.push('Good attendance')
    } else if (data.attendanceRate >= 60) {
      parts.push('Fair attendance')
    } else {
      parts.push('Needs attention')
    }

    return parts.join(' • ')
  }

  const getStatusIcon = () => {
    if (data.attendanceRate >= 90) return <TrendingUp className="h-4 w-4 text-emerald-600" />
    if (data.attendanceRate >= 75) return <Minus className="h-4 w-4 text-blue-600" />
    return <TrendingDown className="h-4 w-4 text-rose-600" />
  }

  return (
    <Card className="border-slate-200 dark:border-slate-800 shadow-sm font-ibm-plex-sans bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-900 dark:to-slate-800">
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-white dark:bg-slate-800 shadow-sm">
            <FileText className="h-4 w-4 text-slate-600 dark:text-slate-400" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-1">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Daily Briefing</h3>
              {getStatusIcon()}
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {generateBriefing()}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
