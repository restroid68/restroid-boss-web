'use client'

/**
 * Tanım sayfaları (ödeme türleri, üretim yerleri, salon ve masalar) — okuma + yazma.
 *
 * Okumalar önbelleksizdir ve hatayı döndürür: hata «kayıt yok» gibi gösterilmez.
 * Her yazmadan sonra eski salt-okunur önbellekler (sistem kartı rozetleri dahil) temizlenir.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { bossFetch } from '@/lib/boss-api'
import { onNativeSession, readNativeSession } from '@/lib/boss-bridge'
import { CACHE_KEY_SISTEM_HUB, invalidateBossCache } from '@/lib/boss-page-cache'

export type TanimResult<T> = { ok: true; data: T } | { ok: false; error: string }
export type MutResult = { ok: boolean; error?: string }

type Rec = Record<string, unknown>
const asRec = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {})
const asArr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const s = (v: unknown, fb = ''): string => (v == null ? fb : String(v).trim() || fb)
const n = (v: unknown): number => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}

function invalidate(kind: 'odeme' | 'uretim' | 'salon') {
  invalidateBossCache(`page:${kind}`)
  invalidateBossCache(CACHE_KEY_SISTEM_HUB)
}

/** Oturum gelince yükler; hata metnini saklar; `reload` ile yeniler. */
export function useTanimLoad<T>(loader: () => Promise<TanimResult<T>>) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const loaderRef = useRef(loader)
  loaderRef.current = loader
  const seq = useRef(0)

  const reload = useCallback(async (quiet = false) => {
    if (!readNativeSession()) return
    const my = ++seq.current
    if (!quiet) setLoading(true)
    const res = await loaderRef.current()
    if (my !== seq.current) return
    if (res.ok) {
      setData(res.data)
      setError(null)
    } else {
      setError(res.error)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void reload()
    return onNativeSession(() => void reload(true))
  }, [reload])

  return { data, setData, error, loading, reload }
}

const errOf = (res: { error?: string }, fb: string) => res.error || fb

/* ── Ödeme türleri ─────────────────────────────────────────────────────── */

export type PaymentTypeItem = { id: string; name: string; active: boolean }

export async function fetchPaymentTypes(): Promise<TanimResult<PaymentTypeItem[]>> {
  const res = await bossFetch<unknown>('/api/definitions/payment-types')
  if (!res.ok) return { ok: false, error: errOf(res, 'Ödeme türleri yüklenemedi.') }
  return { ok: true, data: mapPaymentTypes(res.data) }
}

function mapPaymentTypes(data: unknown): PaymentTypeItem[] {
  const raw = Array.isArray(data) ? data : asArr(asRec(data).paymentTypes ?? asRec(data).items)
  return raw.map((r, i) => {
    const row = asRec(r)
    return {
      id: s(row.id ?? row.uuid, String(i)),
      name: s(row.nameTr ?? row.name ?? row.label, `Ödeme ${i + 1}`),
      active: row.isActive !== false && row.active !== false,
    }
  })
}

export async function setPaymentTypeActive(id: string, isActive: boolean): Promise<TanimResult<PaymentTypeItem[]>> {
  const res = await bossFetch<unknown>('/api/definitions/payment-types', {
    method: 'PATCH',
    body: JSON.stringify({ updates: [{ id, isActive }] }),
  })
  if (!res.ok) return { ok: false, error: errOf(res, 'Ödeme türü güncellenemedi.') }
  invalidate('odeme')
  return { ok: true, data: mapPaymentTypes(res.data) }
}

/* ── Üretim yerleri ────────────────────────────────────────────────────── */

export type ProductionAreaItem = {
  id: string
  name: string
  printerId: string | null
  alternatePrinterId: string | null
  routeHint: string | null
  isActive: boolean
  serviceCount: number
}
export type PrinterItem = { id: string; name: string }
export type UretimData = { areas: ProductionAreaItem[]; printers: PrinterItem[] }

