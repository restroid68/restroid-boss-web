/**
 * Stok ekranlarının yükleyicileri: stok listesi, kritik stok, fire, sayımlar, transferler.
 * Panelin `app/api/stock/**` uçlarını kullanır; başarısız istek boş veri diye dönmez (`bossLoadError`).
 */
import { bossFetch, bossLoadError } from '@/lib/boss-api'
import { readNativeSession } from '@/lib/boss-bridge'
import { BOSS_TTL, invalidateBossCache, withBossCache } from '@/lib/boss-page-cache'
import { parseMoneyTR } from '@/lib/boss-money'
import {
  BOSS_WALL_TZ,
  addDaysYmd,
  bossBusinessDayEndHour,
  bossTodayYmd,
  isBossYmd,
  istanbulYmd,
} from '@/lib/boss-wall-clock'

/** Stok ekranlarının önbellek anahtarları — hepsi `page:stok-` ile başlar (birlikte tazelenir). */
export const STOK_CACHE_PREFIX = 'page:stok-'
export const STOK_CACHE = {
  base: 'page:stok-base:v2',
  hub: 'page:stok-hub:v2',
  liste: 'page:stok-liste:v2',
  sayimlar: 'page:stok-sayimlar:v2',
  transferler: 'page:stok-transferler:v2',
  fire: (from: string, to: string) => `page:stok-fire:v2:${from}:${to}`,
} as const

type Rec = Record<string, unknown>

function num(v: unknown): number {
  return parseMoneyTR(v)
}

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

/** `null`/boş → null; sayı değilse null. Sayım satırlarında «sayılmadı» ile 0 ayrılır. */
function numOrNull(v: unknown): number | null {
  if (v == null || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).trim())
  return Number.isFinite(n) ? n : null
}

/** `u-kg` / birim kimliği → okunur birim (kg). İç kimlik gösterilmez. */
export function stokUnitLabel(raw: unknown): string {
  const s = str(raw)
  if (!s) return 'adet'
  if (/^u[-_]/i.test(s)) {
    const label = s.replace(/^u[-_]/i, '').trim()
    return label || 'adet'
  }
  if (/^[0-9a-f]{8}-/i.test(s) || s.length > 24) return 'adet'
  return s
}

export function formatStokQty(n: number): string {
  if (!Number.isFinite(n)) return '0'
  return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3, minimumFractionDigits: 0 }).format(n)
}

