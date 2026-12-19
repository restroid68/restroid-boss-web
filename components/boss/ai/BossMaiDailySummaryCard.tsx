'use client'

import { useCallback } from 'react'
import { ChevronRight } from 'lucide-react'
import { Card, Delta, Pill } from '@/components/boss/ui'
import { OZET_CACHE_KEY } from '@/components/boss/ana/ozet'
import { useBossLoad } from '@/hooks/use-boss-load'
import { ANA_KPIS } from '@/lib/boss-mock'
import { emptyAnaDayDigest } from '@/lib/boss-day-digest'
import { emptyOwnerBrief, loadAnaDashboard, type AnaDashboardData } from '@/lib/boss-p0-data'
import { bossTodayYmd } from '@/lib/boss-wall-clock'

const EMPTY: AnaDashboardData = {
  restaurantName: '',
  dayDigest: emptyAnaDayDigest(),
  ownerBrief: emptyOwnerBrief(),
  kpis: ANA_KPIS.map((k) => ({ ...k, value: '—' })),
  revenueTrend: [],
  channelShares: [],
  platforms: [],
  finance: [],
  staff: {
    onDuty: 0,
    total: 0,
    dutyLabel: 'aktif kadro',
    topPerformer: null,
    topPerformerSales: null,
    initials: [],
  },
  channels: [],
  alerts: [],
  opsAlerts: [],
  operasyonBadges: {},
  source: 'mock',
}

/** Bugünün tek satırlık özeti — Özet ekranıyla aynı cihaz kaydını kullanır, dokununca Özet açılır. */
export function BossMaiDailySummaryCard() {
  const todayKey = bossTodayYmd()
  const load = useCallback(() => loadAnaDashboard(todayKey), [todayKey])
  const { data, loading } = useBossLoad(load, EMPTY, {
    cacheKey: OZET_CACHE_KEY(todayKey),
    ttlMs: 45_000,
  })

  if (loading && data.source === 'mock') {
    return <div className="boss-skeleton mx-4 h-[4.6rem] rounded-2xl" />
  }

  const d = data.dayDigest
  const live = d.liveOrders ?? 0
  const alert = data.opsAlerts[0] ?? null

  return (
    <Card href="/boss-m/ana" className="mx-4" aria-label="Bugünün özeti">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[0.76rem] text-muted-foreground">Bugün net satış</p>
          <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-[1.45rem] font-bold leading-none tracking-tight tabular-nums text-foreground">
              {d.netLabel}
            </span>
            <Delta pct={d.deltaPct} base="düne göre" />
          </div>
        </div>
        {live > 0 ? <Pill tone="primary">{live} açık sipariş</Pill> : null}
        <ChevronRight size={17} className="-mr-1 shrink-0 text-muted-foreground/60" />
      </div>
      {alert ? (
        <p className="mt-2.5 truncate border-t border-border/70 pt-2.5 text-[0.8rem] font-medium text-danger">
          {alert.title}
        </p>
      ) : null}
    </Card>
  )
}
