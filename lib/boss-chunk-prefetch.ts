import { BOSS_TABS } from '@/lib/boss-navigation'

/** Sekmelerden sonra en sık açılan ekranlar. */
const STACK_PREFETCH = [
  '/boss-m/ana/detay',
  '/boss-m/raporlar/goruntule',
  '/boss-m/kasa',
  '/boss-m/siparisler/online',
  '/boss-m/menu',
  '/boss-m/stok',
  '/boss-m/personel',
  '/boss-m/cariler',
  '/boss-m/rezervasyon',
  '/boss-m/sabah',
  '/boss-m/masalar',
  '/boss-m/stok/liste',
  '/boss-m/subeler',
] as const

/** Açılıştan sonra, cihaz boşken sekme ve sık kullanılan ekranların kodunu önceden indir. */
export function prefetchBossChunks(routerPrefetch?: (path: string) => void): void {
  if (typeof window === 'undefined') return
  const idle =
    window.requestIdleCallback ??
    ((cb: IdleRequestCallback) =>
      window.setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 50 } as IdleDeadline), 500))

  idle(() => {
    for (const p of [...BOSS_TABS.map((t) => t.path), ...STACK_PREFETCH]) {
      try {
        routerPrefetch?.(p)
      } catch {
        /* yoksay */
      }
    }
  })
}
