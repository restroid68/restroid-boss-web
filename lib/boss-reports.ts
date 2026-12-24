/**
 * Boss rapor motoru — panelin «sabit raporlar» kataloğunu (satış / muhasebe / stok) tek sözleşmeyle çalıştırır.
 * Kaynak: /api/{orders|accounting|stock}/fixed-reports (+ /[key]/run).
 */

import { withCurrencyTR } from '@/lib/boss-money'
import { bossFetch } from '@/lib/boss-api'
import { readNativeSession } from '@/lib/boss-bridge'
import { BOSS_TTL, withBossCache } from '@/lib/boss-page-cache'
import {
  addDaysYmd,
  bossTodayYmd,
  daysInMonth,
  isBossYmd,
  parseBossYmd,
  setBossBusinessDayEndHour,
  ymdFromParts,
} from '@/lib/boss-wall-clock'

export type BossReportArea = 'orders' | 'accounting' | 'stock'

export const BOSS_REPORT_AREAS: BossReportArea[] = ['orders', 'accounting', 'stock']

export function isBossReportArea(v: unknown): v is BossReportArea {
  return v === 'orders' || v === 'accounting' || v === 'stock'
}

export type BossReportColumnKind = 'text' | 'number' | 'money' | 'percent' | 'datetime'

export type BossReportColumn = { key: string; label: string; kind: BossReportColumnKind }

export type BossReportFilterSpec = {
  key: string
  type: 'select' | 'search'
  label: string
  hideAllOption?: boolean
}

export type BossReportMeta = {
  area: BossReportArea
  key: string
  group: string
  name: string
  usesDateRange: boolean
  filters: BossReportFilterSpec[]
}

export type BossReportTone = 'emerald' | 'sky' | 'amber' | 'rose' | 'violet' | 'cyan'

export type BossReportSummaryCard = { key: string; label: string; value: string; tone: BossReportTone }

export type BossReportRow = Record<string, string>

export type BossReportSection = {
  key: string
  title: string
  tone: BossReportTone
  columns: BossReportColumn[]
  rows: BossReportRow[]
  boldRows?: number[]
  totalRow?: BossReportRow | null
}

export type BossReportResult = {
  key: string
  name: string
  columns: BossReportColumn[]
  rows: BossReportRow[]
  totalRow: BossReportRow | null
  summary: BossReportSummaryCard[]
  filterOptions: Record<string, Array<{ value: string; label: string }>>
  totalRowCount: number
  sections?: BossReportSection[]
  density?: { cells: number[][]; byHour: number[] }
}

export type BossReportCatalog = {
  reports: BossReportMeta[]
  /** Lisans / yetki nedeniyle açılamayan alanlar. */
  unavailable: BossReportArea[]
}

const AREA_PATH: Record<BossReportArea, string> = {
  orders: '/api/orders/fixed-reports',
  accounting: '/api/accounting/fixed-reports',
  stock: '/api/stock/fixed-reports',
}

export const BOSS_REPORT_AREA_LABEL: Record<BossReportArea, string> = {
  orders: 'Satış',
  accounting: 'Muhasebe',
  stock: 'Stok',
}

