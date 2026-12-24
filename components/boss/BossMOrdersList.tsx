'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ShoppingBag } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import {
  Bone,
  Card,
  ChipRow,
  ListGroup,
  ListRow,
  Pill,
  Segmented,
  TONE_TEXT,
  UpdatedAt,
  type BossTone,
} from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { liraTR } from '@/lib/boss-money'
import {
  bossOrderStatusTone,
  isOpenBossOrderStatus,
  type BossOrderStatusTone,
} from '@/lib/boss-online-platform'
import {
  EMPTY_ORDERS_PAGE,
  appendOrders,
  loadOrdersMore,
  loadOrdersPage,
  orderPlatformLabel,
  summarizeOrdersToday,
  type BossOrderKind,
  type BossOrderRow,
  type OrdersPageData,
} from '@/lib/boss-siparis-data'
import { cn } from '@/lib/utils'

const STATUS_TONE: Record<BossOrderStatusTone, BossTone> = {
  new: 'good',
  prep: 'warn',
  ready: 'info',
  ship: 'primary',
  done: 'neutral',
  cancel: 'bad',
  muted: 'neutral',
}

function money(n: number): string {
  return liraTR(n, n % 1 === 0 ? 0 : 2)
}

function PlatformMark({ order }: { order: BossOrderRow }) {
  if (order.logoSrc) {
    return (
      <span
        className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-[0.8rem] bg-surface-2"
        aria-hidden
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={order.logoSrc} alt="" className="h-full w-full object-cover" />
      </span>
    )
  }
  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[0.8rem] bg-primary/10 text-primary">
      <ShoppingBag size={20} strokeWidth={1.9} />
    </span>
  )
}

export function BossMOrdersList({
  orders,
  loading,
  emptyTitle,
  onSelect,
}: {
  orders: BossOrderRow[]
  loading?: boolean
  emptyTitle: string
  onSelect?: (order: BossOrderRow) => void
}) {
  if (loading) {
    return (
      <div className="mx-4 flex flex-col gap-2.5">
        {[...Array(5)].map((_, i) => (
          <Bone key={i} className="h-[4.2rem] rounded-2xl" />
        ))}
      </div>
    )
  }

  if (!orders.length) {
    return (
      <BossMEmptyState
        icon={ShoppingBag}
        title={emptyTitle}
        description="Bu süzgece uyan sipariş bulunamadı."
      />
    )
  }

  return (
    <ListGroup className="mx-4">
      {orders.map((o) => {
        const tone = bossOrderStatusTone(o.statusKey || o.status)
        const settled = tone === 'done' || tone === 'cancel'
        const who = o.customer !== '—' ? o.customer : o.platform
        return (
          <div key={o.id} aria-label={`${o.platform} ${o.title} ${o.status}`} className={cn(settled && 'opacity-65')}>
            <ListRow
              leading={<PlatformMark order={o} />}
              title={o.title}
              subtitle={[who, o.serviceLabel !== who ? o.serviceLabel : null, o.time !== '—' ? o.time : null]
                .filter(Boolean)
                .join(' · ')}
              value={money(o.amount)}
              valueSub={<Pill tone={STATUS_TONE[tone]} className="mt-1">{o.status}</Pill>}
              onClick={onSelect ? () => onSelect(o) : undefined}
              chevron={false}
            />
          </div>
        )
      })}
    </ListGroup>
  )
}

/** Uzun metinli bilgi satırı (adres, not) — kısaltılmadan gösterilir. */
function InfoBlock({ label, children }: { label: string; children: string }) {
  return (
    <div className="px-4 py-2.5">
      <p className="text-[0.76rem] text-muted-foreground">{label}</p>
      <p className="mt-0.5 whitespace-pre-wrap break-words text-[0.9rem] leading-snug text-foreground">{children}</p>
    </div>
  )
}

