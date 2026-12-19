/** Alt sekme kökleri. */
export const BOSS_TABS = [
  { key: 'ozet', path: '/boss-m/ana', label: 'Özet' },
  { key: 'raporlar', path: '/boss-m/raporlar', label: 'Raporlar' },
  { key: 'asistan', path: '/boss-m/ai', label: 'Asistan' },
  { key: 'hareketler', path: '/boss-m/denetim', label: 'Hareketler' },
  { key: 'daha', path: '/boss-m/daha', label: 'Daha' },
] as const

export type BossTabKey = (typeof BOSS_TABS)[number]['key']

/** Eski uygulama sürümlerinin alt sekmeleri de kök sayılır (geri oku çıkmasın). */
export const BOSS_TAB_PATHS = [
  '/boss-m/ana',
  '/boss-m/raporlar',
  '/boss-m/ai',
  '/boss-m/denetim',
  '/boss-m/daha',
  '/boss-m/finans',
  '/boss-m/kasa',
] as const

export type BossTabPath = (typeof BOSS_TAB_PATHS)[number]

const TAB_SET = new Set<string>(BOSS_TAB_PATHS)

export function normalizeBossPath(path: string): string {
  const raw = (path || '').trim().split('?')[0] ?? ''
  if (!raw) return '/boss-m/ana'
  const p = raw.startsWith('/') ? raw : `/${raw}`
  if (p.length > 1 && p.endsWith('/')) return p.slice(0, -1)
  return p
}

export function isBossTabPath(path: string): path is BossTabPath {
  return TAB_SET.has(normalizeBossPath(path))
}

export function isBossStackPath(path: string): boolean {
  const p = normalizeBossPath(path)
  if (isBossTabPath(p)) return false
  return p.startsWith('/boss-m/')
}

/** Bir yolun hangi sekmeye ait olduğu (alt sayfalar dahil). */
export function bossTabForPath(path: string): BossTabKey {
  const p = normalizeBossPath(path)
  const under = (root: string) => p === root || p.startsWith(`${root}/`)
  if (under('/boss-m/ana')) return 'ozet'
  if (under('/boss-m/raporlar')) return 'raporlar'
  if (under('/boss-m/ai')) return 'asistan'
  if (under('/boss-m/denetim')) return 'hareketler'
  return 'daha'
}

/** Geçmiş yokken (bildirimden açılış vb.) geri tuşunun gideceği üst sayfa. */
export function bossParentPath(path: string): string {
  const p = normalizeBossPath(path)
  const parts = p.split('/').filter(Boolean)
  if (parts.length <= 2) return isBossTabPath(p) ? '/boss-m/ana' : '/boss-m/daha'
  const parent = `/${parts.slice(0, -1).join('/')}`
  // /boss-m/siparisler kendi başına bir sayfa değil
  return parent === '/boss-m/siparisler' ? '/boss-m/daha' : parent
}
