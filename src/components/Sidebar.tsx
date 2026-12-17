'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession, signOut } from 'next-auth/react'
import {
  LayoutDashboard,
  Shield,
  Users,
  MapPin,
  Settings,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  LogOut,
  Radar,
  ClipboardList,
  ShieldAlert,
  Siren,
  BookOpen,
  ArrowLeftRight,
  FileText,
  IdCard,
  Package,
  BarChart3,
  Gavel,
  GraduationCap,
  ScrollText,
  UserCog,
  ExternalLink,
  ClipboardCheck,
  CalendarOff,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useEffect, useState } from 'react'

interface NavItem {
  name: string
  href: string
  icon: React.ComponentType<{ className?: string }>
  external?: boolean
}

interface NavSection {
  label: string
  items: NavItem[]
}

function getNavigationSections(role?: string): NavSection[] {
  const isSupervisor = role === 'SUPERVISOR'

  const sections: NavSection[] = [
    {
      label: 'MAIN MENU',
      items: [
        { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
        { name: 'Live Operations', href: '/live-operations', icon: Radar },
        { name: 'Duty Roster', href: '/daily-assignments', icon: ClipboardList },
        { name: 'Post & Deployment', href: '/duty-points', icon: MapPin },
        { name: 'Personnel Management', href: '/guards', icon: Users },
        { name: 'Leave Management', href: '/leave', icon: CalendarOff },
        { name: 'Attendance & Roll Call', href: '/attendance', icon: Shield },
      ],
    },
    {
      label: 'OPERATIONS & RESPONSE',
      items: [
        { name: 'Incident Management', href: '/incidents', icon: ShieldAlert },
        { name: 'Response Operations', href: '/response-operations', icon: Siren },
        { name: 'Occurrence Book', href: '/occurrence-book', icon: BookOpen },
        { name: 'Shift Handover', href: '/shift-handover', icon: ArrowLeftRight },
        { name: 'Daily Activity Reports', href: '/daily-activity-reports', icon: FileText },
      ],
    },
    {
      label: 'ASSET & ACCESS CONTROL',
      items: [
        { name: 'Visitor Management', href: '/visitor-management', icon: IdCard },
        { name: 'Equipment & Asset Register', href: '/equipment-assets', icon: Package },
      ],
    },
    {
      label: 'ADMINISTRATION & INSIGHTS',
      items: [
        { name: 'Analytics & Reports', href: '/reports', icon: BarChart3 },
        { name: 'Guard Performance', href: '/performance', icon: ClipboardCheck },
        { name: 'Disciplinary Records', href: '/disciplinary-records', icon: Gavel },
        { name: 'Training & Assessment', href: '/training-assessment', icon: GraduationCap },
        { name: 'Audit Trail', href: '/audit-trail', icon: ScrollText },
      ],
    },
  ]

  if (isSupervisor) {
    sections.push({
      label: 'SYSTEM',
      items: [
        { name: 'Users & Roles', href: '/users-roles', icon: UserCog },
        { name: 'System Settings', href: '/settings', icon: Settings },
      ],
    })
  }

  return sections
}

const COLLAPSED_SECTIONS_KEY = 'secops-sidebar-collapsed-sections'

export function DashboardSidebar() {
  const pathname = usePathname()
  const { data: session } = useSession()
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({})
  const [pendingLeaveCount, setPendingLeaveCount] = useState(0)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(COLLAPSED_SECTIONS_KEY)
      if (raw) setCollapsedSections(JSON.parse(raw))
    } catch {}
  }, [])

  const toggleSection = (label: string) => {
    setCollapsedSections((prev) => {
      const next = { ...prev, [label]: !prev[label] }
      try {
        localStorage.setItem(COLLAPSED_SECTIONS_KEY, JSON.stringify(next))
      } catch {}
      return next
    })
  }

  // Fetch pending leave approvals count for the sidebar badge
  useEffect(() => {
    if (!session) return
    let cancelled = false
    fetch('/api/leave?status=PENDING')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.stats?.pending != null) {
          setPendingLeaveCount(data.stats.pending)
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [session, pathname])

  const sections = getNavigationSections(session?.user?.role)

  const badges: Record<string, number> = {
    'Leave Management': pendingLeaveCount,
  }

  return (
    // Only visible on desktop (lg+). Mobile uses MobileBottomNav instead.
    <div className={cn(
      'hidden lg:flex flex-col sidebar-gradient border-r border-slate-200/60 dark:border-slate-800/60 transition-all duration-300 h-screen flex-shrink-0',
      isCollapsed ? 'w-20' : 'w-72'
    )}>
      {/* Logo Section */}
      <div className="flex items-center justify-between p-4 border-b border-slate-200/60 dark:border-slate-800/60">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-white p-1.5 shadow-sm border border-slate-200/80 shrink-0">
            <img src="/pcc.png" alt="PCC Logo" className="w-full h-full object-contain" />
          </div>
          {!isCollapsed && (
            <div className="overflow-hidden">
              <h1 className="text-lg font-bold text-slate-900 dark:text-white whitespace-nowrap">PCC SecOps</h1>
              <p className="text-[11px] text-slate-500/80 dark:text-slate-400/80 whitespace-nowrap font-medium">Security Operations</p>
            </div>
          )}
        </div>
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          className={cn(
            "p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-all duration-200 transform hover:scale-110",
            isCollapsed && "mx-auto"
          )}
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {isCollapsed ? (
            <ChevronRight className="h-5 w-5" />
          ) : (
            <ChevronLeft className="h-5 w-5" />
          )}
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-5">
        {sections.map((section) => {
          const sectionCollapsed = collapsedSections[section.label] ?? false
          const hasActiveItem = section.items.some(
            (item) => !item.external && (pathname === item.href || pathname.startsWith(item.href + '/'))
          )
          return (
            <div key={section.label} className="mb-5">
              {!isCollapsed ? (
                <button
                  onClick={() => toggleSection(section.label)}
                  className="w-full flex items-center justify-between px-3 mb-2 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-[0.08em] hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
                >
                  <span>{section.label}</span>
                  <ChevronDown className={cn(
                    'h-3 w-3 transition-transform duration-200',
                    sectionCollapsed && '-rotate-90',
                    hasActiveItem && !sectionCollapsed && 'text-emerald-500'
                  )} />
                </button>
              ) : (
                <div className="flex items-center justify-center mb-2">
                  <div className="h-px w-8 bg-slate-200 dark:bg-slate-800" />
                </div>
              )}
              {(!sectionCollapsed || hasActiveItem || isCollapsed) && (
                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    const isActive = !item.external && (pathname === item.href || pathname.startsWith(item.href + '/'))
                    const linkProps = item.external
                      ? { target: '_blank', rel: 'noopener noreferrer' }
                      : {}
                    return (
                      <Link
                        key={item.name}
                        href={item.href}
                        {...linkProps}
                        className={cn(
                          'relative flex items-center px-3 py-2.5 text-[13px] font-medium rounded-lg transition-all duration-200',
                          isActive
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-semibold nav-active-indicator'
                            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-white hover:translate-x-0.5',
                          isCollapsed && 'justify-center'
                        )}
                        title={isCollapsed ? item.name : undefined}
                      >
                        <item.icon className={cn(
                          'h-[18px] w-[18px] transition-colors shrink-0',
                          !isCollapsed && 'mr-3',
                          isActive ? 'text-emerald-600 dark:text-emerald-400' : ''
                        )} />
                        {!isCollapsed && (
                          <span className="flex-1 truncate flex items-center gap-1.5">
                            {item.name}
                            {item.external && <ExternalLink className="h-3 w-3 text-slate-400 shrink-0" />}
                          </span>
                        )}
                        {!isCollapsed && (badges[item.name] ?? 0) > 0 && (
                          <span className="ml-auto inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                            {badges[item.name]}
                          </span>
                        )}
                        {isCollapsed && (badges[item.name] ?? 0) > 0 && (
                          <span className="absolute -top-0.5 -right-0.5 inline-flex items-center justify-center min-w-[16px] h-[16px] px-0.5 rounded-full bg-rose-500 text-white text-[9px] font-bold">
                            {badges[item.name]}
                          </span>
                        )}
                      </Link>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </nav>

      {/* User Section */}
      <div className="border-t border-slate-200/60 dark:border-slate-800/60 p-4">
        {!isCollapsed && (
          <div className="mb-3">
            <p className="text-sm font-medium text-slate-900 dark:text-white">{session?.user?.name}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{session?.user?.role}</p>
          </div>
        )}
        <button
          onClick={async () => {
            try {
              await signOut({ redirect: false })
            } catch {}
            window.location.href = '/login'
          }}
          className={cn(
            'flex items-center gap-3 w-full px-3 py-2.5 text-[13px] font-medium rounded-lg transition-all duration-200 text-slate-600 dark:text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-700 dark:hover:text-rose-300',
            isCollapsed && 'justify-center'
          )}
          title={isCollapsed ? 'Sign Out' : undefined}
        >
          <LogOut className="h-[18px] w-[18px]" />
          {!isCollapsed && 'Sign Out'}
        </button>
      </div>
    </div>
  )
}

export default function Sidebar() {
  return <DashboardSidebar />
}
