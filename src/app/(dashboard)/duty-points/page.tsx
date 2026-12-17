'use client'

import { useEffect, useState, useMemo } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  MapPin,
  Search,
  Plus,
  Building,
  CheckCircle2,
  Users,
  Filter,
  Shield,
  Layers,
  ArrowUpDown,
  Edit2,
  Trash2,
  Loader2,
  AlertCircle,
  AlertTriangle,
  DoorOpen,
  Landmark,
  Home,
  Warehouse,
  Building2,
  QrCode,
  Printer,
} from 'lucide-react'
import { useSession } from 'next-auth/react'
import { PageHeader } from '@/components/ui/page-header'
import { Breadcrumb } from '@/components/ui/breadcrumb'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import { NumberTicker } from '@/components/magicui/number-ticker'

interface Zone {
  id: string
  name: string
}

interface DutyPoint {
  id: string
  name: string
  isActive: boolean
  zoneId: string
  requiredGuards: number | null
  zone: {
    id: string
    name: string
  }
  _count?: {
    guards: number
  }
}

// Canonical ordering provided by management
const OFFICIAL_ORDER = [
  'Abraham Tetteh Nartey Block',
  'Lawrence Annor Nyarko Block(PSTM Hostel)*',
  'John Bart Plange Block',
  'David Yaw Anti Owusu Block',
  'Patrick Asiamah (Block)',
  'Main Gate',
  'Fred Diabene Walker (Auditorium)',
  'Stephen Henry Ankamah',
  'James Gyimah Block',
  'Joseph Egyir Paintsil',
  'Perpetual Owusu',
  'Samuel Richard Asomaning',
  'George Alphonso Wood',
  'Children Resource Center',
  'David Mills Block(PSTM Administration Block)*',
  'Lectures Block*',
  'Eunice Addison Block',
  'Josiah Coffie Quaye',
  'Staff Quarters',
  'Water Storage',
  "Center Manager's Quarters",
]

// Zone-aware icons for duty posts
function getZoneIcon(zoneName?: string) {
  const z = (zoneName || '').toLowerCase()
  if (z.includes('gate') || z.includes('front') || z.includes('entrance')) return DoorOpen
  if (z.includes('auditorium') || z.includes('assembly') || z.includes('hall')) return Landmark
  if (z.includes('residential') || z.includes('admin') || z.includes('quarter') || z.includes('staff')) return Home
  if (z.includes('storage') || z.includes('water') || z.includes('utility') || z.includes('plant')) return Warehouse
  if (z.includes('hostel') || z.includes('pstm') || z.includes('block') || z.includes('lecture')) return Building2
  return MapPin
}

