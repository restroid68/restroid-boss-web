/**
 * «Açık masalar» ekranı — şu an açık adisyonlar. Yalnız okuma.
 * Liste: `GET /api/sales/active-orders` (kalemsiz özet). Adisyon içeriği: satıra dokununca
 * `GET /api/sales/active-orders/{id}/finance-detail`.
 */
import { bossFetch, bossLoadError } from '@/lib/boss-api'
import { readNativeSession } from '@/lib/boss-bridge'
import { parseMoneyTR } from '@/lib/boss-money'
import { BOSS_WALL_TZ, formatBossDateTime } from '@/lib/boss-wall-clock'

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

/** Bulutta gel-al / paket adisyonlarının bağlandığı sanal salon. */
const GEL_AL_SALON_ID = '00000000-0000-4000-8000-000000000001'
export const MASALAR_PACKAGE_GROUP = 'paket'

const CHANNEL_LABEL: Record<string, string> = {
  qr_menu: 'QR Menü',
  restroid_app: 'Uygulama',
}

export type OpenTableRow = {
  id: string
  /** Süzgeç grubu: salon kimliği ya da paket grubu. */
  groupId: string
  salonName: string
  title: string
  isPackage: boolean
  openedAtMs: number
  openedLabel: string
  waiter: string
  guestCount: number
  amount: number
  itemCount: number
  /** Kasadan açılmayan adisyonlarda kanal (QR Menü, Uygulama); kasadaysa boş. */
  channelLabel: string
  discountPercent: number
}

export type MasalarPageData = {
  rows: OpenTableRow[]
  /** Açık adisyonu olan gruplar (salonlar + varsa paket). */
  groups: Array<{ id: string; name: string; count: number }>
  total: number
  source: 'api' | 'mock'
}

export const EMPTY_MASALAR: MasalarPageData = { rows: [], groups: [], total: 0, source: 'mock' }

