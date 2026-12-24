/**
 * Online ve QR sipariş ekranlarının yükleyicileri — yalnız görüntüleme.
 * Panelin `sales/online-orders` ve `sales/qr-menu-orders` liste uçlarını kullanır; kabul/ret gibi
 * durum değişiklikleri burada yoktur (pazar yeri kanallarının kendi akışı var).
 */
import { bossFetch, bossLoadError } from '@/lib/boss-api'
import { readNativeSession } from '@/lib/boss-bridge'
import { parseMoneyTR } from '@/lib/boss-money'
import {
  bossOrderStatusKey,
  bossOrderStatusLabel,
  bossOrderStatusTone,
  bossPlatformLabel,
  bossPlatformLogoSrc,
  normalizeBossPlatformCode,
} from '@/lib/boss-online-platform'
import { BOSS_WALL_TZ, bossBusinessDayEndHour, bossTodayYmd, formatBossDateTime } from '@/lib/boss-wall-clock'

type Rec = Record<string, unknown>

function asMap(v: unknown): Rec | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : null
}

function asList(v: unknown): unknown[] {
  return Array.isArray(v) ? v : []
}

function str(v: unknown, fallback = ''): string {
  if (v == null) return fallback
  const s = String(v).trim()
  return s || fallback
}

function num(v: unknown): number {
  return parseMoneyTR(v)
}

export type BossOrderKind = 'online' | 'qr'

export type BossOrderLine = { name: string; qty: number; note: string }

export type BossOrderRow = {
  id: string
  title: string
  platform: string
  platformCode: string
  logoSrc: string | null
  status: string
  statusKey: string
  amount: number
  /** Liste için kısa saat (aynı gün yalnız saat). */
  time: string
  customer: string
  serviceLabel: string
  /** Ayrıntı penceresi alanları. */
  createdAtMs: number
  createdLabel: string
  updatedLabel: string
  phone: string
  address: string
  note: string
  paymentLabel: string
  courier: string
  lines: BossOrderLine[]
}

export type OrdersPageData = {
  orders: BossOrderRow[]
  /** Sunucudaki toplam sipariş sayısı (süzgece göre). */
  totalCount: number
  /** Yüklenecek sonraki sayfa; kalmadıysa null. */
  nextPage: number | null
  source: 'api' | 'mock'
}

export const EMPTY_ORDERS_PAGE: OrdersPageData = { orders: [], totalCount: 0, nextPage: null, source: 'mock' }

/** Sunucunun izin verdiği en büyük sayfa. */
const PAGE_SIZE = 80
/** Açılışta «bugün» tamamlanana dek en çok bu kadar sayfa okunur. */
const TODAY_MAX_PAGES = 5

const PLATFORM_LABEL_EXTRA: Record<string, string> = { fuudy: 'Fuudy' }

export function orderPlatformLabel(code: string): string {
  return PLATFORM_LABEL_EXTRA[code] ?? bossPlatformLabel(code)
}

const PAYMENT_LABEL: Record<string, string> = {
  paid: 'Ödendi',
  unpaid: 'Ödenmedi',
  pending: 'Ödeme bekliyor',
  collected: 'Tahsil edildi',
  cash: 'Nakit',
  card: 'Kart',
}

function phoneDigits10(raw: unknown): string {
  const d = str(raw).replace(/\D/g, '')
  if (d.length === 12 && d.startsWith('90')) return d.slice(2)
  if (d.length === 11 && d.startsWith('0')) return d.slice(1)
  return d
}

function formatPhone(raw: unknown): string {
  const d = phoneDigits10(raw)
  if (d.length !== 10 || d === d[0]!.repeat(10)) return ''
  return `0${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}`
}

function customerName(row: Rec): string {
  const name = str(row.customerName ?? row.guestName)
  const phoneDigits = phoneDigits10(row.customerPhone)
  const nameIsPhone = phoneDigits.length >= 10 && phoneDigits10(name) === phoneDigits
  if (name && !nameIsPhone) return name
  return formatPhone(row.customerPhone) || '—'
}

