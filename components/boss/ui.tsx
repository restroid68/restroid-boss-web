'use client'

/**
 * Boss arayüz parçaları — bütün ekranlar bunlardan kurulur.
 * Kural: dokunulabilen her kartta sağda ok (chevron) vardır ve bir detaya götürür.
 */
import Link from 'next/link'
import { ArrowDownRight, ArrowUpRight, ChevronRight, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { bossHaptic } from '@/lib/boss-haptic'
import { cn } from '@/lib/utils'

export type BossTone = 'neutral' | 'primary' | 'good' | 'warn' | 'bad' | 'info'

export const TONE_TEXT: Record<BossTone, string> = {
  neutral: 'text-foreground',
  primary: 'text-primary',
  good: 'text-success',
  warn: 'text-warning',
  bad: 'text-danger',
  info: 'text-info',
}

export const TONE_SOFT: Record<BossTone, string> = {
  neutral: 'bg-surface-2 text-ink-soft',
  primary: 'bg-primary/10 text-primary',
  good: 'bg-success/10 text-success',
  warn: 'bg-warning/12 text-warning',
  bad: 'bg-danger/10 text-danger',
  info: 'bg-info/10 text-info',
}

export const TONE_BAR: Record<BossTone, string> = {
  neutral: 'bg-ink-soft/50',
  primary: 'bg-primary',
  good: 'bg-success',
  warn: 'bg-warning',
  bad: 'bg-danger',
  info: 'bg-info',
}

/* ── Kart ───────────────────────────────────────────────────────────────── */

type CardProps = {
  children: ReactNode
  className?: string
  href?: string
  onClick?: () => void
  /** Kart içi boşluk yok (liste kartları). */
  flush?: boolean
  'aria-label'?: string
}

export function Card({ children, className, href, onClick, flush, ...rest }: CardProps) {
  const cls = cn(
    'block rounded-2xl bg-card text-left',
    !flush && 'p-4',
    (href || onClick) && 'boss-press',
    className,
  )
  if (href) {
    return (
      <Link href={href} prefetch className={cls} onClick={() => bossHaptic('light')} {...rest}>
        {children}
      </Link>
    )
  }
  if (onClick) {
    return (
      <button
        type="button"
        className={cn(cls, 'w-full')}
        onClick={() => {
          bossHaptic('light')
          onClick()
        }}
        {...rest}
      >
        {children}
      </button>
    )
  }
  return (
    <div className={cls} {...rest}>
      {children}
    </div>
  )
}

/** Kart başlığı: solda ad, sağda değer/ok. `more` verilirse sağda ok çıkar. */
export function CardHead({
  title,
  hint,
  right,
  more,
}: {
  title: string
  hint?: string
  right?: ReactNode
  more?: boolean
}) {
  return (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="boss-card-title truncate">{title}</p>
        {hint ? <p className="mt-0.5 truncate text-[0.74rem] text-muted-foreground">{hint}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-1 text-[0.82rem] font-semibold text-foreground">
        {right}
        {more ? <ChevronRight size={17} className="-mr-1 text-muted-foreground/70" /> : null}
      </div>
    </div>
  )
}

/** Bölüm başlığı (kartların üstünde). */
export function SectionTitle({
  children,
  action,
  className,
}: {
  children: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-center justify-between px-5 pb-1.5 pt-1', className)}>
      <h2 className="boss-eyebrow">{children}</h2>
      {action}
    </div>
  )
}

/* ── Liste (ayarlar tarzı gruplu satırlar) ──────────────────────────────── */

export function ListGroup({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-hidden rounded-2xl bg-card [&>*+*]:border-t [&>*+*]:border-border/70', className)}>
      {children}
    </div>
  )
}

type ListRowProps = {
  icon?: LucideIcon
  iconTone?: BossTone
  /** İkon yerine özel sol içerik (avatar, sıra no…). */
  leading?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  value?: ReactNode
  valueTone?: BossTone
  /** Değerin altında küçük ek bilgi. */
  valueSub?: ReactNode
  href?: string
  onClick?: () => void
  chevron?: boolean
  className?: string
}

export function ListRow({
  icon: Icon,
  iconTone = 'primary',
  leading,
  title,
  subtitle,
  value,
  valueTone = 'neutral',
  valueSub,
  href,
  onClick,
  chevron,
  className,
}: ListRowProps) {
  const tappable = Boolean(href || onClick)
  const showChevron = chevron ?? tappable
  const body = (
    <>
      {leading ??
        (Icon ? (
          <span
            className={cn(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-[0.7rem]',
              TONE_SOFT[iconTone],
            )}
          >
            <Icon size={18} strokeWidth={2} />
          </span>
        ) : null)}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.92rem] font-medium leading-snug text-foreground">{title}</span>
        {subtitle ? (
          <span className="mt-0.5 block truncate text-[0.76rem] leading-snug text-muted-foreground">
            {subtitle}
          </span>
        ) : null}
      </span>
      {value != null || valueSub != null ? (
        <span className="flex shrink-0 flex-col items-end">
          {value != null ? (
            <span className={cn('text-[0.92rem] font-semibold tabular-nums', TONE_TEXT[valueTone])}>{value}</span>
          ) : null}
          {valueSub ? <span className="text-[0.7rem] text-muted-foreground">{valueSub}</span> : null}
        </span>
      ) : null}
      {showChevron ? <ChevronRight size={17} className="-mr-1 shrink-0 text-muted-foreground/60" /> : null}
    </>
  )
  const cls = cn(
    'flex min-h-[3.4rem] w-full items-center gap-3 px-4 py-2.5 text-left',
    tappable && 'active:bg-surface-2',
    className,
  )
  if (href) {
    return (
      <Link href={href} prefetch className={cls} onClick={() => bossHaptic('light')}>
        {body}
      </Link>
    )
  }
  if (onClick) {
    return (
      <button
        type="button"
        className={cls}
        onClick={() => {
          bossHaptic('light')
          onClick()
        }}
      >
        {body}
      </button>
    )
  }
  return <div className={cls}>{body}</div>
}

/* ── Küçük parçalar ─────────────────────────────────────────────────────── */

export function Pill({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode
  tone?: BossTone
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-[0.18rem] text-[0.7rem] font-semibold leading-none',
        TONE_SOFT[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

/**
 * Değişim rozeti. `goodWhenUp=false` kayıp gibi artması kötü olan değerler içindir.
 * Karşılaştırılan dönem her zaman yazılır («düne göre»).
 */
export function Delta({
  pct,
  base,
  goodWhenUp = true,
  onDark,
  className,
}: {
  pct: number | null | undefined
  base?: string
  goodWhenUp?: boolean
  onDark?: boolean
  className?: string
}) {
  if (pct == null || !Number.isFinite(pct)) return null
  const flat = Math.abs(pct) < 0.05
  const up = pct > 0
  const good = flat ? null : up === goodWhenUp
  const Icon = up ? ArrowUpRight : ArrowDownRight
  const label = `%${Math.abs(pct).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-[0.76rem] font-semibold',
        onDark
          ? 'text-white'
          : good == null
            ? 'text-muted-foreground'
            : good
              ? 'text-success'
              : 'text-danger',
        className,
      )}
    >
      <span
        className={cn(
          'inline-flex items-center gap-0.5 rounded-full px-1.5 py-[0.14rem]',
          onDark
            ? 'bg-white/20'
            : good == null
              ? 'bg-surface-2'
              : good
                ? 'bg-success/10'
                : 'bg-danger/10',
        )}
      >
        {flat ? null : <Icon size={13} strokeWidth={2.6} />}
        {label}
      </span>
      {base ? <span className={cn('font-medium', onDark ? 'text-white/75' : 'text-muted-foreground')}>{base}</span> : null}
    </span>
  )
}

/** Bölümlü seçici (Bugün / Hafta / Ay…). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: Array<{ id: T; label: string }>
  value: T
  onChange: (id: T) => void
  className?: string
}) {
  return (
    <div className={cn('flex rounded-[0.75rem] bg-surface-2 p-[3px]', className)} role="tablist">
      {options.map((o) => {
        const on = o.id === value
        return (
          <button
            key={o.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => {
              if (on) return
              bossHaptic('selection')
              onChange(o.id)
            }}
            className={cn(
              'min-h-[2.1rem] min-w-0 flex-1 rounded-[0.6rem] px-2 text-[0.8rem] font-semibold transition-colors',
              on ? 'bg-card text-foreground shadow-[var(--boss-shadow-card)]' : 'text-muted-foreground',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** Yatay kaydırılan filtre çipleri. */
export function ChipRow<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: Array<{ id: T; label: string; count?: number }>
  value: T
  onChange: (id: T) => void
  className?: string
}) {
  return (
    <div className={cn('flex gap-2 overflow-x-auto px-4 pb-1', className)}>
      {options.map((o) => {
        const on = o.id === value
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => {
              bossHaptic('selection')
              onChange(o.id)
            }}
            className={cn(
              'inline-flex min-h-[2.1rem] min-w-0 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[0.8rem] font-semibold transition-colors',
              on ? 'bg-foreground text-background' : 'bg-card text-ink-soft shadow-[var(--boss-shadow-card)]',
            )}
          >
            {o.label}
            {o.count != null ? (
              <span className={cn('text-[0.7rem]', on ? 'text-background/70' : 'text-muted-foreground')}>
                {o.count}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

/** Sıralı yatay çubuklar — pasta grafik yerine (ödeme türü, kanal, ürün…). */
export function BarList({
  rows,
  tone = 'primary',
  max,
  rank,
}: {
  rows: Array<{ key: string; label: string; valueLabel: string; share: number; sub?: string | null }>
  tone?: BossTone
  /** En fazla kaç satır. */
  max?: number
  /** Başına sıra numarası koy. */
  rank?: boolean
}) {
  const list = max ? rows.slice(0, max) : rows
  return (
    <div className="flex flex-col gap-3">
      {list.map((r, i) => (
        <div key={r.key} className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-[0.86rem] font-medium text-foreground">
              {rank ? <span className="mr-1.5 text-muted-foreground">{i + 1}.</span> : null}
              {r.label}
              {r.sub ? <span className="ml-1.5 text-[0.74rem] font-normal text-muted-foreground">{r.sub}</span> : null}
            </span>
            <span className="shrink-0 text-[0.86rem] font-semibold tabular-nums text-foreground">{r.valueLabel}</span>
          </div>
          <div className="h-[0.38rem] overflow-hidden rounded-full bg-surface-2">
            <div
              className={cn('h-full rounded-full', TONE_BAR[tone])}
              style={{ width: `${Math.max(2, Math.min(100, r.share))}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

/** Dikey çubuk grafik (saatlik / günlük). En yüksek çubuk vurgulanır. */
export function MiniBars({
  points,
  height = 96,
  highlight,
  labelEvery = 1,
}: {
  points: Array<{ label: string; value: number }>
  height?: number
  /** Vurgulanacak etiket (yoksa en yüksek değer). */
  highlight?: string | null
  labelEvery?: number
}) {
  const maxV = Math.max(1, ...points.map((p) => p.value))
  const peak = highlight ?? points.reduce((a, p) => (p.value > a.value ? p : a), points[0] ?? { label: '', value: 0 }).label
  return (
    <div>
      <div className="flex items-end gap-[3px]" style={{ height }}>
        {points.map((p) => {
          const h = p.value > 0 ? Math.max(4, (p.value / maxV) * 100) : 2
          const on = p.label === peak && p.value > 0
          return (
            <div key={p.label} className="flex h-full min-w-0 flex-1 items-end">
              <div
                className={cn('w-full rounded-t-[0.28rem]', on ? 'bg-primary' : p.value > 0 ? 'bg-primary/25' : 'bg-surface-2')}
                style={{ height: `${h}%` }}
              />
            </div>
          )
        })}
      </div>
      <div className="mt-1.5 flex gap-[3px]">
        {points.map((p, i) => (
          <span
            key={p.label}
            className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-[0.6rem] text-muted-foreground"
          >
            {i % labelEvery === 0 ? p.label : ''}
          </span>
        ))}
      </div>
    </div>
  )
}

/** «Güncellendi 14:32» — veri cihazdaki kayıttan geliyorsa kullanıcı ne zaman alındığını görür. */
export function UpdatedAt({
  at,
  refreshing,
  className,
}: {
  at: number | null
  refreshing?: boolean
  className?: string
}) {
  if (refreshing) {
    return (
      <span className={cn('inline-flex items-center gap-1.5 text-[0.72rem] text-muted-foreground', className)}>
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
        Güncelleniyor
      </span>
    )
  }
  if (!at) return null
  const d = new Date(at)
  const sameDay = new Date().toDateString() === d.toDateString()
  const text = sameDay
    ? d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' })
    : d.toLocaleString('tr-TR', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Europe/Istanbul',
      })
  return <span className={cn('text-[0.72rem] text-muted-foreground', className)}>Güncellendi {text}</span>
}

/** Başlık çubuğundaki yuvarlak ikon düğmesi. */
export function IconButton({
  icon: Icon,
  label,
  onClick,
  href,
  badge,
}: {
  icon: LucideIcon
  label: string
  onClick?: () => void
  href?: string
  badge?: number
}) {
  const cls =
    'relative flex h-11 w-11 items-center justify-center rounded-full bg-card text-foreground shadow-[var(--boss-shadow-card)] active:bg-surface-2'
  const inner = (
    <>
      <Icon size={19} strokeWidth={2} />
      {badge ? (
        <span className="absolute right-1 top-1 flex h-[1.05rem] min-w-[1.05rem] items-center justify-center rounded-full bg-danger px-1 text-[0.6rem] font-bold text-danger-foreground">
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
    </>
  )
  if (href) {
    return (
      <Link href={href} prefetch aria-label={label} className={cls} onClick={() => bossHaptic('light')}>
        {inner}
      </Link>
    )
  }
  return (
    <button type="button" aria-label={label} className={cls} onClick={onClick}>
      {inner}
    </button>
  )
}

export function Bone({ className }: { className?: string }) {
  return <div className={cn('boss-skeleton rounded-lg', className)} />
}
