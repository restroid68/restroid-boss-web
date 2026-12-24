/**
 * Cariler: sunucu araması + bakiye süzgeci + sayfalama, müşteri / tedarikçi ekleme ve düzenleme.
 * Uçlar panelin `api/customers` ve `api/suppliers` rotalarıdır.
 */
import { bossFetch, bossLoadError } from '@/lib/boss-api'
import { readNativeSession } from '@/lib/boss-bridge'
import { invalidateBossCache } from '@/lib/boss-page-cache'
import { mapCariRow } from '@/lib/boss-page-data'
import { bossDialDigits, formatDialDigits } from '@/lib/boss-personel-data'

type Raw = Record<string, unknown>

export type CariKind = 'musteri' | 'tedarikci'
/** Sunucu `balanceSide`: borçlu = bakiyesi artı (bize borçlu), alacaklı = bakiyesi eksi (biz borçluyuz). */
export type CariSide = '' | 'debtor' | 'creditor'
export type CariSort = 'bakiye' | 'ad' | 'yeni'

/** Kaydın ekranda görünen adını taşıyan alan (düzenlemede o alan yazılır). */
export type CariNameField = 'fullName' | 'officialName' | 'crmDisplayName'

export type CariRow = {
  id: string
  type: CariKind
  name: string
  /** Panel defteri: artı = alacağımız, eksi = borcumuz. */
  balance: number
  subtitle: string
  hasCurrentAccount: boolean
  dialDigits: string
  phone: string
  nameField: CariNameField
  /** Müşteri kendi uygulama hesabıyla kayıtlı: adı ve telefonu işletme değiştiremez. */
  appLocked: boolean
}

export const CARI_PAGE_SIZE = 100

function asMap(v: unknown): Raw | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : null
}

function str(v: unknown): string {
  return v == null ? '' : String(v).trim()
}

export function mapCari(raw: unknown, i: number, type: CariKind): CariRow {
  const row = asMap(raw) ?? {}
  const base = mapCariRow(raw, i, type)
  const dialDigits = bossDialDigits(row.phone, row.phoneCountryCode)
  const appLocked = type === 'musteri' && str(row.profileSource) === 'app'
  let nameField: CariNameField = 'fullName'
  if (appLocked) nameField = 'crmDisplayName'
  else if (type === 'musteri' && str(row.crmDisplayName) === base.name) nameField = 'crmDisplayName'
  else if (str(row.officialName) === base.name && str(row.fullName) !== base.name) nameField = 'officialName'
  return {
    id: base.id,
    type,
    name: base.name,
    balance: base.balance,
    subtitle: base.subtitle ?? '',
    hasCurrentAccount: base.hasCurrentAccount !== false,
    dialDigits,
    phone: dialDigits ? formatDialDigits(dialDigits) : '',
    nameField,
    appLocked,
  }
}

export type CariListQuery = {
  type: CariKind
  q: string
  side: CariSide
  sort: CariSort
}

export type CariListPage = {
  rows: CariRow[]
  total: number
  page: number
  hasMore: boolean
  source: 'api' | 'mock'
}

function pathOf(type: CariKind): string {
  return type === 'musteri' ? '/api/customers' : '/api/suppliers'
}

export function cariListCacheKey(f: CariListQuery): string {
  return `page:cariler:liste:${f.type}:${f.side}:${f.sort}:${f.q.trim().toLocaleLowerCase('tr-TR')}`
}

/** Bir sayfa cari (100 kayıt). Arama ve borçlu / alacaklı süzgeci sunucuda yapılır. */
export async function loadCariListPage(f: CariListQuery, page = 1): Promise<CariListPage> {
  if (!readNativeSession()?.token) return { rows: [], total: 0, page: 1, hasMore: false, source: 'mock' }
  const res = await bossFetch<Raw>(pathOf(f.type), {
    query: {
      page: String(page),
      take: String(CARI_PAGE_SIZE),
      q: f.q.trim() || undefined,
      balanceSide: f.side || undefined,
      // Bakiyeye göre sıralama sunucuda yok; ada göre çekilip cihazda sıralanır.
      sortBy: f.sort === 'yeni' ? 'createdAt' : 'fullName',
      sortDir: f.sort === 'yeni' ? 'desc' : 'asc',
    },
    timeoutMs: 25_000,
  })
  if (!res.ok || !res.data) {
    throw bossLoadError(
      res,
      f.type === 'musteri' ? 'Müşteri listesi alınamadı.' : 'Tedarikçi listesi alınamadı.',
    )
  }
  const list = Array.isArray(res.data.items) ? (res.data.items as unknown[]) : []
  const rows = list.map((r, i) => mapCari(r, (page - 1) * CARI_PAGE_SIZE + i, f.type))
  const total = Number(res.data.total) || rows.length
  return { rows, total, page, hasMore: page * CARI_PAGE_SIZE < total && list.length > 0, source: 'api' }
}

