'use client'

import { Suspense, useCallback, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { BarChart3, Inbox } from 'lucide-react'
import { DayStepper, OZET_CACHE_KEY, shareRowSlices, toneOf, type OzetDetailKind } from '@/components/boss/ana/ozet'
import { ColumnChart, Donut } from '@/components/boss/charts'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMSkeletonCard, BossMSkeletonList } from '@/components/boss/BossMSkeleton'
import {
  BarList,
  Card,
  CardHead,
  Delta,
  ListGroup,
  ListRow,
  SectionTitle,
  Segmented,
  TONE_TEXT,
  UpdatedAt,
} from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { useBossSelectedDay } from '@/hooks/use-boss-selected-day'
import { liraTR } from '@/lib/boss-money'
import { emptyAnaDayDigest, type AnaLossKind } from '@/lib/boss-day-digest'
import { emptyOwnerBrief, loadAnaDashboard, type AnaDashboardData } from '@/lib/boss-p0-data'
import { bossReportHref } from '@/lib/boss-reports'
import { cn } from '@/lib/utils'

const FALLBACK: AnaDashboardData = {
  restaurantName: '',
  dayDigest: emptyAnaDayDigest(),
  ownerBrief: emptyOwnerBrief(),
  revenueTrend: [],
  channelShares: [],
  platforms: [],
  finance: [],
  staff: { onDuty: 0, total: 0, dutyLabel: '', topPerformer: null, topPerformerSales: null, initials: [] },
  channels: [],
  alerts: [],
  opsAlerts: [],
  operasyonBadges: {},
  source: 'mock',
}

const TITLE: Record<OzetDetailKind, string> = {
  satis: 'Satış',
  kayip: 'Kayıplar',
  odeme: 'Ödemeler',
  urun: 'En çok satanlar',
  kanal: 'Satış kanalları',
  personel: 'Personel satışları',
  gider: 'Giderler',
}

const KINDS = Object.keys(TITLE) as OzetDetailKind[]

function ReportLink({ area, report, label }: { area: 'orders' | 'accounting' | 'stock'; report: string; label: string }) {
  return (
    <ListGroup className="mx-4">
      <ListRow icon={BarChart3} title={label} subtitle="Tarih aralığı, arama ve sıralama ile" href={bossReportHref(area, report)} />
    </ListGroup>
  )
}

function Empty({ text }: { text: string }) {
  return <BossMEmptyState icon={Inbox} title="Kayıt yok" description={text} />
}

