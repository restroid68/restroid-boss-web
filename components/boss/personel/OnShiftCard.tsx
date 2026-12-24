'use client'

import { useCallback, useMemo } from 'react'
import { UserCheck } from 'lucide-react'
import { Card } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { formatBossEventTime } from '@/lib/boss-notifications'
import { currentBossYearMonth, loadTimesheetMonth, type TimesheetMonthData } from '@/lib/boss-personel-data'

/** Girişi bundan eski olup hâlâ açık duran kayıt "mesaide" değil, unutulmuş çıkıştır. */
const MAX_SHIFT_MS = 18 * 60 * 60_000

/** Şu an mesaide olanlar: bugünün açık (çıkışı girilmemiş) puantaj kayıtları. */
export function OnShiftCard() {
  const yearMonth = currentBossYearMonth()
  const loader = useCallback(() => loadTimesheetMonth(yearMonth), [yearMonth])
  const fallback = useMemo<TimesheetMonthData>(
    () => ({ yearMonth, entries: [], people: [], source: 'mock' }),
    [yearMonth],
  )
  // Puantaj ekranıyla aynı önbellek anahtarı: ikinci bir istek atılmaz.
  const { data, loading, updatedAt } = useBossLoad(loader, fallback, {
    cacheKey: `page:puantaj:${yearMonth}`,
    ttlMs: 30_000,
  })

  const onShift = useMemo(() => {
    const now = updatedAt ?? Date.now()
    const seen = new Set<string>()
    return data.entries
      .filter((e) => {
        if (e.endedAt) return false
        const started = Date.parse(e.startedAt)
        if (!Number.isFinite(started) || now - started > MAX_SHIFT_MS || started > now + 60_000) return false
        const key = e.personnelId || e.personnelName
        if (!key || seen.has(key)) return false
        seen.add(key)
        return true
      })
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
  }, [data.entries, updatedAt])

  if (loading || data.source !== 'api' || data.yearMonth !== yearMonth) return null
  // Şube puantaj kullanmıyorsa (bu ay hiç kayıt yok) kart gösterilmez.
  if (data.entries.length === 0) return null

  return (
    <Card className="mx-4" href="/boss-m/personel/puantaj">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-[0.86rem] font-semibold text-foreground">
          <UserCheck size={16} className="text-success" aria-hidden />
          Şu an mesaide
        </span>
        <span className="text-[0.86rem] font-bold tabular-nums text-foreground">{onShift.length} kişi</span>
      </div>
      {onShift.length > 0 ? (
        <p className="mt-2 text-[0.8rem] leading-relaxed text-ink-soft">
          {onShift
            .slice(0, 8)
            .map((e) => `${e.personnelName || 'Personel'} (${formatBossEventTime(e.startedAt)})`)
            .join(', ')}
          {onShift.length > 8 ? ` ve ${onShift.length - 8} kişi daha` : ''}
        </p>
      ) : (
        <p className="mt-2 text-[0.8rem] text-muted-foreground">Giriş yapmış ve çıkışı girilmemiş personel yok.</p>
      )}
    </Card>
  )
}
