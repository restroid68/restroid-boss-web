/**
 * Özet (hafta / ay görünümü) ve Hareketler «Son 7 gün» verisi.
 * Kaynak: panel satış analizi (`/api/branches/sales-analysis`, part=full) ve sabit «İndirimler» raporu.
 * Başarısız ana istek boş veri diye dönmez; `bossLoadError` fırlatılır.
 */
import { asBossLoadError, bossLoadError, fetchSalesAnalysisEndingAt } from '@/lib/boss-api'
import { readNativeSession } from '@/lib/boss-bridge'
import { BOSS_TTL, withBossCache } from '@/lib/boss-page-cache'
import { bossReportRunCacheKey, parseReportNumber, runBossReport } from '@/lib/boss-reports'
import { addDaysYmd, bossTodayYmd, isBossYmd, parseBossYmd } from '@/lib/boss-wall-clock'

type Rec = Record<string, unknown>

function asRec(v: unknown): Rec | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : null
}

function asList(v: unknown): Rec[] {
  if (!Array.isArray(v)) return []
  const out: Rec[] = []
  for (const item of v) {
    const row = asRec(item)
    if (row) out.push(row)
  }
  return out
}

function num(v: unknown): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function text(v: unknown): string {
  return v == null ? '' : String(v).trim()
}

/**
 * Yüzde değişim. Karşılaştırılacak dönem boşsa (sıfıra bölme) ya da sonuç okunamayacak kadar
 * büyükse (%999 üstü) `null` döner; ekranda kıyas hiç gösterilmez.
 */
export function meaningfulDeltaPct(current: number, previous: number | null | undefined): number | null {
  if (previous == null || !Number.isFinite(previous) || previous <= 0.0005) return null
  if (!Number.isFinite(current) || current < 0) return null
  const pct = Math.round(((current - previous) / previous) * 1000) / 10
  return Math.abs(pct) > 999 ? null : pct
}

/* ── Özet: hafta / ay görünümü ─────────────────────────────────────────── */

export type AnaPeriodPoint = { ymd: string; label: string; value: number }

export type AnaPeriodData = {
  days: number
  fromDay: string
  toDay: string
  /** Dönemde kapanan net satış (günlük çubukların toplamı). */
  total: number
  dailyAvg: number
  /** Satış olan gün sayısı. */
  activeDays: number
  /** Önceki eş dönemin toplamı; alınamadıysa null. */
  prevTotal: number | null
  deltaPct: number | null
  points: AnaPeriodPoint[]
  best: AnaPeriodPoint | null
  source: 'api' | 'mock'
}

export function emptyAnaPeriod(days: number, toDay = bossTodayYmd()): AnaPeriodData {
  return {
    days,
    fromDay: addDaysYmd(toDay, -(days - 1)),
    toDay,
    total: 0,
    dailyAvg: 0,
    activeDays: 0,
    prevTotal: null,
    deltaPct: null,
    points: [],
    best: null,
    source: 'mock',
  }
}

const DOW_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt']

function pointLabel(ymd: string, days: number): string {
  const p = parseBossYmd(ymd)
  if (!p) return ymd
  if (days <= 7) return DOW_SHORT[new Date(Date.UTC(p.year, p.month - 1, p.day, 12)).getUTCDay()] ?? ymd
  // Ay görünümü: gün.ay — 30 günlük aralıkta aynı gün numarası iki kez geçebilir.
  return `${p.day}.${p.month}`
}

function dailyNetRows(data: Rec | null): Array<{ ymd: string; net: number }> {
  return asList(data?.weekly)
    .map((row) => ({ ymd: text(row.utcDate), net: Math.max(0, num(row.net)) }))
    .filter((row) => isBossYmd(row.ymd))
}

function periodTotal(data: Rec | null): number {
  const rows = dailyNetRows(data)
  if (rows.length) return rows.reduce((sum, r) => sum + r.net, 0)
  return Math.max(0, num(asRec(data?.summary)?.closedNetSales))
}

/** `toDay` ile biten `days` günlük dönem ve hemen öncesindeki eş dönem. */
export async function loadAnaPeriod(toDay: string, days: number): Promise<AnaPeriodData> {
  const n = Math.max(2, Math.min(31, Math.floor(days)))
  const to = isBossYmd(toDay) ? toDay : bossTodayYmd()
  if (!readNativeSession()?.token) return emptyAnaPeriod(n, to)

  try {
    const [current, previous] = await Promise.all([
      fetchSalesAnalysisEndingAt(to, n),
      fetchSalesAnalysisEndingAt(addDaysYmd(to, -n), n),
    ])
    if (!current.ok) throw bossLoadError(current, 'Satış verisi alınamadı.')

    const rows = dailyNetRows(current.data)
    const points: AnaPeriodPoint[] = rows.map((r) => ({ ymd: r.ymd, label: pointLabel(r.ymd, n), value: r.net }))
    const total = periodTotal(current.data)
    const best = points.reduce<AnaPeriodPoint | null>(
      (top, p) => (p.value > 0.0005 && (!top || p.value > top.value) ? p : top),
      null,
    )
    const prevTotal = previous.ok ? periodTotal(previous.data) : null
    return {
      days: n,
      fromDay: addDaysYmd(to, -(n - 1)),
      toDay: to,
      total,
      dailyAvg: total / n,
      activeDays: points.filter((p) => p.value > 0.0005).length,
      prevTotal,
      deltaPct: total > 0.0005 ? meaningfulDeltaPct(total, prevTotal) : null,
      points,
      best,
      source: 'api',
    }
  } catch (e) {
    throw asBossLoadError(e)
  }
}

