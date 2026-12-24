'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Activity, BarChart3, House, LayoutGrid, Sparkles, type LucideIcon } from 'lucide-react'
import { bossHaptic } from '@/lib/boss-haptic'
import { BOSS_TABS, bossTabForPath, type BossTabKey } from '@/lib/boss-navigation'
import { useBossUnreadCount } from '@/lib/boss-unread'
import { cn } from '@/lib/utils'

const ICONS: Record<BossTabKey, LucideIcon> = {
  ozet: House,
  raporlar: BarChart3,
  asistan: Sparkles,
  hareketler: Activity,
  daha: LayoutGrid,
}

/** Alt sekme çubuğu — sabit iskeletin parçası; sayfa değişse de yeniden çizilmez. */
export default function BossTabBar() {
  const active = bossTabForPath(usePathname() || '')
  const unread = useBossUnreadCount()

  return (
    <nav
      aria-label="Ana gezinme"
      className="boss-tabbar relative z-30 flex shrink-0 items-stretch border-t border-border bg-card/95 px-1 backdrop-blur-xl"
    >
      {BOSS_TABS.map((tab) => {
        const Icon = ICONS[tab.key]
        const on = tab.key === active
        const center = tab.key === 'asistan'
        return (
          <Link
            key={tab.key}
            href={tab.path}
            prefetch
            aria-current={on ? 'page' : undefined}
            onClick={() => bossHaptic('selection')}
            className={cn(
              'flex min-w-0 flex-1 flex-col items-center justify-center gap-[0.14rem] transition-colors active:opacity-70',
              on ? 'text-primary' : 'text-muted-foreground',
            )}
          >
            {center ? (
              <span
                className={cn(
                  'flex h-[1.9rem] w-[2.9rem] items-center justify-center rounded-full transition-colors',
                  on ? 'bg-primary text-primary-foreground' : 'bg-primary/10 text-primary',
                )}
              >
                <Icon size={18} strokeWidth={2.2} />
              </span>
            ) : (
              <span className="relative flex">
                <Icon size={21} strokeWidth={on ? 2.4 : 1.9} />
                {tab.key === 'hareketler' && unread > 0 ? (
                  <span
                    aria-label={`${unread} okunmamış`}
                    className="absolute -right-2.5 -top-1.5 flex h-[1rem] min-w-[1rem] items-center justify-center rounded-full bg-danger px-1 text-[0.58rem] font-bold leading-none text-danger-foreground"
                  >
                    {unread > 99 ? '99+' : unread}
                  </span>
                ) : null}
              </span>
            )}
            <span className={cn('text-[0.62rem] leading-none', on ? 'font-semibold' : 'font-medium')}>
              {tab.label}
            </span>
          </Link>
        )
      })}
    </nav>
  )
}
