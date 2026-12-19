'use client'

import { useSyncExternalStore } from 'react'

/**
 * Kabuk çizimi kimde?
 *  - 'web'    : alt sekme çubuğu + başlık bu SPA'da (yeni uygulama kabuğu ve tarayıcı).
 *  - 'native' : eski uygulama sürümü; çubukları uygulama çizer.
 * Değer <head> içindeki boot script ile ilk boyamadan önce yazılır (bkz. chromeBootScript).
 */
export type BossChromeMode = 'web' | 'native'

export function readBossChromeMode(): BossChromeMode {
  if (typeof document === 'undefined') return 'web'
  return document.documentElement.dataset.chrome === 'native' ? 'native' : 'web'
}

const CHROME_EVENT = 'boss-chrome-mode'

function subscribe(cb: () => void) {
  window.addEventListener(CHROME_EVENT, cb)
  return () => window.removeEventListener(CHROME_EVENT, cb)
}

/** Kabuk v2 oturumda kendini bildirirse (User-Agent eki okunamasa bile) çubukları SPA çizer. */
export function applyShellVersion(shell: number | undefined): void {
  if (typeof document === 'undefined' || !shell || shell < 2) return
  if (document.documentElement.dataset.chrome === 'web') return
  document.documentElement.dataset.chrome = 'web'
  window.dispatchEvent(new Event(CHROME_EVENT))
}

export function useBossChromeMode(): BossChromeMode {
  return useSyncExternalStore(subscribe, readBossChromeMode, () => 'web')
}
