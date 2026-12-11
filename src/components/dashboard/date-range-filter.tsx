'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Calendar, ChevronDown } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

interface DateRangeFilterProps {
  onDateRangeChange?: (range: 'today' | 'yesterday' | 'week' | 'month') => void
}

export function DateRangeFilter({ onDateRangeChange }: DateRangeFilterProps) {
  const [selectedRange, setSelectedRange] = useState<'today' | 'yesterday' | 'week' | 'month'>('today')

  const ranges = [
    { value: 'today', label: 'Today' },
    { value: 'yesterday', label: 'Yesterday' },
    { value: 'week', label: 'This Week' },
    { value: 'month', label: 'This Month' },
  ]

  const handleSelect = (range: typeof selectedRange) => {
    setSelectedRange(range)
    onDateRangeChange?.(range)
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="flex items-center gap-2 h-9 px-3 text-xs border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/50 hover:border-emerald-300 dark:hover:border-emerald-700 backdrop-blur-sm"
        >
          <Calendar className="h-3.5 w-3.5" />
          <span>{ranges.find((r) => r.value === selectedRange)?.label}</span>
          <ChevronDown className="h-3 w-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
        {ranges.map((range) => (
          <DropdownMenuItem
            key={range.value}
            onClick={() => handleSelect(range.value as typeof selectedRange)}
            className={selectedRange === range.value ? 'bg-slate-100 dark:bg-slate-800' : ''}
          >
            {range.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
