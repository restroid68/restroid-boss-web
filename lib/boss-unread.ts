'use client'

/**
 * Okunmamış Boss bildirimi sayısı (`/api/boss/notifications/unread-count`).
 * Zamanlayıcı yok: sayı ekran açılınca, uygulama öne gelince ve bildirim okundu/arşivlendi
 * işleminden sonra bir kez çekilir. Zil ve alt sekme rozeti aynı sayıyı paylaşır.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { bossFetch } from '@/lib/boss-api'
import { onNativeSession, readNativeSession } from '@/lib/boss-bridge'

/** Aynı anda açılan zil + sekme çubuğu tek istek atsın. */
const MIN_GAP_MS = 5_000

let count = 0
let lastFetchAt = 0
let inflight: Promise<void> | null = null
let queued = false
let scope = ''
let users = 0
let detach: (() => void) | null = null
const subscribers = new Set<() => void>()

function setCount(next: number): void {
  if (next === count) return
  count = next
  for (const fn of subscribers) fn()
}

function sessionScope(): string {
  const s = readNativeSession()
  return s ? `${s.restaurantId ?? '_'}|${s.branchCode ?? '_'}` : ''
}

/** `force`: araya giren bekleme süresini yok say (okundu / arşiv / aşağı çekip yenileme sonrası). */
export function refreshBossUnreadCount(force = false): Promise<void> {
  if (!readNativeSession()?.token) return Promise.resolve()
  if (inflight) {
    // Süren istek eski sayıyı getirebilir; bitince bir kez daha sor.
    if (force) queued = true
    return inflight
  }
  if (!force && Date.now() - lastFetchAt < MIN_GAP_MS) return Promise.resolve()
  const requestedScope = sessionScope()
  inflight = bossFetch<{ count?: unknown }>('/api/boss/notifications/unread-count')
    .then((res) => {
      // Hata: son bilinen sayı kalır. İşletme/şube bu arada değiştiyse cevap atılır.
      if (!res.ok || requestedScope !== sessionScope()) return
      lastFetchAt = Date.now()
      setCount(Math.max(0, Math.trunc(Number(res.data?.count) || 0)))
    })
    .finally(() => {
      inflight = null
      if (queued) {
        queued = false
        void refreshBossUnreadCount(true)
      }
    })
  return inflight
}

function attach(): () => void {
  scope = sessionScope()
  const onVisibility = () => {
    if (document.visibilityState === 'visible') void refreshBossUnreadCount()
  }
  const onInvalidated = (ev: Event) => {
    const prefix = String((ev as CustomEvent<string>).detail ?? '')
    if (!prefix || prefix.startsWith('api:boss-notifications')) void refreshBossUnreadCount(true)
  }
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('boss-cache-invalidated', onInvalidated)
  const offSession = onNativeSession(() => {
    const next = sessionScope()
    if (next !== scope) {
      scope = next
      setCount(0)
      void refreshBossUnreadCount(true)
      return
    }
    void refreshBossUnreadCount()
  })
  return () => {
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('boss-cache-invalidated', onInvalidated)
    offSession()
  }
}

function subscribe(fn: () => void): () => void {
  subscribers.add(fn)
  return () => {
    subscribers.delete(fn)
  }
}

export function useBossUnreadCount(): number {
  useEffect(() => {
    users += 1
    if (users === 1) detach = attach()
    void refreshBossUnreadCount()
    return () => {
      users -= 1
      if (users === 0 && detach) {
        detach()
        detach = null
      }
    }
  }, [])
  return useSyncExternalStore(
    subscribe,
    () => count,
    () => 0,
  )
}
