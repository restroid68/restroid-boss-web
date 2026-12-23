/**
 * Kasa / banka hesap hareketleri — GET/PATCH/DELETE /api/accounting/transactions.
 *
 * Tutar DB'de her zaman artı yazılır; yön hareket türünden gelir (panel CASH_BOOK_SIGNED_SQL ile aynı kural).
 * Hata sessizce boş listeye çevrilmez — sayfa hatayı gösterir, boş sonuç önbelleğe yazılmaz.
 */
import { bossFetch } from '@/lib/boss-api'
import { invalidateBossCache } from '@/lib/boss-page-cache'
import { addDaysYmd, bossTodayYmd, parseBossYmd, ymdFromParts, BOSS_WALL_TZ } from '@/lib/boss-wall-clock'

/** Kasadan çıkış sayılan türler (artı yazılmış olsa da). */
const OUTFLOW_TYPES = new Set([
  'EXPENSE',
  'CASH_OUT',
  'TRANSFER_OUT',
  'CUSTOMER_PAYMENT',
  'SUPPLIER_PAYMENT',
  'SALARY_PAYMENT',
  'BONUS_PAYMENT',
  'ADVANCE_PAYMENT',
])
/** Kasaya dokunmayan cari tahakkuk türleri. */
const NON_CASH_TYPES = new Set(['SUPPLIER_INVOICE', 'SUPPLIER_RETURN', 'SALARY_ACCRUAL'])

/**
 * Başka kayıttan oluşan hareketler (panel `resolveAccountingMovementSource` ile aynı önekler):
 * tutarı değiştirilemez, tek başına silinemez. Sunucu yine de son sözü söyler.
 */
const SOURCED_GROUP_PREFIXES = [
  'crm-purchase-acct-',
  'stock-in-acct-',
  'pos-sale-',
  'pos-open-acct-',
  'pos-odenmez-',
  'pos:commission:',
  'cheque-',
  'salary-accrual-batch:',
]

function sourceOf(type: string, groupKey: string): { editable: boolean; deletable: boolean } {
  if (groupKey.startsWith('cari-virman-')) return { editable: true, deletable: true }
  if (SOURCED_GROUP_PREFIXES.some((p) => groupKey.startsWith(p))) return { editable: false, deletable: false }
  // Hesaplar arası transfer: düzenleme yok, silince iki taraf birlikte silinir.
  if ((type === 'TRANSFER_IN' || type === 'TRANSFER_OUT') && groupKey) return { editable: false, deletable: true }
  return { editable: true, deletable: true }
}

/** Cari defter tutarı (panel `accountingTxCariLedgerAmount`): müşteride artı = borcu artar, tedarikçide eksi = borcumuz artar. */
function cariLedgerAmount(row: Record<string, unknown>, type: string, raw: number, accountId: string, pending: boolean): number {
  const a = Math.abs(raw)
  if (type === 'EXPENSE') {
    if (row.expenseSupplierLedger !== true) return 0
    if (!String(row.supplierId ?? '').trim() && !row.supplier) return 0
    return pending ? -a : 0
  }
  switch (type) {
    case 'CUSTOMER_PAYMENT':
    case 'SUPPLIER_PAYMENT':
    case 'SUPPLIER_RETURN':
    case 'CARI_VIRMAN_TARGET':
      return a
    case 'CUSTOMER_COLLECTION':
    case 'SUPPLIER_INVOICE':
    case 'SUPPLIER_COLLECTION':
    case 'CARI_VIRMAN_SOURCE':
      return -a
    default:
      void accountId
      return 0
  }
}

export type CariParty = 'customer' | 'supplier'

/** Satır cari borcunu artırıyor mu (kırmızı) — panel `cariLedgerSignedAmountIncreasesDebt`. */
export function cariIncreasesDebt(party: CariParty, signed: number): boolean {
  return party === 'customer' ? signed > 0 : signed < 0
}