function serviceLabel(row: Rec, platformCode: string): string {
  if (platformCode === 'qr_menu') return 'QR Menü'
  if (platformCode === 'whatsapp') return 'Teslimat'
  const payload = asMap(row.payload) ?? {}
  const dt = str(payload.deliveryType ?? payload.delivery_type).toLowerCase()
  if (dt === 'takeaway' || dt === 'pickup') return 'Gel al'
  if (dt === 'dinein' || dt === 'dine_in') return 'Yerinde'
  if (dt === 'delivery') return 'Teslimat'
  for (const src of [payload, asMap(payload.order), asMap(payload.parsedOrder)]) {
    if (!src) continue
    const sid = num(src.service_type_id ?? src.serviceTypeId)
    if (sid === 3) return 'Gel al'
    if (sid === 1) return 'Yerinde'
    if (sid === 6) return 'QR Menü'
    if (sid === 2) return 'Teslimat'
  }
  return str(row.deliveryAddress) ? 'Teslimat' : 'Gel al'
}

function qrTableTitle(row: Rec): string {
  const payload = asMap(row.payload) ?? {}
  for (const src of [payload, asMap(payload.order), asMap(payload.table)]) {
    if (!src) continue
    const tableName = str(src.tableName ?? src.table_name)
    const tableNo = num(src.tableNumber ?? src.table_number)
    const salon = str(src.salonName ?? src.salon_name)
    const table = tableName || (tableNo > 0 ? `Masa ${tableNo}` : '')
    if (!table) continue
    return salon ? `${salon} · ${table}` : table
  }
  return ''
}

function lineName(line: Rec): string {
  const direct = str(line.name ?? line.product_name ?? line.title)
  if (direct) return direct
  const display = asMap(line.display_name)
  const fromDisplay = str(display?.tr ?? display?.en)
  if (fromDisplay) return fromDisplay
  const product = asMap(line.product)
  const fromProduct = str(product?.name ?? product?.title)
  if (fromProduct) return fromProduct
  const nameObj = asMap(asMap(product?.general)?.name)
  return str(nameObj?.tr ?? nameObj?.en)
}

/** Sipariş kalemleri — panelin sipariş kartındaki okuma sırasıyla aynı. */
function orderLines(row: Rec): BossOrderLine[] {
  const payload = asMap(row.payload) ?? {}
  let raw = asList(payload.lineItems)
  if (!raw.length) {
    const order = asMap(payload.order ?? payload.parsedOrder) ?? payload
    raw = asList(order.products)
  }
  return raw.map((r, i) => {
    const line = asMap(r) ?? {}
    const qty = Number(line.quantity ?? 1)
    return {
      name: lineName(line) || `Ürün ${i + 1}`,
      qty: Number.isFinite(qty) && qty > 0 ? qty : 1,
      note: str(line.customer_note ?? line.note),
    }
  })
}

