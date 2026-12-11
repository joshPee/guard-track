'use client'

import { useEffect, useRef, useState } from 'react'
import { useInView, animate } from 'motion/react'
import { cn } from '@/lib/utils'

interface NumberTickerProps {
  value: number
  startValue?: number
  delay?: number
  decimalPlaces?: number
  className?: string
}

export function NumberTicker({
  value,
  startValue = 0,
  delay = 0,
  decimalPlaces = 0,
  className,
}: NumberTickerProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const isInView = useInView(ref, { once: true, margin: '-40px' })
  const [display, setDisplay] = useState(startValue)

  useEffect(() => {
    if (!isInView) return
    const controls = animate(startValue, value, {
      duration: 1.2,
      delay,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setDisplay(v),
    })
    return () => controls.stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInView, value])

  return (
    <span ref={ref} className={cn('tabular-nums', className)}>
      {display.toLocaleString(undefined, {
        minimumFractionDigits: decimalPlaces,
        maximumFractionDigits: decimalPlaces,
      })}
    </span>
  )
}
