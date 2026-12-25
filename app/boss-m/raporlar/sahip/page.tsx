'use client'

import { useCallback, useRef, useState } from 'react'
import { BarChart2, ChevronLeft, ChevronRight, Clock, Package, Scale, ShoppingBag, Users } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMShareButton } from '@/components/boss/rapor/BossMShareButton'
import {
  Bone,
  Card,
  CardHead,
  ListGroup,
  ListRow,
  Pill,
  SectionTitle,
  TONE_TEXT,
  type BossTone,
} from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import {
  SAHIP_MAX_MONTHS,
  SAHIP_MONTH_STEP,
  loadSahipPage,
  type SahipMonth,
  type SahipPageData,
} from '@/lib/boss-page-data'
import { CHART_COLORS, CHART_REST, SegmentBar, TrendChart } from '@/components/boss/charts'
import { liraTR } from '@/lib/boss-money'
import { shareBossText, type BossShareOutcome } from '@/lib/boss-share'
import { cn } from '@/lib/utils'

function Stat({
  label,
  value,
  sub,
  tone = 'neutral',
}: {
  label: string
  value: string
  sub?: string
  tone?: BossTone
}) {
  return (
    <Card>
      <p className="truncate text-[0.8rem] font-medium text-muted-foreground">{label}</p>
      <p className={cn('mt-1 truncate text-right text-[1.3rem] font-bold tracking-tight tabular-nums', TONE_TEXT[tone])}>
        {value}
      </p>
      {sub ? <p className="mt-0.5 truncate text-right text-[0.74rem] text-muted-foreground">{sub}</p> : null}
    </Card>
  )
}

/** «Aralık 2026» → «Ara» */
const shortMonth = (label: string) => label.trim().slice(0, 3)

/** Aylık çubuklar: eksi değer (zarar) taban çizgisinin altına, kırmızı çizilir. */
function MonthBars({
  points,
  highlight,
  height = 96,
}: {
  points: Array<{ key: string; label: string; value: number }>
  highlight: string
  height?: number
}) {
  const maxPos = Math.max(0, ...points.map((p) => p.value))
  const maxNeg = Math.max(0, ...points.map((p) => -p.value))
  const span = maxPos + maxNeg || 1
  const negPct = (maxNeg / span) * 100
  const posPct = 100 - negPct
  return (
    <div>
      <div className="flex gap-[3px]" style={{ height }}>
        {points.map((p) => {
          const on = p.key === highlight
          const size = Math.max(2, (Math.abs(p.value) / span) * 100)
          return (
            <div key={p.key} className="relative h-full min-w-0 flex-1">
              {p.value < 0 ? (
                <div
                  className={cn('absolute inset-x-0 rounded-b-[0.28rem]', on ? 'bg-danger' : 'bg-danger/35')}
                  style={{ top: `${posPct}%`, height: `${size}%` }}
                />
              ) : (
                <div
                  className={cn(
                    'absolute inset-x-0 rounded-t-[0.28rem]',
                    p.value === 0 ? 'bg-surface-2' : on ? 'bg-primary' : 'bg-primary/25',
                  )}
                  style={{ bottom: `${negPct}%`, height: `${p.value === 0 ? 2 : size}%` }}
                />
              )}
            </div>
          )
        })}
      </div>
      <div className="mt-1.5 flex gap-[3px]">
        {points.map((p) => (
          <span
            key={p.key}
            className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-[0.6rem] text-muted-foreground"
          >
            {p.label}
          </span>
        ))}
      </div>
    </div>
  )
}

const EMPTY: SahipPageData = { months: [], span: SAHIP_MONTH_STEP, hasOlder: false, incomplete: false, source: 'mock' }

function fmtPct(n: number): string {
  return new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.abs(n))
}

