'use client'

import { useCallback, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import {
  Ban,
  CheckCircle2,
  Clock3,
  Gift,
  LayoutDashboard,
  Percent,
  Sparkles,
  Sunrise,
  Trash2,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMSkeletonPage } from '@/components/boss/BossMSkeleton'
import { TanimButton, TanimError } from '@/components/boss/BossMTanimParts'
import { Card, Delta, ListGroup, ListRow, Pill, SectionTitle, TONE_SOFT, type BossTone } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { setBossSelectedDay } from '@/hooks/use-boss-selected-day'
import { bossFetch } from '@/lib/boss-api'
import { liraTR } from '@/lib/boss-money'
import { invalidateBossCache } from '@/lib/boss-page-cache'
import {
  fetchMorningBrief,
  MORNING_BRIEF_CACHE_KEY,
  type MorningBrief,
  type MorningBriefAnomaly,
  type MorningBriefResult,
} from '@/lib/boss-sabah'
import { cn } from '@/lib/utils'

const LOADING: MorningBriefResult = { state: 'none' }

const ANOMALY_ICON: Record<MorningBriefAnomaly['kind'], LucideIcon> = {
  cancel: Ban,
  discount: Percent,
  missing_clock_out: Clock3,
}

function money(n: number): string {
  return liraTR(n, n % 1 === 0 ? 0 : 2)
}

function AnomalyCard({ anomaly }: { anomaly: MorningBriefAnomaly }) {
  const tone: BossTone = anomaly.severity === 'high' ? 'bad' : 'warn'
  const Icon = ANOMALY_ICON[anomaly.kind] ?? TriangleAlert
  return (
    <Card>
      <div className="flex items-start gap-3">
        <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', TONE_SOFT[tone])}>
          <Icon size={19} strokeWidth={2.2} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[0.98rem] font-semibold text-foreground">{anomaly.title}</p>
            <Pill tone={tone}>{anomaly.severity === 'high' ? 'Önemli' : 'Uyarı'}</Pill>
          </div>
          <ul className="mt-1.5 flex flex-col gap-1">
            {(anomaly.lines.length ? anomaly.lines : [anomaly.summary]).map((line) => (
              <li key={line} className="text-[0.88rem] leading-snug text-ink-soft">
                {line}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  )
}

function BriefBody({ brief, onOpenDay }: { brief: MorningBrief; onOpenDay: () => void }) {
  const lossRows: Array<[string, LucideIcon, number, string]> = [
    ['İptal', Ban, brief.losses.cancel.amount, brief.losses.cancel.count ? `${brief.losses.cancel.count} adet` : ''],
    [
      'İkram',
      Gift,
      brief.losses.complimentary.amount,
      brief.losses.complimentary.count ? `${brief.losses.complimentary.count} adet` : '',
    ],
    ['Zayi', Trash2, brief.losses.waste.amount, brief.losses.waste.count ? `${brief.losses.waste.count} adet` : ''],
    ['İndirim', Percent, brief.discount.amount, brief.discount.orderCount ? `${brief.discount.orderCount} adisyon` : ''],
  ]
  const shownLoss = lossRows.filter(([, , amount]) => amount > 0)

  return (
    <>
      <div className="px-4">
        <Card>
          <p className="text-[0.8rem] font-medium text-muted-foreground">{brief.dayLabel}</p>
          <p className="mt-1 text-[0.82rem] text-muted-foreground">Net satış</p>
          <p className="text-[2.1rem] font-bold leading-tight tabular-nums text-foreground">{money(brief.netSales)}</p>
          <Delta pct={brief.changePct} base="geçen haftanın aynı gününe göre" className="mt-1.5" />
          {brief.guestCount > 0 ? (
            <div className="mt-3.5 grid grid-cols-2 gap-3 border-t border-border pt-3.5">
              <div>
                <p className="text-[0.76rem] text-muted-foreground">Misafir</p>
                <p className="text-[1.15rem] font-semibold tabular-nums text-foreground">{brief.guestCount}</p>
              </div>
              {brief.perGuest != null ? (
                <div>
                  <p className="text-[0.76rem] text-muted-foreground">Kişi başı</p>
                  <p className="text-[1.15rem] font-semibold tabular-nums text-foreground">{money(brief.perGuest)}</p>
                </div>
              ) : null}
            </div>
          ) : null}
        </Card>
      </div>

      {brief.aiNote ? (
        <div className="px-4">
          <Card>
            <div className="flex items-center gap-2 text-primary">
              <Sparkles size={16} strokeWidth={2.4} />
              <p className="text-[0.8rem] font-semibold">Boss AI yorumu</p>
            </div>
            <p className="mt-2 text-[0.94rem] leading-relaxed text-foreground">{brief.aiNote}</p>
          </Card>
        </div>
      ) : null}

      <section>
        <SectionTitle>Dikkat</SectionTitle>
        <div className="flex flex-col gap-3 px-4">
          {brief.anomalies.length > 0 ? (
            brief.anomalies.map((a) => <AnomalyCard key={a.kind} anomaly={a} />)
          ) : (
            <ListGroup>
              <ListRow
                icon={CheckCircle2}
                iconTone="good"
                title="Olağan dışı bir durum yok"
                subtitle="İptal, indirim ve personel çıkışları olağan düzeyde"
                className="[&_span.truncate]:whitespace-normal"
              />
            </ListGroup>
          )}
        </div>
      </section>

      {shownLoss.length > 0 ? (
        <section>
          <SectionTitle>Kayıp ve indirim</SectionTitle>
          <ListGroup className="mx-4">
            {shownLoss.map(([label, icon, amount, sub]) => (
              <ListRow key={label} icon={icon} iconTone="neutral" title={label} subtitle={sub || undefined} value={money(amount)} />
            ))}
          </ListGroup>
        </section>
      ) : null}

      {brief.topProducts.length > 0 ? (
        <section>
          <SectionTitle>En çok satanlar</SectionTitle>
          <ListGroup className="mx-4">
            {brief.topProducts.map((p, i) => (
              <ListRow
                key={`${p.name}-${i}`}
                leading={
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-surface-2 text-[0.85rem] font-semibold tabular-nums text-ink-soft">
                    {i + 1}
                  </span>
                }
                title={p.name}
                subtitle={`${Math.round(p.qty).toLocaleString('tr-TR')} adet`}
                value={money(p.amount)}
              />
            ))}
          </ListGroup>
        </section>
      ) : null}

      <div className="flex flex-col gap-2.5 px-4">
        <TanimButton onClick={onOpenDay}>
          <span className="inline-flex items-center gap-2">
            <LayoutDashboard size={17} /> Günün tamamını aç
          </span>
        </TanimButton>
      </div>
    </>
  )
}

/** Sabah özeti ekranı. `day` verilmezse en son özet gösterilir. */
export function MorningBriefView({ day }: { day?: string }) {
  const router = useRouter()
  const load = useCallback(() => fetchMorningBrief(day), [day])
  const { data, loading, reloadSoft } = useBossLoad(load, LOADING, {
    cacheKey: MORNING_BRIEF_CACHE_KEY(day ?? ''),
    ttlMs: 10 * 60_000,
  })

  const notificationId = data.state === 'ok' ? data.brief.notificationId : ''
  // Ekran açıldıysa özet okunmuştur — Hareketler'deki okunmadı işareti kalksın.
  useEffect(() => {
    if (!notificationId) return
    void bossFetch(`/api/boss/notifications/${encodeURIComponent(notificationId)}/read`, { method: 'POST' }).then(
      (res) => {
        if (!res.ok) return
        invalidateBossCache('api:boss-notifications:')
        invalidateBossCache('page:denetim')
      },
    )
  }, [notificationId])

  const openDay = (ymd: string) => {
    setBossSelectedDay(ymd)
    router.push('/boss-m/ana')
  }

  if (loading) return <BossMSkeletonPage />
  if (data.state === 'error') {
    return <TanimError message={data.message} onRetry={() => void reloadSoft()} className="mx-4" />
  }
  if (data.state === 'none') {
    return (
      <BossMEmptyState
        icon={Sunrise}
        title={day ? 'Bu gün için sabah özeti yok' : 'Henüz sabah özeti yok'}
        description={
          day
            ? 'O gün satış ve dikkat isteyen bir durum olmadıysa özet hazırlanmaz.'
            : 'Özet her sabah, bir önceki günün satışları kapandıktan sonra hazırlanır.'
        }
        action={
          day ? (
            <TanimButton tone="ghost" onClick={() => openDay(day)}>
              Günün özetini aç
            </TanimButton>
          ) : undefined
        }
      />
    )
  }
  return <BriefBody brief={data.brief} onOpenDay={() => openDay(data.brief.dayKey)} />
}
