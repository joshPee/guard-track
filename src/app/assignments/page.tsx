'use client'

import { useEffect, useState, useMemo, useCallback } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Users,
  Search,
  MapPin,
  Phone,
  Calendar,
  Download,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  X,
  Building2,
  AlertTriangle,
  Layers,
  Share2,
  CalendarCheck,
  List,
  Loader2,
  Columns2,
  ClipboardList,
  ShieldAlert,
  ArrowUp,
  ChevronDown,
  RefreshCw,
} from 'lucide-react'
import { PortalNavbar } from '@/components/PortalNavbar'
import { GuardCard } from '@/components/GuardCard'
import { Skeleton } from '@/components/ui/skeleton'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

interface Shift {
  id: string
  name: string
  startTime: string
  endTime: string
}

interface DutyPoint {
  id: string
  name: string
  isActive: boolean
  zoneId: string
  requiredGuards?: number | null
}

interface Zone {
  id: string
  name: string
  dutyPoints: DutyPoint[]
}

interface DailyAssignment {
  id: string
  guard: {
    id: string
    fullName: string
    badgeId: string
    phone: string | null
    photoUrl: string | null
    shiftType: string
    designation: string | null
    excludeFromDuty: boolean
  }
  dutyPoint: {
    id?: string
    name: string
  }
  shift: {
    id?: string
    name: string
  }
  date: string
  excused?: boolean
  excuseType?: string | null
  excuseReason?: string | null
}

// Senior officers = supervisory / response designations. Prah Joshua Kwame
// (GT-054, 2iC) is the site executive — exempt from the Snr Officers view.
const SNR_EXEMPT_BADGE = 'GT-054'

function isSnrOfficerGuard(guard: { badgeId: string; designation: string | null }): boolean {
  if (guard.badgeId === SNR_EXEMPT_BADGE) return false
  const d = (guard.designation || '').toLowerCase()
  return (
    d.includes('supervisor') ||
    d.includes('response officer') ||
    d.includes('2ic') ||
    d.includes('2 i/c')
  )
}

