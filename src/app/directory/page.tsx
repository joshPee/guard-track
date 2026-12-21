'use client'

import { useEffect, useState, useMemo, useCallback } from 'react'
import Image from 'next/image'
import { useSession, signIn, signOut } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
  Shield,
  Calendar,
  Download,
  Printer,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  LayoutGrid,
  List,
  X,
  Save,
  Wand2,
  CheckCircle2,
  AlertCircle,

  Building2,
  CheckCheck,
  ArrowLeftRight,
  User,
  CalendarX,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  History,
  AlertTriangle,
  ClipboardList,
  ShieldAlert,
  Trash2,
  ArrowUp,
} from 'lucide-react'
import { PortalNavbar } from '@/components/PortalNavbar'
import { GuardCard } from '@/components/GuardCard'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

interface Guard {
  id: string
  fullName: string
  badgeId: string
  phone: string | null
  photoUrl: string | null
  shiftType: string
  designation: string | null
  excludeFromDuty: boolean
  defaultDutyPointId: string | null
  defaultDutyPoint: { id: string; name: string } | null
  startDate: string | null
}

interface DutyPoint {
  id: string
  name: string
  isActive?: boolean
  requiredGuards?: number | null
}

interface Shift {
  id: string
  name: string
  startTime: string
  endTime: string
}

interface DailyAssignment {
  id: string
  guardId: string
  dutyPointId: string
  dutyPoint: { id?: string; name: string }
  shift: { id?: string; name: string }
  date: string
}

// Isaac Owusu Awortwe (GT-055, Snr Supervisor) also serves as a duty guard
// and must remain assignable despite his supervisory designation.
const DUTY_EXEMPT_BADGES = new Set(['GT-055'])

function isNonDutyGuard(guard: Pick<Guard, 'badgeId' | 'excludeFromDuty' | 'designation'>): boolean {
  if (guard.excludeFromDuty) return true
  if (guard.badgeId && DUTY_EXEMPT_BADGES.has(guard.badgeId)) return false
  const d = (guard.designation || '').toLowerCase().trim()
  return (
    d.includes('2ic') ||
    d.includes('2 i/c') ||
    d.includes('snr supervisor') ||
    d.includes('senior supervisor')
  )
}

