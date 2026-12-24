/**
 * Boss SPA katmanlı sayfa cache’i.
 * L1: bellek (TTL + inflight dedupe)
 * L2/L3: sessionStorage + localStorage — sayfa verisinin son hali cihazda kalır;
 *        uygulama açılınca önce o gösterilir, arkada tazelenir (yalnızca değişen yazılır).
 *
 * Redis Boss Vercel’de yok; ağır API’ler cloud server cache kullanır.
 */

import { readNativeSession } from '@/lib/boss-bridge'
import { hiddenSalesGeneration, hiddenSalesPersistBlocked, onHiddenSalesChange } from '@/lib/boss-hidden-sales'

export const BOSS_TTL = {
  /** pending count, active orders */
  live: 20_000,
  /** sales-analysis, op-logs, ana/finans KPI */
  kpi: 45_000,
  /** muhasebe meta / hesaplar */
  accounting: 180_000,
  /** katalog, kanallar, ödeme, salon, üretim, depo tanımları */
  definitions: 600_000,
} as const

type CacheEntry = {
  data: unknown
  fetchedAt: number
  expiresAt: number
}

const memory = new Map<string, CacheEntry>()
const inflight = new Map<string, Promise<unknown>>()
/** Aynı key iç içe withBossCache (SWR + shared loader) — deadlock önlemi */
const loadingStack = new Set<string>()

const L2_PREFIX = 'restroid_boss_pcache2:'
const L3_PREFIX = 'restroid_boss_pcache2_persist:'

/** ₺ rakamın soluna yazılan eski sürümün kayıtları: hem yanlış biçimde görünür hem yer kaplar, bir kez silinir. */
const OLD_PREFIXES = ['restroid_boss_pcache:', 'restroid_boss_pcache_persist:']

function dropOldEntries(): void {
  for (const name of ['sessionStorage', 'localStorage'] as const) {
    try {
      const store = window[name]
      for (const k of Object.keys(store)) {
        if (OLD_PREFIXES.some((p) => k.startsWith(p))) store.removeItem(k)
      }
    } catch {
      /* ignore */
    }
  }
}
if (typeof window !== 'undefined') dropOldEntries()

/** WebView process öldüğünde sessionStorage kaybolur — localStorage yedek */
const L3_TTL_MS = 7 * 24 * 60 * 60 * 1000
/** Tek kayıt bundan büyükse cihaza yazılmaz (localStorage kotası). */
const PERSIST_MAX_CHARS = 350_000

const LAST_SCOPE_KEY = 'restroid_boss_last_scope'
let lastScopeMemo: string | null = null

/**
 * Oturum enjekte edilmeden (uygulama açılışının ilk anı) son işletmenin kapsamı kullanılır;
 * böylece önbellekteki ekran token beklenmeden çizilir.
 */
export function bossCacheScope(): string {
  const s = readNativeSession()
  if (s) {
    const scope = `${s.restaurantId ?? '_'}|${s.branchCode ?? '_'}`
    if (scope !== lastScopeMemo) {
      lastScopeMemo = scope
      try {
        localStorage.setItem(LAST_SCOPE_KEY, scope)
      } catch {
        /* ignore */
      }
    }
    return scope
  }
  if (lastScopeMemo == null) {
    try {
      lastScopeMemo = (typeof localStorage !== 'undefined' && localStorage.getItem(LAST_SCOPE_KEY)) || '_|_'
    } catch {
      lastScopeMemo = '_|_'
    }
  }
  return lastScopeMemo
}

function fullKey(logicalKey: string): string {
  return `${bossCacheScope()}::${logicalKey}`
}

function readL3(key: string): CacheEntry | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(L3_PREFIX + key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CacheEntry
    if (!parsed || typeof parsed.expiresAt !== 'number') return null
    return parsed
  } catch {
    return null
  }
}

function writeL3(key: string, entry: CacheEntry, raw?: string): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(L3_PREFIX + key, raw ?? JSON.stringify(entry))
  } catch {
    // Kota doldu: eski sayfa kayıtlarını boşalt (yeniden dolar).
    try {
      const keys: string[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (k?.startsWith(L3_PREFIX)) keys.push(k)
      }
      for (const k of keys) localStorage.removeItem(k)
    } catch {
      /* ignore */
    }
  }
}

