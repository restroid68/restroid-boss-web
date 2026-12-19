'use client'

import { Plus, Wallet } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMPaymentDonut } from '@/components/boss/finans/BossMPaymentDonut'
import { BossMQuickTiles } from '@/components/boss/finans/BossMQuickTiles'
import { BossMMovementList } from '@/components/boss/finans/BossMMovementList'
import { BossMSkeletonCard, BossMSkeletonKpiRow, BossMSkeletonList } from '@/components/boss/BossMSkeleton'
import { ListGroup, ListRow, SectionTitle, UpdatedAt } from '@/components/boss/ui'
import { loadFinansDashboard, type FinansDashboardData } from '@/lib/boss-p0-data'
import { useBossLoad } from '@/hooks/use-boss-load'

const FINANS_FALLBACK: FinansDashboardData = {
  paymentMix: [],
  totalLabel: '0\u00A0₺',
  tiles: [
    { label: 'Açık Hesaplar', value: '0\u00A0₺', sub: 'bugün', variant: 'warning' },
    { label: 'Giderler', value: '0\u00A0₺', sub: 'bugün', variant: 'danger' },
    { label: 'Tahsilatlar', value: '0\u00A0₺', sub: 'bugün', variant: 'success' },
    { label: 'Zayi / İptal', value: '0\u00A0₺', sub: 'bugün', variant: 'neutral' },
    { label: 'Kasa açığı', value: '0\u00A0₺', sub: 'nakit vardiya', variant: 'danger', href: '/boss-m/raporlar/vardiya' },
    { label: 'Kasa fazlası', value: '0\u00A0₺', sub: 'nakit vardiya', variant: 'success', href: '/boss-m/raporlar/vardiya' },
  ],
  movements: [],
  source: 'mock',
}

export default function BossMFinans() {
  const { data, loading, updatedAt, refreshing } = useBossLoad(loadFinansDashboard, FINANS_FALLBACK, {
    cacheKey: 'page:finans',
    ttlMs: 45_000,
  })

  if (loading) {
    return (
      <main className="flex flex-col gap-3.5 pb-8">
        <BossMPageHeader title="Finans özeti" showBack />
        <BossMSkeletonCard />
        <BossMSkeletonKpiRow />
        <BossMSkeletonList rows={4} />
      </main>
    )
  }

  return (
    <main className="flex flex-col gap-3.5 pb-8">
      <BossMPageHeader title="Finans özeti" subtitle="Bugün" showBack />

      <div className="flex justify-end px-4">
        <UpdatedAt at={updatedAt} refreshing={refreshing} />
      </div>

      <BossMPaymentDonut slices={data.paymentMix} total={data.totalLabel} />

      <BossMQuickTiles tiles={data.tiles} />

      <div>
        <SectionTitle>Son hareketler</SectionTitle>
        <BossMMovementList movements={data.movements} />
      </div>

      <ListGroup className="mx-4">
        <ListRow icon={Wallet} title="Kasa ve banka" subtitle="Hesap bakiyeleri ve hesap defteri" href="/boss-m/kasa" />
        <ListRow
          icon={Plus}
          iconTone="good"
          title="Gelir / gider ekle"
          subtitle="Para girişi, çıkışı, gider, transfer"
          href="/boss-m/kasa/hareket"
        />
      </ListGroup>
    </main>
  )
}