// POST assignments using the logged-in supervisor session
async function postDailyAssignments(body: unknown): Promise<Response> {
  return fetch('/api/daily-assignments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export default function GuardDirectoryPage() {
  const router = useRouter()
  const { data: session, status: sessionStatus } = useSession()
  const canAssign = session?.user?.role === 'SUPERVISOR'
  const supervisorScope = session?.user?.shiftScope || null
  const [greeting, setGreeting] = useState('Good day')
  const [guards, setGuards] = useState<Guard[]>([])
  const [dutyPoints, setDutyPoints] = useState<DutyPoint[]>([])
  const [shifts, setShifts] = useState<Shift[]>([])
  const [dailyAssignments, setDailyAssignments] = useState<DailyAssignment[]>([])
  const [excusedMap, setExcusedMap] = useState<Record<string, { type: string; reason: string | null }>>({})
  const [searchQuery, setSearchQuery] = useState('')
  const [shiftTypeFilter, setShiftTypeFilter] = useState<'ALL' | 'DAY' | 'NIGHT' | 'OUTSIDE'>('ALL')
  const [selectedDutyPointFilter, setSelectedDutyPointFilter] = useState('ALL')
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split('T')[0])
  const [selectedShift, setSelectedShift] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  // Embedded supervisor login state
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [loginLoading, setLoginLoading] = useState(false)
  const [loginError, setLoginError] = useState('')
  const [showLoginPassword, setShowLoginPassword] = useState(false)
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid')

  // Assign Mode State
  const [assignMode, setAssignMode] = useState(false)
  const [assignmentsDraft, setAssignmentsDraft] = useState<Record<string, string>>({})
  const [modifiedGuards, setModifiedGuards] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState(false)
  const [copyingYesterday, setCopyingYesterday] = useState(false)

  // Shift Briefing Note & Incident Log State
  const [shiftNote, setShiftNote] = useState('')
  const [noteDraft, setNoteDraft] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [showBriefingBox, setShowBriefingBox] = useState(false)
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
  const [incidentModalOpen, setIncidentModalOpen] = useState(false)
  const [incidentForm, setIncidentForm] = useState({
    dutyPointName: '',
    guardName: '',
    severity: 'INFO' as 'INFO' | 'WARNING' | 'CRITICAL',
    summary: '',
  })
  const [savingIncident, setSavingIncident] = useState(false)
  const [showBackToTop, setShowBackToTop] = useState(false)

  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 400)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Batch Multi-Select State
  const [selectedGuardIds, setSelectedGuardIds] = useState<Set<string>>(new Set())
  const [batchDutyPointId, setBatchDutyPointId] = useState<string>('')

  // Guard Detail Drawer State
  const [selectedGuardForDetail, setSelectedGuardForDetail] = useState<Guard | null>(null)

  // Initial Parallel Data Fetching
  useEffect(() => {
    let isMounted = true

    async function initializeData() {
      try {
        setLoading(true)
        const [guardsRes, dutyPointsRes, shiftsRes] = await Promise.all([
          fetch('/api/guards?status=ACTIVE'),
          fetch('/api/duty-points'),
          fetch('/api/shifts'),
        ])

        if (!isMounted) return

        if (guardsRes.ok) {
          const gData = await guardsRes.json()
          setGuards(Array.isArray(gData) ? gData : [])
        }
        if (dutyPointsRes.ok) {
          const dpData = await dutyPointsRes.json()
          setDutyPoints(Array.isArray(dpData) ? dpData : [])
        }
        if (shiftsRes.ok) {
          const sData: Shift[] = await shiftsRes.json()
          setShifts(Array.isArray(sData) ? sData : [])
          if (sData.length > 0) {
            const day = sData.find((s) => s.name.toLowerCase().includes('day'))
            setSelectedShift(day ? day.id : sData[0].id)
          }
        }
      } catch (err) {
        console.error('Error initializing directory data:', err)
      } finally {
        if (isMounted) setLoading(false)
      }
    }

    initializeData()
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
      const res = await fetch(`/api/daily-assignments?date=${selectedDate}&shiftId=${selectedShift}`)
      if (res.ok) {
        const data = await res.json()
        setDailyAssignments(Array.isArray(data) ? data : [])
      }
    } catch (error) {
      console.error('Error fetching daily assignments:', error)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [selectedDate, selectedShift])

  useEffect(() => {
    if (selectedDate && selectedShift) {
      fetchDailyAssignments()
    }
  }, [selectedDate, selectedShift, fetchDailyAssignments])

  // Fetch shift briefing note & incident log for selected date & shift
  const fetchNotesAndIncidents = useCallback(async () => {
    if (!selectedDate || !selectedShift) return
    try {
      const [noteRes, incRes] = await Promise.all([
        fetch(`/api/shift-notes?date=${selectedDate}&shiftId=${selectedShift}`, { cache: 'no-store' }),
        fetch(`/api/incidents?date=${selectedDate}&shiftId=${selectedShift}`, { cache: 'no-store' }),
      ])
      if (noteRes.ok) {
        const noteData = await noteRes.json()
        setShiftNote(noteData?.note || '')
        setNoteDraft(noteData?.note || '')
      }
      if (incRes.ok) {
        const incData = await incRes.json()
        setIncidents(Array.isArray(incData) ? incData : [])
      }
    } catch {
      // Ignore transient fetch errors
    }
  }, [selectedDate, selectedShift])

  useEffect(() => {
    fetchNotesAndIncidents()
  }, [fetchNotesAndIncidents])

  const saveShiftNote = async () => {
    if (!selectedDate || !selectedShift) return
    setSavingNote(true)
    try {
      const res = await fetch('/api/shift-notes', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: selectedDate, shiftId: selectedShift, note: noteDraft }),
      })
      if (!res.ok) throw new Error('Failed to save note')
      const saved = await res.json()
      setShiftNote(saved.note || '')
      setNoteDraft(saved.note || '')
      toast.success(saved.note ? 'Shift briefing note saved!' : 'Shift briefing note cleared.')
    } catch {
      toast.error('Could not save shift briefing note.')
    } finally {
      setSavingNote(false)
    }
  }

  const submitIncident = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedDate || !selectedShift || !incidentForm.summary.trim()) return
    setSavingIncident(true)
    try {
      const res = await fetch('/api/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: selectedDate,
          shiftId: selectedShift,
          dutyPointName: incidentForm.dutyPointName || null,
          guardName: incidentForm.guardName || null,
          severity: incidentForm.severity,
          summary: incidentForm.summary,
        }),
      })
      if (!res.ok) throw new Error('Failed to log incident')
      setIncidentForm({ dutyPointName: '', guardName: '', severity: 'INFO', summary: '' })
      setIncidentModalOpen(false)
      toast.success('Incident logged for this shift.')
      await fetchNotesAndIncidents()
    } catch {
      toast.error('Failed to log incident.')
    } finally {
      setSavingIncident(false)
    }
  }

  const deleteIncident = async (id: string) => {
    try {
      const res = await fetch(`/api/incidents?id=${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Failed to delete')
      setIncidents((prev) => prev.filter((x) => x.id !== id))
      toast.success('Incident removed.')
    } catch {
      toast.error('Could not delete incident.')
    }
  }

  // Time-of-day greeting for the signed-in supervisor
  useEffect(() => {
    const hour = new Date().getHours()
    if (hour < 12) setGreeting('Good morning')
    else if (hour < 17) setGreeting('Good afternoon')
    else setGreeting('Good evening')
  }, [])

  // Fetch approved leave/excuses overlapping the selected date (shows "Excused" instead of "Unassigned")
  useEffect(() => {
    if (!selectedDate) return
    let cancelled = false
    const dayStart = new Date(selectedDate)
    dayStart.setHours(0, 0, 0, 0)
    const dayEnd = new Date(selectedDate)
    dayEnd.setHours(23, 59, 59, 999)

    Promise.all([
      fetch('/api/leave?status=APPROVED')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      selectedShift
        ? fetch(`/api/attendance?date=${selectedDate}&shiftId=${selectedShift}`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([data, records]) => {
        if (cancelled) return
        const map: Record<string, { type: string; reason: string | null }> = {}
        if (data?.records) {
          data.records.forEach((r: any) => {
            const s = new Date(r.startDate)
            const e = new Date(r.endDate)
            e.setHours(23, 59, 59, 999)
            if (s <= dayEnd && e >= dayStart && !map[r.guardId]) {
              map[r.guardId] = { type: r.type, reason: r.reason }
            }
          })
        }
        // AWOL attendance records override — "excused without permission" is not an approved excuse
        if (Array.isArray(records)) {
          records.forEach((r: any) => {
            if (r.status === 'AWOL' && r.guardId) {
              map[r.guardId] = { type: 'AWOL', reason: r.remarks || 'Without permission' }
            }
          })
        }
        setExcusedMap(map)
      })
    return () => {
      cancelled = true
    }
  }, [selectedDate, selectedShift])

  // Helper map: Guard ID -> Current Assigned Duty Point
  const assignmentMap = useMemo(() => {
    const map = new Map<string, { dutyPointId: string; dutyPointName: string }>()
    dailyAssignments.forEach((a) => {
      map.set(a.guardId, {
        dutyPointId: a.dutyPointId,
        dutyPointName: a.dutyPoint?.name || 'Assigned',
      })
    })
    return map
  }, [dailyAssignments])

  // Filter Guards with Memoization
  const filteredGuards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const selectedShiftObj = shifts.find((s) => s.id === selectedShift)
    const isDayShift = selectedShiftObj?.name.toLowerCase().includes('day') ?? true
    const scopedType = canAssign && (supervisorScope === 'DAY' || supervisorScope === 'NIGHT') ? supervisorScope : null

    return guards.filter((guard) => {
      // Non-duty staff (e.g. 2IC, Snr Supervisor, excludeFromDuty) never appear on the directory
      if (isNonDutyGuard(guard)) return false

      // Search matching (name, badge ID, phone)
      const matchesSearch =
        q === '' ||
        guard.fullName.toLowerCase().includes(q) ||
        guard.badgeId.toLowerCase().includes(q) ||
        (guard.phone && guard.phone.includes(q))

      // In assign mode: filter guards suitable for this shift (DAY, NIGHT or BOTH)
      if (assignMode) {
        const matchesShift = isDayShift
          ? guard.shiftType === 'DAY' || guard.shiftType === 'BOTH'
          : guard.shiftType === 'NIGHT' || guard.shiftType === 'BOTH'
        return matchesSearch && matchesShift
      }

      // Shift type filter — scoped supervisors are locked to their shift's guards (incl. BOTH);
      // guards with shiftType === 'OUTSIDE' never appear on Day/Night rosters unless explicitly filtered
      const matchesShiftType = scopedType
        ? guard.shiftType === scopedType || guard.shiftType === 'BOTH'
        : shiftTypeFilter === 'ALL'
          ? guard.shiftType !== 'OUTSIDE'
          : guard.shiftType === shiftTypeFilter

      // Duty point filter
      const assigned = assignmentMap.get(guard.id)
      const matchesDutyPoint =
        selectedDutyPointFilter === 'ALL' ||
        (selectedDutyPointFilter === 'UNASSIGNED' && !assigned) ||
        (assigned && assigned.dutyPointName === selectedDutyPointFilter)

      return matchesSearch && matchesShiftType && matchesDutyPoint
    })
  }, [guards, searchQuery, assignMode, shifts, selectedShift, shiftTypeFilter, selectedDutyPointFilter, assignmentMap, canAssign, supervisorScope])

  const isAllSelected = useMemo(() => {
    return filteredGuards.length > 0 && filteredGuards.every((g) => selectedGuardIds.has(g.id))
  }, [filteredGuards, selectedGuardIds])

  // Quick date navigator helpers
  const handleDateShift = useCallback((deltaDays: number) => {
    const cur = new Date(selectedDate)
    cur.setDate(cur.getDate() + deltaDays)
    setSelectedDate(cur.toISOString().split('T')[0])
  }, [selectedDate])

  const setDatePreset = useCallback((preset: 'today' | 'yesterday' | 'tomorrow') => {
    const d = new Date()
    if (preset === 'yesterday') d.setDate(d.getDate() - 1)
    if (preset === 'tomorrow') d.setDate(d.getDate() + 1)
    setSelectedDate(d.toISOString().split('T')[0])
  }, [])

  // Shared gate: batch actions require supervisor login
  const requireAssignAccess = useCallback((): boolean => {
    if (canAssign) return true
    if (sessionStatus === 'unauthenticated') {
      toast.error('Sign in with a supervisor account to assign duties.', 'Login Required')
      router.push('/login')
    } else {
      toast.error('Only supervisor accounts can assign duties.', 'Access Denied')
    }
    return false
  }, [canAssign, sessionStatus, router])

  // Toggle Assign Mode & Initialize Draft — requires a supervisor login
  const toggleAssignMode = useCallback(() => {
    if (!assignMode) {
      if (sessionStatus === 'loading') return
      if (!requireAssignAccess()) return
      // Entering assign mode: build initial draft dictionary from current daily assignments
      const draft: Record<string, string> = {}
      dailyAssignments.forEach((a) => {
        draft[a.guardId] = a.dutyPointId
      })
      setAssignmentsDraft(draft)
      setModifiedGuards(new Set())
    } else {
      // Exiting assign mode: discard unsaved changes
      setModifiedGuards(new Set())
    }
    setAssignMode(!assignMode)
  }, [assignMode, dailyAssignments, requireAssignAccess])

  // Live understaffed duty points check while in Assign Mode
  const liveUncoveredPosts = useMemo(() => {
    if (!assignMode || dutyPoints.length === 0) return []
    const shiftObj = shifts.find((s) => s.id === selectedShift)
    const isDay = shiftObj?.name.toLowerCase().includes('day') ?? true
    const isExcluded = (name: string) => {
      const n = name.toLowerCase()
      return n.includes('off duty') || n.includes('off day') || n.includes('outside')
    }
    const countsByDpId = new Map<string, number>()
    guards.forEach((g) => {
      if (isNonDutyGuard(g) || g.shiftType === 'OUTSIDE') return
      const matchesShift = isDay
        ? g.shiftType === 'DAY' || g.shiftType === 'BOTH'
        : g.shiftType === 'NIGHT' || g.shiftType === 'BOTH'
      if (!matchesShift) return
      const val = assignmentsDraft[g.id]
      if (!val || val === 'unassigned' || val.startsWith('excused:')) return
      countsByDpId.set(val, (countsByDpId.get(val) || 0) + 1)
    })

    return dutyPoints
      .filter((dp) => dp.isActive !== false && !isExcluded(dp.name))
      .filter((dp) => (countsByDpId.get(dp.id) || 0) < (dp.requiredGuards ?? 1))
      .map((dp) => ({
        id: dp.id,
        name: dp.name,
        assigned: countsByDpId.get(dp.id) || 0,
        required: dp.requiredGuards ?? 1,
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [assignMode, dutyPoints, guards, shifts, selectedShift, assignmentsDraft])

  // Copy previous day's roster for the selected shift into the draft
  const copyYesterdayRoster = useCallback(async () => {
    if (!selectedDate || !selectedShift || copyingYesterday) return
    setCopyingYesterday(true)
    try {
      const d = new Date(selectedDate)
      d.setDate(d.getDate() - 1)
      const yesterdayStr = d.toISOString().split('T')[0]
      const res = await fetch(`/api/daily-assignments?date=${yesterdayStr}&shiftId=${selectedShift}`)
      if (!res.ok) throw new Error('Failed to load previous day roster')
      const prevList: DailyAssignment[] = await res.json()
      if (!Array.isArray(prevList) || prevList.length === 0) {
        toast.info(`No assignments found for ${yesterdayStr} on this shift.`)
        return
      }

      const eligibleIds = new Set(filteredGuards.map((g) => g.id))
      const newDraft = { ...assignmentsDraft }
      const newModified = new Set(modifiedGuards)
      let applied = 0

      prevList.forEach((a) => {
        if (eligibleIds.has(a.guardId) && a.dutyPointId) {
          newDraft[a.guardId] = a.dutyPointId
          newModified.add(a.guardId)
          applied++
        }
      })

      setAssignmentsDraft(newDraft)
      setModifiedGuards(newModified)
      if (applied > 0) {
        toast.success(`Copied ${applied} assignments from ${yesterdayStr}. Click Save All to confirm!`)
      } else {
        toast.info('No matching guards to copy from previous day.')
      }
    } catch {
      toast.error('Failed to copy previous day roster.')
    } finally {
      setCopyingYesterday(false)
    }
  }, [selectedDate, selectedShift, copyingYesterday, filteredGuards, assignmentsDraft, modifiedGuards])

  // Update a single guard's assignment in draft
  const updateAssignment = useCallback((guardId: string, dutyPointId: string) => {
    setAssignmentsDraft((prev) => ({ ...prev, [guardId]: dutyPointId }))
    setModifiedGuards((prev) => {
      const next = new Set(prev)
      next.add(guardId)
      return next
    })
  }, [])

  // Auto-Fill Default Posts for guards who have a defaultDutyPoint
  const autoAssignDefaults = useCallback(() => {
    let appliedCount = 0
    const newDraft = { ...assignmentsDraft }
    const newModified = new Set(modifiedGuards)

    filteredGuards.forEach((guard) => {
      // If guard has a default duty point and is currently unassigned in draft
      if (guard.defaultDutyPointId && !newDraft[guard.id]) {
        newDraft[guard.id] = guard.defaultDutyPointId
        newModified.add(guard.id)
        appliedCount++
      }
    })

    setAssignmentsDraft(newDraft)
    setModifiedGuards(newModified)

    if (appliedCount > 0) {
      toast.success(`Auto-assigned ${appliedCount} guards to their default duty posts!`)
    } else {
      toast.info('No additional guards with default posts to assign.')
    }
  }, [assignmentsDraft, modifiedGuards, filteredGuards])

  // Find off duty duty point
  const offDutyDp = useMemo(() => {
    return dutyPoints.find(
      (dp) => dp.id === 'off-duty' || dp.name.toLowerCase().includes('off duty') || dp.name.toLowerCase().includes('off day')
    )
  }, [dutyPoints])

  // Sorted duty points prioritizing Off Duty & Outside Deployment at the top
  const sortedDutyPoints = useMemo(() => {
    return [...dutyPoints].sort((a, b) => {
      const aOff = a.id === 'off-duty' || a.name.toLowerCase().includes('off duty')
      const bOff = b.id === 'off-duty' || b.name.toLowerCase().includes('off duty')
      if (aOff && !bOff) return -1
      if (!aOff && bOff) return 1

      const aOut = a.id === 'outside-deployment' || a.name.toLowerCase().includes('outside')
      const bOut = b.id === 'outside-deployment' || b.name.toLowerCase().includes('outside')
      if (aOut && !bOut) return -1
      if (!aOut && bOut) return 1

      return a.name.localeCompare(b.name)
    })
  }, [dutyPoints])

  // Mark all unassigned guards on this roster as Off Duty with one click
  const markAllUnassignedOffDuty = useCallback(() => {
    if (!offDutyDp) {
      toast.error('Off Duty duty point not found')
      return
    }
    let appliedCount = 0
    const newDraft = { ...assignmentsDraft }
    const newModified = new Set(modifiedGuards)

    filteredGuards.forEach((guard) => {
      if (!newDraft[guard.id] || newDraft[guard.id] === 'unassigned') {
        newDraft[guard.id] = offDutyDp.id
        newModified.add(guard.id)
        appliedCount++
      }
    })

    setAssignmentsDraft(newDraft)
    setModifiedGuards(newModified)

    if (appliedCount > 0) {
      toast.success(`Marked ${appliedCount} unassigned guards as Off Duty!`)
    } else {
      toast.info('No unassigned guards to mark.')
    }
  }, [offDutyDp, assignmentsDraft, modifiedGuards, filteredGuards])

  // Save Assignments via Batch Transaction API
  const saveAssignments = useCallback(async () => {
    if (modifiedGuards.size === 0) {
      setAssignMode(false)
      return
    }

    setSaving(true)
    try {
      const EXCUSE_LABELS: Record<string, string> = {
        SICK: 'Sick / Ill',
        PERMISSION: 'Permission Granted',
        NO_PERMISSION: 'Without Permission',
        OTHER: 'Other',
      }

      // Split modified guards into post assignments vs excuse-duty selections
      const excusedEntries = Array.from(modifiedGuards)
        .map((guardId) => ({ guardId, val: assignmentsDraft[guardId] || '' }))
        .filter((e) => e.val.startsWith('excused:'))

      // "Excused without permission" is not a real excuse — mark the guard AWOL
      // in attendance instead of creating an approved leave record.
      const awolEntries = excusedEntries.filter((e) => e.val === 'excused:NO_PERMISSION')
      const leaveExcusedEntries = excusedEntries.filter((e) => e.val !== 'excused:NO_PERMISSION')

      // Construct batch array for only modified guards.
      // Excused guards KEEP their current post assignment so the duty point
      // stays occupied on the roster (marked "Excused" instead of vacant).
      const batchPayload = Array.from(modifiedGuards).map((guardId) => {
        const val = assignmentsDraft[guardId] || ''
        return {
          guardId,
          dutyPointId: val.startsWith('excused:') ? assignmentMap.get(guardId)?.dutyPointId || '' : val,
          shiftId: selectedShift,
          date: selectedDate,
        }
      })

      const res = await postDailyAssignments({ batch: batchPayload })

      if (res.status === 401) {
        toast.error('Your session expired — please sign in again.', 'Login Required')
        router.push('/login')
        return
      }
      if (!res.ok) {
        throw new Error('Server returned error while saving assignments')
      }

      // Create approved EXCUSED leave records for excused guards
      let excusedCount = 0
      for (const e of leaveExcusedEntries) {
        const reasonKey = e.val.split(':')[1] || 'OTHER'
        const leaveRes = await fetch('/api/leave', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            guardId: e.guardId,
            type: 'EXCUSED',
            startDate: selectedDate,
            endDate: selectedDate,
            reason: EXCUSE_LABELS[reasonKey] || 'Excused',
            status: 'APPROVED',
          }),
        })
        if (leaveRes.ok) excusedCount++
      }

      // Mark AWOL attendance records for "excused without permission" guards
      let awolCount = 0
      for (const e of awolEntries) {
        const dutyPointId = assignmentMap.get(e.guardId)?.dutyPointId || dutyPoints[0]?.id
        if (!dutyPointId) continue
        const attRes = await fetch('/api/attendance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            guardId: e.guardId,
            shiftId: selectedShift,
            dutyPointId,
            shiftDate: selectedDate,
            status: 'AWOL',
            remarks: 'Excused without permission',
          }),
        })
        if (attRes.ok) awolCount++
      }

      // Reflect excuses immediately without waiting for the leave refetch
      if (excusedEntries.length > 0) {
        setExcusedMap((prev) => {
          const next = { ...prev }
          for (const e of excusedEntries) {
            next[e.guardId] = e.val === 'excused:NO_PERMISSION'
              ? { type: 'AWOL', reason: 'Without permission' }
              : {
                  type: 'EXCUSED',
                  reason: EXCUSE_LABELS[e.val.split(':')[1] || 'OTHER'] || 'Excused',
                }
          }
          return next
        })
      }

      await fetchDailyAssignments(true)
      setAssignMode(false)
      setModifiedGuards(new Set())
      toast.success(
        `Saved ${batchPayload.length} updates${excusedCount ? ` including ${excusedCount} excuse${excusedCount !== 1 ? 's' : ''}` : ''}${awolCount ? ` and ${awolCount} AWOL` : ''}!`,
        'Roster Saved'
      )
    } catch (error) {
      console.error('Error saving assignments:', error)
      toast.error('Failed to save assignments. Please try again.')
    } finally {
      setSaving(false)
    }
  }, [modifiedGuards, assignmentsDraft, selectedShift, selectedDate, fetchDailyAssignments, assignmentMap, dutyPoints])

  // KPI Statistics
  const stats = useMemo(() => {
    const dutyGuards = guards.filter((g) => !isNonDutyGuard(g))
    const shiftGuards = dutyGuards.filter((g) => g.shiftType !== 'OUTSIDE')
    const dayGuards = dutyGuards.filter((g) => g.shiftType === 'DAY' || g.shiftType === 'BOTH').length
    const nightGuards = dutyGuards.filter((g) => g.shiftType === 'NIGHT' || g.shiftType === 'BOTH').length
    const offDutyCount = dailyAssignments.filter((a) =>
      a.dutyPoint?.name?.toLowerCase().includes('off duty') || a.dutyPoint?.name?.toLowerCase().includes('off day')
    ).length
    const outsideGuardIds = new Set<string>(
      dutyGuards.filter((g) => g.shiftType === 'OUTSIDE').map((g) => g.id)
    )
    dailyAssignments.forEach((a) => {
      if (
        a.dutyPoint?.name?.toLowerCase().includes('outside deployment') ||
        a.dutyPoint?.name?.toLowerCase().includes('outside')
      ) {
        outsideGuardIds.add(a.guardId)
      }
    })
    const outsideAssignedCount = dailyAssignments.filter((a) =>
      a.dutyPoint?.name?.toLowerCase().includes('outside deployment') || a.dutyPoint?.name?.toLowerCase().includes('outside')
    ).length
    const campusCount = Math.max(0, dailyAssignments.length - offDutyCount - outsideAssignedCount)
    return {
      total: shiftGuards.length,
      filtered: filteredGuards.length,
      dayGuards,
      nightGuards,
      assignedCount: dailyAssignments.length,
      offDutyCount,
      outsideCount: outsideGuardIds.size,
      campusCount,
    }
  }, [guards, filteredGuards.length, dailyAssignments])

  // CSV Export
  const exportCSV = useCallback(() => {
    const headers = ['Guard Name', 'Badge ID', 'Phone', 'Shift Type', 'Assigned Duty Point', 'Default Duty Point', 'Start Date']
    const rows = filteredGuards.map((g) => {
      const assigned = assignmentMap.get(g.id)?.dutyPointName || 'Unassigned'
      const defaultPoint = g.defaultDutyPoint?.name || 'None'
      const shiftTypeLabel =
        g.shiftType === 'DAY'
          ? 'Day Shift'
          : g.shiftType === 'NIGHT'
            ? 'Night Shift'
            : g.shiftType === 'OUTSIDE'
              ? 'Outside Deployment'
              : 'Both Shifts'
      const startDate = g.startDate ? new Date(g.startDate).toLocaleDateString() : 'N/A'
      return [
        `"${g.fullName}"`,
        `"${g.badgeId}"`,
        `"${g.phone || 'N/A'}"`,
        `"${shiftTypeLabel}"`,
        `"${assigned}"`,
        `"${defaultPoint}"`,
        `"${startDate}"`,
      ]
    })

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `pcc-guard-directory-${selectedDate}.csv`
    a.click()
    window.URL.revokeObjectURL(url)
  }, [filteredGuards, assignmentMap, selectedDate])

  // Print handler
  const handlePrint = useCallback(() => {
    window.print()
  }, [])

  const selectedShiftObj = useMemo(() => shifts.find((s) => s.id === selectedShift), [shifts, selectedShift])
  const isDayShift = useMemo(() => selectedShiftObj?.name.toLowerCase().includes('day') ?? true, [selectedShiftObj])

  // Supervisor shift scoping: DAY/NIGHT-scoped supervisors are locked to their shift
  const scopedShiftId = useMemo(() => {
    if (!canAssign || (supervisorScope !== 'DAY' && supervisorScope !== 'NIGHT')) return null
    const needle = supervisorScope === 'DAY' ? 'day' : 'night'
    return shifts.find((s) => s.name.toLowerCase().includes(needle))?.id || null
  }, [canAssign, supervisorScope, shifts])
  const visibleShifts = useMemo(
    () => (scopedShiftId ? shifts.filter((s) => s.id === scopedShiftId) : shifts),
    [shifts, scopedShiftId]
  )

  // Auto-select the supervisor's scoped shift while in assign mode
  useEffect(() => {
    if (scopedShiftId && selectedShift !== scopedShiftId) {
      setSelectedShift(scopedShiftId)
    }
  }, [scopedShiftId, selectedShift])

  // Get initials for fallback avatar
  const getInitials = useCallback((name: string) => {
    return name
      .split(' ')
      .filter(Boolean)
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase()
  }, [])

  // Batch Multi-Select Handlers
  const toggleGuardSelection = useCallback((guardId: string) => {
    setSelectedGuardIds((prev) => {
      const next = new Set(prev)
      if (next.has(guardId)) {
        next.delete(guardId)
      } else {
        next.add(guardId)
      }
      return next
    })
  }, [])

  const toggleSelectAll = useCallback(() => {
    if (isAllSelected) {
      setSelectedGuardIds(new Set())
    } else {
      setSelectedGuardIds(new Set(filteredGuards.map((g) => g.id)))
    }
  }, [isAllSelected, filteredGuards])

  const selectAllFiltered = useCallback(() => {
    setSelectedGuardIds(new Set(filteredGuards.map((g) => g.id)))
  }, [filteredGuards])

  const selectUnassignedFiltered = useCallback(() => {
    const unassignedIds = new Set<string>()
    filteredGuards.forEach((g) => {
      const assigned = assignMode
        ? assignmentsDraft[g.id]
        : assignmentMap.get(g.id)?.dutyPointId
      if (!assigned || assigned === 'unassigned') {
        unassignedIds.add(g.id)
      }
    })
    setSelectedGuardIds(unassignedIds)
    if (unassignedIds.size === 0) {
      toast.info('No unassigned guards in the current view.')
    } else {
      toast.info(`Selected ${unassignedIds.size} unassigned guards.`)
    }
  }, [filteredGuards, assignMode, assignmentsDraft, assignmentMap])

  const clearSelection = useCallback(() => {
    setSelectedGuardIds(new Set())
  }, [])

  const applyBatchAssignment = useCallback(() => {
    if (!batchDutyPointId || selectedGuardIds.size === 0) return

    if (!requireAssignAccess()) return

    // Ensure assignMode is enabled so user can see and save changes
    if (!assignMode) {
      const draft: Record<string, string> = {}
      dailyAssignments.forEach((a) => {
        draft[a.guardId] = a.dutyPointId
      })
      setAssignmentsDraft(draft)
      setAssignMode(true)
    }

    const newDraft = { ...assignmentsDraft }
    const newModified = new Set(modifiedGuards)
    const targetPoint = sortedDutyPoints.find((dp) => dp.id === batchDutyPointId)
    const targetName = batchDutyPointId === 'unassigned' ? 'Unassigned' : (targetPoint?.name || 'Selected Post')

    selectedGuardIds.forEach((guardId) => {
      newDraft[guardId] = batchDutyPointId
      newModified.add(guardId)
    })

    setAssignmentsDraft(newDraft)
    setModifiedGuards(newModified)
    toast.success(`Assigned ${selectedGuardIds.size} guards to "${targetName}". Click Save Changes to confirm!`)
    setSelectedGuardIds(new Set())
  }, [batchDutyPointId, selectedGuardIds, assignMode, dailyAssignments, assignmentsDraft, modifiedGuards, sortedDutyPoints, requireAssignAccess])

  const applyBatchOffDuty = useCallback(() => {
    if (!offDutyDp || selectedGuardIds.size === 0) return
    if (!requireAssignAccess()) return

    if (!assignMode) {
      const draft: Record<string, string> = {}
      dailyAssignments.forEach((a) => {
        draft[a.guardId] = a.dutyPointId
      })
      setAssignmentsDraft(draft)
      setAssignMode(true)
    }

    const newDraft = { ...assignmentsDraft }
    const newModified = new Set(modifiedGuards)

    selectedGuardIds.forEach((guardId) => {
      newDraft[guardId] = offDutyDp.id
      newModified.add(guardId)
    })

    setAssignmentsDraft(newDraft)
    setModifiedGuards(newModified)
    toast.success(`Marked ${selectedGuardIds.size} guards as Off Duty. Click Save Changes to confirm!`)
    setSelectedGuardIds(new Set())
  }, [offDutyDp, selectedGuardIds, assignMode, dailyAssignments, assignmentsDraft, modifiedGuards, requireAssignAccess])

  // Swap duty points between exactly 2 selected guards
  const swapPosts = useCallback(() => {
    if (selectedGuardIds.size !== 2) {
      toast.error('Please select exactly 2 guards to swap their posts')
      return
    }

    const guardIds = Array.from(selectedGuardIds)
    const [guardId1, guardId2] = guardIds

    // Get current assignments for both guards
    const assignment1 = assignMode
      ? assignmentsDraft[guardId1] || assignmentMap.get(guardId1)?.dutyPointId
      : assignmentMap.get(guardId1)?.dutyPointId
    const assignment2 = assignMode
      ? assignmentsDraft[guardId2] || assignmentMap.get(guardId2)?.dutyPointId
      : assignmentMap.get(guardId2)?.dutyPointId

    // If either guard is unassigned, can't swap
    if (!assignment1 || !assignment2 || assignment1 === 'unassigned' || assignment2 === 'unassigned') {
      toast.error('Both guards must have assigned duty points to swap')
      return
    }

    // Ensure assignMode is enabled
    if (!assignMode) {
      if (!requireAssignAccess()) return
      const draft: Record<string, string> = {}
      dailyAssignments.forEach((a) => {
        draft[a.guardId] = a.dutyPointId
      })
      setAssignmentsDraft(draft)
      setAssignMode(true)
    }

    // Swap the assignments
    const newDraft = { ...assignmentsDraft }
    const newModified = new Set(modifiedGuards)

    newDraft[guardId1] = assignment2
    newDraft[guardId2] = assignment1
    newModified.add(guardId1)
    newModified.add(guardId2)

    setAssignmentsDraft(newDraft)
    setModifiedGuards(newModified)
    setSelectedGuardIds(new Set())

    // Get guard names for the success message
    const guard1 = guards.find((g) => g.id === guardId1)
    const guard2 = guards.find((g) => g.id === guardId2)
    const point1 = sortedDutyPoints.find((dp) => dp.id === assignment1)
    const point2 = sortedDutyPoints.find((dp) => dp.id === assignment2)

    toast.success(
      `Swapped posts: ${guard1?.fullName || 'Guard 1'} ↔ ${guard2?.fullName || 'Guard 2'}. Click Save Changes to confirm!`
    )
  }, [selectedGuardIds, assignMode, assignmentsDraft, assignmentMap, dailyAssignments, modifiedGuards, guards, sortedDutyPoints, requireAssignAccess])

  // Get recent assignment history for a guard (last 7 days)
  const getGuardRecentHistory = (guardId: string) => {
    // This would ideally come from an API, but for now we'll use current assignment
    const current = assignmentMap.get(guardId)
    return {
      currentPost: current?.dutyPointName || 'Unassigned',
      defaultPost: guards.find((g) => g.id === guardId)?.defaultDutyPoint?.name || 'None',
    }
  }

  // Embedded supervisor login handler
  const handleDirectoryLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginError('')
    setLoginLoading(true)
    try {
      const result = await signIn('credentials', {
        email: loginEmail,
        password: loginPassword,
        redirect: false,
      })
      if (result?.error) {
        setLoginError('Invalid email or password. Please try again.')
        toast.error('Authentication failed: Please check your credentials.', 'Sign In Error')
      } else {
        toast.success('Signed in successfully.', 'Welcome')
      }
      // On success the session updates and this page re-renders automatically
    } catch {
      setLoginError('An unexpected error occurred. Please try again.')
    } finally {
      setLoginLoading(false)
    }
  }

  // Unauthenticated visitors see the supervisor login screen
  if (sessionStatus === 'unauthenticated') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f5f7fb] dark:bg-slate-950 px-4 py-8">
        <div className="w-full max-w-[420px] bg-white dark:bg-slate-900 rounded-[24px] shadow-[0_20px_50px_rgba(15,23,42,0.08)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.5)] border border-slate-100 dark:border-slate-800 overflow-hidden">
          <div className="w-full h-1.5 flex">
            <div className="flex-1 bg-[#0b2d64]" />
            <div className="flex-1 bg-[#e5a823]" />
            <div className="flex-1 bg-[#cc1f2e]" />
          </div>
          <div className="p-7 sm:p-9">
            <div className="flex justify-center mb-5">
              <div className="w-[72px] h-[72px] rounded-2xl border border-slate-100 dark:border-slate-800 bg-white shadow-sm flex items-center justify-center p-3">
                <img src="/pcc.png" alt="PCC Logo" className="w-full h-full object-contain" />
              </div>
            </div>
            <div className="text-center mb-6">
              <h1 className="text-xl font-bold text-[#0c2b58] dark:text-white tracking-tight">
                Guard Directory & Assignment
              </h1>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-medium">
                Sign in with your supervisor credentials to continue
              </p>
            </div>

            {loginError && (
              <div className="mb-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <form onSubmit={handleDirectoryLogin} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-2">
                  EMAIL OR USERNAME
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <User className="h-4 w-4" />
                  </div>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="supervisor@pcc.gov.gh"
                    className="w-full h-12 pl-10 pr-4 bg-[#edf2f9] dark:bg-slate-800/80 border border-transparent focus:border-[#0b2d64]/40 focus:bg-white dark:focus:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 rounded-xl text-sm font-medium transition-all outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider mb-2">
                  PASSWORD
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <Lock className="h-4 w-4" />
                  </div>
                  <input
                    type={showLoginPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-12 pl-10 pr-10 bg-[#edf2f9] dark:bg-slate-800/80 border border-transparent focus:border-[#0b2d64]/40 focus:bg-white dark:focus:bg-slate-800 text-slate-900 dark:text-white placeholder-slate-400 rounded-xl text-sm font-medium transition-all outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword(!showLoginPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    tabIndex={-1}
                  >
                    {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={loginLoading}
                className="w-full h-12 bg-[#0b2d64] hover:bg-[#08224d] text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] disabled:opacity-50 transition-all"
              >
                {loginLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <span>Sign In to Directory</span>
                )}
              </button>
            </form>

            <p className="mt-6 text-center text-[11px] text-slate-400">
              Contact your administrator if you need an account.
            </p>
          </div>
        </div>
      </div>
    )
  }

  // Session still resolving — show a brief loader
  if (sessionStatus === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
      </div>
    )
  }

  // Directory & assignment is restricted to supervisor accounts
  if (session?.user?.role !== 'SUPERVISOR') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f5f7fb] dark:bg-slate-950 px-4 py-8">
        <div className="w-full max-w-[420px] bg-white dark:bg-slate-900 rounded-[24px] shadow-[0_20px_50px_rgba(15,23,42,0.08)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.5)] border border-slate-100 dark:border-slate-800 overflow-hidden text-center">
          <div className="w-full h-1.5 flex">
            <div className="flex-1 bg-[#0b2d64]" />
            <div className="flex-1 bg-[#e5a823]" />
            <div className="flex-1 bg-[#cc1f2e]" />
          </div>
          <div className="p-8">
            <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 flex items-center justify-center">
              <Shield className="h-7 w-7 text-rose-500" />
            </div>
            <h1 className="text-lg font-bold text-[#0c2b58] dark:text-white">Supervisor Access Only</h1>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              The guard directory and duty assignment portal is restricted to supervisor accounts.
              {session?.user?.name ? ` You are signed in as ${session.user.name} (${session.user.role}).` : ''}
            </p>
            <div className="mt-6 flex items-center justify-center gap-2">
              <Button variant="outline" size="sm" onClick={() => router.push('/dashboard')} className="text-xs">
                Go to Dashboard
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => signOut({ callbackUrl: '/login' })}
                className="text-xs text-slate-500"
              >
                Sign Out
              </Button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans overflow-x-clip">
      {/* Top Navbar */}
      <PortalNavbar />

      {/* Printable Official Header */}
      <div className="hidden print:block p-6 border-b border-slate-300 text-black">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 p-1 bg-white border border-slate-300 rounded-lg">
              <img src="/pcc.png" alt="PCC Logo" className="w-full h-full object-contain" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">PENTECOST CONVENTION CENTRE</h1>
              <p className="text-xs uppercase font-semibold text-slate-700">Security Personnel Directory & Deployment</p>
              <p className="text-[11px] text-slate-500">P.O. Box 2194, Accra - Ghana · Campus Security Unit</p>
            </div>
          </div>
          <div className="text-right text-xs">
            <p className="font-bold text-sm">DATE: {new Date(selectedDate).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
            <p className="font-semibold text-slate-700">SHIFT: {selectedShiftObj?.name || 'Selected Shift'}</p>
            <p className="text-slate-500 text-[10px] mt-1" suppressHydrationWarning>Printed: {new Date().toLocaleString()}</p>
          </div>
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 print:p-4 print:max-w-none pb-24">
        {/* Unified Hero Header & Actions */}
        <div className="print:hidden flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-5 sm:p-6 rounded-2xl bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white shadow-md border border-slate-800">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-500/20 text-blue-300 border border-blue-400/30">
              <Users className="w-3.5 h-3.5 text-blue-300" />
              <span>Guard Personnel Directory</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
              {greeting}
              {session?.user?.name ? `, ${session.user.name.trim().split(/\s+/)[0]}` : ''}
            </h2>
            <p className="text-xs text-slate-300 max-w-xl">
              Personnel directory &amp; deployment overview for{' '}
              {new Date(selectedDate).toLocaleDateString('en-GB', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}{' '}
              · {selectedShiftObj?.name || 'Selected Shift'}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={toggleAssignMode}
              variant={assignMode ? 'destructive' : 'default'}
              size="sm"
              className={`text-xs font-bold gap-1.5 shadow-xs ${assignMode
                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                : 'bg-blue-600 hover:bg-blue-700 text-white'
                }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>{assignMode ? 'Exit Assign' : 'Assign'}</span>
            </Button>
            {selectedGuardIds.size === 2 && (
              <Button
                onClick={swapPosts}
                variant="default"
                size="sm"
                className="bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold gap-1.5 shadow-xs"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>Swap Posts</span>
              </Button>
            )}
            <Button
              onClick={() => setShowBriefingBox((v) => !v)}
              variant="secondary"
              size="sm"
              className="bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-semibold gap-1.5"
              title="Edit Shift Briefing Note"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{shiftNote ? 'Briefing Note' : 'Add Note'}</span>
            </Button>
            <Button
              onClick={() => setIncidentModalOpen(true)}
              variant="secondary"
              size="sm"
              className="bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 border border-rose-400/30 text-xs font-semibold gap-1.5"
              title="Log a shift incident or occurrence"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Log Incident{incidents.length > 0 ? ` (${incidents.length})` : ''}</span>
            </Button>
            <Button
              onClick={exportCSV}
              variant="secondary"
              size="icon"
              className="bg-white/10 hover:bg-white/20 text-white border border-white/20 h-9 w-9"
              title="Export CSV"
            >
              <Download className="w-3.5 h-3.5" />
            </Button>
            <Button
              onClick={handlePrint}
              variant="secondary"
              size="icon"
              className="bg-white text-slate-900 hover:bg-slate-100 h-9 w-9"
              title="Print"
            >
              <Printer className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>

        {/* Assign Mode Banner Indicator */}
        {assignMode && (
          <div className="print:hidden relative rounded-2xl bg-white dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="h-1 w-full bg-gradient-to-r from-amber-500 via-orange-500 to-amber-400" />
            <div className="p-3.5 px-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-500/10 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 ring-1 ring-amber-500/20 flex items-center justify-center shrink-0">
                  <Shield className="w-4 h-4" />
                </div>
                <div className="text-xs min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                    <span>Assign Mode Active ({selectedShiftObj?.name || 'Selected Shift'})</span>
                    {scopedShiftId && supervisorScope && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {supervisorScope === 'DAY' ? 'Day shift only' : 'Night shift only'}
                      </span>
                    )}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    Change any guard&apos;s post below or select 2 guards to swap posts, then save from the bottom bar.
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60 shrink-0">
                {modifiedGuards.size} unsaved
              </span>
            </div>
            {/* Live Understaffed Duty Points Check */}
            <div className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs">
              {liveUncoveredPosts.length === 0 ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  All active duty points are covered
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300 font-semibold shrink-0">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {liveUncoveredPosts.length} Understaffed:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {liveUncoveredPosts.map((p) => (
                      <span
                        key={p.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800/60 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${p.assigned === 0 ? 'bg-rose-500' : 'bg-amber-500'}`} />
                        {p.name}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Filters and Search Toolbar */}
        <Card className="print:hidden border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900/90 rounded-2xl">
          <CardContent className="p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5 items-end">
              {/* Date Selector */}
              <div className="lg:col-span-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    Assignment Date
                  </Label>
                  {/* Preset Chips */}
                  <div className="flex items-center gap-1 text-[11px]">
                    <button
                      onClick={() => setDatePreset('yesterday')}
                      className="px-1.5 py-0.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      Yesterday
                    </button>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <button
                      onClick={() => setDatePreset('today')}
                      className="px-1.5 py-0.5 rounded font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                    >
                      Today
                    </button>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <button
                      onClick={() => setDatePreset('tomorrow')}
                      className="px-1.5 py-0.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      Tomorrow
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1">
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
                      onChange={(e) => setSelectedDate(e.target.value)}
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
                </div>
              </div>

              {/* Shift Selector */}
              <div className="lg:col-span-3 space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  {isDayShift ? (
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                  ) : (
                    <Moon className="w-3.5 h-3.5 text-indigo-400" />
                  )}
                  Shift Schedule
                </Label>
                <Select value={selectedShift} onValueChange={setSelectedShift}>
                  <SelectTrigger className="h-9 text-xs sm:text-sm bg-slate-50/70 dark:bg-slate-800/60 font-medium">
                    <SelectValue placeholder="Select shift..." />
                  </SelectTrigger>
                  <SelectContent>
                    {visibleShifts.map((shift) => (
                      <SelectItem key={shift.id} value={shift.id} className="text-xs sm:text-sm">
                        <div className="flex items-center gap-2">
                          {shift.name.toLowerCase().includes('day') ? (
                            <Sun className="w-3.5 h-3.5 text-amber-500" />
                          ) : (
                            <Moon className="w-3.5 h-3.5 text-indigo-400" />
                          )}
                          <span className="font-semibold">{shift.name}</span>
                          <span className="text-slate-400 text-xs">({shift.startTime} - {shift.endTime})</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Guard Shift Type (Only when not in assign mode) */}
              {!assignMode ? (
                <div className="lg:col-span-2 space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    Guard Type
                  </Label>
                  <Select
                    value={canAssign && (supervisorScope === 'DAY' || supervisorScope === 'NIGHT') ? supervisorScope : shiftTypeFilter}
                    onValueChange={(val: 'ALL' | 'DAY' | 'NIGHT' | 'OUTSIDE') => setShiftTypeFilter(val)}
                    disabled={canAssign && (supervisorScope === 'DAY' || supervisorScope === 'NIGHT')}
                  >
                    <SelectTrigger className="h-9 text-xs sm:text-sm bg-slate-50/70 dark:bg-slate-800/60 font-medium">
                      <SelectValue placeholder="All types..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Shift Guards</SelectItem>
                      <SelectItem value="DAY">Day Shift (DS)</SelectItem>
                      <SelectItem value="NIGHT">Night Shift (NS)</SelectItem>
                      <SelectItem value="OUTSIDE">Outside Deployment</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="lg:col-span-2 space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Mode Info
                  </Label>
                  <div className="h-9 px-3 flex items-center rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold border border-blue-200/60 dark:border-blue-800/60">
                    {isDayShift ? '☀️ Day Guards' : '🌙 Night Guards'}
                  </div>
                </div>
              )}

              {/* Search Box */}
              <div className="lg:col-span-3 space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Search className="w-3.5 h-3.5 text-slate-500" />
                    Search Personnel
                  </span>
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </Label>
                <div className="relative">
                  <Input
                    placeholder="Search name, badge..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-9 text-xs sm:text-sm bg-slate-50/70 dark:bg-slate-800/60 pr-8"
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
            </div>

            {/* Sub-toolbar: Duty point quick filter, Batch Selection helpers & View switcher */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500 font-medium mr-1">Filter Post:</span>
                  <Select
                    value={selectedDutyPointFilter}
                    onValueChange={setSelectedDutyPointFilter}
                  >
                    <SelectTrigger className="h-8 text-xs bg-slate-50 dark:bg-slate-800/60 w-44">
                      <SelectValue placeholder="All Posts" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Posts</SelectItem>
                      <SelectItem value="UNASSIGNED">Unassigned Only</SelectItem>
                      {dutyPoints.map((dp) => (
                        <SelectItem key={dp.id} value={dp.name} className="text-xs">
                          {dp.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Quick Selection Buttons */}
                <div className="flex items-center gap-1 border-l border-slate-200 dark:border-slate-700 pl-2">
                  <button
                    onClick={toggleSelectAll}
                    className="px-2 py-1 rounded-md text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                  >
                    {isAllSelected ? 'Deselect All' : `Select All (${filteredGuards.length})`}
                  </button>
                  <button
                    onClick={selectUnassignedFiltered}
                    className="px-2 py-1 rounded-md text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    Select Unassigned
                  </button>
                  {selectedGuardIds.size === 2 && (
                    <button
                      onClick={swapPosts}
                      className="px-2 py-1 rounded-md text-[11px] font-semibold text-purple-700 dark:text-purple-300 bg-purple-100 dark:bg-purple-900/40 hover:bg-purple-200 dark:hover:bg-purple-900/60 transition-colors flex items-center gap-1"
                      title="Swap duty points between the 2 selected guards"
                    >
                      <ArrowLeftRight className="w-3 h-3" />
                      Swap Posts
                    </button>
                  )}
                  {selectedGuardIds.size > 0 && (
                    <button
                      onClick={clearSelection}
                      className="px-2 py-1 rounded-md text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Clear ({selectedGuardIds.size})
                    </button>
                  )}
                </div>
              </div>

              {/* Grid / Table Toggle & Count */}
              <div className="flex items-center gap-2.5 ml-auto shrink-0">
                <span className="text-[11px] text-slate-400 inline-flex items-center gap-1.5 whitespace-nowrap">
                  {refreshing && <Loader2 className="w-3 h-3 animate-spin text-blue-500" />}
                  {selectedGuardIds.size > 0 ? (
                    <span className="font-semibold text-blue-600 dark:text-blue-400">
                      {selectedGuardIds.size} of {filteredGuards.length} selected
                    </span>
                  ) : (
                    `Showing ${filteredGuards.length} of ${shiftTypeFilter === 'OUTSIDE' ? guards.filter((g) => g.shiftType === 'OUTSIDE').length : stats.total} guards`
                  )}
                </span>

                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    className={`w-7 h-7 inline-flex items-center justify-center rounded-md transition-all ${viewMode === 'grid'
                      ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-xs'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    title="Grid Card View"
                  >
                    <LayoutGrid className="w-4 h-4" />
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
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Shift Briefing Note & Incident Log Panel */}
        {(showBriefingBox || shiftNote || incidents.length > 0) && (
          <div className="print:hidden space-y-3">
            {(showBriefingBox || shiftNote) && (
              <div className="rounded-2xl bg-white dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 shadow-xs p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <ClipboardList className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>Shift Briefing Note ({selectedShiftObj?.name || 'Shift'})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      onClick={saveShiftNote}
                      disabled={savingNote || noteDraft.trim() === shiftNote.trim()}
                      className="h-7 text-xs bg-blue-600 hover:bg-blue-700 text-white gap-1"
                    >
                      <Save className="w-3 h-3" />
                      {savingNote ? 'Saving...' : 'Save Note'}
                    </Button>
                    {showBriefingBox && (
                      <button
                        type="button"
                        onClick={() => setShowBriefingBox(false)}
                        className="text-xs text-slate-400 hover:text-slate-600"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Add handover or operational briefing notes for this shift (visible on /assignments)..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>
            )}

            {incidents.length > 0 && (
              <div className="rounded-2xl bg-white dark:bg-slate-900/95 border border-slate-200/80 dark:border-slate-800 shadow-xs p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <ShieldAlert className="w-4 h-4 text-rose-500" />
                    <span>Logged Incidents ({incidents.length})</span>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {incidents.map((inc) => (
                    <div
                      key={inc.id}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 text-xs flex items-start justify-between gap-2"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                              inc.severity === 'CRITICAL'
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
                        <p className="text-slate-600 dark:text-slate-300">{inc.summary}</p>
                        {inc.guardName && (
                          <p className="text-[10px] text-slate-400">Guard: {inc.guardName}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteIncident(inc.id)}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 shrink-0"
                        title="Remove incident"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Operational Statistics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 print:grid-cols-4">
          <Card className="border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow-sm transition-all bg-white dark:bg-slate-900/95 rounded-2xl">
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total Active Force</p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight tabular-nums mt-0.5">
                  {stats.total}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">Active personnel</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow-sm transition-all bg-white dark:bg-slate-900/95 rounded-2xl">
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Campus Posts</p>
                <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 tracking-tight tabular-nums mt-0.5">
                  {stats.campusCount}
                </p>
                <p className="text-[11px] text-emerald-600/80 dark:text-emerald-400/80 mt-0.5">On-site duty posts</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card
            onClick={() => {
              if (!assignMode && !(canAssign && (supervisorScope === 'DAY' || supervisorScope === 'NIGHT'))) {
                setShiftTypeFilter((prev) => (prev === 'OUTSIDE' ? 'ALL' : 'OUTSIDE'))
              }
            }}
            className={`border shadow-xs hover:shadow-sm transition-all bg-white dark:bg-slate-900/95 rounded-2xl ${
              !assignMode && !(canAssign && (supervisorScope === 'DAY' || supervisorScope === 'NIGHT'))
                ? 'cursor-pointer'
                : ''
            } ${
              shiftTypeFilter === 'OUTSIDE'
                ? 'border-blue-500 ring-2 ring-blue-500/30'
                : 'border-slate-200/80 dark:border-slate-800 hover:border-blue-300'
            }`}
            title="Click to filter Outside Deployment guards"
          >
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  Outside Deployed {shiftTypeFilter === 'OUTSIDE' ? '· Filtered' : ''}
                </p>
                <p className="text-2xl font-bold text-blue-600 dark:text-blue-400 tracking-tight tabular-nums mt-0.5">
                  {stats.outsideCount}
                </p>
                <p className="text-[11px] text-blue-500/80 dark:text-blue-400/80 mt-0.5">
                  {shiftTypeFilter === 'OUTSIDE' ? 'Click to show shift guards' : 'External deployment'}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

            <Card className="border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow-sm transition-all bg-white dark:bg-slate-900/95 rounded-2xl">
              <CardContent className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Off Duty</p>
                  <p className="text-2xl font-bold text-slate-700 dark:text-slate-300 tracking-tight tabular-nums mt-0.5">
                    {stats.offDutyCount}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Scheduled day off</p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0">
                  <Moon className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>
        </div>

        {/* Content Section: Skeletons, Empty State, Grid or Table */}
        {loading ? (
          /* Skeletons */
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
        ) : filteredGuards.length === 0 ? (
          /* Empty State */
          <Card className="border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900/90 rounded-2xl">
            <CardContent className="py-16 text-center space-y-3">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Users className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  No Security Guards Found
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  {searchQuery || selectedDutyPointFilter !== 'ALL' || shiftTypeFilter !== 'ALL'
                    ? 'No personnel matched your active search or filters. Try adjusting criteria.'
                    : 'There are no active security guards in the database.'}
                </p>
              </div>

              {(searchQuery || selectedDutyPointFilter !== 'ALL' || shiftTypeFilter !== 'ALL') && (
                <Button
                  onClick={() => {
                    setSearchQuery('')
                    setSelectedDutyPointFilter('ALL')
                    setShiftTypeFilter('ALL')
                  }}
                  variant="outline"
                  size="sm"
                  className="text-xs mt-2"
                >
                  Reset All Filters
                </Button>
              )}
            </CardContent>
          </Card>
        ) : viewMode === 'table' ? (
          /* Compact Table View */
          <div className="border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900/90 shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={isAllSelected}
                        onChange={toggleSelectAll}
                        className="w-4 h-4 rounded text-blue-600 border-slate-300 dark:border-slate-700 focus:ring-blue-500 cursor-pointer"
                        title={isAllSelected ? 'Deselect all' : 'Select all'}
                      />
                    </th>
                    <th className="py-3 px-3">#</th>
                    <th className="py-3 px-4">Duty Point (Today)</th>
                    <th className="py-3 px-4">Guard Personnel</th>
                    <th className="py-3 px-4">Badge ID</th>
                    <th className="py-3 px-4">Shift Type</th>
                    <th className="py-3 px-4">Default Post</th>
                    <th className="py-3 px-4">Contact Phone</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredGuards.map((guard, index) => {
                    const assignedInfo = assignmentMap.get(guard.id)
                    const isModified = modifiedGuards.has(guard.id)
                    const currentDraftVal = assignmentsDraft[guard.id] ?? assignedInfo?.dutyPointId ?? ''
                    const isSelected = selectedGuardIds.has(guard.id)

                    return (
                      <tr
                        key={guard.id}
                        className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors ${isSelected
                          ? 'bg-blue-50/70 dark:bg-blue-950/40'
                          : isModified
                            ? 'bg-amber-50/40 dark:bg-amber-950/20'
                            : ''
                          }`}
                      >
                        <td className="py-3 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleGuardSelection(guard.id)}
                            className="w-4 h-4 rounded text-blue-600 border-slate-300 dark:border-slate-700 focus:ring-blue-500 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-400">{index + 1}</td>
                        <td className="py-3 px-4">
                          {assignMode ? (
                            <div className="flex items-center gap-1.5">
                              <Select
                                value={currentDraftVal}
                                onValueChange={(val) => updateAssignment(guard.id, val)}
                              >
                                <SelectTrigger className="h-8 text-xs w-44 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 font-medium">
                                  <SelectValue placeholder="-- Unassigned --" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="unassigned">-- Unassigned --</SelectItem>
                                  <SelectItem value="excused:SICK" className="text-xs text-violet-600 dark:text-violet-400">🤒 Excused — Sick / Ill</SelectItem>
                                  <SelectItem value="excused:PERMISSION" className="text-xs text-violet-600 dark:text-violet-400">📋 Excused — Permission</SelectItem>
                                  <SelectItem value="excused:NO_PERMISSION" className="text-xs text-red-600 dark:text-red-400">⛔ Absent — Without Permission</SelectItem>
                                  <SelectItem value="excused:OTHER" className="text-xs text-violet-600 dark:text-violet-400">❗ Excused — Other</SelectItem>
                                  {sortedDutyPoints.map((dp) => (
                                    <SelectItem key={dp.id} value={dp.id} className="text-xs">
                                      {dp.id === 'off-duty' || dp.name.toLowerCase().includes('off duty')
                                        ? `🌙 ${dp.name}`
                                        : dp.id === 'outside-deployment' || dp.name.toLowerCase().includes('outside')
                                          ? `🌐 ${dp.name}`
                                          : dp.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Button
                                type="button"
                                size="sm"
                                variant={currentDraftVal === offDutyDp?.id ? 'secondary' : 'outline'}
                                onClick={() => {
                                  if (offDutyDp) {
                                    updateAssignment(guard.id, currentDraftVal === offDutyDp.id ? 'unassigned' : offDutyDp.id)
                                  }
                                }}
                                className={`h-8 px-2 text-xs font-semibold shrink-0 ${currentDraftVal === offDutyDp?.id
                                  ? 'bg-slate-800 text-white dark:bg-slate-700'
                                  : 'text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                                  }`}
                                title={currentDraftVal === offDutyDp?.id ? 'Guard is Off Duty' : 'Mark Off Duty'}
                              >
                                <Moon className="w-3 h-3" />
                              </Button>
                            </div>
                          ) : assignedInfo ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {(() => {
                                const isOffDuty = assignedInfo.dutyPointName.toLowerCase().includes('off duty')
                                const isOutside = assignedInfo.dutyPointName.toLowerCase().includes('outside')
                                if (isOffDuty) {
                                  return (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 font-semibold text-xs">
                                      <Moon className="w-3 h-3 text-slate-500" />
                                      Off Duty
                                    </span>
                                  )
                                }
                                if (isOutside) {
                                  return (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/80 font-semibold text-xs">
                                      <Building2 className="w-3 h-3 text-blue-600" />
                                      Outside Deployment
                                    </span>
                                  )
                                }
                                return (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/60 font-semibold text-xs">
                                    <MapPin className="w-3 h-3 text-emerald-600" />
                                    {assignedInfo.dutyPointName}
                                  </span>
                                )
                              })()}
                              {excusedMap[guard.id] && (
                                excusedMap[guard.id].type === 'AWOL' ? (
                                  <span
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 font-semibold text-[11px]"
                                    title={excusedMap[guard.id].reason || 'Absent without permission'}
                                  >
                                    ⛔ AWOL
                                  </span>
                                ) : (
                                  <span
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 font-semibold text-[11px]"
                                    title={excusedMap[guard.id].reason || 'Approved excuse'}
                                  >
                                    {excusedMap[guard.id].type === 'EXCUSED' ? '🤒' : '🏥'} Excused
                                  </span>
                                )
                              )}
                            </div>
                          ) : excusedMap[guard.id] ? (
                            excusedMap[guard.id].type === 'AWOL' ? (
                              <span
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 font-semibold text-[11px]"
                                title={excusedMap[guard.id].reason || 'Absent without permission'}
                              >
                                ⛔ AWOL
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800 font-semibold text-[11px]"
                                title={excusedMap[guard.id].reason || 'Approved excuse'}
                              >
                                {excusedMap[guard.id].type === 'EXCUSED' ? '🤒' : '🏥'} Excused
                              </span>
                            )
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 text-[11px] font-medium border border-dashed border-slate-300 dark:border-slate-700">
                              Unassigned
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="relative w-8 h-8 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0 border border-slate-200 dark:border-slate-700 flex items-center justify-center font-bold text-[10px] text-slate-600 dark:text-slate-300">
                              {guard.photoUrl ? (
                                <Image
                                  src={guard.photoUrl}
                                  alt={guard.fullName}
                                  fill
                                  sizes="32px"
                                  className="object-cover object-top"
                                />
                              ) : (
                                getInitials(guard.fullName)
                              )}
                            </div>
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {guard.fullName}
                            </span>
                            {isModified && (
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                                Modified
                              </span>
                            )}
                            {excusedMap[guard.id] && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${excusedMap[guard.id].type === 'AWOL'
                                  ? 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300 border-red-200/60 dark:border-red-800/60'
                                  : 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300 border-violet-200/60 dark:border-violet-800/60'
                                  }`}
                                title={excusedMap[guard.id].reason || 'Approved excuse'}
                              >
                                {excusedMap[guard.id].type === 'AWOL' ? 'AWOL' : 'Excused'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold">
                            {guard.badgeId}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {(guard.shiftType === 'OUTSIDE' || (assignedInfo?.dutyPointName || guard.defaultDutyPoint?.name || '').toLowerCase().includes('outside')) ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200/60 dark:border-blue-800/60">
                              Outside
                            </span>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${guard.shiftType === 'DAY'
                                ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                                : guard.shiftType === 'NIGHT'
                                  ? 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300'
                                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                            >
                              {guard.shiftType === 'DAY' ? 'Day (DS)' : guard.shiftType === 'NIGHT' ? 'Night (NS)' : 'Both'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                          {guard.defaultDutyPoint?.name || <span className="text-slate-400 italic">None</span>}
                        </td>
                        <td className="py-3 px-4">
                          {guard.phone ? (
                            <a
                              href={`tel:${guard.phone}`}
                              className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 font-mono"
                            >
                              <Phone className="w-3 h-3 text-emerald-600" />
                              {guard.phone}
                            </a>
                          ) : (
                            <span className="text-slate-400">--</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* Modern Card Grid View */
          <div className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 transition-opacity ${refreshing ? 'opacity-60' : ''}`}>
            {filteredGuards.map((guard) => {
              const assignedInfo = assignmentMap.get(guard.id)
              const isModified = modifiedGuards.has(guard.id)
              const currentDraftVal = assignmentsDraft[guard.id] ?? assignedInfo?.dutyPointId ?? ''
              const isSelected = selectedGuardIds.has(guard.id)
              const excuse = excusedMap[guard.id]

              const assignTopSlot = assignMode ? (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <Select
                      value={currentDraftVal}
                      onValueChange={(value) => updateAssignment(guard.id, value)}
                    >
                      <SelectTrigger className="h-9 text-xs bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700/80 font-bold text-emerald-900 dark:text-emerald-200 flex-1">
                        <SelectValue placeholder="-- Unassigned --" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unassigned">-- Unassigned --</SelectItem>
                        <SelectItem value="excused:SICK" className="text-xs text-violet-600 dark:text-violet-400">🤒 Excused — Sick / Ill</SelectItem>
                        <SelectItem value="excused:PERMISSION" className="text-xs text-violet-600 dark:text-violet-400">📋 Excused — Permission</SelectItem>
                        <SelectItem value="excused:NO_PERMISSION" className="text-xs text-red-600 dark:text-red-400">⛔ Absent — Without Permission</SelectItem>
                        <SelectItem value="excused:OTHER" className="text-xs text-violet-600 dark:text-violet-400">❗ Excused — Other</SelectItem>
                        {sortedDutyPoints.map((dp) => (
                          <SelectItem key={dp.id} value={dp.id} className="text-xs">
                            {dp.id === 'off-duty' || dp.name.toLowerCase().includes('off duty')
                              ? `🌙 ${dp.name}`
                              : dp.id === 'outside-deployment' || dp.name.toLowerCase().includes('outside')
                                ? `🌐 ${dp.name}`
                                : dp.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      size="sm"
                      variant={currentDraftVal === offDutyDp?.id ? 'secondary' : 'outline'}
                      onClick={() => {
                        if (offDutyDp) {
                          updateAssignment(guard.id, currentDraftVal === offDutyDp.id ? 'unassigned' : offDutyDp.id)
                        }
                      }}
                      className={`h-9 px-2 text-xs font-semibold shrink-0 ${currentDraftVal === offDutyDp?.id
                        ? 'bg-slate-800 text-white dark:bg-slate-700'
                        : 'text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                        }`}
                      title={currentDraftVal === offDutyDp?.id ? 'Guard is Off Duty' : 'Mark Off Duty'}
                    >
                      <Moon className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                  {isModified && (
                    <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 block text-center">
                      ● Pending Save
                    </span>
                  )}
                  {excuse && (
                    <span
                      className={`text-[10px] font-bold block text-center truncate ${excuse.type === 'AWOL' ? 'text-red-600 dark:text-red-400' : 'text-violet-600 dark:text-violet-400'}`}
                      title={excuse.reason || 'Approved excuse'}
                    >
                      {excuse.type === 'AWOL' ? '⛔' : '🏥'} {excuse.type === 'AWOL' ? 'AWOL' : 'Excused'}{excuse.reason ? ` — ${excuse.reason}` : ''}
                    </span>
                  )}
                </div>
              ) : undefined

              return (
                <GuardCard
                  key={guard.id}
                  guard={guard}
                  dutyPointName={assignedInfo?.dutyPointName}
                  defaultDutyPointName={guard.defaultDutyPoint?.name}
                  excused={!!excuse && excuse.type !== 'AWOL'}
                  excuseReason={excuse?.type === 'AWOL' ? undefined : excuse?.reason}
                  activeShiftContext={assignMode ? (isDayShift ? 'DAY' : 'NIGHT') : null}
                  topSlot={assignTopSlot}
                  selectable
                  selected={isSelected}
                  onToggleSelect={() => toggleGuardSelection(guard.id)}
                  modified={isModified}
                  onOpenDetail={() => setSelectedGuardForDetail(guard)}
                />
              )
            })}
          </div>
        )}

        {/* Floating Dock: Multi-Select Batch Actions or Assign Mode */}
        {selectedGuardIds.size > 0 && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 w-full max-w-2xl px-4 animate-in fade-in slide-in-from-bottom-4 duration-300">
            <div className="bg-slate-900 text-white rounded-2xl p-3 px-4 sm:px-5 shadow-2xl border border-slate-700/90 backdrop-blur-md flex flex-wrap items-center justify-between gap-3">
              {/* Selected Count & Clear */}
              <div className="flex items-center gap-2">
                <span className="flex items-center justify-center w-6 h-6 rounded-full bg-blue-600 text-xs font-bold text-white shadow-xs">
                  {selectedGuardIds.size}
                </span>
                <span className="text-xs font-bold text-white">
                  {selectedGuardIds.size === 1 ? 'Guard' : 'Guards'} Selected
                </span>
                <button
                  onClick={clearSelection}
                  className="text-[11px] text-slate-400 hover:text-white underline ml-1 cursor-pointer"
                >
                  Deselect
                </button>
              </div>

              {/* Action Controls */}
              <div className="flex items-center gap-2 ml-auto flex-wrap sm:flex-nowrap">
                <Select value={batchDutyPointId} onValueChange={setBatchDutyPointId}>
                  <SelectTrigger className="h-8 text-xs bg-slate-800 border-slate-700 text-white min-w-[160px] max-w-[200px]">
                    <SelectValue placeholder="Choose duty post..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unassigned">-- Clear Assignment --</SelectItem>
                    {sortedDutyPoints.map((dp) => (
                      <SelectItem key={dp.id} value={dp.id} className="text-xs">
                        {dp.id === 'off-duty' || dp.name.toLowerCase().includes('off duty')
                          ? `🌙 ${dp.name}`
                          : dp.id === 'outside-deployment' || dp.name.toLowerCase().includes('outside')
                            ? `🌐 ${dp.name}`
                            : dp.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Button
                  size="sm"
                  disabled={!batchDutyPointId}
                  onClick={applyBatchAssignment}
                  className="h-8 text-xs bg-blue-600 hover:bg-blue-500 text-white font-bold gap-1 px-3 shadow-xs"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Assign</span>
                </Button>

                {offDutyDp && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={applyBatchOffDuty}
                    className="h-8 text-xs border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold gap-1 px-2.5"
                    title="Mark all selected guards as Off Duty"
                  >
                    <Moon className="w-3.5 h-3.5 text-blue-300" />
                    <span>Off Duty</span>
                  </Button>
                )}

                {modifiedGuards.size > 0 && (
                  <Button
                    size="sm"
                    onClick={saveAssignments}
                    disabled={saving}
                    className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-1 px-3 shadow-md ml-1"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save ({modifiedGuards.size})</span>
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Log Incident Modal */}
        <Dialog open={incidentModalOpen} onOpenChange={setIncidentModalOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <ShieldAlert className="w-4 h-4 text-rose-500" />
                Log Shift Incident / Occurrence
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={submitIncident} className="space-y-3.5 mt-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Severity</Label>
                  <Select
                    value={incidentForm.severity}
                    onValueChange={(val: 'INFO' | 'WARNING' | 'CRITICAL') =>
                      setIncidentForm((f) => ({ ...f, severity: val }))
                    }
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="INFO">Info / Routine</SelectItem>
                      <SelectItem value="WARNING">Warning</SelectItem>
                      <SelectItem value="CRITICAL">Critical</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Duty Point (Optional)</Label>
                  <Select
                    value={incidentForm.dutyPointName || '__none__'}
                    onValueChange={(val) =>
                      setIncidentForm((f) => ({ ...f, dutyPointName: val === '__none__' ? '' : val }))
                    }
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="General / Campus" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">General / Campus</SelectItem>
                      {dutyPoints.map((dp) => (
                        <SelectItem key={dp.id} value={dp.name}>
                          {dp.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Guard Involved (Optional)</Label>
                <Input
                  value={incidentForm.guardName}
                  onChange={(e) => setIncidentForm((f) => ({ ...f, guardName: e.target.value }))}
                  placeholder="e.g. Kwame Mensah"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Incident Summary</Label>
                <textarea
                  required
                  rows={3}
                  value={incidentForm.summary}
                  onChange={(e) => setIncidentForm((f) => ({ ...f, summary: e.target.value }))}
                  placeholder="Describe what happened, action taken, or handover note..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIncidentModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={savingIncident || !incidentForm.summary.trim()}
                  className="bg-rose-600 hover:bg-rose-700 text-white"
                >
                  {savingIncident ? 'Logging...' : 'Log Incident'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* Guard Detail Drawer/Dialog */}
        <Dialog open={!!selectedGuardForDetail} onOpenChange={(open) => !open && setSelectedGuardForDetail(null)}>
          <DialogContent className="max-w-md">
            {selectedGuardForDetail && (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-3">
                    <div className="relative w-12 h-12 rounded-full overflow-hidden bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-700 border-2 border-slate-200 dark:border-slate-700 flex items-center justify-center">
                      {selectedGuardForDetail.photoUrl ? (
                        <Image
                          src={selectedGuardForDetail.photoUrl}
                          alt={selectedGuardForDetail.fullName}
                          fill
                          sizes="48px"
                          className="object-cover object-top"
                        />
                      ) : (
                        <span className="font-bold text-sm text-slate-600 dark:text-slate-300 tracking-wider">
                          {getInitials(selectedGuardForDetail.fullName)}
                        </span>
                      )}
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                        {selectedGuardForDetail.fullName}
                      </h3>
                      <p className="text-sm text-slate-500 dark:text-slate-400 font-mono">
                        {selectedGuardForDetail.badgeId}
                      </p>
                    </div>
                  </DialogTitle>
                </DialogHeader>

                <div className="space-y-4 mt-4">
                  {/* Contact Information */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wide">Contact Information</h4>
                    <div className="space-y-2">
                      {selectedGuardForDetail.phone ? (
                        <div className="flex items-center gap-2 text-sm">
                          <Phone className="w-4 h-4 text-emerald-600" />
                          <a
                            href={`tel:${selectedGuardForDetail.phone}`}
                            className="text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 font-mono"
                          >
                            {selectedGuardForDetail.phone}
                          </a>
                        </div>
                      ) : (
                        <div className="text-sm text-slate-400 italic">No phone on file</div>
                      )}
                    </div>
                  </div>

                  {/* Assignment Information */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wide">Assignment Information</h4>
                    <div className="space-y-2 text-sm">
                      {selectedGuardForDetail.designation && (
                        <div className="flex justify-between">
                          <span className="text-slate-500 dark:text-slate-400">Designation:</span>
                          <span className="font-semibold text-amber-700 dark:text-amber-300">
                            ★ {selectedGuardForDetail.designation}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Shift Type:</span>
                        <span className="font-medium text-slate-900 dark:text-white">
                          {selectedGuardForDetail.shiftType === 'DAY' ? 'Day Shift' : selectedGuardForDetail.shiftType === 'NIGHT' ? 'Night Shift' : selectedGuardForDetail.shiftType === 'OUTSIDE' ? 'Outside Deployment' : 'Both Shifts'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Default Post:</span>
                        <span className="font-medium text-slate-900 dark:text-white">
                          {selectedGuardForDetail.defaultDutyPoint?.name || 'None'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Current Post:</span>
                        <span className="font-medium text-slate-900 dark:text-white">
                          {getGuardRecentHistory(selectedGuardForDetail.id).currentPost}
                        </span>
                      </div>
                      {excusedMap[selectedGuardForDetail.id] && (
                        <div className="flex justify-between">
                          <span className="text-slate-500 dark:text-slate-400">{excusedMap[selectedGuardForDetail.id].type === 'AWOL' ? 'AWOL Status:' : 'Excuse Status:'}</span>
                          <span className={`font-semibold ${excusedMap[selectedGuardForDetail.id].type === 'AWOL' ? 'text-red-700 dark:text-red-300' : 'text-violet-700 dark:text-violet-300'}`}>
                            {excusedMap[selectedGuardForDetail.id].type === 'AWOL' ? 'AWOL' : 'Excused'}{excusedMap[selectedGuardForDetail.id].reason ? ` — ${excusedMap[selectedGuardForDetail.id].reason}` : ''}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Employment Information */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wide">Employment Information</h4>
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Start Date:</span>
                        <span className="font-medium text-slate-900 dark:text-white">
                          {selectedGuardForDetail.startDate ? new Date(selectedGuardForDetail.startDate).toLocaleDateString() : 'N/A'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>

        {assignMode && selectedGuardIds.size === 0 && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900 text-white rounded-2xl p-3 px-5 shadow-2xl border border-slate-700 flex items-center gap-4 animate-in fade-in slide-in-from-bottom-4 duration-300">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping shrink-0" />
              <div className="text-xs">
                <p className="font-bold text-white">Assign Mode</p>
                <p className="text-slate-400">{modifiedGuards.size} modified</p>
              </div>
            </div>

            <div className="h-6 w-px bg-slate-700" />

            <Button
              variant="outline"
              size="sm"
              onClick={copyYesterdayRoster}
              disabled={copyingYesterday}
              className="h-8 text-xs border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 gap-1.5"
              title="Copy assignments from yesterday's same shift"
            >
              <History className={`w-3.5 h-3.5 text-cyan-400 ${copyingYesterday ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{copyingYesterday ? 'Copying...' : 'Copy Yesterday'}</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={autoAssignDefaults}
              className="h-8 text-xs border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 gap-1.5"
            >
              <Wand2 className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Fill Defaults</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={markAllUnassignedOffDuty}
              className="h-8 text-xs border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 gap-1.5"
              title="Mark all unassigned guards on this shift as Off Duty"
            >
              <Moon className="w-3.5 h-3.5 text-blue-300" />
              <span className="hidden sm:inline">Mark Unassigned Off Duty</span>
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={toggleAssignMode}
              className="h-8 text-xs text-slate-400 hover:text-white hover:bg-slate-800"
            >
              Cancel
            </Button>

            <Button
              size="sm"
              onClick={saveAssignments}
              disabled={saving || modifiedGuards.size === 0}
              className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-1.5 shadow-md"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : `Save All (${modifiedGuards.size})`}</span>
            </Button>
          </div>
        )}

        {/* Floating Back to Top Button */}
        {showBackToTop && (
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="print:hidden fixed bottom-24 right-5 z-30 inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-slate-900/90 dark:bg-white/90 text-white dark:text-slate-900 text-xs font-semibold shadow-lg backdrop-blur-md hover:scale-105 transition-all cursor-pointer"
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
            Security Personnel Directory · Gomoa Fetteh Campus
          </p>
        </footer>
      </main>
    </div>
  )
}
