import Image from 'next/image'
import { getInitials } from './types'

interface GuardAvatarProps {
  name: string
  photoUrl?: string | null
  size?: 'sm' | 'md'
  className?: string
}

export function GuardAvatar({ name, photoUrl, size = 'md', className = '' }: GuardAvatarProps) {
  const sizeCls = size === 'sm' ? 'w-8 h-8 text-xs' : 'w-9 h-9 text-xs'
  return (
    <div
      className={`relative flex items-center justify-center rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 font-bold flex-shrink-0 overflow-hidden ${sizeCls} ${className}`}
    >
      {photoUrl ? (
        <Image src={photoUrl} alt={name} fill sizes="48px" className="object-cover object-top" />
      ) : (
        getInitials(name)
      )}
    </div>
  )
}
