'use client'

import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PageHeader } from '@/components/ui/page-header'
import { Breadcrumb } from '@/components/ui/breadcrumb'
import { Skeleton } from '@/components/ui/skeleton'
import { NumberTicker } from '@/components/magicui/number-ticker'
import { Calendar, ChevronLeft, ChevronRight, Users, Search, CalendarDays } from 'lucide-react'
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, isSameMonth, addMonths, subMonths } from 'date-fns'

interface Guard {
  id: string
  fullName: string
  badgeId: string
}

interface AttendanceRecord {
  guardId: string
  guardName: string
  shiftDate: string
  status: string
}

const STATUS_COLORS: Record<string, string> = {
  PRESENT: 'bg-emerald-500',
  LATE: 'bg-amber-500',
  ABSENT: 'bg-rose-500',
  OFF: 'bg-slate-400',
  LEAVE: 'bg-blue-500',
  EXCUSED: 'bg-purple-500',
}

const STATUS_TEXT_COLORS: Record<string, string> = {
  PRESENT: 'text-emerald-400',
  LATE: 'text-amber-400',
  ABSENT: 'text-rose-400',
  OFF: 'text-slate-400',
  LEAVE: 'text-blue-400',
  EXCUSED: 'text-purple-400',
}

const STATUS_LABELS: Record<string, string> = {
  PRESENT: 'Present',
  LATE: 'Late',
  ABSENT: 'Absent',
  OFF: 'Off',
  LEAVE: 'Leave',
  EXCUSED: 'Excused',
}

