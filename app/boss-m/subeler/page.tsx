'use client'

import { useCallback, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Store } from 'lucide-react'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossBranchCompareCard } from '@/components/boss/sube/BossBranchCompareCard'
import { Donut } from '@/components/boss/charts'
import { Bone, Card, CardHead, SectionTitle, Segmented, UpdatedAt } from '@/components/boss/ui'
import { liraTR } from '@/lib/boss-money'
import { useBossLoad } from '@/hooks/use-boss-load'
import {
  BOSS_BRANCH_PERIODS,
  BOSS_BRANCH_SUMMARY_FALLBACK,
  bossBranchPeriodRange,
  loadBossBranchSummary,
  switchBossBranch,
  type BossBranchPeriod,
  type BossBranchSummaryRow,
} from '@/lib/boss-branches'
import { formatBossDayChip } from '@/lib/boss-wall-clock'

function periodLabel(period: BossBranchPeriod): string {
  const { fromDay, toDay } = bossBranchPeriodRange(period)
  return fromDay === toDay ? formatBossDayChip(toDay) : `${formatBossDayChip(fromDay)} – ${formatBossDayChip(toDay)}`
}

export default function BossSubelerPage() {
  const router = useRouter()
  const [period, setPeriod] = useState<BossBranchPeriod>('gun')
  const [busyCode, setBusyCode] = useState<string | null>(null)
  const [switchError, setSwitchError] = useState<string | null>(null)

  const loader = useCallback(() => loadBossBranchSummary(period), [period])
  const { data, loading, updatedAt, refreshing } = useBossLoad(loader, BOSS_BRANCH_SUMMARY_FALLBACK, {
    // Dönem aralığı anahtarda: gün değişince dünün "bugün"ü gösterilmez.
    cacheKey: `page:subeler:${period}:${bossBranchPeriodRange(period).toDay}`,
    ttlMs: 60_000,
  })

  const openBranch = async (row: BossBranchSummaryRow) => {
    if (busyCode) return
    setSwitchError(null)
    setBusyCode(row.code)
    const ok = await switchBossBranch({ code: row.code, name: row.name })
    if (!ok) {
      setBusyCode(null)
      setSwitchError(`${row.name} şubesine geçilemedi. Tekrar deneyin.`)
      return
    }
    router.push('/boss-m/ana')
  }

  const multi = data.rows.length > 1

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader title="Şubeler" showBack />

      <div className="mx-4 flex flex-col gap-1.5">
        <Segmented options={BOSS_BRANCH_PERIODS} value={period} onChange={setPeriod} />
        <div className="flex items-center justify-between px-1">
          <span className="text-[0.74rem] text-muted-foreground">{periodLabel(period)}</span>
          <UpdatedAt at={updatedAt} refreshing={refreshing && !loading} />
        </div>
      </div>

      {switchError ? (
        <p role="alert" className="mx-4 rounded-[0.8rem] bg-danger/10 px-3.5 py-2.5 text-[0.82rem] font-medium text-danger">
          {switchError}
        </p>
      ) : null}

      {loading ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(4)].map((_, i) => (
            <Bone key={i} className="h-[8.5rem] rounded-2xl" />
          ))}
        </div>
      ) : data.rows.length === 0 ? (
        <BossMEmptyState
          icon={Store}
          title="Gösterilecek şube yok"
          description="Hesabınıza bağlı bir şube bulunamadı."
        />
      ) : (
        <>
          {multi ? (
            <section>
              <SectionTitle>Toplam</SectionTitle>
              <div className="mx-4 flex flex-col gap-2">
                <BossBranchCompareCard title={`${data.rows.length} şube`} numbers={data.totals} />
                {data.partial ? (
                  <p role="alert" className="rounded-[0.8rem] bg-warning/12 px-3.5 py-2.5 text-[0.8rem] font-medium text-warning">
                    Bazı şubelerin verisi alınamadı; toplam bu şubeleri içermiyor.
                  </p>
                ) : null}
              </div>
            </section>
          ) : null}

          <section>
            <SectionTitle>{multi ? 'Net satışa göre' : 'Şube'}</SectionTitle>
            {multi && data.rows.filter((r) => !r.failed && r.netSales > 0).length > 1 ? (
              <Card className="mx-4 mb-2.5">
                <CardHead title="Şubelerin satıştaki payı" />
                <Donut
                  slices={data.rows
                    .filter((r) => !r.failed && r.netSales > 0)
                    .map((r) => ({ key: r.code, label: r.name, value: r.netSales, valueLabel: liraTR(r.netSales) }))}
                  format={liraTR}
                  totalLabel="Net satış"
                />
              </Card>
            ) : null}
            <div className="mx-4 flex flex-col gap-2.5">
              {data.rows.map((row, i) => (
                <BossBranchCompareCard
                  key={row.code}
                  title={row.name}
                  numbers={row}
                  share={multi ? row.share : undefined}
                  rank={multi && !row.failed ? i + 1 : undefined}
                  current={row.isCurrent}
                  failed={row.failed}
                  busy={busyCode === row.code}
                  disabled={busyCode != null}
                  onClick={() => void openBranch(row)}
                />
              ))}
            </div>
            <p className="px-5 pt-2.5 text-[0.74rem] leading-relaxed text-muted-foreground">
              Bir şubeye dokununca o şubeye geçilir ve özet ekranı açılır. Kayıp: iptal, ikram ve indirim toplamı.
            </p>
          </section>
        </>
      )}
    </main>
  )
}
