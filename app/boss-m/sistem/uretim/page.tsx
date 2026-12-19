'use client'

import { ChefHat } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, ListGroup, ListRow, Pill } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadUretimPage } from '@/lib/boss-page-data'

export default function BossMUretimPage() {
  const { data, loading } = useBossLoad(loadUretimPage, { areas: [], source: 'mock' })

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader
        title="Üretim yerleri"
        subtitle={data.areas.length ? `${data.areas.length} kayıt` : undefined}
        showBack
      />

      {loading ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(3)].map((_, i) => (
            <Bone key={i} className="h-[3.4rem] rounded-2xl" />
          ))}
        </div>
      ) : data.areas.length === 0 ? (
        <BossMEmptyState icon={ChefHat} title="Üretim yeri yok" description="Tanımlı üretim alanı bulunamadı." />
      ) : (
        <ListGroup className="mx-4">
          {data.areas.map((a) => (
            <ListRow
              key={a.id}
              icon={ChefHat}
              iconTone={a.active ? 'bad' : 'neutral'}
              title={<span className={a.active ? undefined : 'text-muted-foreground'}>{a.name}</span>}
              value={<Pill tone={a.active ? 'good' : 'neutral'}>{a.active ? 'Açık' : 'Kapalı'}</Pill>}
            />
          ))}
        </ListGroup>
      )}
    </main>
  )
}