export default function AttendanceHeatmapPage() {
  const [guards, setGuards] = useState<Guard[]>([])
  const [selectedGuardId, setSelectedGuardId] = useState<string>('all')
  const [attendanceData, setAttendanceData] = useState<AttendanceRecord[]>([])
  const [currentMonth, setCurrentMonth] = useState(new Date())
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    fetchGuards()
  }, [])

  useEffect(() => {
    fetchAttendanceData()
  }, [selectedGuardId, currentMonth])

  const fetchGuards = async () => {
    try {
      const res = await fetch('/api/guards')
      if (res.ok) {
        const data = await res.json()
        setGuards(data)
      }
    } catch (e) {
      console.error(e)
    }
  }

  const fetchAttendanceData = async () => {
    setLoading(true)
    try {
      const monthStr = format(currentMonth, 'yyyy-MM')
      const params = new URLSearchParams({ month: monthStr })

      if (selectedGuardId !== 'all') {
        params.append('guardId', selectedGuardId)
      }

      const res = await fetch(`/api/reports/monthly?${params.toString()}`)
      if (res.ok) {
        const data = await res.json()
        const records: AttendanceRecord[] = []
        if (data.guards) {
          data.guards.forEach((guardData: any) => {
            Object.entries(guardData.days).forEach(([dateStr, dayData]: [string, any]) => {
              records.push({
                guardId: guardData.guard.id,
                guardName: guardData.guard.fullName,
                shiftDate: dateStr,
                status: dayData.status,
              })
            })
          })
        }
        setAttendanceData(records)
      }
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  const monthStart = startOfMonth(currentMonth)
  const monthEnd = endOfMonth(currentMonth)
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd })
  // Leading blank cells so day 1 lands under the correct weekday column
  const leadingBlanks = monthStart.getDay()

  const getAttendanceForDay = (date: Date) => {
    const dateStr = format(date, 'yyyy-MM-dd')
    return attendanceData.filter(r => r.shiftDate === dateStr)
  }

  const getDayColor = (date: Date) => {
    const records = getAttendanceForDay(date)
    if (records.length === 0) return 'bg-slate-100 dark:bg-slate-800'

    if (selectedGuardId !== 'all') {
      const record = records[0]
      return STATUS_COLORS[record.status] || 'bg-slate-100 dark:bg-slate-800'
    }

    // For all guards, calculate average
    const presentCount = records.filter(r => r.status === 'PRESENT').length
    const lateCount = records.filter(r => r.status === 'LATE').length
    const absentCount = records.filter(r => r.status === 'ABSENT').length
    const total = records.length

    if (absentCount / total > 0.5) return 'bg-rose-500'
    if (lateCount / total > 0.3) return 'bg-amber-500'
    if (presentCount / total > 0.8) return 'bg-emerald-500'
    return 'bg-slate-300 dark:bg-slate-700'
  }

  const navigateMonth = (direction: 'prev' | 'next') => {
    setCurrentMonth(prev => direction === 'prev' ? subMonths(prev, 1) : addMonths(prev, 1))
  }

  const selectedGuard = guards.find(g => g.id === selectedGuardId)

  // Monthly rollup stats for the selected scope
  const monthStats = attendanceData.reduce(
    (acc, r) => {
      if (r.status === 'PRESENT') acc.present++
      else if (r.status === 'LATE') acc.late++
      else if (r.status === 'ABSENT') acc.absent++
      else acc.other++
      return acc
    },
    { present: 0, late: 0, absent: 0, other: 0 }
  )
  const scheduled = monthStats.present + monthStats.late + monthStats.absent
  const attendanceRate = scheduled > 0
    ? Math.round(((monthStats.present + monthStats.late) / scheduled) * 100)
    : null

  return (
    <div className="space-y-4 sm:space-y-6 font-ibm-plex-sans">
      <Breadcrumb
        items={[
          { label: 'Administration & Insights' },
          { label: 'Attendance Heatmap' },
        ]}
        backHref="/dashboard"
        backLabel="Dashboard"
      />

      <PageHeader
        icon={CalendarDays}
        title="Attendance Heatmap"
        description="Visual attendance patterns across the month"
        color="blue"
      />

      {/* Filters */}
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm hover:shadow-md transition-shadow duration-300">
        <CardContent className="pt-4">
          <div className="flex flex-col sm:flex-row gap-4 items-end">
            <div className="flex-1 w-full">
              <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 block">
                Guard
              </Label>
              <Select value={selectedGuardId} onValueChange={setSelectedGuardId}>
                <SelectTrigger className="h-10">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Guards</SelectItem>
                  {guards.map(guard => (
                    <SelectItem key={guard.id} value={guard.id}>
                      {guard.fullName} ({guard.badgeId})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                onClick={() => navigateMonth('prev')}
                className="h-10 w-10"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="w-40 text-center">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {format(currentMonth, 'MMMM yyyy')}
                </p>
              </div>
              <Button
                variant="outline"
                size="icon"
                onClick={() => navigateMonth('next')}
                className="h-10 w-10"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentMonth(new Date())}
                className={`h-10 text-xs font-semibold ${isSameMonth(new Date(), currentMonth) ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800' : ''}`}
              >
                Today
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Monthly stats strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Present', value: monthStats.present, cls: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Late', value: monthStats.late, cls: 'text-amber-600 dark:text-amber-400' },
          { label: 'Absent', value: monthStats.absent, cls: 'text-rose-600 dark:text-rose-400' },
          {
            label: 'Attendance Rate',
            value: attendanceRate === null ? '—' : `${attendanceRate}%`,
            cls: 'text-blue-600 dark:text-blue-400',
          },
        ].map((s) => (
          <Card key={s.label} className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-300">
            <CardContent className="p-3.5 text-center">
              <p className={`text-xl font-bold ${s.cls}`}>{typeof s.value === 'number' ? <NumberTicker value={s.value} /> : s.value}</p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mt-0.5">{s.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Legend */}
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm">
        <CardContent className="pt-4">
          <div className="flex flex-wrap gap-4 items-center">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Legend:</span>
            <span className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
              <span className="w-4 h-4 rounded ring-2 ring-blue-500 inline-block" /> Today
            </span>
            {Object.entries(STATUS_LABELS).map(([status, label]) => (
              <div key={status} className="flex items-center gap-2">
                <div className={`w-4 h-4 rounded ${STATUS_COLORS[status]}`} />
                <span className="text-xs text-slate-600 dark:text-slate-400">{label}</span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Calendar Heatmap */}
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm hover:shadow-md transition-shadow duration-300">
        <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
          <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
            <Calendar className="h-4 w-4 text-blue-600" />
            {selectedGuardId === 'all' ? 'All Guards' : selectedGuard?.fullName} - {format(currentMonth, 'MMMM yyyy')}
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          {loading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: 7 }).map((_, i) => (
                  <Skeleton key={i} className="h-8" />
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: 35 }).map((_, i) => (
                  <Skeleton key={i} className="aspect-square rounded-lg" />
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Day headers */}
              <div className="grid grid-cols-7 gap-1">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                  <div key={day} className="text-center text-xs font-semibold text-slate-500 py-2">
                    {day}
                  </div>
                ))}
              </div>

              {/* Calendar grid */}
              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: leadingBlanks }).map((_, i) => (
                  <div key={`blank-${i}`} className="aspect-square" />
                ))}
                {daysInMonth.map(day => {
                  const records = getAttendanceForDay(day)
                  const bgColor = getDayColor(day)
                  const isToday = isSameDay(day, new Date())
                  const hasRecords = records.length > 0

                  return (
                    <div
                      key={day.toISOString()}
                      className={`aspect-square rounded-lg cursor-pointer hover:ring-2 hover:ring-blue-500 transition-all relative group ${isToday ? 'ring-2 ring-blue-500' : ''}`}
                      onClick={() => {
                        // Could show a modal with day details
                      }}
                    >
                      <div className={`w-full h-full rounded-lg ${bgColor} flex flex-col items-center justify-center p-1 ${isToday ? 'ring-2 ring-inset ring-blue-400' : ''}`}>
                        <span className={`text-xs font-semibold ${hasRecords ? 'text-white' : 'text-slate-400 dark:text-slate-500'}`}>
                          {format(day, 'd')}
                        </span>
                        {hasRecords && (
                          <span className="text-[10px] text-white/80">
                            {records.length}
                          </span>
                        )}
                      </div>

                      {/* Tooltip */}
                      {records.length > 0 && (
                        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 max-h-48 overflow-y-auto px-3 py-2 bg-slate-900/95 backdrop-blur-sm text-white text-xs rounded-lg shadow-xl opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50">
                          <div className="font-semibold mb-2 border-b border-slate-700 pb-1">{format(day, 'MMM d, yyyy')}</div>
                          {selectedGuardId === 'all' ? (
                            <div className="space-y-1">
                              {records.map(r => (
                                <div key={r.guardId} className="flex items-center justify-between">
                                  <span className="text-slate-300 truncate pr-2">{r.guardName}</span>
                                  <span className={`font-medium ${STATUS_TEXT_COLORS[r.status] || 'text-slate-400'}`}>
                                    {STATUS_LABELS[r.status] || r.status}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="flex items-center justify-between">
                              <span className="text-slate-300">Status:</span>
                              <span className={`font-medium ${STATUS_TEXT_COLORS[records[0].status] || 'text-slate-400'}`}>
                                {STATUS_LABELS[records[0].status] || records[0].status}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