function mapAreas(data: unknown): ProductionAreaItem[] {
  return asArr(asRec(data).areas).map((r, i) => {
    const row = asRec(r)
    return {
      id: s(row.id, String(i)),
      name: s(row.name, `Üretim yeri ${i + 1}`),
      printerId: s(row.printerId) || null,
      alternatePrinterId: s(row.alternatePrinterId) || null,
      routeHint: s(row.routeHint) || null,
      isActive: row.isActive !== false,
      serviceCount: asArr(row.services).length,
    }
  })
}

export async function fetchUretim(): Promise<TanimResult<UretimData>> {
  const res = await bossFetch<unknown>('/api/definitions/production-areas')
  if (!res.ok) return { ok: false, error: errOf(res, 'Üretim yerleri yüklenemedi.') }
  const printers = asArr(asRec(res.data).printers).map((p, i) => {
    const row = asRec(p)
    return { id: s(row.id, String(i)), name: s(row.name, `Yazıcı ${i + 1}`) }
  })
  return { ok: true, data: { areas: mapAreas(res.data), printers } }
}

export type AreaInput = {
  name: string
  printerId: string | null
  alternatePrinterId: string | null
  isActive: boolean
}

export async function createProductionArea(input: AreaInput): Promise<MutResult> {
  const res = await bossFetch('/api/definitions/production-areas', {
    method: 'POST',
    body: JSON.stringify({ ...input, name: input.name.trim() }),
  })
  if (res.ok) invalidate('uretim')
  return { ok: res.ok, error: res.ok ? undefined : errOf(res, 'Üretim yeri eklenemedi.') }
}

/**
 * Sunucu tam liste ister (gönderilmeyen alan silinir): tüm alanları, değişeni güncelleyerek yollar.
 * Kayıt kimlikleri ve servis bağları sunucuda korunur.
 */
export async function updateProductionArea(
  all: ProductionAreaItem[],
  id: string,
  patch: Partial<AreaInput>,
): Promise<TanimResult<ProductionAreaItem[]>> {
  if (!all.some((a) => a.id === id)) return { ok: false, error: 'Üretim yeri bulunamadı. Sayfayı yenileyin.' }
  const areas = all.map((a) => {
    const next = a.id === id ? { ...a, ...patch } : a
    return {
      id: next.id,
      name: next.name.trim(),
      printerId: next.printerId,
      alternatePrinterId: next.alternatePrinterId,
      routeHint: next.routeHint,
      isActive: next.isActive,
    }
  })
  const res = await bossFetch<unknown>('/api/definitions/production-areas', {
    method: 'PUT',
    body: JSON.stringify({ areas }),
  })
  if (!res.ok) return { ok: false, error: errOf(res, 'Üretim yeri güncellenemedi.') }
  invalidate('uretim')
  return { ok: true, data: mapAreas(res.data) }
}

/* ── Salon ve masalar ──────────────────────────────────────────────────── */

export type TableItem = { id: string; name: string; number: number | null; capacity: number }
export type SalonItem = { id: string; name: string; sortOrder: number; tables: TableItem[] }

function mapTable(r: unknown, i: number): TableItem {
  const row = asRec(r)
  const num = row.number == null || row.number === '' ? null : n(row.number)
  return {
    id: s(row.id, String(i)),
    name: s(row.name, `Masa ${i + 1}`),
    number: num,
    capacity: n(row.capacity),
  }
}

export async function fetchSalons(): Promise<TanimResult<SalonItem[]>> {
  const res = await bossFetch<unknown>('/api/salons')
  if (!res.ok) return { ok: false, error: errOf(res, 'Salonlar yüklenemedi.') }
  const raw = Array.isArray(res.data) ? res.data : asArr(asRec(res.data).salons ?? asRec(res.data).items)
  const salons = raw.map((r, i) => {
    const row = asRec(r)
    return {
      id: s(row.id, String(i)),
      name: s(row.name, `Salon ${i + 1}`),
      sortOrder: n(row.sortOrder),
      tables: asArr(row.tables).map(mapTable),
    }
  })
  return { ok: true, data: salons }
}

const tableErr = (res: { status: number; error?: string }, fb: string) => {
  if (res.error === 'number_taken') return 'Bu masa numarası başka bir masada kullanılıyor (numaralar tüm salonlarda tekildir).'
  if (res.error === 'numbers_taken') return 'Aralıktaki bazı masa numaraları başka masalarda kullanılıyor. Farklı bir aralık seçin.'
  return errOf(res, fb)
}