function Detail() {
  const params = useSearchParams()
  const router = useRouter()
  const raw = params.get('k') ?? 'satis'
  const kind: OzetDetailKind = (KINDS as string[]).includes(raw) ? (raw as OzetDetailKind) : 'satis'
  const sub = params.get('s')
  const { day, longLabel, isToday } = useBossSelectedDay()
  const load = useCallback(() => loadAnaDashboard(day), [day])
  // Özet ile aynı önbellek anahtarı: bu ekran ağ beklemeden açılır.
  const { data, loading, updatedAt, refreshing } = useBossLoad(load, FALLBACK, {
    cacheKey: OZET_CACHE_KEY(day),
    ttlMs: 45_000,
  })
  const [lossTab, setLossTab] = useState<AnaLossKind>(
    sub === 'complimentary' || sub === 'waste' ? sub : 'cancel',
  )
  const d = data.dayDigest

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader title={TITLE[kind]} subtitle={isToday ? `Bugün · ${longLabel}` : longLabel} showBack />
      <div className="flex items-center justify-between gap-3 px-4">
        <DayStepper />
        <UpdatedAt at={updatedAt} refreshing={refreshing} />
      </div>

      {loading ? (
        <>
          <BossMSkeletonCard />
          <BossMSkeletonList rows={5} />
        </>
      ) : kind === 'satis' ? (
        <>
          <Card className="mx-4">
            <p className="text-[0.78rem] font-medium text-muted-foreground">Net satış</p>
            <p className="mt-1 text-right text-[2.2rem] font-bold leading-none tracking-tight tabular-nums">{d.netLabel}</p>
            <div className="mt-2 min-h-[1.3rem] text-right">
              <Delta pct={d.deltaPct} base={isToday ? 'düne göre' : 'önceki güne göre'} />
            </div>
            <div className="mt-4 flex flex-col gap-2 border-t border-border pt-3.5">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-[0.8rem] text-muted-foreground">Tahsil edilen</p>
                <p className="text-right text-[1.05rem] font-semibold tabular-nums text-success">{d.closedLabel}</p>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-[0.8rem] text-muted-foreground">Açık hesap</p>
                <p className={cn('text-right text-[1.05rem] font-semibold tabular-nums', d.openAmount > 0 && 'text-warning')}>
                  {d.openLabel}
                </p>
              </div>
            </div>
          </Card>

          {d.hourly.some((h) => h.sales > 0) ? (
            <Card className="mx-4">
              <CardHead title="Saat saat satış" />
              <ColumnChart
                points={d.hourly.map((h) => ({ label: h.hour.slice(0, 2), value: h.sales, title: `Saat ${h.hour}` }))}
                format={liraTR}
                height={150}
                labelEvery={d.hourly.length > 12 ? 2 : 1}
                peakNote="En yoğun"
              />
            </Card>
          ) : null}

          {d.stats.length > 0 ? (
            <ListGroup className="mx-4">
              {d.stats.map((s) => (
                <ListRow key={s.key} title={s.label} subtitle={s.hint} value={s.value} valueTone={toneOf(s.tone)} />
              ))}
            </ListGroup>
          ) : null}

          {d.hourly.some((h) => h.sales > 0) ? (
            <section>
              <SectionTitle>Saatlere göre</SectionTitle>
              <ListGroup className="mx-4">
                {d.hourly
                  .filter((h) => h.sales > 0 || h.out > 0)
                  .map((h) => (
                    <ListRow
                      key={h.hour}
                      title={h.hour}
                      subtitle={h.out > 0 ? `${liraTR(h.out)} çıkış` : undefined}
                      value={liraTR(h.sales)}
                      valueTone={h.hour === d.peakHour ? 'primary' : 'neutral'}
                    />
                  ))}
              </ListGroup>
            </section>
          ) : (
            <Empty text="Bu gün için satış kaydı bulunmuyor." />
          )}

          <SectionTitle>Daha fazlası</SectionTitle>
          <ReportLink area="orders" report="summary" label="Dönem özeti raporu" />
          <ReportLink area="orders" report="hourly" label="Yoğunluk raporu" />
        </>
      ) : kind === 'kayip' ? (
        <>
          <Card className="mx-4">
            <p className="text-[0.78rem] font-medium text-muted-foreground">Toplam kayıp</p>
            <p className="mt-1 text-right text-[2.2rem] font-bold leading-none tracking-tight tabular-nums">{d.lossTotalLabel}</p>
            <p className="mt-2 text-right text-[0.76rem] text-muted-foreground">İptal, ikram ve zayi toplamı</p>
          </Card>
          <Segmented
            className="mx-4"
            value={lossTab}
            onChange={(id) => {
              setLossTab(id)
              router.replace(`/boss-m/ana/detay?k=kayip&s=${id}`, { scroll: false })
            }}
            options={d.losses.map((l) => ({ id: l.kind, label: l.count > 0 ? `${l.label} (${l.count})` : l.label }))}
          />
          {d.losses
            .filter((l) => l.kind === lossTab)
            .map((l) => (
              <div key={l.kind} className="flex flex-col gap-3.5">
                <ListGroup className="mx-4">
                  <ListRow
                    title={`${l.label} tutarı`}
                    subtitle={l.sharePct != null ? `Net satışın %${l.sharePct.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} kadarı` : undefined}
                    value={l.amountLabel}
                    valueTone={l.amount > 0 ? toneOf(l.tone) : 'neutral'}
                  />
                </ListGroup>
                {l.events.length > 0 ? (
                  <section>
                    <SectionTitle>İşlemler</SectionTitle>
                    <ListGroup className="mx-4">
                      {l.events.map((e) => (
                        <ListRow
                          key={e.id}
                          title={e.title}
                          subtitle={[e.meta, e.note].filter(Boolean).join(' · ')}
                          value={e.amount}
                          className="[&_span.truncate]:whitespace-normal"
                        />
                      ))}
                    </ListGroup>
                  </section>
                ) : (
                  <Empty text={`Bu gün ${l.label.toLocaleLowerCase('tr-TR')} kaydı yok.`} />
                )}
              </div>
            ))}
          <ReportLink
            area="orders"
            report={lossTab === 'cancel' ? 'order_cancel' : lossTab === 'complimentary' ? 'complimentary' : 'waste'}
            label="Tarih aralığıyla raporu aç"
          />
        </>
      ) : kind === 'odeme' ? (
        <>
          <Card className="mx-4">
            <p className="text-[0.78rem] font-medium text-muted-foreground">Alınan ödeme</p>
            <p className="mt-1 text-right text-[2.2rem] font-bold leading-none tracking-tight tabular-nums">{d.paymentsTotalLabel}</p>
          </Card>
          {d.payments.length > 0 ? (
            <Card className="mx-4">
              <CardHead title="Ödeme türüne göre" />
              <Donut slices={shareRowSlices(d.payments)} total={d.paymentsTotalLabel} format={liraTR} max={6} size={128} />
              <div className="my-4 border-t border-border" />
              <BarList rows={d.payments.map((p) => ({ key: p.key, label: p.label, valueLabel: p.amountLabel, share: p.share, sub: p.sub }))} />
            </Card>
          ) : (
            <Empty text="Bu gün için ödeme kaydı yok." />
          )}
          <ReportLink area="orders" report="payment_type" label="Ödeme türleri raporu" />
        </>
      ) : kind === 'urun' ? (
        <>
          {d.topProducts.length > 0 ? (
            <Card className="mx-4">
              <BarList rows={d.topProducts.map((p) => ({ key: p.key, label: p.label, valueLabel: p.amountLabel, share: p.share, sub: p.sub }))} rank tone="info" />
            </Card>
          ) : (
            <Empty text="Bu gün için ürün satışı yok." />
          )}
          <ReportLink area="orders" report="product" label="Ürün raporunun tamamı" />
          <ReportLink area="orders" report="category" label="Kategori raporu" />
        </>
      ) : kind === 'kanal' ? (
        <>
          {data.channelShares.some((c) => c.amount > 0) ? (
            <Card className="mx-4">
              <CardHead title="Kanalların satıştaki payı" />
              <Donut
                slices={data.channelShares
                  .filter((c) => c.amount > 0)
                  .map((c) => ({ key: c.key, label: c.label, value: c.amount, valueLabel: liraTR(c.amount) }))}
                format={liraTR}
                totalLabel="Net satış"
                max={6}
                size={128}
              />
            </Card>
          ) : (
            <Empty text="Bu gün için kanal satışı yok." />
          )}
          {data.platforms.length > 0 ? (
            <section>
              <SectionTitle>Online platformlar</SectionTitle>
              <ListGroup className="mx-4">
                {data.platforms.map((p) => (
                  <ListRow key={p.key} title={p.name} subtitle={`${p.orders} sipariş`} value={liraTR(p.revenue)} href="/boss-m/siparisler/online" />
                ))}
              </ListGroup>
            </section>
          ) : null}
        </>
      ) : kind === 'personel' ? (
        <>
          {d.sellers.length > 0 ? (
            <ListGroup className="mx-4">
              {d.sellers.map((s, i) => (
                <ListRow
                  key={s.key}
                  leading={
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[0.8rem] font-bold text-primary">
                      {i + 1}
                    </span>
                  }
                  title={s.name}
                  subtitle={[s.role, s.sub].filter(Boolean).join(' · ')}
                  value={<span className={TONE_TEXT.neutral}>{s.amountLabel}</span>}
                />
              ))}
            </ListGroup>
          ) : (
            <Empty text="Bu gün için personel satışı yok." />
          )}
          {d.collectors.length > 0 ? (
            <section>
              <SectionTitle>Tahsilatı yapanlar</SectionTitle>
              <ListGroup className="mx-4">
                {d.collectors.map((s) => (
                  <ListRow key={s.key} title={s.name} subtitle={s.role} value={s.amountLabel} />
                ))}
              </ListGroup>
              <p className="px-5 pt-2 text-[0.76rem] leading-relaxed text-muted-foreground">
                Yukarıdaki satışların parasını kasada kimin aldığını gösterir; satışa ayrıca eklenmez.
              </p>
            </section>
          ) : null}
          <ReportLink area="orders" report="personnel" label="Personel raporu" />
        </>
      ) : (
        <>
          <Card className="mx-4">
            <p className="text-[0.78rem] font-medium text-muted-foreground">Toplam gider</p>
            <p className="mt-1 text-right text-[2.2rem] font-bold leading-none tracking-tight tabular-nums">{d.expenseTotalLabel}</p>
          </Card>
          {d.expenses.length > 0 ? (
            <Card className="mx-4">
              <BarList rows={d.expenses.map((p) => ({ key: p.key, label: p.label, valueLabel: p.amountLabel, share: p.share }))} tone="warn" />
            </Card>
          ) : (
            <Empty text="Bu gün için gider kaydı yok." />
          )}
          <ListGroup className="mx-4">
            <ListRow title="Gider hareketleri" subtitle="Kasa defterinde tek tek gör" href="/boss-m/kasa/hareketler?type=gider" />
          </ListGroup>
          <ReportLink area="accounting" report="expenses" label="Genel giderler raporu" />
        </>
      )}
    </main>
  )
}

export default function BossOzetDetayPage() {
  return (
    <Suspense fallback={null}>
      <Detail />
    </Suspense>
  )
}
