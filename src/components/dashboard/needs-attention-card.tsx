'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { AlertTriangle, Clock, UserX, CalendarCheck, ArrowRight } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'

interface NeedsAttentionItem {
  type: 'late' | 'absent' | 'leave' | 'missing-checkout'
  count: number
  label: string
  href: string
  icon: React.ComponentType<{ className?: string }>
  color: string
}

export function NeedsAttentionCard() {
  const [items, setItems] = useState<NeedsAttentionItem[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [attendanceRes, leaveRes] = await Promise.all([
          fetch('/api/attendance?date=' + new Date().toISOString().split('T')[0]),
          fetch('/api/leave?status=PENDING'),
        ])

        const attendanceData = attendanceRes.ok ? await attendanceRes.json() : null
        const leaveData = leaveRes.ok ? await leaveRes.json() : null

        const attentionItems: NeedsAttentionItem[] = []

        if (attendanceData?.records) {
          const lateCount = attendanceData.records.filter((r: any) => r.status === 'LATE').length
          const absentCount = attendanceData.records.filter((r: any) => r.status === 'ABSENT').length
          const missingCheckout = attendanceData.records.filter((r: any) => r.status === 'PRESENT' && !r.signOutTime).length

          if (lateCount > 0) {
            attentionItems.push({
              type: 'late',
              count: lateCount,
              label: 'Late check-ins',
              href: '/attendance',
              icon: Clock,
              color: 'text-amber-600 dark:text-amber-400',
            })
          }

          if (absentCount > 0) {
            attentionItems.push({
              type: 'absent',
              count: absentCount,
              label: 'Absent guards',
              href: '/attendance',
              icon: UserX,
              color: 'text-rose-600 dark:text-rose-400',
            })
          }

          if (missingCheckout > 0) {
            attentionItems.push({
              type: 'missing-checkout',
              count: missingCheckout,
              label: 'Missing check-outs',
              href: '/attendance',
              icon: AlertTriangle,
              color: 'text-blue-600 dark:text-blue-400',
            })
          }
        }

        if (leaveData?.requests) {
          const pendingCount = leaveData.requests.filter((r: any) => r.status === 'PENDING').length
          if (pendingCount > 0) {
            attentionItems.push({
              type: 'leave',
              count: pendingCount,
              label: 'Pending leave requests',
              href: '/leave',
              icon: CalendarCheck,
              color: 'text-purple-600 dark:text-purple-400',
            })
          }
        }

        setItems(attentionItems)
      } catch (error) {
        console.error('Error fetching needs attention data:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [])

  if (loading) {
    return (
      <Card className="border-amber-200/50 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 shadow-lg font-ibm-plex-sans backdrop-blur-sm">
        <CardHeader className="pb-3 border-b border-amber-200/50 dark:border-amber-900/50">
          <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Needs Attention
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        </CardContent>
      </Card>
    )
  }

  if (items.length === 0) return null

  return (
    <Card className="border-amber-200/50 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 shadow-lg font-ibm-plex-sans backdrop-blur-sm">
      <CardHeader className="pb-3 border-b border-amber-200/50 dark:border-amber-900/50">
        <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          Needs Attention
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-4">
        <div className="space-y-3">
          {items.map((item) => (
            <Link
              key={item.type}
              href={item.href}
              className="flex items-center justify-between p-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-amber-300 dark:hover:border-amber-700 transition-colors group"
            >
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-lg bg-slate-100 dark:bg-slate-700 ${item.color}`}>
                  <item.icon className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{item.label}</p>
                  <p className="text-xs text-slate-500">{item.count} {item.count === 1 ? 'item' : 'items'}</p>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-amber-600 transition-colors" />
            </Link>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