export async function createSalon(name: string, sortOrder: number): Promise<MutResult> {
  const res = await bossFetch('/api/salons', { method: 'POST', body: JSON.stringify({ name: name.trim(), sortOrder }) })
  if (res.ok) invalidate('salon')
  return { ok: res.ok, error: res.ok ? undefined : errOf(res, 'Salon eklenemedi.') }
}

export async function renameSalon(id: string, name: string): Promise<MutResult> {
  const res = await bossFetch(`/api/salons/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ name: name.trim() }),
  })
  if (res.ok) invalidate('salon')
  return { ok: res.ok, error: res.ok ? undefined : errOf(res, 'Salon güncellenemedi.') }
}

export async function deleteSalon(id: string): Promise<MutResult> {
  const res = await bossFetch(`/api/salons/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (res.ok) invalidate('salon')
  return { ok: res.ok, error: res.ok ? undefined : errOf(res, 'Salon silinemedi.') }
}

export type TableInput = { name: string; number: number | null; capacity: number }

export async function createTable(salonId: string, input: TableInput): Promise<MutResult> {
  const body: Rec = { name: input.name.trim(), capacity: input.capacity }
  if (input.number != null) body.number = input.number
  const res = await bossFetch(`/api/salons/${encodeURIComponent(salonId)}/tables`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
  if (res.ok) invalidate('salon')
  return { ok: res.ok, error: res.ok ? undefined : tableErr(res, 'Masa eklenemedi.') }
}

export type BulkTableInput = {
  rangeFrom: number
  rangeTo: number
  prefix: string
  suffix: string
  numberStart: number
  capacity: number
}

export async function createTablesBulk(salonId: string, input: BulkTableInput): Promise<MutResult> {
  const res = await bossFetch(`/api/salons/${encodeURIComponent(salonId)}/tables/bulk`, {
    method: 'POST',
    body: JSON.stringify(input),
    timeoutMs: 30000,
  })
  if (res.ok) invalidate('salon')
  return { ok: res.ok, error: res.ok ? undefined : tableErr(res, 'Masalar eklenemedi.') }
}

export async function updateTable(
  id: string,
  patch: Partial<TableInput> & { salonId?: string },
): Promise<MutResult> {
  const res = await bossFetch(`/api/tables/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })
  if (res.ok) invalidate('salon')
  return { ok: res.ok, error: res.ok ? undefined : tableErr(res, 'Masa güncellenemedi.') }
}

export async function deleteTable(id: string): Promise<MutResult> {
  const res = await bossFetch(`/api/tables/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (res.ok) invalidate('salon')
  return { ok: res.ok, error: res.ok ? undefined : errOf(res, 'Masa silinemedi.') }
}

/* ── Ürün kategorileri ─────────────────────────────────────────────────── */

/**
 * Sunucu tam ağacı ister: satırlar GET'ten geldiği gibi (bilinmeyen alanlar dahil) geri gönderilir,
 * yalnız değişen alanlar yazılır. Görsel adresleri (hydrate) panelde olduğu gibi ayıklanır.
 */
export type CategoryItem = {
  id: string
  parentId: string | null
  name: string
  sortOrder: number
  isActive: boolean
  isHidden: boolean
  thumb: string | null
  raw: Rec
}

function mapCategories(data: unknown): CategoryItem[] {
  const raw = Array.isArray(data) ? data : asArr(asRec(data).categories)
  return raw
    .map((r) => {
      const row = asRec(r)
      return {
        id: s(row.id),
        parentId: s(row.parentId) || null,
        name: s(row.name),
        sortOrder: n(row.sortOrder),
        isActive: row.isActive !== false,
        isHidden: row.isHidden === true,
        thumb: s(row.imageThumb ?? row.image) || null,
        raw: row,
      }
    })
    .filter((c) => c.id && c.name)
}

export async function fetchCategories(): Promise<TanimResult<CategoryItem[]>> {
  const res = await bossFetch<unknown>('/api/product-categories', { timeoutMs: 20000 })
  if (!res.ok) return { ok: false, error: errOf(res, 'Kategoriler yüklenemedi.') }
  return { ok: true, data: mapCategories(res.data) }
}

function persistRow(c: CategoryItem): Rec {
  const out: Rec = { ...c.raw, id: c.id, parentId: c.parentId, name: c.name, sortOrder: c.sortOrder, isActive: c.isActive, isHidden: c.isHidden }
  delete out.image
  delete out.imageThumb
  delete out.imageLarge
  return out
}

async function putCategories(list: CategoryItem[], fb: string): Promise<TanimResult<CategoryItem[]>> {
  const res = await bossFetch<unknown>('/api/product-categories', {
    method: 'PUT',
    body: JSON.stringify({ categories: list.map(persistRow) }),
    timeoutMs: 45000,
  })
  if (!res.ok) return { ok: false, error: errOf(res, fb) }
  invalidateBossCache('page:catalog')
  // Cevap ağacı içermeyebilir: güncel listeyi yeniden oku.
  const fresh = await fetchCategories()
  return fresh.ok ? fresh : { ok: true, data: list }
}

const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase('tr') === b.trim().toLocaleLowerCase('tr')

export async function createCategory(
  all: CategoryItem[],
  input: { name: string; parentId: string | null },
): Promise<TanimResult<CategoryItem[]>> {
  const name = input.name.trim()
  if (all.some((c) => c.parentId === input.parentId && sameName(c.name, name))) {
    return { ok: false, error: 'Bu adla bir kategori zaten var.' }
  }
  const siblings = all.filter((c) => c.parentId === input.parentId)
  const sortOrder = siblings.reduce((m, c) => Math.max(m, c.sortOrder), 0) + 1
  const id = `pcat-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
  const row: CategoryItem = {
    id,
    parentId: input.parentId,
    name,
    sortOrder,
    isActive: true,
    isHidden: false,
    thumb: null,
    raw: {},
  }
  return putCategories([...all, row], 'Kategori eklenemedi.')
}

export async function updateCategory(
  all: CategoryItem[],
  id: string,
  patch: Partial<Pick<CategoryItem, 'name' | 'isActive' | 'isHidden' | 'parentId'>>,
): Promise<TanimResult<CategoryItem[]>> {
  const cur = all.find((c) => c.id === id)
  if (!cur) return { ok: false, error: 'Kategori bulunamadı. Sayfayı yenileyin.' }
  const parentId = patch.parentId !== undefined ? patch.parentId : cur.parentId
  if (patch.name != null && all.some((c) => c.id !== id && c.parentId === parentId && sameName(c.name, patch.name!))) {
    return { ok: false, error: 'Bu adla bir kategori zaten var.' }
  }
  return putCategories(
    all.map((c) => (c.id === id ? { ...c, ...patch, name: (patch.name ?? c.name).trim() } : c)),
    'Kategori güncellenemedi.',
  )
}

/** Aynı düzeydeki kardeşi ile yer değiştirir. */
export async function moveCategory(all: CategoryItem[], id: string, dir: -1 | 1): Promise<TanimResult<CategoryItem[]>> {
  const cur = all.find((c) => c.id === id)
  if (!cur) return { ok: false, error: 'Kategori bulunamadı.' }
  const sib = all.filter((c) => c.parentId === cur.parentId).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'tr'))
  const i = sib.findIndex((c) => c.id === id)
  const j = i + dir
  if (j < 0 || j >= sib.length) return { ok: true, data: all }
  const order = [...sib]
  ;[order[i], order[j]] = [order[j]!, order[i]!]
  const rank = new Map(order.map((c, k) => [c.id, k + 1]))
  return putCategories(
    all.map((c) => (rank.has(c.id) ? { ...c, sortOrder: rank.get(c.id)! } : c)),
    'Sıra değiştirilemedi.',
  )
}

export async function deleteCategory(all: CategoryItem[], id: string): Promise<TanimResult<CategoryItem[]>> {
  if (all.some((c) => c.parentId === id)) {
    return { ok: false, error: 'Bu kategorinin alt kategorileri var. Önce onları silin veya taşıyın.' }
  }
  return putCategories(all.filter((c) => c.id !== id), 'Kategori silinemedi.')
}