export default function DutyPointsPage() {
  const { data: session } = useSession()
  const [dutyPoints, setDutyPoints] = useState<DutyPoint[]>([])
  const [zones, setZones] = useState<Zone[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selectedZone, setSelectedZone] = useState<string>('ALL')

  // Dialog state
  const [showAddModal, setShowAddModal] = useState(false)
  const [editingPoint, setEditingPoint] = useState<DutyPoint | null>(null)
  const [deactivatingPoint, setDeactivatingPoint] = useState<DutyPoint | null>(null)
  const [qrPoint, setQrPoint] = useState<DutyPoint | null>(null)
  const [formSubmitting, setFormSubmitting] = useState(false)
  const [formError, setFormError] = useState('')

  const [formData, setFormData] = useState({
    name: '',
    zoneId: '',
    isActive: true,
    requiredGuards: '1',
  })

  useEffect(() => {
    fetchDutyPoints()
    fetchZones()
  }, [])

  const fetchDutyPoints = async () => {
    try {
      const res = await fetch('/api/duty-points')
      if (res.ok) {
        const data = await res.json()
        setDutyPoints(data)
      }
    } catch (error) {
      console.error('Error fetching duty points:', error)
    } finally {
      setLoading(false)
    }
  }

  const fetchZones = async () => {
    try {
      const res = await fetch('/api/zones')
      if (res.ok) {
        const data = await res.json()
        setZones(data)
      }
    } catch (error) {
      console.error('Error fetching zones:', error)
    }
  }

  const isSupervisor = session?.user?.role === 'SUPERVISOR'

  // Extract unique zones for filter tabs
  const zonesList = useMemo(() => {
    const set = new Set<string>()
    dutyPoints.forEach((dp) => {
      if (dp.zone?.name) set.add(dp.zone.name)
    })
    return Array.from(set).sort()
  }, [dutyPoints])

  // Sort by official 1-21 order, then filter
  const sortedAndFiltered = useMemo(() => {
    return [...dutyPoints]
      .sort((a, b) => {
        const indexA = OFFICIAL_ORDER.findIndex(
          (name) => name.toLowerCase() === a.name.toLowerCase()
        )
        const indexB = OFFICIAL_ORDER.findIndex(
          (name) => name.toLowerCase() === b.name.toLowerCase()
        )

        if (indexA !== -1 && indexB !== -1) return indexA - indexB
        if (indexA !== -1) return -1
        if (indexB !== -1) return 1
        return a.name.localeCompare(b.name)
      })
      .filter((dp) => {
        const matchesSearch =
          search.trim() === '' ||
          dp.name.toLowerCase().includes(search.toLowerCase()) ||
          dp.zone?.name.toLowerCase().includes(search.toLowerCase())

        const matchesZone = selectedZone === 'ALL' || dp.zone?.name === selectedZone

        return matchesSearch && matchesZone
      })
  }, [dutyPoints, search, selectedZone])

  const totalAssignedGuards = dutyPoints.reduce(
    (sum, dp) => sum + (dp._count?.guards || 0),
    0
  )

  const understaffedCount = dutyPoints.filter(
    (dp) => dp.isActive && (dp._count?.guards ?? 0) < (dp.requiredGuards ?? 1)
  ).length

  const handleOpenAdd = () => {
    setFormData({
      name: '',
      zoneId: zones[0]?.id || '',
      isActive: true,
      requiredGuards: '1',
    })
    setFormError('')
    setShowAddModal(true)
  }

  const handleOpenEdit = (dp: DutyPoint) => {
    setEditingPoint(dp)
    setFormData({
      name: dp.name,
      zoneId: dp.zoneId,
      isActive: dp.isActive,
      requiredGuards: String(dp.requiredGuards ?? 1),
    })
    setFormError('')
  }

  const handleSaveDutyPoint = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormSubmitting(true)
    setFormError('')

    try {
      const isEdit = !!editingPoint
      const url = isEdit ? `/api/duty-points/${editingPoint.id}` : '/api/duty-points'
      const method = isEdit ? 'PUT' : 'POST'

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          requiredGuards: formData.requiredGuards ? parseInt(formData.requiredGuards, 10) : null,
        }),
      })

      if (!res.ok) {
        const errData = await res.json()
        throw new Error(errData.error || 'Failed to save duty point')
      }

      setShowAddModal(false)
      setEditingPoint(null)
      toast.success(isEdit ? 'Duty post updated successfully' : 'New duty point created')
      await fetchDutyPoints()
    } catch (err: any) {
      setFormError(err.message)
      toast.error(err.message)
    } finally {
      setFormSubmitting(false)
    }
  }

  const handleDeactivate = async () => {
    if (!deactivatingPoint) return
    setFormSubmitting(true)

    try {
      const res = await fetch(`/api/duty-points/${deactivatingPoint.id}`, {
        method: 'DELETE',
      })

      if (!res.ok) {
        throw new Error('Failed to deactivate duty point')
      }

      setDeactivatingPoint(null)
      toast.success('Duty post deactivated')
      await fetchDutyPoints()
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setFormSubmitting(false)
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6 font-ibm-plex-sans">
      {/* Breadcrumb Navigation */}
      <Breadcrumb
        items={[
          { label: 'Main Menu' },
          { label: 'Post & Deployment' },
        ]}
        backHref="/dashboard"
        backLabel="Dashboard"
      />

      <PageHeader
        icon={MapPin}
        title="Post & Deployment"
        description="Official list of campus security posts, patrol beats, and assigned zones"
        color="teal"
        stats={[
          { label: 'Total Posts', value: <NumberTicker value={dutyPoints.length} /> },
          { label: 'Campus Zones', value: <NumberTicker value={zonesList.length} /> },
          { label: 'Assigned Guards', value: <NumberTicker value={totalAssignedGuards} /> },
          { label: 'Understaffed', value: <NumberTicker value={understaffedCount} />, highlight: understaffedCount > 0 },
        ]}
        actions={
          isSupervisor ? (
            <Button
              onClick={handleOpenAdd}
              className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm gap-2"
            >
              <Plus className="h-4 w-4" />
              Add Duty Point
            </Button>
          ) : undefined
        }
      />

      {/* Main Table View Container */}
      <Card className="animate-fade-in-up border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm hover:shadow-md transition-shadow duration-300 overflow-hidden">
        {/* Table Toolbar */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Zone Filter Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 scrollbar-hide">
            <button
              onClick={() => setSelectedZone('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all duration-150 ${
                selectedZone === 'ALL'
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              All Posts ({dutyPoints.length})
            </button>
            {zonesList.map((zoneName) => {
              const count = dutyPoints.filter((dp) => dp.zone?.name === zoneName).length
              const isSelected = selectedZone === zoneName
              return (
                <button
                  key={zoneName}
                  onClick={() => setSelectedZone(zoneName)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all duration-150 flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-teal-600 text-white shadow-sm font-semibold'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <span>{zoneName}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Search Box */}
          <div className="relative w-full lg:w-72 shrink-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              className="pl-9 h-9 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700"
              placeholder="Search post name or zone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {/* Duty Points Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse table-enhanced">
            <thead>
              <tr className="bg-slate-50/80 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
                <th className="py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider w-16 text-center">
                  #
                </th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider min-w-[260px]">
                  Duty Point / Post
                </th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider min-w-[200px]">
                  Zone / Sector
                </th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider w-28 text-center">
                  Status
                </th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider w-36 text-center">
                  Guards Assigned
                </th>
                {isSupervisor && (
                  <th className="py-3 px-4 text-xs font-semibold text-slate-500 uppercase tracking-wider w-28 text-right">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
              {loading ? (
                Array.from({ length: 7 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="py-3.5 px-4"><Skeleton className="h-4 w-6" /></td>
                    <td className="py-3.5 px-4"><Skeleton className="h-4 w-44" /></td>
                    <td className="py-3.5 px-4"><Skeleton className="h-4 w-28" /></td>
                    <td className="py-3.5 px-4"><Skeleton className="h-5 w-20 rounded-full" /></td>
                    <td className="py-3.5 px-4"><Skeleton className="h-4 w-12" /></td>
                    {isSupervisor && (
                      <td className="py-3.5 px-4 text-right">
                        <Skeleton className="h-7 w-14 ml-auto rounded-lg" />
                      </td>
                    )}
                  </tr>
                ))
              ) : sortedAndFiltered.length === 0 ? (
                <tr>
                  <td colSpan={isSupervisor ? 6 : 5} className="py-14 text-center">
                    <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto mb-3">
                      <MapPin className="h-7 w-7 text-slate-400" />
                    </div>
                    <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                      {dutyPoints.length === 0 ? 'No duty points created yet' : `No posts match "${search}"`}
                    </p>
                    <p className="text-xs text-slate-400 mt-1 mb-3">
                      {dutyPoints.length === 0 ? 'Create your first duty post to start assigning guards' : 'Try a different search or zone filter'}
                    </p>
                    {dutyPoints.length === 0 && isSupervisor ? (
                      <Button onClick={handleOpenAdd} size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5">
                        <Plus className="h-3.5 w-3.5" />
                        Add Duty Point
                      </Button>
                    ) : (
                      <button
                        onClick={() => { setSearch(''); setSelectedZone('ALL') }}
                        className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                      >
                        Clear filters
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                sortedAndFiltered.map((dp, idx) => {
                  const officialIndex = OFFICIAL_ORDER.findIndex(
                    (name) => name.toLowerCase() === dp.name.toLowerCase()
                  )
                  const displayIndex = officialIndex !== -1 ? officialIndex + 1 : idx + 1

                  return (
                    <tr
                      key={dp.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors duration-150 group"
                    >
                      {/* # Number Index */}
                      <td className="py-3.5 px-4 text-center">
                        <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-xs font-semibold text-slate-600 dark:text-slate-400 group-hover:bg-teal-50 group-hover:text-teal-700 dark:group-hover:bg-teal-950/60 dark:group-hover:text-teal-300 transition-colors">
                          {displayIndex < 10 ? `0${displayIndex}` : displayIndex}
                        </span>
                      </td>

                      {/* Post Name */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          {(() => {
                            const ZoneIcon = getZoneIcon(dp.zone?.name)
                            return (
                              <div className="p-2 rounded-lg bg-teal-50 dark:bg-teal-950/40 text-teal-600 dark:text-teal-400 border border-teal-200/60 dark:border-teal-800/60 shrink-0">
                                <ZoneIcon className="h-4 w-4" />
                              </div>
                            )
                          })()}
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {dp.name}
                              </span>
                            </div>
                            <span className="text-xs text-slate-400">Post ID: {dp.id}</span>
                          </div>
                        </div>
                      </td>

                      {/* Zone */}
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <Layers className="h-3 w-3 opacity-60" />
                          {dp.zone?.name || 'Unassigned Zone'}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4 text-center">
                        {dp.isActive ? (
                          <span title="Active" aria-label="Active" className="inline-flex">
                            <span className="relative flex h-2.5 w-2.5">
                              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                            Inactive
                          </span>
                        )}
                      </td>

                      {/* Assigned Guards Count vs Required */}
                      <td className="py-3.5 px-4 text-center">
                        {(() => {
                          const assigned = dp._count?.guards ?? 0
                          const required = dp.requiredGuards ?? 1
                          const understaffed = dp.isActive && assigned < required
                          return (
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                                understaffed
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                              title={understaffed ? `Understaffed: needs ${required} guard${required !== 1 ? 's' : ''}` : undefined}
                            >
                              <Users className="h-3.5 w-3.5 text-slate-400" />
                              {assigned}
                              <span className="text-slate-400">/</span>
                              <span className={understaffed ? 'font-bold' : ''}>{required}</span>
                              {understaffed && <AlertTriangle className="h-3 w-3" />}
                            </span>
                          )
                        })()}
                      </td>

                      {/* Actions */}
                      {isSupervisor && (
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setQrPoint(dp)}
                              className="h-8 w-8 text-slate-400 hover:text-emerald-600"
                              title="Print Post QR Sticker"
                            >
                              <QrCode className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleOpenEdit(dp)}
                              className="h-8 px-2 text-xs text-slate-600 dark:text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 gap-1"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                              Edit
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setDeactivatingPoint(dp)}
                              className="h-8 w-8 text-slate-400 hover:text-rose-600"
                              title="Deactivate Duty Point"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Summary Bar */}
        <div className="py-3 px-4 bg-slate-50 dark:bg-slate-900/40 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing <strong className="text-slate-800 dark:text-slate-200">{sortedAndFiltered.length}</strong> of{' '}
            <strong className="text-slate-800 dark:text-slate-200">{dutyPoints.length}</strong> official posts
          </span>
          <span className="font-mono text-[11px] text-slate-400">
            Pentecost Convention Centre Security Division
          </span>
        </div>
      </Card>

      {/* Add / Edit Duty Point Modal */}
      <Dialog
        open={showAddModal || !!editingPoint}
        onOpenChange={(open) => {
          if (!open) {
            setShowAddModal(false)
            setEditingPoint(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-md bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-slate-900 dark:text-white">
              {editingPoint ? 'Edit Duty Post' : 'Add Duty Point'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {editingPoint
                ? 'Update security post details and campus sector allocation'
                : 'Create a new monitored security post or patrol beat'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveDutyPoint} className="space-y-4 py-2">
            {formError && (
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900 text-xs font-medium">
                {formError}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="postName" className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Duty Post / Building Name *
              </Label>
              <Input
                id="postName"
                required
                placeholder="e.g. Samuel Richard Asomaning Block"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="text-sm bg-slate-50 dark:bg-slate-800/80"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="zoneId" className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Assigned Zone / Campus Sector *
              </Label>
              <Select
                value={formData.zoneId}
                onValueChange={(val) => setFormData({ ...formData, zoneId: val })}
              >
                <SelectTrigger className="text-sm bg-slate-50 dark:bg-slate-800/80">
                  <SelectValue placeholder="Select campus zone..." />
                </SelectTrigger>
                <SelectContent className="max-h-60">
                  {zones.length === 0 ? (
                    <div className="p-2 text-xs text-slate-400 text-center">No zones available</div>
                  ) : (
                    zones.map((z) => (
                      <SelectItem key={z.id} value={z.id}>
                        {z.name}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="requiredGuards" className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Guards Required per Shift
              </Label>
              <Input
                id="requiredGuards"
                type="number"
                min={1}
                max={20}
                value={formData.requiredGuards}
                onChange={(e) => setFormData({ ...formData, requiredGuards: e.target.value })}
                className="text-sm bg-slate-50 dark:bg-slate-800/80"
              />
              <p className="text-[11px] text-slate-400">
                Used for understaffing alerts on rosters and coverage reports.
              </p>
            </div>

            {editingPoint && (
              <div className="space-y-1.5">
                <Label htmlFor="isActive" className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Post Active Status
                </Label>
                <Select
                  value={formData.isActive ? 'true' : 'false'}
                  onValueChange={(val) => setFormData({ ...formData, isActive: val === 'true' })}
                >
                  <SelectTrigger className="text-sm bg-slate-50 dark:bg-slate-800/80">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">ACTIVE (In Service)</SelectItem>
                    <SelectItem value="false">INACTIVE (Decommissioned)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowAddModal(false)
                  setEditingPoint(null)
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={formSubmitting}
                className="bg-teal-600 hover:bg-teal-700 text-white gap-1.5"
              >
                {formSubmitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
                  </>
                ) : (
                  'Save Duty Point'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Deactivate Confirmation Dialog */}
      <Dialog
        open={!!deactivatingPoint}
        onOpenChange={(open) => !open && setDeactivatingPoint(null)}
      >
        <DialogContent className="sm:max-w-md bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-rose-600" />
              Deactivate Duty Post
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Are you sure you want to deactivate <strong>{deactivatingPoint?.name}</strong>?
              It will be hidden from active attendance rosters until re-enabled.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeactivatingPoint(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={formSubmitting}
              onClick={handleDeactivate}
              className="bg-rose-600 hover:bg-rose-700 text-white"
            >
              {formSubmitting ? 'Deactivating...' : 'Confirm Deactivate'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Post QR Checkpoint Sticker Dialog */}
      <Dialog open={!!qrPoint} onOpenChange={(v) => !v && setQrPoint(null)}>
        <DialogContent className="sm:max-w-sm bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 print:border-0 print:shadow-none">
          {qrPoint && (() => {
            const origin = typeof window !== 'undefined' ? window.location.origin : ''
            const checkpointUrl = `${origin}/patrol-assessment?post=${qrPoint.id}`
            const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=${encodeURIComponent(checkpointUrl)}`
            return (
              <>
                <div className="border-2 border-slate-800 dark:border-slate-600 rounded-2xl p-6 text-center bg-white text-slate-900">
                  <div className="flex items-center justify-center gap-2 mb-2">
                    <img src="/pcc.png" alt="PCC" className="h-7 w-7 object-contain" />
                    <span className="text-xs font-extrabold tracking-widest uppercase text-slate-700">PCC SECOPS</span>
                  </div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 mb-3">
                    Patrol Checkpoint QR
                  </p>
                  <img
                    src={qrSrc}
                    alt={`QR code for ${qrPoint.name}`}
                    className="w-48 h-48 mx-auto rounded-lg border border-slate-200"
                  />
                  <h3 className="text-lg font-bold text-slate-900 mt-3">{qrPoint.name}</h3>
                  {qrPoint.zone?.name && (
                    <p className="text-xs text-slate-500">{qrPoint.zone.name}</p>
                  )}
                  <p className="text-[10px] font-mono text-slate-400 mt-2">ID: {qrPoint.id}</p>
                </div>
                <DialogFooter className="print:hidden pt-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setQrPoint(null)}>
                    Close
                  </Button>
                  <Button type="button" size="sm" onClick={() => window.print()} className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5">
                    <Printer className="h-3.5 w-3.5" /> Print Sticker
                  </Button>
                </DialogFooter>
              </>
            )
          })()}
        </DialogContent>
      </Dialog>
    </div>
  )
}
