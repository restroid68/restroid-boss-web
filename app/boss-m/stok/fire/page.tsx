'use client'

import { useState } from 'react'
import { Flame } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, Card, ListGroup, ListRow, SectionTitle, Segmented } from '@/components/boss/ui'
import type { FirePeriod, FireEntry, StokWarehouse } from '@/lib/boss-mock'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadFirePage } from '@/lib/boss-page-data'
import { liraTR, parseDisplayMoneyTR } from '@/lib/boss-money'

function warehouseName(id: string, warehouses: StokWarehouse[]) {
  return warehouses.find((w) => w.id === id)?.name ?? ''
}

const PERIODS: Array<{ id: FirePeriod; label: string }> = [
  { id: 'Bugün', label: 'Bugün' },
  { id: '7 Gün', label: 'Son 7 gün' },
  { id: '30 Gün', label: 'Son 30 gün' },
]

function totalAmount(entries: FireEntry[]): string {
  const total = entries.reduce((sum, e) => sum + parseDisplayMoneyTR(e.amount), 0)
  return liraTR(total)
}

export default function BossMStokFirePage() {
  const { data, loading } = useBossLoad(loadFirePage, {
    byPeriod: { 'Bugün': [], '7 Gün': [], '30 Gün': [] },
    warehouses: [],
    source: 'mock',
  })
  const [period, setPeriod] = useState<FirePeriod>('Bugün')
  const entries = data.byPeriod[period] ?? []
  const periodLabel = PERIODS.find((p) => p.id === period)?.label ?? ''

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader title="Fire" subtitle="Zayi ve stok çıkışları" showBack />

      <Segmented<FirePeriod> className="mx-4" value={period} onChange={setPeriod} options={PERIODS} />

      {loading ? (
        <div className="mx-4 flex flex-col gap-2.5">
          <Bone className="h-[5.6rem] rounded-2xl" />
          {[...Array(4)].map((_, i) => (
            <Bone key={i} className="h-[3.8rem] rounded-2xl" />
          ))}
        </div>
      ) : (
        <>
          <Card className="mx-4">
            <p className="text-[0.8rem] text-muted-foreground">{periodLabel} fire tutarı</p>
            <p
              className={
                'mt-1 text-right text-[1.9rem] font-bold leading-none tracking-tight tabular-nums ' +
                (entries.length > 0 ? 'text-danger' : 'text-foreground')
              }
            >
              {totalAmount(entries)}
            </p>
            <p className="mt-2 text-right text-[0.78rem] text-muted-foreground">
              {entries.length > 0 ? `${entries.length} kayıt` : 'Bu dönemde fire girilmedi'}
            </p>
          </Card>

          {entries.length === 0 ? (
            <BossMEmptyState icon={Flame} title="Fire kaydı yok" description="Bu dönemde kayıt bulunmuyor." />
          ) : (
            <section>
              <SectionTitle>Kayıtlar</SectionTitle>
              <ListGroup className="mx-4">
                {entries.map((entry) => {
                  const depo = warehouseName(entry.warehouseId, data.warehouses)
                  return (
                    <ListRow
                      key={entry.id}
                      icon={Flame}
                      iconTone="bad"
                      title={entry.name}
                      subtitle={[`${entry.qty} ${entry.unit}`, depo, entry.reason].filter(Boolean).join(' · ')}
                      value={entry.amount}
                      valueTone="bad"
                      valueSub={entry.date}
                    />
                  )
                })}
              </ListGroup>
            </section>
          )}
        </>
      )}
    </main>
  )
}
