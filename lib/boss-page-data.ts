/**
 * Loaders for non-P0 Boss pages — API first, mock fallback.
 */
import {
  PRODUCT_REPORT,
  SISTEM_CARDS,
  type MenuItem,
  type Product,
  type ServiceChannel,
  type Cari,
  type Lisans,
  type Account,
  type ReportPeriod,
  type ProductRow,
  type SistemCard,
  type SahipAylik,
} from '@/lib/boss-mock'
import {
  bossFetch,
  fetchSalesAnalysisTodayFull,
  todayYmd,
  bossLoadError,
} from '@/lib/boss-api'
import { readNativeSession } from '@/lib/boss-bridge'
import {
  BOSS_TTL,
  CACHE_KEY_SISTEM_HUB,
  invalidateBossCache,
  withBossCache,
} from '@/lib/boss-page-cache'
import { formatMoneyTR, liraTR, parseMoneyTR } from '@/lib/boss-money'
import { addDaysYmd, isBossYmd, istanbulYmd } from '@/lib/boss-wall-clock'

function num(v: unknown): number {
  return parseMoneyTR(v)
}

function asMap(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function asList(v: unknown): unknown[] {
  return Array.isArray(v) ? v : []
}

function str(v: unknown, fallback = ''): string {
  if (v == null) return fallback
  const s = String(v).trim()
  return s || fallback
}

/** `u-kg` / unitId → okunur birim (kg). UUID benzeri id gösterme. */
export function formatStockUnit(raw: unknown): string {
  const s = str(raw)
  if (!s) return 'adet'
  if (/^u[-_]/i.test(s)) {
    const label = s.replace(/^u[-_]/i, '').trim()
    return label || 'adet'
  }
  if (/^[0-9a-f]{8}-/i.test(s) || s.length > 24) return 'adet'
  return s
}

function fmtDateShort(iso: unknown): string {
  const s = str(iso)
  if (!s) return '—'
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return s.slice(0, 10)
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })
}