/** Sipariş ayrıntısı — yalnız görüntüleme; durum değiştirme yoktur. */
export function BossMOrderSheet({ order, onClose }: { order: BossOrderRow | null; onClose: () => void }) {
  if (!order) return null
  const tone = bossOrderStatusTone(order.statusKey || order.status)
  const itemCount = order.lines.reduce((a, l) => a + l.qty, 0)

  return (
    <BossMBottomSheet
      open
      title={order.title}
      subtitle={[order.platform, order.serviceLabel !== order.platform ? order.serviceLabel : ''].filter(Boolean).join(' · ')}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3 pb-2">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[0.8rem] text-muted-foreground">Sipariş tutarı</p>
            <p
              className={cn(
                'mt-0.5 text-[1.9rem] font-bold leading-none tracking-tight tabular-nums',
                tone === 'cancel' ? 'text-muted-foreground line-through' : TONE_TEXT.neutral,
              )}
            >
              {money(order.amount)}
            </p>
          </div>
          <Pill tone={STATUS_TONE[tone]} className="mb-1">
            {order.status}
          </Pill>
        </div>

        <div>
          <p className="mb-1.5 px-1 text-[0.78rem] font-medium text-muted-foreground">
            Ürünler{order.lines.length > 0 ? ` (${new Intl.NumberFormat('tr-TR').format(itemCount)} adet)` : ''}
          </p>
          {order.lines.length === 0 ? (
            <p className="rounded-2xl bg-card px-4 py-3 text-[0.84rem] text-muted-foreground">
              Bu siparişin ürün dökümü gelmedi.
            </p>
          ) : (
            <ListGroup>
              {order.lines.map((line, i) => (
                <ListRow
                  key={i}
                  leading={
                    <span className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-[0.6rem] bg-surface-2 px-1.5 text-[0.82rem] font-semibold tabular-nums text-foreground">
                      {new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(line.qty)}×
                    </span>
                  }
                  title={line.name}
                  subtitle={line.note || undefined}
                />
              ))}
            </ListGroup>
          )}
        </div>

        <ListGroup>
          {order.customer !== '—' ? <ListRow title="Müşteri" value={order.customer} /> : null}
          {order.phone && order.phone !== order.customer ? <ListRow title="Telefon" value={order.phone} /> : null}
          {order.address ? <InfoBlock label="Adres">{order.address}</InfoBlock> : null}
          {order.note ? <InfoBlock label="Sipariş notu">{order.note}</InfoBlock> : null}
          <ListRow title="Kanal" value={order.platform} />
          <ListRow title="Servis" value={order.serviceLabel} />
          {order.paymentLabel ? <ListRow title="Ödeme" value={order.paymentLabel} /> : null}
          {order.courier ? <ListRow title="Kurye" value={order.courier} /> : null}
          {order.createdLabel ? <ListRow title="Sipariş saati" value={order.createdLabel} /> : null}
          {order.updatedLabel ? <ListRow title="Son güncelleme" value={order.updatedLabel} /> : null}
        </ListGroup>
      </div>
    </BossMBottomSheet>
  )
}

type StatusSeg = 'all' | 'open' | 'done'

function TodayStat({ label, value, tone = 'neutral' }: { label: string; value: string; tone?: BossTone }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[0.74rem] text-muted-foreground">{label}</p>
      <p className={cn('mt-0.5 truncate text-[1.05rem] font-bold tabular-nums', TONE_TEXT[tone])}>{value}</p>
    </div>
  )
}

/**
 * Online / QR sipariş ekranı: günün toplamı, durum ve platform süzgeci, ayrıntı penceresi,
 * «daha fazla yükle». Veri açılışta ve aşağı çekip yenilemede bir kez çekilir.
 */
