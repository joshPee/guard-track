// Shared duty-roster eligibility rules — the same rules /directory uses to
// decide which guards supervisors can assign to a shift. Used by the patrol
// assessment portal so officers only ever see guards that were actually
// assignable to that shift.

// Isaac Owusu Awortwe (GT-055, Snr Supervisor) also serves as a duty guard
// and must remain assignable despite his supervisory designation.
const DUTY_EXEMPT_BADGES = new Set(['GT-055'])

export function isNonDutyGuard(guard: { badgeId?: string | null; excludeFromDuty?: boolean | null; designation?: string | null }): boolean {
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

// GuardShiftType → eligible for a shift name. Mirrors /directory: DAY shifts
// take DAY+BOTH, NIGHT shifts take NIGHT+BOTH, unlabeled shifts take any
// rostered guard. OUTSIDE (external deployment) is never roster-eligible.
export function shiftTypeEligibleForShift(shiftType: string, shiftName: string): boolean {
  if (shiftType === 'OUTSIDE') return false
  const name = shiftName.toLowerCase()
  const isDay = name.includes('day')
  const isNight = name.includes('night')
  if (isDay) return shiftType === 'DAY' || shiftType === 'BOTH'
  if (isNight) return shiftType === 'NIGHT' || shiftType === 'BOTH'
  return true
}
