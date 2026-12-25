'use client'

import { useState } from 'react'
import { Target } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMMoneyInput } from '@/components/boss/BossMMoneyInput'
import { RingProgress } from '@/components/boss/charts'
import { Card } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import {
  loadSalesTarget,
  SALES_TARGET_CACHE_KEY,
  SALES_TARGET_NONE,
  saveSalesTarget,
  type SalesTargetProgress,
} from '@/lib/boss-hedef'
import { liraTR, parseDisplayMoneyTR } from '@/lib/boss-money'
import { cn } from '@/lib/utils'

function money(n: number): string {
  return liraTR(n, 0)
}

function paceLine(p: SalesTargetProgress): { text: string; tone: string } {
  if (p.pace === 'reached') return { text: 'Hedef aşıldı.', tone: 'text-success' }
  if (p.pace === 'ahead' && p.projected != null) {
    return { text: `Bu hızla ay sonu ${money(p.projected)}; hedefin üzerinde.`, tone: 'text-success' }
  }
  if (p.pace === 'behind' && p.projected != null) {
    return { text: `Bu hızla ay sonu ${money(p.projected)}; hedefin altında.`, tone: 'text-warning' }
  }
  return { text: 'Ay sonu tahmini için birkaç günlük satış gerekiyor.', tone: 'text-muted-foreground' }
}

/** Aylık net satış hedefi: ilerleme çubuğu, ay sonu tahmini, hedefi belirleme. Yalnız bugünün özetinde görünür. */
export function SalesTargetCard() {
  const { data, setData, loading } = useBossLoad(loadSalesTarget, SALES_TARGET_NONE, {
    cacheKey: SALES_TARGET_CACHE_KEY,
    ttlMs: 5 * 60_000,
  })
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (loading || !data.available) return null

  const p = data.progress
  const openSheet = () => {
    setDraft(data.monthlyNetSales ? String(Math.round(data.monthlyNetSales)) : '')
    setError(null)
    setOpen(true)
  }
  const save = async (value: number | null) => {
    if (saving) return
    setSaving(true)
    setError(null)
    const res = await saveSalesTarget(value)
    setSaving(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    setData(res.data)
    setOpen(false)
  }
  const draftAmount = parseDisplayMoneyTR(draft)

  return (
    <>
      {p ? (
        <Card className="mx-4 !w-auto" onClick={openSheet} aria-label="Aylık hedefi düzenle">
          <div className="flex items-center gap-3.5">
            <RingProgress
              percent={p.percent}
              size={76}
              tone={p.pace === 'behind' ? 'warn' : p.pace === 'reached' ? 'good' : 'primary'}
            />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-[0.86rem] font-semibold text-foreground">
                <Target size={15} className="text-primary" aria-hidden />
                Aylık hedef
              </p>
              <p className="mt-1 text-[0.8rem] tabular-nums text-ink-soft">
                {money(p.monthToDate)} / {money(p.target)}
              </p>
              <p className="text-[0.74rem] text-muted-foreground">
                {p.daysLeft > 0 ? `${p.daysLeft} gün kaldı` : 'Ayın son günü'}
              </p>
            </div>
          </div>
          <p className={cn('mt-2.5 text-[0.78rem] font-medium', paceLine(p).tone)}>{paceLine(p).text}</p>
          {p.requiredDaily != null && p.requiredDaily > 0 ? (
            <p className="mt-0.5 text-[0.76rem] text-muted-foreground">
              Hedef için kalan günlerde günlük ortalama {money(p.requiredDaily)} gerekiyor.
            </p>
          ) : null}
        </Card>
      ) : (
        <Card className="mx-4 !w-auto" onClick={openSheet}>
          <div className="flex items-center gap-2.5">
            <Target size={18} className="shrink-0 text-primary" aria-hidden />
            <div className="min-w-0">
              <p className="text-[0.88rem] font-semibold text-foreground">Aylık satış hedefi belirle</p>
              <p className="text-[0.76rem] text-muted-foreground">İlerlemeyi ve ay sonu tahminini burada görün</p>
            </div>
          </div>
        </Card>
      )}

      <BossMBottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Aylık satış hedefi"
        subtitle="Bu şubenin bir aylık net satış hedefi"
        compact
        footer={
          <div className="flex gap-2.5">
            {data.monthlyNetSales ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void save(null)}
                className="h-12 flex-1 rounded-2xl bg-surface-2 text-[0.92rem] font-semibold text-danger disabled:opacity-60"
              >
                Hedefi kaldır
              </button>
            ) : null}
            <button
              type="button"
              disabled={saving || !(draftAmount > 0)}
              onClick={() => void save(draftAmount)}
              className="h-12 flex-1 rounded-2xl bg-primary text-[0.92rem] font-semibold text-primary-foreground disabled:opacity-50"
            >
              {saving ? 'Kaydediliyor…' : 'Kaydet'}
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-2.5 px-4 pb-3">
          <BossMMoneyInput value={draft} onChange={setDraft} autoFocus />
          {error ? (
            <p role="alert" className="rounded-xl bg-danger/10 px-3.5 py-2.5 text-[0.82rem] font-medium text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </BossMBottomSheet>
    </>
  )
}
