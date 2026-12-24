'use client'

import { ChevronRight } from 'lucide-react'
import { Card, Pill, TONE_BAR } from '@/components/boss/ui'
import { formatBossRate, type BossBranchSummaryNumbers } from '@/lib/boss-branches'
import { formatMoneyTR, liraTR } from '@/lib/boss-money'
import { cn } from '@/lib/utils'

const count = (n: number) => Math.round(n).toLocaleString('tr-TR')

function Stat({ label, value, sub, bad }: { label: string; value: string; sub?: string; bad?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[0.7rem] text-muted-foreground">{label}</p>
      <p className={cn('truncate text-[0.9rem] font-semibold tabular-nums', bad ? 'text-danger' : 'text-foreground')}>
        {value}
      </p>
      {sub ? <p className="truncate text-[0.68rem] text-muted-foreground">{sub}</p> : null}
    </div>
  )
}

/** İptal + ikram + indirim kırılımı; indirim okunamadıysa belirtilir. */
function lossBreakdown(n: BossBranchSummaryNumbers): string {
  const parts = [`İptal ${formatMoneyTR(n.cancelAmount)}`, `İkram ${formatMoneyTR(n.complimentaryAmount)}`]
  parts.push(n.discountAmount == null ? 'İndirim okunamadı' : `İndirim ${formatMoneyTR(n.discountAmount)}`)
  return parts.join(' · ')
}

type Props = {
  title: string
  numbers: BossBranchSummaryNumbers
  /** Toplam net satıştaki pay (0-1); verilirse pay çubuğu çizilir. */
  share?: number | null
  rank?: number
  current?: boolean
  /** Şubenin verisi okunamadı. */
  failed?: boolean
  busy?: boolean
  disabled?: boolean
  onClick?: () => void
}

/** Şube karşılaştırma kartı; toplam satırı için de kullanılır (`share` verilmez). */
export function BossBranchCompareCard({ title, numbers, share, rank, current, failed, busy, disabled, onClick }: Props) {
  const tappable = Boolean(onClick) && !disabled
  return (
    <Card
      onClick={tappable ? onClick : undefined}
      className={cn(disabled && !busy && 'opacity-50')}
      aria-label={onClick ? `${title} şubesine geç` : undefined}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[0.98rem] font-semibold text-foreground">
              {rank ? <span className="mr-1.5 text-muted-foreground">{rank}.</span> : null}
              {title}
            </span>
            {current ? (
              <Pill tone="primary" className="shrink-0">
                Seçili
              </Pill>
            ) : null}
          </p>
          {busy ? <p className="mt-0.5 text-[0.74rem] text-muted-foreground">Şubeye geçiliyor…</p> : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {failed ? (
            <span className="text-[0.82rem] font-medium text-muted-foreground">Veri alınamadı</span>
          ) : (
            <span className="text-[1.05rem] font-bold tabular-nums text-foreground">{liraTR(numbers.netSales)}</span>
          )}
          {onClick ? <ChevronRight size={17} className="-mr-1 text-muted-foreground/60" /> : null}
        </div>
      </div>

      {failed ? null : (
        <>
          {share != null ? (
            <div className="mt-2.5 flex items-center gap-2.5">
              <div className="h-[0.38rem] min-w-0 flex-1 overflow-hidden rounded-full bg-surface-2">
                <div
                  className={cn('h-full rounded-full', TONE_BAR.primary)}
                  style={{ width: `${Math.max(2, Math.min(100, share * 100))}%` }}
                />
              </div>
              <span className="shrink-0 text-[0.74rem] font-semibold tabular-nums text-ink-soft">
                {formatBossRate(share)}
              </span>
            </div>
          ) : null}

          <div className="mt-3 grid grid-cols-4 gap-2 text-left">
            <Stat label="Adisyon" value={count(numbers.orderCount)} />
            <Stat label="Misafir" value={count(numbers.guestCount)} />
            <Stat label="Ort. adisyon" value={numbers.avgTicket == null ? '—' : formatMoneyTR(numbers.avgTicket)} />
            <Stat
              label="Kayıp"
              value={formatMoneyTR(numbers.lossAmount)}
              sub={numbers.lossRate == null ? undefined : `Satışın ${formatBossRate(numbers.lossRate)}`}
              bad={numbers.lossAmount > 0}
            />
          </div>
          <p className="mt-2 truncate text-left text-[0.72rem] text-muted-foreground">{lossBreakdown(numbers)}</p>
          {numbers.openOrdersTotal > 0 ? (
            <p className="mt-0.5 truncate text-left text-[0.72rem] text-muted-foreground">
              Açık adisyonlar: {formatMoneyTR(numbers.openOrdersTotal)} (net satışa dahil değil)
            </p>
          ) : null}
        </>
      )}
    </Card>
  )
}