export async function loadMasalarPage(): Promise<MasalarPageData> {
  if (!readNativeSession()?.token) return { ...EMPTY_MASALAR }

  const [res, salonRes] = await Promise.all([
    bossFetch<{ rows?: unknown[] }>('/api/sales/active-orders', { timeoutMs: 20_000 }),
    bossFetch<unknown>('/api/salons'),
  ])
  if (!res.ok) throw bossLoadError(res, 'Açık masalar alınamadı.')

  // Salon ve masa adları: tanım okunamazsa adisyonlar yine listelenir, yalnız ad yerine numara görünür.
  const salonName = new Map<string, string>()
  const tableName = new Map<string, string>()
  const salonsRaw = salonRes.ok
    ? Array.isArray(salonRes.data)
      ? salonRes.data
      : asList(asMap(salonRes.data)?.items ?? asMap(salonRes.data)?.salons ?? asMap(salonRes.data)?.rows)
    : []
  for (const s of salonsRaw) {
    const salon = asMap(s) ?? {}
    const sid = str(salon.id)
    if (!sid) continue
    salonName.set(sid, str(salon.name ?? salon.nameTr))
    for (const t of asList(salon.tables)) {
      const table = asMap(t) ?? {}
      const name = str(table.name)
      if (name) tableName.set(`${sid}|${str(table.number)}`, name)
    }
  }

  const rows: OpenTableRow[] = asList(res.data?.rows).map((r, i) => {
    const row = asMap(r) ?? {}
    const salonId = str(row.salonId)
    const tableNumber = str(row.tableNumber)
    const isPackage = str(row.orderType) === 'paket' || salonId === GEL_AL_SALON_ID
    const opened = Date.parse(str(row.createdAt))
    const orderNo = str(row.listOrderPrimary).replace(/^#/, '')
    const title = isPackage
      ? orderNo
        ? `Paket #${orderNo}`
        : 'Paket siparişi'
      : tableName.get(`${salonId}|${tableNumber}`) || (/^\d+$/.test(tableNumber) ? `Masa ${tableNumber}` : tableNumber || 'Masa')
    return {
      id: str(row.id, String(i)),
      groupId: isPackage ? MASALAR_PACKAGE_GROUP : salonId,
      salonName: isPackage ? 'Paket / gel al' : salonName.get(salonId) || '',
      title,
      isPackage,
      openedAtMs: Number.isFinite(opened) ? opened : 0,
      openedLabel: formatBossDateTime(row.createdAt),
      waiter: str(row.personnelName),
      guestCount: Math.max(0, Math.trunc(num(row.guestCount ?? 0))),
      amount: num(row.totalTl),
      itemCount: Math.max(0, Math.trunc(num(row.activeItemCount ?? 0))),
      channelLabel: CHANNEL_LABEL[str(row.salesChannel).toLowerCase()] ?? '',
      discountPercent: Math.max(0, num(row.billDiscountPercent ?? 0)),
    }
  })
  // En uzun süredir açık olan üstte.
  rows.sort((a, b) => a.openedAtMs - b.openedAtMs)

  const groupMap = new Map<string, { id: string; name: string; count: number }>()
  for (const r of rows) {
    const g = groupMap.get(r.groupId)
    if (g) g.count += 1
    else groupMap.set(r.groupId, { id: r.groupId, name: r.salonName || 'Salon', count: 1 })
  }
  const groups = [...groupMap.values()].sort((a, b) =>
    a.id === MASALAR_PACKAGE_GROUP ? 1 : b.id === MASALAR_PACKAGE_GROUP ? -1 : a.name.localeCompare(b.name, 'tr'),
  )

  return { rows, groups, total: rows.reduce((a, r) => a + r.amount, 0), source: 'api' }
}

export type OpenTableLine = {
  name: string
  qty: number
  note: string
  /** İndirim sonrası satır tutarı (iptal ve ikramda 0). */
  total: number
  discount: number
  kind: 'normal' | 'cancelled' | 'treat'
}

export type OpenTableDetail = {
  lines: OpenTableLine[]
  total: number
  /** Adisyonun tamamına uygulanan indirim tutarı. */
  billDiscount: number
  openedLabel: string
}

/** Adisyonun ürün satırları (pencere açılınca bir kez çekilir). */
export async function loadMasaDetail(id: string): Promise<OpenTableDetail> {
  const res = await bossFetch<Rec>(`/api/sales/active-orders/${encodeURIComponent(id)}/finance-detail`, {
    timeoutMs: 20_000,
  })
  if (!res.ok || !res.data) throw bossLoadError(res, 'Adisyon içeriği alınamadı.')
  const order = asMap(res.data.rawOrder) ?? {}
  const price = asMap(order.price) ?? {}

  const lines: OpenTableLine[] = asList(order.products).map((p) => {
    const row = asMap(p) ?? {}
    const linePrice = asMap(row.price) ?? {}
    const action = str(asMap(row.action)?.action_type).toLowerCase()
    return {
      name: str(row.name ?? row.product_name, 'Ürün'),
      qty: num(row.quantity ?? 1) || 1,
      note: str(row.customer_note),
      total: num(linePrice.total_price_tax_included ?? 0),
      discount: num(linePrice.total_discount_amount ?? 0),
      kind: action === 'canceled' || action === 'cancelled' ? 'cancelled' : action === 'complimentary' ? 'treat' : 'normal',
    }
  })

  const occurred = str(res.data.occurredAt)
  const openedMs = occurred ? Date.parse(occurred) : NaN
  return {
    lines,
    total: num(res.data.totalAmount ?? price.total_amount_tax_included ?? 0),
    billDiscount: num(price.subtotal_discount_amount ?? 0),
    openedLabel: Number.isFinite(openedMs)
      ? new Date(openedMs).toLocaleString('tr-TR', {
          timeZone: BOSS_WALL_TZ,
          day: 'numeric',
          month: 'long',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '',
  }
}

/** Açık kalma süresi: «45 dk», «2 sa 10 dk», «1 gün 3 sa». */
export function formatOpenDuration(openedAtMs: number, nowMs: number): string {
  if (!openedAtMs || nowMs <= openedAtMs) return ''
  const mins = Math.floor((nowMs - openedAtMs) / 60_000)
  if (mins < 1) return 'az önce'
  if (mins < 60) return `${mins} dk`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return mins % 60 ? `${hours} sa ${mins % 60} dk` : `${hours} sa`
  const days = Math.floor(hours / 24)
  return hours % 24 ? `${days} gün ${hours % 24} sa` : `${days} gün`
}
