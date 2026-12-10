export interface ShiftConfig {
  id: string
  name: string
  startTime: string
  endTime: string
  graceMinutes: number
}

export const DEFAULT_DAY_SHIFT: ShiftConfig = {
  id: 'day-shift',
  name: 'DAY',
  startTime: '05:30',
  endTime: '17:30',
  graceMinutes: 20,
}

export const DEFAULT_NIGHT_SHIFT: ShiftConfig = {
  id: 'night-shift',
  name: 'NIGHT',
  startTime: '17:30',
  endTime: '05:30',
  graceMinutes: 20,
}

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0)
}

export function fromMinutes(totalMins: number): string {
  const wrapped = ((totalMins % 1440) + 1440) % 1440
  const h = Math.floor(wrapped / 60)
  const m = wrapped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function addMinutesToHHMM(hhmm: string, deltaMinutes: number): string {
  return fromMinutes(toMinutes(hhmm) + deltaMinutes)
}

/**
 * Evaluate whether a sign-in time (HH:mm) is late for a given shift config.
 * Handles both standard Day shifts (startTime < endTime) and overnight Night shifts (startTime > endTime).
 */
export function evaluateShiftLateness(
  signInHHMM: string,
  shift: Pick<ShiftConfig, 'startTime' | 'endTime' | 'graceMinutes'>
): { isLate: boolean; minutesLate: number } {
  const signInMins = toMinutes(signInHHMM)
  const startMins = toMinutes(shift.startTime)
  const endMins = toMinutes(shift.endTime)
  const isOvernight = startMins > endMins

  let diff = signInMins - startMins
  if (isOvernight && signInMins < endMins) {
    // Signed in after midnight during an overnight shift (e.g. 00:30 during 17:30-05:30)
    diff = signInMins + 1440 - startMins
  }

  if (diff > shift.graceMinutes) {
    return { isLate: true, minutesLate: diff }
  }
  return { isLate: false, minutesLate: 0 }
}

/**
 * Evaluate a concrete sign-in timestamp against a shift's current timings.
 * Mirrors the server-side lateness rules used when attendance is recorded:
 * overnight shifts roll the start back to the previous day for post-midnight
 * sign-ins, and anything beyond graceMinutes counts as LATE.
 */
export function evaluateSignInLateness(
  signInTime: Date,
  shift: Pick<ShiftConfig, 'startTime' | 'endTime' | 'graceMinutes'>
): { status: 'PRESENT' | 'LATE'; minutesLate: number } {
  const [sh, sm] = shift.startTime.split(':').map(Number)
  const [eh, em] = shift.endTime.split(':').map(Number)

  const shiftStart = new Date(signInTime)
  shiftStart.setHours(sh, sm, 0, 0)

  const isOvernight = shift.startTime > shift.endTime
  if (isOvernight && signInTime < shiftStart) {
    const shiftEnd = new Date(signInTime)
    shiftEnd.setHours(eh, em, 0, 0)
    if (signInTime <= shiftEnd) {
      shiftStart.setDate(shiftStart.getDate() - 1)
    }
  }

  const diffMinutes = Math.floor((signInTime.getTime() - shiftStart.getTime()) / 60000)
  if (diffMinutes > shift.graceMinutes) {
    return { status: 'LATE', minutesLate: diffMinutes }
  }
  return { status: 'PRESENT', minutesLate: 0 }
}

/**
 * Generate quick time-preset chips around a shift's startTime and graceMinutes.
 */
export function buildShiftTimePresets(startTime: string, graceMinutes: number): string[] {
  const offsets = [-15, -10, -5, 0, 5, 10, graceMinutes, graceMinutes + 15]
  const unique = Array.from(new Set(offsets.map((off) => addMinutesToHHMM(startTime, off))))
  return unique
}

export function resolveShiftConfig(shifts: ShiftConfig[], shiftId: string): ShiftConfig {
  const found = shifts.find((s) => s.id === shiftId)
  if (found) return found
  return shiftId.toLowerCase().includes('night') ? DEFAULT_NIGHT_SHIFT : DEFAULT_DAY_SHIFT
}
