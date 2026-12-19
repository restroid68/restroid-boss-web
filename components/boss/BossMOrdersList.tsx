'use client'

import { ShoppingBag } from 'lucide-react'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, ListGroup, ListRow, Pill, type BossTone } from '@/components/boss/ui'
import type { BossOrderRow } from '@/lib/boss-page-data'
import { formatMoneyTR } from '@/lib/boss-money'
import { bossOrderStatusTone, type BossOrderStatusTone } from '@/lib/boss-online-platform'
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
}: {
  orders: BossOrderRow[]
  loading?: boolean
  emptyTitle: string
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
        description="Bekleyen veya son sipariş bulunamadı."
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
              value={`₺${formatMoneyTR(o.amount, o.amount % 1 === 0 ? 0 : 2)}`}
              valueSub={<Pill tone={STATUS_TONE[tone]} className="mt-1">{o.status}</Pill>}
            />
          </div>
        )
      })}
    </ListGroup>
  )
}