function formatStamp(ms: number): string {
  if (!Number.isFinite(ms)) return '—'
  return new Date(ms).toLocaleString('tr-TR', {
    timeZone: BOSS_WALL_TZ,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function stampOf(iso: unknown): { ms: number; label: string } {
  const s = str(iso)
  const ms = s ? Date.parse(s) : NaN
  return { ms, label: Number.isFinite(ms) ? formatStamp(ms) : '—' }
}

/** İş gününün başladığı an (İstanbul, gün sonu saatinde). İstanbul yıl boyu UTC+3. */
export function bossBusinessDayStartMs(ymd: string): number {
  const h = bossBusinessDayEndHour()
  return Date.parse(`${ymd}T${String(h).padStart(2, '0')}:00:00+03:00`)
}

// ── Stok kartları + depo bakiyeleri ──────────────────────────────────────────

export type StokStatus = 'normal' | 'kritik' | 'tukendi'
export type StokKind = 'material' | 'semi' | 'finished'

export type StokWarehouse = { id: string; name: string; active: boolean }

export type StokItem = {
  id: string
  name: string
  kind: StokKind
  unit: string
  /** Kartta tanımlı en az miktar (kart biriminde); 0 = tanımsız. */
  minStock: number
  unitCost: number
  /** Şubedeki bütün depoların toplamı. */
  stock: number
  /** Hiç stok hareketi görmüş mü (görmediyse ve eşiği yoksa «tükendi» sayılmaz). */
  everStocked: boolean
  /** Depo kimliği → o depodaki miktar (yalnız hareket görmüş depolar). */
  byWarehouse: Record<string, number>
  /** Toplam bakiyeye göre durum. */
  status: StokStatus
  value: number
}

export type StokBase = {
  warehouses: StokWarehouse[]
  items: StokItem[]
  source: 'api' | 'mock'
}

export const STOK_STATUS_LABEL: Record<StokStatus, string> = {
  normal: 'Yeterli',
  kritik: 'Azaldı',
  tukendi: 'Tükendi',
}

function statusOf(qty: number, minStock: number, everStocked: boolean): StokStatus {
  // Hiç giriş yapılmamış ve eşiği olmayan kart «tükendi» sayılmaz.
  if (qty <= 0) return everStocked || minStock > 0 ? 'tukendi' : 'normal'
  if (minStock > 0 && qty < minStock) return 'kritik'
  return 'normal'
}

/** Kalem bu depoda hiç hareket gördü mü. */
export function stokInWarehouse(item: StokItem, warehouseId: string): boolean {
  return warehouseId in item.byWarehouse
}

/** `warehouseId` boşsa toplam, doluysa yalnız o depodaki miktar. */
export function stokQtyIn(item: StokItem, warehouseId: string | null): number {
  return warehouseId ? (item.byWarehouse[warehouseId] ?? 0) : item.stock
}

/** `warehouseId` boşsa toplam bakiyeye, doluysa o deponun kendi bakiyesine göre durum. */
export function stokStatusIn(item: StokItem, warehouseId: string | null): StokStatus {
  if (!warehouseId) return item.status
  return statusOf(stokQtyIn(item, warehouseId), item.minStock, stokInWarehouse(item, warehouseId))
}

function cardUnitCost(row: Rec, kind: StokKind): number {
  const direct = numOrNull(row.unitCost)
  if (direct != null) return direct
  if (kind === 'material') return 0
  const total = numOrNull(row.totalCost)
  if (total == null) return 0
  const out = numOrNull(row.outputQty)
  return out && out > 0 ? total / out : total
}

async function loadStokBaseUncached(): Promise<StokBase> {
  if (!readNativeSession()?.token) return { warehouses: [], items: [], source: 'mock' }

  const [whRes, defRes, balRes] = await Promise.all([
    // Pasif depolar da gelir: eski fişler şubeye ait mi diye bakarken gerekir (süzgeçte gösterilmez).
    bossFetch<unknown>('/api/stock/warehouses', { query: { includeInactive: '1' } }),
    bossFetch<Rec>('/api/stock/definitions', { timeoutMs: 20_000 }),
    bossFetch<{
      balances?: Record<string, string>
      balancesByWarehouse?: Record<string, Record<string, string>>
    }>('/api/stock/balances'),
  ])
  // Bakiye gelmeden liste çizilmez: her kalem yanlışlıkla «tükendi» görünürdü.
  if (!defRes.ok) throw bossLoadError(defRes, 'Stok kartları alınamadı.')
  if (!balRes.ok) throw bossLoadError(balRes, 'Stok miktarları alınamadı.')
  if (!whRes.ok) throw bossLoadError(whRes, 'Depolar alınamadı.')

  const whRaw = Array.isArray(whRes.data)
    ? whRes.data
    : asList(asMap(whRes.data)?.items ?? asMap(whRes.data)?.warehouses)
  const warehouses: StokWarehouse[] = whRaw
    .map((w, i) => {
      const row = asMap(w) ?? {}
      return {
        id: str(row.id),
        name: str(row.name, `Depo ${i + 1}`),
        active: row.isActive !== false,
      }
    })
    .filter((w) => w.id)

  const balances = balRes.data?.balances ?? {}
  const byWarehouseRaw = balRes.data?.balancesByWarehouse ?? {}

  const defs: Array<{ row: Rec; kind: StokKind }> = [
    ...asList(defRes.data?.materials).map((r) => ({ row: asMap(r) ?? {}, kind: 'material' as const })),
    ...asList(defRes.data?.semiProducts).map((r) => ({ row: asMap(r) ?? {}, kind: 'semi' as const })),
    ...asList(defRes.data?.finishedProducts).map((r) => ({ row: asMap(r) ?? {}, kind: 'finished' as const })),
  ]

  const items: StokItem[] = []
  for (const { row, kind } of defs) {
    const id = str(row.id)
    // «Yalnız maliyet» kartlarında miktar tutulmaz; silinmiş kart listeye girmez.
    if (!id || row.stockTracked === false || row.deleted === true) continue
    const everStocked = id in balances
    const stock = num(balances[id] ?? 0)
    const byWarehouse: Record<string, number> = {}
    for (const [wid, bucket] of Object.entries(byWarehouseRaw)) {
      if (bucket && id in bucket) byWarehouse[wid] = num(bucket[id])
    }
    const minStock = Math.max(0, num(row.minStock ?? 0))
    const unitCost = cardUnitCost(row, kind)
    items.push({
      id,
      name: str(row.name, 'Malzeme'),
      kind,
      unit: stokUnitLabel(row.unitId),
      minStock,
      unitCost,
      stock,
      everStocked,
      byWarehouse,
      status: statusOf(stock, minStock, everStocked),
      value: Math.max(0, stock) * unitCost,
    })
  }

  return { warehouses, items, source: 'api' }
}

/** Depolar + stok kartları + bakiyeler. Stok ekranlarının hepsi bu kaydı paylaşır. */
export async function loadStokBase(): Promise<StokBase> {
  return withBossCache(STOK_CACHE.base, BOSS_TTL.kpi, loadStokBaseUncached, {
    isCacheable: (d) => d.source === 'api',
  })
}

// ── Stok ana ekranı ──────────────────────────────────────────────────────────

export type StokHubData = StokBase & {
  kpi: {
    toplamDeger: number
    kritikAdet: number
    /** Bugünkü fire tutarı — Fire ekranıyla aynı hesap. Alınamadıysa null. */
    bugunFire: number | null
    /** Açık (tamamlanmamış) sayım sayısı. Alınamadıysa null. */
    acikSayim: number | null
  }
}

export const EMPTY_STOK_HUB: StokHubData = {
  warehouses: [],
  items: [],
  kpi: { toplamDeger: 0, kritikAdet: 0, bugunFire: null, acikSayim: null },
  source: 'mock',
}

/** Açık sayım sayısı: liste duruma göre sıralanır (açıklar önce), sayfalar açık kalmayana dek okunur. */
async function countOpenSayim(): Promise<number | null> {
  let open = 0
  for (let page = 1; page <= 10; page++) {
    const res = await bossFetch<{ rows?: unknown[] }>('/api/stock/inventory-counts', {
      query: { page: String(page), pageSize: '100', sortBy: 'status', sortDir: 'desc' },
    })
    if (!res.ok) return null
    const rows = asList(res.data?.rows)
    const drafts = rows.filter((r) => str(asMap(r)?.status).toLowerCase() === 'draft').length
    open += drafts
    if (rows.length < 100 || drafts < rows.length) break
  }
  return open
}

export async function loadStokHub(): Promise<StokHubData> {
  const base = await loadStokBase()
  if (base.source === 'mock') return { ...EMPTY_STOK_HUB }

  const today = bossTodayYmd()
  const [acikSayim, fire] = await Promise.all([
    countOpenSayim(),
    fetchFireRange(base, today, today).catch(() => null),
  ])

  return {
    ...base,
    kpi: {
      toplamDeger: base.items.reduce((a, i) => a + i.value, 0),
      kritikAdet: base.items.filter((i) => i.status !== 'normal').length,
      bugunFire: fire ? fire.total : null,
      acikSayim,
    },
  }
}

// ── Kalem ayrıntısı: son hareketler ──────────────────────────────────────────

export type StokMovement = {
  id: string
  label: string
  /** Giriş artı, çıkış eksi. */
  delta: number
  warehouse: string
  when: string
  by: string
}

function movementLabel(row: Rec): string {
  const note = str(row.note)
  if (note.includes('Mamül giriş') || note.includes('Hammadde')) return 'Üretim'
  if (note.includes('Parçalama |')) return 'Parçalama'
  if (str(row.movementType) === 'transfer') return 'Depo transferi'
  return str(row.direction) === 'in' ? 'Stok girişi' : 'Stok çıkışı'
}

/** Kalemin son stok hareketleri (ayrıntı penceresi açılınca bir kez çekilir). */
export async function loadStokMovements(itemId: string, limit = 8): Promise<StokMovement[]> {
  const res = await bossFetch<{ rows?: unknown[] }>('/api/stock/ledger', {
    query: { itemCode: itemId, page: '1', limit: String(limit) },
  })
  if (!res.ok) throw bossLoadError(res, 'Hareketler alınamadı.')
  const rows = Array.isArray(res.data) ? [] : asList(res.data?.rows)
  return rows.map((r, i) => {
    const row = asMap(r) ?? {}
    return {
      id: str(row.id, String(i)),
      label: movementLabel(row),
      delta: num(row.quantityDelta),
      warehouse: str(row.warehouseName),
      when: stampOf(row.occurredAt).label,
      by: str(row.createdByName),
    }
  })
}

// ── En az miktarı düzenleme ──────────────────────────────────────────────────

export type StokSaveResult = { ok: true } | { ok: false; error: string }

function withMinStock(snap: Rec, itemId: string, minStock: number): Rec | null {
  if (
    !Array.isArray(snap.materials) ||
    !Array.isArray(snap.semiProducts) ||
    !Array.isArray(snap.finishedProducts)
  ) {
    return null
  }
  let found = false
  const materials = (snap.materials as unknown[]).map((m) => {
    const row = asMap(m)
    if (!row || str(row.id) !== itemId) return m
    found = true
    const next: Rec = { ...row }
    if (minStock > 0) next.minStock = minStock
    else delete next.minStock
    return next
  })
  if (!found) return null
  const next: Rec = { ...snap, materials }
  delete next.revision
  return next
}

/**
 * Malzeme kartının «en az miktar» alanını kaydeder. Panelin stok kartı kaydıyla aynı uç:
 * kartlar tek belge olarak tutulur, bu yüzden güncel belge okunur, yalnız bu alan değiştirilip
 * sürüm denetimiyle geri yazılır. Arada başkası kaydettiyse sunucunun döndürdüğü güncel belge
 * üstünde bir kez daha denenir; başkasının değişikliği ezilmez.
 */
export async function saveStokMinStock(itemId: string, minStock: number): Promise<StokSaveResult> {
  if (!Number.isFinite(minStock) || minStock < 0) return { ok: false, error: 'Geçerli bir miktar girin.' }
  const get = await bossFetch<Rec>('/api/stock/definitions', { timeoutMs: 20_000 })
  if (!get.ok || !get.data) return { ok: false, error: get.error || 'Stok kartları alınamadı.' }

  let snap: Rec = get.data
  let revision = str(snap.revision)
  for (let attempt = 0; attempt < 2; attempt++) {
    // Sürüm bilgisi yoksa yazılmaz: denetimsiz kayıt başkasının değişikliğini ezebilir.
    if (!revision) return { ok: false, error: 'Kart şu an düzenlenemiyor. Yönetim panelinden değiştirin.' }
    const next = withMinStock(snap, itemId, minStock)
    if (!next) return { ok: false, error: 'Malzeme kartı bulunamadı.' }
    const put = await bossFetch<Rec>('/api/stock/definitions', {
      method: 'PUT',
      headers: { 'x-stock-definitions-revision': revision },
      body: JSON.stringify(next),
      timeoutMs: 30_000,
    })
    if (put.ok) {
      invalidateBossCache(STOK_CACHE_PREFIX)
      return { ok: true }
    }
    const stale = asMap(put.errorData)
    const current = asMap(stale?.current)
    if (put.status === 409 && current && attempt === 0) {
      snap = current
      revision = str(stale?.revision)
      continue
    }
    return {
      ok: false,
      error:
        put.status === 409
          ? 'Stok kartları aynı anda başka bir yerde değiştirildi. Tekrar deneyin.'
          : put.error || 'Kaydedilemedi. Tekrar deneyin.',
    }
  }
  return { ok: false, error: 'Kaydedilemedi. Tekrar deneyin.' }
}

// ── Fire (zayi türündeki stok çıkışları) ─────────────────────────────────────

export type FireLine = {
  id: string
  slipId: string
  name: string
  qty: number
  unit: string
  /** Kalemin tutarı; hesaplanamıyorsa null (fişin toplamı `slipTotal`). */
  amount: number | null
  warehouseId: string
  /** Çıkış türü adı (Zayiat, Fire…). */
  reason: string
  note: string
  by: string
  ts: number
  date: string
  slipTotal: number
  slipLineCount: number
}

export type FireRangeData = {
  lines: FireLine[]
  slipCount: number
  /** Fiş toplamlarının toplamı — kalem tutarı hesaplanamayan fişler de içindedir. */
  total: number
  /** Kayıt sayısı üst sınırı aşıldı; toplam eksik olabilir. */
  truncated: boolean
}

export type FirePageData = FireRangeData & {
  warehouses: StokWarehouse[]
  source: 'api' | 'mock'
}

export const EMPTY_FIRE_PAGE: FirePageData = {
  lines: [],
  slipCount: 0,
  total: 0,
  truncated: false,
  warehouses: [],
  source: 'mock',
}

/** Çıkış türü fire/zayi mi — bulutun satış analizindeki kuralla aynı (ad içinde zayi / fire / waste). */
function isWasteExit(exitTypeId: string, exitTypeName: string): boolean {
  if (exitTypeId === 'et-zayi') return true
  const s = exitTypeName.toLocaleLowerCase('tr-TR')
  if (!s) return false
  return s.includes('zayi') || s.includes('fire') || /\bwaste\b/.test(s)
}

const UNIT_SCALE: Record<string, { dim: 'm' | 'v'; f: number }> = {
  kg: { dim: 'm', f: 1000 },
  gr: { dim: 'm', f: 1 },
  g: { dim: 'm', f: 1 },
  lt: { dim: 'v', f: 1000 },
  l: { dim: 'v', f: 1000 },
  ml: { dim: 'v', f: 1 },
  cl: { dim: 'v', f: 10 },
}

/** Miktarı kart birimine çevirir; birimler bağdaşmıyorsa null. */
function toCardUnit(qty: number, fromUnit: string, cardUnit: string): number | null {
  const a = fromUnit.toLowerCase()
  const b = cardUnit.toLowerCase()
  if (!a || a === b) return qty
  const sa = UNIT_SCALE[a]
  const sb = UNIT_SCALE[b]
  if (!sa || !sb || sa.dim !== sb.dim) return null
  return (qty * sa.f) / sb.f
}

const FIRE_PAGE_SIZE = 100
const FIRE_MAX_PAGES = 30

async function fetchFireRange(base: StokBase, fromYmd: string, toYmd: string): Promise<FireRangeData> {
  const startMs = bossBusinessDayStartMs(fromYmd)
  const endMs = bossBusinessDayStartMs(addDaysYmd(toYmd, 1))
  // Fiş kayıtları işletme düzeyinde tutulur; yalnız bu şubenin depolarından çıkanlar alınır.
  const branchWarehouses = new Set(base.warehouses.map((w) => w.id))
  const itemById = new Map(base.items.map((i) => [i.id, i]))

  const lines: FireLine[] = []
  let slipCount = 0
  let total = 0
  let truncated = false
  let cursor = ''

  for (let page = 0; ; page++) {
    if (page >= FIRE_MAX_PAGES) {
      truncated = true
      break
    }
    const res = await bossFetch<{ items?: unknown[]; nextCursor?: string | null }>(
      '/api/stock/document-logs',
      {
        query: {
          kind: 'outbound',
          from: new Date(startMs).toISOString(),
          to: new Date(endMs - 1).toISOString(),
          take: String(FIRE_PAGE_SIZE),
          cursor: cursor || undefined,
        },
      },
    )
    if (!res.ok) throw bossLoadError(res, 'Fire kayıtları alınamadı.')

    for (const raw of asList(res.data?.items)) {
      const row = asMap(raw) ?? {}
      const detail = asMap(row.detail) ?? {}
      const snap = asMap(detail.stockOutSnapshot) ?? {}
      const ts = Date.parse(str(row.createdAt))
      // Sunucu bitiş gününü gün sonuna yuvarlar; iş günü sınırı burada kesin uygulanır.
      if (!Number.isFinite(ts) || ts < startMs || ts >= endMs) continue
      const warehouseId = str(detail.warehouseId ?? snap.warehouseId)
      if (!branchWarehouses.has(warehouseId)) continue
      const reason = str(detail.exitTypeName)
      if (!isWasteExit(str(detail.exitTypeId ?? snap.exitTypeId), reason)) continue

      const slipId = str(row.id)
      const slipTotal = Math.abs(num(detail.grandTotal ?? 0))
      const rows = asList(snap.rows)
        .map((r) => asMap(r) ?? {})
        .filter((r) => str(r.materialId))
      slipCount += 1
      total += slipTotal

      // Kalem tutarı: fişte yalnız toplam saklanır. Toplam, kalemlere güncel kart maliyeti
      // oranında dağıtılır; bir kalemin maliyeti hesaplanamıyorsa kalem tutarı gösterilmez.
      const parts = rows.map((r) => {
        const item = itemById.get(str(r.materialId))
        const qty = num(r.quantity)
        const unit = stokUnitLabel(str(r.unitId) || item?.unit)
        const cardQty = item ? toCardUnit(qty, unit, item.unit) : null
        const weight = item && cardQty != null && item.unitCost > 0 ? cardQty * item.unitCost : null
        return { item, qty, unit, weight }
      })
      const weightSum = parts.reduce((a, p) => a + (p.weight ?? 0), 0)
      const allWeighted = parts.length > 0 && parts.every((p) => p.weight != null) && weightSum > 0
      const stamp = formatStamp(ts)
      const note = str(detail.note)
      const by = str(row.actorName)

      parts.forEach((p, i) => {
        lines.push({
          id: `${slipId}:${i}`,
          slipId,
          name: p.item?.name ?? 'Kartı silinmiş malzeme',
          qty: p.qty,
          unit: p.unit,
          amount:
            parts.length === 1 ? slipTotal : allWeighted ? (slipTotal * (p.weight ?? 0)) / weightSum : null,
          warehouseId,
          reason: reason || 'Fire',
          note,
          by,
          ts,
          date: stamp,
          slipTotal,
          slipLineCount: parts.length,
        })
      })
      // Kalem dökümü olmayan (eski) fiş: tek satır olarak fişin kendisi gösterilir.
      if (parts.length === 0) {
        lines.push({
          id: `${slipId}:0`,
          slipId,
          name: reason || 'Fire',
          qty: Math.max(1, num(detail.rowCount ?? 1)),
          unit: 'kalem',
          amount: slipTotal,
          warehouseId,
          reason: reason || 'Fire',
          note,
          by,
          ts,
          date: stamp,
          slipTotal,
          slipLineCount: 1,
        })
      }
    }

    cursor = str(res.data?.nextCursor)
    if (!cursor) break
  }

  return { lines, slipCount, total, truncated }
}

/** Fire ekranı — iki uç dahil iş günü aralığı (YYYY-AA-GG). */
export async function loadFirePage(fromYmd: string, toYmd: string): Promise<FirePageData> {
  const base = await loadStokBase()
  if (base.source === 'mock') return { ...EMPTY_FIRE_PAGE }
  const today = bossTodayYmd()
  const from = isBossYmd(fromYmd) ? fromYmd : today
  const to = isBossYmd(toYmd) && toYmd >= from ? toYmd : from
  const range = await fetchFireRange(base, from, to)
  return { ...range, warehouses: base.warehouses, source: 'api' }
}

// ── Sayımlar ─────────────────────────────────────────────────────────────────

export type SayimRow = {
  id: string
  warehouseName: string
  open: boolean
  counted: number
  total: number
  createdBy: string
  date: string
  description: string
  /** Tam sayım / Kısmi sayım. */
  kindLabel: string
  /** Sayılmayan kalemlere ne olacağı. */
  closingLabel: string
  /** Kapanışta hesaplanan toplam fark tutarı; yoksa ya da görme yetkisi yoksa null. */
  diffAmount: number | null
  closedAt: string
}

export type SayimlarPageData = {
  sayimlar: SayimRow[]
  /** Sunucudaki toplam sayım sayısı. */
  total: number
  source: 'api' | 'mock'
}

export const EMPTY_SAYIMLAR: SayimlarPageData = { sayimlar: [], total: 0, source: 'mock' }

function mapSayimRow(row: Rec): SayimRow {
  const kind = str(row.countKind).toLowerCase()
  const rule = str(row.closingRule).toLowerCase()
  return {
    id: str(row.id),
    warehouseName: str(row.warehouseName, 'Depo'),
    open: str(row.status).toLowerCase() === 'draft',
    counted: num(row.countedLineCount ?? 0),
    total: num(row.lineCount ?? 0),
    createdBy: str(row.createdByName),
    date: stampOf(row.createdAt).label,
    description: str(row.description),
    kindLabel: kind === 'partial' ? 'Kısmi sayım' : kind === 'full' ? 'Tam sayım' : '',
    closingLabel:
      rule === 'zero_uncounted'
        ? 'Sayılmayan kalemler sıfırlanır'
        : rule === 'carry_uncounted'
          ? 'Sayılmayan kalemler olduğu gibi kalır'
          : '',
    diffAmount: numOrNull(row.totalDifferenceAmount),
    closedAt: row.closedAt ? stampOf(row.closedAt).label : '',
  }
}

const SAYIM_PAGE_SIZE = 100
const SAYIM_MAX_PAGES = 10

export async function loadSayimlarPage(): Promise<SayimlarPageData> {
  if (!readNativeSession()?.token) return { ...EMPTY_SAYIMLAR }

  const sayimlar: SayimRow[] = []
  let total = 0
  for (let page = 1; page <= SAYIM_MAX_PAGES; page++) {
    const res = await bossFetch<{ rows?: unknown[]; total?: number }>('/api/stock/inventory-counts', {
      query: { page: String(page), pageSize: String(SAYIM_PAGE_SIZE), sortBy: 'createdAt', sortDir: 'desc' },
    })
    if (!res.ok) throw bossLoadError(res, 'Sayımlar alınamadı.')
    const rows = asList(res.data?.rows)
    total = Math.max(total, num(res.data?.total ?? 0))
    for (const r of rows) {
      const mapped = mapSayimRow(asMap(r) ?? {})
      if (mapped.id) sayimlar.push(mapped)
    }
    if (rows.length < SAYIM_PAGE_SIZE || sayimlar.length >= total) break
  }
  return { sayimlar, total: Math.max(total, sayimlar.length), source: 'api' }
}

export type SayimLine = {
  id: string
  name: string
  unit: string
  /** Sistemde beklenen miktar; görme yetkisi yoksa null. */
  expected: number | null
  /** Sayılan miktar; henüz sayılmadıysa null. */
  counted: number | null
  /** Sayılan − beklenen. */
  diff: number | null
  /** Farkın güncel kart maliyetiyle tutarı (yaklaşık). */
  diffAmount: number | null
}

export type SayimDetail = {
  sayim: SayimRow
  lines: SayimLine[]
  canViewExpected: boolean
}

/** Sayımın kalemleri (ayrıntı penceresi açılınca bir kez çekilir). */
export async function loadSayimDetail(id: string): Promise<SayimDetail> {
  const [res, base] = await Promise.all([
    bossFetch<{ count?: unknown; lines?: unknown[]; canViewExpected?: boolean }>(
      `/api/stock/inventory-counts/${encodeURIComponent(id)}`,
      { timeoutMs: 20_000 },
    ),
    loadStokBase().catch(() => null),
  ])
  if (!res.ok || !res.data) throw bossLoadError(res, 'Sayım ayrıntısı alınamadı.')
  const costById = new Map((base?.items ?? []).map((i) => [i.id, i.unitCost]))
  const canViewExpected = res.data.canViewExpected !== false

  const lines: SayimLine[] = asList(res.data.lines).map((raw, i) => {
    const row = asMap(raw) ?? {}
    const expected = canViewExpected ? numOrNull(row.expectedQty) : null
    const counted = numOrNull(row.countedQty)
    const diff = expected != null && counted != null ? counted - expected : null
    const cost = costById.get(str(row.itemCode))
    return {
      id: str(row.id, String(i)),
      name: str(row.itemName, 'Malzeme'),
      unit: stokUnitLabel(row.unitSymbol),
      expected,
      counted,
      diff,
      diffAmount: diff != null && cost != null && cost > 0 ? diff * cost : null,
    }
  })

  const head = asMap(res.data.count) ?? {}
  const sayim = mapSayimRow({
    ...head,
    lineCount: lines.length,
    countedLineCount: lines.filter((l) => l.counted != null).length,
  })
  return { sayim, lines, canViewExpected }
}

// ── Şubeler arası transferler ────────────────────────────────────────────────

export type TransferTab = 'Bekleyen' | 'Yolda' | 'Tamamlanan'
export type TransferAction = 'ship' | 'receive' | 'close_variance'

export type TransferItem = {
  id: string
  name: string
  qty: number
  /** Teslim alınan miktar; henüz teslim alınmadıysa null. */
  receivedQty: number | null
  unit: string
}

export type TransferRow = {
  id: string
  no: string
  tab: TransferTab
  /** Kullanıcıya gösterilen durum. */
  statusLabel: string
  fromName: string
  toName: string
  /** Bu şubeye göre yön; şube bilinmiyorsa boş. */
  direction: 'Gelen' | 'Giden' | ''
  items: TransferItem[]
  note: string
  createdAt: string
  shippedAt: string
  receivedAt: string
  despatchNo: string
  /** Bu şubenin bu transferde yapabileceği işlem. */
  action: TransferAction | null
}

export type TransfersPageData = {
  transfers: TransferRow[]
  /** Çok şubeli (merkezi yönetimli) işletme mi — değilse şubeler arası transfer kullanılmaz. */
  multiBranch: boolean
  source: 'api' | 'mock'
}

export const EMPTY_TRANSFERS: TransfersPageData = { transfers: [], multiBranch: true, source: 'mock' }

const TRANSFER_STATUS: Record<string, { tab: TransferTab; label: string }> = {
  draft: { tab: 'Bekleyen', label: 'Sevk bekliyor' },
  shipped: { tab: 'Yolda', label: 'Yolda' },
  variance: { tab: 'Yolda', label: 'Fark onayı bekliyor' },
  received: { tab: 'Tamamlanan', label: 'Teslim alındı' },
  cancelled: { tab: 'Tamamlanan', label: 'İptal edildi' },
}

export async function loadTransfersPage(): Promise<TransfersPageData> {
  const session = readNativeSession()
  if (!session?.token) return { ...EMPTY_TRANSFERS }

  // Tek şubeli işletmede iki uç da boş dizi döner; şube listesi doluysa işletme çok şubelidir.
  const [res, branchRes] = await Promise.all([
    bossFetch<unknown>('/api/stock/transfers'),
    bossFetch<unknown>('/api/branches'),
  ])
  if (!res.ok) throw bossLoadError(res, 'Transferler alınamadı.')

  const raw = Array.isArray(res.data) ? (res.data as unknown[]) : []
  const branches = branchRes.ok && Array.isArray(branchRes.data) ? (branchRes.data as unknown[]) : []
  const branchNames = new Map<string, string>()
  for (const b of branches) {
    const row = asMap(b) ?? {}
    const code = str(row.code).toUpperCase()
    if (code) branchNames.set(code, str(row.name))
  }
  const myBranch = str(session.branchCode).toUpperCase()
  const place = (branchCode: string, warehouseName: string) => {
    const branchName = branchNames.get(branchCode) ?? ''
    return [branchName, warehouseName].filter(Boolean).join(' · ') || 'Depo'
  }

  const transfers: TransferRow[] = raw.map((r, i) => {
    const row = asMap(r) ?? {}
    const st = str(row.status).toLowerCase()
    const meta = TRANSFER_STATUS[st] ?? { tab: 'Bekleyen' as const, label: 'Bekliyor' }
    const fromCode = str(row.fromBranchCode).toUpperCase()
    const toCode = str(row.toBranchCode).toUpperCase()
    const mine = myBranch !== ''
    // Sevk çıkış şubesinden, teslim alma ve fark kapatma hedef şubeden yapılır.
    let action: TransferAction | null = null
    if (mine && st === 'draft' && fromCode === myBranch) action = 'ship'
    else if (mine && st === 'shipped' && toCode === myBranch) action = 'receive'
    else if (mine && st === 'variance' && toCode === myBranch) action = 'close_variance'
    return {
      id: str(row.id, String(i)),
      no: str(row.transferNo),
      tab: meta.tab,
      statusLabel: meta.label,
      fromName: place(fromCode, str(row.fromWarehouseName)),
      toName: place(toCode, str(row.toWarehouseName)),
      direction: !mine ? '' : toCode === myBranch ? 'Gelen' : fromCode === myBranch ? 'Giden' : '',
      items: asList(row.items).map((it, j) => {
        const item = asMap(it) ?? {}
        return {
          id: str(item.id, String(j)),
          name: str(item.itemName, 'Malzeme'),
          qty: num(item.quantity),
          receivedQty: numOrNull(item.receivedQuantity),
          unit: stokUnitLabel(item.unit),
        }
      }),
      note: str(row.note),
      createdAt: stampOf(row.createdAt).label,
      shippedAt: row.shippedAt ? stampOf(row.shippedAt).label : '',
      receivedAt: row.receivedAt ? stampOf(row.receivedAt).label : '',
      despatchNo: str(row.despatchNo),
      action,
    }
  })

  // Şube listesi alınamadıysa «tek şubeli» denmez; yalnız boş liste gösterilir.
  const multiBranch = !branchRes.ok || branches.length > 0 || transfers.length > 0
  return { transfers, multiBranch, source: 'api' }
}

/** Transferi sevk et / teslim al / farkı kapat. Başarılıysa stok ekranları tazelenir. */
export async function runTransferAction(transferId: string, action: TransferAction): Promise<StokSaveResult> {
  const res = await bossFetch<unknown>('/api/stock/transfers', {
    method: 'PATCH',
    body: JSON.stringify({ transferId, action }),
    timeoutMs: 30_000,
  })
  if (!res.ok) return { ok: false, error: res.error || 'İşlem tamamlanamadı. Tekrar deneyin.' }
  invalidateBossCache(STOK_CACHE_PREFIX)
  return { ok: true }
}

/** Fire ekranındaki hazır dönemler için gün aralığı. */
export function fireRangeForDays(days: number): { from: string; to: string } {
  const to = bossTodayYmd()
  return { from: addDaysYmd(to, -(Math.max(1, days) - 1)), to }
}

/** `2026-12-24` → `24 Ara` (aynı yıl) / `24 Ara 2025`. */
export function formatYmdShort(ymd: string): string {
  if (!isBossYmd(ymd)) return ''
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(Date.UTC(y!, m! - 1, d!, 12))
  const sameYear = ymd.slice(0, 4) === istanbulYmd().slice(0, 4)
  return dt.toLocaleDateString('tr-TR', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  })
}
