'use client'

import { useEffect } from 'react'
import {
  applyAppearance,
  loadAppearance,
  normalizeAppearance,
  saveAppearance,
  SYSTEM_DARK_QUERY,
  type BossAppearance,
} from '@/lib/boss-appearance'
import { onNativeSession, readNativeSession, type BossNativeSession } from '@/lib/boss-bridge'

/**
 * Oturumdaki görünüm. Oturumda olmayan alan (eski kabuk `themeMode` göndermez) cihazda saklı
 * değerden alınır; böylece kullanıcının seçtiği kip oturum yenilenince sıfırlanmaz.
 */
function appearanceFromSession(session: BossNativeSession | null): BossAppearance | null {
  if (!session) return null
  const s = session as BossNativeSession & { themeMode?: unknown }
  const local = loadAppearance()
  if (s.appearance) return normalizeAppearance(s.appearance, local)
  if (s.fontScale || s.themeAccent || s.themeMode) {
    return normalizeAppearance(
      { fontScale: s.fontScale, themeAccent: s.themeAccent, themeMode: s.themeMode },
      local,
    )
  }
  return null
}

/** Uygulama açılışında localStorage + Flutter oturumundan görünümü uygular. */
export default function BossAppearanceRoot() {
  useEffect(() => {
    const fromNative = appearanceFromSession(readNativeSession())
    const prefs = fromNative ?? loadAppearance()
    applyAppearance(prefs)
    if (fromNative) saveAppearance(prefs)

    const offSession = onNativeSession((session) => {
      /* Oturumda görünüm yoksa bile telefon görünümü (systemTheme) değişmiş olabilir. */
      const next = appearanceFromSession(session) ?? loadAppearance()
      applyAppearance(next)
      saveAppearance(next)
    })

    /* «Cihaza göre» kipinde telefonun görünüm ayarı değişince anında uygula. */
    let offSystem = () => {}
    if (typeof window.matchMedia === 'function') {
      const mq = window.matchMedia(SYSTEM_DARK_QUERY)
      const onChange = () => {
        const current = loadAppearance()
        if (current.themeMode === 'system') applyAppearance(current)
      }
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onChange)
        offSystem = () => mq.removeEventListener('change', onChange)
      } else if (typeof mq.addListener === 'function') {
        mq.addListener(onChange)
        offSystem = () => mq.removeListener(onChange)
      }
    }

    return () => {
      offSession()
      offSystem()
    }
  }, [])

  return null
}
