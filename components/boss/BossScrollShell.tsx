'use client'

import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { refreshBossCache } from '@/lib/boss-page-cache'
import { useBossPullToRefresh } from '@/hooks/use-boss-pull-to-refresh'
import { cn } from '@/lib/utils'

/** Kaydırma alanı + aşağı çekip yenile (her sayfada). Yenileme mevcut veriyi silmez, arkada tazeler. */
export default function BossScrollShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const scrollRef = useRef<HTMLDivElement>(null)

  const onRefresh = useCallback(async () => {
    await refreshBossCache()
  }, [])

  const { pull, refreshing } = useBossPullToRefresh(scrollRef, onRefresh, true)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [pathname])

  return (
    <div className="boss-native-scroll relative z-10 flex min-h-0 flex-1 flex-col">
      {pull > 8 || refreshing ? (
        <div
          className="pointer-events-none absolute inset-x-0 top-1 z-40 flex justify-center"
          style={{ transform: `translateY(${refreshing ? 14 : Math.min(pull * 0.6, 44)}px)` }}
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-card shadow-[var(--boss-shadow-float)]">
            <Loader2
              className={cn('h-4 w-4 text-primary', refreshing && 'animate-spin')}
              style={refreshing ? undefined : { transform: `rotate(${pull * 3}deg)` }}
            />
          </div>
        </div>
      ) : null}
      <div
        ref={scrollRef}
        className="boss-scroll-area flex h-full min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain touch-pan-y"
      >
        {children}
      </div>
    </div>
  )
}
