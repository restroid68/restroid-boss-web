'use client'

import { useState } from 'react'
import {
  ArrowLeftRight,
  Boxes,
  ClipboardList,
  Flame,
  PackageCheck,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import {
  Bone,
  Card,
  ChipRow,
  ListGroup,
  ListRow,
  SectionTitle,
  TONE_SOFT,
  TONE_TEXT,
  UpdatedAt,
  type BossTone,
} from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { liraTR } from '@/lib/boss-money'
import {
  EMPTY_STOK_HUB,
  STOK_CACHE,
  STOK_STATUS_LABEL,
  formatStokQty,
  loadStokHub,
  stokInWarehouse,
  stokQtyIn,
  stokStatusIn,
} from '@/lib/boss-stok-data'
import { cn } from '@/lib/utils'
import { ALL_WAREHOUSES, warehouseChipOptions } from './stok-parts'

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone,
  valueTone = 'neutral',
  href,
}: {
  label: string
  value: string | number
  hint: string
  icon: LucideIcon
  tone: BossTone
  valueTone?: BossTone
  href?: string
}) {
  return (
    <Card href={href}>
      <span className={cn('flex h-9 w-9 items-center justify-center rounded-[0.7rem]', TONE_SOFT[tone])}>
        <Icon size={18} strokeWidth={2} />
      </span>
      <p className="mt-2.5 text-[0.8rem] text-muted-foreground">{label}</p>
      <p className={cn('mt-0.5 text-right text-[1.3rem] font-bold leading-tight tracking-tight tabular-nums', TONE_TEXT[valueTone])}>
        {value}
      </p>
      <p className="mt-0.5 truncate text-right text-[0.74rem] text-muted-foreground">{hint}</p>
    </Card>
  )
}