function readL2(key: string): CacheEntry | null {
  if (typeof sessionStorage === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(L2_PREFIX + key)
    if (raw) {
      const parsed = JSON.parse(raw) as CacheEntry
      if (parsed && typeof parsed.expiresAt === 'number') return parsed
    }
  } catch {
    /* ignore */
  }
  return readL3(key)
}

function writeL2(key: string, entry: CacheEntry): void {
  let raw: string
  try {
    raw = JSON.stringify(entry)
  } catch {
    return
  }
  if (raw.length > PERSIST_MAX_CHARS) return
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.setItem(L2_PREFIX + key, raw)
    } catch {
      /* quota */
    }
  }
  writeL3(key, entry, raw)
}

function removeL2ByPrefix(scopePrefix: string): void {
  if (typeof sessionStorage !== 'undefined') {
    try {
      const keys: string[] = []
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i)
        if (k?.startsWith(L2_PREFIX + scopePrefix)) keys.push(k)
      }
      for (const k of keys) sessionStorage.removeItem(k)
    } catch {
      /* ignore */
    }
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const keys: string[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (k?.startsWith(L3_PREFIX + scopePrefix)) keys.push(k)
      }
      for (const k of keys) localStorage.removeItem(k)
    } catch {
      /* ignore */
    }
  }
}

export type PeekResult<T> = {
  data: T
  /** Verinin sunucudan alındığı an (ms). */
  fetchedAt: number
  fresh: boolean
  stale: boolean
}

/** Senkron L1 (+ L2/L3) okuma — SWR için. */
export function peekBossCache<T>(logicalKey: string): PeekResult<T> | null {
  const key = fullKey(logicalKey)
  const now = Date.now()
  let entry = memory.get(key) ?? null
  let persistOnly = false
  if (!entry) {
    if (typeof sessionStorage !== 'undefined') {
      try {
        const raw = sessionStorage.getItem(L2_PREFIX + key)
        if (raw) {
          entry = JSON.parse(raw) as CacheEntry
        }
      } catch {
        /* ignore */
      }
    }
    if (!entry) {
      entry = readL3(key)
      persistOnly = Boolean(entry)
    }
    if (entry) memory.set(key, entry)
  }
  if (!entry) return null
  const fresh = now < entry.expiresAt
  const maxStale = persistOnly
    ? entry.fetchedAt + L3_TTL_MS
    : entry.expiresAt + 10 * 60_000
  if (now > maxStale) {
    memory.delete(key)
    return null
  }
  return { data: entry.data as T, fetchedAt: entry.fetchedAt, fresh, stale: !fresh }
}

export function setBossCache<T>(
  logicalKey: string,
  data: T,
  ttlMs: number,
  opts?: { persist?: boolean },
): void {
  const key = fullKey(logicalKey)
  const now = Date.now()
  const entry: CacheEntry = {
    data,
    fetchedAt: now,
    expiresAt: now + ttlMs,
  }
  memory.set(key, entry)
  // Gizli satışlar dahilken çekilen veri cihaza yazılmaz; yalnız bellekte kalır.
  if (opts?.persist && !hiddenSalesPersistBlocked()) writeL2(key, entry)
}

export function invalidateBossCache(logicalKeyPrefix?: string): void {
  const scope = bossCacheScope()
  if (!logicalKeyPrefix) {
    for (const k of [...memory.keys()]) {
      if (k.startsWith(`${scope}::`)) memory.delete(k)
    }
    removeL2ByPrefix(`${scope}::`)
    emitBossCacheInvalidated('')
    return
  }
  const needle = `${scope}::${logicalKeyPrefix}`
  for (const k of [...memory.keys()]) {
    if (k.startsWith(needle) || k === `${scope}::${logicalKeyPrefix}`) {
      memory.delete(k)
    }
  }
  if (typeof sessionStorage !== 'undefined') {
    try {
      const keys: string[] = []
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i)
        if (
          k?.startsWith(L2_PREFIX + needle) ||
          k === L2_PREFIX + `${scope}::${logicalKeyPrefix}`
        ) {
          keys.push(k)
        }
      }
      for (const k of keys) sessionStorage.removeItem(k)
    } catch {
      /* ignore */
    }
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const keys: string[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (
          k?.startsWith(L3_PREFIX + needle) ||
          k === L3_PREFIX + `${scope}::${logicalKeyPrefix}`
        ) {
          keys.push(k)
        }
      }
      for (const k of keys) localStorage.removeItem(k)
    } catch {
      /* ignore */
    }
  }
  emitBossCacheInvalidated(logicalKeyPrefix)
}

