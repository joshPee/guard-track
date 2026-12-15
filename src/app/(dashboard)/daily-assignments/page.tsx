'use client'

import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PageHeader } from '@/components/ui/page-header'
import { Breadcrumb } from '@/components/ui/breadcrumb'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { Calendar, MapPin, Download, Save, Users, Search } from 'lucide-react'
import { toast } from '@/components/ui/toast'
import { NumberTicker } from '@/components/magicui/number-ticker'
import { Skeleton } from '@/components/ui/skeleton'

interface Guard {
  id: string
  fullName: string
  badgeId: string
  defaultDutyPoint?: { id: string; name: string } | null
}

interface DutyPoint {
  id: string
  name: string
}

interface Shift {
  id: string
  name: string
  startTime: string
  endTime: string
}

interface Assignment {
  id: string
  guardId: string
  dutyPointId: string
  shiftId: string
  date: string
  guard: Guard
  dutyPoint: DutyPoint
}

export default function DailyAssignmentsPage() {
  const { data: session } = useSession()
  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [shift, setShift] = useState('day-shift')
  const [guards, setGuards] = useState<Guard[]>([])
  const [dutyPoints, setDutyPoints] = useState<DutyPoint[]>([])
  const [shifts, setShifts] = useState<Shift[]>([])
  const [assignments, setAssignments] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [guardSearch, setGuardSearch] = useState('')

  const isSupervisor = session?.user?.role === 'SUPERVISOR'

  useEffect(() => {
    fetchGuards()
    fetchDutyPoints()
    fetchShifts()
  }, [])

  useEffect(() => {
    if (guards.length > 0 && dutyPoints.length > 0) {
      loadAssignments()
    }
  }, [guards.length, dutyPoints.length, date, shift])

  const fetchGuards = async () => {
    try {
      const res = await fetch('/api/guards')
      if (res.ok) {
        const data = await res.json()
        setGuards(data)
      }
    } catch (e) { console.error(e) }
  }

  const fetchDutyPoints = async () => {
    try {
      const res = await fetch('/api/duty-points')
      if (res.ok) {
        const data = await res.json()
        setDutyPoints(data)
      }
    } catch (e) { console.error(e) }
  }

  const fetchShifts = async () => {
    try {
      const res = await fetch('/api/shifts')
      if (res.ok) {
        const data: Shift[] = await res.json()
        setShifts(data)
        if (data.length > 0 && !data.some((s) => s.id === shift)) {
          setShift(data[0].id)
        }
      }
    } catch (e) { console.error(e) }
  }

  const loadAssignments = async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/daily-assignments?date=${date}&shiftId=${shift}`)
      if (res.ok) {
        const data: Assignment[] = await res.json()
        const assignmentMap: Record<string, string> = {}
        data.forEach(a => {
          assignmentMap[a.guardId] = a.dutyPointId
        })
        setAssignments(assignmentMap)
      }
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  const updateAssignment = (guardId: string, dutyPointId: string) => {
    setAssignments(prev => ({
      ...prev,
      [guardId]: dutyPointId
    }))
  }

  const saveAssignments = async () => {
    setSaving(true)
    try {
      const promises = guards.map(guard => {
        const dutyPointId = assignments[guard.id] || guard.defaultDutyPoint?.id || dutyPoints[0]?.id
        return fetch('/api/daily-assignments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            guardId: guard.id,
            dutyPointId,
            shiftId: shift,
            date,
          }),
        })
      })

      await Promise.all(promises)
      toast.success('Daily duty assignments saved successfully')
    } catch (e) {
      toast.error('Error saving assignments')
    } finally {
      setSaving(false)
    }
  }

  const activeShift = shifts.find((s) => s.id === shift)
  const shiftLabel = activeShift
    ? `${activeShift.name} (${activeShift.startTime} – ${activeShift.endTime})`
    : shift === 'day-shift' ? 'Day Shift (05:30 – 17:30)' : 'Night Shift (17:30 – 05:30)'

  const exportAssignments = () => {
    const headers = ['Guard Name', 'Badge ID', 'Duty Point', 'Shift', 'Date']
    const rows = guards.map(guard => {
      const dutyPointId = assignments[guard.id] || guard.defaultDutyPoint?.id || dutyPoints[0]?.id
      const dutyPoint = dutyPoints.find(dp => dp.id === dutyPointId)
      return [
        `"${guard.fullName}"`,
        `"${guard.badgeId}"`,
        `"${dutyPoint?.name || 'Unassigned'}"`,
        `"${shiftLabel}"`,
        date,
      ]
    })

    const csvContent = [
      `PCC Security Department - Daily Duty Point Assignments`,
      `Date: ${date}, Shift: ${shiftLabel}`,
      `Total Guards: ${guards.length}`,
      '',
      headers.join(','),
      ...rows.map(row => row.join(','))
    ].join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `daily-assignments-${date}-${shift}.csv`
    link.click()
    URL.revokeObjectURL(url)
    toast.success('Assignments exported to CSV')
  }

  const offDutyCount = Object.values(assignments).filter((dpId) => {
    const dp = dutyPoints.find((p) => p.id === dpId)
    return dpId === 'off-duty' || dp?.name.toLowerCase().includes('off duty')
  }).length

  const dutyPointIdFor = (guard: Guard) =>
    assignments[guard.id] || guard.defaultDutyPoint?.id || dutyPoints[0]?.id

  const filteredGuards = guardSearch.trim() === ''
    ? guards
    : guards.filter((g) =>
        g.fullName.toLowerCase().includes(guardSearch.toLowerCase()) ||
        g.badgeId.toLowerCase().includes(guardSearch.toLowerCase())
      )

  return (
    <div className="space-y-4 pb-8 font-ibm-plex-sans">
      <Breadcrumb
        items={[
          { label: 'Main Menu' },
          { label: 'Duty Roster' },
        ]}
        backHref="/dashboard"
        backLabel="Dashboard"
      />

      <PageHeader
        icon={MapPin}
        title="Duty Roster"
        description="Assign duty points to guards for each shift"
        color="blue"
        stats={[
          { label: 'Total Guards', value: <NumberTicker value={guards.length} /> },
          { label: 'Assigned', value: <NumberTicker value={Object.keys(assignments).length} /> },
          { label: 'Off Duty', value: <NumberTicker value={offDutyCount} /> },
          { label: 'Shift', value: activeShift?.name || (shift === 'day-shift' ? 'Day' : 'Night') },
        ]}
        actions={
          <Link
            href="/schedule"
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold shadow-sm transition-all"
          >
            <Calendar className="h-3.5 w-3.5" />
            Schedule Planner
          </Link>
        }
      />

      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm hover:shadow-md transition-shadow duration-300">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-end justify-between gap-3">
            <div className="grid grid-cols-2 sm:flex gap-2 sm:gap-3 flex-1">
              <div className="flex-1">
                <Label htmlFor="date" className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 block">
                  Date
                </Label>
                <Input
                  id="date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="h-10 text-sm font-medium"
                />
              </div>

              <div className="flex-1">
                <Label htmlFor="shift" className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 block">
                  Shift
                </Label>
                <Select value={shift} onValueChange={setShift}>
                  <SelectTrigger id="shift" className="h-10 text-sm font-medium">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {shifts.length > 0 ? (
                      shifts.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name} ({s.startTime} – {s.endTime})
                        </SelectItem>
                      ))
                    ) : (
                      <>
                        <SelectItem value="day-shift">Day (05:30 – 17:30)</SelectItem>
                        <SelectItem value="night-shift">Night (17:30 – 05:30)</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex gap-2">
              {isSupervisor && (
                <>
                  <Button
                    onClick={saveAssignments}
                    disabled={saving}
                    className="bg-emerald-600 hover:bg-emerald-700"
                  >
                    <Save className="h-4 w-4 mr-2" />
                    {saving ? 'Saving...' : 'Save'}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={exportAssignments}
                  >
                    <Download className="h-4 w-4 mr-2" />
                    Export CSV
                  </Button>
                </>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm hover:shadow-md transition-shadow duration-300">
        <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <CardTitle className="text-base">
              <Users className="h-4 w-4 mr-2 inline" />
              Guard Assignments - {shiftLabel}
            </CardTitle>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <Input
                value={guardSearch}
                onChange={(e) => setGuardSearch(e.target.value)}
                placeholder="Search guard or badge..."
                className="pl-8 h-8 text-xs bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-4 p-3 border border-slate-200 dark:border-slate-700 rounded-lg">
                  <Skeleton className="h-4 flex-1" />
                  <Skeleton className="h-9 w-56" />
                </div>
              ))}
            </div>
          ) : filteredGuards.length === 0 ? (
            <div className="py-10 text-center">
              <Users className="h-8 w-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="text-sm text-slate-500">
                {guards.length === 0 ? 'No guards available' : 'No guards match your search'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredGuards.map(guard => {
                const assignedDutyPointId = dutyPointIdFor(guard)
                const assignedDp = dutyPoints.find(dp => dp.id === assignedDutyPointId)
                const isOffDuty = assignedDutyPointId === 'off-duty' || assignedDp?.name.toLowerCase().includes('off duty')

                return (
                  <div key={guard.id} className={`flex items-center gap-4 p-3 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors ${isOffDuty ? 'opacity-60 bg-slate-50/60 dark:bg-slate-800/30' : 'hover:border-slate-300 dark:hover:border-slate-600'}`}>
                    <div className="flex-1">
                      <div className="font-semibold text-sm flex items-center gap-2">
                        {guard.fullName}
                        {isOffDuty && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            Off Duty
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">{guard.badgeId}</div>
                    </div>
                    {isSupervisor ? (
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant={isOffDuty ? 'secondary' : 'outline'}
                          size="sm"
                          onClick={() => updateAssignment(guard.id, isOffDuty ? (guard.defaultDutyPoint?.id || dutyPoints[0]?.id || '') : 'off-duty')}
                          className={`h-9 text-xs px-2.5 font-semibold ${
                            isOffDuty
                              ? 'bg-slate-800 text-white hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                          }`}
                          title="Toggle Off Duty"
                        >
                          {isOffDuty ? '✓ Off Duty' : 'Mark Off Duty'}
                        </Button>
                        <div className="w-56">
                          <Select
                            value={assignedDutyPointId}
                            onValueChange={(value) => updateAssignment(guard.id, value)}
                          >
                            <SelectTrigger className="h-9 text-sm">
                              <SelectValue placeholder="Select duty point" />
                            </SelectTrigger>
                            <SelectContent>
                              {dutyPoints.map(dp => (
                                <SelectItem key={dp.id} value={dp.id}>
                                  {dp.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    ) : (
                      <div className="text-sm text-slate-600 dark:text-slate-400">
                        {isOffDuty ? (
                          <span className="font-semibold text-slate-500">Off Duty</span>
                        ) : (
                          assignedDp?.name || 'Unassigned'
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
