'use client'

import { useMemo, useState } from 'react'
import { CalendarRange, Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { bossHaptic } from '@/lib/boss-haptic'
import {
  BOSS_RANGE_PRESETS,
  bossRangeForPreset,
  daysBetweenYmd,
  formatBossRange,
  type BossRange,
  type BossRangePreset,
} from '@/lib/boss-reports'
import {
  BOSS_WEEKDAYS,
  bossMonthGrid,
  bossTodayYmd,
  formatBossMonthTitle,
  parseBossYmd,
  ymdFromParts,
} from '@/lib/boss-wall-clock'
import { cn } from '@/lib/utils'

/** Hızlı seçim şeridinde görünen dönemler (kalanı «Tarih seç» içinde). */
const QUICK: Array<Exclude<BossRangePreset, 'custom'>> = [
  'today',
  'yesterday',
  'last7',
  'thisMonth',
  'lastMonth',
]

const QUICK_LABEL: Partial<Record<BossRangePreset, string>> = {
  last7: '7 gün',
}

type Props = {
  value: BossRange
  onChange: (next: BossRange) => void
  className?: string
}

/** Rapor dönemi: tek dokunuşla hazır dönemler + takvimden özel aralık. */
export function BossMRangeBar({ value, onChange, className }: Props) {
  const [open, setOpen] = useState(false)
  const today = bossTodayYmd()
  const quickActive = QUICK.includes(value.preset as Exclude<BossRangePreset, 'custom'>)

  function pick(preset: Exclude<BossRangePreset, 'custom'>) {
    bossHaptic('selection')
    onChange(bossRangeForPreset(preset, today))
  }

  return (
    <>
      <div className={cn('flex items-center gap-2 overflow-x-auto px-4', className)}>
        <button
          type="button"
          onClick={() => {
            bossHaptic('selection')
            setOpen(true)
          }}
          aria-label="Tarih aralığı seç"
          className={cn(
            'flex h-10 !min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold',
            quickActive
              ? 'border-border bg-card text-foreground'
              : 'border-primary/50 bg-primary/15 text-primary',
          )}
        >
          <CalendarRange size={15} className={quickActive ? 'text-primary' : undefined} />
          <span className="whitespace-nowrap">
            {quickActive ? 'Tarih seç' : formatBossRange(value, today)}
          </span>
        </button>
        {QUICK.map((id) => {
          const active = value.preset === id
          const label = QUICK_LABEL[id] ?? BOSS_RANGE_PRESETS.find((p) => p.id === id)?.label ?? id
          return (
            <button
              key={id}
              type="button"
              onClick={() => pick(id)}
              aria-pressed={active}
              className={cn(
                'h-10 !min-h-10 !min-w-0 shrink-0 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold transition-colors',
                active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground active:bg-surface-2',
              )}
            >
              {label}
            </button>
          )
        })}
      </div>

      {open ? (
        <RangeSheet
          value={value}
          today={today}
          onClose={() => setOpen(false)}
          onApply={(next) => {
            onChange(next)
            setOpen(false)
          }}
        />
      ) : null}
    </>
  )
}

function RangeSheet({
  value,
  today,
  onClose,
  onApply,
}: {
  value: BossRange
  today: string
  onClose: () => void
  onApply: (next: BossRange) => void
}) {
  const [from, setFrom] = useState<string | null>(value.from)
  const [to, setTo] = useState<string | null>(value.to)
  const start = parseBossYmd(value.to) ?? parseBossYmd(today)!
  const [viewYear, setViewYear] = useState(start.year)
  const [viewMonth, setViewMonth] = useState(start.month)
  const grid = useMemo(() => bossMonthGrid(viewYear, viewMonth), [viewYear, viewMonth])
  const todayParts = parseBossYmd(today)!
  const canNext =
    viewYear < todayParts.year || (viewYear === todayParts.year && viewMonth < todayParts.month)

  function shiftMonth(delta: number) {
    let y = viewYear
    let m = viewMonth + delta
    if (m < 1) {
      y -= 1
      m = 12
    } else if (m > 12) {
      y += 1
      m = 1
    }
    setViewYear(y)
    setViewMonth(m)
  }

  function tapDay(cell: string) {
    bossHaptic('selection')
    // İlk dokunuş başlangıç, ikinci dokunuş bitiş; üçüncü dokunuş yeni aralık başlatır.
    if (!from || (from && to)) {
      setFrom(cell)
      setTo(null)
      return
    }
    if (cell < from) {
      setTo(from)
      setFrom(cell)
    } else {
      setTo(cell)
    }
  }

  const ready = Boolean(from)
  const effFrom = from ?? today
  const effTo = to ?? from ?? today
  const dayCount = daysBetweenYmd(effFrom, effTo) + 1

  return (
    <BossMBottomSheet
      open
      title="Tarih aralığı"
      subtitle={
        ready
          ? `${formatBossRange({ from: effFrom, to: effTo }, today)} · ${dayCount} gün`
          : 'Başlangıç gününe dokunun'
      }
      onClose={onClose}
      footer={
        <button
          type="button"
          disabled={!ready}
          onClick={() => onApply({ preset: 'custom', from: effFrom, to: effTo })}
          className="flex h-12 w-full items-center justify-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground active:opacity-85 disabled:opacity-40"
        >
          Uygula
        </button>
      }
    >
      <div className="grid grid-cols-2 gap-2 pb-4">
        {BOSS_RANGE_PRESETS.map((p) => {
          const active = value.preset === p.id
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                bossHaptic('selection')
                onApply(bossRangeForPreset(p.id, today))
              }}
              className={cn(
                'flex h-11 items-center justify-between rounded-xl border px-3 text-left text-sm font-medium',
                active
                  ? 'border-primary/50 bg-primary/15 text-primary'
                  : 'border-border bg-card text-foreground active:bg-surface-2',
              )}
            >
              {p.label}
              {active ? <Check size={15} /> : null}
            </button>
          )
        })}
      </div>

      <p className="pb-2 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
        Özel aralık
      </p>
      <div className="flex items-center justify-between gap-2 pb-2">
        <button
          type="button"
          aria-label="Önceki ay"
          onClick={() => shiftMonth(-1)}
          className="flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground active:bg-surface-2"
        >
          <ChevronLeft size={20} />
        </button>
        <p className="text-sm font-semibold capitalize text-foreground">
          {formatBossMonthTitle(viewYear, viewMonth)}
        </p>
        <button
          type="button"
          aria-label="Sonraki ay"
          disabled={!canNext}
          onClick={() => shiftMonth(1)}
          className="flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground active:bg-surface-2 disabled:opacity-30"
        >
          <ChevronRight size={20} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-y-1 pb-1">
        {BOSS_WEEKDAYS.map((w) => (
          <span
            key={w}
            className="py-1 text-center text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
          >
            {w}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-1">
        {grid.map((d, i) => {
          if (d == null) return <span key={`e-${i}`} className="h-10" />
          const cell = ymdFromParts(viewYear, viewMonth, d)
          const disabled = cell > today
          const isEdge = cell === from || cell === to
          const inRange = Boolean(from && to && cell > from && cell < to)
          return (
            <button
              key={cell}
              type="button"
              disabled={disabled}
              onClick={() => tapDay(cell)}
              className={cn(
                'flex h-10 !min-h-10 !min-w-0 w-full items-center justify-center text-sm font-semibold tabular-nums',
                isEdge
                  ? 'rounded-xl bg-primary text-primary-foreground'
                  : inRange
                    ? 'bg-primary/15 text-foreground'
                    : cell === today
                      ? 'rounded-xl border border-primary/40 text-primary'
                      : 'rounded-xl text-foreground active:bg-surface-2',
                disabled && 'opacity-30',
              )}
            >
              {d}
            </button>
          )
        })}
      </div>
    </BossMBottomSheet>
  )
}
