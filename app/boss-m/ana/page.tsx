'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Banknote,
  Bell,
  ChevronRight,
  CircleAlert,
  Info,
  Landmark,
  ReceiptText,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'
import { DayStepper, OZET_CACHE_KEY, ozetDetailHref, shareRowSlices, toneOf } from '@/components/boss/ana/ozet'
import { BossMSkeletonPage } from '@/components/boss/BossMSkeleton'
import {
  BarList,
  Card,
  CardHead,
  Delta,
  IconButton,
  ListGroup,
  ListRow,
  Pill,
  SectionTitle,
  Segmented,
  TONE_SOFT,
  TONE_TEXT,
  UpdatedAt,
  type BossTone,
} from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { useBossSelectedDay } from '@/hooks/use-boss-selected-day'
import { nativeCan, onNativeSession, postToNative, readNativeSession } from '@/lib/boss-bridge'
import { emptyAnaDayDigest } from '@/lib/boss-day-digest'
import { peekBossCache } from '@/lib/boss-page-cache'
import { useBossUnreadCount } from '@/lib/boss-unread'
import { emptyOwnerBrief, loadAnaDashboard, type AnaDashboardData, type AnaFinanceRow } from '@/lib/boss-p0-data'
import { liraTR } from '@/lib/boss-money'
import { bossReportHref } from '@/lib/boss-reports'
import { cn } from '@/lib/utils'
import { CHART_COLORS, ColumnChart, Donut, SegmentBar, TrendChart } from '@/components/boss/charts'
import { AnaPeriodView } from './period-view'
import { SalesTargetCard } from '@/components/boss/ana/SalesTargetCard'
import { HiddenSalesBadge, useHiddenSalesPress } from '@/components/boss/ana/HiddenSalesPress'

const FALLBACK: AnaDashboardData = {
  restaurantName: '',
  dayDigest: emptyAnaDayDigest(),
  ownerBrief: emptyOwnerBrief(),
  revenueTrend: [],
  channelShares: [],
  platforms: [],
  finance: [],
  staff: { onDuty: 0, total: 0, dutyLabel: 'aktif kadro', topPerformer: null, topPerformerSales: null, initials: [] },
  channels: [],
  alerts: [],
  opsAlerts: [],
  operasyonBadges: {},
  source: 'mock',
}

const FINANCE_ICON: Record<AnaFinanceRow['key'], LucideIcon> = {
  kasa: Wallet,
  banka: Landmark,
  cekmece: Banknote,
  gider: ReceiptText,
}

const STAT_HREF: Record<string, string> = {
  perGuest: ozetDetailHref('satis'),
  tickets: ozetDetailHref('satis'),
  expense: ozetDetailHref('gider'),
  cash: '/boss-m/kasa',
}

const INSIGHT: Record<'bad' | 'warn' | 'info', { icon: LucideIcon; tone: BossTone }> = {
  bad: { icon: CircleAlert, tone: 'bad' },
  warn: { icon: AlertTriangle, tone: 'warn' },
  info: { icon: Info, tone: 'info' },
}

type OzetView = 'gun' | 'hafta' | 'ay'

const VIEW_OPTIONS: Array<{ id: OzetView; label: string }> = [
  { id: 'gun', label: 'Gün' },
  { id: 'hafta', label: 'Hafta' },
  { id: 'ay', label: 'Ay' },
]

const VIEW_STORAGE_KEY = 'boss-ozet-view'

function readStoredView(): OzetView {
  try {
    const raw = typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(VIEW_STORAGE_KEY)
    return raw === 'hafta' || raw === 'ay' ? raw : 'gun'
  } catch {
    return 'gun'
  }
}

/** Kıyas yüzdesi okunamayacak kadar büyükse gösterilmez. */
function shownPct(pct: number | null | undefined): number | null {
  return pct != null && Number.isFinite(pct) && Math.abs(pct) <= 999 ? pct : null
}

function readRestaurantName(day: string): string {
  return (
    readNativeSession()?.restaurantName ||
    peekBossCache<AnaDashboardData>(OZET_CACHE_KEY(day))?.data.restaurantName ||
    ''
  )
}

