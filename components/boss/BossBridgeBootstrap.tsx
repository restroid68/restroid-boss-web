'use client'

import { useEffect } from 'react'
import { notifyNativeReady, onNativeCacheClear, onNativeSession, readNativeSession } from '@/lib/boss-bridge'
import { applyShellVersion } from '@/lib/boss-chrome'
import { startBossKeyboardBridge } from '@/lib/boss-keyboard-bridge'
import { clearBossPageCache } from '@/lib/boss-page-cache'

/** Mount once under boss-m — Flutter ready + cache clear + klavye köprüsü. */
export default function BossBridgeBootstrap() {
  useEffect(() => {
    applyShellVersion(readNativeSession()?.shell)
    const stopSession = onNativeSession((s) => applyShellVersion(s?.shell))
    notifyNativeReady()
    const stopKeyboard = startBossKeyboardBridge()
    const stopCache = onNativeCacheClear(() => {
      clearBossPageCache(true)
    })
    return () => {
      stopKeyboard()
      stopCache()
      stopSession()
    }
  }, [])
  return null
}
