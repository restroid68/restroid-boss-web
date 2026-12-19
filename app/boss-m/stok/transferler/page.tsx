'use client'

import { useState } from 'react'
import { ArrowLeftRight, ArrowRight, CheckCircle2, Clock, Truck, type LucideIcon } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, Card, Pill, Segmented, TONE_SOFT, type BossTone } from '@/components/boss/ui'
import type { TransferStatus, StokTransfer, StokWarehouse } from '@/lib/boss-mock'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadTransfersPage } from '@/lib/boss-page-data'
import { cn } from '@/lib/utils'

function warehouseName(id: string, warehouses: StokWarehouse[]) {
  const hit = warehouses.find((w) => w.id === id)?.name
  if (hit) return hit
  // Sunucu depo adını doğrudan gönderebilir; iç kimlik gibi görünmüyorsa onu göster.
  return id && id !== '—' && !/^[0-9a-f-]{16,}$/i.test(id) && !/^\d+$/.test(id) ? id : 'Depo'
}

const TAB_OPTIONS: TransferStatus[] = ['Bekleyen', 'Yolda', 'Tamamlanan']

const STATUS_CONFIG: Record<TransferStatus, { icon: LucideIcon; tone: BossTone }> = {
  Bekleyen: { icon: Clock, tone: 'warn' },
  Yolda: { icon: Truck, tone: 'info' },
  Tamamlanan: { icon: CheckCircle2, tone: 'good' },
}

// Sunucu tarafında onay API'si yok — durum salt okunur rozet olarak gösterilir
function TransferCard({
  transfer,
  warehouses,
}: {
  transfer: StokTransfer
  warehouses: StokWarehouse[]
}) {
  const cfg = STATUS_CONFIG[transfer.status]
  const StatusIcon = cfg.icon

  return (
    <Card>
      <div className="flex items-center gap-3.5">
        <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-[0.8rem]', TONE_SOFT[cfg.tone])}>
          <StatusIcon size={21} strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-1.5 text-[0.98rem] font-semibold leading-snug text-foreground">
            <span className="truncate">{warehouseName(transfer.fromWarehouseId, warehouses)}</span>
            <ArrowRight size={15} className="shrink-0 text-muted-foreground" />
            <span className="truncate">{warehouseName(transfer.toWarehouseId, warehouses)}</span>
          </p>
          <p className="mt-0.5 truncate text-[0.78rem] text-muted-foreground">
            {[`${transfer.itemCount} kalem`, transfer.time].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Pill tone={cfg.tone}>{transfer.status}</Pill>
      </div>
      {transfer.note ? (
        <p className="mt-3 rounded-[0.7rem] bg-surface-2 px-3 py-2 text-[0.8rem] leading-snug text-ink-soft">
          {transfer.note}
        </p>
      ) : null}
    </Card>
  )
}

export default function BossMStokTransferlerPage() {
  const { data, loading } = useBossLoad(loadTransfersPage, {
    transfers: [],
    warehouses: [],
    source: 'mock',
  })
  const [activeTab, setActiveTab] = useState<TransferStatus>('Bekleyen')

  const counts: Record<TransferStatus, number> = {
    Bekleyen: data.transfers.filter((t) => t.status === 'Bekleyen').length,
    Yolda: data.transfers.filter((t) => t.status === 'Yolda').length,
    Tamamlanan: data.transfers.filter((t) => t.status === 'Tamamlanan').length,
  }

  const filtered = data.transfers.filter((t) => t.status === activeTab)

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader title="Transferler" subtitle="Depolar arası mal hareketi" showBack />

      <Segmented<TransferStatus>
        className="mx-4"
        value={activeTab}
        onChange={setActiveTab}
        options={TAB_OPTIONS.map((t) => ({ id: t, label: counts[t] > 0 ? `${t} (${counts[t]})` : t }))}
      />

      {loading ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(3)].map((_, i) => (
            <Bone key={i} className="h-[4.6rem] rounded-2xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <BossMEmptyState icon={ArrowLeftRight} title="Transfer yok" description="Bu durumda kayıt bulunmuyor." />
      ) : (
        <div className="mx-4 flex flex-col gap-2.5">
          {filtered.map((transfer) => (
            <TransferCard key={transfer.id} transfer={transfer} warehouses={data.warehouses} />
          ))}
        </div>
      )}
    </main>
  )
}
