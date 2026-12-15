'use client'

import { useEffect, useState, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { PageHeader } from '@/components/ui/page-header'
import { Breadcrumb } from '@/components/ui/breadcrumb'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { Calendar, ChevronLeft, ChevronRight, Users, MapPin, Plus, X, AlertCircle, Loader2, ClipboardList } from 'lucide-react'
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameMonth, addMonths, subMonths, startOfWeek, endOfWeek } from 'date-fns'
import { toast } from '@/components/ui/toast'
import { NumberTicker } from '@/components/magicui/number-ticker'

interface Guard {
  id: string
  fullName: string
  badgeId: string
  defaultDutyPoint: { id: string; name: string } | null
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

interface ScheduleAssignment {
  id?: string
  guardId: string
  guardName: string
  dutyPointId: string
  dutyPointName: string
  date: string
  shiftId: string
}

export default function ScheduleCalendarPage() {
  const { data: session } = useSession()
  const isSupervisor = session?.user?.role === 'SUPERVISOR'

  const [guards, setGuards] = useState<Guard[]>([])
  const [dutyPoints, setDutyPoints] = useState<DutyPoint[]>([])
  const [shifts, setShifts] = useState<Shift[]>([])
  const [currentMonth, setCurrentMonth] = useState(new Date())
  const [assignments, setAssignments] = useState<ScheduleAssignment[]>([])
  const [loadingAssignments, setLoadingAssignments] = useState(false)
  const [savingAssignment, setSavingAssignment] = useState(false)
  const [selectedDate, setSelectedDate] = useState<Date | null>(null)
  const [showAssignmentDialog, setShowAssignmentDialog] = useState(false)
  const [selectedGuardId, setSelectedGuardId] = useState('')
  const [selectedDutyPointId, setSelectedDutyPointId] = useState('')
  const [selectedShiftId, setSelectedShiftId] = useState('')

  useEffect(() => {
    fetchGuards()
    fetchDutyPoints()
    fetchShifts()
  }, [])

  const fetchGuards = async () => {
    try {
      const res = await fetch('/api/guards')
      if (res.ok) setGuards(await res.json())
    } catch (e) {
      console.error(e)
    }
  }

  const fetchDutyPoints = async () => {
    try {
      const res = await fetch('/api/duty-points')
      if (res.ok) setDutyPoints(await res.json())
    } catch (e) {
      console.error(e)
    }
  }

  const fetchShifts = async () => {
    try {
      const res = await fetch('/api/shifts')
      if (res.ok) {
        const data: Shift[] = await res.json()
        setShifts(data)
        if (data.length > 0) setSelectedShiftId((prev) => prev || data[0].id)
      }
    } catch (e) {
      console.error(e)
    }
  }

  const monthStart = startOfMonth(currentMonth)
  const monthEnd = endOfMonth(currentMonth)
  const calendarStart = startOfWeek(monthStart)
  const calendarEnd = endOfWeek(monthEnd)
  const daysInMonth = eachDayOfInterval({ start: calendarStart, end: calendarEnd })

  const loadMonthAssignments = useCallback(async () => {
    setLoadingAssignments(true)
    try {
      const res = await fetch('/api/daily-assignments')
      if (res.ok) {
        const data = await res.json()
        const monthPrefix = format(currentMonth, 'yyyy-MM')
        const mapped: ScheduleAssignment[] = (Array.isArray(data) ? data : [])
          .filter((a: any) => {
            const d = a.date ? new Date(a.date) : null
            return d && format(d, 'yyyy-MM') === monthPrefix
          })
          .map((a: any) => ({
            id: a.id,
            guardId: a.guard?.id,
            guardName: a.guard?.fullName || 'Guard',
            dutyPointId: a.dutyPoint?.id || a.dutyPointId,
            dutyPointName: a.dutyPoint?.name || 'Unassigned',
            date: format(new Date(a.date), 'yyyy-MM-dd'),
            shiftId: a.shiftId,
          }))
          .filter((a: ScheduleAssignment) => a.guardId && a.dutyPointId)
        setAssignments(mapped)
      }
    } catch (e) {
      console.error(e)
    } finally {
      setLoadingAssignments(false)
    }
  }, [currentMonth])

  useEffect(() => {
    loadMonthAssignments()
  }, [loadMonthAssignments])

  const navigateMonth = (direction: 'prev' | 'next') => {
    setCurrentMonth((prev) => (direction === 'prev' ? subMonths(prev, 1) : addMonths(prev, 1)))
  }

  const getAssignmentsForDate = (date: Date) => {
    const dateStr = format(date, 'yyyy-MM-dd')
    return assignments.filter((a) => a.date === dateStr)
  }

  const openDayDialog = (day: Date) => {
    setSelectedDate(day)
    setShowAssignmentDialog(true)
    // Pre-select first shift if none chosen
    if (!selectedShiftId && shifts.length > 0) setSelectedShiftId(shifts[0].id)
    // Pre-fill with the guard's existing assignment for this date+shift if any
    const dateStr = format(day, 'yyyy-MM-dd')
    const existing = assignments.find((a) => a.date === dateStr && (!selectedShiftId || a.shiftId === selectedShiftId))
    setSelectedGuardId(existing?.guardId || '')
    setSelectedDutyPointId(existing?.dutyPointId || '')
  }

  const postAssignment = async (guardId: string, dutyPointId: string, shiftId: string, dateStr: string) => {
    const res = await fetch('/api/daily-assignments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guardId, dutyPointId, shiftId, date: dateStr }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      toast.error(data.error || 'Failed to save assignment.')
      return false
    }
    return true
  }

  const handleAddAssignment = async () => {
    if (!selectedDate || !selectedGuardId || !selectedDutyPointId || !selectedShiftId) return
    setSavingAssignment(true)
    try {
      const dateStr = format(selectedDate, 'yyyy-MM-dd')
      const ok = await postAssignment(selectedGuardId, selectedDutyPointId, selectedShiftId, dateStr)
      if (!ok) return

      const guard = guards.find((g) => g.id === selectedGuardId)
      const dp = dutyPoints.find((d) => d.id === selectedDutyPointId)
      setAssignments((prev) => {
        // unique key is guard+shift+date — replace any existing entry for that tuple
        const next = prev.filter(
          (a) => !(a.guardId === selectedGuardId && a.shiftId === selectedShiftId && a.date === dateStr)
        )
        return [
          ...next,
          {
            guardId: selectedGuardId,
            guardName: guard?.fullName || 'Guard',
            dutyPointId: selectedDutyPointId,
            dutyPointName: dp?.name || 'Unassigned',
            date: dateStr,
            shiftId: selectedShiftId,
          },
        ]
      })
      toast.success(`${guard?.fullName || 'Guard'} assigned to ${dp?.name || 'duty point'}`, 'Assignment Saved')
      setShowAssignmentDialog(false)
      setSelectedDate(null)
      setSelectedGuardId('')
      setSelectedDutyPointId('')
    } finally {
      setSavingAssignment(false)
    }
  }

  const handleRemoveAssignment = async (assignment: ScheduleAssignment) => {
    try {
      const ok = await postAssignment(assignment.guardId, 'unassigned', assignment.shiftId, assignment.date)
      if (!ok) return
      setAssignments((prev) =>
        prev.filter(
          (a) =>
            !(a.guardId === assignment.guardId && a.date === assignment.date && a.shiftId === assignment.shiftId)
        )
      )
      toast.success('Assignment removed', 'Schedule Updated')
    } catch {
      toast.error('Failed to remove assignment.')
    }
  }

  // Conflict: same guard double-booked to different duty points on the same
  // date within the same shift (shouldn't normally happen via upsert, but flags
  // legacy/imported data).
  const hasConflict = (date: Date) => {
    const dateStr = format(date, 'yyyy-MM-dd')
    const dayAssignments = assignments.filter((a) => a.date === dateStr)
    const seen = new Map<string, string>()
    for (const a of dayAssignments) {
      const key = `${a.guardId}:${a.shiftId}`
      if (seen.has(key) && seen.get(key) !== a.dutyPointId) return true
      seen.set(key, a.dutyPointId)
    }
    return false
  }

  const shiftLabel = (shiftId: string) => {
    const s = shifts.find((x) => x.id === shiftId)
    return s ? `${s.name} (${s.startTime}–${s.endTime})` : shiftId
  }

  const uniqueGuardCount = new Set(assignments.map((a) => `${a.guardId}:${a.date}`)).size

  // Color-code assignment chips by shift for quick visual scanning
  const SHIFT_CHIP_COLORS = [
    'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300',
    'bg-purple-100 dark:bg-purple-900/40 text-purple-800 dark:text-purple-300',
    'bg-teal-100 dark:bg-teal-900/40 text-teal-800 dark:text-teal-300',
    'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300',
    'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300',
    'bg-cyan-100 dark:bg-cyan-900/40 text-cyan-800 dark:text-cyan-300',
  ]
  const shiftChipColor = (shiftId: string) => {
    const idx = shifts.findIndex((s) => s.id === shiftId)
    return SHIFT_CHIP_COLORS[(idx === -1 ? 0 : idx) % SHIFT_CHIP_COLORS.length]
  }

  const today = new Date()
  const isToday = (day: Date) => format(day, 'yyyy-MM-dd') === format(today, 'yyyy-MM-dd')

  return (
    <div className="space-y-4 sm:space-y-6 font-ibm-plex-sans">
      <Breadcrumb
        items={[
          { label: 'Main Menu' },
          { label: 'Schedule Planner' },
        ]}
        backHref="/dashboard"
        backLabel="Dashboard"
      />

      <PageHeader
        icon={Calendar}
        title="Schedule Planner"
        description="Visual guard duty assignments and schedule planning"
        color="blue"
        stats={[
          { label: 'Guards', value: <NumberTicker value={guards.length} /> },
          { label: 'Duty Points', value: <NumberTicker value={dutyPoints.length} /> },
          { label: 'Assignments', value: <NumberTicker value={assignments.length} /> },
          { label: 'Guard-Days', value: <NumberTicker value={uniqueGuardCount} /> },
        ]}
        actions={
          <Link
            href="/daily-assignments"
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold shadow-sm transition-all"
          >
            <ClipboardList className="h-3.5 w-3.5" />
            Duty Roster
          </Link>
        }
      />

      {/* Controls */}
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm hover:shadow-md transition-shadow duration-300">
        <CardContent className="pt-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" onClick={() => navigateMonth('prev')}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="w-40 sm:w-48 text-center">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {format(currentMonth, 'MMMM yyyy')}
                </p>
              </div>
              <Button variant="outline" size="icon" onClick={() => navigateMonth('next')}>
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentMonth(new Date())}
                className={`h-8 text-xs font-semibold ${isSameMonth(today, currentMonth) ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800' : ''}`}
              >
                Today
              </Button>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-500">
              {loadingAssignments && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span className="hidden sm:flex items-center gap-1">
                <Users className="h-3 w-3" />
                {guards.length} guards
              </span>
              <span className="hidden sm:flex items-center gap-1">
                <MapPin className="h-3 w-3" />
                {dutyPoints.length} duty points
              </span>
              {isSupervisor && (
                <span className="text-[11px] text-slate-400">Click a day to assign</span>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Calendar Grid */}
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm hover:shadow-md transition-shadow duration-300">
        <CardContent className="pt-4">
          <div className="grid grid-cols-7 gap-1 mb-2">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
              <div key={day} className="text-center text-xs font-semibold text-slate-500 py-2">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {daysInMonth.map((day) => {
              const isCurrentMonth = isSameMonth(day, currentMonth)
              const dayIsToday = isToday(day)
              const dayAssignments = getAssignmentsForDate(day)
              const conflict = hasConflict(day)

              return (
                <div
                  key={day.toISOString()}
                  onClick={() => openDayDialog(day)}
                  className={`aspect-square rounded-lg border transition-all relative ${
                    isCurrentMonth
                      ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                      : 'bg-slate-50 dark:bg-slate-800/50 border-slate-100 dark:border-slate-800'
                  } ${dayIsToday ? 'ring-2 ring-blue-500 border-blue-300 dark:border-blue-600' : ''} ${conflict ? 'ring-2 ring-rose-500' : ''} ${
                    isSupervisor ? 'cursor-pointer hover:ring-2 hover:ring-blue-400' : ''
                  }`}
                >
                  <div className="p-1 h-full flex flex-col">
                    <span
                      className={`text-xs font-medium inline-flex items-center justify-center w-6 h-6 rounded-full ${
                        dayIsToday
                          ? 'bg-blue-600 text-white font-bold'
                          : isCurrentMonth ? 'text-slate-900 dark:text-white' : 'text-slate-400'
                      }`}
                    >
                      {format(day, 'd')}
                    </span>
                    <div className="flex-1 flex flex-col gap-0.5 mt-1 overflow-hidden">
                      {dayAssignments.slice(0, 3).map((assignment, idx) => (
                        <div
                          key={idx}
                          className={`text-[9px] truncate px-1 py-0.5 rounded ${shiftChipColor(assignment.shiftId)}`}
                          title={`${assignment.guardName} @ ${assignment.dutyPointName} · ${shiftLabel(assignment.shiftId)}`}
                        >
                          {assignment.guardName.split(' ')[0]}
                        </div>
                      ))}
                      {dayAssignments.length > 3 && (
                        <div className="text-[9px] text-slate-500">+{dayAssignments.length - 3} more</div>
                      )}
                    </div>
                  </div>

                  {conflict && (
                    <div className="absolute top-1 right-1" title="Schedule conflict">
                      <AlertCircle className="h-3 w-3 text-rose-500" />
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* Legend */}
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-blue-600 inline-block" /> Today
            </span>
            <span className="flex items-center gap-1.5">
              <AlertCircle className="h-3 w-3 text-rose-500" /> Conflict
            </span>
            {shifts.map((s, i) => (
              <span key={s.id} className="flex items-center gap-1.5">
                <span className={`w-3 h-3 rounded ${SHIFT_CHIP_COLORS[i % SHIFT_CHIP_COLORS.length].split(' ')[0]} inline-block`} />
                {s.name}
              </span>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Assignment Dialog */}
      <Dialog open={showAssignmentDialog} onOpenChange={setShowAssignmentDialog}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Calendar className="h-4 w-4 text-blue-500" />
              Schedule Assignments
            </DialogTitle>
            <DialogDescription className="text-xs">
              {selectedDate && format(selectedDate, 'EEEE, MMMM d, yyyy')}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 block">
                Shift
              </Label>
              <Select value={selectedShiftId} onValueChange={setSelectedShiftId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select shift..." />
                </SelectTrigger>
                <SelectContent>
                  {shifts.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name} ({s.startTime} – {s.endTime})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Existing assignments for this day+shift */}
            {selectedDate &&
              assignments
                .filter((a) => a.date === format(selectedDate, 'yyyy-MM-dd') && a.shiftId === selectedShiftId)
                .map((a) => (
                  <div
                    key={`${a.guardId}-${a.dutyPointId}`}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{a.guardName}</p>
                      <p className="text-xs text-slate-500 truncate">{a.dutyPointName}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemoveAssignment(a)}
                      className="h-8 w-8 text-slate-400 hover:text-rose-600 shrink-0"
                      title="Remove assignment"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ))}

            {!isSupervisor && (
              <p className="text-[11px] text-slate-400 px-1">
                Read-only view — supervisors manage assignments.
              </p>
            )}

            {isSupervisor && (
            <>
            <div>
              <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 block">
                Guard
              </Label>
              <Select value={selectedGuardId} onValueChange={setSelectedGuardId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select guard..." />
                </SelectTrigger>
                <SelectContent>
                  {guards.map((guard) => (
                    <SelectItem key={guard.id} value={guard.id}>
                      {guard.fullName} ({guard.badgeId})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 block">
                Duty Point
              </Label>
              <Select value={selectedDutyPointId} onValueChange={setSelectedDutyPointId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select duty point..." />
                </SelectTrigger>
                <SelectContent>
                  {dutyPoints.map((dp) => (
                    <SelectItem key={dp.id} value={dp.id}>
                      {dp.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            </>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setShowAssignmentDialog(false)
                setSelectedDate(null)
              }}
            >
              Close
            </Button>
            {isSupervisor && (
            <Button
              onClick={handleAddAssignment}
              disabled={!selectedGuardId || !selectedDutyPointId || !selectedShiftId || savingAssignment}
              className="gap-2 bg-blue-600 hover:bg-blue-700 text-white"
            >
              {savingAssignment ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {savingAssignment ? 'Saving...' : 'Add Assignment'}
            </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assignment List */}
      {assignments.length > 0 && (
        <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm hover:shadow-md transition-shadow duration-300">
          <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
            <CardTitle className="text-base font-semibold text-slate-900 dark:text-white">
              Schedule Assignments ({assignments.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {assignments.map((assignment, idx) => (
                <div
                  key={`${assignment.guardId}-${assignment.date}-${assignment.shiftId}-${idx}`}
                  className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex items-center justify-center w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-xs font-bold shrink-0">
                      {assignment.guardName
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {assignment.guardName}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {assignment.dutyPointName} · {format(new Date(assignment.date), 'MMM d')} ·{' '}
                        {shiftLabel(assignment.shiftId)}
                      </p>
                    </div>
                  </div>
                  {isSupervisor && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemoveAssignment(assignment)}
                      className="h-8 w-8 text-slate-400 hover:text-rose-600 shrink-0"
                      title="Remove assignment"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
