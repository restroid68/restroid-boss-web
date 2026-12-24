'use client'

/**
 * Restroid Boss — yetkiye ve lisansa göre menü.
 *
 * Yetki kaynağı panelle aynı: `GET /api/public/auth/me` → `permissionsByPage`
 * (sayfa anahtarı → görüntüle/oluştur/güncelle/sil). Bulut her uçta ayrıca denetler;
 * burası yalnız kullanıcının açamayacağı satırları menüden kaldırır.
 *
 * Kural: bilinmeyen = açık. Yetki okunamadıysa ya da bir ekranın anahtarı haritada yoksa satır gizlenmez.
 */
import { useBossLoad } from '@/hooks/use-boss-load'
import { bossFetch, bossLoadError } from '@/lib/boss-api'
import { readNativeSession } from '@/lib/boss-bridge'

export type BossPermissionFlags = { view?: boolean; create?: boolean; update?: boolean; delete?: boolean }
export type BossPermissionAction = keyof BossPermissionFlags

export type BossPermissions = {
  /** false → yetki bilgisi yok; hiçbir şey gizlenmez. */
  known: boolean
  byPage: Record<string, BossPermissionFlags>
  source: 'api' | 'mock'
}

export const BOSS_PERMISSIONS_UNKNOWN: BossPermissions = { known: false, byPage: {}, source: 'mock' }

type AuthMeApi = { authenticated?: boolean; permissionsByPage?: unknown }

export async function loadBossPermissions(): Promise<BossPermissions> {
  if (!readNativeSession()?.token) return BOSS_PERMISSIONS_UNKNOWN
  const res = await bossFetch<AuthMeApi>('/api/public/auth/me')
  if (!res.ok || !res.data) throw bossLoadError(res, 'Yetki bilgisi alınamadı.')
  const raw = res.data.permissionsByPage
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return BOSS_PERMISSIONS_UNKNOWN
  const byPage: Record<string, BossPermissionFlags> = {}
  for (const [key, cell] of Object.entries(raw as Record<string, unknown>)) {
    if (!cell || typeof cell !== 'object') continue
    const c = cell as Record<string, unknown>
    byPage[key] = {
      view: c.view === true,
      create: c.create === true,
      update: c.update === true,
      delete: c.delete === true,
    }
  }
  if (Object.keys(byPage).length === 0) return BOSS_PERMISSIONS_UNKNOWN
  return { known: true, byPage, source: 'api' }
}

/** Sayfa anahtarlarından en az birinde izin var mı? Bilgi yoksa ya da anahtarların hiçbiri haritada yoksa true. */
export function bossCan(
  perms: BossPermissions,
  pageKeys: readonly string[],
  action: BossPermissionAction = 'view',
): boolean {
  if (!perms.known || pageKeys.length === 0) return true
  const present = pageKeys.filter((k) => perms.byPage[k] != null)
  if (present.length === 0) return true
  return present.some((k) => perms.byPage[k]?.[action] === true)
}

const FINANCE_VIEW = ['branch_overview', 'branch_finance', 'dashboard'] as const
const STOCK_VIEW = ['stock_management', 'hq_stock_management'] as const

/**
 * Ekran → o ekranın verisini veren bulut uçlarının istediği sayfa anahtarları (herhangi biri yeter).
 * Buluttaki `requirePanelPermission*` çağrılarıyla eşleşir. Listede olmayan ekran hiçbir zaman gizlenmez.
 */