export type CariOpenTotal = {
  /** Müşteride toplam alacağımız, tedarikçide toplam borcumuz (artı sayı). */
  amount: number
  count: number
  /** Kayıt çok fazlaysa toplam eksik kalabilir. */
  partial: boolean
  source: 'api' | 'mock'
}

const OPEN_TOTAL_MAX_PAGES = 10

/** Açık bakiyelerin toplamı: yalnız bakiyesi olan cariler sunucudan süzülerek toplanır. */
export async function loadCariOpenTotal(type: CariKind): Promise<CariOpenTotal> {
  if (!readNativeSession()?.token) return { amount: 0, count: 0, partial: false, source: 'mock' }
  const f: CariListQuery = { type, q: '', side: type === 'musteri' ? 'debtor' : 'creditor', sort: 'ad' }
  let amount = 0
  let count = 0
  let partial = false
  for (let page = 1; page <= OPEN_TOTAL_MAX_PAGES; page++) {
    const res = await loadCariListPage(f, page)
    for (const r of res.rows) {
      if (!r.hasCurrentAccount) continue
      const open = type === 'musteri' ? Math.max(0, r.balance) : Math.abs(Math.min(0, r.balance))
      if (open < 0.009) continue
      amount += open
      count += 1
    }
    if (!res.hasMore) break
    if (page === OPEN_TOTAL_MAX_PAGES) partial = true
  }
  return { amount, count, partial, source: 'api' }
}

// ── Ekle / düzenle ───────────────────────────────────────────────────────────

/** Türkiye numarasını 10 haneye indirir; boşsa `''`, geçersizse `null`. */
export function normalizeCariPhone(input: string): string | null {
  const d = input.replace(/\D/g, '')
  if (!d) return ''
  let n = d
  if (n.length === 12 && n.startsWith('90')) n = n.slice(2)
  else if (n.length === 11 && n.startsWith('0')) n = n.slice(1)
  return n.length === 10 ? n : null
}

function invalidateCariCaches() {
  invalidateBossCache('page:cariler')
  // Kasa formundaki müşteri / tedarikçi arama listesi muhasebe meta'sından gelir.
  invalidateBossCache('api:accounting')
}

export type CariSaveResult = { ok: true; row: CariRow } | { ok: false; error: string }

export async function createCari(input: {
  type: CariKind
  name: string
  /** 10 haneli numara ya da boş. */
  phone: string
  hasCurrentAccount: boolean
}): Promise<CariSaveResult> {
  const body: Raw = {
    fullName: input.name.trim(),
    phoneCountryCode: '+90',
    phone: input.phone || null,
    hasCurrentAccount: input.type === 'tedarikci' ? true : input.hasCurrentAccount,
  }
  const res = await bossFetch<Raw>(pathOf(input.type), { method: 'POST', body: JSON.stringify(body) })
  if (!res.ok || !res.data) {
    return { ok: false, error: res.error || 'Kayıt eklenemedi.' }
  }
  invalidateCariCaches()
  return { ok: true, row: mapCari(res.data, 0, input.type) }
}

export async function updateCari(
  row: CariRow,
  patch: { name?: string; phone?: string; hasCurrentAccount?: boolean },
): Promise<CariSaveResult> {
  const body: Raw = {}
  if (patch.name !== undefined) body[row.nameField] = patch.name.trim()
  if (patch.phone !== undefined && !row.appLocked) {
    body.phoneCountryCode = '+90'
    body.phone = patch.phone || null
  }
  if (patch.hasCurrentAccount !== undefined) body.hasCurrentAccount = patch.hasCurrentAccount
  if (Object.keys(body).length === 0) return { ok: true, row }
  const res = await bossFetch<Raw>(`${pathOf(row.type)}/${encodeURIComponent(row.id)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
  if (!res.ok || !res.data) {
    return { ok: false, error: res.error || 'Değişiklik kaydedilemedi.' }
  }
  invalidateCariCaches()
  // Yanıt kart ayrıntısıdır; bakiye liste ucunda hesaplandığı için eldeki bakiye korunur.
  const next = mapCari(res.data, 0, row.type)
  return { ok: true, row: { ...next, balance: next.hasCurrentAccount ? row.balance : 0 } }
}