export default function BossMStokPage() {
  const { data, loading, updatedAt, refreshing } = useBossLoad(loadStokHub, EMPTY_STOK_HUB, {
    cacheKey: STOK_CACHE.hub,
    ttlMs: 45_000,
  })
  const [warehouse, setWarehouse] = useState(ALL_WAREHOUSES)

  const warehouseChips = warehouseChipOptions(data.warehouses)
  const scope = warehouseChips.some((c) => c.id === warehouse) ? warehouse : ALL_WAREHOUSES
  const kpi = data.kpi
  const acikSayim = kpi.acikSayim ?? 0

  // Seçili depoda (ya da toplamda) azalan ve biten malzemeler — önce bitenler.
  const criticalItems = data.items
    .filter((i) => !scope || stokInWarehouse(i, scope))
    .map((item) => ({ item, qty: stokQtyIn(item, scope || null), status: stokStatusIn(item, scope || null) }))
    .filter((r) => r.status !== 'normal')
    .sort((a, b) => (a.status === b.status ? a.item.name.localeCompare(b.item.name, 'tr') : a.status === 'tukendi' ? -1 : 1))

  if (loading) {
    return (
      <main className="flex flex-col gap-3.5 pb-4">
        <BossMPageHeader title="Stok" showBack />
        <div className="mx-4 grid grid-cols-2 gap-2.5">
          {[...Array(4)].map((_, i) => (
            <Bone key={i} className="h-[7.4rem] rounded-2xl" />
          ))}
        </div>
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(3)].map((_, i) => (
            <Bone key={i} className="h-[3.6rem] rounded-2xl" />
          ))}
        </div>
      </main>
    )
  }

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader title="Stok" showBack />
      <UpdatedAt at={updatedAt} refreshing={refreshing} className="-mt-1 px-5" />

      <div className="mx-4 grid grid-cols-2 gap-2.5">
        <StatCard
          label="Stok değeri"
          value={liraTR(kpi.toplamDeger)}
          hint="Depodaki malın tutarı"
          icon={Boxes}
          tone="primary"
          href="/boss-m/stok/liste"
        />
        <StatCard
          label="Azalan ve biten"
          value={kpi.kritikAdet}
          hint={kpi.kritikAdet > 0 ? 'Listeyi görmek için dokunun' : 'Eksik malzeme yok'}
          icon={TriangleAlert}
          tone="warn"
          valueTone={kpi.kritikAdet > 0 ? 'warn' : 'neutral'}
          href="/boss-m/stok/kritik"
        />
        <StatCard
          label="Bugünkü fire"
          value={kpi.bugunFire == null ? '—' : liraTR(kpi.bugunFire)}
          hint={kpi.bugunFire == null ? 'Şu an alınamadı' : 'Zayi olarak çıkılan mal'}
          icon={Flame}
          tone="bad"
          href="/boss-m/stok/fire"
        />
        <StatCard
          label="Açık sayım"
          value={kpi.acikSayim == null ? '—' : kpi.acikSayim}
          hint={kpi.acikSayim == null ? 'Şu an alınamadı' : acikSayim > 0 ? 'Tamamlanmayı bekliyor' : 'Bekleyen sayım yok'}
          icon={ClipboardList}
          tone="info"
          href="/boss-m/stok/sayimlar"
        />
      </div>

      <section>
        <SectionTitle
          action={
            criticalItems.length > 0 ? (
              <span className="text-[0.74rem] font-medium text-muted-foreground">{criticalItems.length} malzeme</span>
            ) : undefined
          }
        >
          Azalan ve biten malzemeler
        </SectionTitle>

        {warehouseChips.length > 0 ? (
          <ChipRow className="mb-2.5" value={scope} onChange={setWarehouse} options={warehouseChips} />
        ) : null}

        <ListGroup className="mx-4">
          {criticalItems.length === 0 ? (
            <ListRow
              icon={PackageCheck}
              iconTone="good"
              title="Eksik malzeme yok"
              subtitle={
                scope === ALL_WAREHOUSES ? 'Bütün malzemeler yeterli düzeyde.' : 'Bu depoda stok uyarısı yok.'
              }
            />
          ) : (
            criticalItems.slice(0, 5).map(({ item, qty, status }) => {
              const tone: BossTone = status === 'tukendi' ? 'bad' : 'warn'
              return (
                <ListRow
                  key={item.id}
                  href={`/boss-m/stok/kritik?id=${encodeURIComponent(item.id)}`}
                  title={item.name}
                  subtitle={
                    item.minStock > 0 ? `en az ${formatStokQty(item.minStock)} ${item.unit} olmalı` : undefined
                  }
                  value={`${formatStokQty(qty)} ${item.unit}`}
                  valueTone={tone}
                  valueSub={<span className={TONE_TEXT[tone]}>{STOK_STATUS_LABEL[status]}</span>}
                />
              )
            })
          )}
          {criticalItems.length > 5 ? (
            <ListRow
              href="/boss-m/stok/kritik"
              title={<span className="font-semibold text-primary">Tümünü gör ({criticalItems.length})</span>}
            />
          ) : null}
        </ListGroup>
      </section>

      <section>
        <SectionTitle>Stok işlemleri</SectionTitle>
        <ListGroup className="mx-4">
          <ListRow
            icon={Boxes}
            title="Stok listesi"
            subtitle="Bütün malzemeler ve eldeki miktarlar"
            href="/boss-m/stok/liste"
          />
          <ListRow
            icon={TriangleAlert}
            iconTone="warn"
            title="Kritik stok"
            subtitle="Azalan ve biten malzemelerin tamamı"
            href="/boss-m/stok/kritik"
          />
          <ListRow
            icon={ClipboardList}
            iconTone="info"
            title="Sayımlar"
            subtitle={acikSayim > 0 ? `${acikSayim} açık sayım` : 'Envanter sayımları ve farklar'}
            href="/boss-m/stok/sayimlar"
          />
          <ListRow
            icon={ArrowLeftRight}
            title="Transferler"
            subtitle="Şubeler arası mal hareketi"
            href="/boss-m/stok/transferler"
          />
          <ListRow icon={Flame} iconTone="bad" title="Fire" subtitle="Zayi olarak çıkılan mallar" href="/boss-m/stok/fire" />
        </ListGroup>
      </section>
    </main>
  )
}