/** Rapor listesinde ad altındaki tek satır açıklama. */
const REPORT_HINTS: Record<string, string> = {
  'orders:summary': 'Dönem cirosu, adisyon, ortalama ve kanal dağılımı',
  'orders:daily': 'Gün gün ciro, indirim, iptal, ikram ve zayi',
  'orders:product': 'Ürün bazında adet ve ciro; kategoriye göre gruplanır',
  'orders:product_cost': 'Reçete maliyeti, satış fiyatı ve kâr marjı',
  'orders:category': 'Kategorilerin adet, ciro ve pay oranı',
  'orders:hourly': 'Saat ve gün bazında yoğunluk haritası',
  'orders:personnel': 'Garson / personel bazında satış, ikram, indirim',
  'orders:table': 'Masa bazında adisyon ve ciro',
  'orders:section': 'Salon / bölüm bazında ciro',
  'orders:channel': 'Sipariş kanallarına göre satış',
  'orders:service_type': 'Masa, paket, gel-al ve diğer servis türleri',
  'orders:payment_type': 'Nakit, kart ve diğer ödeme türleri',
  'orders:order_cancel': 'İptal edilen adisyonlar: kim, ne zaman, ne kadar',
  'orders:product_cancel': 'Adisyondan silinen ürünler ve silen personel',
  'orders:complimentary': 'İkram edilen ürünler ve ikram eden personel',
  'orders:loss': 'Zayi yazılan ürünler',
  'orders:discount': 'Uygulanan indirimler ve uygulayan personel',
  'orders:odenmez': 'Ödenmez olarak kapatılan adisyonlar',
  'orders:open_account': 'Açık hesaba (cariye) yazılan adisyonlar',
  'orders:okc_document': 'Yazarkasa fiş ve fatura belgeleri',
  'accounting:income_expense': 'Gelir ve gider kalemleri, dönem kârı',
  'accounting:debit_credit': 'Kimden alacaklısın, kime borçlusun',
  'accounting:transactions': 'Tüm kasa / banka hareketleri',
  'accounting:collections': 'Dönemde yapılan tahsilatlar',
  'accounting:payments': 'Dönemde yapılan ödemeler',
  'accounting:transfers': 'Hesaplar arası para transferleri',
  'accounting:expenses': 'Gider kayıtları ve kategorileri',
  'accounting:payroll': 'Maaş, avans ve personel ödemeleri',
  'accounting:personnel_cost': 'Personel başına toplam maliyet',
  'accounting:commission': 'Platform ve kart komisyonları',
  'stock:inventory': 'Eldeki stok miktarı ve değeri',
  'stock:warehouse_stock': 'Depo bazında stok durumu',
  'stock:product_margin': 'Ürün maliyeti ve kâr marjı',
  'stock:product_recipes': 'Ürün reçeteleri ve içerik maliyetleri',
  'stock:unpurchased_materials': 'Hiç alımı yapılmamış malzemeler',
  'stock:purchases': 'Dönemde yapılan alımlar',
  'stock:sales_out': 'Satışla stoktan düşen miktarlar',
  'stock:usage': 'Malzeme kullanım / tüketim',
  'stock:sold_goods_cost': 'Satılan ürünlerin stok maliyeti',
  'stock:abc': 'En çok değer taşıyan malzemeler (ABC analizi)',
  'stock:waste': 'Fire ve zayi kayıtları',
  'stock:movements': 'Tüm stok giriş / çıkış hareketleri',
  'stock:movement_summary': 'Gün gün stok hareket özeti',
  'stock:count_variance': 'Sayım farkları: eksik ve fazla',
  'stock:inventory_count': 'Sayım sonuçları',
  'stock:count_diff_list': 'Sayımda fark çıkan kalemler',
}

export function bossReportHint(area: BossReportArea, key: string): string {
  return REPORT_HINTS[`${area}:${key}`] ?? ''
}

export function bossReportId(area: BossReportArea, key: string): string {
  return `${area}:${key}`
}

export function bossReportHref(area: BossReportArea, key: string): string {
  return `/boss-m/raporlar/goruntule?alan=${area}&rapor=${encodeURIComponent(key)}`
}

function locale(): string {
  return readNativeSession()?.locale === 'en' ? 'en' : 'tr'
}

function asStr(v: unknown): string {
  return v == null ? '' : String(v)
}

function mapMeta(area: BossReportArea, raw: unknown): BossReportMeta | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const key = asStr(r.key).trim()
  const name = asStr(r.name).trim()
  if (!key || !name) return null
  const filters = Array.isArray(r.filters)
    ? r.filters
        .map((f) => {
          const x = (f ?? {}) as Record<string, unknown>
          const fk = asStr(x.key).trim()
          if (!fk) return null
          return {
            key: fk,
            type: x.type === 'search' ? ('search' as const) : ('select' as const),
            label: asStr(x.label) || fk,
            hideAllOption: x.hideAllOption === true,
          }
        })
        .filter((f): f is NonNullable<typeof f> => f != null)
    : []
  return {
    area,
    key,
    name,
    group: asStr(r.group).trim() || BOSS_REPORT_AREA_LABEL[area],
    usesDateRange: r.usesDateRange !== false,
    filters,
  }
}

