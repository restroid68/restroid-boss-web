'use client'

import { Donut } from '@/components/boss/charts'
import { Card, CardHead } from '@/components/boss/ui'
import type { PaymentSlice } from '@/lib/boss-mock'

interface BossMPaymentDonutProps {
  slices: PaymentSlice[]
  total: string
}

/** Ödeme dağılımı: halka grafik, yanında her türün payı ve tutarı yazılı. */
export function BossMPaymentDonut({ slices, total }: BossMPaymentDonutProps) {
  const usable = slices.filter((s) => Number.isFinite(s.value) && s.value > 0)

  return (
    <Card className="mx-4">
      <CardHead title="Ödeme dağılımı" hint="Bugün tahsil edilen" />
      {usable.length === 0 ? (
        <p className="py-3 text-[0.86rem] text-muted-foreground">Bugün henüz tahsilat yok.</p>
      ) : (
        <Donut
          slices={usable.map((s) => ({ key: s.label, label: s.label, value: s.value, valueLabel: s.amount }))}
          total={total}
          totalLabel="Tahsilat"
        />
      )}
    </Card>
  )
}
