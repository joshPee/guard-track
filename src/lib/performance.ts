// Guard Performance & Assessment — shared scoring rules.
//
// Daily assessments use a 100-point weighted framework. Each criterion is
// rated 1–5 by the inspecting officer; the rating maps linearly onto the
// criterion's weight ((rating - 1) / 4 * weight), so a rating of 1 scores 0
// points and 5 scores the full weight.
//
// The Punctuality & Attendance criterion is NOT officer-scored — it is derived
// from verified AttendanceRecord data at calculation time.

export interface AssessmentCriterion {
  key: string
  label: string
  weight: number // out of 100
  hint?: string
}

// Officer-scored criteria (90 points). Attendance contributes the remaining
// 10 points automatically.
export const ASSESSMENT_CRITERIA: AssessmentCriterion[] = [
  { key: 'uniform', label: 'Uniform & Personal Appearance', weight: 10, hint: 'Full uniform, badges, clean & well-groomed' },
  { key: 'alertness', label: 'Alertness & Vigilance', weight: 15, hint: 'Awake, scanning area, not distracted or dozing' },
  { key: 'conduct', label: 'Professional Conduct', weight: 10, hint: 'Respectful, composed, no foul language or disputes' },
  { key: 'postOrders', label: 'Compliance with Post Orders', weight: 15, hint: 'Follows instructions, procedures and access rules' },
  { key: 'communication', label: 'Communication & Coordination', weight: 10, hint: 'Clear radio use, reports issues, works with team' },
  { key: 'knowledge', label: 'Knowledge of Duties', weight: 10, hint: 'Knows post, equipment, emergency procedures' },
  { key: 'postMaintenance', label: 'Post Maintenance & Neatness', weight: 5, hint: 'Post clean, organized, equipment tidy' },
  { key: 'initiative', label: 'Initiative & Proactiveness', weight: 10, hint: 'Acts without prompting, reports hazards early' },
  { key: 'reporting', label: 'Reporting & Record Keeping', weight: 5, hint: 'Logbook/occurrence entries accurate & timely' },
]

export const ASSESSMENT_CRITERIA_TOTAL = ASSESSMENT_CRITERIA.reduce((s, c) => s + c.weight, 0)
export const ATTENDANCE_WEIGHT = 100 - ASSESSMENT_CRITERIA_TOTAL // 10

export const RATING_LABELS: Record<number, string> = {
  1: 'Poor',
  2: 'Below Standard',
  3: 'Satisfactory',
  4: 'Good',
  5: 'Excellent',
}

// Map a 1–5 rating to weighted points for a criterion.
export function ratingToPoints(rating: number, weight: number): number {
  const clamped = Math.min(5, Math.max(1, rating))
  return Math.round(((clamped - 1) / 4) * weight)
}

// Compute the officer-scored portion (0–90) from a scores map.
export function computeAssessmentScore(scores: Record<string, number>): number {
  let total = 0
  for (const c of ASSESSMENT_CRITERIA) {
    const rating = scores[c.key]
    if (typeof rating === 'number') total += ratingToPoints(rating, c.weight)
  }
  return total
}

// Attendance component (0–10 points) derived from a verified attendance status.
// OFF / LEAVE / EXCUSED days are excluded from assessment (return null).
export function attendanceScoreForStatus(status: string | null | undefined): number | null {
  switch (status) {
    case 'PRESENT':
      return 10
    case 'LATE':
      return 7
    case 'ABSENT':
    case 'AWOL':
      return 0
    default:
      return null // OFF, LEAVE, EXCUSED, or no record — excluded
  }
}

// Overall daily score = officer assessment (0–90) + attendance (0–10, if the
// guard had a countable attendance record that day).
export function computeDailyTotal(assessmentScore: number, attendanceStatus: string | null | undefined): number {
  const att = attendanceScoreForStatus(attendanceStatus)
  return assessmentScore + (att ?? 0)
}

// Monthly rollup weighting per inspect.txt: assessments 85%, attendance 15%.
// Both inputs are 0–100 percentages.
export function computeMonthlyOverall(assessmentAvg: number, attendancePct: number | null): number {
  if (attendancePct === null) return Math.round(assessmentAvg)
  return Math.round(assessmentAvg * 0.85 + attendancePct * 0.15)
}

// Attendance percentage for a set of daily statuses. Only countable days
// (PRESENT / LATE / ABSENT / AWOL) contribute; OFF, LEAVE and EXCUSED are excluded.
// PRESENT = 100, LATE = 80, ABSENT / AWOL = 0.
export function attendancePercent(statuses: string[]): number | null {
  const weights: Record<string, number> = { PRESENT: 100, LATE: 80, ABSENT: 0, AWOL: 0 }
  const vals = statuses.map((s) => weights[s]).filter((v): v is number => v !== undefined)
  if (vals.length === 0) return null
  return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)
}

// Minimum valid assessments before a guard is eligible for monthly ranking.
export const MIN_MONTHLY_ASSESSMENTS = 12

export function performanceRating(score: number): string {
  if (score >= 90) return 'Outstanding'
  if (score >= 80) return 'Excellent'
  if (score >= 70) return 'Good'
  if (score >= 60) return 'Fair'
  return 'Needs Improvement'
}