function localTodayStr(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function parseLocalDate(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00`)
}

function formatLocalDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function AssignmentsPortalPage() {
  const [shifts, setShifts] = useState<Shift[]>([])
  const [dutyPoints, setDutyPoints] = useState<DutyPoint[]>([])
  const [zones, setZones] = useState<Zone[]>([])
  const [dailyAssignments, setDailyAssignments] = useState<DailyAssignment[]>([])
  const [nightAssignments, setNightAssignments] = useState<DailyAssignment[]>([])
  const [selectedDate, setSelectedDate] = useState(localTodayStr)
  const [selectedShift, setSelectedShift] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [officerTab, setOfficerTab] = useState<'JNR' | 'SNR'>('JNR')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'LATE' | 'ABSENT' | 'OFF' | 'EXCUSED'>('ALL')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [viewMode, setViewMode] = useState<'flat' | 'zone' | 'table'>('flat')
  const [splitView, setSplitView] = useState(false)
  // Outside deployed count & list — shift-independent, derived from all assignments for the date
  const [outsideDeployedCount, setOutsideDeployedCount] = useState(0)
  const [outsideAssignments, setOutsideAssignments] = useState<DailyAssignment[]>([])
  const [showOutsideView, setShowOutsideView] = useState(false)
  const [attendanceMap, setAttendanceMap] = useState<
    Record<string, { inTime: string | null; status: string | null; minutesLate?: number }>
  >({})
  const [shiftNote, setShiftNote] = useState('')
  const [incidents, setIncidents] = useState<
    Array<{
      id: string
      dutyPointName: string | null
      guardName: string | null
      severity: string
      summary: string
      reportedBy: string | null
      createdAt: string
    }>
  >([])
  const [lastUpdated, setLastUpdated] = useState<string | null>(null)
  const [showBackToTop, setShowBackToTop] = useState(false)
  const [collapsedZones, setCollapsedZones] = useState<Set<string>>(new Set())
  const [detailAssignment, setDetailAssignment] = useState<DailyAssignment | null>(null)

  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 400)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const toggleZoneCollapse = (zoneName: string) => {
    setCollapsedZones((prev) => {
      const next = new Set(prev)
      if (next.has(zoneName)) next.delete(zoneName)
      else next.add(zoneName)
      return next
    })
  }
  // Dynamic greeting for Mr. Achaab based on time of day
  const [greeting, setGreeting] = useState('Good day')

  useEffect(() => {
    const hour = new Date().getHours()
    if (hour < 12) setGreeting('Good morning')
    else if (hour < 17) setGreeting('Good afternoon')
    else setGreeting('Good evening')
  }, [])

  // Fetch shifts, duty points, and zones on initial mount
  useEffect(() => {
    let isMounted = true

    async function loadInitialData() {
      try {
        const [shiftsRes, dutyPointsRes, zonesRes] = await Promise.all([
          fetch('/api/shifts'),
          fetch('/api/duty-points'),
          fetch('/api/zones'),
        ])

        if (shiftsRes.ok) {
          const data: Shift[] = await shiftsRes.json()
          if (isMounted) {
            setShifts(data)
            if (data.length > 0) {
              const day = data.find((s) => s.name.toLowerCase().includes('day'))
              setSelectedShift(day ? day.id : data[0].id)
            }
          }
        }

        if (dutyPointsRes.ok) {
          const data: DutyPoint[] = await dutyPointsRes.json()
          if (isMounted) {
            setDutyPoints(data)
          }
        }

        if (zonesRes.ok) {
          const data: Zone[] = await zonesRes.json()
          if (isMounted) {
            setZones(data)
          }
        }
      } catch (err) {
        console.error('Failed to load initial data:', err)
      }
    }

    loadInitialData()
    return () => {
      isMounted = false
    }
  }, [])

  // Fetch daily assignments whenever date or shift changes
  const fetchDailyAssignments = useCallback(async (isSilent = false) => {
    if (!selectedDate || !selectedShift) return
    if (!isSilent) setLoading(true)
    else setRefreshing(true)

    try {
      // Shift-specific assignments (for the guard card list)
      const res = await fetch(`/api/daily-assignments?date=${selectedDate}&shiftId=${selectedShift}&includeExcused=1`)
      if (res.ok) {
        const data = await res.json()
        setDailyAssignments(Array.isArray(data) ? data : [])
      }

      // Shift-agnostic: fetch ALL assignments for the date (+ active OUTSIDE guards) to get true outside-deployed count & list
      const allRes = await fetch(`/api/daily-assignments?date=${selectedDate}&includeOutside=1`)
      if (allRes.ok) {
        const allData: DailyAssignment[] = await allRes.json()
        const outsideByGuard = new Map<string, DailyAssignment>()
        if (Array.isArray(allData)) {
          allData.forEach((a) => {
            if (a.guard.excludeFromDuty) return
            const isOut =
              a.guard.shiftType === 'OUTSIDE' ||
              a.dutyPoint.name.toLowerCase().includes('outside deployment') ||
              a.dutyPoint.name.toLowerCase().includes('outside')
            if (isOut && !outsideByGuard.has(a.guard.id)) {
              outsideByGuard.set(a.guard.id, a)
            }
          })
        }
        const outsideList = Array.from(outsideByGuard.values())
        setOutsideAssignments(outsideList)
        setOutsideDeployedCount(outsideList.length)

        // For split view, also fetch the opposite shift
        if (splitView && shifts.length >= 2) {
          const dayShift = shifts.find((s) => s.name.toLowerCase().includes('day'))
          const nightShift = shifts.find((s) => s.name.toLowerCase().includes('night'))
          const oppositeShiftId = selectedShift === dayShift?.id ? nightShift?.id : dayShift?.id

          if (oppositeShiftId) {
            const oppositeRes = await fetch(`/api/daily-assignments?date=${selectedDate}&shiftId=${oppositeShiftId}&includeExcused=1`)
            if (oppositeRes.ok) {
              const oppositeData = await oppositeRes.json()
              setNightAssignments(Array.isArray(oppositeData) ? oppositeData : [])
            }
          }
        } else {
          setNightAssignments([])
        }
      }

      // Live check-in status overlay (authenticated attendance API + public kiosk endpoint for today)
      const nextAttMap: Record<string, { inTime: string | null; status: string | null; minutesLate?: number }> = {}
      const todayStr = localTodayStr()
      const currentShiftObj = shifts.find((s) => s.id === selectedShift)
      const currentIsDay = currentShiftObj?.name.toLowerCase().includes('day') ?? true
      const attRes = await fetch(`/api/attendance?date=${selectedDate}`, { cache: 'no-store' })
      if (attRes.ok) {
        const attData = await attRes.json()
        if (Array.isArray(attData)) {
          attData.forEach((r: any) => {
            if (!r.guardId) return
            const matchesExactShift = r.shiftId === selectedShift
            const signInHour = r.signInTime ? new Date(r.signInTime).getHours() : null
            const matchesEarlyDay =
              currentIsDay && signInHour !== null && signInHour >= 4 && signInHour < 18
            if (matchesExactShift || (matchesEarlyDay && !nextAttMap[r.guardId])) {
              nextAttMap[r.guardId] = {
                inTime: r.signInTime || null,
                status: r.status || null,
                minutesLate: r.minutesLate || 0,
              }
            }
          })
        }
      }
      // Public status overlay — works without a session so AWOL/absent
      // badges show on the public roster for any date, not just today.
      const statusRes = await fetch(`/api/duty-status?date=${selectedDate}&shiftId=${selectedShift}`, { cache: 'no-store' })
      if (statusRes.ok) {
        const statusData = await statusRes.json()
        if (Array.isArray(statusData)) {
          statusData.forEach((r: any) => {
            if (r.guardId && !nextAttMap[r.guardId]) {
              nextAttMap[r.guardId] = {
                inTime: r.signInTime || null,
                status: r.status || null,
                minutesLate: r.minutesLate || 0,
              }
            }
          })
        }
      }
      if (selectedDate === todayStr) {
        const kioskRes = await fetch(`/api/check-in?shift=${selectedShift}`, { cache: 'no-store' })
        if (kioskRes.ok) {
          const kioskData = await kioskRes.json()
          if (Array.isArray(kioskData?.guards)) {
            kioskData.guards.forEach((g: any) => {
              if (!nextAttMap[g.id]?.inTime) {
                nextAttMap[g.id] = {
                  inTime: g.inTime || null,
                  status: g.status || null,
                  minutesLate: g.minutesLate || 0,
                }
              }
            })
          }
        }
      }
      setAttendanceMap(nextAttMap)
      setLastUpdated(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }))

      // Fetch shift briefing note & incident log in parallel
      const [noteRes, incRes] = await Promise.all([
        fetch(`/api/shift-notes?date=${selectedDate}&shiftId=${selectedShift}`, { cache: 'no-store' }),
        fetch(`/api/incidents?date=${selectedDate}&shiftId=${selectedShift}`, { cache: 'no-store' }),
      ])
      if (noteRes.ok) {
        const noteData = await noteRes.json()
        setShiftNote(noteData?.note || '')
      }
      if (incRes.ok) {
        const incData = await incRes.json()
        setIncidents(Array.isArray(incData) ? incData : [])
      }
    } catch (error) {
      console.error('Error fetching daily assignments:', error)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [selectedDate, selectedShift, splitView, shifts])

  useEffect(() => {
    if (selectedDate && selectedShift) {
      fetchDailyAssignments()
      const interval = setInterval(() => fetchDailyAssignments(true), 60000)
      return () => clearInterval(interval)
    }
  }, [selectedDate, selectedShift, fetchDailyAssignments])

  // Re-fetch when split view toggles
  useEffect(() => {
    if (selectedDate && selectedShift && splitView) {
      fetchDailyAssignments(true)
    }
  }, [splitView, selectedDate, selectedShift, fetchDailyAssignments])

  // Quick date navigator helpers
  const handleDateShift = (deltaDays: number) => {
    const cur = parseLocalDate(selectedDate)
    cur.setDate(cur.getDate() + deltaDays)
    setSelectedDate(formatLocalDateStr(cur))
  }

  const setDatePreset = (preset: 'today' | 'yesterday' | 'tomorrow') => {
    const d = new Date()
    if (preset === 'yesterday') d.setDate(d.getDate() - 1)
    if (preset === 'tomorrow') d.setDate(d.getDate() + 1)
    setSelectedDate(formatLocalDateStr(d))
  }

  // Calculate uncovered/understaffed posts (critical duty points below required headcount)
  // Only check if assignments have been submitted for this shift
  const uncoveredPosts = useMemo(() => {
    // Don't show alert if no assignments have been submitted for this shift yet
    if (dailyAssignments.length === 0) {
      return []
    }

    const isExcluded = (name: string) => {
      const n = name.toLowerCase()
      return n.includes('off duty') ||
        n.includes('off day') ||
        n.includes('outside deployment') ||
        n.includes('outside')
    }

    // Count assigned guards per duty point for the current shift
    // (excused/on-leave guards do NOT count — their post needs covering)
    const assignedCounts = new Map<string, number>()
    dailyAssignments.forEach((a) => {
      if (isExcluded(a.dutyPoint.name) || a.excused) return
      assignedCounts.set(a.dutyPoint.name, (assignedCounts.get(a.dutyPoint.name) || 0) + 1)
    })

    // Find active duty points below their required headcount
    const uncovered = dutyPoints
      .filter((dp) => {
        if (!dp.isActive || isExcluded(dp.name)) return false
        const required = dp.requiredGuards ?? 1
        return (assignedCounts.get(dp.name) || 0) < required
      })
      .map((dp) => ({
        name: dp.name,
        assigned: assignedCounts.get(dp.name) || 0,
        required: dp.requiredGuards ?? 1,
      }))
      .sort((a, b) => a.name.localeCompare(b.name))

    return uncovered
  }, [dailyAssignments, dutyPoints])

  // Filtered assignments with memoization (excludes outside deployed on "ALL" view)
  const filterAssignmentList = useCallback(
    (list: DailyAssignment[]) => {
      const q = searchQuery.trim().toLowerCase()
      return list.filter((assignment) => {
        if (assignment.guard.excludeFromDuty) return false

        const isOutside =
          assignment.dutyPoint.name.toLowerCase().includes('outside deployment') ||
          assignment.dutyPoint.name.toLowerCase().includes('outside')

        const matchesSearch =
          q === '' ||
          assignment.guard.fullName.toLowerCase().includes(q) ||
          assignment.guard.badgeId.toLowerCase().includes(q) ||
          assignment.dutyPoint.name.toLowerCase().includes(q) ||
          (assignment.guard.phone && assignment.guard.phone.includes(q))

        // Outside-deployed guards only appear when searching or in Outside view
        const matchesScope = q !== '' ? true : !isOutside

        return matchesSearch && matchesScope
      })
    },
    [searchQuery]
  )

  // Officer-level split: Jnr Guards vs Snr Officers (designation-based)
  const applyOfficerTab = useCallback(
    (list: DailyAssignment[]) =>
      list.filter((a) => (officerTab === 'SNR') === isSnrOfficerGuard(a.guard)),
    [officerTab]
  )

  const officerCounts = useMemo(() => {
    let jnr = 0
    let snr = 0
    dailyAssignments.forEach((a) => {
      if (a.guard.excludeFromDuty) return
      if (isSnrOfficerGuard(a.guard)) snr++
      else jnr++
    })
    return { jnr, snr }
  }, [dailyAssignments])

  const isTodaySelected = selectedDate === localTodayStr()

  const statusCounts = useMemo(() => {
    const base = showOutsideView
      ? outsideAssignments.filter((a) => !a.guard.excludeFromDuty)
      : filterAssignmentList(dailyAssignments)
    const tabList = applyOfficerTab(base)
    const counts = { ALL: tabList.length, LATE: 0, ABSENT: 0, OFF: 0, EXCUSED: 0 }
    tabList.forEach((a) => {
      const lowerDuty = a.dutyPoint.name.toLowerCase()
      const isOff = lowerDuty.includes('off duty') || lowerDuty.includes('off day')
      const att = attendanceMap[a.guard.id]
      if (att?.status === 'AWOL' || att?.status === 'ABSENT' || lowerDuty === 'awol' || lowerDuty.includes('without permission')) {
        counts.ABSENT++
      } else if (a.excused) {
        counts.EXCUSED++
      } else if (isOff) {
        counts.OFF++
      } else if (att?.inTime && att.status === 'LATE') {
        counts.LATE++
      }
    })
    return counts
  }, [showOutsideView, outsideAssignments, dailyAssignments, filterAssignmentList, applyOfficerTab, attendanceMap])

  const filteredAssignments = useMemo(() => {
    const base = showOutsideView
      ? outsideAssignments.filter((a) => {
        if (a.guard.excludeFromDuty) return false
        const q = searchQuery.trim().toLowerCase()
        return (
          q === '' ||
          a.guard.fullName.toLowerCase().includes(q) ||
          a.guard.badgeId.toLowerCase().includes(q) ||
          (a.guard.phone && a.guard.phone.includes(q))
        )
      })
      : filterAssignmentList(dailyAssignments)
    const tabList = applyOfficerTab(base)
    if (statusFilter === 'ALL') return tabList
    return tabList.filter((a) => {
      const lowerDuty = a.dutyPoint.name.toLowerCase()
      const isOff = lowerDuty.includes('off duty') || lowerDuty.includes('off day')
      const att = attendanceMap[a.guard.id]
      const isAbsent = att?.status === 'AWOL' || att?.status === 'ABSENT' || lowerDuty === 'awol' || lowerDuty.includes('without permission')
      if (statusFilter === 'ABSENT') return isAbsent
      if (statusFilter === 'EXCUSED') return !!a.excused
      if (statusFilter === 'OFF') return !isAbsent && !a.excused && isOff
      if (statusFilter === 'LATE') return !isAbsent && !a.excused && !isOff && !!att?.inTime && att.status === 'LATE'
      return true
    })
  }, [showOutsideView, outsideAssignments, dailyAssignments, filterAssignmentList, searchQuery, applyOfficerTab, statusFilter, attendanceMap])

  const filteredOppositeAssignments = useMemo(
    () => applyOfficerTab(filterAssignmentList(nightAssignments)),
    [nightAssignments, filterAssignmentList, applyOfficerTab]
  )

  // Group assignments by zone for zone-based view
  const assignmentsByZone = useMemo(() => {
    const grouped = new Map<string, DailyAssignment[]>()

    filteredAssignments.forEach((assignment) => {
      // Find the zone for this duty point
      const dutyPoint = dutyPoints.find((dp) => dp.name === assignment.dutyPoint.name)
      const zone = zones.find((z) => z.id === dutyPoint?.zoneId)
      const zoneName = zone?.name || 'Unassigned Zone'

      if (!grouped.has(zoneName)) {
        grouped.set(zoneName, [])
      }
      grouped.get(zoneName)!.push(assignment)
    })

    // Sort zones alphabetically and sort assignments within each zone
    const sortedGrouped = new Map<string, DailyAssignment[]>()
    Array.from(grouped.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .forEach(([zoneName, assignments]) => {
        sortedGrouped.set(zoneName, assignments.sort((a, b) => a.guard.fullName.localeCompare(b.guard.fullName)))
      })

    return sortedGrouped
  }, [filteredAssignments, dutyPoints, zones])

  // Print roster rows: flat list grouped by duty point with running serial numbers
  const printRosterRows = useMemo(() => {
    const isOffDuty = (name: string) => {
      const n = name.toLowerCase()
      return n.includes('off duty') || n.includes('off day')
    }
    const isOutside = (name: string) => {
      const n = name.toLowerCase()
      return n.includes('outside deployment') || n.includes('outside')
    }

    const groups = new Map<string, DailyAssignment[]>()
    filteredAssignments.forEach((a) => {
      const name = a.dutyPoint.name
      if (!groups.has(name)) groups.set(name, [])
      groups.get(name)!.push(a)
    })

    const sortedPoints = Array.from(groups.keys()).sort((a, b) => {
      const aOff = isOffDuty(a) ? 2 : isOutside(a) ? 1 : 0
      const bOff = isOffDuty(b) ? 2 : isOutside(b) ? 1 : 0
      if (aOff !== bOff) return aOff - bOff
      return a.localeCompare(b)
    })

    const rows: Array<
      | { type: 'header'; point: string; count: number }
      | { type: 'row'; sn: number; assignment: DailyAssignment }
    > = []
    let sn = 0
    sortedPoints.forEach((point) => {
      const guards = groups.get(point)!.sort((a, b) => a.guard.fullName.localeCompare(b.guard.fullName))
      rows.push({ type: 'header', point, count: guards.length })
      guards.forEach((assignment) => {
        sn += 1
        rows.push({ type: 'row', sn, assignment })
      })
    })
    return rows
  }, [filteredAssignments])

  // Summary statistics
  const stats = useMemo(() => {
    const offDutyCount = dailyAssignments.filter((a) =>
      a.dutyPoint.name.toLowerCase().includes('off duty') || a.dutyPoint.name.toLowerCase().includes('off day')
    ).length
    const outsideInDaily = dailyAssignments.filter((a) =>
      a.dutyPoint.name.toLowerCase().includes('outside deployment') || a.dutyPoint.name.toLowerCase().includes('outside')
    ).length
    // Total assigned on shift excluding those deployed outside
    const totalAssigned = Math.max(0, dailyAssignments.length - outsideInDaily)
    const campusCount = Math.max(0, dailyAssignments.length - offDutyCount - outsideInDaily)
    const pointsCount = new Set(
      dailyAssignments
        .filter(
          (a) =>
            !a.dutyPoint.name.toLowerCase().includes('off duty') &&
            !a.dutyPoint.name.toLowerCase().includes('outside')
        )
        .map((a) => a.dutyPoint.name)
    ).size
    return {
      total: dailyAssignments.length,
      totalAssigned,
      filtered: filteredAssignments.length,
      offDutyCount,
      outsideCount: outsideDeployedCount,
      campusCount,
      pointsCount,
    }
  }, [dailyAssignments, filteredAssignments.length, outsideDeployedCount])

  // CSV Export
  const exportCSV = () => {
    const headers = ['Guard Name', 'Badge ID', 'Phone', 'Shift Type', 'Duty Point', 'Shift', 'Date']
    const rows = filteredAssignments.map((a) => [
      `"${a.guard.fullName}"`,
      `"${a.guard.badgeId}"`,
      `"${a.guard.phone || 'N/A'}"`,
      `"${a.guard.shiftType === 'DAY' ? 'Day Shift' : a.guard.shiftType === 'NIGHT' ? 'Night Shift' : a.guard.shiftType === 'OUTSIDE' ? 'Outside Deployment' : 'Both Shifts'}"`,
      `"${a.dutyPoint.name}"`,
      `"${a.shift.name}"`,
      `"${new Date(a.date).toLocaleDateString()}"`,
    ])

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `pcc-duty-assignments-${selectedDate}.csv`
    a.click()
    window.URL.revokeObjectURL(url)
  }

  // WhatsApp Share - Format roster summary
  const shareToWhatsApp = () => {
    const dateStr = parseLocalDate(selectedDate).toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })

    // Build WhatsApp message
    const title = officerTab === 'SNR'
      ? '🎖️ *PCC SNR OFFICERS ROSTER*'
      : '🛡️ *PCC JNR GUARDS ROSTER*'

    let message = `${title}\n`
    message += `📅 ${dateStr}\n`
    message += `🕐 ${selectedShiftObj?.name || 'Selected Shift'}\n\n`

    // Summary stats
    message += `📊 *SUMMARY*\n`
    message += `├─ On Campus: ${stats.campusCount}\n`
    message += `├─ Outside: ${stats.outsideCount}\n`
    message += `├─ Off Duty: ${stats.offDutyCount}\n`
    message += `└─ Total: ${stats.total}\n\n`

    if (shiftNote.trim()) {
      message += `📝 *SHIFT BRIEFING*\n${shiftNote.trim()}\n\n`
    }

    // Group by duty point
    const byDutyPoint = new Map<string, string[]>()
    filteredAssignments.forEach((a) => {
      const name = a.dutyPoint.name
      if (!byDutyPoint.has(name)) {
        byDutyPoint.set(name, [])
      }
      const att = attendanceMap[a.guard.id]
      let line = a.guard.fullName
      if (att?.inTime) {
        const t = new Date(att.inTime).toLocaleTimeString('en-US', {
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        })
        if (att.status === 'LATE') {
          line += ` (${t}${att.minutesLate ? ` · ${att.minutesLate}m late` : ' · Late'})`
        }
      }
      byDutyPoint.get(name)!.push(line)
    })

    // List duty points and guards
    message += `📍 *DUTY POINTS*\n`
    const sortedPoints = Array.from(byDutyPoint.entries()).sort((a, b) => a[0].localeCompare(b[0]))

    sortedPoints.forEach(([point, guards]) => {
      const isOffDuty = point.toLowerCase().includes('off duty') || point.toLowerCase().includes('off day')
      const isOutside = point.toLowerCase().includes('outside deployment') || point.toLowerCase().includes('outside')

      let icon = '📍'
      if (isOffDuty) icon = '🌙'
      if (isOutside) icon = '🌐'

      message += `\n${icon} *${point}*\n`
      guards.forEach((guard) => {
        message += `  └─ ${guard}\n`
      })
    })

    message += `\n_Generated via PCC SecOps_`

    // Encode and open WhatsApp
    const encodedMessage = encodeURIComponent(message)
    const whatsappUrl = `https://wa.me/?text=${encodedMessage}`
    window.open(whatsappUrl, '_blank')
  }

  // Print helper
  const handlePrint = () => {
    window.print()
  }

  const selectedShiftObj = shifts.find((s) => s.id === selectedShift)
  const isDayShift = selectedShiftObj?.name.toLowerCase().includes('day') ?? true
  const oppositeShiftObj = useMemo(() => {
    const dayShift = shifts.find((s) => s.name.toLowerCase().includes('day'))
    const nightShift = shifts.find((s) => s.name.toLowerCase().includes('night'))
    return selectedShift === dayShift?.id ? nightShift : dayShift
  }, [shifts, selectedShift])

  // Render a single assignment card (reusable for both flat and zone views)
  const renderAssignmentCard = (assignment: DailyAssignment, shiftCtx?: 'DAY' | 'NIGHT') => {
    const ctx = shiftCtx ?? (isDayShift ? 'DAY' : 'NIGHT')
    const att =
      attendanceMap[assignment.guard.id] ??
      (isTodaySelected ? { inTime: null, status: 'PENDING' } : null)
    return (
      <GuardCard
        key={assignment.id}
        guard={assignment.guard}
        dutyPointName={assignment.dutyPoint.name}
        excused={!!assignment.excused}
        excuseReason={assignment.excuseReason}
        activeShiftContext={ctx}
        attendanceStatus={att}
        onOpenDetail={() => setDetailAssignment(assignment)}
      />
    )
  }

  return (
    <div className="min-h-screen bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans overflow-x-clip">
      {/* View-Only Top Navbar (No page switcher bar) */}
      <PortalNavbar
        subtitle="Daily Duty Assignments · Executive View"
        hideProfile
        onPrint={handlePrint}
        extraActions={
          <>
            {/* Share menu — WhatsApp + CSV export grouped to keep the top bar clean */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 text-xs border-slate-200 dark:border-slate-800 gap-1.5"
                  title="Share or export roster"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Share</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem onClick={shareToWhatsApp} className="cursor-pointer gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/whatsapp.png" alt="" className="w-4 h-4" />
                  Share via WhatsApp
                </DropdownMenuItem>
                <DropdownMenuItem onClick={exportCSV} className="cursor-pointer gap-2">
                  <Download className="w-4 h-4" />
                  Export as CSV
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      {/* Printable Official Header (Only in print output) */}
      <div className="hidden print:block p-6 border-b border-slate-300 text-black">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 p-1 bg-white border border-slate-300 rounded-lg">
              <img src="/pcc.png" alt="PCC Logo" className="w-full h-full object-contain" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">PENTECOST CONVENTION CENTRE</h1>
              <p className="text-xs uppercase font-semibold text-slate-700">Security Operations Unit · Daily Duty Roster</p>
              <p className="text-[11px] text-slate-500">P.O. Box 2194, Accra - Ghana · Campus Deployment Sheet</p>
            </div>
          </div>
          <div className="text-right text-xs">
            <p className="font-bold text-sm">ROSTER DATE: {parseLocalDate(selectedDate).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
            <p className="font-semibold text-slate-700">SHIFT: {selectedShiftObj?.name || 'Selected Shift'} ({selectedShiftObj?.startTime} - {selectedShiftObj?.endTime})</p>
            <p className="text-slate-500 text-[10px] mt-1" suppressHydrationWarning>Printed: {new Date().toLocaleString()}</p>
          </div>
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5 print:p-4 print:max-w-none">
        {/* Executive Hero Banner */}
        <div
          className={`print:hidden rounded-2xl overflow-hidden shadow-md border border-slate-200/60 dark:border-slate-800 ${isDayShift
              ? 'bg-gradient-to-br from-[#0b2d64] via-[#103875] to-[#0d4d5e]'
              : 'bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900'
            }`}
        >
          {/* PCC Tricolor Accent Stripe */}
          <div className="w-full h-1 flex">
            <div className="flex-1 bg-[#0b2d64]" />
            <div className="flex-1 bg-[#e5a823]" />
            <div className="flex-1 bg-[#cc1f2e]" />
          </div>
          <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 text-white">
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 backdrop-blur-sm border border-white/15 text-[11px] font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live{lastUpdated ? ` · Updated ${lastUpdated}` : ''}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-white/75">
                  {isDayShift ? <Sun className="w-3.5 h-3.5 text-amber-300" /> : <Moon className="w-3.5 h-3.5 text-indigo-300" />}
                  {selectedShiftObj?.name || 'Selected Shift'}
                  {selectedShiftObj ? ` · ${selectedShiftObj.startTime}–${selectedShiftObj.endTime}` : ''}
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                {greeting}, Mr. Achaab
              </h2>
              <p className="text-xs sm:text-sm text-white/75">
                {parseLocalDate(selectedDate).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => fetchDailyAssignments(true)}
                disabled={refreshing}
                className="h-10 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                title="Refresh live status"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>
        </div>

        {/* Operational KPI Counters (Immediately below hero) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 print:hidden">
          <Card className="border-slate-200/80 dark:border-slate-800 border-t-2 border-t-slate-500 shadow-xs hover:shadow-sm transition-all bg-white dark:bg-slate-900/95 rounded-2xl">
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total Assigned</p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight tabular-nums mt-0.5">
                  {stats.totalAssigned}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">Excludes outside</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card
            onClick={() => {
              setShowOutsideView(false)
              setStatusFilter('ALL')
            }}
            className={`cursor-pointer border border-t-2 border-t-emerald-500 shadow-xs hover:shadow-sm transition-all bg-white dark:bg-slate-900/95 rounded-2xl ${
              !showOutsideView && statusFilter === 'ALL'
                ? 'border-emerald-500/50'
                : 'border-slate-200/80 dark:border-slate-800 hover:border-emerald-300'
            }`}
            title="Click to show all campus posts"
          >
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Campus Posts</p>
                <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 tracking-tight tabular-nums mt-0.5">
                  {stats.campusCount}
                </p>
                <p className="text-[11px] text-emerald-600/80 dark:text-emerald-400/80 mt-0.5">{stats.pointsCount} duty points</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card
            onClick={() => {
              setShowOutsideView((prev) => !prev)
              setStatusFilter('ALL')
            }}
            className={`cursor-pointer border border-t-2 border-t-blue-500 shadow-xs hover:shadow-sm transition-all bg-white dark:bg-slate-900/95 rounded-2xl ${showOutsideView
              ? 'border-blue-500 ring-2 ring-blue-500/30'
              : 'border-slate-200/80 dark:border-slate-800 hover:border-blue-300'
              }`}
            title="Click to view Outside Deployment personnel"
          >
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  Outside Deployed {showOutsideView ? '· Viewing' : ''}
                </p>
                <p className="text-2xl font-bold text-blue-600 dark:text-blue-400 tracking-tight tabular-nums mt-0.5">
                  {outsideDeployedCount}
                </p>
                <p className="text-[11px] text-blue-500/80 dark:text-blue-400/80 mt-0.5">
                  {showOutsideView ? 'Click to show campus roster' : 'Click to view external'}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card
            onClick={() => {
              setShowOutsideView(false)
              setStatusFilter((prev) => (prev === 'OFF' ? 'ALL' : 'OFF'))
            }}
            className={`cursor-pointer border border-t-2 border-t-slate-300 dark:border-t-slate-600 shadow-xs hover:shadow-sm transition-all bg-white dark:bg-slate-900/95 rounded-2xl ${
              !showOutsideView && statusFilter === 'OFF'
                ? 'border-slate-500 ring-2 ring-slate-400/30'
                : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-400'
            }`}
            title="Click to filter Off Duty guards"
          >
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  Off Duty {!showOutsideView && statusFilter === 'OFF' ? '· Filtered' : ''}
                </p>
                <p className="text-2xl font-bold text-slate-700 dark:text-slate-300 tracking-tight tabular-nums mt-0.5">
                  {stats.offDutyCount}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {!showOutsideView && statusFilter === 'OFF' ? 'Click to show all' : 'Scheduled day off'}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0">
                <Moon className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Compact Briefing & Alerts Strip (only rendered when any exist) */}
        {(shiftNote || incidents.length > 0 || uncoveredPosts.length > 0) && (
          <div className={`grid gap-3.5 ${(shiftNote ? 1 : 0) + (incidents.length > 0 ? 1 : 0) + (uncoveredPosts.length > 0 ? 1 : 0) > 1 ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'}`}>

            {/* Shift Briefing Note Banner */}
            {shiftNote && (
              <div className="print:block rounded-2xl bg-white dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
                <div className="h-1 w-full bg-gradient-to-r from-blue-500 via-indigo-500 to-cyan-500" />
                <div className="p-3.5 px-4 flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <ClipboardList className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">Shift Briefing Note</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line mt-0.5">{shiftNote}</p>
                  </div>
                </div>
              </div>
            )}

            {/* Shift Incident / Occurrence Log */}
            {incidents.length > 0 && (
              <div className="print:hidden rounded-2xl bg-white dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
                <div className="h-1 w-full bg-gradient-to-r from-rose-500 via-amber-500 to-rose-400" />
                <div className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-rose-500" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                        Shift Occurrence Log ({incidents.length})
                      </h3>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {incidents.map((inc) => (
                      <div
                        key={inc.id}
                        className="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${inc.severity === 'CRITICAL'
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                : inc.severity === 'WARNING'
                                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                  : 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                                }`}
                            >
                              {inc.severity}
                            </span>
                            {inc.dutyPointName && (
                              <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                                {inc.dutyPointName}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] font-mono text-slate-400 shrink-0">
                            {new Date(inc.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-slate-700 dark:text-slate-300">{inc.summary}</p>
                        {(inc.guardName || inc.reportedBy) && (
                          <p className="text-[10px] text-slate-400">
                            {inc.guardName ? `Guard: ${inc.guardName}` : ''}
                            {inc.guardName && inc.reportedBy ? ' · ' : ''}
                            {inc.reportedBy ? `Logged by ${inc.reportedBy}` : ''}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Understaffed Duty Points Notice */}
            {uncoveredPosts.length > 0 && (
              <div className="print:hidden relative rounded-2xl bg-white dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
                <div className="h-1 w-full bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500" />
                <div className="p-4 sm:p-4.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-amber-500/10 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 ring-1 ring-amber-500/20 flex items-center justify-center shrink-0">
                        <AlertTriangle className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white leading-tight">
                          {uncoveredPosts.length} Understaffed Duty Point{uncoveredPosts.length > 1 ? 's' : ''}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Posts below required coverage for this shift
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60 shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                      Needs Coverage
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {uncoveredPosts.map((post) => {
                      const isVacant = post.assigned === 0
                      return (
                        <span
                          key={post.name}
                          className="group inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs font-medium bg-slate-50/80 dark:bg-slate-800/60 border-slate-200/90 dark:border-slate-700/70 text-slate-700 dark:text-slate-200"
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${isVacant
                              ? 'bg-rose-500'
                              : 'bg-amber-500'
                              }`}
                          />
                          <span className="truncate max-w-[200px]">{post.name}</span>
                          <span className="text-[10px] font-bold text-slate-400">
                            {post.assigned}/{post.required}
                          </span>
                        </span>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}

          </div>
        )}

        {/* Filters & Controls Toolbar */}
        <Card className="print:hidden border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900/95 rounded-2xl overflow-hidden">
          <CardContent className="p-0 divide-y divide-slate-100 dark:divide-slate-800/80">
            {/* Row 1: Shift, Date, Search */}
            <div className="p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
              {/* Day / Night Segmented Pill Toggle */}
              <div className="lg:col-span-4">
                <div className="inline-flex w-full h-9 items-center gap-0.5 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800">
                  {shifts.map((shift) => {
                    const isDay = shift.name.toLowerCase().includes('day')
                    const active = selectedShift === shift.id
                    return (
                      <button
                        key={shift.id}
                        type="button"
                        onClick={() => setSelectedShift(shift.id)}
                        className={`flex-1 h-full inline-flex items-center justify-center gap-1.5 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${active
                            ? isDay
                              ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-400 shadow-xs'
                              : 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        title={`${shift.name} (${shift.startTime}–${shift.endTime})`}
                      >
                        {isDay ? <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" /> : <Moon className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                        <span className="truncate">{shift.name.replace(/ shift/i, '')}</span>
                        <span className="hidden xl:inline text-[10px] font-normal text-slate-400">{shift.startTime}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Date Selector with Quick Buttons */}
              <div className="lg:col-span-4 flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-9 w-9 shrink-0 border-slate-200 dark:border-slate-700"
                  onClick={() => handleDateShift(-1)}
                  title="Previous day"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <div className="relative flex-1 min-w-0">
                  <Input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                    className="h-9 w-full pr-9 text-xs sm:text-sm bg-slate-50/70 dark:bg-slate-800/60 font-medium [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:right-0 [&::-webkit-calendar-picker-indicator]:top-0 [&::-webkit-calendar-picker-indicator]:bottom-0 [&::-webkit-calendar-picker-indicator]:w-9 [&::-webkit-calendar-picker-indicator]:cursor-pointer"
                  />
                  <Calendar className="w-4 h-4 text-slate-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                </div>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-9 w-9 shrink-0 border-slate-200 dark:border-slate-700"
                  onClick={() => handleDateShift(1)}
                  title="Next day"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
                {!isTodaySelected && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setDatePreset('today')}
                    className="h-9 px-2.5 text-[11px] font-semibold text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800 shrink-0"
                  >
                    Today
                  </Button>
                )}
              </div>

              {/* Search Box */}
              <div className="sm:col-span-2 lg:col-span-4 relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  placeholder="Search guard, badge, duty post..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-9 pl-9 pr-8 text-xs sm:text-sm bg-slate-50/70 dark:bg-slate-800/60"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Row 2: Officer Level + Count + View Mode (strictly inline horizontally) */}
            <div className="px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2 flex-nowrap bg-slate-50/40 dark:bg-slate-900/50">
              <div className="flex items-center gap-3 min-w-0">
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0">
                  <button
                    type="button"
                    onClick={() => setOfficerTab('JNR')}
                    className={`px-2 sm:px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${officerTab === 'JNR'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                  >
                    Jnr Officers ({officerCounts.jnr})
                  </button>
                  <button
                    type="button"
                    onClick={() => setOfficerTab('SNR')}
                    className={`px-2 sm:px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${officerTab === 'SNR'
                      ? 'bg-amber-500 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                  >
                    Senior Officers ({officerCounts.snr})
                  </button>
                </div>

                <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden md:inline-flex items-center gap-1.5 tabular-nums whitespace-nowrap">
                  {refreshing && <Loader2 className="w-3 h-3 animate-spin text-blue-500" />}
                  Showing <strong className="text-slate-700 dark:text-slate-200">{filteredAssignments.length}</strong> of {stats.totalAssigned}
                </span>
              </div>

              {/* View Mode & Split View Icon Group */}
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('flat')}
                  className={`w-7 h-7 inline-flex items-center justify-center rounded-md transition-all ${viewMode === 'flat'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  title="Flat Grid View"
                >
                  <Users className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('zone')}
                  className={`w-7 h-7 inline-flex items-center justify-center rounded-md transition-all ${viewMode === 'zone'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  title="Zone Grouping View"
                >
                  <Layers className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`w-7 h-7 inline-flex items-center justify-center rounded-md transition-all ${viewMode === 'table'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  title="Compact Table View"
                >
                  <List className="w-4 h-4" />
                </button>
                <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />
                <button
                  type="button"
                  onClick={() => setSplitView(!splitView)}
                  className={`w-7 h-7 inline-flex items-center justify-center rounded-md transition-all ${splitView
                    ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  title={splitView ? 'Exit Split View' : 'Split View (Day vs Night)'}
                >
                  <Columns2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Row 3: Attendance Status Filter Strip */}
            <div className="px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0 sm:flex-wrap scrollbar-hide w-full sm:w-auto">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1 shrink-0">
                  Status
                </span>
                {([
                  { id: 'ALL' as const, label: 'All', count: statusCounts.ALL, dot: 'bg-slate-400', activeCls: 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' },
                  { id: 'LATE' as const, label: 'Late', count: statusCounts.LATE, dot: 'bg-amber-500', activeCls: 'bg-amber-500 text-white' },
                  { id: 'ABSENT' as const, label: 'Absent', count: statusCounts.ABSENT, dot: 'bg-red-500', activeCls: 'bg-red-600 text-white' },
                  { id: 'OFF' as const, label: 'Off Duty', count: statusCounts.OFF, dot: 'bg-slate-500', activeCls: 'bg-slate-700 text-white dark:bg-slate-600' },
                  { id: 'EXCUSED' as const, label: 'Excused', count: statusCounts.EXCUSED, dot: 'bg-violet-500', activeCls: 'bg-violet-600 text-white' },
                ] as const).map((chip) => {
                  const active = statusFilter === chip.id
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setStatusFilter(chip.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer tabular-nums whitespace-nowrap shrink-0 ${active
                          ? `${chip.activeCls} border-transparent shadow-xs`
                          : 'bg-white dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                        }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-white' : chip.dot}`} />
                      <span>{chip.label}</span>
                      <span className={`text-[10px] ${active ? 'opacity-85' : 'text-slate-400'}`}>
                        {chip.count}
                      </span>
                    </button>
                  )
                })}
              </div>

              {(statusFilter !== 'ALL' || searchQuery || showOutsideView) && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('ALL')
                    setSearchQuery('')
                    setShowOutsideView(false)
                  }}
                  className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline shrink-0 ml-auto cursor-pointer"
                >
                  Reset filters
                </button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Split View: Selected Shift vs Opposite Shift Side-by-Side */}
        {splitView && !loading && (
          <div className={`grid grid-cols-1 lg:grid-cols-2 gap-6 print:hidden transition-opacity ${refreshing ? 'opacity-60' : ''}`}>
            {/* Primary Selected Shift Column */}
            <div className="space-y-4">
              <div className="flex items-center gap-2 px-2">
                {isDayShift ? (
                  <Sun className="w-4 h-4 text-amber-500" />
                ) : (
                  <Moon className="w-4 h-4 text-indigo-400" />
                )}
                <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wide">
                  {selectedShiftObj?.name || (isDayShift ? 'Day Shift' : 'Night Shift')}
                </h3>
                <span className="text-xs text-slate-500">
                  ({filteredAssignments.length} guard{filteredAssignments.length !== 1 ? 's' : ''})
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {filteredAssignments.map((assignment) =>
                  renderAssignmentCard(assignment, isDayShift ? 'DAY' : 'NIGHT')
                )}
              </div>
            </div>

            {/* Opposite Shift Column */}
            <div className="space-y-4">
              <div className="flex items-center gap-2 px-2">
                {isDayShift ? (
                  <Moon className="w-4 h-4 text-indigo-400" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-500" />
                )}
                <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wide">
                  {oppositeShiftObj?.name || (isDayShift ? 'Night Shift' : 'Day Shift')}
                </h3>
                <span className="text-xs text-slate-500">
                  ({filteredOppositeAssignments.length} guard{filteredOppositeAssignments.length !== 1 ? 's' : ''})
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {filteredOppositeAssignments.map((assignment) =>
                  renderAssignmentCard(assignment, isDayShift ? 'NIGHT' : 'DAY')
                )}
              </div>
            </div>
          </div>
        )}

        {/* Content Section: Skeletons, Empty State, Table, or Card Grid (screen only) */}
        <div className={`print:hidden transition-opacity ${refreshing ? 'opacity-60' : ''}`}>
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden"
                >
                  <Skeleton className="h-9 w-full rounded-none" />
                  <div className="p-4 flex items-center gap-3.5">
                    <Skeleton className="h-14 w-14 rounded-full shrink-0" />
                    <div className="space-y-2 flex-1">
                      <Skeleton className="h-4 w-3/4" />
                      <Skeleton className="h-4 w-1/2" />
                    </div>
                  </div>
                  <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-8 w-28 rounded-lg" />
                  </div>
                </div>
              ))}
            </div>
          ) : splitView ? (
            /* Split View is handled above */
            null
          ) : filteredAssignments.length === 0 ? (
            <Card className="border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900/90 rounded-2xl">
              <CardContent className="py-16 text-center space-y-3">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <Users className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {showOutsideView
                      ? 'No Outside Deployments'
                      : officerTab === 'SNR'
                        ? 'No Senior Officers Assigned'
                        : 'No Junior Guards Assigned'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    {searchQuery || showOutsideView || statusFilter !== 'ALL'
                      ? 'No assignments matched your active search or filters.'
                      : `No ${officerTab === 'SNR' ? 'senior officer' : 'junior guard'} assignments have been scheduled for ${parseLocalDate(selectedDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} on the selected shift.`}
                  </p>
                </div>

                {(searchQuery || showOutsideView || statusFilter !== 'ALL') && (
                  <Button
                    onClick={() => {
                      setSearchQuery('')
                      setShowOutsideView(false)
                      setStatusFilter('ALL')
                    }}
                    variant="outline"
                    size="sm"
                    className="text-xs mt-2"
                  >
                    Reset Filters
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : viewMode === 'table' ? (
            /* On-Screen Compact Table View */
            <div className="border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900/90 shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold uppercase tracking-wider">
                    <tr>
                      <th className="py-3 px-3 w-10">#</th>
                      <th className="py-3 px-4">Duty Point</th>
                      <th className="py-3 px-4">Guard Name</th>
                      <th className="py-3 px-4">Badge ID</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Shift</th>
                      <th className="py-3 px-4">Phone</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {printRosterRows.map((row, i) =>
                      row.type === 'header' ? (
                        <tr key={`tbl-hdr-${row.point}-${i}`} className="bg-slate-50/80 dark:bg-slate-800/40">
                          <td colSpan={7} className="py-2 px-4 font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wide">
                            {row.point}{' '}
                            <span className="font-normal normal-case text-slate-500">
                              ({row.count} guard{row.count !== 1 ? 's' : ''})
                            </span>
                          </td>
                        </tr>
                      ) : (
                        <tr key={row.assignment.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="py-2.5 px-3 font-mono text-slate-400">{row.sn}</td>
                          <td className="py-2.5 px-4">
                            {row.assignment.excused ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 font-semibold">
                                Excused{row.assignment.excuseReason ? ` — ${row.assignment.excuseReason}` : ''}
                              </span>
                            ) : (
                              <span className="font-medium text-slate-700 dark:text-slate-300">
                                {row.assignment.dutyPoint.name}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                            {row.assignment.guard.fullName}
                            {row.assignment.guard.designation && (
                              <span className="ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                                ★ {row.assignment.guard.designation}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                            {row.assignment.guard.badgeId}
                          </td>
                          <td className="py-2.5 px-4">
                            {(() => {
                              const ld = row.assignment.dutyPoint.name.toLowerCase()
                              const att = attendanceMap[row.assignment.guard.id]
                              const isOff = ld.includes('off duty') || ld.includes('off day')
                              const isAbsent = att?.status === 'AWOL' || att?.status === 'ABSENT' || ld === 'awol' || ld.includes('without permission')
                              if (isAbsent) {
                                return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-600 text-white">Absent</span>
                              }
                              if (row.assignment.excused) {
                                return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">Excused</span>
                              }
                              if (isOff) {
                                return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">Off Duty</span>
                              }
                              if (att?.inTime) {
                                const time = new Date(att.inTime).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
                                return att.status === 'LATE' ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 tabular-nums">
                                    Late · {time}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 tabular-nums">
                                    In · {time}
                                  </span>
                                )
                              }
                              return isTodaySelected ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">Pending</span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )
                            })()}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">
                            {row.assignment.guard.shiftType === 'DAY'
                              ? 'Day'
                              : row.assignment.guard.shiftType === 'NIGHT'
                                ? 'Night'
                                : row.assignment.guard.shiftType === 'OUTSIDE'
                                  ? 'Outside'
                                  : 'Both'}
                          </td>
                          <td className="py-2.5 px-4">
                            {row.assignment.guard.phone ? (
                              <a
                                href={`tel:${row.assignment.guard.phone}`}
                                className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 font-mono"
                              >
                                <Phone className="w-3 h-3 text-emerald-600" />
                                {row.assignment.guard.phone}
                              </a>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : viewMode === 'zone' ? (
            /* Zone Grouped View with Check-In Summary & Collapsible Headers */
            <div className="space-y-4">
              {assignmentsByZone.size > 1 && (
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {assignmentsByZone.size} zone{assignmentsByZone.size !== 1 ? 's' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const allZoneNames = Array.from(assignmentsByZone.keys())
                      setCollapsedZones(
                        collapsedZones.size === allZoneNames.length ? new Set() : new Set(allZoneNames)
                      )
                    }}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {collapsedZones.size === assignmentsByZone.size ? 'Expand All' : 'Collapse All'}
                  </button>
                </div>
              )}
              {Array.from(assignmentsByZone.entries()).map(([zoneName, assignments]) => {
                const isCollapsed = collapsedZones.has(zoneName)
                const activeGuards = assignments.filter(
                  (a) =>
                    !a.excused &&
                    !a.dutyPoint.name.toLowerCase().includes('off duty') &&
                    !a.dutyPoint.name.toLowerCase().includes('off day')
                )
                const checkedInInZone = activeGuards.filter((a) => !!attendanceMap[a.guard.id]?.inTime).length

                return (
                  <div key={zoneName} className="space-y-3">
                    <button
                      type="button"
                      onClick={() => toggleZoneCollapse(zoneName)}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wide truncate">
                          {zoneName}
                        </h3>
                        <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                          ({assignments.length} guard{assignments.length !== 1 ? 's' : ''})
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        {activeGuards.length > 0 && (() => {
                          const pct = Math.round((checkedInInZone / activeGuards.length) * 100)
                          return (
                            <div className="flex items-center gap-2">
                              <div className="hidden sm:block w-20 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-500 ${pct === 100 ? 'bg-emerald-500' : pct >= 50 ? 'bg-amber-500' : 'bg-rose-500'}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60 tabular-nums">
                                {checkedInInZone}/{activeGuards.length} In
                              </span>
                            </div>
                          )
                        })()}
                        <ChevronDown
                          className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${isCollapsed ? '-rotate-90' : ''
                            }`}
                        />
                      </div>
                    </button>
                    {!isCollapsed && (
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                        {assignments.map((assignment) => renderAssignmentCard(assignment))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          ) : (
            /* Flat List View */
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredAssignments.map((assignment) => renderAssignmentCard(assignment))}
            </div>
          )}
        </div>

        {/* Printable Roster Table — official tabular layout, no photos */}
        <div className="hidden print:block text-black">
          <table className="w-full border-collapse text-[11px] leading-tight">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-black px-2 py-1.5 text-left font-bold w-10">S/N</th>
                <th className="border border-black px-2 py-1.5 text-left font-bold">Guard Name</th>
                <th className="border border-black px-2 py-1.5 text-left font-bold w-24">Badge ID</th>
                <th className="border border-black px-2 py-1.5 text-left font-bold w-32">Phone</th>
                <th className="border border-black px-2 py-1.5 text-left font-bold w-28">Shift Type</th>
              </tr>
            </thead>
            <tbody>
              {printRosterRows.length === 0 && (
                <tr>
                  <td colSpan={5} className="border border-black px-2 py-3 text-center text-slate-500">
                    No duty assignments found for the selected date and shift.
                  </td>
                </tr>
              )}
              {printRosterRows.map((row, i) =>
                row.type === 'header' ? (
                  <tr key={`point-${row.point}-${i}`}>
                    <td
                      colSpan={5}
                      className="border border-black bg-slate-50 px-2 py-1 font-bold uppercase tracking-wide"
                    >
                      {row.point}{' '}
                      <span className="font-normal normal-case">({row.count} guard{row.count !== 1 ? 's' : ''})</span>
                    </td>
                  </tr>
                ) : (
                  <tr key={row.assignment.id}>
                    <td className="border border-black px-2 py-1 text-center">{row.sn}</td>
                    <td className="border border-black px-2 py-1 font-semibold">
                      {row.assignment.guard.fullName}
                      {row.assignment.excused ? ' (Excused)' : ''}
                    </td>
                    <td className="border border-black px-2 py-1">{row.assignment.guard.badgeId}</td>
                    <td className="border border-black px-2 py-1">{row.assignment.guard.phone || '—'}</td>
                    <td className="border border-black px-2 py-1">
                      {row.assignment.guard.shiftType === 'DAY'
                        ? 'Day'
                        : row.assignment.guard.shiftType === 'NIGHT'
                          ? 'Night'
                          : row.assignment.guard.shiftType === 'OUTSIDE'
                            ? 'Outside'
                            : 'Both'}
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
          <p className="mt-2 text-[10px] text-slate-600">
            Total: {filteredAssignments.length} guard{filteredAssignments.length !== 1 ? 's' : ''}
            {selectedShiftObj
              ? ` · Shift: ${selectedShiftObj.name} (${selectedShiftObj.startTime} - ${selectedShiftObj.endTime})`
              : ''}
          </p>
        </div>

        {/* Printable Official Sign-Off Footer */}
        <div className="hidden print:block pt-12 text-xs text-black border-t border-slate-300 mt-8">
          <div className="grid grid-cols-3 gap-8">
            <div className="space-y-12">
              <p className="font-bold">Prepared By: (Shift Supervisor)</p>
              <div className="border-t border-black pt-1">
                <p>Signature & Date</p>
              </div>
            </div>
            <div className="space-y-12">
              <p className="font-bold">Verified By: (Duty Officer)</p>
              <div className="border-t border-black pt-1">
                <p>Signature & Date</p>
              </div>
            </div>
            <div className="space-y-12">
              <p className="font-bold">Approved By: (Head of Security)</p>
              <div className="border-t border-black pt-1">
                <p>Signature & Date</p>
              </div>
            </div>
          </div>
          <p className="text-center text-[10px] text-slate-500 mt-8">
            PCC SecOps · Pentecost Convention Centre, Gomoa Fetteh · Official Security Document
          </p>
        </div>

        {/* Floating Back to Top Button */}
        {showBackToTop && (
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="print:hidden fixed bottom-6 right-5 z-30 inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-slate-900/90 dark:bg-white/90 text-white dark:text-slate-900 text-xs font-semibold shadow-lg backdrop-blur-md hover:scale-105 transition-all cursor-pointer"
            title="Back to top"
          >
            <ArrowUp className="w-3.5 h-3.5" />
            <span>Top</span>
          </button>
        )}

        {/* Regular Web Footer */}
        <footer className="print:hidden text-center text-xs text-slate-400 dark:text-slate-500 pt-8 pb-4 space-y-1">
          <p className="font-medium">
            Pentecost Convention Centre · Security Operations Unit
          </p>
          <p className="text-[11px]">
            Daily Duty Assignments · Real-time operational data
          </p>
        </footer>
      </main>

      {/* Guard Snapshot Modal */}
      <Dialog open={!!detailAssignment} onOpenChange={(open) => !open && setDetailAssignment(null)}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          {detailAssignment && (() => {
            const g = detailAssignment.guard
            const att = attendanceMap[g.id]
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="text-base font-bold text-slate-900 dark:text-white">
                    {g.fullName}
                  </DialogTitle>
                  <DialogDescription className="text-xs font-mono text-slate-500">
                    {g.badgeId}{g.designation ? ` · ${g.designation}` : ''}
                  </DialogDescription>
                </DialogHeader>
                <div className="flex items-center gap-4 py-2">
                  <div className="w-20 h-20 rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 flex items-center justify-center">
                    {g.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={g.photoUrl} alt={g.fullName} className="w-full h-full object-cover object-[50%_10%]" />
                    ) : (
                      <span className="text-lg font-bold text-slate-500">
                        {g.fullName.split(' ').filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5 text-xs">
                    <p className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200 font-semibold">
                      <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="truncate">{detailAssignment.dutyPoint.name}</span>
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      Shift: <strong className="text-slate-700 dark:text-slate-200">{detailAssignment.shift.name || g.shiftType}</strong>
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      Check-In:{' '}
                      <strong className="text-slate-700 dark:text-slate-200">
                        {att?.inTime
                          ? `${new Date(att.inTime).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}${att.status === 'LATE' && att.minutesLate ? ` (${att.minutesLate}m late)` : ''}`
                          : att?.status || (isTodaySelected ? 'Pending' : '—')}
                      </strong>
                    </p>
                    {detailAssignment.excused && (
                      <p className="text-violet-600 dark:text-violet-400 font-semibold">
                        Excused{detailAssignment.excuseReason ? ` — ${detailAssignment.excuseReason}` : ''}
                      </p>
                    )}
                  </div>
                </div>
                {g.phone && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-slate-600 dark:text-slate-300">{g.phone}</span>
                    <a
                      href={`tel:${g.phone}`}
                      className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <Phone className="w-3.5 h-3.5" /> Call Guard
                    </a>
                  </div>
                )}
              </>
            )
          })()}
        </DialogContent>
      </Dialog>
    </div>
  )
}