/** Üç alanın kataloğu — lisanssız / yetkisiz alan sessizce düşer. */
export async function loadBossReportCatalog(): Promise<BossReportCatalog> {
  if (!readNativeSession()?.token) return { reports: [], unavailable: [] }
  return withBossCache(
    'page:rapor-katalog',
    BOSS_TTL.definitions,
    async () => {
      const results = await Promise.all(
        BOSS_REPORT_AREAS.map((area) =>
          bossFetch<{ reports?: unknown[]; businessDayEndHour?: unknown }>(AREA_PATH[area], {
            query: { locale: locale() },
          }),
        ),
      )
      const reports: BossReportMeta[] = []
      const unavailable: BossReportArea[] = []
      let anyOk = false
      results.forEach((res, i) => {
        const area = BOSS_REPORT_AREAS[i]
        if (!res.ok || !res.data) {
          unavailable.push(area)
          return
        }
        anyOk = true
        if (area === 'orders') setBossBusinessDayEndHour(res.data.businessDayEndHour)
        for (const raw of res.data.reports ?? []) {
          const meta = mapMeta(area, raw)
          if (meta) reports.push(meta)
        }
      })
      if (!anyOk) {
        const first = results.find((r) => r.error)?.error
        throw new Error(first || 'Rapor listesi alınamadı.')
      }
      return { reports, unavailable }
    },
    { persist: true, isCacheable: (d) => d.reports.length > 0 },
  )
}

function mapColumns(raw: unknown): BossReportColumn[] {
  if (!Array.isArray(raw)) return []
  const kinds: BossReportColumnKind[] = ['text', 'number', 'money', 'percent', 'datetime']
  return raw
    .map((c) => {
      const x = (c ?? {}) as Record<string, unknown>
      const key = asStr(x.key)
      if (!key) return null
      const kind = kinds.includes(x.kind as BossReportColumnKind)
        ? (x.kind as BossReportColumnKind)
        : 'text'
      return { key, label: asStr(x.label) || key, kind }
    })
    .filter((c): c is BossReportColumn => c != null)
}

function mapRows(raw: unknown): BossReportRow[] {
  if (!Array.isArray(raw)) return []
  return raw.map((r) => {
    const out: BossReportRow = {}
    if (r && typeof r === 'object') {
      for (const [k, v] of Object.entries(r as Record<string, unknown>)) out[k] = asStr(v)
    }
    return out
  })
}

function mapRow(raw: unknown): BossReportRow | null {
  if (!raw || typeof raw !== 'object') return null
  return mapRows([raw])[0] ?? null
}

const TONES: BossReportTone[] = ['emerald', 'sky', 'amber', 'rose', 'violet', 'cyan']

function tone(v: unknown): BossReportTone {
  return TONES.includes(v as BossReportTone) ? (v as BossReportTone) : 'sky'
}

/** Tutarı uygulamanın geri kalanıyla aynı yazar: "1.240,00" → "1.240,00 ₺", "-90,00" → "-90,00 ₺". */
function withLira(v: string | undefined): string {
  const s = (v ?? '').trim()
  if (!s || s === '—' || s.includes('₺') || !/\d/.test(s)) return v ?? ''
  return withCurrencyTR(s.replace(/^-\s+/, '-'))
}

/** Özet kartında sütun türü gelmez: tutarlar hep iki kuruş haneli, adetler tam sayıdır. */
function liraSummary(v: string): string {
  return /^-?[\d.]+,\d{2}$/.test(v.trim()) ? withLira(v) : v
}

function liraRow<T extends BossReportRow | null>(columns: BossReportColumn[], row: T): T {
  if (!row) return row
  const out: BossReportRow = { ...row }
  for (const c of columns) if (c.kind === 'money' && c.key in out) out[c.key] = withLira(out[c.key])
  return out as T
}