const TYPE_LABEL: Record<string, string> = {
  POS_SALE: 'POS satış',
  CASH_IN: 'Para girişi',
  CASH_OUT: 'Para çıkışı',
  EXPENSE: 'Gider',
  TRANSFER_OUT: 'Transfer (giden)',
  TRANSFER_IN: 'Transfer (gelen)',
  CUSTOMER_PAYMENT: 'Müşteriye ödeme',
  CUSTOMER_COLLECTION: 'Müşteriden tahsilat',
  SUPPLIER_PAYMENT: 'Tedarikçiye ödeme',
  SUPPLIER_COLLECTION: 'Tedarikçiden tahsilat',
  PERSONNEL_COLLECTION: 'Personelden tahsilat',
  SALARY_PAYMENT: 'Maaş ödemesi',
  SALARY_ACCRUAL: 'Maaş tahakkuku',
  BONUS_PAYMENT: 'Prim ödemesi',
  ADVANCE_PAYMENT: 'Avans',
  SUPPLIER_INVOICE: 'Tedarikçi faturası',
  SUPPLIER_RETURN: 'Tedarikçi iadesi',
  CARI_VIRMAN_SOURCE: 'Cari virman',
  CARI_VIRMAN_TARGET: 'Cari virman',
}

export function hareketTypeLabel(type: string): string {
  return TYPE_LABEL[type] ?? 'Hareket'
}

export type HareketDirection = 'in' | 'out' | 'none'

export type HareketItem = {
  id: string
  type: string
  typeLabel: string
  direction: HareketDirection
  /** Kasaya etkisi: giriş artı, çıkış eksi, etkisiz 0. */
  signed: number
  /** Mutlak tutar. */
  amount: number
  occurredAt: string
  /** İstanbul takvim günü (gruplama). */
  day: string
  time: string
  description: string
  accountId: string
  accountName: string
  counterpartName: string
  customerName: string
  supplierName: string
  personnelName: string
  createdBy: string
  paymentMethod: string
  expenseCategoryId: string
  expenseSubcategoryId: string
  expensePending: boolean
  runningBalance: number | null
  posCount: number
  posMembers: Array<{ id: string; amount: number; occurredAt: string; label: string }>
  groupKey: string
  /** Tutar / tarih / açıklama düzenlenebilir. */
  editable: boolean
  /** Silinebilir (transferde iki taraf birlikte). */
  deletable: boolean
  /** Cari ekstre tutarı (bkz. cariLedgerAmount). */
  cariSigned: number
}

export type HareketTypeFilter =
  | ''
  | 'CUSTOMER_PAYMENT'
  | 'SUPPLIER_INVOICE'
  | 'SUPPLIER_RETURN'
  | 'SUPPLIER_COLLECTION'
  | 'inflow'
  | 'outflow'
  | 'transfer'
  | 'payroll'
  | 'EXPENSE'
  | 'POS_SALE'
  | 'CASH_IN'
  | 'CASH_OUT'
  | 'CUSTOMER_COLLECTION'
  | 'SUPPLIER_PAYMENT'

export type HareketSortBy = 'occurredAt' | 'amount' | 'type' | 'description'

export type HareketFilters = {
  accountId: string
  /** Cari ekstre modu: biri dolu ise liste o carinin defteridir. */
  customerId: string
  supplierId: string
  q: string
  kind: HareketTypeFilter
  from: string
  to: string
  amountMin: string
  amountMax: string
  expenseCategoryId: string
  sortBy: HareketSortBy
  sortDir: 'asc' | 'desc'
  /** Aynı gün art arda POS satışlarını tek satırda topla. */
  collapsePos: boolean
}

export const DEFAULT_HAREKET_FILTERS: HareketFilters = {
  accountId: '',
  customerId: '',
  supplierId: '',
  q: '',
  kind: '',
  from: '',
  to: '',
  amountMin: '',
  amountMax: '',
  expenseCategoryId: '',
  sortBy: 'occurredAt',
  sortDir: 'desc',
  collapsePos: true,
}

export type HareketPage = {
  items: HareketItem[]
  total: number
  page: number
  pageSize: number
  periodIn: number
  periodOut: number
  periodNet: number
  openingBalance: number | null
  closingBalance: number | null
}