/**
 * Aşağı çekip yenile: kayıtları silmeden «bayat» işaretler ve açık sayfalara haber verir.
 * Ekrandaki veri yerinde kalır, yenisi gelince değişir.
 */
export async function refreshBossCache(): Promise<void> {
  const scope = `${bossCacheScope()}::`
  for (const [k, e] of memory) {
    if (k.startsWith(scope)) e.expiresAt = 0
  }
  emitBossCacheInvalidated('')
  await new Promise((r) => setTimeout(r, 700))
  const started = Date.now()
  while (inflight.size > 0 && Date.now() - started < 8000) {
    await new Promise((r) => setTimeout(r, 120))
  }
}

function emitBossCacheInvalidated(logicalKeyPrefix: string): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('boss-cache-invalidated', { detail: logicalKeyPrefix }))
}

/** Restoran / şube değişince veya logout. */
export function clearBossPageCache(all = false): void {
  if (all) {
    memory.clear()
    inflight.clear()
    if (typeof sessionStorage !== 'undefined') {
      try {
        const keys: string[] = []
        for (let i = 0; i < sessionStorage.length; i++) {
          const k = sessionStorage.key(i)
          if (k?.startsWith(L2_PREFIX)) keys.push(k)
        }
        for (const k of keys) sessionStorage.removeItem(k)
      } catch {
        /* ignore */
      }
    }
    if (typeof localStorage !== 'undefined') {
      try {
        const keys: string[] = []
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i)
          if (k?.startsWith(L3_PREFIX)) keys.push(k)
        }
        for (const k of keys) localStorage.removeItem(k)
      } catch {
        /* ignore */
      }
    }
    return
  }
  invalidateBossCache()
  inflight.clear()
}

export type WithBossCacheOptions<T> = {
  persist?: boolean
  /** false dönerse cache’e yazma (ör. mock / hata) */
  isCacheable?: (data: T) => boolean
  /** true ise TTL dolmuş olsa bile network’e gitmeden stale dön (nadiren) */
  allowStaleOnly?: boolean
}

/**
 * Inflight dedupe + L1/L2.
 * Fresh hit → anında; miss/stale → loader; sonucu cache’e yazar.
 */
export async function withBossCache<T>(
  logicalKey: string,
  ttlMs: number,
  loader: () => Promise<T>,
  opts?: WithBossCacheOptions<T>,
): Promise<T> {
  const key = fullKey(logicalKey)
  const peeked = peekBossCache<T>(logicalKey)
  if (peeked?.fresh) return peeked.data
  if (opts?.allowStaleOnly && peeked) return peeked.data

  // İç içe aynı key — dış Promise’i bekleme (kilitlenmesin)
  if (loadingStack.has(key)) {
    return loader()
  }

  const existing = inflight.get(key)
  if (existing) return existing as Promise<T>

  loadingStack.add(key)
  const hiddenGen = hiddenSalesGeneration()
  const promise = (async () => {
    try {
      const data = await loader()
      const ok = opts?.isCacheable ? opts.isCacheable(data) : true
      // Gizli satış kipi istek sürerken açılıp kapandıysa sonuç eski kipe aittir; saklanmaz.
      if (ok && hiddenGen === hiddenSalesGeneration()) setBossCache(logicalKey, data, ttlMs, { persist: opts?.persist })
      return data
    } finally {
      loadingStack.delete(key)
      inflight.delete(key)
    }
  })()

  inflight.set(key, promise)
  return promise
}

// Gizli satış kipi açılınca / kapanınca eldeki bütün kayıtlar (cihazdakiler dahil) atılır ve
// açık sayfalar yeniden yükler: iki kipin rakamları birbirine karışmaz, cihazda iz kalmaz.
onHiddenSalesChange(() => {
  // Süren istekler eski kipe ait: yeni yükleme onlara katılmasın.
  inflight.clear()
  invalidateBossCache()
})

/** Paylaşılan sales-analysis (bugün, full) anahtarı */
export const CACHE_KEY_SALES_TODAY = 'sales-analysis:today:full'
export const CACHE_KEY_STOK_HUB = 'page:stok-hub'
export const CACHE_KEY_SISTEM_HUB = 'page:sistem-hub'
