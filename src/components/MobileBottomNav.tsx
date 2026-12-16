'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { signOut } from 'next-auth/react'
import {
  LayoutDashboard,
  Shield,
  Users,
  MapPin,
  BarChart3,
  Settings,
  MoreHorizontal,
  LogOut,
  CalendarCheck,
  CalendarDays,
  Medal,
  Calendar as CalendarIcon,
  ClipboardList,
  ClipboardCheck,
  Clock,
  Radar,
  ShieldAlert,
  BookOpen,
  ArrowLeftRight,
  FileText,
  IdCard,
  Package,
  Gavel,
  GraduationCap,
  ScrollText,
  UserCog,
  ExternalLink,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useState } from 'react'

interface NavItem {
  name: string
  href: string
  icon: any
  external?: boolean
}

const bottomNavItems: NavItem[] = [
  { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Live Ops', href: '/live-operations', icon: Radar },
  { name: 'Roster', href: '/daily-assignments', icon: ClipboardList },
  { name: 'Reports', href: '/reports', icon: BarChart3 },
]

const moreItems: NavItem[] = [
  { name: 'Post & Deployment', href: '/duty-points', icon: MapPin },
  { name: 'Personnel Management', href: '/guards', icon: Users },
  { name: 'Attendance & Roll Call', href: '/attendance', icon: Shield },
  { name: 'Incident Management', href: '/incidents', icon: ShieldAlert },
  { name: 'Occurrence Book', href: '/occurrence-book', icon: BookOpen },
  { name: 'Shift Handover', href: '/shift-handover', icon: ArrowLeftRight },
  { name: 'Daily Activity Reports', href: '/daily-activity-reports', icon: FileText },
  { name: 'Visitor Management', href: '/visitor-management', icon: IdCard },
  { name: 'Equipment & Asset Register', href: '/equipment-assets', icon: Package },
  { name: 'Disciplinary Records', href: '/disciplinary-records', icon: Gavel },
  { name: 'Training & Assessment', href: '/training-assessment', icon: GraduationCap },
  { name: 'Audit Trail', href: '/audit-trail', icon: ScrollText },
  { name: 'Users & Roles', href: '/users-roles', icon: UserCog },
  { name: 'System Settings', href: '/settings', icon: Settings },
  // Auxiliary pages
  { name: 'Schedule Planner', href: '/schedule', icon: CalendarIcon },
  { name: 'Leave & Exeats', href: '/leave', icon: CalendarCheck },
  { name: 'Check-In Kiosk', href: '/check-in', icon: Clock },
  { name: 'Attendance Heatmap', href: '/heatmap', icon: CalendarDays },
  { name: 'Patrol Assessments', href: '/patrol-assessment', icon: ClipboardCheck },
  { name: 'Guard Performance', href: '/performance', icon: Medal },
  { name: 'Guard Directory', href: '/directory', icon: Users },
  { name: 'Public Roster', href: '/assignments', icon: ClipboardList },
]

export function MobileBottomNav() {
  const pathname = usePathname()
  const [isMoreOpen, setIsMoreOpen] = useState(false)

  const handleNavClick = () => {
    if (navigator.vibrate) navigator.vibrate(10)
  }

  const handleSignOut = async () => {
    if (navigator.vibrate) navigator.vibrate(10)
    try {
      await signOut({ redirect: false })
    } catch {}
    window.location.href = '/login'
  }

  return (
    <>
      {/* Bottom Navigation Bar */}
      <div className="fixed bottom-0 left-0 right-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-lg border-t border-slate-200/80 dark:border-slate-800/80 z-50 lg:hidden shadow-[0_-4px_20px_rgba(0,0,0,0.06)] dark:shadow-[0_-4px_20px_rgba(0,0,0,0.3)] pb-[env(safe-area-inset-bottom,0px)]">
        <div className="flex items-center justify-around h-16 px-1">
          {bottomNavItems.map((item) => {
            const isActive = pathname === item.href

            return (
              <Link
                key={item.name}
                href={item.href}
                onClick={handleNavClick}
                className={cn(
                  'flex flex-col items-center justify-center w-full h-full min-w-0 px-1 py-1 relative rounded-xl transition-all duration-200',
                  isActive ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                {isActive && (
                  <span className="absolute top-1.5 w-6 h-1 rounded-full bg-emerald-500 shadow-sm" />
                )}
                <item.icon
                  className={cn(
                    'h-5 w-5 mb-1 transition-transform duration-200',
                    isActive ? 'scale-110 text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                  )}
                />
                <span
                  className={cn(
                    'text-[10px] leading-tight truncate max-w-full tracking-tight',
                    isActive ? 'font-bold text-emerald-600 dark:text-emerald-400' : 'font-medium'
                  )}
                >
                  {item.name}
                </span>
              </Link>
            )
          })}
          <button
            onClick={() => {
              if (navigator.vibrate) navigator.vibrate(10)
              setIsMoreOpen(!isMoreOpen)
            }}
            className={cn(
              'flex flex-col items-center justify-center w-full h-full min-w-0 px-1 py-1 relative rounded-xl transition-all duration-200',
              isMoreOpen ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-500 dark:text-slate-400'
            )}
          >
            {isMoreOpen && (
              <span className="absolute top-1.5 w-6 h-1 rounded-full bg-emerald-500 shadow-sm" />
            )}
            <MoreHorizontal className={cn(
              'h-5 w-5 mb-1 transition-transform duration-200',
              isMoreOpen ? 'scale-110 text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
            )} />
            <span className={cn(
              'text-[10px] leading-tight tracking-tight',
              isMoreOpen ? 'font-bold text-emerald-600 dark:text-emerald-400' : 'font-medium'
            )}>
              More
            </span>
          </button>
        </div>
      </div>

      {/* More Menu - Bottom Sheet */}
      {isMoreOpen && (
        <>
          <div
            className="fixed inset-0 bg-black/50 z-40 lg:hidden"
            onClick={() => setIsMoreOpen(false)}
          />
          <div className="fixed bottom-16 left-0 right-0 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 z-50 lg:hidden rounded-t-2xl shadow-[0_-8px_30px_rgba(0,0,0,0.15)] dark:shadow-[0_-8px_30px_rgba(0,0,0,0.5)] flex flex-col max-h-[70dvh]">
            <div className="flex items-center justify-between px-4 pt-3 pb-1 shrink-0">
              <div className="mx-auto absolute left-1/2 -translate-x-1/2 top-1.5 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">All Pages</span>
              <button
                onClick={() => setIsMoreOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 -mr-1"
                aria-label="Close menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto overscroll-contain px-4 pb-4 pt-1 space-y-1">
              {moreItems.map((item) => {
                const isActive = !item.external && pathname === item.href
                const itemClass = cn(
                  'flex items-center gap-3 px-4 py-3 rounded-lg transition-colors',
                  isActive
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                )
                const content = (
                  <>
                    <item.icon className="h-5 w-5" />
                    <span className="font-medium">{item.name}</span>
                    {item.external && <ExternalLink className="h-3.5 w-3.5 ml-auto text-slate-400" />}
                  </>
                )
                return item.external ? (
                  <a
                    key={item.name}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      if (navigator.vibrate) navigator.vibrate(10)
                      setIsMoreOpen(false)
                    }}
                    className={itemClass}
                  >
                    {content}
                  </a>
                ) : (
                  <Link
                    key={item.name}
                    href={item.href}
                    onClick={() => {
                      if (navigator.vibrate) navigator.vibrate(10)
                      setIsMoreOpen(false)
                    }}
                    className={itemClass}
                  >
                    {content}
                  </Link>
                )
              })}
              <button
                onClick={handleSignOut}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                <LogOut className="h-5 w-5" />
                <span className="font-medium">Sign Out</span>
              </button>
            </div>
          </div>
        </>
      )}
    </>
  )
}