type Raw = Record<string, unknown>

function asMap(v: unknown): Raw | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : null
}

function n(v: unknown): number {
  const x = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.'))
  return Number.isFinite(x) ? x : 0
}

function s(v: unknown): string {
  return v == null ? '' : String(v).trim()
}

function nullableNum(v: unknown): number | null {
  if (v == null || v === '') return null
  const x = Number(v)
  return Number.isFinite(x) ? x : null
}

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: BOSS_WALL_TZ })
const timeFmt = new Intl.DateTimeFormat('tr-TR', { timeZone: BOSS_WALL_TZ, hour: '2-digit', minute: '2-digit' })

function directionOf(type: string, raw: number, pending: boolean): HareketDirection {
  if (NON_CASH_TYPES.has(type)) return 'none'
  if (type === 'EXPENSE' && pending) return 'none'
  if (OUTFLOW_TYPES.has(type)) return 'out'
  if (raw < 0) return 'out'
  if (raw === 0) return 'none'
  return 'in'
}

function partyName(v: unknown): string {
  const m = asMap(v)
  return m ? s(m.fullName ?? m.name) : ''
}

export function mapHareket(raw: unknown, i: number): HareketItem {
  const row = asMap(raw) ?? {}
  const type = s(row.type)
  const rawAmount = n(row.amount)
  const account = asMap(row.account)
  const accountId = s(row.accountId ?? account?.id)
  const payStatus = s(row.expensePaymentStatus)
  const pending = type === 'EXPENSE' && (payStatus ? payStatus === 'pending' : !accountId)
  const direction = directionOf(type, rawAmount, pending)
  const amount = Math.abs(rawAmount)
  const signed = direction === 'in' ? amount : direction === 'out' ? -amount : 0
  const occurredAt = s(row.occurredAt ?? row.createdAt)
  const d = new Date(occurredAt)
  const valid = !Number.isNaN(d.getTime())
  const collapse = asMap(row.posSaleCollapse)
  const members = Array.isArray(collapse?.members) ? (collapse!.members as unknown[]) : []
  const counterpart = asMap(row.transferCounterpart)
  const groupKey = s(row.groupKey)
  const typeLabel = groupKey.startsWith('pos-open-acct-') ? 'Açık hesap satış' : hareketTypeLabel(type)
  const src = sourceOf(type, groupKey)
  return {
    id: s(row.id) || `row-${i}`,
    type,
    typeLabel,
    direction,
    signed,
    amount,
    occurredAt,
    day: valid ? dayFmt.format(d) : '',
    time: valid ? timeFmt.format(d) : '',
    description: s(row.description),
    accountId,
    accountName: account ? s(account.name) : '',
    counterpartName: counterpart ? s(counterpart.name) : '',
    customerName: partyName(row.customer),
    supplierName: partyName(row.supplier),
    personnelName: s(row.personnelName),
    createdBy: s(row.createdByLabel),
    paymentMethod: s(row.paymentMethod),
    expenseCategoryId: s(row.expenseCategoryId),
    expenseSubcategoryId: s(row.expenseSubcategoryId),
    expensePending: pending,
    runningBalance: nullableNum(row.runningBalance),
    posCount: collapse ? n(collapse.count) : 0,
    posMembers: members.map((m, j) => {
      const mm = asMap(m) ?? {}
      return {
        id: s(mm.id) || `m-${j}`,
        amount: Math.abs(n(mm.amount)),
        occurredAt: s(mm.occurredAt),
        label: s(mm.paymentLabel ?? mm.description),
      }
    }),
    groupKey,
    editable: src.editable,
    deletable: src.deletable,
    cariSigned: cariLedgerAmount(row, type, rawAmount, accountId, pending),
  }
}

/** Satırın başlığı: açıklama yoksa tür + karşı taraf. */
export function hareketTitle(h: HareketItem): string {
  if (h.posCount > 1) return `${h.posCount} POS satışı`
  if (h.description) return h.description
  const party = h.customerName || h.supplierName || h.personnelName || h.counterpartName
  return party ? `${h.typeLabel} · ${party}` : h.typeLabel
}