function mapResult(key: string, d: Record<string, unknown>): BossReportResult {
  const filterOptions: BossReportResult['filterOptions'] = {}
  if (d.filterOptions && typeof d.filterOptions === 'object') {
    for (const [k, list] of Object.entries(d.filterOptions as Record<string, unknown>)) {
      if (!Array.isArray(list)) continue
      filterOptions[k] = list
        .map((o) => {
          const x = (o ?? {}) as Record<string, unknown>
          const value = asStr(x.value)
          return value ? { value, label: asStr(x.label) || value } : null
        })
        .filter((o): o is { value: string; label: string } => o != null)
    }
  }
  const sections = Array.isArray(d.sections)
    ? d.sections.map((s, i) => {
        const x = (s ?? {}) as Record<string, unknown>
        const sectionColumns = mapColumns(x.columns)
        return {
          key: asStr(x.key) || String(i),
          title: asStr(x.title),
          tone: tone(x.tone),
          columns: sectionColumns,
          rows: mapRows(x.rows).map((r) => liraRow(sectionColumns, r)),
          boldRows: Array.isArray(x.boldRows) ? x.boldRows.map(Number).filter(Number.isFinite) : [],
          totalRow: liraRow(sectionColumns, mapRow(x.totalRow)),
        }
      })
    : undefined
  const densityRaw = d.density as { cells?: unknown; byHour?: unknown } | undefined
  const density =
    densityRaw && Array.isArray(densityRaw.cells) && Array.isArray(densityRaw.byHour)
      ? {
          cells: (densityRaw.cells as unknown[]).map((row) =>
            Array.isArray(row) ? row.map((n) => Number(n) || 0) : [],
          ),
          byHour: (densityRaw.byHour as unknown[]).map((n) => Number(n) || 0),
        }
      : undefined
  const columns = mapColumns(d.columns)
  const rows = mapRows(d.rows).map((r) => liraRow(columns, r))
  return {
    key,
    name: asStr(d.name),
    columns,
    rows,
    totalRow: liraRow(columns, mapRow(d.totalRow)),
    summary: Array.isArray(d.summary)
      ? d.summary.map((c, i) => {
          const x = (c ?? {}) as Record<string, unknown>
          return {
            key: asStr(x.key) || String(i),
            label: asStr(x.label),
            value: liraSummary(asStr(x.value)),
            tone: tone(x.tone),
          }
        })
      : [],
    filterOptions,
    totalRowCount: Number(d.totalRowCount) || rows.length,
    sections: sections?.length ? sections : undefined,
    density,
  }
}

export type BossReportRunInput = {
  area: BossReportArea
  key: string
  fromDay?: string
  toDay?: string
  filters?: Record<string, string>
}

export function bossReportRunCacheKey(input: BossReportRunInput): string {
  const f = Object.entries(input.filters ?? {})
    .filter(([, v]) => v)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('&')
  return `page:rapor:${input.area}:${input.key}:${input.fromDay ?? ''}:${input.toDay ?? ''}:${f}`
}

/** Raporu çalıştırır. Hata durumunda fırlatır (çağıran hata bandı gösterir). */
export async function runBossReport(input: BossReportRunInput): Promise<BossReportResult> {
  if (!readNativeSession()?.token) throw new Error('Oturum bulunamadı.')
  const filters = Object.fromEntries(
    Object.entries(input.filters ?? {}).filter(([, v]) => v && v.trim()),
  )
  const res = await bossFetch<Record<string, unknown>>(
    `${AREA_PATH[input.area]}/${encodeURIComponent(input.key)}/run`,
    {
      query: {
        locale: locale(),
        fromDay: isBossYmd(input.fromDay) ? input.fromDay : undefined,
        toDay: isBossYmd(input.toDay) ? input.toDay : undefined,
        filters: Object.keys(filters).length ? JSON.stringify(filters) : undefined,
        // Arama / sıralama / gruplama cihazda anında yapılsın diye tüm satırlar istenir.
        all: '1',
      },
      timeoutMs: 45_000,
    },
  )
  if (!res.ok || !res.data || typeof res.data !== 'object') {
    if (res.status === 403) throw new Error('Bu raporu görme yetkiniz yok.')
    throw new Error(res.error || 'Rapor alınamadı.')
  }
  return mapResult(input.key, res.data)
}

/** Sunucunun tek istekte döndürdüğü en çok satır (bulut `FIXED_REPORT_MAX_ROWS`). */
export const BOSS_REPORT_ROW_CAP = 3000

/** Kalan satırlar yalnız stok raporlarında sayfa sayfa istenebilir (satış / muhasebe uçları sayfalamaz). */
export function bossReportSupportsPaging(area: BossReportArea): boolean {
  return area === 'stock'
}

const EXTRA_PAGE_SIZE = 400

