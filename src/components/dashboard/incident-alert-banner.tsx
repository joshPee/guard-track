'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, AlertCircle, Info, ArrowRight } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'

interface Incident {
  id: string
  severity: 'INFO' | 'WARNING' | 'CRITICAL'
  summary: string
  dutyPointName?: string | null
  guardName?: string | null
  createdAt: string
}

export function IncidentAlertBanner() {
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchIncidents = async () => {
      try {
        const today = new Date().toISOString().split('T')[0]
        const currentHour = new Date().getHours()
        const isDayShift = currentHour >= 6 && currentHour < 18
        const shiftId = isDayShift ? 'day-shift' : 'night-shift'

        const res = await fetch(`/api/incidents?date=${today}&shiftId=${shiftId}`)
        if (res.ok) {
          const data = await res.json()
          setIncidents(data)
        }
      } catch (error) {
        console.error('Error fetching incidents:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchIncidents()
  }, [])

  if (loading) {
    return (
      <div className="space-y-2 font-ibm-plex-sans">
        <div className="flex items-center justify-between px-1">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-3 w-16" />
        </div>
        <div className="grid gap-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      </div>
    )
  }

  if (incidents.length === 0) return null

  const criticalIncidents = incidents.filter((i) => i.severity === 'CRITICAL')
  const warningIncidents = incidents.filter((i) => i.severity === 'WARNING')
  const infoIncidents = incidents.filter((i) => i.severity === 'INFO')

  const getSeverityStyle = (severity: string) => {
    switch (severity) {
      case 'CRITICAL':
        return 'bg-rose-600 text-white border-rose-700'
      case 'WARNING':
        return 'bg-amber-500 text-white border-amber-600'
      case 'INFO':
        return 'bg-blue-600 text-white border-blue-700'
      default:
        return 'bg-slate-600 text-white border-slate-700'
    }
  }

  const getSeverityIcon = (severity: string) => {
    switch (severity) {
      case 'CRITICAL':
        return <AlertTriangle className="h-5 w-5" />
      case 'WARNING':
        return <AlertCircle className="h-5 w-5" />
      case 'INFO':
        return <Info className="h-5 w-5" />
      default:
        return <Info className="h-5 w-5" />
    }
  }

  return (
    <div className="space-y-2 font-ibm-plex-sans">
      <div className="flex items-center justify-between px-1">
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500">
          Shift Incidents
        </h3>
        <Link href="/attendance" className="text-xs text-emerald-600 hover:text-emerald-700 font-medium flex items-center gap-1">
          View All
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>

      <div className="grid gap-2">
        {incidents.slice(0, 3).map((incident) => (
          <div
            key={incident.id}
            className={`flex items-start gap-3 p-3 rounded-xl border-2 shadow-sm ${getSeverityStyle(incident.severity)}`}
          >
            {getSeverityIcon(incident.severity)}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold">{incident.summary}</p>
              <div className="flex items-center gap-2 mt-1 text-xs opacity-90">
                {incident.dutyPointName && <span>• {incident.dutyPointName}</span>}
                {incident.guardName && <span>• {incident.guardName}</span>}
                <span>• {new Date(incident.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              </div>
            </div>
          </div>
        ))}

        {incidents.length > 3 && (
          <div className="text-center py-2">
            <Link href="/attendance" className="text-xs text-slate-500 hover:text-slate-700 font-medium">
              +{incidents.length - 3} more incidents
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}
