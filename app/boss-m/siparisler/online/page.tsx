'use client'

import { useMemo, useState } from 'react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMOrdersList } from '@/components/boss/BossMOrdersList'
import { Segmented, UpdatedAt } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadOnlineOrdersPage } from '@/lib/boss-page-data'
import { isOpenBossOrderStatus } from '@/lib/boss-online-platform'

type StatusSeg = 'all' | 'open' | 'done'

export default function BossMOnlineOrdersPage() {
  const { data, loading, updatedAt, refreshing } = useBossLoad(
    loadOnlineOrdersPage,
    { orders: [], source: 'mock' },
    { cacheKey: 'page:online-orders:v2', ttlMs: 20_000 },
  )
  const [seg, setSeg] = useState<StatusSeg>('all')

  const openCount = useMemo(
    () => data.orders.filter((o) => isOpenBossOrderStatus(o.statusKey || o.status)).length,
    [data.orders],
  )
  const orders = useMemo(() => {
    if (seg === 'open') return data.orders.filter((o) => isOpenBossOrderStatus(o.statusKey || o.status))
    if (seg === 'done') {
      return data.orders.filter((o) => !isOpenBossOrderStatus(o.statusKey || o.status))
    }
    return data.orders
  }, [data.orders, seg])

  return (
    <main className="flex flex-col gap-3 pb-4">
      <BossMPageHeader
        title="Online siparişler"
        subtitle={loading ? undefined : openCount > 0 ? `${openCount} açık sipariş` : 'Açık sipariş yok'}
        showBack
      />

      <Segmented<StatusSeg>
        className="mx-4"
        value={seg}
        onChange={setSeg}
        options={[
          { id: 'all', label: 'Tümü' },
          { id: 'open', label: 'Açık' },
          { id: 'done', label: 'Kapalı' },
        ]}
      />
      <UpdatedAt at={updatedAt} refreshing={refreshing} className="px-5" />

      <BossMOrdersList
        orders={orders}
        loading={loading}
        emptyTitle={seg === 'open' ? 'Açık sipariş yok' : 'Online sipariş yok'}
      />
    </main>
  )
}