/**
 * Satır sınırına takılan stok raporunda `offset`ten sonraki satırları getirir (en çok `maxPages` istek).
 * Hata durumunda fırlatır; çağıran ekranda nedenini gösterir.
 */
export async function fetchBossReportMoreRows(
  input: BossReportRunInput,
  columns: BossReportColumn[],
  offset: number,
  maxPages = 5,
): Promise<{ rows: BossReportRow[]; totalRowCount: number }> {
  if (!bossReportSupportsPaging(input.area)) return { rows: [], totalRowCount: offset }
  if (!readNativeSession()?.token) throw new Error('Oturum bulunamadı.')
  const filters = Object.fromEntries(
    Object.entries(input.filters ?? {}).filter(([, v]) => v && v.trim()),
  )
  const out: BossReportRow[] = []
  let total = offset
  let cursor = offset
  for (let i = 0; i < maxPages; i++) {
    const page = Math.floor(cursor / EXTRA_PAGE_SIZE)
    const res = await bossFetch<Record<string, unknown>>(
      `${AREA_PATH[input.area]}/${encodeURIComponent(input.key)}/run`,
      {
        query: {
          locale: locale(),
          fromDay: isBossYmd(input.fromDay) ? input.fromDay : undefined,
          toDay: isBossYmd(input.toDay) ? input.toDay : undefined,
          filters: Object.keys(filters).length ? JSON.stringify(filters) : undefined,
          page: String(page),
          pageSize: String(EXTRA_PAGE_SIZE),
        },
        timeoutMs: 45_000,
      },
    )
    if (!res.ok || !res.data || typeof res.data !== 'object') {
      throw new Error(res.error || 'Kalan satırlar alınamadı.')
    }
    total = Number(res.data.totalRowCount) || total
    // Sunucu son sayfadan ötesini son sayfaya çeker; istenen sayfa gelmediyse satır kalmamıştır.
    if (Number(res.data.page ?? page) !== page) break
    const pageRows = mapRows(res.data.rows).map((r) => liraRow(columns, r))
    const fresh = pageRows.slice(cursor - page * EXTRA_PAGE_SIZE)
    if (fresh.length === 0) break
    out.push(...fresh)
    cursor += fresh.length
    if (cursor >= total) break
  }
  return { rows: out, totalRowCount: Math.max(total, cursor) }
}

// ── Sayı / tarih ayrıştırma (panel görüntü metinleri) ─────────────────────────

/** "1.234,50" / "%12,5" / "12 adet" → sayı. */
export function parseReportNumber(s: string | undefined): number {
  if (!s || s === '—') return 0
  const cleaned = s.replace(/[^\d.,-]/g, '').replace(/\./g, '').replace(',', '.')
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : 0
}

/** `dd/MM/yyyy[ HH:mm]` → sıralanabilir sayı. */
export function parseReportDateTime(s: string | undefined): number {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/.exec(String(s ?? '').trim())
  if (!m) return 0
  return Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0))
}

export function formatReportNumber(n: number, kind: BossReportColumnKind): string {
  if (kind === 'money') {
    const abs = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(n))
    return withCurrencyTR(`${n < 0 ? '-' : ''}${abs}`)
  }
  return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(n)
}

export function sortReportRows(
  rows: BossReportRow[],
  column: BossReportColumn,
  dir: 'asc' | 'desc',
): BossReportRow[] {
  const mul = dir === 'asc' ? 1 : -1
  const out = [...rows]
  out.sort((a, b) => {
    const av = a[column.key] ?? ''
    const bv = b[column.key] ?? ''
    if (column.kind === 'datetime') return (parseReportDateTime(av) - parseReportDateTime(bv)) * mul
    if (column.kind === 'text') {
      // "19/12/2026" gibi gün sütunları metin gelir — tarih gibi sırala.
      const ad = parseReportDateTime(av)
      const bd = parseReportDateTime(bv)
      if (ad && bd) return (ad - bd) * mul
      return av.localeCompare(bv, 'tr') * mul
    }
    return (parseReportNumber(av) - parseReportNumber(bv)) * mul
  })
  return out
}

export function foldSearch(s: string): string {
  return s
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .trim()
}