export function BossMOrdersScreen({
  kind,
  title,
  subtitle,
  emptyTitle,
}: {
  kind: BossOrderKind
  title: string
  subtitle?: string
  emptyTitle: string
}) {
  const [platform, setPlatform] = useState('')
  const loader = useCallback(() => loadOrdersPage(kind, platform), [kind, platform])
  const { data, loading, updatedAt, refreshing } = useBossLoad(loader, EMPTY_ORDERS_PAGE, {
    cacheKey: `page:${kind}-orders:v3:${platform || 'all'}`,
    ttlMs: 20_000,
  })

  const [seg, setSeg] = useState<StatusSeg>('all')
  const [selected, setSelected] = useState<BossOrderRow | null>(null)
  /** «Daha fazla yükle» ile gelen sayfalar; ilk sayfa yenilenince (base değişince) bırakılır. */
  const [extra, setExtra] = useState<{ base: OrdersPageData; orders: BossOrderRow[]; nextPage: number | null } | null>(null)
  const [moreBusy, setMoreBusy] = useState(false)
  const [moreError, setMoreError] = useState<string | null>(null)
  /** Süzgeçsiz listede görülen platformlar — süzgeç çipleri bunlardan oluşur. */
  const [seenPlatforms, setSeenPlatforms] = useState<string[]>([])

  const more = extra && extra.base === data ? extra : null
  const all = useMemo(() => (more ? appendOrders(data.orders, more.orders) : data.orders), [data.orders, more])
  const nextPage = more ? more.nextPage : data.nextPage

  useEffect(() => {
    if (kind !== 'online' || platform !== '' || data.source !== 'api') return
    setSeenPlatforms((prev) => {
      const next = new Set(prev)
      for (const o of all) next.add(o.platformCode)
      return next.size === prev.length ? prev : [...next]
    })
  }, [kind, platform, data.source, all])

  const openCount = useMemo(() => all.filter((o) => isOpenBossOrderStatus(o.statusKey || o.status)).length, [all])
  const orders = useMemo(() => {
    if (seg === 'open') return all.filter((o) => isOpenBossOrderStatus(o.statusKey || o.status))
    if (seg === 'done') return all.filter((o) => !isOpenBossOrderStatus(o.statusKey || o.status))
    return all
  }, [all, seg])
  const today = useMemo(() => summarizeOrdersToday(all, nextPage != null), [all, nextPage])

  async function loadMore() {
    if (nextPage == null || moreBusy) return
    setMoreBusy(true)
    setMoreError(null)
    try {
      const res = await loadOrdersMore(kind, platform, nextPage)
      setExtra({ base: data, orders: appendOrders(more?.orders ?? [], res.orders), nextPage: res.nextPage })
    } catch (e) {
      setMoreError(e instanceof Error && e.message ? e.message : 'Siparişler alınamadı.')
    } finally {
      setMoreBusy(false)
    }
  }

  const platformChips =
    kind === 'online' && (seenPlatforms.length > 1 || platform !== '')
      ? [
          { id: '', label: 'Tüm kanallar' },
          ...[...new Set([...seenPlatforms, ...(platform ? [platform] : [])])]
            .sort((a, b) => orderPlatformLabel(a).localeCompare(orderPlatformLabel(b), 'tr'))
            .map((code) => ({ id: code, label: orderPlatformLabel(code) })),
        ]
      : []
  const atLeast = today.complete ? '' : 'en az '

  return (
    <main className="flex flex-col gap-3 pb-4">
      <BossMPageHeader
        title={title}
        subtitle={subtitle ?? (loading ? undefined : openCount > 0 ? `${openCount} açık sipariş` : 'Açık sipariş yok')}
        showBack
      />

      {platformChips.length > 0 ? <ChipRow options={platformChips} value={platform} onChange={setPlatform} /> : null}

      {!loading && data.source === 'api' ? (
        <Card className="mx-4">
          <p className="text-[0.8rem] font-medium text-muted-foreground">Bugün</p>
          <div className="mt-2 grid grid-cols-3 gap-3">
            <TodayStat label="Sipariş" value={`${atLeast}${today.count}`} />
            <TodayStat label="Tutar" value={`${atLeast}${money(today.amount)}`} />
            <TodayStat label="İptal" value={String(today.cancelled)} tone={today.cancelled > 0 ? 'bad' : 'neutral'} />
          </div>
          {!today.complete ? (
            <p className="mt-2 text-[0.74rem] leading-snug text-muted-foreground">
              Bugünün siparişlerinin tamamı henüz yüklenmedi; kesin sayı için aşağıdan daha fazla yükleyin.
            </p>
          ) : null}
        </Card>
      ) : null}

      <Segmented<StatusSeg>
        className="mx-4"
        value={seg}
        onChange={setSeg}
        options={[
          { id: 'all', label: 'Tümü' },
          { id: 'open', label: openCount > 0 ? `Açık (${openCount})` : 'Açık' },
          { id: 'done', label: 'Kapalı' },
        ]}
      />
      <UpdatedAt at={updatedAt} refreshing={refreshing} className="px-5" />

      <BossMOrdersList
        orders={orders}
        loading={loading}
        emptyTitle={seg === 'open' ? 'Açık sipariş yok' : emptyTitle}
        onSelect={setSelected}
      />

      {!loading && all.length > 0 ? (
        <div className="mx-4 flex flex-col gap-2">
          {moreError ? (
            <p role="alert" className="rounded-xl bg-danger/10 px-3.5 py-2.5 text-[0.82rem] font-medium text-danger">
              {moreError}
            </p>
          ) : null}
          {nextPage != null ? (
            <button
              type="button"
              onClick={() => void loadMore()}
              disabled={moreBusy}
              className="min-h-[2.9rem] w-full rounded-xl bg-card text-[0.9rem] font-semibold text-primary active:bg-surface-2 disabled:opacity-60"
            >
              {moreBusy ? 'Yükleniyor…' : 'Daha fazla yükle'}
            </button>
          ) : null}
          <p className="text-center text-[0.74rem] text-muted-foreground">
            {data.totalCount > all.length
              ? `${all.length} / ${data.totalCount} sipariş gösteriliyor`
              : `${all.length} sipariş`}
          </p>
        </div>
      ) : null}

      <BossMOrderSheet order={selected} onClose={() => setSelected(null)} />
    </main>
  )
}
