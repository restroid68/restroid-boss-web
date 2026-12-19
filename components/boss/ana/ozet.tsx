'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import { BossMDayPicker } from '@/components/boss/BossMDayPicker'
import { useBossSelectedDay } from '@/hooks/use-boss-selected-day'
import { bossHaptic } from '@/lib/boss-haptic'
import { addDaysYmd, BOSS_DAY_LOOKBACK_DAYS } from '@/lib/boss-wall-clock'
import type { AnaDayTone } from '@/lib/boss-day-digest'
import type { BossTone } from '@/components/boss/ui'
import { cn } from '@/lib/utils'

export const OZET_CACHE_KEY = (day: string) => `page:ana:v8:${day}`

export function toneOf(t: AnaDayTone | undefined): BossTone {
  return t === 'good' ? 'good' : t === 'warn' ? 'warn' : t === 'bad' ? 'bad' : 'neutral'
}

export type OzetDetailKind = 'satis' | 'kayip' | 'odeme' | 'urun' | 'kanal' | 'personel' | 'gider'

export function ozetDetailHref(kind: OzetDetailKind, sub?: string): string {
  return `/boss-m/ana/detay?k=${kind}${sub ? `&s=${sub}` : ''}`
}

/** ‹ Bugün › — tek dokunuşla önceki/sonraki gün; ortaya basınca takvim. */
export function DayStepper({ className }: { className?: string }) {
  const { day, today, setDay } = useBossSelectedDay()
  const min = addDaysYmd(today, -BOSS_DAY_LOOKBACK_DAYS)
  const step = (delta: number) => {
    const next = addDaysYmd(day, delta)
    if (next > today || next < min) return
    bossHaptic('selection')
    setDay(next)
  }
  const arrow =
    'flex h-9 !min-h-9 w-9 !min-w-0 items-center justify-center rounded-full bg-card text-ink-soft shadow-[var(--boss-shadow-card)] active:bg-surface-2 disabled:opacity-35'
  return (
    <div className={cn('flex items-center gap-1.5', className)}>
      <button type="button" aria-label="Önceki gün" className={arrow} disabled={day <= min} onClick={() => step(-1)}>
        <ChevronLeft size={18} />
      </button>
      <BossMDayPicker className="border-0 px-3.5 shadow-[var(--boss-shadow-card)]" />
      <button type="button" aria-label="Sonraki gün" className={arrow} disabled={day >= today} onClick={() => step(1)}>
        <ChevronRight size={18} />
      </button>
    </div>
  )
}