/**
 * Satırın ne olduğunu söyleyen sütunlar. Bazı raporlarda tür, depo, kategori veya sipariş no önce gelir;
 * onlar başlık olursa satırlar "Malzeme, Malzeme…" diye okunur.
 */
const PRIMARY_KEY_PRIORITY = ['name', 'material', 'product', 'orderNo']

/** Satır başlığı: önce ad taşıyan sütun, yoksa ilk metin sütunu. */
export function primaryColumn(columns: BossReportColumn[]): BossReportColumn | null {
  const text = columns.filter((c) => c.kind === 'text')
  for (const k of PRIMARY_KEY_PRIORITY) {
    const hit = text.find((c) => c.key === k)
    if (hit) return hit
  }
  return text[0] ?? columns[0] ?? null
}

const isBlank = (v: string | undefined) => !v || v === '—'

/**
 * Satırın başlık metni ve alındığı sütun. Para hareketlerinde işlem türü her satırda aynı olabilir
 * ("Tahsilat"); varsa ilgili hesap, o da yoksa açıklama yazılır.
 */
export function reportRowTitle(
  columns: BossReportColumn[],
  primary: BossReportColumn | null,
  row: BossReportRow,
): { key: string; text: string } {
  const has = (k: string) => columns.some((c) => c.key === k)
  if (primary?.key === 'type' && has('entity') && has('description')) {
    for (const k of ['entity', 'description']) if (!isBlank(row[k])) return { key: k, text: row[k]! }
  }
  const text = primary ? row[primary.key] : ''
  if (primary?.key === 'orderNo' && !isBlank(text)) return { key: 'orderNo', text: `Sipariş ${text}` }
  return { key: primary?.key ?? '', text: text || '—' }
}

/** Birimiyle okunan miktar sütunları (adisyon sayısı, kullanım sayısı gibi sayımlar dışarıda). */
const QTY_KEYS = new Set(['qty', 'expected', 'counted', 'variance'])

/** Hücre metni; miktarın birimi ayrı sütundaysa yanına yazılır: "6,5 kg". */
export function reportCellText(row: BossReportRow, column: BossReportColumn): string {
  const v = row[column.key] ?? ''
  const unit = row.unit
  return column.kind === 'number' && QTY_KEYS.has(column.key) && !isBlank(v) && !isBlank(unit) ? `${v} ${unit}` : v
}

/** Birim, miktarın yanında yazıldığı için ayrıca gösterilmez. */
export function isMergedUnitColumn(column: BossReportColumn, columns: BossReportColumn[]): boolean {
  return column.key === 'unit' && columns.some((c) => c.kind === 'number' && QTY_KEYS.has(c.key))
}

/** Değeri tek başına anlaşılan sütunlar; satır altında etiketsiz yazılır. */
const SELF_EXPLAINING_KEYS = new Set(['type', 'category', 'warehouse', 'movement', 'direction', 'unit', 'serviceType'])

export function reportSecondaryText(row: BossReportRow, column: BossReportColumn): string {
  const text = reportCellText(row, column)
  return column.kind === 'datetime' || SELF_EXPLAINING_KEYS.has(column.key) || text !== (row[column.key] ?? '') ? text : `${column.label} ${text}`
}

const METRIC_KEY_PRIORITY = ['total', 'sales', 'amount', 'net', 'balance', 'value', 'cost']

/** Satırın sağında büyük gösterilen ana tutar sütunu. */
export function metricColumn(columns: BossReportColumn[]): BossReportColumn | null {
  const money = columns.filter((c) => c.kind === 'money')
  for (const k of METRIC_KEY_PRIORITY) {
    const hit = money.find((c) => c.key === k)
    if (hit) return hit
  }
  if (money.length) return money[0]
  return columns.find((c) => c.kind === 'number') ?? null
}

/** Gruplanabilir sütunlar: başlık dışındaki, tekrar eden değerli metin sütunları. */
export function groupableColumns(
  columns: BossReportColumn[],
  rows: BossReportRow[],
): BossReportColumn[] {
  const primary = primaryColumn(columns)
  if (rows.length < 4) return []
  return columns.filter((c) => {
    if (c.kind !== 'text' || c.key === primary?.key) return false
    const distinct = new Set<string>()
    for (const r of rows) {
      distinct.add(r[c.key] ?? '')
      if (distinct.size > 60) return false
    }
    return distinct.size >= 2 && distinct.size < rows.length
  })
}

