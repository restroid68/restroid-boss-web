/**
 * Rapor ekranlarının ek yükleyicileri (Z ayrıntısı).
 * Başarısız istek boş veri diye dönmez; `bossLoadError` fırlatılır.
 */
import { bossFetch, bossLoadError } from '@/lib/boss-api'
import { readNativeSession } from '@/lib/boss-bridge'
import { parseMoneyTR } from '@/lib/boss-money'

export type BossZPayment = { name: string; amount: number; count: number }

export type BossZDetail = {
  id: string
  /** Ödeme türüne göre kırılım (nakit, kart…) — kasanın Z fişinde yazan adlarla. */
  payments: BossZPayment[]
  totalPayments: number
  taxAmount: number
  serviceAmount: number
  deliveryAmount: number
}

/** Tek Z raporunun ödeme kırılımı — ayrıntı penceresi açılınca bir kez istenir. */
export async function loadZReportDetail(id: string): Promise<BossZDetail | null> {
  if (!id || !readNativeSession()?.token) return null
  const res = await bossFetch<Record<string, unknown>>(`/api/finance/z-reports/${encodeURIComponent(id)}`)
  if (!res.ok || !res.data || typeof res.data !== 'object') {
    throw bossLoadError(res, 'Z raporu ayrıntısı alınamadı.')
  }
  const d = res.data
  const payments: BossZPayment[] = (Array.isArray(d.paymentsByType) ? d.paymentsByType : [])
    .map((raw) => {
      const row = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
      const name = String(row.name ?? '').trim()
      return {
        name: name && name !== '—' ? name : 'Diğer',
        amount: parseMoneyTR(row.amount),
        count: Math.max(0, Math.floor(parseMoneyTR(row.count))),
      }
    })
    .filter((p) => Math.abs(p.amount) > 0.004 || p.count > 0)
  return {
    id,
    payments,
    totalPayments: parseMoneyTR(d.totalPayments),
    taxAmount: parseMoneyTR(d.taxAmount),
    serviceAmount: parseMoneyTR(d.serviceAmount),
    deliveryAmount: parseMoneyTR(d.deliveryAmount),
  }
}
