'use client'

import Image from 'next/image'
import { useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import {
  MapPin,
  Phone,
  Sun,
  Moon,
  Building2,
  CalendarCheck,
  Copy,
  Check,
  Info,
  ShieldCheck,
  IdCard,
  UserX,
} from 'lucide-react'

export interface GuardCardGuard {
  id: string
  fullName: string
  badgeId: string
  phone: string | null
  photoUrl: string | null
  shiftType: string
  designation?: string | null
}

export interface GuardCardProps {
  guard: GuardCardGuard
  /** Assigned duty point name (if any) */
  dutyPointName?: string | null
  /** Default duty point name (shown as fallback hint when unassigned) */
  defaultDutyPointName?: string | null
  /** Whether the guard is excused for this date */
  excused?: boolean
  excuseReason?: string | null
  /** Active shift context ('DAY' | 'NIGHT' | null) to hide redundant shift badges */
  activeShiftContext?: 'DAY' | 'NIGHT' | null
  /** Optional custom top slot (e.g. Assign Mode dropdown) */
  topSlot?: React.ReactNode
  /** Selection checkbox support */
  selectable?: boolean
  selected?: boolean
  onToggleSelect?: () => void
  /** Highlight card as modified (unsaved draft) */
  modified?: boolean
  /** Optional live check-in status for the selected shift */
  attendanceStatus?: { inTime: string | null; status: string | null; minutesLate?: number } | null
  /** Optional click handler for guard avatar/name to open detail modal */
  onOpenDetail?: () => void
}

export function getGuardInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

export function GuardCard({
  guard,
  dutyPointName,
  defaultDutyPointName,
  excused = false,
  excuseReason,
  activeShiftContext = null,
  topSlot,
  selectable = false,
  selected = false,
  onToggleSelect,
  modified = false,
  attendanceStatus = null,
  onOpenDetail,
}: GuardCardProps) {
  const [copiedPhone, setCopiedPhone] = useState(false)

  const lowerDuty = (dutyPointName || '').toLowerCase()
  const isOffDuty = lowerDuty.includes('off duty') || lowerDuty.includes('off day')
  const isOutside =
    guard.shiftType === 'OUTSIDE' ||
    lowerDuty.includes('outside deployment') ||
    lowerDuty.includes('outside')

  const isAssignedCampus = !!dutyPointName && !excused && !isOffDuty && !isOutside && attendanceStatus?.status !== 'AWOL'
  const isAwol =
    attendanceStatus?.status === 'AWOL' ||
    lowerDuty === 'awol' ||
    lowerDuty.includes('without permission')

  const isCheckedIn = !!attendanceStatus?.inTime
  const isLate = isCheckedIn && attendanceStatus?.status === 'LATE'
  const isNotIn = isAssignedCampus && !isAwol && !!attendanceStatus && !isCheckedIn

  const avatarRingClass = excused
    ? 'ring-2 ring-violet-500/80 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
    : isAwol
      ? 'ring-2 ring-red-600 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
      : isOffDuty
        ? 'ring-2 ring-slate-300 dark:ring-slate-600 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
        : isOutside
          ? 'ring-2 ring-sky-500/80 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
          : isLate
            ? 'ring-2 ring-amber-500/90 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
            : isNotIn
              ? 'ring-2 ring-slate-300 dark:ring-slate-600 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
              : isAssignedCampus
                ? 'ring-2 ring-emerald-500/90 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
                : 'ring-2 ring-slate-200 dark:ring-slate-700 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'

  const showShiftBadge =
    !isOutside &&
    guard.shiftType !== 'OUTSIDE' &&
    (activeShiftContext === null ||
      guard.shiftType === 'BOTH' ||
      guard.shiftType !== activeShiftContext)

  const handleCopyPhone = async (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!guard.phone) return
    try {
      await navigator.clipboard.writeText(guard.phone)
      setCopiedPhone(true)
      setTimeout(() => setCopiedPhone(false), 1800)
    } catch {
      // Clipboard API unavailable
    }
  }

  const topBarClass = excused
    ? 'bg-gradient-to-r from-violet-500 to-purple-500'
    : isAwol
      ? 'bg-gradient-to-r from-red-600 to-rose-500'
      : isOffDuty
        ? 'bg-slate-300 dark:bg-slate-700'
        : isOutside
          ? 'bg-gradient-to-r from-sky-500 to-blue-500'
          : isLate
            ? 'bg-gradient-to-r from-amber-500 to-orange-400'
            : isNotIn
              ? 'bg-slate-300 dark:bg-slate-700'
              : isAssignedCampus
                ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                : 'bg-slate-200 dark:bg-slate-700'

  const renderDutyPostHeader = () => {
    if (topSlot) {
      return (
        <div className="px-4 py-2.5 bg-emerald-50/50 dark:bg-emerald-950/20 border-b border-emerald-100/80 dark:border-emerald-900/40">
          {topSlot}
        </div>
      )
    }

    if (isAwol) {
      return (
        <div
          title="Absent without permission"
          className="px-4 py-2.5 bg-red-50/70 dark:bg-red-950/30 border-b border-red-100/80 dark:border-red-900/40 flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <UserX className="h-3.5 w-3.5 text-red-600 dark:text-red-400 shrink-0" />
            <span className="font-semibold text-xs text-red-900 dark:text-red-200 truncate">
              Absent Without Permission
            </span>
          </div>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold tracking-wide shrink-0">
            Absent
          </span>
        </div>
      )
    }

    if (excused) {
      const label = `Excused${excuseReason ? ` — ${excuseReason}` : ''}`
      return (
        <div
          title={label}
          className="px-4 py-2.5 bg-violet-50/70 dark:bg-violet-950/25 border-b border-violet-100/80 dark:border-violet-900/40 flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <CalendarCheck className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
            <span className="font-semibold text-xs text-violet-900 dark:text-violet-200 truncate">
              {excuseReason ? excuseReason : 'Excused Leave'}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-600 text-white text-[10px] font-semibold shrink-0">
            <ShieldCheck className="w-3 h-3" />
            Excused
          </span>
        </div>
      )
    }

    if (isOffDuty) {
      return (
        <div
          title="Off Duty (Day Off)"
          className="px-4 py-2.5 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <Moon className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <span className="font-semibold text-xs text-slate-600 dark:text-slate-300 truncate">
              Off Duty
            </span>
          </div>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-semibold shrink-0">
            Day Off
          </span>
        </div>
      )
    }

    if (isOutside) {
      return (
        <div
          title={dutyPointName || 'Outside Deployment'}
          className="px-4 py-2.5 bg-sky-50/70 dark:bg-sky-950/25 border-b border-sky-100/80 dark:border-sky-900/40 flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <Building2 className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
            <span className="font-semibold text-xs text-sky-900 dark:text-sky-200 truncate">
              Outside Deployment
            </span>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-600 text-white text-[10px] font-semibold shrink-0">
            <ShieldCheck className="w-3 h-3" />
            External
          </span>
        </div>
      )
    }

    if (dutyPointName) {
      return (
        <div
          title={dutyPointName}
          className="px-4 py-2.5 bg-slate-50/50 dark:bg-slate-800/30 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <MapPin
              className={`h-3.5 w-3.5 shrink-0 ${
                isLate
                  ? 'text-amber-500'
                  : isNotIn
                    ? 'text-slate-400'
                    : 'text-emerald-600 dark:text-emerald-400'
              }`}
            />
            <span className="font-semibold text-xs sm:text-[13px] text-slate-800 dark:text-slate-100 truncate">
              {dutyPointName}
            </span>
          </div>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
              isLate
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                : isNotIn
                  ? 'bg-slate-200/80 dark:bg-slate-700/80 text-slate-600 dark:text-slate-300'
                  : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isLate ? 'bg-amber-500' : isNotIn ? 'bg-slate-400' : 'bg-emerald-500'
              }`}
            />
            {isLate ? 'Late' : isNotIn ? 'Pending' : 'On Post'}
          </span>
        </div>
      )
    }

    const fallbackText = defaultDutyPointName ? `Default: ${defaultDutyPointName}` : 'Unassigned'
    return (
      <div
        title={fallbackText}
        className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span className="font-medium text-xs text-slate-600 dark:text-slate-300 truncate">
            {fallbackText}
          </span>
        </div>
        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-semibold shrink-0">
          Unassigned
        </span>
      </div>
    )
  }

  const avatarContent = guard.photoUrl ? (
    <Image
      src={guard.photoUrl}
      alt={guard.fullName}
      fill
      sizes="64px"
      className="object-cover object-[50%_10%] transition-transform duration-300 group-hover:scale-105"
    />
  ) : (
    <span className="font-bold text-sm text-emerald-800 dark:text-emerald-200 tracking-wider">
      {getGuardInitials(guard.fullName)}
    </span>
  )

  return (
    <Card
      className={`group relative border shadow-xs hover:shadow-xl hover:shadow-slate-200/70 dark:hover:shadow-black/50 hover:-translate-y-0.5 transition-all duration-200 bg-white dark:bg-slate-900 rounded-2xl overflow-hidden flex flex-col justify-between ${selected
          ? 'border-emerald-600 ring-2 ring-emerald-500/35 bg-emerald-50/15 dark:bg-emerald-950/20'
          : modified
            ? 'border-amber-400 ring-2 ring-amber-300/40 dark:border-amber-600 dark:ring-amber-800/40'
            : isAwol
              ? 'border-red-200/90 dark:border-red-900/60 hover:border-red-400'
              : 'border-slate-200/80 dark:border-slate-800 hover:border-emerald-300/70 dark:hover:border-emerald-700/70'
        }`}
    >
      {/* Top Status Accent Bar */}
      <div className={`h-[3px] w-full ${topBarClass}`} />

      {/* A. Duty Post Header */}
      {renderDutyPostHeader()}

      <CardContent className="p-0 flex-1 flex flex-col justify-between">
        {/* B. Guard Profile Section */}
        <div className="p-4 flex items-center gap-3.5">
          {/* Portrait Avatar with Status Check Dot */}
          <div className="relative shrink-0">
            {onOpenDetail ? (
              <button
                type="button"
                onClick={onOpenDetail}
                className={`relative w-16 h-16 rounded-2xl overflow-hidden bg-gradient-to-br from-emerald-500/15 to-teal-500/15 dark:from-slate-800 dark:to-slate-700 shadow-xs flex items-center justify-center cursor-pointer transition-transform duration-200 ${avatarRingClass}`}
                title="View guard details"
              >
                {avatarContent}
              </button>
            ) : (
              <div
                className={`relative w-16 h-16 rounded-2xl overflow-hidden bg-gradient-to-br from-emerald-500/15 to-teal-500/15 dark:from-slate-800 dark:to-slate-700 shadow-xs flex items-center justify-center ${avatarRingClass}`}
              >
                {avatarContent}
              </div>
            )}

            {isAwol ? (
              <span
                className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-red-600 text-white flex items-center justify-center ring-2 ring-white dark:ring-slate-900 shadow-xs"
                title="Absent without permission"
              >
                <UserX className="w-2.5 h-2.5 stroke-[2.5]" />
              </span>
            ) : isAssignedCampus && (isCheckedIn || !attendanceStatus) ? (
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full text-white flex items-center justify-center ring-2 ring-white dark:ring-slate-900 shadow-xs ${
                  isLate ? 'bg-amber-500' : 'bg-emerald-600'
                }`}
                title={isLate ? 'Checked in late' : isCheckedIn ? 'Checked in' : 'Assigned to active post'}
              >
                <Check className="w-2.5 h-2.5 stroke-[3]" />
              </span>
            ) : null}
          </div>

          {/* Name, Badge ID, Shift & Designation */}
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              {onOpenDetail ? (
                <button
                  type="button"
                  onClick={onOpenDetail}
                  className="text-left font-bold text-sm sm:text-[15px] text-slate-900 dark:text-white leading-snug line-clamp-1 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 hover:underline transition-colors cursor-pointer"
                  title={guard.fullName}
                >
                  {guard.fullName}
                </button>
              ) : (
                <h3
                  className="font-bold text-sm sm:text-[15px] text-slate-900 dark:text-white leading-snug line-clamp-1 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors"
                  title={guard.fullName}
                >
                  {guard.fullName}
                </h3>
              )}

              {selectable && onToggleSelect && (
                <label
                  className="relative inline-flex items-center justify-center cursor-pointer shrink-0 p-0.5"
                  title={selected ? 'Deselect guard' : 'Select guard for batch action'}
                >
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={onToggleSelect}
                    className="peer sr-only"
                  />
                  <span className="w-5 h-5 rounded-md border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 peer-checked:bg-emerald-600 peer-checked:border-emerald-600 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500/40 flex items-center justify-center transition-colors">
                    {selected && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                  </span>
                </label>
              )}
            </div>

            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                {guard.badgeId}
              </span>
              {guard.designation && (
                <>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="font-semibold text-amber-600 dark:text-amber-400 truncate">
                    {guard.designation}
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {showShiftBadge && (
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${guard.shiftType === 'DAY'
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : guard.shiftType === 'NIGHT'
                        ? 'bg-indigo-950 text-white dark:bg-purple-950/80 dark:text-purple-200'
                        : 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                    }`}
                >
                  {guard.shiftType === 'DAY' ? (
                    <>
                      <Sun className="w-2.5 h-2.5" /> Day
                    </>
                  ) : guard.shiftType === 'NIGHT' ? (
                    <>
                      <Moon className="w-2.5 h-2.5" /> Night
                    </>
                  ) : (
                    'Both Shifts'
                  )}
                </span>
              )}

              {!isAwol && attendanceStatus && !isOffDuty && !excused && !isOutside && (
                attendanceStatus.inTime ? (
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full tabular-nums ${
                      isLate
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    }`}
                    title={
                      isLate && attendanceStatus.minutesLate
                        ? `Checked in ${attendanceStatus.minutesLate}m late`
                        : 'Checked in time'
                    }
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${isLate ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                    In{' '}
                    {new Date(attendanceStatus.inTime).toLocaleTimeString('en-US', {
                      hour: 'numeric',
                      minute: '2-digit',
                      hour12: true,
                    })}
                    {isLate && attendanceStatus.minutesLate ? ` · ${attendanceStatus.minutesLate}m` : ''}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                    Not In
                  </span>
                )
              )}
            </div>
          </div>
        </div>

        {/* C. Contact and Action Section */}
        <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between gap-2">
          {guard.phone ? (
            <>
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
                  <Phone className="w-3 h-3" />
                </span>
                <span className="font-mono text-xs sm:text-[13px] font-semibold text-slate-700 dark:text-slate-200 truncate">
                  {guard.phone}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={`tel:${guard.phone}`}
                  className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs font-semibold shadow-xs shadow-emerald-600/20 transition-all"
                  title="Call guard"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Call</span>
                </a>
                <button
                  type="button"
                  onClick={handleCopyPhone}
                  className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center transition-colors cursor-pointer"
                  title={copiedPhone ? 'Copied!' : 'Copy phone number'}
                >
                  {copiedPhone ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
                {onOpenDetail && (
                  <button
                    type="button"
                    onClick={onOpenDetail}
                    className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center transition-colors cursor-pointer"
                    title="Guard details"
                  >
                    <Info className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <span className="text-xs text-slate-400 italic">No phone on file</span>
              {onOpenDetail && (
                <button
                  type="button"
                  onClick={onOpenDetail}
                  className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  title="Guard details"
                >
                  <Info className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
