'use client'

import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMOrdersList } from '@/components/boss/BossMOrdersList'
import { UpdatedAt } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadQrOrdersPage } from '@/lib/boss-page-data'

export default function BossMQrOrdersPage() {
  const { data, loading, updatedAt, refreshing } = useBossLoad(
    loadQrOrdersPage,
    { orders: [], source: 'mock' },
    { cacheKey: 'page:qr-orders:v2', ttlMs: 20_000 },
  )

  return (
    <main className="flex flex-col gap-3 pb-4">
      <BossMPageHeader title="QR siparişler" subtitle="Masadan QR ile verilenler" showBack />
      <UpdatedAt at={updatedAt} refreshing={refreshing} className="px-5" />
      <BossMOrdersList orders={data.orders} loading={loading} emptyTitle="QR sipariş yok" />
    </main>
  )
}
