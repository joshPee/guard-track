'use client'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts'
import { Shield } from 'lucide-react'

interface AttendanceBreakdownCardProps {
  present: number
  late: number
  absent: number
  notSignedIn: number
  /** Check-in counts per hour (index 0-23) */
  hourlyCheckIns: number[]
}

const STATUS_COLORS = {
  PRESENT: '#10b981',
  LATE: '#f59e0b',
  ABSENT: '#f43f5e',
  NOT_SIGNED_IN: '#94a3b8',
} as const

const CHART_TOOLTIP_STYLE = {
  borderRadius: '10px',
  border: '1px solid rgba(148,163,184,0.25)',
  fontSize: '12px',
  boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
} as const

export function AttendanceBreakdownCard({
  present,
  late,
  absent,
  notSignedIn,
  hourlyCheckIns,
}: AttendanceBreakdownCardProps) {
  const donutData = [
    { name: 'Present', value: present, color: STATUS_COLORS.PRESENT },
    { name: 'Late', value: late, color: STATUS_COLORS.LATE },
    { name: 'Absent', value: absent, color: STATUS_COLORS.ABSENT },
    { name: 'Not Signed In', value: notSignedIn, color: STATUS_COLORS.NOT_SIGNED_IN },
  ].filter((d) => d.value > 0)

  const total = present + late + absent + notSignedIn

  const hourlyData = hourlyCheckIns.map((count, hour) => ({
    hour: `${String(hour).padStart(2, '0')}:00`,
    checkIns: count,
  }))

  return (
    <Card className="border-slate-200/50 dark:border-slate-700/50 shadow-lg animate-fade-in-up font-ibm-plex-sans backdrop-blur-sm bg-white/80 dark:bg-slate-900/80">
      <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
        <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
          <Shield className="h-4 w-4 text-emerald-600" />
          Today's Attendance Analytics
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-4">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-6 items-center">
          {/* Donut */}
          <div className="md:col-span-2 flex flex-col items-center">
            <div className="relative h-44 w-44">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={78}
                    paddingAngle={3}
                    strokeWidth={0}
                  >
                    {donutData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={CHART_TOOLTIP_STYLE}
                    formatter={(value: any, name: any) => [`${value} guards`, name]}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-2xl font-bold text-slate-900 dark:text-white">
                  {total}
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Guards
                </span>
              </div>
            </div>
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 mt-2">
              {donutData.map((d) => (
                <span key={d.name} className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                  {d.name} · {d.value}
                </span>
              ))}
            </div>
          </div>

          {/* Hourly check-ins */}
          <div className="md:col-span-3 h-52">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Check-ins by hour
            </p>
            <ResponsiveContainer width="100%" height="85%">
              <BarChart data={hourlyData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                <XAxis
                  dataKey="hour"
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                  interval={2}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={CHART_TOOLTIP_STYLE}
                  cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                  formatter={(value: any) => [`${value} check-ins`, 'Total']}
                  labelFormatter={(label) => `Hour: ${label}`}
                />
                <Bar dataKey="checkIns" fill="#10b981" radius={[3, 3, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
