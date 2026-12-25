'use client'

import { useCallback } from 'react'
import { BarChart3, CalendarRange } from 'lucide-react'
import { HiddenSalesBadge, useHiddenSalesActive } from '@/components/boss/ana/HiddenSalesPress'
import { DayStepper } from '@/components/boss/ana/ozet'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMSkeletonCard } from '@/components/boss/BossMSkeleton'
import { ColumnChart, TrendChart } from '@/components/boss/charts'
import { Card, CardHead, Delta, ListGroup, ListRow, UpdatedAt } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { liraTR } from '@/lib/boss-money'
import { emptyAnaPeriod, loadAnaPeriod, type AnaPeriodData } from '@/lib/boss-ozet-data'
import { bossReportHref } from '@/lib/boss-reports'
import { formatBossDayLong, parseBossYmd } from '@/lib/boss-wall-clock'

const MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']

function shortDay(ymd: string): string {
  const p = parseBossYmd(ymd)
  return p ? `${p.day} ${MONTHS_SHORT[p.month - 1] ?? ''}`.trim() : ymd
}

const WEEKDAYS = [
  { short: 'Pzt', long: 'Pazartesi' },
  { short: 'Sal', long: 'Salı' },
  { short: 'Çar', long: 'Çarşamba' },
  { short: 'Per', long: 'Perşembe' },
  { short: 'Cum', long: 'Cuma' },
  { short: 'Cmt', long: 'Cumartesi' },
  { short: 'Paz', long: 'Pazar' },
]

/** Haftanın günlerine göre günlük ortalama (satışsız günler de ortalamaya girer). */
function weekdayAverages(points: Array<{ ymd: string; value: number }>) {
  const sum = Array<number>(7).fill(0)
  const count = Array<number>(7).fill(0)
  for (const p of points) {
    const d = parseBossYmd(p.ymd)
    if (!d) continue
    const idx = (new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay() + 6) % 7
    sum[idx] += p.value
    count[idx] += 1
  }
  return WEEKDAYS.map((w, i) => ({
    label: w.short,
    title: `${w.long} ortalaması`,
    value: count[i] > 0 ? sum[i] / count[i] : 0,
  }))
}

/** Seçili günle biten 7 ya da 30 günlük dönem: toplam, günlük ortalama, önceki eş dönem kıyası, günlük çubuklar. */
export function AnaPeriodView({ day, days }: { day: string; days: 7 | 30 }) {
  const load = useCallback(() => loadAnaPeriod(day, days), [day, days])
  const fallback: AnaPeriodData = emptyAnaPeriod(days, day)
  const { data, loading, updatedAt, refreshing } = useBossLoad(load, fallback, {
    cacheKey: `page:ana:donem:${days}:${day}`,
    ttlMs: 45_000,
  })

  const range = `${shortDay(data.fromDay)} – ${shortDay(data.toDay)}`
  const base = days === 7 ? 'önceki 7 güne göre' : 'önceki 30 güne göre'
  const hasSales = data.total > 0.0005
  const hiddenActive = useHiddenSalesActive()

  return (
    <>
      <div className="flex items-center justify-between gap-3 px-4">
        <DayStepper />
        <UpdatedAt at={updatedAt} refreshing={refreshing} />
      </div>

      {loading ? (
        <>
          <BossMSkeletonCard />
          <BossMSkeletonCard />
        </>
      ) : (
        <>
          <div className="boss-hero mx-4 rounded-[1.5rem] p-5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[0.8rem] font-medium text-white/80">Net satış · {days === 7 ? 'son 7 gün' : 'son 30 gün'}</span>
              <span className="text-[0.76rem] font-medium text-white/80">{range}</span>
            </div>
            {hiddenActive ? (
              <div className="mt-1.5">
                <HiddenSalesBadge />
              </div>
            ) : null}
            <p className="mt-1.5 text-right text-[2.5rem] font-bold leading-none tracking-tight tabular-nums">
              {liraTR(data.total)}
            </p>
            <div className="mt-2.5 min-h-[1.4rem] text-right">
              {data.deltaPct != null ? (
                <Delta pct={data.deltaPct} base={base} onDark />
              ) : (
                <span className="text-[0.76rem] text-white/70">
                  {hasSales ? 'Önceki dönemle karşılaştırma yok' : 'Bu dönemde satış kaydı yok'}
                </span>
              )}
            </div>
            <div className="mt-4 flex flex-col gap-2 border-t border-white/18 pt-3.5">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-[0.8rem] text-white/80">Günlük ortalama</p>
                <p className="text-right text-[1.05rem] font-semibold tabular-nums">{liraTR(data.dailyAvg)}</p>
              </div>
              {data.prevTotal != null ? (
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-[0.8rem] text-white/80">Önceki {days} gün</p>
                  <p className="text-right text-[1.05rem] font-semibold tabular-nums">{liraTR(data.prevTotal)}</p>
                </div>
              ) : null}
              {data.best ? (
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 truncate text-[0.8rem] text-white/80">En iyi gün · {formatBossDayLong(data.best.ymd)}</p>
                  <p className="shrink-0 text-right text-[1.05rem] font-semibold tabular-nums">{liraTR(data.best.value)}</p>
                </div>
              ) : null}
            </div>
            <p className="mt-3 text-[0.7rem] text-white/70">
              Kapanan hesaplar. Açık hesaplar dahil değildir; {data.activeDays} günde satış var.
            </p>
          </div>

          {hasSales && data.points.length > 0 ? (
            <Card className="mx-4">
              <CardHead title="Günlük net satış" hint={range} />
              <TrendChart
                points={data.points.map((p) => ({ label: p.label, value: p.value, title: formatBossDayLong(p.ymd) }))}
                format={liraTR}
                height={days === 7 ? 120 : 132}
                labelEvery={days === 7 ? 1 : 5}
                average={data.dailyAvg}
                peakNote="En iyi gün"
              />
            </Card>
          ) : (
            <BossMEmptyState
              icon={CalendarRange}
              title="Bu dönemde satış yok"
              description="Başka bir bitiş günü seçin ya da Gün görünümüne dönün."
            />
          )}

          {hasSales && days === 30 && data.points.length >= 14 ? (
            <Card className="mx-4">
              <CardHead title="Haftanın günleri" hint="Günlük ortalama net satış" />
              <ColumnChart points={weekdayAverages(data.points)} format={liraTR} height={96} peakNote="En güçlü gün" />
            </Card>
          ) : null}

          <ListGroup className="mx-4">
            <ListRow
              icon={BarChart3}
              title="Günlük satış raporu"
              subtitle="Gün gün ciro, indirim, iptal, ikram ve zayi"
              href={bossReportHref('orders', 'daily')}
            />
          </ListGroup>
        </>
      )}
    </>
  )
}
