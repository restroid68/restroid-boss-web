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
import type { StokItem } from '@/lib/boss-mock'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadStokHub } from '@/lib/boss-page-data'
import { cn } from '@/lib/utils'

const STATUS_LABEL: Record<StokItem['status'], string> = {
  normal: 'Yeterli',
  kritik: 'Azaldı',
  tukendi: 'Tükendi',
}

function warehouseName(id: string, warehouses: { id: string; name: string }[]) {
  return warehouses.find((w) => w.id === id)?.name ?? ''
}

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

const ALL_WAREHOUSES = 'Tümü'

export default function BossMStokPage() {
  const { data, loading, updatedAt, refreshing } = useBossLoad(
    loadStokHub,
    {
      warehouses: [],
      items: [],
      kpi: { toplamDeger: '—', kritikAdet: 0, bugunFireTutar: '—', acikSayim: 0 },
      source: 'mock',
    },
    { cacheKey: 'page:stok-shell', ttlMs: 45_000 },
  )
  const [warehouse, setWarehouse] = useState(ALL_WAREHOUSES)

  const warehouseChips = [ALL_WAREHOUSES, ...data.warehouses.map((w) => w.name)]
  const kpi = data.kpi

  const allCritical = data.items.filter((i) => i.status === 'kritik' || i.status === 'tukendi')
  const criticalItems = allCritical.filter(
    (i) => warehouse === ALL_WAREHOUSES || warehouseName(i.warehouseId, data.warehouses) === warehouse,
  )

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
          value={kpi.toplamDeger}
          hint="Depodaki malın tutarı"
          icon={Boxes}
          tone="primary"
        />
        <StatCard
          label="Azalan ve biten"
          value={kpi.kritikAdet}
          hint={kpi.kritikAdet > 0 ? 'Sipariş verilmeli' : 'Eksik malzeme yok'}
          icon={TriangleAlert}
          tone="warn"
          valueTone={kpi.kritikAdet > 0 ? 'warn' : 'neutral'}
          href="/boss-m/stok/kritik"
        />
        <StatCard
          label="Bugünkü fire"
          value={kpi.bugunFireTutar}
          hint="Zayi ve stok çıkışı"
          icon={Flame}
          tone="bad"
          href="/boss-m/stok/fire"
        />
        <StatCard
          label="Açık sayım"
          value={kpi.acikSayim}
          hint={kpi.acikSayim > 0 ? 'Tamamlanmayı bekliyor' : 'Bekleyen sayım yok'}
          icon={ClipboardList}
          tone="info"
          href="/boss-m/stok/sayimlar"
        />
      </div>

      <section>
        <SectionTitle
          action={
            allCritical.length > 0 ? (
              <span className="text-[0.74rem] font-medium text-muted-foreground">{allCritical.length} malzeme</span>
            ) : undefined
          }
        >
          Azalan ve biten malzemeler
        </SectionTitle>

        {warehouseChips.length > 2 ? (
          <ChipRow
            className="mb-2.5"
            value={warehouse}
            onChange={setWarehouse}
            options={warehouseChips.map((w) => ({ id: w, label: w }))}
          />
        ) : null}

        <ListGroup className="mx-4">
          {criticalItems.length === 0 ? (
            <ListRow
              icon={PackageCheck}
              iconTone="good"
              title="Eksik malzeme yok"
              subtitle={
                warehouse === ALL_WAREHOUSES ? 'Bütün malzemeler yeterli düzeyde.' : 'Bu depoda stok uyarısı yok.'
              }
            />
          ) : (
            criticalItems.slice(0, 5).map((item) => {
              const tone: BossTone = item.status === 'tukendi' ? 'bad' : 'warn'
              return (
                <ListRow
                  key={item.id}
                  href={`/boss-m/stok/kritik?id=${item.id}`}
                  title={item.name}
                  subtitle={warehouseName(item.warehouseId, data.warehouses) || undefined}
                  value={`${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(item.stock)} ${item.unit}`}
                  valueTone={tone}
                  valueSub={<span className={TONE_TEXT[tone]}>{STATUS_LABEL[item.status]}</span>}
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
            subtitle={kpi.acikSayim > 0 ? `${kpi.acikSayim} açık sayım` : 'Envanter sayımları ve farklar'}
            href="/boss-m/stok/sayimlar"
          />
          <ListRow
            icon={ArrowLeftRight}
            title="Transferler"
            subtitle="Depolar arası mal hareketi"
            href="/boss-m/stok/transferler"
          />
          <ListRow icon={Flame} iconTone="bad" title="Fire" subtitle="Zayi ve stok çıkışları" href="/boss-m/stok/fire" />
        </ListGroup>
      </section>
    </main>
  )
}