export default function BossOzetPage() {
  const { day, isToday, chipLabel } = useBossSelectedDay()
  const [view, setViewState] = useState<OzetView>(readStoredView)
  const [name, setName] = useState(() => readRestaurantName(day))
  const unread = useBossUnreadCount()

  useEffect(() => {
    const sync = () => setName((prev) => readRestaurantName(day) || prev)
    sync()
    return onNativeSession(sync)
  }, [day])

  const setView = (next: OzetView) => {
    setViewState(next)
    try {
      if (next === 'gun') sessionStorage.removeItem(VIEW_STORAGE_KEY)
      else sessionStorage.setItem(VIEW_STORAGE_KEY, next)
    } catch {
      /* özel pencere: seçim yalnız bu ekranda kalır */
    }
  }

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <header className="flex items-start gap-3 px-4 pt-4">
        <div className="min-w-0 flex-1">
          <p className="boss-eyebrow">{isToday ? 'Bugün' : chipLabel}</p>
          <h1 className="truncate text-[1.6rem] font-bold leading-tight tracking-tight text-foreground">
            {name || 'Restroid Boss'}
          </h1>
        </div>
        <IconButton icon={Bell} label="Hareketler" href="/boss-m/denetim" badge={unread} />
      </header>

      <Segmented options={VIEW_OPTIONS} value={view} onChange={setView} className="mx-4" />

      {view === 'gun' ? <OzetDayView day={day} isToday={isToday} /> : <AnaPeriodView day={day} days={view === 'hafta' ? 7 : 30} />}
    </main>
  )
}

