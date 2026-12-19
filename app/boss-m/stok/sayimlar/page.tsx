'use client'

import { useState } from 'react'
import { ClipboardCheck, ClipboardList } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, Card, Pill, Segmented, TONE_BAR, TONE_SOFT, type BossTone } from '@/components/boss/ui'
import type { SayimStatus, Sayim, StokWarehouse } from '@/lib/boss-mock'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadSayimlarPage } from '@/lib/boss-page-data'
import { cn } from '@/lib/utils'

function warehouseName(id: string, warehouses: StokWarehouse[]) {
  return warehouses.find((w) => w.id === id)?.name ?? 'Depo'
}

function progressPercent(counted: number, total: number) {
  if (total === 0) return 100
  return Math.round((counted / total) * 100)
}

function SayimCard({ sayim, warehouses }: { sayim: Sayim; warehouses: StokWarehouse[] }) {
  const isOpen = sayim.status === 'Sayımda'
  const tone: BossTone = isOpen ? 'warn' : 'good'
  const Icon = isOpen ? ClipboardList : ClipboardCheck
  const pct = progressPercent(sayim.counted, sayim.total)

  return (
    <Card>
      <div className="flex items-center gap-3.5">
        <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-[0.8rem]', TONE_SOFT[tone])}>
          <Icon size={21} strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.98rem] font-semibold leading-snug text-foreground">
            {warehouseName(sayim.warehouseId, warehouses)}
          </p>
          <p className="mt-0.5 truncate text-[0.78rem] text-muted-foreground">
            {[sayim.date, sayim.createdBy].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Pill tone={tone}>{isOpen ? 'Sürüyor' : 'Tamamlandı'}</Pill>
      </div>

      <div className="mt-3.5 flex items-baseline justify-between gap-3">
        <span className="text-[0.8rem] text-ink-soft tabular-nums">
          {sayim.counted} / {sayim.total} kalem sayıldı
        </span>
        <span className="text-[0.86rem] font-semibold tabular-nums text-foreground">%{pct}</span>
      </div>
      <div className="mt-1.5 h-[0.38rem] overflow-hidden rounded-full bg-surface-2">
        <div className={cn('h-full rounded-full', TONE_BAR[tone])} style={{ width: `${Math.max(2, pct)}%` }} />
      </div>
    </Card>
  )
}

export default function BossMStokSayimlarPage() {
  const { data, loading } = useBossLoad(loadSayimlarPage, {
    sayimlar: [],
    warehouses: [],
    source: 'mock',
  })
  const [activeTab, setActiveTab] = useState<SayimStatus>('Sayımda')

  const filtered = data.sayimlar.filter((s) => s.status === activeTab)
  const acikCount = data.sayimlar.filter((s) => s.status === 'Sayımda').length
  const kapaliCount = data.sayimlar.filter((s) => s.status === 'Kapalı').length

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader title="Sayımlar" showBack />

      <Segmented<SayimStatus>
        className="mx-4"
        value={activeTab}
        onChange={setActiveTab}
        options={[
          { id: 'Sayımda', label: `Süren (${acikCount})` },
          { id: 'Kapalı', label: `Tamamlanan (${kapaliCount})` },
        ]}
      />

      {loading ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(3)].map((_, i) => (
            <Bone key={i} className="h-[7.2rem] rounded-2xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <BossMEmptyState
          icon={ClipboardList}
          title={activeTab === 'Sayımda' ? 'Süren sayım yok' : 'Tamamlanan sayım yok'}
          description="Sayımlar yönetim panelinden başlatılır, durumu buradan izlenir."
        />
      ) : (
        <div className="mx-4 flex flex-col gap-2.5">
          {filtered.map((sayim) => (
            <SayimCard key={sayim.id} sayim={sayim} warehouses={data.warehouses} />
          ))}
        </div>
      )}
    </main>
  )
}