/** Sayısal sütunların cihazda hesaplanan toplamı (arama / grup alt toplamı). */
export function sumReportRows(columns: BossReportColumn[], rows: BossReportRow[]): BossReportRow {
  const out: BossReportRow = {}
  // Kilo ile adet toplanmaz: birimler farklıysa miktar toplamı boş bırakılır.
  const units = columns.some((c) => c.key === 'unit') ? new Set(rows.map((r) => r.unit ?? '')) : null
  if (units?.size === 1) out.unit = [...units][0]!
  for (const c of columns) {
    if (c.kind !== 'money' && c.kind !== 'number') continue
    if (QTY_KEYS.has(c.key) && ((units && units.size > 1) || rows.some((r) => /\p{L}/u.test(r[c.key] ?? '')))) continue
    let sum = 0
    // Reçete dökümündeki ara toplam satırları kalemlerin tekrarıdır.
    for (const r of rows) if (r.rowKind !== 'subtotal') sum += parseReportNumber(r[c.key])
    out[c.key] = formatReportNumber(sum, c.kind)
  }
  return out
}

// ── Dönem ────────────────────────────────────────────────────────────────────

export type BossRangePreset =
  | 'today'
  | 'yesterday'
  | 'last7'
  | 'thisWeek'
  | 'lastWeek'
  | 'thisMonth'
  | 'lastMonth'
  | 'last30'
  | 'last90'
  | 'thisYear'
  | 'custom'

export type BossRange = { preset: BossRangePreset; from: string; to: string }

export const BOSS_RANGE_PRESETS: Array<{ id: Exclude<BossRangePreset, 'custom'>; label: string }> = [
  { id: 'today', label: 'Bugün' },
  { id: 'yesterday', label: 'Dün' },
  { id: 'last7', label: 'Son 7 gün' },
  { id: 'thisWeek', label: 'Bu hafta' },
  { id: 'lastWeek', label: 'Geçen hafta' },
  { id: 'thisMonth', label: 'Bu ay' },
  { id: 'lastMonth', label: 'Geçen ay' },
  { id: 'last30', label: 'Son 30 gün' },
  { id: 'last90', label: 'Son 90 gün' },
  { id: 'thisYear', label: 'Bu yıl' },
]

function weekdayMon0(ymd: string): number {
  const p = parseBossYmd(ymd)
  if (!p) return 0
  return (new Date(Date.UTC(p.year, p.month - 1, p.day, 12)).getUTCDay() + 6) % 7
}

export function bossRangeForPreset(
  preset: Exclude<BossRangePreset, 'custom'>,
  today = bossTodayYmd(),
): BossRange {
  const p = parseBossYmd(today)!
  const mk = (from: string, to: string): BossRange => ({ preset, from, to })
  switch (preset) {
    case 'today':
      return mk(today, today)
    case 'yesterday': {
      const y = addDaysYmd(today, -1)
      return mk(y, y)
    }
    case 'last7':
      return mk(addDaysYmd(today, -6), today)
    case 'thisWeek':
      return mk(addDaysYmd(today, -weekdayMon0(today)), today)
    case 'lastWeek': {
      const thisMon = addDaysYmd(today, -weekdayMon0(today))
      return mk(addDaysYmd(thisMon, -7), addDaysYmd(thisMon, -1))
    }
    case 'thisMonth':
      return mk(ymdFromParts(p.year, p.month, 1), today)
    case 'lastMonth': {
      const y = p.month === 1 ? p.year - 1 : p.year
      const m = p.month === 1 ? 12 : p.month - 1
      return mk(ymdFromParts(y, m, 1), ymdFromParts(y, m, daysInMonth(y, m)))
    }
    case 'last30':
      return mk(addDaysYmd(today, -29), today)
    case 'last90':
      return mk(addDaysYmd(today, -89), today)
    case 'thisYear':
      return mk(ymdFromParts(p.year, 1, 1), today)
  }
}