function fullStamp(iso: unknown): string {
  const s = str(iso)
  const ms = s ? Date.parse(s) : NaN
  if (!Number.isFinite(ms)) return ''
  return new Date(ms).toLocaleString('tr-TR', {
    timeZone: BOSS_WALL_TZ,
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function mapOrderRows(raw: unknown[]): BossOrderRow[] {
  return raw.map((r, i) => {
    const row = asMap(r) ?? {}
    const platformCode = normalizeBossPlatformCode(row.platform ?? row.platformName ?? row.source)
    const orderNo = str(row.orderNumber ?? row.platformOrderId)
    const qrTitle = platformCode === 'qr_menu' ? qrTableTitle(row) : ''
    const createdAtMs = Date.parse(str(row.createdAt))
    const updated = fullStamp(row.updatedAt)
    const created = fullStamp(row.createdAt)
    return {
      id: str(row.id ?? row.orderId, `${platformCode}-${i}`),
      title: qrTitle || (orderNo ? `#${orderNo}` : 'Sipariş'),
      platform: orderPlatformLabel(platformCode),
      platformCode,
      logoSrc: bossPlatformLogoSrc(platformCode),
      status: bossOrderStatusLabel(row.status ?? row.statusLabel),
      statusKey: bossOrderStatusKey(row.status ?? row.statusLabel),
      amount: num(row.totalAmount ?? row.grandTotal ?? row.amount ?? row.total),
      time: formatBossDateTime(row.createdAt ?? row.orderedAt),
      customer: customerName(row),
      serviceLabel: serviceLabel(row, platformCode),
      createdAtMs: Number.isFinite(createdAtMs) ? createdAtMs : 0,
      createdLabel: created,
      updatedLabel: updated && updated !== created ? updated : '',
      phone: formatPhone(row.customerPhone),
      address: str(row.deliveryAddress),
      note: str(row.orderNote),
      paymentLabel: PAYMENT_LABEL[str(row.paymentStatus).toLowerCase()] ?? '',
      courier: str(row.courierName),
      lines: orderLines(row),
    }
  })
}

/** Aktif iş gününün başladığı an (İstanbul yıl boyu UTC+3). */
export function ordersTodayStartMs(): number {
  const h = bossBusinessDayEndHour()
  return Date.parse(`${bossTodayYmd()}T${String(h).padStart(2, '0')}:00:00+03:00`)
}

type ListResponse = { rows?: unknown[]; items?: unknown[]; totalCount?: number; pageCount?: number }

async function fetchOrdersPage(
  kind: BossOrderKind,
  platform: string,
  page: number,
): Promise<{ orders: BossOrderRow[]; totalCount: number; pageCount: number }> {
  const res = await bossFetch<ListResponse>(
    kind === 'qr' ? '/api/sales/qr-menu-orders' : '/api/sales/online-orders',
    {
      query: {
        page: String(page),
        pageSize: String(PAGE_SIZE),
        sortDir: 'desc',
        platform: kind === 'online' && platform ? platform : undefined,
      },
      timeoutMs: 20_000,
    },
  )
  if (!res.ok) throw bossLoadError(res, 'Siparişler alınamadı.')
  const orders = mapOrderRows(asList(res.data?.rows ?? res.data?.items))
  return {
    orders,
    totalCount: Math.max(num(res.data?.totalCount ?? 0), orders.length),
    pageCount: Math.max(1, num(res.data?.pageCount ?? 1)),
  }
}

function mergeOrders(base: BossOrderRow[], more: BossOrderRow[]): BossOrderRow[] {
  const seen = new Set(base.map((o) => o.id))
  return [...base, ...more.filter((o) => !seen.has(o.id))]
}

/**
 * İlk yükleme: en yeni siparişler. Günün toplamı eksik kalmasın diye son satır hâlâ bugüne
 * aitse sonraki sayfa da okunur (üst sınırla).
 */
export async function loadOrdersPage(kind: BossOrderKind, platform = ''): Promise<OrdersPageData> {
  if (!readNativeSession()?.token) return { ...EMPTY_ORDERS_PAGE }

  const todayStart = ordersTodayStartMs()
  let orders: BossOrderRow[] = []
  let totalCount = 0
  let pageCount = 1
  let page = 0
  do {
    page += 1
    const res = await fetchOrdersPage(kind, platform, page)
    orders = mergeOrders(orders, res.orders)
    totalCount = res.totalCount
    pageCount = res.pageCount
    const last = res.orders[res.orders.length - 1]
    if (!last || last.createdAtMs < todayStart) break
  } while (page < pageCount && page < TODAY_MAX_PAGES)

  return { orders, totalCount, nextPage: page < pageCount ? page + 1 : null, source: 'api' }
}

/** «Daha fazla yükle» — sıradaki sayfa. */
export async function loadOrdersMore(
  kind: BossOrderKind,
  platform: string,
  page: number,
): Promise<{ orders: BossOrderRow[]; nextPage: number | null }> {
  const res = await fetchOrdersPage(kind, platform, page)
  return { orders: res.orders, nextPage: page < res.pageCount ? page + 1 : null }
}

export function appendOrders(base: BossOrderRow[], more: BossOrderRow[]): BossOrderRow[] {
  return mergeOrders(base, more)
}

export type OrdersTodaySummary = {
  /** İptal edilmeyen sipariş sayısı. */
  count: number
  /** İptal edilmeyen siparişlerin tutarı. */
  amount: number
  cancelled: number
  /** Bugünün bütün siparişleri yüklendi mi — değilse sayılar «en az» anlamındadır. */
  complete: boolean
}

export function summarizeOrdersToday(orders: BossOrderRow[], hasMore: boolean): OrdersTodaySummary {
  const todayStart = ordersTodayStartMs()
  let count = 0
  let amount = 0
  let cancelled = 0
  let oldest = Number.POSITIVE_INFINITY
  for (const o of orders) {
    if (o.createdAtMs < oldest) oldest = o.createdAtMs
    if (o.createdAtMs < todayStart) continue
    if (bossOrderStatusTone(o.statusKey || o.status) === 'cancel') cancelled += 1
    else {
      count += 1
      amount += o.amount
    }
  }
  return { count, amount, cancelled, complete: !hasMore || oldest < todayStart }
}
