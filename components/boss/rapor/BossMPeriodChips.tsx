'use client'

import { useState } from 'react'
import { BossMRangeSheet } from '@/components/boss/rapor/BossMRangeBar'
import { ChipRow } from '@/components/boss/ui'
import {
  bossRangeForPreset,
  formatBossRange,
  type BossRange,
  type BossRangePreset,
} from '@/lib/boss-reports'
import { bossTodayYmd } from '@/lib/boss-wall-clock'

/** `all`: tarih süzgeci yok (from / to boş). */
export type BossPeriod = { id: 'all' | BossRangePreset; from: string; to: string }

export type BossPeriodOption = { id: 'all' | Exclude<BossRangePreset, 'custom'>; label: string }

export function bossPeriodFor(id: BossPeriodOption['id']): BossPeriod {
  if (id === 'all') return { id, from: '', to: '' }
  const r = bossRangeForPreset(id)
  return { id, from: r.from, to: r.to }
}

/** Dönemin ekranda yazan hali: «1 Ara – 24 Ara». */
export function bossPeriodText(period: BossPeriod): string {
  return period.id === 'all' || !period.from || !period.to ? 'Tüm kayıtlar' : formatBossRange(period)
}

/** Hazır dönem çipleri + «Tarih seç» (takvimden aralık). */
export function BossMPeriodChips({
  options,
  value,
  onChange,
  className,
}: {
  options: BossPeriodOption[]
  value: BossPeriod
  onChange: (next: BossPeriod) => void
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const listed = options.some((o) => o.id === value.id)
  const chips: Array<{ id: string; label: string }> = [
    ...options,
    { id: 'custom', label: listed ? 'Tarih seç' : formatBossRange(value) },
  ]
  const today = bossTodayYmd()
  const sheetValue: BossRange =
    value.id !== 'all' && value.from && value.to
      ? { preset: value.id, from: value.from, to: value.to }
      : { preset: 'custom', from: today, to: today }

  return (
    <>
      <ChipRow
        options={chips}
        value={listed ? value.id : 'custom'}
        onChange={(id) => {
          if (id === 'custom') {
            setOpen(true)
            return
          }
          const opt = options.find((o) => o.id === id)
          if (opt) onChange(bossPeriodFor(opt.id))
        }}
        className={className}
      />
      {open ? (
        <BossMRangeSheet
          value={sheetValue}
          today={today}
          onClose={() => setOpen(false)}
          onApply={(next) => {
            onChange({ id: next.preset, from: next.from, to: next.to })
            setOpen(false)
          }}
        />
      ) : null}
    </>
  )
}