export function filtersToQuery(f: HareketFilters, page: number, pageSize: number): Record<string, string> {
  const q: Record<string, string> = {
    page: String(page),
    pageSize: String(pageSize),
    take: String(pageSize),
    sortBy: f.sortBy,
    sortDir: f.sortDir,
  }
  if (f.customerId) q.customerId = f.customerId
  else if (f.supplierId) q.supplierId = f.supplierId
  else if (f.accountId) {
    q.accountId = f.accountId
    q.includeRunningBalance = '1'
  }
  if (f.q.trim()) q.q = f.q.trim()
  if (f.kind === 'inflow' || f.kind === 'outflow' || f.kind === 'transfer' || f.kind === 'payroll') {
    q.typeGroup = f.kind
  } else if (f.kind) {
    q.type = f.kind
  }
  if (f.from) q.from = f.from
  if (f.to) q.to = f.to
  if (f.amountMin.trim()) q.amountMin = f.amountMin.trim()
  if (f.amountMax.trim()) q.amountMax = f.amountMax.trim()
  if (f.expenseCategoryId) q.expenseCategoryId = f.expenseCategoryId
  if (f.collapsePos && !f.customerId && !f.supplierId) q.collapsePosSales = '1'
  return q
}

export async function fetchHareketler(
  f: HareketFilters,
  page: number,
  pageSize = 50,
): Promise<{ ok: true; data: HareketPage } | { ok: false; error: string }> {
  const res = await bossFetch<Raw>('/api/accounting/transactions', {
    query: filtersToQuery(f, page, pageSize),
    timeoutMs: 25_000,
  })
  if (!res.ok || !res.data) {
    return { ok: false, error: res.error || 'Hareketler yüklenemedi.' }
  }
  const d = res.data
  const list = Array.isArray(d.items) ? d.items : Array.isArray(d.transactions) ? (d.transactions as unknown[]) : []
  const summary = asMap(d.summary) ?? {}
  return {
    ok: true,
    data: {
      items: (list as unknown[]).map(mapHareket),
      total: n(d.total),
      page: n(d.page) || page,
      pageSize: n(d.pageSize) || pageSize,
      periodIn: n(summary.in),
      periodOut: n(summary.out),
      periodNet: n(summary.net),
      openingBalance: nullableNum(d.openingBalance),
      closingBalance: nullableNum(d.closingBalance),
    },
  }
}

function invalidateAccountingCaches() {
  invalidateBossCache('api:accounting')
  invalidateBossCache('fn:loadKasaDashboard')
  invalidateBossCache('fn:loadFinansDashboard')
  invalidateBossCache('fn:loadAccountsPage')
  invalidateBossCache('page:finans')
  invalidateBossCache('page:kasa')
  invalidateBossCache('page:kasa-ledger:')
}

