'use client'

import { BarList, Card, CardHead } from '@/components/boss/ui'
import type { PaymentSlice } from '@/lib/boss-mock'

interface BossMPaymentDonutProps {
  slices: PaymentSlice[]
  total: string
}

/**
 * Ödeme dağılımı — pasta yerine büyükten küçüğe sıralı çubuklar
 * (küçük ekranda dilim okumak zor; çubukta tutar ve pay yan yana görünür).
 */
export function BossMPaymentDonut({ slices, total }: BossMPaymentDonutProps) {
  const usable = slices
    .filter((s) => Number.isFinite(s.value) && s.value > 0)
    .sort((a, b) => b.value - a.value)
  const top = usable[0]?.value ?? 0

  return (
    <Card className="mx-4">
      <CardHead title="Ödeme dağılımı" hint="Bugün tahsil edilen" right={total} />
      {usable.length === 0 ? (
        <p className="py-3 text-[0.86rem] text-muted-foreground">Bugün henüz tahsilat yok.</p>
      ) : (
        <BarList
          rows={usable.map((s) => ({
            key: s.label,
            label: s.label,
            valueLabel: s.amount,
            share: top > 0 ? (s.value / top) * 100 : 0,
            sub: `%${s.value.toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`,
          }))}
        />
      )}
    </Card>
  )
}
