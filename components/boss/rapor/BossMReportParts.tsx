'use client'

import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Check, ChevronDown, Search, TrendingDown, TrendingUp, X } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import {
  foldSearch,
  parseReportDateTime,
  parseReportNumber,
  type BossReportColumn,
  type BossReportResult,
  type BossReportRow,
  type BossReportSection,
  type BossReportSummaryCard,
  type BossReportTone,
} from '@/lib/boss-reports'
import { cn } from '@/lib/utils'

export const TONE_TEXT: Record<BossReportTone, string> = {
  emerald: 'text-success',
  sky: 'text-info',
  amber: 'text-warning',
  rose: 'text-danger',
  violet: 'text-primary',
  cyan: 'text-info',
}

const TONE_BAR: Record<BossReportTone, string> = {
  emerald: 'bg-success',
  sky: 'bg-info',
  amber: 'bg-warning',
  rose: 'bg-danger',
  violet: 'bg-primary',
  cyan: 'bg-info',
}

/** Önceki döneme göre % değişim; önceki 0 ise gösterilmez. */
export function deltaPct(cur: number, prev: number): number | null {
  if (!Number.isFinite(cur) || !Number.isFinite(prev) || Math.abs(prev) < 0.005) return null
  return ((cur - prev) / Math.abs(prev)) * 100
}

export function DeltaBadge({
  pct,
  /** true: artış kötü (iptal, indirim, zayi…) */
  inverse,
  className,
}: {
  pct: number | null
  inverse?: boolean
  className?: string
}) {
  if (pct == null) return null
  const flat = Math.abs(pct) < 0.05
  const up = pct > 0
  const good = flat ? null : inverse ? !up : up
  const Icon = up ? TrendingUp : TrendingDown
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 rounded-full px-1.5 py-[0.14rem] text-[0.72rem] font-semibold tabular-nums',
        good == null
          ? 'bg-surface-2 text-muted-foreground'
          : good
            ? 'bg-success/10 text-success'
            : 'bg-danger/10 text-danger',
        className,
      )}
    >
      {flat ? null : <Icon size={12} strokeWidth={2.5} />}
      {flat ? '' : up ? '+' : '-'}%
      {new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 }).format(Math.abs(pct))}
    </span>
  )
}

const INVERSE_SUMMARY_KEYS = new Set(['discount', 'comp', 'loss', 'cancel', 'waste'])