export async function updateHareket(
  id: string,
  patch: { amount?: number; occurredAt?: string; description?: string | null; expenseCategoryId?: string | null },
): Promise<{ ok: boolean; error?: string }> {
  const res = await bossFetch(`/api/accounting/transactions/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })
  if (res.ok) {
    invalidateAccountingCaches()
    invalidateBossCache('page:cariler')
  }
  return { ok: res.ok, error: res.ok ? undefined : res.error || 'Hareket güncellenemedi.' }
}

/** Cari tahsilat (müşteri) / ödeme (tedarikçi) — kasa veya banka hesabından. */
export async function postCariMovement(input: {
  party: CariParty
  partyId: string
  partyName?: string
  accountId: string
  amount: number
  description?: string
  occurredAt?: string
}): Promise<{ ok: boolean; error?: string }> {
  const body: Record<string, unknown> = {
    action: input.party === 'customer' ? 'CUSTOMER_COLLECTION' : 'SUPPLIER_PAYMENT',
    accountId: input.accountId,
    amount: input.amount,
    description: input.description?.trim() || undefined,
    occurredAt: input.occurredAt || undefined,
  }
  if (input.party === 'customer') {
    body.customerId = input.partyId
    if (input.partyName) body.customerName = input.partyName
  } else {
    body.supplierId = input.partyId
    if (input.partyName) body.supplierName = input.partyName
  }
  const res = await bossFetch('/api/accounting/transactions', { method: 'POST', body: JSON.stringify(body) })
  if (res.ok) {
    invalidateAccountingCaches()
    invalidateBossCache('page:cariler')
  }
  return { ok: res.ok, error: res.ok ? undefined : res.error || 'Kaydedilemedi.' }
}

export async function deleteHareket(id: string): Promise<{ ok: boolean; error?: string }> {
  const res = await bossFetch(`/api/accounting/transactions/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (res.ok) {
    invalidateAccountingCaches()
    invalidateBossCache('page:cariler')
  }
  return { ok: res.ok, error: res.ok ? undefined : res.error || 'Hareket silinemedi.' }
}

/* ── Tarih aralığı kısayolları (İstanbul iş günü) ─────────────────────────── */

export type HareketRangeKey = 'today' | 'yesterday' | 'week' | 'month' | 'lastMonth' | 'last30' | 'all' | 'custom'

export const HAREKET_RANGES: Array<{ id: HareketRangeKey; label: string }> = [
  { id: 'all', label: 'Tüm zamanlar' },
  { id: 'today', label: 'Bugün' },
  { id: 'yesterday', label: 'Dün' },
  { id: 'week', label: 'Bu hafta' },
  { id: 'month', label: 'Bu ay' },
  { id: 'lastMonth', label: 'Geçen ay' },
  { id: 'last30', label: 'Son 30 gün' },
  { id: 'custom', label: 'Tarih seç' },
]

export function rangeFor(key: HareketRangeKey, today = bossTodayYmd()): { from: string; to: string } {
  const p = parseBossYmd(today)!
  switch (key) {
    case 'today':
      return { from: today, to: today }
    case 'yesterday': {
      const y = addDaysYmd(today, -1)
      return { from: y, to: y }
    }
    case 'week': {
      // Pazartesi başlangıç
      const wd = (new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() + 6) % 7
      return { from: addDaysYmd(today, -wd), to: today }
    }
    case 'month':
      return { from: ymdFromParts(p.year, p.month, 1), to: today }
    case 'lastMonth': {
      const y = p.month === 1 ? p.year - 1 : p.year
      const m = p.month === 1 ? 12 : p.month - 1
      const first = ymdFromParts(y, m, 1)
      const last = addDaysYmd(ymdFromParts(p.year, p.month, 1), -1)
      return { from: first, to: last }
    }
    case 'last30':
      return { from: addDaysYmd(today, -29), to: today }
    default:
      return { from: '', to: '' }
  }
}

/** Seçili from/to bir kısayola denk geliyorsa onun anahtarı. */
export function rangeKeyOf(from: string, to: string): HareketRangeKey {
  if (!from && !to) return 'all'
  for (const r of HAREKET_RANGES) {
    if (r.id === 'all' || r.id === 'custom') continue
    const x = rangeFor(r.id)
    if (x.from === from && x.to === to) return r.id
  }
  return 'custom'
}

export function formatYmdTR(ymd: string): string {
  const p = parseBossYmd(ymd)
  if (!p) return ymd
  return new Date(Date.UTC(p.year, p.month - 1, p.day, 12)).toLocaleDateString('tr-TR', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function formatDayHeaderTR(ymd: string, today = bossTodayYmd()): string {
  if (ymd === today) return 'Bugün'
  if (ymd === addDaysYmd(today, -1)) return 'Dün'
  const p = parseBossYmd(ymd)
  if (!p) return ymd
  return new Date(Date.UTC(p.year, p.month - 1, p.day, 12)).toLocaleDateString('tr-TR', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(p.year !== parseBossYmd(today)!.year ? { year: 'numeric' } : {}),
  })
}

/** ISO → <input type="datetime-local"> değeri (İstanbul). */
export function isoToLocalInput(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BOSS_WALL_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)
  const g = (t: string) => parts.find((x) => x.type === t)?.value ?? ''
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`
}