export function daysBetweenYmd(from: string, to: string): number {
  const a = parseBossYmd(from)
  const b = parseBossYmd(to)
  if (!a || !b) return 0
  return Math.round(
    (Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000,
  )
}

/** Aynı uzunlukta bir önceki dönem (kıyas için). Tam ay seçiliyse önceki tam ay. */
export function previousBossRange(range: BossRange): { from: string; to: string } {
  const a = parseBossYmd(range.from)
  const b = parseBossYmd(range.to)
  if (
    a &&
    b &&
    a.day === 1 &&
    a.year === b.year &&
    a.month === b.month &&
    b.day === daysInMonth(b.year, b.month)
  ) {
    const y = a.month === 1 ? a.year - 1 : a.year
    const m = a.month === 1 ? 12 : a.month - 1
    return { from: ymdFromParts(y, m, 1), to: ymdFromParts(y, m, daysInMonth(y, m)) }
  }
  const len = daysBetweenYmd(range.from, range.to) + 1
  const to = addDaysYmd(range.from, -1)
  return { from: addDaysYmd(to, -(len - 1)), to }
}

/** Geçen yılın aynı günleri (29 Şubat → 28 Şubat). */
export function yearAgoBossRange(range: { from: string; to: string }): { from: string; to: string } {
  const shift = (ymd: string) => {
    const p = parseBossYmd(ymd)
    if (!p) return ymd
    return ymdFromParts(p.year - 1, p.month, Math.min(p.day, daysInMonth(p.year - 1, p.month)))
  }
  return { from: shift(range.from), to: shift(range.to) }
}

function fmtDay(ymd: string, withYear: boolean): string {
  const p = parseBossYmd(ymd)
  if (!p) return ymd
  return new Date(Date.UTC(p.year, p.month - 1, p.day, 12)).toLocaleDateString('tr-TR', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
  })
}

export function formatBossRange(range: { from: string; to: string }, today = bossTodayYmd()): string {
  const withYear = range.from.slice(0, 4) !== today.slice(0, 4) || range.to.slice(0, 4) !== today.slice(0, 4)
  if (range.from === range.to) return fmtDay(range.from, withYear)
  return `${fmtDay(range.from, withYear)} – ${fmtDay(range.to, withYear)}`
}

export function bossRangeLabel(range: BossRange): string {
  if (range.preset !== 'custom') {
    return BOSS_RANGE_PRESETS.find((p) => p.id === range.preset)?.label ?? formatBossRange(range)
  }
  return formatBossRange(range)
}

// ── Seçili dönem + sık kullanılan / son açılan (cihazda) ─────────────────────

const RANGE_KEY = 'restroid_boss_report_range'
const FAV_KEY = 'restroid_boss_report_favs'
const RECENT_KEY = 'restroid_boss_report_recent'

function readJson<T>(key: string, fallback: T): T {
  if (typeof localStorage === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* dolu depolama: tercih kaydedilmez */
  }
}

/** Raporlar arası gezerken dönem korunur; hazır dönemler her açılışta bugüne göre yeniden hesaplanır. */
export function readStoredBossRange(): BossRange {
  const raw = readJson<Partial<BossRange> | null>(RANGE_KEY, null)
  const today = bossTodayYmd()
  if (raw?.preset && raw.preset !== 'custom' && BOSS_RANGE_PRESETS.some((p) => p.id === raw.preset)) {
    return bossRangeForPreset(raw.preset as Exclude<BossRangePreset, 'custom'>, today)
  }
  if (raw?.preset === 'custom' && isBossYmd(raw.from) && isBossYmd(raw.to) && raw.from! <= raw.to!) {
    return { preset: 'custom', from: raw.from!, to: raw.to! > today ? today : raw.to! }
  }
  return bossRangeForPreset('today', today)
}

export function storeBossRange(range: BossRange): void {
  writeJson(RANGE_KEY, range)
}

export function readReportFavorites(): string[] {
  const v = readJson<unknown>(FAV_KEY, [])
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
}

export function toggleReportFavorite(id: string): string[] {
  const cur = readReportFavorites()
  const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
  writeJson(FAV_KEY, next)
  return next
}

export function readRecentReports(): string[] {
  const v = readJson<unknown>(RECENT_KEY, [])
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
}

export function pushRecentReport(id: string): void {
  writeJson(RECENT_KEY, [id, ...readRecentReports().filter((x) => x !== id)].slice(0, 6))
}
