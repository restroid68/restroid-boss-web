'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { RefreshCw, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  currentBossLoadError,
  retryBossLoads,
  subscribeBossLoadError,
} from '@/lib/boss-load-errors'

/** Ekrandaki veri alınamadığında görünür; son iyi veri ekranda kalır. */
export default function BossLoadErrorBanner({ className }: { className?: string }) {
  const message = useSyncExternalStore(subscribeBossLoadError, currentBossLoadError, () => null)
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    const sync = () => setOffline(typeof navigator !== 'undefined' && !navigator.onLine)
    sync()
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    return () => {
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
    }
  }, [])

  // İnternet yokken çevrimdışı bandı zaten durumu anlatıyor.
  if (!message || offline) return null

  return (
    <div
      role="alert"
      className={cn(
        'flex shrink-0 items-center gap-2 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive',
        className,
      )}
    >
      <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">{message}</span>
      <button
        type="button"
        onClick={retryBossLoads}
        className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 font-semibold active:bg-destructive/15"
      >
        <RefreshCw className="h-3.5 w-3.5" aria-hidden />
        Tekrar dene
      </button>
    </div>
  )
}
