'use client'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
  Legend,
} from 'recharts'
import { TrendingUp } from 'lucide-react'
import { format } from 'date-fns'

interface ReportInsightsProps {
  tab: 'daily' | 'weekly' | 'monthly'
  data: any
}

const TOOLTIP_STYLE = {
  borderRadius: '10px',
  border: '1px solid rgba(148,163,184,0.25)',
  fontSize: '12px',
  boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
} as const

const AXIS_TICK = { fontSize: 10, fill: '#94a3b8' } as const

export function ReportInsights({ tab, data }: ReportInsightsProps) {
  // ── Daily: hourly check-in histogram + status totals ──
  if (tab === 'daily' && Array.isArray(data)) {
    const hourly = new Array(24).fill(0) as number[]
    const statusCounts: Record<string, number> = {}
    data.forEach((r: any) => {
      if (r.signInTime) {
        hourly[new Date(r.signInTime).getHours()]++
      }
      statusCounts[r.status] = (statusCounts[r.status] || 0) + 1
    })
    const hourlyData = hourly.map((count, hour) => ({
      hour: `${String(hour).padStart(2, '0')}:00`,
      checkIns: count,
    }))

    return (
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm hover:shadow-md transition-shadow duration-300 animate-fade-in-up font-ibm-plex-sans">
        <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
          <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
            <TrendingUp className="h-4 w-4 text-blue-600" />
            Shift Check-In Timeline
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourlyData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="hour" tick={AXIS_TICK} interval={2} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                  formatter={(v: any) => [`${v} check-ins`, 'Total']}
                  labelFormatter={(l) => `Hour: ${l}`}
                />
                <Bar dataKey="checkIns" fill="#3b82f6" radius={[3, 3, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap gap-2 mt-3">
            {Object.entries(statusCounts).map(([status, count]) => (
              <span
                key={status}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              >
                {status} · {count}
              </span>
            ))}
          </div>
        </CardContent>
      </Card>
    )
  }

  // ── Weekly / Monthly: per-day status breakdown across guards ──
  if (data?.guards && Array.isArray(data.days)) {
    const perDay = data.days.map((dateStr: string) => {
      const agg = { present: 0, late: 0, absent: 0, other: 0 }
      data.guards.forEach((g: any) => {
        const day = g.days?.[dateStr]
        if (!day) {
          agg.other++
          return
        }
        const s = day.status
        if (s === 'PRESENT') agg.present++
        else if (s === 'LATE') agg.late++
        else if (s === 'ABSENT' || s === 'AWOL') agg.absent++
        else agg.other++
      })
      return {
        day: format(new Date(`${dateStr}T00:00:00`), tab === 'monthly' ? 'MMM d' : 'EEE'),
        ...agg,
      }
    })

    return (
      <Card className="border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-sm shadow-sm hover:shadow-md transition-shadow duration-300 animate-fade-in-up font-ibm-plex-sans">
        <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
          <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
            <TrendingUp className="h-4 w-4 text-blue-600" />
            Daily Attendance Breakdown
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={perDay} margin={{ top: 4, right: 8, left: -18, bottom: 0 }} barCategoryGap="20%">
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="day" tick={AXIS_TICK} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                <Legend wrapperStyle={{ fontSize: 11 }} iconSize={8} />
                <Bar dataKey="present" name="Present" stackId="a" fill="#10b981" />
                <Bar dataKey="late" name="Late" stackId="a" fill="#f59e0b" />
                <Bar dataKey="absent" name="Absent" stackId="a" fill="#f43f5e" />
                <Bar dataKey="other" name="Off/Leave" stackId="a" fill="#94a3b8" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    )
  }

  return null
}
