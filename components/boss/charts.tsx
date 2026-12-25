'use client'

/**
 * Boss grafik parçaları. Hepsi dokunmatik: parmağı grafiğin üstünde gezdirince (ya da dokununca)
 * üstteki satırda o noktanın değeri yazar. Renkler globals.css içindeki --chart-N sırasından gelir;
 * yazılar hiçbir zaman seri rengini almaz, kimlik yanındaki renkli noktadan okunur.
 */
import { useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { bossHaptic } from '@/lib/boss-haptic'
import { cn } from '@/lib/utils'

export const CHART_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
]
export const CHART_REST = 'var(--chart-rest)'

export type ChartPoint = { label: string; value: number; /** Okuma satırında gösterilecek uzun ad. */ title?: string }

/* ── Parmakla gezdirme ──────────────────────────────────────────────────── */

/**
 * Yatay gezdirme: dikey kaydırma sayfaya kalır. Grafik bir bağlantı kartının içindeyse
 * gezdirme bittikten sonraki tıklama yutulur; düz dokunuş kartı açmaya devam eder.
 */
function useScrub(count: number) {
  const ref = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; moved: boolean } | null>(null)
  const swallowClick = useRef(false)
  const [active, setActive] = useState<number | null>(null)

  const indexAt = (clientX: number): number | null => {
    const el = ref.current
    if (!el || count <= 0) return null
    const r = el.getBoundingClientRect()
    if (r.width <= 0) return null
    const t = Math.min(0.9999, Math.max(0, (clientX - r.left) / r.width))
    return Math.floor(t * count)
  }
  const pick = (i: number | null) => {
    if (i == null) return
    setActive((prev) => {
      if (prev !== i) bossHaptic('selection')
      return i
    })
  }

  const handlers = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      start.current = { x: e.clientX, moved: false }
      swallowClick.current = false
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const s = start.current
      if (!s && e.pointerType !== 'mouse') return
      if (s && !s.moved && Math.abs(e.clientX - s.x) < 6) return
      if (s) {
        s.moved = true
        swallowClick.current = true
      }
      pick(indexAt(e.clientX))
    },
    onPointerUp: (e: PointerEvent<HTMLDivElement>) => {
      const s = start.current
      start.current = null
      // Düz dokunuş: bağlantı kartında kart açılır; değilse o nokta seçilir.
      if (s && !s.moved && !(e.target as HTMLElement).closest('a')) pick(indexAt(e.clientX))
    },
    onPointerCancel: () => {
      start.current = null
    },
    // Bağlantı kartının içinde: tarayıcının bağlantıyı sürüklemesi gezdirmeyi kesmesin.
    onDragStart: (e: { preventDefault: () => void }) => e.preventDefault(),
    onClickCapture: (e: MouseEvent<HTMLDivElement>) => {
      if (!swallowClick.current) return
      swallowClick.current = false
      e.preventDefault()
      e.stopPropagation()
    },
  }
  return { ref, active: active != null && active < count ? active : null, handlers }
}

function Readout({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="mb-2 flex min-h-[1.25rem] items-baseline justify-between gap-3" aria-live="polite">
      <span className="min-w-0 truncate text-[0.74rem] font-medium text-muted-foreground">{label}</span>
      <span className={cn('shrink-0 text-[0.9rem] font-bold tabular-nums', muted ? 'text-ink-soft' : 'text-foreground')}>
        {value}
      </span>
    </div>
  )
}

function peakIndex(points: ChartPoint[]): number {
  let best = -1
  let max = 0
  points.forEach((p, i) => {
    if (p.value > max) {
      max = p.value
      best = i
    }
  })
  return best
}

/**
 * Eksen etiketi: her `every` kovada bir, ayrıca seçili kova. Seçili kova aradaysa
 * hemen yanındaki etiket gizlenir; iki sayı üst üste binmesin.
 */
function axisLabelShown(i: number, every: number, picked: number | null): boolean {
  if (i === picked) return true
  if (i % every !== 0) return false
  if (picked == null || picked < 0 || every <= 1 || picked % every === 0) return true
  return Math.abs(i - picked) > 1
}

/* ── Sütun grafik ───────────────────────────────────────────────────────── */