function fmtDateTime(iso: unknown): string {
  const s = str(iso)
  if (!s) return '—'
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return s.slice(0, 16)
  return d.toLocaleString('tr-TR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

// ── Catalog → menu / urunler ─────────────────────────────────────────────────

type CatalogRow = Record<string, unknown>

function catalogRowPrice(row: CatalogRow): number {
  const direct = parseMoneyTR(row.price ?? row.salePrice ?? row.unitPrice)
  if (direct > 0) return direct
  const sp = row.servicePrices
  if (sp && typeof sp === 'object' && !Array.isArray(sp)) {
    const map = sp as Record<string, unknown>
    for (const key of ['dinein', 'dine_in', 'takeaway', 'delivery', 'self', 'room', 'online', 'qr_menu']) {
      const block = map[key]
      if (block && typeof block === 'object') {
        const sale = parseMoneyTR((block as { sale?: unknown }).sale)
        if (sale > 0) return sale
      }
    }
    for (const block of Object.values(map)) {
      if (block && typeof block === 'object') {
        const sale = parseMoneyTR((block as { sale?: unknown }).sale)
        if (sale > 0) return sale
      }
    }
  }
  const prices = row.prices
  if (prices && typeof prices === 'object' && !Array.isArray(prices)) {
    const p = prices as Record<string, unknown>
    const fromMap = parseMoneyTR(p.dinein ?? p.dine_in ?? p.default ?? Object.values(p)[0])
    if (fromMap > 0) return fromMap
  }
  return parseMoneyTR(row.singleOriginalPrice)
}

function mapCatalogRow(row: CatalogRow): MenuItem & { sku: string; categoryId?: string } {
  const name = str(row.nameTr ?? row.name ?? row.title, 'Ürün')
  const price = catalogRowPrice(row)
  const stockStatus = row.stockStatus
  const depleted =
    stockStatus === false ||
    stockStatus === 0 ||
    stockStatus === 'depleted' ||
    row.depleted === true ||
    row.isDepleted === true
  const statusKey = str(row.status).toLocaleLowerCase('tr-TR')
  const active =
    row.active !== false &&
    row.isActive !== false &&
    row.hidden !== true &&
    row.isHidden !== true &&
    statusKey !== 'passive' &&
    statusKey !== 'pasif'
  const servicePricesRaw = row.servicePrices
  const servicePrices =
    servicePricesRaw && typeof servicePricesRaw === 'object' && !Array.isArray(servicePricesRaw)
      ? (servicePricesRaw as Record<string, { sale: string; original: string }>)
      : undefined
  const prodRaw = row.productionAreasByService
  const productionAreasByService =
    prodRaw && typeof prodRaw === 'object' && !Array.isArray(prodRaw)
      ? (prodRaw as Record<string, string[]>)
      : undefined

  return {
    id: str(row.uuid ?? row.id),
    name,
    category: str(row.categoryName ?? row.category ?? 'Diğer', 'Diğer'),
    price: Math.round(price * 100) / 100,
    active,
    tukendi: depleted,
    stock: depleted ? 0 : null,
    sku: str(row.code ?? row.plu ?? ''),
    code: str(row.code ?? row.plu ?? ''),
    categoryId: str(row.categoryId ?? row.category_id) || undefined,
    priceByService: row.priceByService === true,
    servicePrices,
    taxRateId: str(row.taxRateId) || undefined,
    taxLabel: str(row.taxLabel) || undefined,
    productionByService: row.productionByService === true,
    productionAreasByService,
  }
}

function toProduct(m: MenuItem & { sku: string }): Product {
  // Gerçek stok miktarı API'de yok — sayı uydurma; yalnızca tükendi/satışta durumu
  return {
    id: m.id,
    name: m.name,
    category: m.category,
    sku: m.sku || m.id.slice(0, 8),
    stock: null,
    unit: 'adet',
    minStock: null,
    status: m.tukendi ? 'tukendi' : 'normal',
    price: liraTR(m.price, m.price % 1 === 0 ? 0 : 2),
  }
}

export type CatalogPageData = {
  items: MenuItem[]
  categories: string[]
  products: Product[]
  productCategories: string[]
  source: 'api' | 'mock'
}

export async function loadCatalogPage(): Promise<CatalogPageData> {
  return withBossCache(
    'page:catalog',
    BOSS_TTL.definitions,
    async () => {
      // Oturum yokken de mock menü gösterilmez — boş katalog
      const empty: CatalogPageData = {
        items: [],
        categories: ['Tümü'],
        products: [],
        productCategories: ['Tümü'],
        source: 'mock',
      }
      const session = readNativeSession()
      if (!session?.token) return empty

      // 200 ürün sınırı yok: toplam bitene kadar 500'lük sayfalarla çekilir (güvenlik sınırı 3000).
      const PAGE = 500
      const res = await bossFetch<{ rows?: CatalogRow[]; total?: number }>(
        '/api/products/catalog/page',
        { query: { offset: '0', limit: String(PAGE) } },
      )
      if (!res.ok || !res.data) throw bossLoadError(res, 'Ürünler alınamadı.')
      const rows = asList(res.data.rows) as CatalogRow[]
      const total = num(res.data.total)
      for (let offset = PAGE; offset < Math.min(total, 3000) && rows.length < total; offset += PAGE) {
        const more = await bossFetch<{ rows?: CatalogRow[] }>('/api/products/catalog/page', {
          query: { offset: String(offset), limit: String(PAGE) },
        })
        const chunk = asList(more.data?.rows) as CatalogRow[]
        if (!more.ok || !chunk.length) break
        rows.push(...chunk)
      }
      if (!rows.length) {
        return { items: [], categories: ['Tümü'], products: [], productCategories: ['Tümü'], source: 'api' }
      }

      const items = rows.map(mapCatalogRow)
      const cats = Array.from(new Set(items.map((i) => i.category))).sort()
      const products = items.map(toProduct)
      return {
        items,
        categories: ['Tümü', ...cats],
        products,
        productCategories: ['Tümü', ...cats],
        source: 'api' as const,
      }
    },
    { persist: true, isCacheable: (d) => d.source === 'api' },
  )
}

/**
 * Ürünü satışa kapatır / açar. Sunucu tam satır ister (ad, kategori, birim, vergi zorunlu);
 * bu yüzden önce ürünün güncel satırı alınır, yalnız satış durumu değiştirilip geri gönderilir.
 */
export async function patchProductStockStatus(
  uuid: string,
  _code: string,
  stockStatus: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const { loadProductCatalogRow } = await import('@/lib/boss-product-editor')
  const row = await loadProductCatalogRow(uuid)
  if (!row) return { ok: false, error: 'Ürün bilgisi alınamadı. Tekrar deneyin.' }
  return saveProductCatalogRow({ ...row, stockStatus })
}

function invalidateCatalogCaches(uuid?: string) {
  invalidateBossCache('page:catalog')
  invalidateBossCache('fn:loadCatalogPage')
  if (uuid) invalidateBossCache(`page:product-row:${uuid}`)
}

/** Katalog satırı kaydı — tam satır gönderilmeli (kısmi patch ad/kategori siler). */
export async function saveProductCatalogRow(
  row: Record<string, unknown>,
  opts?: { replaceProductCode?: string },
): Promise<{ ok: boolean; error?: string }> {
  const uuid = str(row.uuid)
  const code = str(row.code)
  if (!uuid && !code) return { ok: false, error: 'Ürün kimliği yok.' }
  const patch: { row: Record<string, unknown>; replaceProductCode?: string } = { row }
  const replace = str(opts?.replaceProductCode)
  if (replace) patch.replaceProductCode = replace
  const res = await bossFetch('/api/products', {
    method: 'POST',
    body: JSON.stringify({ bulkProductPatches: [patch] }),
    timeoutMs: 60_000,
  })
  if (res.ok) {
    invalidateCatalogCaches(uuid)
    return { ok: true }
  }
  return { ok: false, error: res.error || 'Kayıt başarısız' }
}

/** Yeni ürün — tek satır POST (toplu patch oluşturmaz). */
export async function createProductCatalogRow(
  row: Record<string, unknown>,
): Promise<{ ok: boolean; error?: string; uuid?: string }> {
  const code = str(row.code)
  if (!code) return { ok: false, error: 'PLU zorunludur.' }
  const body = { ...row }
  delete body.uuid
  const res = await bossFetch<unknown>('/api/products', {
    method: 'POST',
    body: JSON.stringify(body),
    timeoutMs: 60_000,
  })
  if (!res.ok) return { ok: false, error: res.error || 'Ürün eklenemedi.' }
  const map = asMap(res.data)
  const item = asMap(map?.item) ?? map
  const uuid = str(item?.uuid)
  invalidateCatalogCaches(uuid)
  return { ok: true, uuid: uuid || undefined }
}

export async function deleteProductCatalogRow(
  uuid: string,
): Promise<{ ok: boolean; error?: string; outcome?: 'deleted' | 'deactivated' }> {
  const id = str(uuid)
  if (!id) return { ok: false, error: 'Ürün kimliği yok.' }
  const res = await bossFetch<{ ok?: boolean; outcome?: string }>('/api/products/by-uuid/' + encodeURIComponent(id), {
    method: 'DELETE',
    timeoutMs: 30_000,
  })
  if (!res.ok) return { ok: false, error: res.error || 'Ürün silinemedi.' }
  invalidateCatalogCaches(id)
  const outcome = str(res.data?.outcome)
  return {
    ok: true,
    outcome: outcome === 'deactivated' ? 'deactivated' : 'deleted',
  }
}

/** Menü yönetimi — ürün satırı kısmi güncelleme (fiyat / KDV / üretim yeri vb.). */
export async function patchProductCatalogRow(
  row: Record<string, unknown>,
): Promise<boolean> {
  return (await saveProductCatalogRow(row)).ok
}

export type BossTaxRateOption = { id: string; label: string; rate: number }
export type BossProductionAreaOption = { id: string; name: string }

export async function loadBossTaxRates(): Promise<BossTaxRateOption[]> {
  const res = await bossFetch<unknown>('/api/definitions/finance')
  if (!res.ok || res.data == null) return []
  const map = asMap(res.data)
  const list = asList(map?.taxRates ?? map?.tax_rates ?? map?.items)
  return list
    .map((raw) => {
      const row = asMap(raw) ?? {}
      const id = str(row.id ?? row.taxRateId)
      if (!id) return null
      const rate = num(row.rate ?? row.percent)
      const name = str(row.name ?? row.label, `%${rate}`)
      const label = name.includes('%') ? name : `${name} (%${rate})`
      return { id, label, rate }
    })
    .filter((x): x is BossTaxRateOption => x != null)
}

export async function loadBossProductionAreas(): Promise<BossProductionAreaOption[]> {
  const res = await bossFetch<unknown>('/api/definitions/production-areas')
  if (!res.ok || res.data == null) return []
  const map = asMap(res.data)
  const list = asList(map?.areas ?? map?.items ?? map?.rows ?? res.data)
  return list
    .map((raw) => {
      const row = asMap(raw) ?? {}
      const id = str(row.id ?? row.uuid)
      if (!id) return null
      return { id, name: str(row.name ?? row.title, 'Üretim yeri') }
    })
    .filter((x): x is BossProductionAreaOption => x != null)
}

// ── Personel ─────────────────────────────────────────────────────────────────

// Kadro, puantaj ve personel kartı yükleyicileri `lib/boss-personel-data.ts` içindedir.

// ── Servis kanalları ─────────────────────────────────────────────────────────

const CHANNEL_META: Record<string, { label: string; description: string }> = {
  dinein: { label: 'Masa', description: 'Restoran içi masa servisi' },
  dine_in: { label: 'Masa', description: 'Restoran içi masa servisi' },
  delivery: { label: 'Paket', description: 'Kapıda teslimat siparişleri' },
  paket: { label: 'Paket', description: 'Kapıda teslimat siparişleri' },
  takeaway: { label: 'Gel-al', description: 'Müşterinin kendi teslim alması' },
  gelal: { label: 'Gel-al', description: 'Müşterinin kendi teslim alması' },
  self: { label: 'Self', description: 'Self-servis kiosk siparişleri' },
  online: { label: 'Online', description: 'Web ve uygulama üzerinden siparişler' },
  qr_menu: { label: 'QR', description: 'Masa QR kodu ile sipariş' },
  qr: { label: 'QR', description: 'Masa QR kodu ile sipariş' },
  room: { label: 'Oda', description: 'Oda servisi siparişleri' },
}

/** Boss’ta gösterilmez: perakende tezgâh satışı restoran servis türü değildir. */
const BOSS_HIDDEN_CHANNEL_CODES = new Set(['retail'])

const CHANNEL_SORT_INDEX: Record<string, number> = {
  dinein: 0,
  dine_in: 0,
  delivery: 1,
  paket: 1,
  takeaway: 2,
  gelal: 2,
  online: 3,
  qr_menu: 4,
  qr: 4,
  self: 5,
  room: 6,
}

export type KanallarPageData = {
  channels: ServiceChannel[]
  source: 'api' | 'mock'
}

export async function loadKanallarPage(): Promise<KanallarPageData> {
  return withBossCache(
    'page:kanallar:v3',
    BOSS_TTL.definitions,
    async () => {
      const session = readNativeSession()
      if (!session?.token) return { channels: [], source: 'mock' as const }

      const res = await bossFetch<unknown>('/api/service-channels')
      if (!res.ok || res.data == null) throw bossLoadError(res, 'Servis kanalları alınamadı.')

      const raw = Array.isArray(res.data)
        ? res.data
        : asList(asMap(res.data)?.channels ?? asMap(res.data)?.items ?? asMap(res.data)?.rows)

      if (!raw.length) return { channels: [], source: 'api' as const }

      const channels: ServiceChannel[] = raw
        .map((r) => {
          const row = asMap(r) ?? {}
          const code = str(row.code ?? row.id).toLowerCase()
          if (!code || BOSS_HIDDEN_CHANNEL_CODES.has(code)) return null
          const meta = CHANNEL_META[code]
          if (!meta) return null
          const enabled =
            row.isActive === true ||
            row.enabled === true ||
            row.isEnabled === true ||
            row.active === true
          // Kapalı kanal da listede kalır — Boss'tan kapatılan kanal buradan tekrar açılabilsin.
          const label =
            /^dine[\s_-]*in$/i.test(code) || /^dine[\s_-]*in$/i.test(meta.label) ? 'Masa' : meta.label
          return {
            id: code,
            label,
            description: meta.description,
            enabled,
          }
        })
        .filter((c): c is ServiceChannel => c != null)
        .sort(
          (a, b) => (CHANNEL_SORT_INDEX[a.id] ?? 99) - (CHANNEL_SORT_INDEX[b.id] ?? 99),
        )

      return { channels, source: 'api' as const }
    },
    { persist: true, isCacheable: (d) => d.source === 'api' },
  )
}

export async function patchServiceChannelEnabled(code: string, enabled: boolean): Promise<boolean> {
  const res = await bossFetch(`/api/service-channels/${encodeURIComponent(code)}`, {
    method: 'PATCH',
    // cloud: tenantPatchServiceChannelActive → body.isActive
    body: JSON.stringify({ isActive: enabled }),
  })
  if (res.ok) {
    invalidateBossCache('page:kanallar')
    invalidateBossCache(CACHE_KEY_SISTEM_HUB)
    invalidateBossCache('fn:loadKanallarPage')
    invalidateBossCache('fn:loadSistemHub')
  }
  return res.ok
}

// ── Stok / Siparişler ────────────────────────────────────────────────────────
// Stok ekranlarının (liste, kritik, fire, sayım, transfer) yükleyicileri `lib/boss-stok-data.ts`,
// online / QR sipariş yükleyicileri `lib/boss-siparis-data.ts`, açık masalar `lib/boss-masalar-data.ts` içinde.

// ── Sistem: ödeme / salon / üretim / uzaktan ─────────────────────────────────

export type PaymentTypeRow = {
  id: string
  name: string
  active: boolean
  code?: string
}

export type SistemOdemeData = {
  payments: PaymentTypeRow[]
  source: 'api' | 'mock'
}

export async function loadOdemePage(): Promise<SistemOdemeData> {
  return withBossCache(
    'page:odeme',
    BOSS_TTL.definitions,
    async () => {
      const session = readNativeSession()
      const mock: PaymentTypeRow[] = [
        { id: '1', name: 'Nakit', active: true },
        { id: '2', name: 'Kredi Kartı', active: true },
        { id: '3', name: 'Yemek Kartı', active: true },
        { id: '4', name: 'Havale', active: false },
        { id: '5', name: 'Cari', active: true },
      ]
      if (!session?.token) return { payments: [], source: 'mock' as const }

      const res = await bossFetch<unknown>('/api/definitions/payment-types')
      if (!res.ok || res.data == null) throw bossLoadError(res, 'Ödeme türleri alınamadı.')

      const raw = Array.isArray(res.data)
        ? res.data
        : asList(asMap(res.data)?.items ?? asMap(res.data)?.rows ?? asMap(res.data)?.paymentTypes)

      if (!raw.length) return { payments: [], source: 'api' as const }

      const payments = raw.map((r, i) => {
        const row = asMap(r) ?? {}
        return {
          id: str(row.id ?? row.uuid ?? i),
          name: str(row.nameTr ?? row.name ?? row.label, `Ödeme ${i + 1}`),
          active: row.active !== false && row.isActive !== false,
          code: str(row.code) || undefined,
        }
      })

      return { payments, source: 'api' as const }
    },
    { persist: true, isCacheable: (d) => d.source === 'api' },
  )
}

export type SalonRow = {
  id: string
  name: string
  tableCount: number
  capacity?: number
}

export type SistemSalonData = {
  salons: SalonRow[]
  totalTables: number
  source: 'api' | 'mock'
}

export async function loadSalonPage(): Promise<SistemSalonData> {
  return withBossCache(
    'page:salon',
    BOSS_TTL.definitions,
    async () => {
      const session = readNativeSession()
      if (!session?.token) {
        return {
          salons: [
            { id: '1', name: 'Ana Salon', tableCount: 20, capacity: 80 },
            { id: '2', name: 'Teras', tableCount: 12, capacity: 40 },
          ],
          totalTables: 32,
          source: 'mock' as const,
        }
      }

      const res = await bossFetch<unknown>('/api/salons')
      if (!res.ok || res.data == null) throw bossLoadError(res, 'Salonlar alınamadı.')

      const raw = Array.isArray(res.data)
        ? res.data
        : asList(asMap(res.data)?.items ?? asMap(res.data)?.salons ?? asMap(res.data)?.rows)

      const salons: SalonRow[] = raw.map((r, i) => {
        const row = asMap(r) ?? {}
        const tables = asList(row.tables ?? row.tableList)
        const tableCount = num(row.tableCount ?? row.tablesCount ?? tables.length)
        return {
          id: str(row.id ?? row.uuid ?? i),
          name: str(row.nameTr ?? row.name, `Salon ${i + 1}`),
          tableCount,
          capacity: num(row.capacity ?? row.guestCapacity) || undefined,
        }
      })

      const totalTables = salons.reduce((a, s) => a + s.tableCount, 0)
      return { salons, totalTables, source: 'api' as const }
    },
    { persist: true, isCacheable: (d) => d.source === 'api' },
  )
}

export type ProductionAreaRow = {
  id: string
  name: string
  active: boolean
}

export type SistemUretimData = {
  areas: ProductionAreaRow[]
  source: 'api' | 'mock'
}

export async function loadUretimPage(): Promise<SistemUretimData> {
  return withBossCache(
    'page:uretim',
    BOSS_TTL.definitions,
    async () => {
      const session = readNativeSession()
      const mock: ProductionAreaRow[] = [
        { id: '1', name: 'Mutfak', active: true },
        { id: '2', name: 'Bar', active: true },
        { id: '3', name: 'Tatlı', active: false },
      ]
      if (!session?.token) return { areas: [], source: 'mock' as const }

      const res = await bossFetch<unknown>('/api/definitions/production-areas')
      if (!res.ok || res.data == null) throw bossLoadError(res, 'Üretim yerleri alınamadı.')

      const raw = Array.isArray(res.data)
        ? res.data
        : asList(asMap(res.data)?.items ?? asMap(res.data)?.areas ?? asMap(res.data)?.rows)

      if (!raw.length) return { areas: [], source: 'api' as const }

      const areas = raw.map((r, i) => {
        const row = asMap(r) ?? {}
        return {
          id: str(row.id ?? row.uuid ?? i),
          name: str(row.nameTr ?? row.name, `Alan ${i + 1}`),
          active: row.active !== false && row.isActive !== false,
        }
      })

      return { areas, source: 'api' as const }
    },
    { persist: true, isCacheable: (d) => d.source === 'api' },
  )
}

export type UzaktanPageData = {
  bridgeOnline: boolean
  bridgeLabel: string
  detail: string
  source: 'api' | 'mock'
}

export async function loadUzaktanPage(): Promise<UzaktanPageData> {
  const session = readNativeSession()
  if (!session?.token) {
    return {
      bridgeOnline: false,
      bridgeLabel: 'Köprü durumu bilinmiyor',
      detail: 'Oturum yok — örnek veri',
      source: 'mock',
    }
  }

  const res = await bossFetch<Record<string, unknown>>('/api/sales/hardware-bridge/status')
  if (!res.ok || !res.data) {
    // API hatası mock değildir — hata durumu detayıyla 'api'
    return {
      bridgeOnline: false,
      bridgeLabel: 'Köprü yanıt vermedi',
      detail: res.error || 'Durum alınamadı',
      source: 'api',
    }
  }

  const d = res.data
  const online =
    d.online === true ||
    d.connected === true ||
    d.isOnline === true ||
    str(d.status).toLowerCase() === 'online'

  return {
    bridgeOnline: online,
    bridgeLabel: online ? 'Köprü çevrimiçi' : 'Köprü çevrimdışı',
    // Şube kodu gibi iç değerler gösterilmez: son görülme + sürüm.
    detail: [
      online ? 'İşletme sunucusu bağlı' : 'Bağlantı bekleniyor',
      !online && str(d.lastSeenAt) ? `son görülme ${fmtDateTime(d.lastSeenAt)}` : '',
      str(d.bridgeVersion) ? `sürüm ${str(d.bridgeVersion)}` : '',
      d.updateAvailable === true ? 'güncelleme var' : '',
    ]
      .filter(Boolean)
      .join(' · '),
    source: 'api',
  }
}

export type SistemHubData = {
  cards: SistemCard[]
  source: 'api' | 'mock'
}

export async function loadSistemHub(): Promise<SistemHubData> {
  return withBossCache(
    CACHE_KEY_SISTEM_HUB,
    BOSS_TTL.definitions,
    async () => {
      const [kanallar, odeme, salon, uretim] = await Promise.all([
        loadKanallarPage(),
        loadOdemePage(),
        loadSalonPage(),
        loadUretimPage(),
      ])

      const cards = SISTEM_CARDS.map((c) => {
        if (c.id === 'kanallar') {
          const n = kanallar.channels.filter((x) => x.enabled).length
          return { ...c, badge: `${n} aktif` }
        }
        if (c.id === 'odeme') {
          const n = odeme.payments.filter((x) => x.active).length
          return { ...c, badge: `${n} aktif` }
        }
        if (c.id === 'salon') {
          return { ...c, badge: `${salon.totalTables} masa` }
        }
        if (c.id === 'uretim') {
          return { ...c, badge: `${uretim.areas.length} birim` }
        }
        return c
      })

      const source =
        kanallar.source === 'api' ||
        odeme.source === 'api' ||
        salon.source === 'api' ||
        uretim.source === 'api'
          ? ('api' as const)
          : ('mock' as const)

      return { cards, source }
    },
    { persist: true, isCacheable: (d) => d.source === 'api' },
  )
}

// ── Cariler ──────────────────────────────────────────────────────────────────

function phoneDigits10(raw: unknown): string {
  const d = str(raw).replace(/\D/g, '')
  return d.length >= 10 ? d.slice(-10) : d
}

function formatTrMobile(raw: unknown): string {
  const d = phoneDigits10(raw)
  if (d.length !== 10) return ''
  if (d === d[0]!.repeat(10)) return ''
  return `0${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}`
}

function isPhoneLikeName(name: string, phoneRaw: unknown): boolean {
  const trimmed = name.trim()
  if (!trimmed) return true
  const want = phoneDigits10(phoneRaw)
  if (want.length < 10) return false
  const got = phoneDigits10(trimmed)
  return got.length >= 10 && got === want
}

function groupNameOf(row: Record<string, unknown>): string {
  const g = asMap(row.customerGroup ?? row.supplierGroup ?? row.group)
  return str(g?.name ?? row.groupName)
}

function cariPartyName(row: Record<string, unknown>, kind: 'musteri' | 'tedarikci'): string {
  const phoneRaw = str(row.phone)
  const phone = formatTrMobile(phoneRaw)
  const candidates = [
    row.crmDisplayName,
    row.officialName,
    row.linkedCustomerName,
    row.fullName,
    row.name,
    row.title,
  ]
  for (const c of candidates) {
    const s = str(c)
    if (s && !isPhoneLikeName(s, phoneRaw)) return s
  }
  return phone || (kind === 'musteri' ? 'Adsız müşteri' : 'Adsız tedarikçi')
}

function cariBalanceOf(row: Record<string, unknown>): number {
  const ledger = row.accountingBalance
  if (ledger != null && str(ledger) !== '') return num(ledger)
  return num(row.openingBalance)
}

export function mapCariRow(raw: unknown, i: number, type: Cari['type']): Cari {
  const row = asMap(raw) ?? {}
  const name = cariPartyName(row, type)
  const phone = formatTrMobile(row.phone)
  const group = groupNameOf(row)
  const subtitle = phone && phone !== name ? phone : group && group !== name ? group : ''
  const hasAccount = type === 'tedarikci' || row.hasCurrentAccount === true
  return {
    id: str(row.id ?? `${type}-${i}`),
    name,
    type,
    balance: hasAccount ? cariBalanceOf(row) : 0,
    lastMovement: subtitle || '—',
    subtitle,
    hasCurrentAccount: hasAccount,
    ledger: [],
  }
}

// Cari listesi (sunucu araması, süzgeç, sayfalama, ekle / düzenle) `lib/boss-cari-data.ts` içindedir.

// ── Lisanslar ────────────────────────────────────────────────────────────────

export type LisanslarPageData = {
  list: Lisans[]
  source: 'api' | 'mock'
}

/** Cloud license-status yanıtı (stock + boss aynı şekil). */
type LicenseStatusApi = {
  ok?: boolean
  productNameTr?: string | null
  productNameEn?: string | null
  validUntil?: string | null
}

function lisansFromStatus(
  id: string,
  fallbackName: string,
  description: string,
  d: LicenseStatusApi,
): Lisans {
  const licensed = d.ok === true
  const until = str(d.validUntil) ? new Date(str(d.validUntil)) : null
  const validTime = until && !Number.isNaN(until.getTime()) ? until.getTime() : null
  const daysLeft =
    licensed && validTime != null
      ? Math.max(0, Math.ceil((validTime - Date.now()) / 86_400_000))
      : null
  const status: Lisans['status'] = !licensed
    ? 'yok'
    : daysLeft != null && daysLeft <= 30
      ? 'yaklasıyor'
      : 'aktif'
  return {
    id,
    name: str(d.productNameTr ?? d.productNameEn, fallbackName),
    description,
    status,
    // Sahte bitiş tarihi yazılmaz — yalnızca API'den gelen validUntil
    expiresAt:
      licensed && validTime != null
        ? new Date(validTime).toLocaleDateString('tr-TR', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })
        : null,
    daysLeft,
  }
}

export async function loadLisanslarPage(): Promise<LisanslarPageData> {
  const session = readNativeSession()
  if (!session?.token) return { list: [], source: 'mock' }

  // Yalnızca gerçek lisans API'lerinden satır üretilir; API'de olmayan ürün için satır yok
  const [stockLic, bossLic] = await Promise.all([
    bossFetch<LicenseStatusApi>('/api/stock/license-status'),
    bossFetch<LicenseStatusApi>('/api/boss/license-status'),
  ])

  const list: Lisans[] = []
  if (stockLic.ok && stockLic.data) {
    list.push(
      lisansFromStatus('stok', 'Stok Takip', 'Gelişmiş depo ve fire yönetimi', stockLic.data),
    )
  }
  if (bossLic.ok && bossLic.data) {
    list.push(
      lisansFromStatus('boss', 'Restroid Boss', 'Patron uygulaması lisansı', bossLic.data),
    )
  }

  return { list, source: 'api' }
}

// ── Kasa hesapları (hareket formu) ───────────────────────────────────────────

export type AccountsPageData = {
  accounts: Account[]
  source: 'api' | 'mock'
}

function mapFinanceAccount(raw: unknown, i: number): Account {
  const row = asMap(raw) ?? {}
  const bal = parseMoneyTR(row.balance ?? row.currentBalance ?? row.computed_balance)
  const kind = str(row.type ?? row.kind).toLowerCase()
  let type: Account['type'] = 'cash'
  if (kind.includes('bank')) type = 'bank'
  else if (kind.includes('pos') || kind.includes('card')) type = 'pos'
  return {
    id: str(row.id ?? i),
    name: str(row.name ?? row.title ?? row.label, `Hesap ${i + 1}`),
    type,
    balance: formatMoneyTR(bal, bal % 1 === 0 ? 0 : 2),
    currency: '₺',
  }
}

export async function loadAccountsPage(): Promise<AccountsPageData> {
  const session = readNativeSession()
  if (!session?.token) return { accounts: [], source: 'mock' }

  // GET /api/accounting/accounts yok — hesap listesi meta’da
  const res = await bossFetch<{ accounts?: unknown[]; cashAccounts?: unknown[] }>(
    '/api/accounting/meta',
  )
  if (!res.ok || !res.data) throw bossLoadError(res, 'Hesaplar alınamadı.')

  const raw = asList(res.data.accounts ?? res.data.cashAccounts)
  const accounts = raw.map(mapFinanceAccount)
  return { accounts, source: 'api' }
}

export type ExpenseCategoryOption = {
  id: string
  name: string
  parentId?: string | null
  children: ExpenseCategoryOption[]
  subcategories: { id: string; name: string }[]
}

function mapExpenseCategoryNode(raw: unknown): ExpenseCategoryOption | null {
  const row = asMap(raw) ?? {}
  const id = str(row.id)
  if (!id) return null
  const nestedSrc = Array.isArray(row.children) && row.children.length > 0 ? row.children : row.subcategories
  const children = asList(nestedSrc)
    .map(mapExpenseCategoryNode)
    .filter((x): x is ExpenseCategoryOption => Boolean(x))
  return {
    id,
    name: str(row.name, 'Kategori'),
    parentId: row.parentId == null || row.parentId === '' ? null : str(row.parentId),
    children,
    subcategories: children.map((c) => ({ id: c.id, name: c.name })),
  }
}

export function flattenExpenseCategoryOptions(
  cats: ExpenseCategoryOption[],
  prefix = '',
): Array<{ id: string; label: string }> {
  const out: Array<{ id: string; label: string }> = []
  for (const c of cats) {
    const label = prefix ? `${prefix} → ${c.name}` : c.name
    out.push({ id: c.id, label })
    out.push(...flattenExpenseCategoryOptions(c.children, label))
  }
  return out
}

export function insertExpenseCategoryChild(
  cats: ExpenseCategoryOption[],
  parentId: string,
  child: ExpenseCategoryOption,
): ExpenseCategoryOption[] {
  return cats.map((n) => {
    if (n.id === parentId) {
      const children = [...n.children, child]
      return { ...n, children, subcategories: children.map((c) => ({ id: c.id, name: c.name })) }
    }
    if (n.children.length === 0) return n
    return { ...n, children: insertExpenseCategoryChild(n.children, parentId, child) }
  })
}

export async function loadExpenseCategories(): Promise<ExpenseCategoryOption[]> {
  const res = await bossFetch<{ categories?: unknown[] }>('/api/accounting/meta')
  if (!res.ok || !res.data) return []
  return asList(res.data.categories)
    .map(mapExpenseCategoryNode)
    .filter((x): x is ExpenseCategoryOption => Boolean(x))
}

export async function createExpenseCategoryLookup(
  name: string,
  parentId?: string,
): Promise<{ id: string; label: string } | null> {
  const res = await bossFetch<{ id?: string; label?: string }>('/api/accounting/lookups', {
    method: 'POST',
    body: JSON.stringify({
      entity: 'expenseCategory',
      name: name.trim(),
      ...(parentId ? { parentId } : {}),
    }),
  })
  if (!res.ok || !res.data?.id) return null
  invalidateBossCache('api:accounting')
  return { id: String(res.data.id), label: String(res.data.label ?? name) }
}

export async function createExpenseSubcategoryLookup(
  name: string,
  parentId: string,
): Promise<{ id: string; label: string } | null> {
  return createExpenseCategoryLookup(name, parentId)
}

export async function createFinanceAccount(input: {
  name: string
  type?: 'cash' | 'bank' | 'card'
}): Promise<{ ok: boolean; account?: Account; error?: string }> {
  const res = await bossFetch<Record<string, unknown>>('/api/accounting/accounts', {
    method: 'POST',
    body: JSON.stringify({
      name: input.name.trim(),
      type: input.type ?? 'cash',
      currencyCode: 'TRY',
      balance: 0,
    }),
  })
  if (!res.ok || !res.data) {
    return { ok: false, error: String(res.error ?? 'Hesap eklenemedi') }
  }
  invalidateBossCache('api:accounting')
  invalidateBossCache('fn:loadAccountsPage')
  invalidateBossCache('fn:loadKasaDashboard')
  invalidateBossCache('page:kasa')
  return { ok: true, account: mapFinanceAccount(res.data, 0) }
}

function invalidateFinanceAccountCaches() {
  invalidateBossCache('api:accounting')
  invalidateBossCache('fn:loadAccountsPage')
  invalidateBossCache('fn:loadKasaDashboard')
  invalidateBossCache('page:kasa')
}

/** Hesap adını değiştirir (panel `PATCH /api/accounting/accounts/:id`). */
export async function renameFinanceAccount(id: string, name: string): Promise<{ ok: boolean; error?: string }> {
  const res = await bossFetch(`/api/accounting/accounts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ name: name.trim() }),
  })
  if (!res.ok) return { ok: false, error: res.error || 'Hesap adı değiştirilemedi.' }
  invalidateFinanceAccountCaches()
  return { ok: true }
}

/** Hesabı siler; hesapta hareket varsa sunucu reddeder ve nedenini döner. */
export async function deleteFinanceAccount(id: string): Promise<{ ok: boolean; error?: string }> {
  const res = await bossFetch(`/api/accounting/accounts/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (!res.ok) return { ok: false, error: res.error || 'Hesap silinemedi.' }
  invalidateFinanceAccountCaches()
  return { ok: true }
}

export async function postCashMovement(input: {
  type: string
  accountId: string
  amount: number
  note?: string
  targetAccountId?: string
  expenseCategoryId?: string
  expenseSubcategoryId?: string
  expenseCategoryName?: string
  expenseSubcategoryName?: string
  /** İstanbul duvar saati `YYYY-AA-GGTSS:dd`; boşsa sunucu «şimdi» yazar. */
  occurredAt?: string
  /** `type: 'avans'` için zorunlu: avansın yazılacağı personel. */
  personnelId?: string
}): Promise<{ ok: boolean; error?: string }> {
  // cloud CreateBody: action (AccountingAction), description — not type/note
  let action = 'CASH_IN'
  if (input.type === 'cikis') action = 'CASH_OUT'
  else if (input.type === 'avans') action = 'ADVANCE_PAYMENT'
  else if (input.type === 'gider') action = 'EXPENSE'
  else if (input.type === 'transfer') action = 'TRANSFER_OUT'

  const body: Record<string, unknown> = {
    accountId: input.accountId,
    amount: input.amount,
    action,
    description: input.note || undefined,
  }
  if (input.occurredAt && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(input.occurredAt)) {
    body.occurredAt = input.occurredAt
  }
  if (action === 'ADVANCE_PAYMENT') {
    if (!input.personnelId) return { ok: false, error: 'Avans için personel seçilmedi.' }
    // Ad gönderilmez: sunucu kimliği bulamazsa adla yeni personel açardı.
    body.personnelId = input.personnelId
  }
  if (action === 'TRANSFER_OUT') {
    body.targetAccountId = input.targetAccountId
  }
  if (action === 'EXPENSE') {
    if (input.expenseCategoryId) body.expenseCategoryId = input.expenseCategoryId
    if (input.expenseSubcategoryId) body.expenseSubcategoryId = input.expenseSubcategoryId
    if (input.expenseCategoryName) body.expenseCategoryName = input.expenseCategoryName
    if (input.expenseSubcategoryName) {
      body.expenseSubcategoryName = input.expenseSubcategoryName
    }
  }

  const res = await bossFetch('/api/accounting/transactions', {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (res.ok) {
    invalidateBossCache('api:accounting')
    invalidateBossCache('fn:loadKasaDashboard')
    invalidateBossCache('fn:loadFinansDashboard')
    invalidateBossCache('fn:loadAccountsPage')
    invalidateBossCache('page:finans')
    invalidateBossCache('page:kasa')
    invalidateBossCache('page:kasa-ledger:')
    if (action === 'ADVANCE_PAYMENT') invalidateBossCache('page:personel-')
  }
  return { ok: res.ok, error: res.error }
}

// ── Raporlar ─────────────────────────────────────────────────────────────────

export type RaporlarPageData = {
  productByPeriod: Record<ReportPeriod, ProductRow[]>
  source: 'api' | 'mock'
}

function mapTopProductRows(list: unknown[]): ProductRow[] {
  return list.slice(0, 20).map((r, i) => {
    const row = asMap(r) ?? {}
    const qty = num(row.qty ?? row.quantity ?? row.count)
    const revenue = num(row.amount ?? row.revenue ?? row.total)
    return {
      rank: i + 1,
      name: str(row.name ?? row.productName ?? row.title, `Ürün ${i + 1}`),
      qty,
      revenue: liraTR(revenue),
      trend: 'flat' as const,
    }
  })
}

export async function loadRaporlarPage(): Promise<RaporlarPageData> {
  const session = readNativeSession()
  if (!session?.token) {
    return { productByPeriod: PRODUCT_REPORT, source: 'mock' }
  }

  const fetchWindow = (days: number) =>
    withBossCache(
      `api:sales-analysis:full:${days}g`,
      BOSS_TTL.kpi,
      () =>
        bossFetch<Record<string, unknown>>('/api/branches/sales-analysis', {
          query: { days: String(days), part: 'full' },
        }),
      { isCacheable: (r) => Boolean(r.ok && r.data) },
    )

  const [today, week, month] = await Promise.all([
    fetchSalesAnalysisTodayFull(),
    fetchWindow(7),
    fetchWindow(30),
  ])

  if (!today.ok && !week.ok && !month.ok) {
    // API hatasında örnek rapor gösterilmez — boş + hata durumu
    return {
      productByPeriod: { 'Bugün': [], '7 Gün': [], '30 Gün': [] },
      source: 'api',
    }
  }

  // Oturum + API varken örnek ürün raporu gösterme — boş liste doğru durum.
  const rowsFor = (res: { data: Record<string, unknown> | null }) =>
    mapTopProductRows(asList(asMap(res.data)?.topProducts))

  return {
    productByPeriod: {
      Bugün: rowsFor(today),
      '7 Gün': rowsFor(week),
      '30 Gün': rowsFor(month),
    },
    source: 'api',
  }
}

// ── Sahip / Z raporları ──────────────────────────────────────────────────────

/** Aylık satır: ekranda biçimli metin, grafik ve renk kararları için ham sayı. */
export type SahipMonth = SahipAylik & {
  /** `YYYY-MM` */
  ym: string
  ciroValue: number
  maliyetValue: number
  karValue: number
  personelValue: number
  shortageValue: number
  surplusValue: number
  /** Önceki aya göre ciro değişimi (%); önceki ay verisi yoksa null. */
  ciroDeltaPct: number | null
}

export type SahipPageData = {
  months: SahipMonth[]
  /** İstenen ay sayısı (bu aydan geriye). */
  span: number
  /** Daha eski aylar istenebilir. */
  hasOlder: boolean
  /** Bazı ayların isteği başarısız oldu (liste eksik olabilir). */
  incomplete: boolean
  source: 'api' | 'mock'
}

export const SAHIP_MONTH_STEP = 4
export const SAHIP_MAX_MONTHS = 12

/**
 * Takvim ayı bazında son `span` ay (başlık = gerçekten o ayın verisi; «son 30 gün» değil).
 * Aylar tek tek önbelleklenir: daha eski aylar istendiğinde yalnız yeni aylar çekilir.
 */
export async function loadSahipPage(span: number = SAHIP_MONTH_STEP): Promise<SahipPageData> {
  const count = Math.max(1, Math.min(SAHIP_MAX_MONTHS, Math.floor(Number(span)) || SAHIP_MONTH_STEP))
  const session = readNativeSession()
  if (!session?.token) return { months: [], span: count, hasOlder: false, incomplete: false, source: 'mock' }

  const [ty, tm] = todayYmd().split('-').map(Number)
  const yms = Array.from({ length: count }, (_, back) => {
    const dt = new Date(Date.UTC(ty, tm - 1 - back, 1))
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`
  })
  const results = await Promise.all(
    yms.map((ym) =>
      withBossCache(
        `api:owner-overview:${ym}`,
        BOSS_TTL.accounting,
        () =>
          bossFetch<Record<string, unknown>>('/api/finance/owner-overview', {
            // Panel Dönem Özeti ile aynı çağrı: payments=1 kapanan satışların tamamını tarar (yoksa ciro eksik kalabilir).
            query: { month: ym, payments: '1' },
            timeoutMs: 30_000,
          }),
        { isCacheable: (r) => Boolean(r.ok && r.data) },
      ),
    ),
  )
  if (!results[0].ok || !results[0].data) throw bossLoadError(results[0], 'Aylık rapor alınamadı.')

  const built = results.map((res, i) => (res.ok && res.data ? buildSahipMonth(res.data, yms[i]) : null))
  const months: SahipMonth[] = []
  built.forEach((m, i) => {
    if (!m) return
    const prev = built[i + 1]
    const ciroDeltaPct =
      prev && prev.ciroValue > 0 ? ((m.ciroValue - prev.ciroValue) / prev.ciroValue) * 100 : null
    const ciroDelta =
      ciroDeltaPct == null ? '—' : `${ciroDeltaPct >= 0 ? '+' : '-'}%${Math.abs(ciroDeltaPct).toFixed(1)}`
    // İlk ay hariç, hiç cirosu olmayan eski aylar listelenmez.
    if (i > 0 && m.ciroValue <= 0) return
    months.push({ ...m, ciroDelta, ciroDeltaPct })
  })
  // Son istenen dilimde hiç ciro yoksa daha eskisi de sorulmaz.
  const lastChunkHasSales = built.slice(-SAHIP_MONTH_STEP).some((m) => m != null && m.ciroValue > 0)
  return {
    months,
    span: count,
    hasOlder: count < SAHIP_MAX_MONTHS && lastChunkHasSales,
    incomplete: built.some((m) => m == null),
    source: 'api',
  }
}

function buildSahipMonth(d: Record<string, unknown>, ym: string): Omit<SahipMonth, 'ciroDeltaPct'> {
  // Cloud FinanceOwnerOverview: sales.summary + periodInsight + payrollByType
  const sales = asMap(d.sales) ?? {}
  const summary = asMap(sales.summary) ?? {}
  const insight = asMap(d.periodInsight) ?? {}
  // Panel `ownerPeriodRevenue`: kapanan adisyonların net satışı (açık adisyon ciroya girmez).
  const ciro = num(summary.closedNetSales ?? summary.netSales)
  const maliyet = num(insight.approxStockIssueCost)
  // Panel `ownerPersonnelCost` kuralı: tahakkuk varsa o, yoksa ödenen maaş; prim eklenir, avans sayılmaz.
  const bordro = (type: string) =>
    asList(d.payrollByType).reduce<number>((t, raw) => (str(asMap(raw)?.type) === type ? t + Math.abs(num(asMap(raw)?.amount)) : t), 0)
  const tahakkuk = bordro('SALARY_ACCRUAL')
  const personel = (tahakkuk > 0 ? tahakkuk : bordro('SALARY_PAYMENT')) + bordro('BONUS_PAYMENT')
  const karRaw = insight.simplifiedNetAfterLoad
  const kar =
    karRaw != null && Number.isFinite(Number(karRaw))
      ? Number(karRaw)
      : ciro - maliyet - Math.abs(num(summary.expenses))
  const foodPct = insight.foodCostProxyPct
  const ratio =
    foodPct != null && Number.isFinite(Number(foodPct))
      ? `${Number(foodPct).toFixed(1)}%`
      : ciro > 0 && maliyet > 0
        ? `${((maliyet / ciro) * 100).toFixed(1)}%`
        : '—'

  const [yy, mm] = ym.split('-').map(Number)
  const monthLabel = new Date(Date.UTC(yy, mm - 1, 1, 12)).toLocaleDateString('tr-TR', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  })
  const shortage = num(asMap(d.cashShiftVariance)?.shortageAmount)
  const surplus = num(asMap(d.cashShiftVariance)?.surplusAmount)
  return {
    ym,
    month: monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1),
    ciro: liraTR(ciro),
    maliyet: liraTR(maliyet),
    karProxy: liraTR(kar),
    personelGider: liraTR(personel),
    ciroDelta: '—',
    maliyetRatio: ratio,
    kasaShortage: liraTR(shortage, 2),
    kasaSurplus: liraTR(surplus, 2),
    closedShifts: Math.max(0, Math.floor(num(asMap(d.cashShiftVariance)?.closedCount))),
    ciroValue: ciro,
    maliyetValue: maliyet,
    karValue: kar,
    personelValue: personel,
    shortageValue: shortage,
    surplusValue: surplus,
  }
}

/**
 * Z `report_at`: köprü SQLite'tan UTC yazar ("YYYY-MM-DD HH:mm:ss", bölgesiz) ya da ISO gönderir.
 * Bölgesiz değer UTC sayılır (panel `zReportAtToIso` ile aynı kural); gösterim İstanbul saatidir.
 */
function zInstant(raw: string): Date | null {
  const t = raw.trim()
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(t)) return null
  const iso = t.replace(' ', 'T')
  const d = new Date(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`)
  return Number.isNaN(d.getTime()) ? null : d
}

function zClock(raw: string): string {
  const d = zInstant(raw)
  if (d) return d.toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' })
  return '--:--'
}

function zDay(raw: string): string {
  const d = zInstant(raw)
  if (d) return d.toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', year: 'numeric' })
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw)
  if (!m) return fmtDateShort(raw)
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)).toLocaleDateString('tr-TR', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

/** Z'nin İstanbul takvim günü (`YYYY-MM-DD`); çözülemezse boş. */
function zDayYmd(raw: string): string {
  const d = zInstant(raw)
  if (d) return istanbulYmd(d)
  return /^\d{4}-\d{2}-\d{2}/.exec(raw.trim())?.[0] ?? ''
}

/** Z listesi satırı. Ödeme kırılımı liste ucunda yoktur; ayrıntı penceresinde ayrıca istenir. */
export type BossZRow = {
  id: string
  zNo: string
  terminal: string
  cashier: string
  time: string
  date: string
  dayYmd: string
  total: string
  totalValue: number
  discountValue: number
  compValue: number
  lossValue: number
  cancelValue: number
  cashCountDifference: number
  cashShiftVariance: number
}

export type ZPageData = {
  reports: BossZRow[]
  page: number
  hasMore: boolean
  source: 'api' | 'mock'
}

export type ZLoadOptions = { from?: string; to?: string; page?: number }

export const Z_PAGE_SIZE = 30

export async function loadZReportsPage(opts: ZLoadOptions = {}): Promise<ZPageData> {
  const page = Math.max(1, Math.floor(Number(opts.page)) || 1)
  const session = readNativeSession()
  if (!session?.token) return { reports: [], page, hasMore: false, source: 'mock' }

  const from = isBossYmd(opts.from) ? opts.from! : ''
  const to = isBossYmd(opts.to) ? opts.to! : ''
  // Gerçek Z arşivi: köprünün fiscal.z_report olayları (TenantFiscalZReportReadModel).
  // Uç günü UTC keser; İstanbul 00:00–03:00 arası alınan Z önceki UTC gününe düşer. Bu yüzden
  // başlangıç bir gün erken istenir, satırlar aşağıda İstanbul gününe göre süzülür.
  const res = await bossFetch<{ items?: unknown[]; pageCount?: unknown }>('/api/finance/z-reports', {
    query: {
      page: String(page),
      pageSize: String(Z_PAGE_SIZE),
      from: from ? addDaysYmd(from, -1) : undefined,
      to: to || undefined,
    },
  })
  if (!res.ok || !res.data) throw bossLoadError(res, 'Z raporları alınamadı.')

  const rows = asList(res.data.items)
  const reports: BossZRow[] = rows
    .map((r, i) => {
      const row = asMap(r) ?? {}
      const reportAt = str(row.reportAt ?? row.occurredAt)
      const zNo = num(row.localZReportId)
      const totalValue = num(row.totalSales ?? row.productAmount)
      const terminal = str(row.cashRegisterLabels)
      const cashier = str(row.cashierName)
      return {
        id: str(row.id ?? `${page}-${i}`),
        zNo: zNo > 0 ? `Z-${zNo}` : str(row.sourceEventId, `Z-${i + 1}`).slice(0, 12),
        terminal: terminal && terminal !== '—' ? terminal : 'Kasa',
        // Sunucu ad bulamazsa "—" ya da "#12" (kasiyer numarası) gönderir; ikisi de gösterilmez.
        cashier: cashier && cashier !== '—' && !cashier.startsWith('#') ? cashier : '',
        time: zClock(reportAt),
        date: zDay(reportAt),
        dayYmd: zDayYmd(reportAt),
        total: liraTR(totalValue),
        totalValue,
        discountValue: num(row.discountAmount),
        compValue: num(row.complimentaryAmount),
        lossValue: num(row.lossAmount),
        cancelValue: num(row.productCanceledAmount),
        cashCountDifference: num(row.cashCountDifference),
        cashShiftVariance: num(row.cashShiftVariance),
      }
    })
    .filter((r) => !r.dayYmd || ((!from || r.dayYmd >= from) && (!to || r.dayYmd <= to)))

  // Oturum + API varken örnek Z listesi gösterme — boş liste doğru durum.
  return {
    reports,
    page,
    hasMore: page < Math.max(1, Math.floor(num(res.data.pageCount))) && rows.length > 0,
    source: 'api',
  }
}

export type BossCashShiftRow = {
  id: string
  seq: number
  mode: 'pool' | 'wallet'
  personnelName: string
  startedAt: string
  closedAt: string | null
  countedAmount: number
  dropAmount: number
  floatLeft: number
  varianceAmount: number
}

export type BossCashShiftSummary = {
  closedCount: number
  shortageAmount: number
  surplusAmount: number
  netVariance: number
}

export type CashShiftsPageData = {
  items: BossCashShiftRow[]
  summary: BossCashShiftSummary
  from: string
  to: string
  page: number
  /** Dönemdeki (süzgece uyan) toplam vardiya sayısı. */
  total: number
  hasMore: boolean
  source: 'api' | 'mock'
}

export type CashShiftsLoadOptions = {
  from?: string
  to?: string
  page?: number
  /** Personel adına göre süz (sunucu ad içinde arar; ekranda tam ad eşleşmesi ayrıca uygulanır). */
  personnelName?: string
}

export const CASH_SHIFT_PAGE_SIZE = 50

export const CASH_SHIFT_NO_PERSONNEL = 'Personel belirtilmemiş'

export async function loadCashShiftsPage(opts: CashShiftsLoadOptions = {}): Promise<CashShiftsPageData> {
  const session = readNativeSession()
  const page = Math.max(1, Math.floor(Number(opts.page)) || 1)
  const to = isBossYmd(opts.to) ? opts.to! : todayYmd()
  const from = isBossYmd(opts.from) && opts.from! <= to ? opts.from! : addDaysYmd(to, -29)
  const empty: CashShiftsPageData = {
    items: [],
    summary: { closedCount: 0, shortageAmount: 0, surplusAmount: 0, netVariance: 0 },
    from,
    to,
    page,
    total: 0,
    hasMore: false,
    source: 'mock',
  }
  if (!session?.token) return empty

  const person = (opts.personnelName ?? '').trim()
  const res = await bossFetch<{
    items?: unknown[]
    summary?: Record<string, unknown>
    total?: unknown
    pageCount?: unknown
  }>('/api/finance/cash-shifts', {
    query: {
      page: String(page),
      pageSize: String(CASH_SHIFT_PAGE_SIZE),
      from,
      to,
      q: person && person !== CASH_SHIFT_NO_PERSONNEL ? person : undefined,
    },
  })
  if (!res.ok || !res.data) throw bossLoadError(res, 'Vardiya raporu alınamadı.')

  const summaryMap = asMap(res.data.summary) ?? {}
  const rawItems = asList(res.data.items)
  const items: BossCashShiftRow[] = rawItems.map((raw, i) => {
    const row = asMap(raw) ?? {}
    const mode = str(row.mode) === 'wallet' ? 'wallet' : 'pool'
    return {
      id: str(row.id ?? `${page}-${i}`),
      seq: Math.max(0, Math.floor(num(row.seq))),
      mode,
      personnelName: str(row.personnelName, CASH_SHIFT_NO_PERSONNEL),
      startedAt: str(row.startedAt),
      closedAt: str(row.closedAt) || null,
      countedAmount: num(row.countedAmount),
      dropAmount: num(row.dropAmount),
      floatLeft: num(row.floatLeft),
      varianceAmount: num(row.varianceAmount),
    }
  })
  return {
    items,
    summary: {
      closedCount: Math.max(0, Math.floor(num(summaryMap.closedCount))),
      shortageAmount: num(summaryMap.shortageAmount),
      surplusAmount: num(summaryMap.surplusAmount),
      netVariance: num(summaryMap.netVariance),
    },
    from,
    to,
    page,
    total: Math.max(items.length, Math.floor(num(res.data.total))),
    hasMore: page < Math.max(1, Math.floor(num(res.data.pageCount))) && rawItems.length > 0,
    source: 'api',
  }
}
