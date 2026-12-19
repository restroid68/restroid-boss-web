'use client'

import { type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { isBossStackPath } from '@/lib/boss-navigation'
import { cn } from '@/lib/utils'

/** Alt sayfalar sağdan kayarak, sekmeler yumuşak geçişle gelir. `key` animasyonu her yol değişiminde yeniden başlatır. */
export default function BossRouteTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname() || ''
  return (
    <div
      key={pathname}
      className={cn('flex min-h-full flex-col', isBossStackPath(pathname) ? 'boss-stack-enter' : 'boss-tab-enter')}
    >
      {children}
    </div>
  )
}
