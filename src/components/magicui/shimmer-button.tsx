import * as React from 'react'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/components/ui/button'

export interface ShimmerButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link'
  size?: 'default' | 'sm' | 'lg' | 'icon'
  shimmerColor?: string
  shimmerDuration?: string
}

export function ShimmerButton({
  className,
  variant = 'default',
  size = 'default',
  shimmerColor = 'rgba(255,255,255,0.35)',
  shimmerDuration = '2.5s',
  children,
  ...props
}: ShimmerButtonProps) {
  return (
    <button
      style={
        {
          '--shimmer-color': shimmerColor,
          '--shimmer-duration': shimmerDuration,
        } as React.CSSProperties
      }
      className={cn(
        buttonVariants({ variant, size }),
        'group relative overflow-hidden',
        className
      )}
      {...props}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(110deg,transparent_30%,var(--shimmer-color)_50%,transparent_70%)] bg-[length:200%_100%] [animation:shimmer-slide_var(--shimmer-duration)_linear_infinite]"
      />
      <span className="relative z-10 inline-flex items-center gap-2">{children}</span>
    </button>
  )
}