/** Saatlik / haftanın günleri gibi az sayıda kova. En yüksek sütun vurgulu; dokununca değer okunur. */
export function ColumnChart({
  points,
  format,
  height = 110,
  labelEvery = 1,
  peakNote = 'En yüksek',
}: {
  points: ChartPoint[]
  format: (n: number) => string
  height?: number
  labelEvery?: number
  /** Seçim yokken okuma satırındaki ön ek. */
  peakNote?: string
}) {
  const { ref, active, handlers } = useScrub(points.length)
  const max = Math.max(1, ...points.map((p) => p.value))
  const peak = peakIndex(points)
  const shown = active ?? peak
  const sp = shown >= 0 ? points[shown] : null
  return (
    <div>
      {sp ? (
        <Readout
          label={active == null ? `${peakNote} · ${sp.title ?? sp.label}` : (sp.title ?? sp.label)}
          value={format(sp.value)}
        />
      ) : null}
      <div
        ref={ref}
        {...handlers}
        role="img"
        aria-label={points.map((p) => `${p.title ?? p.label}: ${format(p.value)}`).join(', ')}
        className="relative touch-pan-y select-none"
      >
        <div className="flex items-end gap-[2px] border-b border-border" style={{ height }}>
          {points.map((p, i) => {
            const h = p.value > 0 ? Math.max(3, (p.value / max) * 100) : 0
            const on = i === shown && p.value > 0
            return (
              <div key={`${p.label}-${i}`} className="flex h-full min-w-0 flex-1 items-end justify-center">
                <div
                  className={cn(
                    'w-full max-w-[24px] rounded-t-[4px] transition-[background-color] duration-150',
                    on ? 'bg-primary' : 'bg-primary/30',
                  )}
                  style={{ height: `${h}%` }}
                />
              </div>
            )
          })}
        </div>
        <div className="mt-1.5 flex gap-[2px]">
          {points.map((p, i) => (
            <span
              key={`${p.label}-${i}`}
              className={cn(
                'min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-[0.62rem] tabular-nums',
                i === shown ? 'font-semibold text-foreground' : 'text-muted-foreground',
              )}
            >
              {axisLabelShown(i, labelEvery, active) ? p.label : ''}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

/* ── Eğilim (alan + çizgi) ──────────────────────────────────────────────── */

/**
 * Zaman içinde değişim: 2px çizgi, altında soluk dolgu, kesikli ortalama çizgisi.
 * `markKey` verilirse (ör. seçili ay) o nokta kalıcı olarak işaretlenir.
 */
export function TrendChart({
  points,
  format,
  height = 120,
  labelEvery = 1,
  average,
  markIndex,
  peakNote = 'En yüksek',
}: {
  points: ChartPoint[]
  format: (n: number) => string
  height?: number
  labelEvery?: number
  /** Ortalama çizgisi; verilmezse çizilmez. */
  average?: number | null
  markIndex?: number | null
  peakNote?: string
}) {
  const { ref, active, handlers } = useScrub(points.length)
  const n = points.length
  const max = Math.max(1, ...points.map((p) => p.value), average ?? 0)
  const peak = peakIndex(points)
  const marked = markIndex != null && markIndex >= 0 && markIndex < n ? markIndex : null
  const shown = active ?? marked ?? peak
  const sp = shown >= 0 ? points[shown] : null

  // Noktalar kovaların ortasında durur; böylece parmağın altındaki kova ile nokta örtüşür.
  const xPct = (i: number) => ((i + 0.5) / n) * 100
  const yPct = (v: number) => 100 - (Math.max(0, v) / max) * 92
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xPct(i).toFixed(2)},${yPct(p.value).toFixed(2)}`).join(' ')
  const area = n > 1 ? `${line} L${xPct(n - 1).toFixed(2)},100 L${xPct(0).toFixed(2)},100 Z` : ''
  const avgY = average != null && average > 0 ? yPct(average) : null

  return (
    <div>
      {sp ? (
        <Readout
          label={active == null && marked == null ? `${peakNote} · ${sp.title ?? sp.label}` : (sp.title ?? sp.label)}
          value={format(sp.value)}
        />
      ) : null}
      <div
        ref={ref}
        {...handlers}
        role="img"
        aria-label={points.map((p) => `${p.title ?? p.label}: ${format(p.value)}`).join(', ')}
        className="relative touch-pan-y select-none"
      >
        <div className="relative border-b border-border" style={{ height }}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full text-primary" aria-hidden>
            {area ? <path d={area} fill="currentColor" fillOpacity={0.12} /> : null}
            {n > 1 ? (
              <path
                d={line}
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
          </svg>
          {avgY != null ? (
            <div className="pointer-events-none absolute inset-x-0" style={{ top: `${avgY}%` }}>
              <div className="border-t-[1.5px] border-dashed border-muted-foreground/60" />
            </div>
          ) : null}
          {sp ? (
            <>
              {active != null ? (
                <div
                  className="pointer-events-none absolute inset-y-0 w-px bg-muted-foreground/40"
                  style={{ left: `${xPct(shown)}%` }}
                />
              ) : null}
              <div
                className="pointer-events-none absolute h-[10px] w-[10px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary ring-2 ring-card"
                style={{ left: `${xPct(shown)}%`, top: `${yPct(sp.value)}%` }}
              />
            </>
          ) : null}
        </div>
        <div className="mt-1.5 flex">
          {points.map((p, i) => (
            <span
              key={`${p.label}-${i}`}
              className={cn(
                'min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-[0.62rem] tabular-nums',
                i === shown ? 'font-semibold text-foreground' : 'text-muted-foreground',
              )}
            >
              {axisLabelShown(i, labelEvery, shown) ? p.label : ''}
            </span>
          ))}
        </div>
      </div>
      {avgY != null ? (
        <p className="mt-2 flex items-center gap-1.5 text-[0.72rem] text-muted-foreground">
          <span className="w-4 border-t-[1.5px] border-dashed border-muted-foreground/70" aria-hidden />
          Ortalama
          <span className="font-semibold tabular-nums text-foreground">{format(average!)}</span>
        </p>
      ) : null}
    </div>
  )
}

/* ── Halka (bütünün payları) ────────────────────────────────────────────── */

export type DonutSlice = { key: string; label: string; value: number; valueLabel?: string }

/** En çok `max` dilim; kalanı «Diğer» olarak gri tek dilimde toplanır (renk üretilmez). */
function foldSlices(slices: DonutSlice[], max: number, format?: (n: number) => string): Array<DonutSlice & { color: string }> {
  const usable = slices.filter((s) => Number.isFinite(s.value) && s.value > 0).sort((a, b) => b.value - a.value)
  const head = usable.slice(0, max).map((s, i) => ({ ...s, color: CHART_COLORS[i] ?? CHART_REST }))
  const rest = usable.slice(max)
  if (rest.length === 0) return head
  const value = rest.reduce((t, s) => t + s.value, 0)
  return [...head, { key: '__rest', label: 'Diğer', value, valueLabel: format ? format(value) : undefined, color: CHART_REST }]
}

/**
 * Halka grafik + yanında açıklama. Dilime ya da satıra dokununca ortada o dilim okunur.
 * Açıklamada ad, pay ve tutar her zaman yazılıdır; renk tek başına bilgi taşımaz.
 */
export function Donut({
  slices,
  total,
  totalLabel = 'Toplam',
  format,
  max = 5,
  size = 116,
}: {
  slices: DonutSlice[]
  /** Ortada yazacak toplam (biçimlenmiş). */
  total?: string
  totalLabel?: string
  /** «Diğer» diliminin ve tutarı verilmemiş dilimlerin biçimi. */
  format?: (n: number) => string
  max?: number
  size?: number
}) {
  const [sel, setSel] = useState<string | null>(null)
  const list = foldSlices(slices, max, format)
  const sum = list.reduce((t, s) => t + s.value, 0)
  if (sum <= 0) return null
  const stroke = 15
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const gap = list.length > 1 ? 2 : 0
  const picked = list.find((s) => s.key === sel) ?? null
  const pct = (v: number) => `%${((v / sum) * 100).toLocaleString('tr-TR', { maximumFractionDigits: v / sum < 0.1 ? 1 : 0 })}`
  const amount = (s: DonutSlice) => s.valueLabel ?? (format ? format(s.value) : '')
  const toggle = (key: string) => {
    bossHaptic('selection')
    setSel((prev) => (prev === key ? null : key))
  }
  // Açıklama satırı bağlantı kartının içindeyse dokunuş kartı açmasın.
  const stop = (e: MouseEvent, key: string) => {
    e.preventDefault()
    e.stopPropagation()
    toggle(key)
  }

  let offset = 0
  return (
    <div className="flex items-center gap-4">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
          {list.map((s) => {
            const len = (s.value / sum) * c
            const dash = Math.max(0.5, len - gap)
            const el = (
              <circle
                key={s.key}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth={stroke}
                strokeDasharray={`${dash} ${c - dash}`}
                strokeDashoffset={-offset}
                opacity={picked && picked.key !== s.key ? 0.28 : 1}
                className="transition-opacity duration-150"
                onClick={(e) => stop(e, s.key)}
              />
            )
            offset += len
            return el
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
          <span className="max-w-full truncate text-[0.62rem] font-medium text-muted-foreground">
            {picked ? picked.label : totalLabel}
          </span>
          <span className="max-w-full truncate text-[0.86rem] font-bold leading-tight tabular-nums text-foreground">
            {picked ? pct(picked.value) : (total ?? (format ? format(sum) : ''))}
          </span>
        </div>
      </div>
      <ul className="flex min-w-0 flex-1 flex-col gap-[0.42rem]">
        {list.map((s) => (
          <li key={s.key}>
            <button
              type="button"
              onClick={(e) => stop(e, s.key)}
              aria-pressed={picked?.key === s.key}
              className={cn(
                'flex !min-h-0 w-full items-baseline gap-2 text-left transition-opacity duration-150',
                picked && picked.key !== s.key && 'opacity-45',
              )}
            >
              <span className="h-2 w-2 shrink-0 translate-y-[-1px] rounded-full" style={{ background: s.color }} aria-hidden />
              <span className="min-w-0 truncate text-[0.8rem] font-medium text-foreground">{s.label}</span>
              <span className="shrink-0 text-[0.72rem] tabular-nums text-muted-foreground">{pct(s.value)}</span>
              <span className="ml-auto shrink-0 pl-1 text-right text-[0.8rem] font-semibold tabular-nums text-foreground">
                {amount(s)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ── İlerleme halkası ───────────────────────────────────────────────────── */

/** Hedefe ne kadar yaklaşıldığını gösteren halka; ortasında yüzde yazar. */
export function RingProgress({
  percent,
  size = 68,
  tone = 'primary',
  children,
}: {
  percent: number
  size?: number
  tone?: 'primary' | 'warn' | 'good'
  children?: ReactNode
}) {
  const stroke = 7
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const p = Math.max(0, Math.min(100, percent))
  const color = tone === 'warn' ? 'var(--warning)' : tone === 'good' ? 'var(--success)' : 'var(--primary)'
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        {/* Boş kısım aynı rengin soluk tonu: durum halkanın tamamından okunur. */}
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeOpacity={0.16} strokeWidth={stroke} />
        {p > 0 ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${(p / 100) * c} ${c}`}
          />
        ) : null}
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-[0.86rem] font-bold tabular-nums text-foreground">
        {children ?? `%${Math.round(percent)}`}
      </div>
    </div>
  )
}

