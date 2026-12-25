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

/**
 * Pay satırlarını halka grafiğin dilimlerine çevirir. Liste kısaltılmışsa (yüzdeler 100 etmiyorsa)
 * kalan pay «Diğer» dilimi olarak eklenir; böylece halka bütünü doğru gösterir.
 */
export function shareRowSlices(
  rows: Array<{ key: string; label: string; amount: number; amountLabel: string; share: number }>,
): Array<{ key: string; label: string; value: number; valueLabel?: string }> {
  const slices: Array<{ key: string; label: string; value: number; valueLabel?: string }> = rows
    .filter((r) => r.amount > 0)
    .map((r) => ({ key: r.key, label: r.label, value: r.amount, valueLabel: r.amountLabel }))
  const shown = rows.reduce((t, r) => t + (r.amount > 0 ? r.share : 0), 0)
  const sum = slices.reduce((t, r) => t + r.value, 0)
  if (shown > 0 && shown <= 97 && sum > 0) {
    slices.push({ key: '__kalan', label: 'Diğer', value: (sum * (100 - shown)) / shown })
  }
  return slices
}
