'use client'

import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Flame, Award } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'

interface GuardStreak {
  id: string
  fullName: string
  badgeId: string
  currentStreak: number
  longestStreak: number
}

export function GuardAttendanceStreaks() {
  const [streaks, setStreaks] = useState<GuardStreak[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchStreaks = async () => {
      try {
        // Get last 30 days of attendance data
        const endDate = new Date()
        const startDate = new Date()
        startDate.setDate(startDate.getDate() - 30)

        const res = await fetch(`/api/attendance?startDate=${startDate.toISOString()}&endDate=${endDate.toISOString()}`)
        if (res.ok) {
          const data = await res.json()
          const records = data.records || []

          // Group by guard and calculate streaks
          const guardRecords = new Map<string, {
            fullName: string
            badgeId: string
            dates: Map<string, string> // date -> status
          }>()

          records.forEach((record: any) => {
            const guardId = record.guardId
            const date = new Date(record.shiftDate).toISOString().split('T')[0]

            if (!guardRecords.has(guardId)) {
              guardRecords.set(guardId, {
                fullName: record.guard?.fullName || 'Unknown',
                badgeId: record.guard?.badgeId || '',
                dates: new Map(),
              })
            }

            guardRecords.get(guardId)!.dates.set(date, record.status)
          })

          // Calculate streaks for each guard
          const guardStreaks = Array.from(guardRecords.entries()).map(([id, guard]) => {
            const dates = Array.from(guard.dates.keys()).sort().reverse()

            let currentStreak = 0
            let longestStreak = 0
            let tempStreak = 0

            // Calculate longest streak
            for (const date of dates) {
              const status = guard.dates.get(date)
              if (status === 'PRESENT' || status === 'LATE') {
                tempStreak++
                longestStreak = Math.max(longestStreak, tempStreak)
              } else {
                tempStreak = 0
              }
            }

            // Calculate current streak (from today backwards)
            const today = new Date().toISOString().split('T')[0]
            const checkDate = new Date()

            while (true) {
              const dateStr = checkDate.toISOString().split('T')[0]
              const status = guard.dates.get(dateStr)

              if (status === 'PRESENT' || status === 'LATE') {
                currentStreak++
                checkDate.setDate(checkDate.getDate() - 1)
              } else if (status === 'ABSENT' || status === 'AWOL' || !status) {
                break
              } else {
                checkDate.setDate(checkDate.getDate() - 1)
              }

              // Safety check to prevent infinite loop
              if (checkDate < startDate) break
            }

            return {
              id,
              fullName: guard.fullName,
              badgeId: guard.badgeId,
              currentStreak,
              longestStreak,
            }
          })

          // Filter guards with streaks and sort
          const guardsWithStreaks = guardStreaks
            .filter((g) => g.currentStreak > 0 || g.longestStreak > 0)
            .sort((a, b) => b.currentStreak - a.currentStreak || b.longestStreak - a.longestStreak)
            .slice(0, 5)

          setStreaks(guardsWithStreaks)
        }
      } catch (error) {
        console.error('Error fetching streaks:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchStreaks()
  }, [])

  if (loading) {
    return (
      <Card className="border-slate-200/50 dark:border-slate-700/50 shadow-lg font-ibm-plex-sans backdrop-blur-sm bg-white/80 dark:bg-slate-900/80">
        <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
          <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
            <Flame className="h-4 w-4 text-orange-600" />
            Attendance Streaks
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

  if (streaks.length === 0) return null

  return (
    <Card className="border-slate-200 dark:border-slate-800 shadow-sm font-ibm-plex-sans">
      <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
        <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
          <Flame className="h-4 w-4 text-orange-600" />
          Attendance Streaks
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-4">
        <div className="space-y-3">
          {streaks.map((guard) => (
            <div key={guard.id} className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-orange-100 dark:bg-orange-900/50 text-orange-600 dark:text-orange-400">
                  <Flame className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{guard.fullName}</p>
                  <p className="text-xs text-slate-500">{guard.badgeId}</p>
                </div>
              </div>
              <div className="text-right">
                <div className="flex items-center gap-1">
                  <Award className="h-3 w-3 text-amber-500" />
                  <span className="text-sm font-bold text-orange-600 dark:text-orange-400">{guard.currentStreak}d</span>
                </div>
                <p className="text-xs text-slate-500">Best: {guard.longestStreak}d</p>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
