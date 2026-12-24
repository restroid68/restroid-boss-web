/**
 * Sabah özeti — bulutun her sabah ürettiği dünün özeti ve olağan dışı durumlar (`/api/boss/morning-brief`).
 * Sayılar sunucuda kapanan satışlardan ve puantajdan hesaplanır; burada yalnız okunur.
 */
import { bossFetch, bossLoadError } from '@/lib/boss-api'
import { isBossYmd } from '@/lib/boss-wall-clock'

type Rec = Record<string, unknown>
const asRec = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {})
const asArr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : 0
}
const numOrNull = (v: unknown): number | null => (v == null || !Number.isFinite(Number(v)) ? null : Number(v))
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim())

export type MorningBriefLoss = { amount: number; count: number }

export type MorningBriefAnomaly = {
  kind: 'cancel' | 'discount' | 'missing_clock_out' | 'cash_variance' | 'z_missing' | 'stock_critical' | 'sales_drop'
  severity: 'high' | 'medium'
  title: string
  summary: string
  amount: number | null
  lines: string[]
}

export type MorningBrief = {
  notificationId: string
  dayKey: string
  dayLabel: string
  netSales: number
  guestCount: number
  perGuest: number | null
  changePct: number | null
  losses: { cancel: MorningBriefLoss; complimentary: MorningBriefLoss; waste: MorningBriefLoss }
  discount: { amount: number; orderCount: number }
  topProducts: Array<{ name: string; qty: number; amount: number }>
  anomalies: MorningBriefAnomaly[]
  headline: string
  aiNote: string
}

export type MorningBriefResult = { state: 'ok'; brief: MorningBrief } | { state: 'none' } | { state: 'error'; message: string }

export const MORNING_BRIEF_CACHE_KEY = (day: string) => `page:sabah:${day || 'son'}`

function loss(v: unknown): MorningBriefLoss {
  const r = asRec(v)
  return { amount: num(r.amount), count: Math.max(0, Math.trunc(num(r.count))) }
}

function mapBrief(data: unknown): MorningBrief | null {
  const root = asRec(data)
  const b = asRec(root.brief)
  const dayKey = str(b.dayKey)
  if (!isBossYmd(dayKey)) return null
  const losses = asRec(b.losses)
  const discount = asRec(b.discount)
  return {
    notificationId: str(root.notificationId),
    dayKey,
    dayLabel: str(b.dayLabel),
    netSales: num(b.netSales),
    guestCount: Math.round(num(b.guestCount)),
    perGuest: numOrNull(b.perGuest),
    changePct: numOrNull(b.changePct),
    losses: { cancel: loss(losses.cancel), complimentary: loss(losses.complimentary), waste: loss(losses.waste) },
    discount: { amount: num(discount.amount), orderCount: Math.max(0, Math.trunc(num(discount.orderCount))) },
    topProducts: asArr(b.topProducts)
      .map((p) => asRec(p))
      .map((p) => ({ name: str(p.name), qty: num(p.qty), amount: num(p.amount) }))
      .filter((p) => p.name),
    anomalies: asArr(b.anomalies)
      .map((a) => asRec(a))
      .map((a) => ({
        kind: str(a.kind) as MorningBriefAnomaly['kind'],
        severity: (str(a.severity) === 'high' ? 'high' : 'medium') as MorningBriefAnomaly['severity'],
        title: str(a.title),
        summary: str(a.summary),
        amount: numOrNull(a.amount),
        lines: asArr(a.lines).map(str).filter(Boolean),
      }))
      .filter((a) => a.title),
    headline: str(b.headline),
    aiNote: str(b.aiNote),
  }
}

/** `day` boşsa en son özet. O gün özet üretilmediyse `none`. */
export async function fetchMorningBrief(day?: string): Promise<MorningBriefResult> {
  const res = await bossFetch<unknown>('/api/boss/morning-brief', {
    query: day && isBossYmd(day) ? { day } : undefined,
  })
  if (res.status === 404) return { state: 'none' }
  // Hata veri olarak dönerse ön belleğe «taze» diye yazılır ve «Tekrar dene» 10 dakika boyunca aynı
  // hatayı gösterir; fırlatılınca ön belleğe girmez, son iyi veri korunur.
  if (!res.ok) throw bossLoadError(res, 'Özet yüklenemedi.')
  const brief = mapBrief(res.data)
  return brief ? { state: 'ok', brief } : { state: 'none' }
}