function monthShareText(m: SahipMonth, delta: string | null): string {
  const lines = [
    `Aylık rapor · ${m.month}`,
    `Ciro: ${m.ciro}${delta ? ` (geçen aya göre ${delta})` : ''}`,
    `Maliyet: ${m.maliyet}${m.ciroValue > 0 && m.maliyetValue > 0 ? ` (cironun %${fmtPct((m.maliyetValue / m.ciroValue) * 100)} kadarı)` : ''}`,
    `Tahmini kâr: ${m.karProxy}`,
    `Personel gideri: ${m.personelGider}`,
    `Kapanan vardiya: ${m.closedShifts}`,
    m.shortageValue > 0.009 ? `Kasa açığı: ${m.kasaShortage}` : '',
    m.surplusValue > 0.009 ? `Kasa fazlası: ${m.kasaSurplus}` : '',
  ]
  return lines.filter(Boolean).join('\n').replace(/\u00A0/g, ' ')
}

export default function BossMSahipRaporPage() {
  // Önce son 4 ay; daha eskisi yalnız kullanıcı isteyince çekilir (en çok 12 ay).
  const [span, setSpan] = useState(SAHIP_MONTH_STEP)
  const loader = useCallback(() => loadSahipPage(span), [span])
  const {
    data: fresh,
    loading,
    reload,
  } = useBossLoad(loader, EMPTY, { cacheKey: `page:sahip-aylik:${span}` })

  // Daha eski aylar yüklenirken ekrandaki aylar yerinde kalır.
  const kept = useRef<SahipPageData | null>(null)
  if (fresh.months.length) kept.current = fresh
  const page = fresh.months.length ? fresh : (kept.current ?? fresh)
  const loadingOlder = loading && span > page.span

  const months = page.months
  const [monthIdx, setMonthIdx] = useState(0)
  const idx = Math.min(monthIdx, Math.max(0, months.length - 1))
  const data = months.length ? months[idx] : null
  const atOldest = idx >= months.length - 1
  const canLoadOlder = page.hasOlder && span < SAHIP_MAX_MONTHS && !loadingOlder

  function loadOlder(advance: boolean) {
    setSpan((v) => Math.min(SAHIP_MAX_MONTHS, v + SAHIP_MONTH_STEP))
    // Yeni aylar gelince bir önceki aya geçilir (o zamana dek son ay ekranda kalır).
    if (advance) setMonthIdx(idx + 1)
  }

  // Eğilim: en eski solda, en yeni sağda
  const chrono = [...months].reverse()
  const karPoints = chrono.map((r) => ({ key: r.ym, label: shortMonth(r.month), value: r.karValue }))
  const ciroTrend = chrono.map((r) => ({ label: shortMonth(r.month), value: r.ciroValue, title: r.month }))

  // Ciro nereye gitti: yalnız rakamlar tutarlıysa (kâr eksi değil, parçalar ciroyu aşmıyor) çizilir.
  const split =
    data && data.ciroValue > 0 && data.karValue >= 0 && data.maliyetValue >= 0 && data.maliyetValue + data.karValue <= data.ciroValue + 0.5
      ? [
          { key: 'maliyet', label: 'Maliyet', value: data.maliyetValue, valueLabel: data.maliyet, color: CHART_COLORS[1] },
          {
            key: 'gider',
            label: 'Diğer giderler',
            value: Math.max(0, data.ciroValue - data.maliyetValue - data.karValue),
            valueLabel: liraTR(Math.max(0, data.ciroValue - data.maliyetValue - data.karValue)),
            color: CHART_REST,
          },
          { key: 'kar', label: 'Tahmini kâr', value: data.karValue, valueLabel: data.karProxy, color: CHART_COLORS[2] },
        ]
      : null

  const delta =
    data && data.ciroDeltaPct != null ? `${data.ciroDeltaPct >= 0 ? '+' : '-'}%${fmtPct(data.ciroDeltaPct)}` : null
  const deltaTone: BossTone =
    data?.ciroDeltaPct == null || Math.abs(data.ciroDeltaPct) < 0.05 ? 'neutral' : data.ciroDeltaPct > 0 ? 'good' : 'bad'
  const karTone: BossTone = !data || Math.abs(data.karValue) < 0.5 ? 'neutral' : data.karValue > 0 ? 'good' : 'bad'

  async function shareMonth(): Promise<BossShareOutcome> {
    if (!data) return 'failed'
    return shareBossText(`Aylık rapor · ${data.month}`, monthShareText(data, delta))
  }

  return (
    <main className="flex flex-col gap-3 pb-8">
      <BossMPageHeader
        title="Aylık rapor"
        subtitle="Ciro, maliyet ve tahmini kâr"
        showBack
        trailing={<BossMShareButton onShare={shareMonth} disabled={!data} />}
      />

      {loading && !data ? (
        <div className="flex flex-col gap-2.5 px-4">
          <Bone className="h-11 !rounded-full" />
          <Bone className="h-32 !rounded-2xl" />
          <div className="grid grid-cols-2 gap-2.5">
            <Bone className="h-24 !rounded-2xl" />
            <Bone className="h-24 !rounded-2xl" />
          </div>
        </div>
      ) : !data ? (
        <BossMEmptyState icon={BarChart2} title="Rapor verisi yok" description="Bu dönem için aylık rapor alınamadı." />
      ) : (
        <>
          {/* Ay seçici */}
          <div className="flex items-center gap-2 px-4">
            <button
              type="button"
              aria-label={atOldest && canLoadOlder ? 'Daha eski ayları yükle' : 'Önceki ay'}
              onClick={() => {
                if (!atOldest) setMonthIdx(idx + 1)
                else if (canLoadOlder) loadOlder(true)
              }}
              disabled={atOldest && !canLoadOlder}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-card text-foreground shadow-[var(--boss-shadow-card)] active:bg-surface-2 disabled:opacity-35"
            >
              <ChevronLeft size={20} className={loadingOlder && atOldest ? 'animate-pulse' : undefined} />
            </button>
            <p className="flex-1 text-center text-[1.05rem] font-semibold text-foreground">{data.month}</p>
            <button
              type="button"
              aria-label="Sonraki ay"
              onClick={() => setMonthIdx(Math.max(idx - 1, 0))}
              disabled={idx <= 0}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-card text-foreground shadow-[var(--boss-shadow-card)] active:bg-surface-2 disabled:opacity-35"
            >
              <ChevronRight size={20} />
            </button>
          </div>

          {page.incomplete ? (
            <div role="alert" className="mx-4 flex items-center gap-3 rounded-2xl bg-warning/10 px-4 py-3">
              <p className="min-w-0 flex-1 text-[0.82rem] font-medium text-warning">
                Bazı ayların verisi alınamadı; liste eksik olabilir.
              </p>
              <button
                type="button"
                onClick={() => void reload()}
                className="h-9 !min-h-9 shrink-0 rounded-full bg-card px-3.5 text-[0.8rem] font-semibold text-foreground active:bg-surface-2"
              >
                Tekrar dene
              </button>
            </div>
          ) : null}

          <div className="px-4">
            <Card href="/boss-m/raporlar/goruntule?alan=orders&rapor=summary">
              <div className="flex items-center justify-between">
                <p className="text-[0.8rem] font-medium text-muted-foreground">Aylık ciro</p>
                <ChevronRight size={17} className="-mr-1 text-muted-foreground/70" />
              </div>
              <p className="mt-1 text-right text-[2.2rem] font-bold leading-tight tracking-tight tabular-nums text-foreground">
                {data.ciro}
              </p>
              {delta ? (
                <p className="mt-1.5 flex items-center justify-end gap-1.5 text-[0.78rem] text-muted-foreground">
                  <Pill tone={deltaTone}>{delta}</Pill>
                  geçen aya göre
                </p>
              ) : null}
            </Card>
          </div>

          {split ? (
            <div className="px-4">
              <Card>
                <CardHead title="Ciro nereye gitti" hint="Cironun maliyet, gider ve kâra dağılımı" />
                <SegmentBar parts={split} tall />
              </Card>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2.5 px-4">
            <Stat
              label="Maliyet"
              value={data.maliyet}
              sub={
                data.ciroValue > 0 && data.maliyetValue > 0
                  ? `Cironun %${fmtPct((data.maliyetValue / data.ciroValue) * 100)} kadarı`
                  : undefined
              }
            />
            <Stat label="Tahmini kâr" value={data.karProxy} tone={karTone} sub={data.karValue < -0.5 ? 'Zarar' : undefined} />
            <Stat label="Personel gideri" value={data.personelGider} sub="Maaş ve prim" />
            <Stat label="Kapanan vardiya" value={String(data.closedShifts)} sub="Nakit teslimi" />
            <Stat label="Kasa açığı" value={data.kasaShortage} tone={data.shortageValue > 0.009 ? 'bad' : 'neutral'} />
            <Stat label="Kasa fazlası" value={data.kasaSurplus} tone={data.surplusValue > 0.009 ? 'warn' : 'neutral'} />
          </div>

          {/* Eğilim — yalnızca birden çok gerçek dönem varsa */}
          {months.length > 1 ? (
            <div className="flex flex-col gap-2.5 px-4">
              <Card>
                <CardHead title="Ciro" hint={`Son ${months.length} ay`} />
                <TrendChart
                  points={ciroTrend}
                  format={liraTR}
                  height={110}
                  markIndex={chrono.findIndex((r) => r.ym === data.ym)}
                  average={ciroTrend.reduce((t, p) => t + p.value, 0) / ciroTrend.length}
                />
              </Card>
              <Card>
                <CardHead title="Tahmini kâr" hint={`Son ${months.length} ay`} />
                <MonthBars points={karPoints} highlight={data.ym} />
              </Card>
            </div>
          ) : null}

          {page.hasOlder && span < SAHIP_MAX_MONTHS ? (
            <button
              type="button"
              disabled={loadingOlder}
              onClick={() => loadOlder(false)}
              className="mx-4 flex h-12 items-center justify-center rounded-2xl bg-card text-[0.9rem] font-semibold text-primary active:bg-surface-2 disabled:opacity-50"
            >
              {loadingOlder ? 'Yükleniyor…' : 'Daha eski ayları göster'}
            </button>
          ) : null}

          <section className="flex flex-col pt-1">
            <SectionTitle>Ayrıntılı raporlar</SectionTitle>
            <ListGroup className="mx-4">
              <ListRow icon={ShoppingBag} title="Satış özeti" subtitle="Kanal dağılımı, adisyon ortalaması, indirim ve ikram" href="/boss-m/raporlar/goruntule?alan=orders&rapor=summary" />
              <ListRow icon={BarChart2} iconTone="good" title="Gelir ve gider" subtitle="Gelir ve gider kalemleri, dönem kârı" href="/boss-m/raporlar/goruntule?alan=accounting&rapor=income_expense" />
              <ListRow icon={Package} title="Ürün raporu" subtitle="Kategoriye göre ürün satışları" href="/boss-m/raporlar/goruntule?alan=orders&rapor=product" />
              <ListRow icon={Users} title="Personel raporu" subtitle="Satış, ikram ve indirim karşılaştırması" href="/boss-m/raporlar/goruntule?alan=orders&rapor=personnel" />
              <ListRow icon={Scale} iconTone="warn" title="Nakit vardiyalar" subtitle="Kasa açığı, fazlası ve teslim listesi" href="/boss-m/raporlar/vardiya" />
              <ListRow icon={Clock} iconTone="info" title="Puantaj" subtitle="Personelin giriş çıkış saatleri" href="/boss-m/personel/puantaj" />
            </ListGroup>
          </section>
        </>
      )}
    </main>
  )
}
