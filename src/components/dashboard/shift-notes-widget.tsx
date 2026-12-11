'use client'

import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { FileText, Clock } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'

interface ShiftNote {
  note: string
  updatedAt: string | null
}

export function ShiftNotesWidget() {
  const [note, setNote] = useState<ShiftNote | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchNote = async () => {
      try {
        const today = new Date().toISOString().split('T')[0]
        const currentHour = new Date().getHours()
        const isDayShift = currentHour >= 6 && currentHour < 18
        const shiftId = isDayShift ? 'day-shift' : 'night-shift'

        const res = await fetch(`/api/shift-notes?date=${today}&shiftId=${shiftId}`)
        if (res.ok) {
          const data = await res.json()
          setNote(data)
        }
      } catch (error) {
        console.error('Error fetching shift note:', error)
      } finally {
        setLoading(false)
      }
    }

    fetchNote()
  }, [])

  if (loading) {
    return (
      <Card className="border-slate-200/50 dark:border-slate-700/50 shadow-lg font-ibm-plex-sans backdrop-blur-sm bg-white/80 dark:bg-slate-900/80">
        <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
          <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
            <FileText className="h-4 w-4 text-blue-600" />
            Shift Handover Note
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <Skeleton className="h-20 w-full" />
        </CardContent>
      </Card>
    )
  }

  if (!note?.note) return null

  return (
    <Card className="border-slate-200 dark:border-slate-800 shadow-sm font-ibm-plex-sans">
      <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
        <CardTitle className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
          <FileText className="h-4 w-4 text-blue-600" />
          Shift Handover Note
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-4">
        <div className="space-y-2">
          <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{note.note}</p>
          {note.updatedAt && (
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Clock className="h-3 w-3" />
              <span>Updated {new Date(note.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