export function SummaryCards({
  cards,
  previous,
  previousLabel = 'önceki',
}: {
  cards: BossReportSummaryCard[]
  previous?: BossReportSummaryCard[] | null
  /** Kıyas değerinin önündeki sözcük: «önceki» / «geçen yıl». */
  previousLabel?: string
}) {
  if (!cards.length) return null
  const prevByKey = new Map((previous ?? []).map((c) => [c.key, c]))
  // Çok kartlı özet yatay şerit olur — liste ekranın altına itilmesin.
  const strip = cards.length > 4
  return (
    <div className={strip ? 'flex gap-2.5 overflow-x-auto px-4 pb-1' : 'grid grid-cols-2 gap-2.5 px-4'}>
      {cards.map((c, i) => {
        const prev = prevByKey.get(c.key)
        const pct = prev ? deltaPct(parseReportNumber(c.value), parseReportNumber(prev.value)) : null
        const wide = !strip && cards.length % 2 === 1 && i === 0
        return (
          <div
            key={c.key}
            className={cn(
              'rounded-2xl bg-card p-4',
              wide && 'col-span-2',
              strip && 'min-w-[10rem] shrink-0',
            )}
          >
            <p className="truncate text-[0.8rem] font-medium text-muted-foreground">{c.label}</p>
            <p
              className={cn(
                'mt-1 truncate text-right font-bold tracking-tight tabular-nums',
                wide
                  ? 'text-[2rem] leading-tight'
                  : // Uzun tutar dar telefonda kesilmesin.
                    c.value.length > 11
                    ? 'text-[clamp(0.9rem,4.4vw,1.15rem)] leading-[1.95rem]'
                    : 'text-[clamp(1rem,5.2vw,1.3rem)] leading-[1.95rem]',
                // İlk büyük rakam nötr kalır; renk yalnızca uyarı/iyi-kötü anlamı taşıyanlarda.
                wide || c.tone === 'sky' || c.tone === 'violet' || c.tone === 'cyan'
                  ? 'text-foreground'
                  : TONE_TEXT[c.tone],
              )}
            >
              {c.value}
            </p>
            {prev ? (
              <p className="mt-1 flex items-center justify-end gap-1.5 text-[0.72rem] text-muted-foreground">
                <DeltaBadge pct={pct} inverse={INVERSE_SUMMARY_KEYS.has(c.key)} />
                <span className="truncate">{previousLabel} {prev.value}</span>
              </p>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

/** Gün sütunlu raporlarda (günlük rapor vb.) soldan sağa kronolojik çubuklar. */
export function TrendBars({
  rows,
  dayColumn,
  metric,
}: {
  rows: BossReportRow[]
  dayColumn: BossReportColumn
  metric: BossReportColumn
}) {
  const points = useMemo(() => {
    const list = rows
      .map((r) => ({
        t: parseReportDateTime(r[dayColumn.key]),
        label: (r[dayColumn.key] ?? '').slice(0, 5),
        raw: r[metric.key] ?? '',
        v: parseReportNumber(r[metric.key]),
      }))
      .filter((p) => p.t > 0)
      .sort((a, b) => a.t - b.t)
    return list.slice(-31)
  }, [rows, dayColumn.key, metric.key])
  const [active, setActive] = useState<number | null>(null)
  if (points.length < 2) return null
  const max = Math.max(...points.map((p) => p.v), 1)
  const best = points.reduce((a, b) => (b.v > a.v ? b : a), points[0])
  const shown = active != null ? points[active] : best
  return (
    <div className="mx-4 rounded-2xl bg-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="boss-card-title truncate">{metric.label} · gün gün</p>
        <p className="shrink-0 text-[0.76rem] text-muted-foreground">
          {active != null ? shown.label : `En iyi ${shown.label}`}{' '}
          <span className="font-semibold tabular-nums text-foreground">{shown.raw}</span>
        </p>
      </div>
      <div className="mt-4 flex h-24 items-end gap-[3px]">
        {points.map((p, i) => (
          <button
            key={`${p.t}-${i}`}
            type="button"
            aria-label={`${p.label}: ${p.raw}`}
            onClick={() => setActive(active === i ? null : i)}
            className="flex h-full !min-h-0 !min-w-0 flex-1 items-end"
          >
            <span
              className={cn(
                'w-full rounded-t-[0.28rem]',
                (active ?? -1) === i ? 'bg-primary' : p === best && active == null ? 'bg-primary' : 'bg-primary/25',
              )}
              style={{ height: `${Math.max(3, (p.v / max) * 100)}%` }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[0.66rem] tabular-nums text-muted-foreground">
        <span>{points[0].label}</span>
        <span>{points[points.length - 1].label}</span>
      </div>
    </div>
  )
}

const DENSITY_DAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz']

/** Yoğunluk raporu: gün × saat ısı haritası + saatlik çubuklar. */
export function DensityHeatmap({ density }: { density: NonNullable<BossReportResult['density']> }) {
  const { cells, byHour } = density
  const hours = useMemo(() => {
    // Hiç satış olmayan gece saatlerini kırp — telefonda hücreler okunur kalsın.
    let first = byHour.findIndex((v) => v > 0)
    let last = byHour.length - 1 - [...byHour].reverse().findIndex((v) => v > 0)
    if (first < 0) return [] as number[]
    first = Math.max(0, first - 1)
    last = Math.min(23, last + 1)
    return Array.from({ length: last - first + 1 }, (_, i) => first + i)
  }, [byHour])
  if (!hours.length) return null
  const max = Math.max(1, ...cells.flat())
  const maxHour = Math.max(1, ...byHour)
  const peakHour = byHour.indexOf(Math.max(...byHour))
  const dayTotals = cells.map((row) => row.reduce((a, b) => a + b, 0))
  const peakDay = dayTotals.indexOf(Math.max(...dayTotals))
  const pad = (h: number) => String(h).padStart(2, '0')

  return (
    <div className="mx-4 flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl bg-card p-4">
          <p className="text-[0.8rem] font-medium text-muted-foreground">En yoğun saat</p>
          <p className="mt-1 text-[1.3rem] font-bold tracking-tight tabular-nums text-foreground">
            {pad(peakHour)}:00–{pad((peakHour + 1) % 24)}:00
          </p>
        </div>
        <div className="rounded-2xl bg-card p-4">
          <p className="text-[0.8rem] font-medium text-muted-foreground">En yoğun gün</p>
          <p className="mt-1 text-[1.3rem] font-bold tracking-tight text-foreground">{DENSITY_DAYS[peakDay] ?? '—'}</p>
        </div>
      </div>

      <div className="rounded-2xl bg-card p-4">
        <p className="boss-card-title pb-3">Saatlik yoğunluk</p>
        <div className="flex h-16 items-end gap-[2px] pl-8">
          {hours.map((h) => (
            <span
              key={h}
              className={cn('flex-1 rounded-t-[0.2rem]', h === peakHour ? 'bg-primary' : 'bg-primary/25')}
              style={{ height: `${Math.max(2, (byHour[h] / maxHour) * 100)}%` }}
            />
          ))}
        </div>
        <div className="mt-2 flex flex-col gap-[2px]">
          {cells.map((row, d) => (
            <div key={d} className="flex items-center gap-[2px]">
              <span className="w-8 shrink-0 text-[0.68rem] font-medium text-muted-foreground">
                {DENSITY_DAYS[d]}
              </span>
              {hours.map((h) => {
                const v = row[h] ?? 0
                return (
                  <span
                    key={h}
                    className="h-5 flex-1 rounded-[3px]"
                    style={{
                      background:
                        v > 0
                          ? `color-mix(in srgb, var(--primary) ${Math.round(14 + (v / max) * 86)}%, transparent)`
                          : 'var(--surface-2)',
                    }}
                  />
                )
              })}
            </div>
          ))}
        </div>
        <div className="mt-1 flex gap-[2px] pl-8">
          {hours.map((h, i) => (
            <span key={h} className="flex-1 text-center text-[0.6rem] tabular-nums text-muted-foreground">
              {i % 3 === 0 ? pad(h) : ''}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Bölümlü raporlar (Gelir / Gider, Borç / Alacak). */
export function SectionCard({ section }: { section: BossReportSection }) {
  const [first, ...rest] = section.columns
  if (!first) return null
  const last = rest[rest.length - 1]
  const middle = rest.slice(0, -1)
  const bold = new Set(section.boldRows ?? [])
  return (
    <div className="mx-4 overflow-hidden rounded-2xl bg-card">
      <div className="flex items-center gap-2 px-4 pb-2 pt-3.5">
        <span className={cn('h-2 w-2 rounded-full', TONE_BAR[section.tone])} />
        <p className="boss-card-title">{section.title}</p>
      </div>
      {section.rows.length === 0 ? (
        <p className="px-4 py-5 text-center text-[0.82rem] text-muted-foreground">Kayıt yok.</p>
      ) : (
        <div className="divide-y divide-border/70">
          {section.rows.map((row, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    'text-[0.9rem] leading-snug text-foreground',
                    bold.has(i) ? 'font-bold' : 'font-medium',
                  )}
                >
                  {row[first.key] || '—'}
                </p>
                {middle.some((c) => row[c.key] && row[c.key] !== '—') ? (
                  <p className="mt-0.5 text-[0.76rem] text-muted-foreground">
                    {middle
                      .filter((c) => row[c.key] && row[c.key] !== '—')
                      .map((c) => `${c.label}: ${row[c.key]}`)
                      .join(' · ')}
                  </p>
                ) : null}
              </div>
              {last ? (
                <span
                  className={cn(
                    'shrink-0 text-[0.9rem] tabular-nums text-foreground',
                    bold.has(i) ? 'font-bold' : 'font-semibold',
                  )}
                >
                  {row[last.key] || '—'}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      )}
      {section.totalRow && last ? (
        <div className="flex items-center justify-between gap-3 border-t border-border bg-surface-2/60 px-4 py-3.5">
          <span className="text-[0.9rem] font-bold text-foreground">
            {section.totalRow[first.key] || 'Toplam'}
          </span>
          <span className={cn('text-[1rem] font-bold tabular-nums', TONE_TEXT[section.tone])}>
            {section.totalRow[last.key] || '—'}
          </span>
        </div>
      ) : null}
    </div>
  )
}

/** Tek seçimli filtre penceresi (kategori, personel, depo…). */
export function OptionSheet({
  title,
  options,
  value,
  allLabel = 'Tümü',
  hideAll,
  onPick,
  onClose,
}: {
  title: string
  options: Array<{ value: string; label: string }>
  value: string
  allLabel?: string
  hideAll?: boolean
  onPick: (value: string) => void
  onClose: () => void
}) {
  const [q, setQ] = useState('')
  const filtered = useMemo(() => {
    const f = foldSearch(q)
    return f ? options.filter((o) => foldSearch(o.label).includes(f)) : options
  }, [options, q])
  const row = (v: string, label: string) => (
    <button
      key={v || '__all'}
      type="button"
      onClick={() => onPick(v)}
      className={cn(
        'flex min-h-[3.1rem] w-full items-center justify-between gap-3 rounded-xl px-3.5 text-left text-[0.92rem]',
        value === v ? 'bg-primary/10 font-semibold text-primary' : 'text-foreground active:bg-surface-2',
      )}
    >
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {value === v ? <Check size={18} className="shrink-0" /> : null}
    </button>
  )
  return (
    <BossMBottomSheet open title={title} onClose={onClose}>
      {options.length > 8 ? (
        <SearchField value={q} onChange={setQ} placeholder={`${title} ara`} className="mb-2" />
      ) : null}
      <div className="flex flex-col gap-0.5">
        {!hideAll && !q ? row('', allLabel) : null}
        {filtered.map((o) => row(o.value, o.label))}
        {filtered.length === 0 ? (
          <p className="py-6 text-center text-[0.82rem] text-muted-foreground">Sonuç yok.</p>
        ) : null}
      </div>
    </BossMBottomSheet>
  )
}

export type ReportSort = { key: string; dir: 'asc' | 'desc' }

export function SortSheet({
  columns,
  value,
  onPick,
  onClose,
}: {
  columns: BossReportColumn[]
  value: ReportSort | null
  onPick: (next: ReportSort | null) => void
  onClose: () => void
}) {
  const dirLabel = (c: BossReportColumn, dir: 'asc' | 'desc') => {
    if (c.kind === 'text') return dir === 'asc' ? 'A → Z' : 'Z → A'
    if (c.kind === 'datetime') return dir === 'asc' ? 'Eskiden yeniye' : 'Yeniden eskiye'
    return dir === 'asc' ? 'Azdan çoğa' : 'Çoktan aza'
  }
  return (
    <BossMBottomSheet open title="Sırala" onClose={onClose}>
      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => onPick(null)}
          className={cn(
            'flex min-h-[3.1rem] items-center justify-between rounded-xl px-3.5 text-left text-[0.92rem]',
            value == null ? 'bg-primary/10 font-semibold text-primary' : 'bg-surface-2 text-foreground',
          )}
        >
          Varsayılan sıra
          {value == null ? <Check size={16} /> : null}
        </button>
        {columns.map((c) => (
          <div key={c.key} className="flex items-center gap-1.5">
            <span className="min-w-0 flex-1 truncate px-1 text-[0.92rem] font-medium text-foreground">
              {c.label}
            </span>
            {(['desc', 'asc'] as const).map((dir) => {
              const active = value?.key === c.key && value.dir === dir
              const Icon = dir === 'desc' ? ArrowDown : ArrowUp
              return (
                <button
                  key={dir}
                  type="button"
                  onClick={() => onPick({ key: c.key, dir })}
                  className={cn(
                    'flex h-11 shrink-0 items-center gap-1 rounded-full px-3 text-[0.76rem] font-semibold',
                    active
                      ? 'bg-foreground text-background'
                      : 'bg-surface-2 text-ink-soft active:bg-surface-3',
                  )}
                >
                  <Icon size={13} />
                  {dirLabel(c, dir)}
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </BossMBottomSheet>
  )
}

/** Belirgin arama alanı — büyüteç + temizle. */
export function SearchField({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  className?: string
}) {
  return (
    <label
      className={cn(
        'flex h-12 items-center gap-2.5 rounded-2xl bg-surface-2 px-3.5 ring-primary/40',
        'focus-within:bg-card focus-within:ring-2',
        className,
      )}
    >
      <Search size={18} className="shrink-0 text-muted-foreground" />
      <input
        type="search"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="min-w-0 flex-1 select-text bg-transparent text-[0.95rem] text-foreground outline-none [-webkit-user-select:text] placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          aria-label="Aramayı temizle"
          onClick={() => onChange('')}
          className="-mr-2 flex h-10 w-10 !min-h-10 !min-w-10 items-center justify-center rounded-full text-muted-foreground active:bg-surface-3"
        >
          <X size={16} />
        </button>
      ) : null}
    </label>
  )
}

export function ToolChip({
  icon: Icon,
  label,
  active,
  onClick,
  onClear,
}: {
  icon?: React.ElementType
  label: string
  active?: boolean
  onClick: () => void
  onClear?: () => void
}) {
  return (
    <span
      className={cn(
        'flex h-10 shrink-0 items-center rounded-full text-[0.82rem] font-semibold',
        active ? 'bg-primary/10 text-primary' : 'bg-card text-ink-soft shadow-[var(--boss-shadow-card)]',
      )}
    >
      <button
        type="button"
        onClick={onClick}
        className={cn(
          'flex h-full !min-h-0 !min-w-0 items-center gap-1.5 whitespace-nowrap pl-3.5',
          active && onClear ? 'pr-1' : 'pr-3.5',
        )}
      >
        {Icon ? <Icon size={15} /> : null}
        <span className="max-w-[9.5rem] truncate">{label}</span>
        {active && onClear ? null : <ChevronDown size={13} className="opacity-60" />}
      </button>
      {active && onClear ? (
        <button
          type="button"
          aria-label={`${label} filtresini kaldır`}
          onClick={onClear}
          className="flex h-full w-8 !min-h-0 !min-w-0 items-center justify-center"
        >
          <X size={13} />
        </button>
      ) : null}
    </span>
  )
}
