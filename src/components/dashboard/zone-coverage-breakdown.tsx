'use client'

import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { MapPin, BarChart3 } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'

interface ZoneCoverage {
  zoneName: string
  totalPoints: number
  coveredPoints: number
  coveragePercent: number
}

export function ZoneCoverageBreakdown() {
  const [zones, setZones] = useState<ZoneCoverage[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchZoneCoverage = async () => {
      try {
        // Fetch duty points and assignments
        const today = new Date().toISOString().split('T')[0]

        const [dutyPointsRes, assignmentsRes, attendanceRes] = await Promise.all([
          fetch('/api/duty-points'),
          fetch(`/api/daily-assignments?date=${today}`),
          fetch(`/api/attendance?date=${today}`),
        ])

        const dutyPoints = dutyPointsRes.ok ? await dutyPointsRes.json() : []
        const assignments = assignmentsRes.ok ? await assignmentsRes.json() : []
        const attendance = attendanceRes.ok ? await attendanceRes.json() : { records: [] }

        // Group by zone
        const zoneMap = new Map<string, { total: number; covered: number }>()

        dutyPoints.forEach((dp: any) => {
          const zoneName = dp.zone?.name || 'Unassigned'
          if (!zoneMap.has(zoneName)) {
            zoneMap.set(zoneName, { total: 0, covered: 0 })
          }
          zoneMap.get(zoneName)!.total++
        })

        // Check coverage from assignments and attendance
        const coveredDutyPointIds = new Set([
          ...assignments.map((a: any) => a.dutyPointId),
          ...attendance.records
            .filter((r: any) => r.status === 'PRESENT' || r.status === 'LATE')
            .map((r: any) => r.dutyPointId),
        ])

        dutyPoints.forEach((dp: any) => {
          const zoneName = dp.zone?.name || 'Unassigned'
          if (coveredDutyPointIds.has(dp.id)) {
            zoneMap.get(zoneName)!.covered++
          }
        })

        // Convert to array and sort
        const zoneCoverage = Array.from(zoneMap.entries())
          .map(([zoneName, data]) => ({
            zoneName,
            totalPoints: data.total,
            coveredPoints: data.covered,
            coveragePercent: data.total > 0 ? Math.round((data.covered / data.total) * 100) : 0,
          }))
          .sort((a, b) => b.coveragePercent - a.coveragePercent)

        setZones(zoneCoverage)
      } catch (error) {
        console.error('Error fetching zone coverage:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchZoneCoverage()
  }, [])

  if (loading) {
    return (
      <Card className="border-slate-200/50 dark:border-slate-700/50 shadow-lg font-ibm-plex-sans backdrop-blur-sm bg-white/80 dark:bg-slate-900/80">
        <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
          <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
            <BarChart3 className="h-4 w-4 text-teal-600" />
            Zone Coverage Breakdown
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-1">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-2 w-full" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    )
  }

  if (zones.length === 0) return null

  return (
    <Card className="border-slate-200 dark:border-slate-800 shadow-sm font-ibm-plex-sans">
      <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
        <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
          <BarChart3 className="h-4 w-4 text-teal-600" />
          Zone Coverage Breakdown
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-4">
        <div className="space-y-3">
          {zones.map((zone) => (
            <div key={zone.zoneName} className="space-y-1">
              <div className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <MapPin className="h-3.5 w-3.5 text-slate-400" />
                  <span className="font-medium text-slate-900 dark:text-white">{zone.zoneName}</span>
                </div>
                <span className="text-xs text-slate-500">
                  {zone.coveredPoints}/{zone.totalPoints} ({zone.coveragePercent}%)
                </span>
              </div>
              <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-2 overflow-hidden">
                <div
                  className={`h-2 rounded-full transition-all duration-500 ${
                    zone.coveragePercent >= 80 ? 'bg-emerald-500' :
                    zone.coveragePercent >= 50 ? 'bg-amber-500' :
                    'bg-rose-500'
                  }`}
                  style={{ width: `${zone.coveragePercent}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
