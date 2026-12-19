'use client'

import { useState } from 'react'
import { Receipt } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { Bone, ListGroup, ListRow, SectionTitle, type BossTone } from '@/components/boss/ui'
import type { ZReport } from '@/lib/boss-mock'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadZReportsPage } from '@/lib/boss-page-data'
import { formatMoneyTR } from '@/lib/boss-money'

const hasAmount = (label: string) => parseInt(label.replace(/\D/g, ''), 10) > 0
const isDiff = (n: number) => Math.abs(n) > 0.009

/** Z raporu ayrıntısı — alttan açılan pencere. */
function ZDetailSheet({ report, onClose }: { report: ZReport; onClose: () => void }) {
  const rows: Array<{ label: string; value: string; tone?: BossTone }> = [
    ...(report.cashier ? [{ label: 'Kasiyer', value: report.cashier }] : []),
    { label: 'Kasa', value: report.terminal },
    { label: 'Kapanış', value: `${report.date} · ${report.time}` },
    ...(report.discountTotal ? [{ label: 'İndirim', value: report.discountTotal }] : []),
    ...(report.compTotal ? [{ label: 'İkram', value: report.compTotal }] : []),
    ...(report.lossTotal ? [{ label: 'Zayi', value: report.lossTotal }] : []),
    {
      label: 'İptal',
      value: report.cancelTotal,
      tone: hasAmount(report.cancelTotal) ? ('bad' as const) : undefined,
    },
    {
      label: 'Kasa sayım farkı',
      value: `₺${formatMoneyTR(report.cashCountDifference, 2)}`,
      tone: isDiff(report.cashCountDifference) ? ('warn' as const) : undefined,
    },
    {
      label: 'Nakit vardiya farkı',
      value: `₺${formatMoneyTR(report.cashShiftVariance, 2)}`,
      tone: isDiff(report.cashShiftVariance) ? ('warn' as const) : undefined,
    },
  ]

  return (
    <BossMBottomSheet open title={/^Z/i.test(report.zNo) ? `${report.zNo} raporu` : `Z raporu ${report.zNo}`} subtitle={`${report.date} · ${report.time}`} onClose={onClose}>
      <div className="rounded-2xl bg-surface-2/70 p-4">
        <p className="text-[0.8rem] font-medium text-muted-foreground">Toplam ciro</p>
        <p className="mt-1 text-[2rem] font-bold leading-tight tracking-tight tabular-nums text-foreground">
          {report.total}
        </p>
      </div>
      <div className="mt-3 overflow-hidden rounded-2xl bg-surface-2/70 [&>*+*]:border-t [&>*+*]:border-border/70">
        {rows.map((r) => (
          <ListRow key={r.label} title={r.label} value={r.value} valueTone={r.tone ?? 'neutral'} />
        ))}
      </div>
      <p className="px-1 pt-3 text-[0.76rem] leading-relaxed text-muted-foreground">
        Z raporu gün sonu kasa fişidir, değiştirilemez.
      </p>
    </BossMBottomSheet>
  )
}

export default function BossMZRaporlarPage() {
  const { data, loading } = useBossLoad(loadZReportsPage, {
    reports: [],
    source: 'mock',
  })
  const [selected, setSelected] = useState<ZReport | null>(null)
  const list = data.reports

  // Güne göre grupla
  const grouped = list.reduce<Record<string, ZReport[]>>((acc, r) => {
    if (!acc[r.date]) acc[r.date] = []
    acc[r.date].push(r)
    return acc
  }, {})

  return (
    <main className="flex flex-col gap-3 pb-8">
      {selected ? <ZDetailSheet report={selected} onClose={() => setSelected(null)} /> : null}

      <BossMPageHeader title="Z raporları" subtitle="Gün sonu kasa kapanışları" showBack />

      {loading && list.length === 0 ? (
        <div className="flex flex-col gap-2.5 px-4">
          {[...Array(4)].map((_, i) => (
            <Bone key={i} className="h-[3.8rem] !rounded-2xl" />
          ))}
        </div>
      ) : null}

      {!loading && list.length === 0 ? (
        <BossMEmptyState
          icon={Receipt}
          title="Henüz Z raporu yok"
          description="Kasada gün sonu alındığında burada görünür."
        />
      ) : null}

      {Object.entries(grouped).map(([date, reports]) => (
        <section key={date} className="flex flex-col">
          <SectionTitle>{date}</SectionTitle>
          <ListGroup className="mx-4">
            {reports.map((r) => {
              const cancel = hasAmount(r.cancelTotal)
              const variance = isDiff(r.cashShiftVariance)
              const notes = [
                r.time,
                r.cashier || null,
                r.terminal,
              ].filter(Boolean)
              return (
                <ListRow
                  key={r.id}
                  icon={Receipt}
                  iconTone={variance || cancel ? 'warn' : 'primary'}
                  title={/^Z/i.test(r.zNo) ? r.zNo : `Z ${r.zNo}`}
                  subtitle={notes.join(' · ')}
                  value={r.total}
                  valueSub={
                    variance ? (
                      <span className="font-medium text-warning">
                        Kasa {r.cashShiftVariance < 0 ? 'açığı' : 'fazlası'}
                      </span>
                    ) : cancel ? (
                      <span className="font-medium text-danger">{r.cancelTotal} iptal</span>
                    ) : undefined
                  }
                  onClick={() => setSelected(r)}
                />
              )
            })}
          </ListGroup>
        </section>
      ))}

      <section className="flex flex-col pt-1">
        <SectionTitle>İlgili</SectionTitle>
        <ListGroup className="mx-4">
          <ListRow title="Nakit vardiyalar" subtitle="Çekmece teslimi, kasa açığı ve fazlası" href="/boss-m/raporlar/vardiya" />
          <ListRow title="Puantaj" subtitle="Personelin giriş çıkış saatleri" href="/boss-m/personel/puantaj" />
        </ListGroup>
      </section>
    </main>
  )
}
