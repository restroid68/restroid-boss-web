'use client'

import { MonitorSmartphone, PackageSearch, UtensilsCrossed, Waypoints } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { Bone, Card, ListGroup, ListRow, Pill, SectionTitle, TONE_SOFT } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadUzaktanPage } from '@/lib/boss-page-data'
import { cn } from '@/lib/utils'

export default function BossMUzaktanPage() {
  const { data, loading } = useBossLoad(loadUzaktanPage, {
    bridgeOnline: false,
    bridgeLabel: '…',
    detail: '',
    source: 'mock',
  })
  const tone = data.bridgeOnline ? 'good' : 'warn'
  // Başlıkta zaten yazan durumu ve teknik "köprü" sözünü ayrıntıda tekrarlama.
  const detail = data.detail
    .split(' · ')
    .filter((p) => p && p !== 'İşletme sunucusu bağlı' && p !== 'Bağlantı bekleniyor')
    .join(' · ')

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader title="Uzaktan kontrol" showBack />

      {loading ? (
        <Bone className="mx-4 h-[5rem] rounded-2xl" />
      ) : (
        <Card className="mx-4">
          <div className="flex items-center gap-3.5">
            <span className={cn('flex h-12 w-12 shrink-0 items-center justify-center rounded-[0.85rem]', TONE_SOFT[tone])}>
              <MonitorSmartphone size={23} strokeWidth={1.9} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[1rem] font-semibold leading-snug text-foreground">{data.bridgeOnline ? 'İşletme sunucusu bağlı' : 'İşletme sunucusuna ulaşılamıyor'}</p>
              {detail ? (
                <p className="mt-0.5 text-[0.78rem] leading-snug text-muted-foreground">{detail}</p>
              ) : null}
            </div>
            <Pill tone={tone}>{data.bridgeOnline ? 'Bağlı' : 'Bağlı değil'}</Pill>
          </div>
        </Card>
      )}

      <section>
        <SectionTitle>Uzaktan yapılabilenler</SectionTitle>
        <ListGroup className="mx-4">
          <ListRow
            icon={Waypoints}
            iconTone="good"
            title="Servis kanalları"
            subtitle="Paket, gel al, online satışı aç / kapat"
            href="/boss-m/sistem/kanallar"
          />
          <ListRow
            icon={PackageSearch}
            iconTone="info"
            title="Ürün satış durumu"
            subtitle="Tükenen ürünü satışa kapat / aç"
            href="/boss-m/urunler"
          />
          <ListRow
            icon={UtensilsCrossed}
            title="Menü yönetimi"
            subtitle="Ürün ekle, fiyat değiştir"
            href="/boss-m/menu"
          />
        </ListGroup>
      </section>
    </main>
  )
}
