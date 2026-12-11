import React from 'react'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import { ArrowUpRight, TrendingDown, TrendingUp, Minus } from 'lucide-react'
import { Sparkline } from '@/components/dashboard/sparkline'

export type BadgeVariant = 'emerald' | 'blue' | 'rose' | 'amber' | 'indigo' | 'violet' | 'cyan' | 'orange' | 'slate'
export type DeltaSentiment = 'positive' | 'negative' | 'neutral'

export interface SummaryCardProps {
  title: string
  value: React.ReactNode
  subtitle?: string
  icon: React.ComponentType<{ className?: string }>
  badge?: {
    text: string
    variant: BadgeVariant
  }
  delta?: {
    text: string
    sentiment: DeltaSentiment
  }
  footerAvatars?: string[]
  footerText?: string
  href?: string
  liveIndicator?: boolean
  className?: string
  sparklineData?: number[]
  sparklineColor?: string
}

const gradientStyles: Record<BadgeVariant, string> = {
  emerald: 'bg-gradient-to-br from-emerald-500 to-emerald-600',
  blue: 'bg-gradient-to-br from-blue-500 to-blue-600',
  rose: 'bg-gradient-to-br from-rose-500 to-rose-600',
  amber: 'bg-gradient-to-br from-amber-500 to-amber-600',
  indigo: 'bg-gradient-to-br from-indigo-500 to-indigo-600',
  violet: 'bg-gradient-to-br from-violet-500 to-violet-600',
  cyan: 'bg-gradient-to-br from-cyan-500 to-cyan-600',
  orange: 'bg-gradient-to-br from-orange-500 to-orange-600',
  slate: 'bg-gradient-to-br from-slate-500 to-slate-600',
}

const deltaStyles: Record<DeltaSentiment, { chip: string; icon: React.ReactNode }> = {
  positive: {
    chip: 'bg-white/20 text-white',
    icon: <TrendingUp className="h-3 w-3" />,
  },
  negative: {
    chip: 'bg-white/20 text-white',
    icon: <TrendingDown className="h-3 w-3" />,
  },
  neutral: {
    chip: 'bg-white/20 text-white',
    icon: <Minus className="h-3 w-3" />,
  },
}

export function SummaryCard({
  title,
  value,
  subtitle,
  icon: Icon,
  badge,
  delta,
  footerAvatars,
  footerText,
  href,
  liveIndicator = false,
  className,
  sparklineData,
  sparklineColor = '#ffffff',
}: SummaryCardProps) {
  const variant = badge?.variant || 'blue'
  const gradient = gradientStyles[variant]

  const CardContent = (
    <div
      className={cn(
        'group relative overflow-hidden rounded-2xl p-4 sm:p-5 transition-all duration-300 hover:scale-[1.02] hover:shadow-xl h-[140px] sm:h-[160px] flex flex-col font-ibm-plex-sans backdrop-blur-sm bg-white/80 dark:bg-slate-900/80 border border-white/20 dark:border-slate-700/50 hover:border-white/40 dark:hover:border-slate-600/50',
        gradient,
        className
      )}
    >
      {/* Header row: label + icon */}
      <div className="flex items-start justify-between gap-3 shrink-0">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-white/90 pt-1">
          {title}
        </p>
        <div className="flex items-center gap-1.5">
          {liveIndicator && (
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-white"></span>
            </span>
          )}
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/20 text-white">
            <Icon className="h-[18px] w-[18px]" />
          </div>
        </div>
      </div>

      {/* Value */}
      <p className="mt-3 sm:mt-4 text-[24px] sm:text-[28px] leading-none font-semibold tracking-tight tabular-nums text-white">
        {value}
      </p>

      {/* Sparkline */}
      {sparklineData && sparklineData.length > 0 && (
        <div className="mt-3 h-10">
          <Sparkline data={sparklineData} color={sparklineColor} height={40} />
        </div>
      )}

      {/* Spacer to push footer to bottom */}
      <div className="flex-grow" />

      {/* Meta row: subtitle + badge + delta */}
      <div className="mt-2 sm:mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 sm:gap-y-1.5 shrink-0">
        {subtitle && (
          <p className="text-xs text-white/80 font-medium">{subtitle}</p>
        )}
        {badge && (
          <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold bg-white/20 text-white">
            {badge.text}
          </span>
        )}
        {delta && (
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold',
              deltaStyles[delta.sentiment].chip
            )}
          >
            {deltaStyles[delta.sentiment].icon}
            {delta.text}
          </span>
        )}
      </div>

      {/* Footer */}
      {(footerAvatars || footerText) && (
        <div className="mt-3 sm:mt-4 flex items-center justify-between border-t border-white/20 pt-2 sm:pt-3 shrink-0">
          {footerAvatars ? (
            <div className="flex -space-x-2">
              {footerAvatars.map((avatar, idx) => (
                <div
                  key={idx}
                  className="h-6 w-6 rounded-full bg-white/30 border-2 border-white/20 flex items-center justify-center text-[10px] font-medium text-white"
                >
                  {avatar}
                </div>
              ))}
            </div>
          ) : (
            <span />
          )}
          {footerText && (
            <p className="text-[11px] text-white/70">{footerText}</p>
          )}
        </div>
      )}

      {/* Hover arrow for linked cards */}
      {href && (
        <ArrowUpRight className="absolute right-4 bottom-4 h-4 w-4 text-white/50 opacity-0 -translate-x-1 translate-y-1 transition-all duration-200 group-hover:opacity-100 group-hover:translate-x-0 group-hover:translate-y-0" />
      )}
    </div>
  )

  if (href) {
    return (
      <Link href={href} className="block group">
        {CardContent}
      </Link>
    )
  }

  return CardContent
}
