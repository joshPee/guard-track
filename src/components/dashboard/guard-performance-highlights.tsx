'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Trophy, Star, ArrowRight } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'

interface TopGuard {
  id: string
  fullName: string
  badgeId: string
  presentCount: number
  lateCount: number
  absentCount: number
  attendanceRate: number
}

export function GuardPerformanceHighlights() {
  const [topGuards, setTopGuards] = useState<TopGuard[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchTopGuards = async () => {
      try {
        // Get last 7 days of attendance data
        const endDate = new Date()
        const startDate = new Date()
        startDate.setDate(startDate.getDate() - 7)

        const res = await fetch(`/api/attendance?startDate=${startDate.toISOString()}&endDate=${endDate.toISOString()}`)
        if (res.ok) {
          const data = await res.json()
          const records = data.records || []

          // Group by guard and calculate stats
          const guardStats = new Map<string, {
            fullName: string
            badgeId: string
            present: number
            late: number
            absent: number
          }>()

          records.forEach((record: any) => {
            const guardId = record.guardId
            if (!guardStats.has(guardId)) {
              guardStats.set(guardId, {
                fullName: record.guard?.fullName || 'Unknown',
                badgeId: record.guard?.badgeId || '',
                present: 0,
                late: 0,
                absent: 0,
              })
            }

            const stats = guardStats.get(guardId)!
            if (record.status === 'PRESENT') stats.present++
            else if (record.status === 'LATE') stats.late++
            else if (record.status === 'ABSENT' || record.status === 'AWOL') stats.absent++
          })

          // Calculate attendance rate and sort
          const guardsWithStats = Array.from(guardStats.entries()).map(([id, stats]) => {
            const total = stats.present + stats.late + stats.absent
            const attendanceRate = total > 0 ? ((stats.present + stats.late) / total) * 100 : 0
            return {
              id,
              ...stats,
              presentCount: stats.present,
              lateCount: stats.late,
              absentCount: stats.absent,
              attendanceRate: Math.round(attendanceRate),
            }
          })

          // Sort by attendance rate and get top 3
          const top = guardsWithStats
            .filter((g) => g.presentCount + g.lateCount + g.absentCount >= 3) // At least 3 records
            .sort((a, b) => b.attendanceRate - a.attendanceRate)
            .slice(0, 3)

          setTopGuards(top)
        }
      } catch (error) {
        console.error('Error fetching top guards:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchTopGuards()
  }, [])

  if (loading) {
    return (
      <Card className="border-slate-200/50 dark:border-slate-700/50 shadow-lg font-ibm-plex-sans backdrop-blur-sm bg-white/80 dark:bg-slate-900/80">
        <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
          <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
            <Trophy className="h-4 w-4 text-amber-600" />
            Top Performers This Week
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        </CardContent>
      </Card>
    )
  }

  if (topGuards.length === 0) return null

  return (
    <Card className="border-slate-200 dark:border-slate-800 shadow-sm font-ibm-plex-sans">
      <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
        <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
          <Trophy className="h-4 w-4 text-amber-600" />
          Top Performers This Week
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-4">
        <div className="space-y-3">
          {topGuards.map((guard, index) => (
            <div key={guard.id} className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50">
              <div className="flex items-center gap-3">
                <div className={`flex items-center justify-center w-8 h-8 rounded-full font-bold text-sm ${
                  index === 0 ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300' :
                  index === 1 ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300' :
                  'bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300'
                }`}>
                  {index + 1}
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{guard.fullName}</p>
                  <p className="text-xs text-slate-500">{guard.badgeId}</p>
                </div>
              </div>
              <div className="text-right">
                <div className="flex items-center gap-1">
                  <Star className="h-3 w-3 text-amber-500" />
                  <span className="text-sm font-bold text-amber-600 dark:text-amber-400">{guard.attendanceRate}%</span>
                </div>
                <p className="text-xs text-slate-500">
                  {guard.presentCount} present, {guard.lateCount} late
                </p>
              </div>
            </div>
          ))}
        </div>
        <Link
          href="/guards"
          className="mt-4 flex items-center justify-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
        >
          View All Guards
          <ArrowRight className="h-3 w-3" />
        </Link>
      </CardContent>
    </Card>
  )
}
