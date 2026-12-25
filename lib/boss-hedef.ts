import { bossFetchWithHiddenSales, bossLoadError } from '@/lib/boss-api'
import { readNativeSession } from '@/lib/boss-bridge'
import { invalidateBossCache } from '@/lib/boss-page-cache'

export const SALES_TARGET_CACHE_KEY = 'page:satis-hedefi'

export type SalesTargetProgress = {
  fromDay: string
  toDay: string
  target: number
  monthToDate: number
  percent: number
  daysElapsed: number
  daysInMonth: number
  daysLeft: number
  projected: number | null
  requiredDaily: number | null
  pace: 'ahead' | 'behind' | 'reached' | 'unknown'
}

export type SalesTargetData = {
  /** Bulut bu özelliği henüz sunmuyorsa false — kart hiç görünmez. */
  available: boolean
  monthlyNetSales: number | null
  progress: SalesTargetProgress | null
}

export const SALES_TARGET_NONE: SalesTargetData = { available: false, monthlyNetSales: null, progress: null }

function read(data: unknown): SalesTargetData {
  const o = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  const target = typeof o.monthlyNetSales === 'number' && o.monthlyNetSales > 0 ? o.monthlyNetSales : null
  const progress = target != null && o.progress && typeof o.progress === 'object' ? (o.progress as SalesTargetProgress) : null
  return { available: true, monthlyNetSales: target, progress }
}

export async function loadSalesTarget(): Promise<SalesTargetData> {
  if (!readNativeSession()?.token) return SALES_TARGET_NONE
  // Gizli satış kipi açıkken ilerleme de şifreli kapanışları sayar (üstteki net satışla aynı kapsam).
  const res = await bossFetchWithHiddenSales<unknown>('/api/boss/sales-target', { timeoutMs: 30_000 })
  // Uç yoksa (bulut eski sürümde) ya da kullanıcının yetkisi yoksa kart sessizce gizlenir.
  if (res.status === 404 || res.status === 403) return SALES_TARGET_NONE
  if (!res.ok) throw bossLoadError(res, 'Satış hedefi alınamadı.')
  return read(res.data)
}

/** Hedefi kaydeder; `null` hedefi kaldırır. */
export async function saveSalesTarget(
  monthlyNetSales: number | null,
): Promise<{ ok: true; data: SalesTargetData } | { ok: false; error: string }> {
  const res = await bossFetchWithHiddenSales<unknown>('/api/boss/sales-target', {
    method: 'PUT',
    body: JSON.stringify({ monthlyNetSales }),
    timeoutMs: 30_000,
  })
  if (!res.ok) {
    return {
      ok: false,
      error: res.status === 403 ? 'Hedef belirleme yetkiniz yok.' : res.error || 'Hedef kaydedilemedi. Tekrar deneyin.',
    }
  }
  invalidateBossCache(SALES_TARGET_CACHE_KEY)
  return { ok: true, data: read(res.data) }
}