/* ── Bölümlü çubuk ──────────────────────────────────────────────────────── */

export type SegmentPart = { key: string; label: string; value: number; valueLabel: string; color?: string }

/**
 * Tek bütünün parçaları, yan yana. `tall` verilirse parçanın payı içine yazılır (sığıyorsa).
 * Altındaki açıklama her parçanın adını ve tutarını verir.
 */
export function SegmentBar({
  parts,
  tall,
  legend = true,
  className,
}: {
  parts: SegmentPart[]
  tall?: boolean
  legend?: boolean
  className?: string
}) {
  const list = parts
    .map((p, i) => ({ ...p, color: p.color ?? CHART_COLORS[i] ?? CHART_REST }))
    .filter((p) => Number.isFinite(p.value) && p.value > 0)
  const sum = list.reduce((t, p) => t + p.value, 0)
  if (sum <= 0) return null
  const share = (v: number) => (v / sum) * 100
  const pctLabel = (v: number) => `%${share(v).toLocaleString('tr-TR', { maximumFractionDigits: 0 })}`
  return (
    <div className={className}>
      <div
        className={cn('flex gap-[2px]', tall ? 'h-7' : 'h-2')}
        role="img"
        aria-label={list.map((p) => `${p.label}: ${p.valueLabel} (${pctLabel(p.value)})`).join(', ')}
      >
        {list.map((p) => (
          <div
            key={p.key}
            className={cn('flex min-w-[3px] items-center', tall ? 'rounded-[4px] px-1.5' : 'rounded-full')}
            style={{ width: `${share(p.value)}%`, background: p.color } as CSSProperties}
          >
            {tall && share(p.value) >= 14 ? (
              <span
                className={cn('text-[0.7rem] font-bold tabular-nums', p.color === CHART_COLORS[3] ? 'text-[#0b0b0b]' : 'text-white')}
              >
                {pctLabel(p.value)}
              </span>
            ) : null}
          </div>
        ))}
      </div>
      {legend ? (
        <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5">
          {list.map((p) => (
            <li key={p.key} className="flex min-w-0 items-baseline gap-1.5 text-[0.76rem]">
              <span className="h-2 w-2 shrink-0 translate-y-[-1px] rounded-full" style={{ background: p.color }} aria-hidden />
              <span className="truncate text-muted-foreground">{p.label}</span>
              <span className="shrink-0 font-semibold tabular-nums text-foreground">{p.valueLabel}</span>
              {tall && share(p.value) < 14 ? (
                <span className="shrink-0 tabular-nums text-muted-foreground">{pctLabel(p.value)}</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