/* ── Hareketler: son 7 gün, kişi bazında kayıplar ──────────────────────── */

export type LossPersonKind = 'cancel' | 'complimentary' | 'discount' | 'waste'

export const LOSS_PERSON_KINDS: Array<{ kind: LossPersonKind; label: string }> = [
  { kind: 'cancel', label: 'İptal' },
  { kind: 'complimentary', label: 'İkram' },
  { kind: 'discount', label: 'İndirim' },
  { kind: 'waste', label: 'Zayi' },
]

export type LossKindTotal = { count: number; amount: number }

export type LossPersonRow = {
  key: string
  name: string
  /** Kişi kayıtta yazmıyorsa true («Kişi belirtilmemiş» satırı). */
  unknown: boolean
  count: number
  amount: number
  kinds: Record<LossPersonKind, LossKindTotal>
}

export type LossByPersonData = {
  fromDay: string
  toDay: string
  /** Dönem toplamları (kişiye bağlanamayan kayıtlar dahil). */
  totals: Record<LossPersonKind, LossKindTotal>
  people: LossPersonRow[]
  /** Sunucu satır dökümünü sınırladı: sıralama eksik olabilir, toplamlar tamdır. */
  truncated: boolean
  /** İndirim raporu alınabildi mi? Alınamadıysa indirim sütunu gösterilmez. */
  discountLoaded: boolean
  source: 'api' | 'mock'
}

/** Satış analizi iptal/ikram/zayi satır dökümünü en çok bu kadar satırla döndürür. */
const LOSS_EVENT_LINE_CAP = 200

function zeroKinds(): Record<LossPersonKind, LossKindTotal> {
  return {
    cancel: { count: 0, amount: 0 },
    complimentary: { count: 0, amount: 0 },
    discount: { count: 0, amount: 0 },
    waste: { count: 0, amount: 0 },
  }
}

export function emptyLossByPerson(toDay = bossTodayYmd()): LossByPersonData {
  return {
    fromDay: addDaysYmd(toDay, -6),
    toDay,
    totals: zeroKinds(),
    people: [],
    truncated: false,
    discountLoaded: false,
    source: 'mock',
  }
}

const UNKNOWN_PERSON = 'Kişi belirtilmemiş'

function personKey(name: string): string {
  return name.toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ')
}

/** Son 7 gün (bugün dahil): kişi bazında iptal / ikram / indirim / zayi adet ve tutar. */
export async function loadLossByPerson(): Promise<LossByPersonData> {
  const toDay = bossTodayYmd()
  if (!readNativeSession()?.token) return emptyLossByPerson(toDay)
  const fromDay = addDaysYmd(toDay, -6)

  try {
    const discountInput = { area: 'orders' as const, key: 'discount', fromDay, toDay }
    const [sales, discount] = await Promise.all([
      fetchSalesAnalysisEndingAt(toDay, 7),
      withBossCache(bossReportRunCacheKey(discountInput), BOSS_TTL.kpi, () => runBossReport(discountInput)).catch(
        () => null,
      ),
    ])
    if (!sales.ok) throw bossLoadError(sales, 'Kayıp özeti alınamadı.')

    const people = new Map<string, LossPersonRow>()
    const add = (rawName: string, kind: LossPersonKind, amount: number) => {
      const cleaned = rawName === '—' || rawName === '-' ? '' : rawName
      const name = cleaned || UNKNOWN_PERSON
      const key = cleaned ? personKey(cleaned) : '_'
      let row = people.get(key)
      if (!row) {
        row = { key, name, unknown: !cleaned, count: 0, amount: 0, kinds: zeroKinds() }
        people.set(key, row)
      }
      row.count += 1
      row.amount += amount
      row.kinds[kind].count += 1
      row.kinds[kind].amount += amount
    }

    const lineTotals = zeroKinds()
    const lines = asList(sales.data?.lossEventLines)
    for (const line of lines) {
      const kind = text(line.kind)
      if (kind !== 'cancel' && kind !== 'complimentary' && kind !== 'waste') continue
      const amount = Math.abs(num(line.amount))
      lineTotals[kind].count += 1
      lineTotals[kind].amount += amount
      add(text(line.who), kind, amount)
    }

    // Dönem toplamı sunucunun kart toplamıdır; satır dökümü sınırlı olabilir.
    const lossRows = asRec(asRec(sales.data?.daySummary)?.lossRows)
    const totals = zeroKinds()
    const rowKeys: Array<['cancel' | 'complimentary' | 'waste', string]> = [
      ['cancel', 'cancellations'],
      ['complimentary', 'complimentary'],
      ['waste', 'waste'],
    ]
    for (const [kind, rowKey] of rowKeys) {
      const row = asRec(lossRows?.[rowKey])
      const amount = Math.abs(num(row?.amount))
      const count = Math.max(0, Math.round(num(row?.count)))
      totals[kind] = {
        amount: Math.max(amount, lineTotals[kind].amount),
        count: Math.max(count, lineTotals[kind].count),
      }
    }

    if (discount) {
      for (const row of discount.rows) {
        const amount = Math.abs(parseReportNumber(row.discount))
        if (amount <= 0.0005) continue
        totals.discount.count += 1
        totals.discount.amount += amount
        add(text(row.appliedBy), 'discount', amount)
      }
    }

    return {
      fromDay,
      toDay,
      totals,
      people: [...people.values()].sort((a, b) => b.amount - a.amount || b.count - a.count),
      truncated: lines.length >= LOSS_EVENT_LINE_CAP,
      discountLoaded: discount != null,
      source: 'api',
    }
  } catch (e) {
    throw asBossLoadError(e)
  }
}
