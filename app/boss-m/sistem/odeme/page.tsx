'use client'

import { CreditCard } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, ListGroup, ListRow, Pill } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadOdemePage } from '@/lib/boss-page-data'

export default function BossMOdemeTurleriPage() {
  const { data, loading } = useBossLoad(loadOdemePage, { payments: [], source: 'mock' })
  const active = data.payments.filter((p) => p.active).length

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader
        title="Ödeme türleri"
        subtitle={data.payments.length ? `${active} açık · ${data.payments.length} kayıt` : undefined}
        showBack
      />

      {loading ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(4)].map((_, i) => (
            <Bone key={i} className="h-[3.4rem] rounded-2xl" />
          ))}
        </div>
      ) : data.payments.length === 0 ? (
        <BossMEmptyState icon={CreditCard} title="Ödeme türü yok" description="Tanımlı ödeme yöntemi bulunamadı." />
      ) : (
        <ListGroup className="mx-4">
          {data.payments.map((p) => (
            <ListRow
              key={p.id}
              icon={CreditCard}
              iconTone={p.active ? 'info' : 'neutral'}
              title={<span className={p.active ? undefined : 'text-muted-foreground'}>{p.name}</span>}
              value={<Pill tone={p.active ? 'good' : 'neutral'}>{p.active ? 'Açık' : 'Kapalı'}</Pill>}
            />
          ))}
        </ListGroup>
      )}
    </main>
  )
}
