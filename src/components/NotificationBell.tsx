'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import {
  Bell, AlertOctagon, Info, ClipboardList, ArrowLeftRight, Users, CheckCheck,
  Gauge, Check, X, Trash2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

interface NotificationItem {
  id: string
  type: 'INCIDENT' | 'LEAVE' | 'HANDOVER' | 'UNDERSTAFFED' | 'ALERT'
  severity: 'CRITICAL' | 'WARNING' | 'INFO'
  title: string
  description: string
  href: string
  createdAt: string
}

const TYPE_META: Record<NotificationItem['type'], { icon: any; label: string }> = {
  INCIDENT: { icon: AlertOctagon, label: 'Incident' },
  LEAVE: { icon: ClipboardList, label: 'Leave' },
  HANDOVER: { icon: ArrowLeftRight, label: 'Handover' },
  UNDERSTAFFED: { icon: Users, label: 'Staffing' },
  ALERT: { icon: Gauge, label: 'Alert' },
}

const SEVERITY_STYLE: Record<NotificationItem['severity'], string> = {
  CRITICAL: 'text-rose-600 dark:text-rose-400',
  WARNING: 'text-amber-600 dark:text-amber-400',
  INFO: 'text-blue-600 dark:text-blue-400',
}

const MAX_STORED = 500

function readKey(userId?: string) { return `pcc-notif-read:${userId || 'anon'}` }
function dismissedKey(userId?: string) { return `pcc-notif-dismissed:${userId || 'anon'}` }

function loadSet(key: string): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')) } catch { return new Set() }
}
function saveSet(key: string, ids: Set<string>) {
  try { localStorage.setItem(key, JSON.stringify(Array.from(ids).slice(-MAX_STORED))) } catch {}
}

export function NotificationBell() {
  const { data: session } = useSession()
  const userId = session?.user?.id
  const [items, setItems] = useState<NotificationItem[]>([])
  const [readIds, setReadIds] = useState<Set<string>>(new Set())
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' })
      if (res.ok) {
        const data = await res.json()
        setItems(data.items || [])
      }
    } catch {
      // silent — bell simply shows nothing on failure
    }
  }, [])

  useEffect(() => {
    setReadIds(loadSet(readKey(userId)))
    setDismissedIds(loadSet(dismissedKey(userId)))
    load()
    const t = setInterval(load, 60_000)
    return () => clearInterval(t)
  }, [load, userId])

  // Dismissed items are removed from view; everything else shows (read or unread)
  const visibleItems = useMemo(
    () => items.filter((i) => !dismissedIds.has(i.id)),
    [items, dismissedIds]
  )
  const unreadCount = useMemo(
    () => visibleItems.filter((i) => !readIds.has(i.id)).length,
    [visibleItems, readIds]
  )

  const updateRead = (fn: (s: Set<string>) => Set<string>) => {
    setReadIds((prev) => {
      const next = fn(new Set(prev))
      saveSet(readKey(userId), next)
      return next
    })
  }
  const updateDismissed = (fn: (s: Set<string>) => Set<string>) => {
    setDismissedIds((prev) => {
      const next = fn(new Set(prev))
      saveSet(dismissedKey(userId), next)
      return next
    })
  }

  const markRead = (id: string) => updateRead((s) => (s.add(id), s))
  const markUnread = (id: string) => updateRead((s) => { s.delete(id); return s })
  const markAllRead = () => updateRead((s) => { visibleItems.forEach((i) => s.add(i.id)); return s })
  const dismiss = (id: string) => updateDismissed((s) => (s.add(id), s))
  const dismissAll = () => updateDismissed((s) => { visibleItems.forEach((i) => s.add(i.id)); return s })

  const timeAgo = (iso: string) => {
    const diff = Date.now() - new Date(iso).getTime()
    const m = Math.floor(diff / 60000)
    if (m < 1) return 'just now'
    if (m < 60) return `${m}m ago`
    const h = Math.floor(m / 60)
    if (h < 24) return `${h}h ago`
    return `${Math.floor(h / 24)}d ago`
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 transition-all duration-200"
          title="Notifications"
          aria-label={`Notifications${unreadCount ? ` (${unreadCount} unread)` : ''}`}
        >
          <Bell className={cn('h-[18px] w-[18px]', unreadCount > 0 && 'text-amber-500')} />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white shadow-sm">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-2rem)] bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
        <DropdownMenuLabel className="font-normal">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-900 dark:text-white">Notifications</span>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  onClick={(e) => { e.preventDefault(); markAllRead() }}
                  className="flex items-center gap-1 text-[10px] font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
                  title="Mark all as read"
                >
                  <CheckCheck className="h-3 w-3" /> Read all
                </button>
              )}
              {visibleItems.length > 0 && (
                <button
                  onClick={(e) => { e.preventDefault(); dismissAll() }}
                  className="flex items-center gap-1 text-[10px] font-semibold text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                  title="Clear all notifications"
                >
                  <Trash2 className="h-3 w-3" /> Clear all
                </button>
              )}
            </div>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {visibleItems.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <Bell className="h-6 w-6 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {items.length === 0 ? 'All clear — no pending alerts.' : 'No notifications.'}
            </p>
          </div>
        ) : (
          <div className="max-h-96 overflow-y-auto">
            {visibleItems.map((item) => {
              const meta = TYPE_META[item.type]
              const Icon = meta.icon
              const unread = !readIds.has(item.id)
              return (
                <div
                  key={item.id}
                  className={cn(
                    'group flex items-start gap-2.5 px-3 py-2.5 transition-colors',
                    unread ? 'bg-emerald-50/50 dark:bg-emerald-950/20' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  )}
                >
                  <Link
                    href={item.href}
                    onClick={() => markRead(item.id)}
                    className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer"
                  >
                    <Icon className={cn('h-4 w-4 mt-0.5 shrink-0', SEVERITY_STYLE[item.severity])} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className={cn('text-xs font-semibold truncate', unread ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400')}>
                          {item.title}
                        </p>
                        {unread && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{item.description}</p>
                      <p className="text-[10px] text-slate-400 mt-1">{meta.label} · {timeAgo(item.createdAt)}</p>
                    </div>
                  </Link>
                  <div className="flex flex-col gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                    <button
                      onClick={() => (unread ? markRead(item.id) : markUnread(item.id))}
                      className="p-1 rounded text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400"
                      title={unread ? 'Mark as read' : 'Mark as unread'}
                    >
                      {unread ? <Check className="h-3.5 w-3.5" /> : <span className="block h-3.5 w-3.5 rounded-full border border-slate-300 dark:border-slate-600" />}
                    </button>
                    <button
                      onClick={() => dismiss(item.id)}
                      className="p-1 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                      title="Clear notification"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
        {visibleItems.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <div className="px-3 py-2">
              <Link href="/audit-trail" className="flex items-center gap-1 text-[10px] font-semibold text-slate-400 hover:text-slate-600 dark:hover:text-slate-300">
                <Info className="h-3 w-3" /> View full audit trail
              </Link>
            </div>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