export const BOSS_SCREEN_PERMISSIONS: Record<string, readonly string[]> = {
  '/boss-m/subeler': FINANCE_VIEW,
  '/boss-m/sabah': FINANCE_VIEW,
  '/boss-m/finans': FINANCE_VIEW,
  '/boss-m/raporlar/sahip': FINANCE_VIEW,
  '/boss-m/raporlar/z': FINANCE_VIEW,
  '/boss-m/raporlar/vardiya': FINANCE_VIEW,
  '/boss-m/kasa': ['accounting', 'branch_finance'],
  '/boss-m/kasa/hareket': ['accounting', 'branch_finance'],
  '/boss-m/cariler': ['customers', 'suppliers', 'accounting'],
  '/boss-m/siparisler/online': ['orders', 'branch_finance'],
  '/boss-m/siparisler/qr': ['orders', 'branch_finance'],
  '/boss-m/masalar': ['orders', 'branch_finance'],
  '/boss-m/menu': ['products'],
  '/boss-m/sistem/kategoriler': ['products'],
  '/boss-m/urunler': ['products'],
  '/boss-m/stok': STOCK_VIEW,
  '/boss-m/stok/liste': STOCK_VIEW,
  '/boss-m/stok/kritik': STOCK_VIEW,
  '/boss-m/stok/fire': STOCK_VIEW,
  '/boss-m/stok/sayimlar': ['stock_inventory_counts', 'hq_stock_inventory_counts', ...STOCK_VIEW],
  '/boss-m/stok/transferler': ['stock_transfers', 'hq_stock_transfers'],
  '/boss-m/personel': ['personnel'],
  '/boss-m/personel/puantaj': ['personnel'],
  '/boss-m/sistem/kanallar': ['definitions_services', 'definitions'],
  '/boss-m/sistem/odeme': ['definitions_finance', 'definitions'],
  '/boss-m/sistem/salon': ['definitions_salon_masa', 'definitions'],
  '/boss-m/sistem/uretim': ['definitions_production_areas', 'definitions'],
}

export function bossCanOpenScreen(perms: BossPermissions, href: string): boolean {
  const keys = BOSS_SCREEN_PERMISSIONS[href]
  return keys ? bossCan(perms, keys, 'view') : true
}

/* ── Modül lisansı ────────────────────────────────────────────────────── */

export type BossModuleState = 'on' | 'off' | 'unknown'
export type BossModuleLicenses = { stock: BossModuleState; source: 'api' | 'mock' }

export const BOSS_MODULES_UNKNOWN: BossModuleLicenses = { stock: 'unknown', source: 'mock' }

/**
 * Modül lisansları (Lisanslar ekranıyla aynı uç). Yalnız sunucunun açıkça "lisans yok" dediği modül
 * `off` olur. İstek başarısızsa (ör. stok yetkisi olmayan kullanıcıda 403) `unknown` kalır ve menü
 * değişmez; bu yüzden burada hata fırlatılmaz ve bilinmeyen sonuç önbelleğe yazılmaz.
 */
export async function loadBossModuleLicenses(): Promise<BossModuleLicenses> {
  if (!readNativeSession()?.token) return BOSS_MODULES_UNKNOWN
  const res = await bossFetch<{ ok?: unknown }>('/api/stock/license-status')
  if (!res.ok || !res.data || typeof res.data.ok !== 'boolean') return BOSS_MODULES_UNKNOWN
  return { stock: res.data.ok ? 'on' : 'off', source: 'api' }
}

/** Ekranın bağlı olduğu modül lisanssız mı? (bilinmiyorsa false) */
export function bossScreenModuleOff(modules: BossModuleLicenses, href: string): boolean {
  if (href === '/boss-m/stok' || href.startsWith('/boss-m/stok/')) return modules.stock === 'off'
  return false
}

/** Menü satırı görünür mü: yetki + modül lisansı. */
export function bossScreenVisible(perms: BossPermissions, modules: BossModuleLicenses, href: string): boolean {
  return bossCanOpenScreen(perms, href) && !bossScreenModuleOff(modules, href)
}

export function useBossPermissions() {
  const { data: permissions } = useBossLoad(loadBossPermissions, BOSS_PERMISSIONS_UNKNOWN, {
    cacheKey: 'boss:permissions',
    ttlMs: 600_000,
  })
  const { data: modules } = useBossLoad(loadBossModuleLicenses, BOSS_MODULES_UNKNOWN, {
    cacheKey: 'boss:module-licenses',
    ttlMs: 600_000,
  })
  return {
    permissions,
    modules,
    can: (pageKeys: readonly string[], action: BossPermissionAction = 'view') => bossCan(permissions, pageKeys, action),
    canOpen: (href: string) => bossScreenVisible(permissions, modules, href),
  }
}
