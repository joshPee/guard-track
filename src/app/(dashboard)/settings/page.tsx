'use client'

import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useSession } from 'next-auth/react'
import { PageHeader } from '@/components/ui/page-header'
import { Breadcrumb } from '@/components/ui/breadcrumb'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Settings,
  Building2,
  Clock,
  CheckCircle,
  Shield,
  Loader2,
  Mail,
  UserCheck,
  Bell,
  AlertTriangle,
  TrendingUp,
  Plus,
  KeyRound,
  UserX,
  UserCog,
  Sun,
  Moon,
  Sunrise,
  Sunset,
  Timer,
  CalendarClock,
  Trash2,
  RotateCcw,
  PencilLine,
  BedDouble,
} from 'lucide-react'
import { toast } from '@/components/ui/toast'
import { cn } from '@/lib/utils'
import { toMinutes, addMinutesToHHMM } from '@/lib/shift-utils'

interface Shift {
  id: string
  name: string
  startTime: string
  endTime: string
  graceMinutes: number
}

type ShiftDraft = Pick<Shift, 'name' | 'startTime' | 'endTime' | 'graceMinutes'>

interface AppUser {
  id: string
  name: string
  email: string
  role: string
  shiftScope?: string | null
  isActive: boolean
  createdAt: string
}

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/

function isOvernightShift(startTime: string, endTime: string) {
  return toMinutes(startTime) > toMinutes(endTime)
}

function formatDuration(startTime: string, endTime: string) {
  let diff = toMinutes(endTime) - toMinutes(startTime)
  if (diff <= 0) diff += 24 * 60
  const h = Math.floor(diff / 60)
  const m = diff % 60
  if (h === 0) return `${m}m`
  return m === 0 ? `${h}h` : `${h}h ${m}m`
}

function shiftAccent(name: string) {
  const n = name.toUpperCase()
  if (n.includes('NIGHT') || n.includes('NOC')) {
    return {
      Icon: Moon,
      bar: 'bg-indigo-500',
      chip: 'bg-indigo-50 text-indigo-600 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800',
      badge: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300',
    }
  }
  if (n.includes('DAY') || n.includes('MORNING') || n.includes('SWING')) {
    return {
      Icon: Sun,
      bar: 'bg-amber-500',
      chip: 'bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
      badge: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
    }
  }
  return {
    Icon: Clock,
    bar: 'bg-teal-500',
    chip: 'bg-teal-50 text-teal-600 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800',
    badge: 'bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300',
  }
}

const inputIconClass = 'absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none'