function OzetDayView({ day, isToday }: { day: string; isToday: boolean }) {
  const load = useCallback(() => loadAnaDashboard(day), [day])
  const { data, loading, updatedAt, refreshing } = useBossLoad(load, FALLBACK, {
    cacheKey: OZET_CACHE_KEY(day),
    ttlMs: 45_000,
  })

  const hidden = useHiddenSalesPress()

  /* Android ana ekran widget'ı: bugünün net satışı, veri her yenilendiğinde bir kez gönderilir.
     Gizli satışlar dahilken gönderilmez: rakam telefonun ana ekranında görünür kalır. */
  const widgetNet = data.dayDigest?.net
  useEffect(() => {
    if (hidden.active) return
    if (!isToday || loading || !updatedAt || typeof widgetNet !== 'number' || !nativeCan('widgetData')) return
    const at = new Date(updatedAt)
    postToNative({
      type: 'widgetData',
      netSales: liraTR(widgetNet),
      dayLabel: new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long' }).format(at),
      updatedAt: new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' }).format(at),
    })
  }, [isToday, loading, updatedAt, widgetNet, hidden.active])

  if (loading) return <BossMSkeletonPage />

  const d = data.dayDigest
  const dayDelta = shownPct(d.deltaPct)
  const weekDelta = shownPct(data.weekAgoDeltaPct)
  const attention = [
    ...d.insights.map((i) => ({ key: i.key, title: i.title, body: i.body, href: undefined as string | undefined, ...INSIGHT[i.tone] })),
    ...data.opsAlerts.map((a) => ({
      key: a.id,
      title: a.title,
      body: a.detail,
      href: a.href,
      ...INSIGHT[a.severity === 'critical' ? 'bad' : a.severity === 'warning' ? 'warn' : 'info'],
    })),
  ]
  const hourly = d.hourly.map((h) => ({ label: h.hour.slice(0, 2), value: h.sales, title: `Saat ${h.hour}` }))
  const lossParts = d.losses.map((l, i) => ({
    key: l.kind,
    label: l.label,
    value: l.amount,
    valueLabel: l.amountLabel,
    color: CHART_COLORS[i],
  }))
  const channels = data.channelShares.filter((c) => c.amount > 0)

  return (
    <>
      <div className="flex items-center justify-between gap-3 px-4">
        <DayStepper />
        <UpdatedAt at={updatedAt} refreshing={refreshing} />
      </div>

      {/* Net satış — günün tek cümlelik cevabı */}
      <Link
        href={ozetDetailHref('satis')}
        prefetch
        className="boss-hero boss-press mx-4 block rounded-[1.5rem] p-5"
        aria-label="Net satış detayı"
        draggable={false}
        {...hidden.pressProps}
      >
        <div className="flex items-center justify-between">
          <span className="text-[0.8rem] font-medium text-white/80">Net satış</span>
          <span className="flex items-center gap-1 text-[0.76rem] font-medium text-white/80">
            {d.liveOrders != null && d.liveOrders > 0 ? (
              <span className="mr-1 inline-flex items-center gap-1.5 rounded-full bg-white/18 px-2 py-[0.2rem] font-semibold text-white">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#7CF5B5]" />
                {d.liveOrders} açık sipariş
              </span>
            ) : null}
            Detay <ChevronRight size={15} />
          </span>
        </div>
        {hidden.active ? (
          <div className="mt-1.5">
            <HiddenSalesBadge />
          </div>
        ) : null}
        <p className="mt-1.5 text-right text-[2.5rem] font-bold leading-none tracking-tight tabular-nums">{d.netLabel}</p>
        <div className="mt-2.5 flex min-h-[1.4rem] flex-col items-end gap-1.5">
          {dayDelta != null ? <Delta pct={dayDelta} base={isToday ? 'düne göre' : 'önceki güne göre'} onDark /> : null}
          {weekDelta != null ? <Delta pct={weekDelta} base="geçen haftanın aynı gününe göre" onDark /> : null}
          {dayDelta == null && weekDelta == null ? (
            <span className="text-[0.76rem] text-white/70">
              {d.hasActivity ? 'Karşılaştırılacak satış yok' : 'Bu gün için satış kaydı yok'}
            </span>
          ) : null}
        </div>
        <div className="mt-4 flex flex-col gap-2 border-t border-white/18 pt-3.5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-[0.8rem] text-white/80">Tahsil edilen</p>
            <p className="text-right text-[1.05rem] font-semibold tabular-nums">{d.closedLabel}</p>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-[0.8rem] text-white/80">Açık hesap</p>
            <p className="text-right text-[1.05rem] font-semibold tabular-nums">{d.openLabel}</p>
          </div>
        </div>
        {d.collectPct != null ? (
          <div className="mt-3">
            <div className="h-1.5 overflow-hidden rounded-full bg-white/22">
              <div className="h-full rounded-full bg-white" style={{ width: `${Math.max(2, Math.min(100, d.collectPct))}%` }} />
            </div>
            <p className="mt-1.5 text-[0.7rem] text-white/70">
              Satışın %{d.collectPct.toLocaleString('tr-TR', { maximumFractionDigits: 0 })} kadarı tahsil edildi
            </p>
          </div>
        ) : null}
      </Link>
      {hidden.sheet}

      {isToday ? <SalesTargetCard /> : null}

      {attention.length > 0 ? (
        <section>
          <SectionTitle>Dikkat</SectionTitle>
          <ListGroup className="mx-4">
            {attention.map((a) => (
              <ListRow
                key={a.key}
                icon={a.icon}
                iconTone={a.tone}
                title={a.title}
                subtitle={a.body}
                href={a.href}
                className="[&_span.truncate]:whitespace-normal"
              />
            ))}
          </ListGroup>
        </section>
      ) : null}

      {d.stats.length > 0 ? (
        <div className="grid grid-cols-2 gap-3 px-4">
          {d.stats.map((s) => (
            <Card key={s.key} href={STAT_HREF[s.key] ?? ozetDetailHref('satis')} className="p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[0.76rem] font-medium text-muted-foreground">{s.label}</span>
                <ChevronRight size={15} className="-mr-1 text-muted-foreground/60" />
              </div>
              <p className={cn('mt-1 text-right text-[1.3rem] font-bold leading-tight tracking-tight tabular-nums', TONE_TEXT[toneOf(s.tone)])}>
                {s.value}
              </p>
              {s.hint ? <p className="mt-0.5 truncate text-right text-[0.7rem] text-muted-foreground">{s.hint}</p> : null}
            </Card>
          ))}
        </div>
      ) : null}

      {hourly.some((h) => h.value > 0) ? (
        <Card href={ozetDetailHref('satis')} className="mx-4">
          <CardHead title="Saatlik satış" more />
          <ColumnChart points={hourly} format={liraTR} labelEvery={hourly.length > 12 ? 3 : 2} peakNote="En yoğun" />
        </Card>
      ) : null}

      <Card href={ozetDetailHref('kayip')} className="mx-4">
        <CardHead title="Kayıplar" hint="İptal, ikram ve zayi" right={d.lossTotalLabel} more />
        <SegmentBar parts={lossParts} legend={false} className="mb-3" />
        <div className="grid grid-cols-3 gap-2">
          {d.losses.map((l, i) => (
            <div key={l.kind} className={cn('rounded-xl px-2.5 py-2.5', l.amount > 0 ? TONE_SOFT[toneOf(l.tone) === 'neutral' ? 'warn' : toneOf(l.tone)] : 'bg-surface-2')}>
              <p className="flex items-center gap-1.5 text-[0.7rem] font-medium opacity-80">
                {l.amount > 0 ? <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: CHART_COLORS[i] }} aria-hidden /> : null}
                {l.label}
              </p>
              <p className="mt-0.5 truncate text-right text-[0.98rem] font-bold tabular-nums">{l.amountLabel}</p>
              <p className="text-right text-[0.66rem] opacity-75">{l.count > 0 ? `${l.count} işlem` : 'yok'}</p>
            </div>
          ))}
        </div>
      </Card>

      {d.payments.length > 0 ? (
        <Card href={ozetDetailHref('odeme')} className="mx-4">
          <CardHead title="Ödemeler" hint="Ödeme türüne göre" more />
          <Donut slices={shareRowSlices(d.payments)} total={d.paymentsTotalLabel} format={liraTR} />
        </Card>
      ) : null}

      {d.topProducts.length > 0 ? (
        <Card href={ozetDetailHref('urun')} className="mx-4">
          <CardHead title="En çok satanlar" more />
          <BarList rows={d.topProducts.map((p) => ({ key: p.key, label: p.label, valueLabel: p.amountLabel, share: p.share, sub: p.sub }))} max={5} rank tone="info" />
        </Card>
      ) : null}

      {channels.length > 0 ? (
        <Card href={ozetDetailHref('kanal')} className="mx-4">
          <CardHead title="Satış kanalları" hint="Kanalların satıştaki payı" more />
          <Donut
            slices={channels.map((c) => ({ key: c.key, label: c.label, value: c.amount, valueLabel: liraTR(c.amount) }))}
            format={liraTR}
            totalLabel="Net satış"
          />
        </Card>
      ) : null}

      {d.sellers.length > 0 ? (
        <section>
          <SectionTitle
            action={
              <Link href={ozetDetailHref('personel')} prefetch className="flex !min-h-0 items-center text-[0.76rem] font-semibold text-primary">
                Tümü
              </Link>
            }
          >
            Personel satışları
          </SectionTitle>
          <ListGroup className="mx-4">
            {d.sellers.slice(0, 3).map((s, i) => (
              <ListRow
                key={s.key}
                leading={
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[0.8rem] font-bold text-primary">
                    {i + 1}
                  </span>
                }
                title={s.name}
                subtitle={[s.role, s.sub].filter(Boolean).join(' · ')}
                value={s.amountLabel}
                href={ozetDetailHref('personel')}
              />
            ))}
          </ListGroup>
        </section>
      ) : data.staff.total > 0 ? (
        <ListGroup className="mx-4">
          <ListRow icon={Users} title="Personel" subtitle={`${data.staff.total} kişilik kadro`} href="/boss-m/personel" />
        </ListGroup>
      ) : null}

      {data.finance.length > 0 ? (
        <section>
          <SectionTitle>Kasa ve hesaplar</SectionTitle>
          <ListGroup className="mx-4">
            {data.finance.map((f) => (
              <ListRow
                key={f.key}
                icon={FINANCE_ICON[f.key]}
                iconTone={f.status === 'warning' ? 'warn' : 'primary'}
                title={f.label}
                subtitle={f.detail}
                value={f.value}
                valueTone={f.status === 'warning' ? 'warn' : 'neutral'}
                href={f.href ?? '/boss-m/kasa'}
              />
            ))}
          </ListGroup>
        </section>
      ) : null}

      {d.expenses.length > 0 ? (
        <Card href={ozetDetailHref('gider')} className="mx-4">
          <CardHead title="Giderler" right={d.expenseTotalLabel} more />
          <BarList rows={d.expenses.map((p) => ({ key: p.key, label: p.label, valueLabel: p.amountLabel, share: p.share }))} max={4} tone="warn" />
        </Card>
      ) : null}

      {data.revenueTrend.some((p) => p.ciro > 0) ? (
        <Card href={bossReportHref('orders', 'daily')} className="mx-4">
          <CardHead title="Son günler" hint="Günlük net satış" right={<Pill tone="primary">Rapor</Pill>} more />
          <TrendChart
            points={data.revenueTrend.map((p) => ({ label: p.day, value: p.ciro }))}
            format={liraTR}
            height={84}
            average={data.revenueTrend.reduce((t, p) => t + p.ciro, 0) / data.revenueTrend.length}
          />
        </Card>
      ) : null}
    </>
  )
}
