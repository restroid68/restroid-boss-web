'use client'

import { LayoutGrid } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, ListGroup, ListRow } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadSalonPage } from '@/lib/boss-page-data'

export default function BossMSalonPage() {
  const { data, loading } = useBossLoad(loadSalonPage, {
    salons: [],
    totalTables: 0,
    source: 'mock',
  })

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader
        title="Salon ve masalar"
        subtitle={data.salons.length ? `${data.salons.length} salon · ${data.totalTables} masa` : undefined}
        showBack
      />

      {loading ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(3)].map((_, i) => (
            <Bone key={i} className="h-[3.6rem] rounded-2xl" />
          ))}
        </div>
      ) : data.salons.length === 0 ? (
        <BossMEmptyState icon={LayoutGrid} title="Salon yok" description="Salon tanımı bulunamadı." />
      ) : (
        <ListGroup className="mx-4">
          {data.salons.map((s) => (
            <ListRow
              key={s.id}
              icon={LayoutGrid}
              iconTone="warn"
              title={s.name}
              subtitle={s.capacity ? `${s.capacity} kişilik` : undefined}
              value={`${s.tableCount} masa`}
            />
          ))}
        </ListGroup>
      )}
    </main>
  )
}