export default function SettingsPage() {
  const { data: session } = useSession()
  const [orgName, setOrgName] = useState('PCC Security Department')
  const [shifts, setShifts] = useState<Shift[]>([])
  const [appUsers, setAppUsers] = useState<AppUser[]>([])
  const [loading, setLoading] = useState(true)
  const [savingOrg, setSavingOrg] = useState(false)
  const [savedOrg, setSavedOrg] = useState(false)
  const [savingShiftId, setSavingShiftId] = useState<string | null>(null)
  const [shiftDrafts, setShiftDrafts] = useState<Record<string, ShiftDraft>>({})
  const [addShiftOpen, setAddShiftOpen] = useState(false)
  const [newShift, setNewShift] = useState<ShiftDraft>({ name: '', startTime: '06:00', endTime: '18:00', graceMinutes: 10 })
  const [creatingShift, setCreatingShift] = useState(false)
  const [deletingShift, setDeletingShift] = useState<Shift | null>(null)
  const [deletingShiftId, setDeletingShiftId] = useState<string | null>(null)

  // Alert settings
  const [alertSettings, setAlertSettings] = useState({
    highAbsenteeismThreshold: 20,
    highLateThreshold: 15,
    lowAttendanceThreshold: 70,
    enableAlerts: true,
  })
  const [savingAlerts, setSavingAlerts] = useState(false)

  // User management state
  const [addUserOpen, setAddUserOpen] = useState(false)
  const [newUser, setNewUser] = useState({ name: '', email: '', password: '', role: 'SUPERVISOR', shiftScope: '' })
  const [creatingUser, setCreatingUser] = useState(false)
  const [userActionId, setUserActionId] = useState<string | null>(null)
  const [resetPwUser, setResetPwUser] = useState<AppUser | null>(null)
  const [resetPwValue, setResetPwValue] = useState('')

  useEffect(() => {
    fetchInitialData()
  }, [])

  const fetchInitialData = async () => {
    try {
      const [shiftsRes, settingsRes, usersRes] = await Promise.all([
        fetch('/api/shifts'),
        fetch('/api/settings'),
        fetch('/api/users'),
      ])

      if (shiftsRes.ok) {
        const shiftList: Shift[] = await shiftsRes.json()
        setShifts(shiftList)
        setShiftDrafts(
          Object.fromEntries(
            shiftList.map((s) => [
              s.id,
              { name: s.name, startTime: s.startTime, endTime: s.endTime, graceMinutes: s.graceMinutes },
            ])
          )
        )
      }

      if (settingsRes.ok) {
        const settings = await settingsRes.json()
        if (settings.organization_name) {
          setOrgName(settings.organization_name)
        }
        if (settings.alert_settings) {
          try {
            setAlertSettings({ ...alertSettings, ...JSON.parse(settings.alert_settings) })
          } catch {
            // keep defaults if stored value is malformed
          }
        }
      }

      if (usersRes.ok) {
        setAppUsers(await usersRes.json())
      }
    } catch (error) {
      console.error('Error fetching settings data:', error)
    } finally {
      setLoading(false)
    }
  }

  const refreshUsers = async () => {
    const res = await fetch('/api/users')
    if (res.ok) setAppUsers(await res.json())
  }

  const handleCreateUser = async () => {
    if (!newUser.name.trim() || !newUser.email.trim() || newUser.password.length < 8) {
      toast.error('Name, email and an 8+ character password are required.')
      return
    }
    setCreatingUser(true)
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newUser),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || 'Failed to create user.')
        return
      }
      toast.success(`${newUser.name} can now sign in.`, 'User Created')
      setAddUserOpen(false)
      setNewUser({ name: '', email: '', password: '', role: 'SUPERVISOR', shiftScope: '' })
      refreshUsers()
    } catch {
      toast.error('An error occurred while creating the user.')
    } finally {
      setCreatingUser(false)
    }
  }

  const patchUser = async (id: string, data: Record<string, unknown>, successMsg: string) => {
    setUserActionId(id)
    try {
      const res = await fetch(`/api/users/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      const resp = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(resp.error || 'Update failed.')
        return
      }
      toast.success(successMsg, 'User Updated')
      refreshUsers()
    } catch {
      toast.error('An error occurred.')
    } finally {
      setUserActionId(null)
    }
  }

  const handleResetPassword = async () => {
    if (!resetPwUser || resetPwValue.length < 8) {
      toast.error('Password must be at least 8 characters.')
      return
    }
    await patchUser(resetPwUser.id, { password: resetPwValue }, `Password reset for ${resetPwUser.name}`)
    setResetPwUser(null)
    setResetPwValue('')
  }

  // ---------- Shift drafts ----------

  const draftFor = (shift: Shift): ShiftDraft =>
    shiftDrafts[shift.id] ?? {
      name: shift.name,
      startTime: shift.startTime,
      endTime: shift.endTime,
      graceMinutes: shift.graceMinutes,
    }

  const setDraft = (shift: Shift, patch: Partial<ShiftDraft>) => {
    setShiftDrafts((prev) => {
      const base = prev[shift.id] ?? {
        name: shift.name,
        startTime: shift.startTime,
        endTime: shift.endTime,
        graceMinutes: shift.graceMinutes,
      }
      return { ...prev, [shift.id]: { ...base, ...patch } }
    })
  }

  const isShiftDirty = (shift: Shift) => {
    const d = shiftDrafts[shift.id]
    if (!d) return false
    return (
      d.name !== shift.name ||
      d.startTime !== shift.startTime ||
      d.endTime !== shift.endTime ||
      d.graceMinutes !== shift.graceMinutes
    )
  }

  const validateDraft = (d: ShiftDraft) => {
    if (!d.name.trim()) {
      toast.error('Shift name is required.')
      return false
    }
    if (!TIME_REGEX.test(d.startTime) || !TIME_REGEX.test(d.endTime)) {
      toast.error('Start and end times must be valid HH:MM values.')
      return false
    }
    if (!Number.isFinite(d.graceMinutes) || d.graceMinutes < 0 || d.graceMinutes > 240) {
      toast.error('Grace period must be between 0 and 240 minutes.')
      return false
    }
    return true
  }

  const saveShift = async (shift: Shift) => {
    const d = draftFor(shift)
    if (!validateDraft(d)) return

    setSavingShiftId(shift.id)
    try {
      const res = await fetch(`/api/shifts/${shift.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: d.name.trim(),
          startTime: d.startTime,
          endTime: d.endTime,
          graceMinutes: d.graceMinutes,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || 'Failed to update shift.')
        return
      }
      const updated: Shift = data
      const recounted = typeof data.recalculatedRecords === 'number' ? data.recalculatedRecords : 0
      setShifts((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
      setShiftDrafts((prev) => ({
        ...prev,
        [updated.id]: {
          name: updated.name,
          startTime: updated.startTime,
          endTime: updated.endTime,
          graceMinutes: updated.graceMinutes,
        },
      }))
      toast.success(
        recounted > 0
          ? `${updated.name} saved — ${recounted} existing check-in${recounted === 1 ? '' : 's'} re-evaluated`
          : `${updated.name} shift settings saved`,
        'Shift Updated'
      )
    } catch {
      toast.error('An error occurred while saving the shift.')
    } finally {
      setSavingShiftId(null)
    }
  }

  const resetShiftDraft = (shift: Shift) => {
    setShiftDrafts((prev) => {
      const next = { ...prev }
      delete next[shift.id]
      return next
    })
  }

  const handleCreateShift = async () => {
    if (!validateDraft(newShift)) return
    setCreatingShift(true)
    try {
      const res = await fetch('/api/shifts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newShift, name: newShift.name.trim() }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || 'Failed to create shift.')
        return
      }
      toast.success(`${data.name} shift created.`, 'Shift Created')
      setAddShiftOpen(false)
      setNewShift({ name: '', startTime: '06:00', endTime: '18:00', graceMinutes: 10 })
      const shiftsRes = await fetch('/api/shifts')
      if (shiftsRes.ok) {
        const shiftList: Shift[] = await shiftsRes.json()
        setShifts(shiftList)
      }
    } catch {
      toast.error('An error occurred while creating the shift.')
    } finally {
      setCreatingShift(false)
    }
  }

  const handleDeleteShift = async () => {
    if (!deletingShift) return
    setDeletingShiftId(deletingShift.id)
    try {
      const res = await fetch(`/api/shifts/${deletingShift.id}`, { method: 'DELETE' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || 'Failed to delete shift.')
        return
      }
      toast.success(`${deletingShift.name} shift deleted.`, 'Shift Deleted')
      setShifts((prev) => prev.filter((s) => s.id !== deletingShift.id))
      setShiftDrafts((prev) => {
        const next = { ...prev }
        delete next[deletingShift.id]
        return next
      })
      setDeletingShift(null)
    } catch {
      toast.error('An error occurred while deleting the shift.')
    } finally {
      setDeletingShiftId(null)
    }
  }

  const handleSaveOrg = async () => {
    setSavingOrg(true)
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: 'organization_name',
          value: orgName,
        }),
      })
      if (res.ok) {
        setSavedOrg(true)
        toast.success('Organization details updated')
        setTimeout(() => setSavedOrg(false), 3000)
      } else {
        toast.error('Failed to save organization details')
      }
    } catch (e) {
      console.error(e)
      toast.error('Failed to save organization details')
    } finally {
      setSavingOrg(false)
    }
  }

  const handleSaveAlerts = async () => {
    setSavingAlerts(true)
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: 'alert_settings',
          value: JSON.stringify(alertSettings),
        }),
      })
      if (res.ok) {
        toast.success('Alert settings saved successfully')
      } else {
        toast.error('Failed to save alert settings')
      }
    } catch (e) {
      console.error(e)
      toast.error('Failed to save alert settings')
    } finally {
      setSavingAlerts(false)
    }
  }

  const isSupervisor = session?.user?.role === 'SUPERVISOR'

  return (
    <div className="space-y-4 sm:space-y-6 font-ibm-plex-sans">
      {/* Breadcrumb Navigation */}
      <Breadcrumb
        items={[
          { label: 'Management' },
          { label: 'Settings & Configuration' },
        ]}
        backHref="/dashboard"
        backLabel="Dashboard"
      />

      <PageHeader
        icon={Settings}
        title="Settings & Configuration"
        description="Configure organization details, operational shift hours, and security credentials"
        color="indigo"
        stats={[
          { label: 'Access Level', value: isSupervisor ? 'Supervisor' : 'Viewer' },
          { label: 'Active Shifts', value: shifts.length },
          ...(isSupervisor ? [{ label: 'System Users', value: appUsers.length }] : []),
        ]}
      />

      <div className="space-y-4 sm:space-y-6">
        {/* Organization Settings */}
        <Card className="animate-fade-in-up border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm hover:shadow-md transition-shadow duration-300 overflow-hidden">
          <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center gap-2.5">
              <span className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                <Building2 className="h-4 w-4" />
              </span>
              <div>
                <CardTitle className="text-base font-semibold text-slate-900 dark:text-white">Organization Details</CardTitle>
                <CardDescription className="text-xs text-slate-500">Official name shown on exports and portal headers</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="max-w-md">
              <Label htmlFor="orgName" className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5 block">
                Organization / Facility Name
              </Label>
              <div className="flex gap-2">
                <Input
                  id="orgName"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  disabled={!isSupervisor || savingOrg}
                  className="bg-slate-50/70 dark:bg-slate-800/60 font-medium"
                />
                {isSupervisor && (
                  <Button
                    onClick={handleSaveOrg}
                    disabled={savingOrg || !orgName.trim()}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
                  >
                    {savingOrg ? (
                      <span className="flex items-center gap-1"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving</span>
                    ) : savedOrg ? (
                      <span className="flex items-center gap-1"><CheckCircle className="h-3.5 w-3.5" /> Saved</span>
                    ) : (
                      'Save'
                    )}
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Shift Settings */}
        <Card className="animate-fade-in-up animation-delay-1 border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm hover:shadow-md transition-shadow duration-300 overflow-hidden">
          <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <span className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                  <Clock className="h-4 w-4" />
                </span>
                <div>
                  <CardTitle className="text-base font-semibold text-slate-900 dark:text-white">Shift Timings & Grace Periods</CardTitle>
                  <CardDescription className="text-xs text-slate-500">Control start and end hours, plus late threshold allowances — existing check-ins are re-evaluated on save</CardDescription>
                </div>
              </div>
              {isSupervisor && (
                <Button size="sm" onClick={() => setAddShiftOpen(true)} className="gap-1.5 text-xs shrink-0 bg-indigo-600 hover:bg-indigo-700 text-white">
                  <Plus className="h-3.5 w-3.5" />
                  Add Shift
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            {loading ? (
              <div className="space-y-4 py-2">
                {[1, 2].map((i) => (
                  <div key={i} className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <Skeleton className="h-9 w-48 rounded-lg" />
                      <Skeleton className="h-8 w-20 rounded-lg" />
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Skeleton className="h-9 rounded-lg" />
                      <Skeleton className="h-9 rounded-lg" />
                      <Skeleton className="h-9 rounded-lg" />
                      <Skeleton className="h-9 rounded-lg" />
                    </div>
                  </div>
                ))}
              </div>
            ) : shifts.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <Clock className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="text-sm text-slate-400">No shifts configured.</p>
                {isSupervisor && (
                  <Button size="sm" variant="outline" onClick={() => setAddShiftOpen(true)} className="gap-1.5">
                    <Plus className="h-3.5 w-3.5" /> Create your first shift
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {shifts.map((shift) => {
                  const draft = draftFor(shift)
                  const dirty = isShiftDirty(shift)
                  const saving = savingShiftId === shift.id
                  const accent = shiftAccent(draft.name || shift.name)
                  const AccentIcon = accent.Icon
                  const overnight = isOvernightShift(draft.startTime, draft.endTime)
                  const lateAfter = TIME_REGEX.test(draft.startTime)
                    ? addMinutesToHHMM(draft.startTime, draft.graceMinutes)
                    : '—'

                  return (
                    <div
                      key={shift.id}
                      className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm transition-shadow hover:shadow-md"
                    >
                      <div className={cn('absolute inset-y-0 left-0 w-1', accent.bar)} />
                      <div className="p-4 sm:p-5 pl-5 sm:pl-6 space-y-4">
                        {/* Header row */}
                        <div className="flex items-center gap-3">
                          <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border', accent.chip)}>
                            <AccentIcon className="h-5 w-5" />
                          </span>
                          <div className="flex-1 min-w-0">
                            <Input
                              value={draft.name}
                              onChange={(e) => setDraft(shift, { name: e.target.value })}
                              disabled={!isSupervisor}
                              placeholder="Shift name (e.g. DAY, NIGHT)"
                              className="h-10 border-transparent bg-transparent px-0 text-base font-semibold shadow-none hover:border-slate-200 focus-visible:ring-0 focus-visible:border-indigo-400 dark:hover:border-slate-700 dark:focus-visible:border-indigo-500"
                            />
                          </div>
                          <span className={cn('hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border', accent.badge, 'border-transparent')}>
                            <CalendarClock className="h-3.5 w-3.5" />
                            {formatDuration(draft.startTime, draft.endTime)}
                          </span>
                          {overnight && (
                            <span className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                              <BedDouble className="h-3 w-3" /> Overnight
                            </span>
                          )}
                          {isSupervisor && (
                            <button
                              onClick={() => setDeletingShift(shift)}
                              disabled={saving}
                              className="p-2 rounded-lg text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors disabled:opacity-40"
                              title="Delete shift"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>

                        {/* Time fields */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="space-y-1.5">
                            <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                              <Sunrise className="h-3 w-3 text-amber-500" /> Start Time
                            </Label>
                            <div className="relative">
                              <Input
                                type="time"
                                value={draft.startTime}
                                onChange={(e) => setDraft(shift, { startTime: e.target.value })}
                                disabled={!isSupervisor}
                                className="pl-9 font-mono bg-slate-50/70 dark:bg-slate-800/60"
                              />
                              <Clock className={inputIconClass} />
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                              <Sunset className="h-3 w-3 text-orange-500" /> End Time
                            </Label>
                            <div className="relative">
                              <Input
                                type="time"
                                value={draft.endTime}
                                onChange={(e) => setDraft(shift, { endTime: e.target.value })}
                                disabled={!isSupervisor}
                                className="pl-9 font-mono bg-slate-50/70 dark:bg-slate-800/60"
                              />
                              <Clock className={inputIconClass} />
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                              <Timer className="h-3 w-3 text-indigo-500" /> Grace Period
                            </Label>
                            <div className="relative">
                              <Input
                                type="number"
                                min={0}
                                max={240}
                                value={draft.graceMinutes}
                                onChange={(e) => setDraft(shift, { graceMinutes: parseInt(e.target.value) || 0 })}
                                disabled={!isSupervisor}
                                className="pl-9 pr-12 font-mono bg-slate-50/70 dark:bg-slate-800/60"
                              />
                              <Timer className={inputIconClass} />
                              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">
                                min
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Meta + save bar */}
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                              <Timer className="h-3 w-3 text-indigo-500" />
                              Late after <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{lateAfter}</span>
                            </span>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                              <CalendarClock className="h-3 w-3 text-teal-500" />
                              <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{formatDuration(draft.startTime, draft.endTime)}</span> duration
                            </span>
                            {overnight && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-300">
                                <BedDouble className="h-3 w-3" /> Crosses midnight
                              </span>
                            )}
                          </div>

                          {isSupervisor && dirty && (
                            <div className="flex items-center gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                                <PencilLine className="h-3 w-3" /> Unsaved changes
                              </span>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => resetShiftDraft(shift)}
                                disabled={saving}
                                className="h-8 text-xs gap-1.5"
                              >
                                <RotateCcw className="h-3 w-3" /> Discard
                              </Button>
                              <Button
                                size="sm"
                                onClick={() => saveShift(shift)}
                                disabled={saving}
                                className="h-8 text-xs gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white"
                              >
                                {saving ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <CheckCircle className="h-3 w-3" />
                                )}
                                {saving ? 'Saving...' : 'Save Changes'}
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* System User Accounts */}
        <Card className="animate-fade-in-up animation-delay-2 border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm hover:shadow-md transition-shadow duration-300 overflow-hidden">
          <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <span className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                  <Shield className="h-4 w-4" />
                </span>
                <div>
                  <CardTitle className="text-base font-semibold text-slate-900 dark:text-white">Authorized System Users</CardTitle>
                  <CardDescription className="text-xs text-slate-500">Accounts with portal access — supervisors can assign duties and approve leave</CardDescription>
                </div>
              </div>
              {isSupervisor && (
                <Button size="sm" onClick={() => setAddUserOpen(true)} className="gap-1.5 text-xs shrink-0 bg-indigo-600 hover:bg-indigo-700 text-white">
                  <Plus className="h-3.5 w-3.5" />
                  Add User
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {appUsers.length > 0 ? (
                appUsers.map((user) => {
                  const isSelf = user.id === session?.user?.id
                  const isBusy = userActionId === user.id
                  return (
                    <div key={user.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={cn(
                          'w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shrink-0 border',
                          user.role === 'SUPERVISOR'
                            ? 'bg-indigo-100 text-indigo-700 border-indigo-200 dark:bg-indigo-950 dark:text-indigo-300 dark:border-indigo-800'
                            : 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-800'
                        )}>
                          {user.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate flex items-center gap-2">
                            {user.name}
                            {isSelf && (
                              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">(you)</span>
                            )}
                            {!user.isActive && (
                              <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">INACTIVE</span>
                            )}
                          </p>
                          <p className="text-xs text-slate-500 flex items-center gap-1.5 truncate">
                            <Mail className="h-3 w-3 shrink-0" />
                            {user.email}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        {/* Role control */}
                        {isSupervisor && !isSelf ? (
                          <Select
                            value={user.role}
                            onValueChange={(v) =>
                              patchUser(user.id, { role: v }, `${user.name} is now ${v === 'SUPERVISOR' ? 'a Supervisor' : 'a Viewer'}`)
                            }
                            disabled={isBusy}
                          >
                            <SelectTrigger className="h-8 w-[128px] text-xs font-semibold">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="SUPERVISOR">Supervisor</SelectItem>
                              <SelectItem value="VIEWER">Viewer</SelectItem>
                            </SelectContent>
                          </Select>
                        ) : (
                          <span
                            className={cn(
                              'text-xs font-semibold px-2.5 py-1 rounded-full border',
                              user.role === 'SUPERVISOR'
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                            )}
                          >
                            {user.role}
                          </span>
                        )}

                        {/* Shift scope control (supervisors only) */}
                        {user.role === 'SUPERVISOR' && isSupervisor && !isSelf && (
                          <Select
                            value={user.shiftScope || 'ALL'}
                            onValueChange={(v) =>
                              patchUser(user.id, { shiftScope: v === 'ALL' ? null : v }, `${user.name}'s shift scope updated`)
                            }
                            disabled={isBusy}
                          >
                            <SelectTrigger className="h-8 w-[128px] text-xs font-semibold" title="Shift scope">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="ALL">All shifts</SelectItem>
                              <SelectItem value="DAY">Day shift</SelectItem>
                              <SelectItem value="NIGHT">Night shift</SelectItem>
                              <SelectItem value="BOTH">Both shifts</SelectItem>
                            </SelectContent>
                          </Select>
                        )}
                        {user.role === 'SUPERVISOR' && user.shiftScope && isSelf && (
                          <span className="text-[10px] font-bold px-2 py-1 rounded-md bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                            {user.shiftScope === 'DAY' ? 'Day' : user.shiftScope === 'NIGHT' ? 'Night' : 'Both'} shift
                          </span>
                        )}

                        {/* Row actions */}
                        {isSupervisor && !isSelf && (
                          <div className="flex items-center gap-1 border-l border-slate-200 dark:border-slate-700 pl-2 ml-1">
                            <button
                              onClick={() => {
                                setResetPwUser(user)
                                setResetPwValue('')
                              }}
                              disabled={isBusy}
                              className="p-2 rounded-lg text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-40"
                              title="Reset password"
                            >
                              <KeyRound className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => patchUser(user.id, { isActive: !user.isActive }, user.isActive ? `${user.name} deactivated` : `${user.name} reactivated`)}
                              disabled={isBusy}
                              className={cn(
                                'p-2 rounded-lg transition-colors disabled:opacity-40',
                                user.isActive
                                  ? 'text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                                  : 'text-emerald-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                              )}
                              title={user.isActive ? 'Deactivate account' : 'Reactivate account'}
                            >
                              {isBusy ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : user.isActive ? (
                                <UserX className="h-4 w-4" />
                              ) : (
                                <UserCheck className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })
              ) : (
                <div className="py-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-indigo-100 dark:bg-indigo-950 flex items-center justify-center font-bold text-sm text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                      {(session?.user?.name || 'A').charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">{session?.user?.name || 'Administrator'}</p>
                      <p className="text-xs text-slate-500">{session?.user?.email}</p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800">
                    {session?.user?.role || 'SUPERVISOR'}
                  </span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Alert Settings */}
        <Card className="animate-fade-in-up animation-delay-3 border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm hover:shadow-md transition-shadow duration-300 overflow-hidden">
          <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center gap-2.5">
              <span className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
                <Bell className="h-4 w-4" />
              </span>
              <div>
                <CardTitle className="text-base font-semibold text-slate-900 dark:text-white">Attendance Alert Thresholds</CardTitle>
                <CardDescription className="text-xs text-slate-500">Configure automatic alerts for attendance patterns and issues</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-4 space-y-5">
            <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 px-4 py-3">
              <div className="flex items-center gap-3">
                <span className={cn(
                  'flex h-9 w-9 items-center justify-center rounded-lg border transition-colors',
                  alertSettings.enableAlerts
                    ? 'bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800'
                    : 'bg-slate-100 text-slate-400 border-slate-200 dark:bg-slate-800 dark:text-slate-500 dark:border-slate-700'
                )}>
                  <Bell className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">Enable Alerts</p>
                  <p className="text-xs text-slate-500">Show notifications when thresholds are exceeded</p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={alertSettings.enableAlerts}
                onClick={() => setAlertSettings(prev => ({ ...prev, enableAlerts: !prev.enableAlerts }))}
                disabled={!isSupervisor}
                className={cn(
                  'relative w-12 h-6 rounded-full transition-colors shrink-0 disabled:cursor-not-allowed disabled:opacity-60',
                  alertSettings.enableAlerts ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'
                )}
              >
                <span className={cn(
                  'absolute top-1 left-1 w-4 h-4 rounded-full bg-white shadow transition-transform',
                  alertSettings.enableAlerts ? 'translate-x-6' : 'translate-x-0'
                )} />
              </button>
            </div>

            <div className={cn('grid grid-cols-1 sm:grid-cols-3 gap-4 transition-opacity', !alertSettings.enableAlerts && 'opacity-50')}>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                <Label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-rose-500" /> High Absenteeism
                </Label>
                <div className="relative">
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={alertSettings.highAbsenteeismThreshold}
                    onChange={(e) => setAlertSettings(prev => ({ ...prev, highAbsenteeismThreshold: parseInt(e.target.value) || 0 }))}
                    disabled={!isSupervisor || !alertSettings.enableAlerts}
                    className="pr-8 font-mono bg-white dark:bg-slate-900"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">%</span>
                </div>
                <p className="text-[11px] text-slate-500">Alert when absent exceeds this rate</p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                <Label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-amber-500" /> High Late Arrivals
                </Label>
                <div className="relative">
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={alertSettings.highLateThreshold}
                    onChange={(e) => setAlertSettings(prev => ({ ...prev, highLateThreshold: parseInt(e.target.value) || 0 }))}
                    disabled={!isSupervisor || !alertSettings.enableAlerts}
                    className="pr-8 font-mono bg-white dark:bg-slate-900"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">%</span>
                </div>
                <p className="text-[11px] text-slate-500">Alert when late arrivals exceed this rate</p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                <Label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <TrendingUp className="h-3.5 w-3.5 text-emerald-500" /> Low Attendance
                </Label>
                <div className="relative">
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={alertSettings.lowAttendanceThreshold}
                    onChange={(e) => setAlertSettings(prev => ({ ...prev, lowAttendanceThreshold: parseInt(e.target.value) || 0 }))}
                    disabled={!isSupervisor || !alertSettings.enableAlerts}
                    className="pr-8 font-mono bg-white dark:bg-slate-900"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">%</span>
                </div>
                <p className="text-[11px] text-slate-500">Alert when attendance drops below this rate</p>
              </div>
            </div>

            {isSupervisor && (
              <Button
                onClick={handleSaveAlerts}
                disabled={savingAlerts}
                className="bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                {savingAlerts ? (
                  <span className="flex items-center gap-1"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...</span>
                ) : (
                  'Save Alert Settings'
                )}
              </Button>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Add Shift Dialog */}
      <Dialog open={addShiftOpen} onOpenChange={setAddShiftOpen}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Clock className="h-4 w-4 text-indigo-500" />
              Create New Shift
            </DialogTitle>
            <DialogDescription className="text-xs">
              Define a shift schedule. Overnight shifts (end before start) are supported automatically.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Shift Name</Label>
              <Input
                value={newShift.name}
                onChange={(e) => setNewShift({ ...newShift, name: e.target.value })}
                placeholder="e.g. MORNING, SWING, NIGHT"
                className="text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Start Time</Label>
                <Input
                  type="time"
                  value={newShift.startTime}
                  onChange={(e) => setNewShift({ ...newShift, startTime: e.target.value })}
                  className="font-mono text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">End Time</Label>
                <Input
                  type="time"
                  value={newShift.endTime}
                  onChange={(e) => setNewShift({ ...newShift, endTime: e.target.value })}
                  className="font-mono text-sm"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Grace Period (minutes)</Label>
              <Input
                type="number"
                min={0}
                max={240}
                value={newShift.graceMinutes}
                onChange={(e) => setNewShift({ ...newShift, graceMinutes: parseInt(e.target.value) || 0 })}
                className="font-mono text-sm"
              />
              <p className="text-[11px] text-slate-400">
                Guards signing in within this window after the start time are marked present, not late.
              </p>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setAddShiftOpen(false)} disabled={creatingShift}>
              Cancel
            </Button>
            <Button onClick={handleCreateShift} disabled={creatingShift} className="gap-2 bg-indigo-600 hover:bg-indigo-700 text-white">
              {creatingShift && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Shift
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Shift Dialog */}
      <Dialog open={!!deletingShift} onOpenChange={(v) => !v && setDeletingShift(null)}>
        <DialogContent className="sm:max-w-sm bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Trash2 className="h-4 w-4 text-rose-500" />
              Delete Shift
            </DialogTitle>
            <DialogDescription className="text-xs">
              Delete the <span className="font-semibold">{deletingShift?.name}</span> shift? This cannot be undone. Shifts with attendance or assignment records cannot be deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeletingShift(null)} disabled={!!deletingShiftId}>
              Cancel
            </Button>
            <Button
              onClick={handleDeleteShift}
              disabled={!!deletingShiftId}
              className="gap-2 bg-rose-600 hover:bg-rose-700 text-white"
            >
              {deletingShiftId ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Delete Shift
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add User Dialog */}
      <Dialog open={addUserOpen} onOpenChange={setAddUserOpen}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <UserCog className="h-4 w-4 text-indigo-500" />
              Create System User
            </DialogTitle>
            <DialogDescription className="text-xs">
              Supervisors can assign duties, approve leave and manage the roster. Viewers get read-only access.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Full Name</Label>
              <Input
                value={newUser.name}
                onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                placeholder="e.g. Vida Daboro"
                className="text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Email / Username</Label>
              <Input
                type="email"
                value={newUser.email}
                onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                placeholder="vida@pcc.gov.gh"
                className="text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Password</Label>
                <Input
                  type="text"
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  placeholder="Min 8 characters"
                  className="text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Role</Label>
                <Select value={newUser.role} onValueChange={(v) => setNewUser({ ...newUser, role: v })}>
                  <SelectTrigger className="h-9 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SUPERVISOR">Supervisor</SelectItem>
                    <SelectItem value="VIEWER">Viewer</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Shift Scope (supervisors only)</Label>
              <Select value={newUser.shiftScope || 'ALL'} onValueChange={(v) => setNewUser({ ...newUser, shiftScope: v === 'ALL' ? '' : v })}>
                <SelectTrigger className="h-9 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All shifts (admin)</SelectItem>
                  <SelectItem value="DAY">Day shift only</SelectItem>
                  <SelectItem value="NIGHT">Night shift only</SelectItem>
                  <SelectItem value="BOTH">Both shifts</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-slate-400">
                Scoped supervisors only see and assign guards for their shift on the Directory page.
              </p>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setAddUserOpen(false)} disabled={creatingUser}>
              Cancel
            </Button>
            <Button onClick={handleCreateUser} disabled={creatingUser} className="gap-2 bg-indigo-600 hover:bg-indigo-700 text-white">
              {creatingUser && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Account
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog open={!!resetPwUser} onOpenChange={(v) => !v && setResetPwUser(null)}>
        <DialogContent className="sm:max-w-sm bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <KeyRound className="h-4 w-4 text-blue-500" />
              Reset Password
            </DialogTitle>
            <DialogDescription className="text-xs">
              Set a new password for {resetPwUser?.name}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5 py-2">
            <Label className="text-xs font-semibold uppercase tracking-wide text-slate-500">New Password</Label>
            <Input
              type="text"
              value={resetPwValue}
              onChange={(e) => setResetPwValue(e.target.value)}
              placeholder="Min 8 characters"
              className="text-sm"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setResetPwUser(null)}>
              Cancel
            </Button>
            <Button onClick={handleResetPassword} disabled={userActionId === resetPwUser?.id} className="gap-2 bg-indigo-600 hover:bg-indigo-700 text-white">
              {userActionId === resetPwUser?.id && <Loader2 className="h-4 w-4 animate-spin" />}
              Reset Password
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
