'use client'

import { useCallback, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { Lock } from 'lucide-react'
import { BossMSkeletonPage } from '@/components/boss/BossMSkeleton'
import { bossFetch } from '@/lib/boss-api'
import { hasNativeBossBridge, onNativeSession, postToNative, readNativeSession } from '@/lib/boss-bridge'
import { peekBossCache, setBossCache, BOSS_TTL } from '@/lib/boss-page-cache'
import { useNativeIos } from '@/hooks/use-native-ios'

type LicenseStatus = {
  ok: boolean
  reason?: string
  message?: string
  licenseUnitCode?: string | null
  validUntil?: string | null
  superAdminBypass?: boolean
}

const LICENSE_CACHE_KEY = 'license-status'

/**
 * Satış paneli lisansı (`RTK_MKT_MOD_SATIS`) yoksa Boss SPA'yı kilitler.
 */
export default function BossLicenseGate({ children }: { children: ReactNode }) {
  const cached = peekBossCache<LicenseStatus>(LICENSE_CACHE_KEY)
  const [status, setStatus] = useState<LicenseStatus | null>(cached?.data ?? null)
  const [loading, setLoading] = useState(!cached)
  const [error, setError] = useState<string | null>(null)
  const [hasSession, setHasSession] = useState(() => Boolean(readNativeSession()?.token))
  // App Store (3.1.1 / 3.1.3): iOS uygulamasında lisans / satın alma çağrışımı yapan metin gösterilmez.
  const ios = useNativeIos()

  // İlk çizim sunucudan gelen iskeletle aynı olmalı; cihazdaki kayıt hemen ardından, ekrana boyanmadan önce okunur.
  const [mounted, setMounted] = useState(false)
  useLayoutEffect(() => setMounted(true), [])

  const load = useCallback(async () => {
    const session = readNativeSession()
    if (!session?.token) {
      setHasSession(false)
      setStatus(null)
      setError(null)
      setLoading(true)
      return
    }
    setHasSession(true)
    const peek = peekBossCache<LicenseStatus>(LICENSE_CACHE_KEY)
    if (!peek?.fresh) setLoading(true)
    setError(null)
    const res = await bossFetch<LicenseStatus>('/api/boss/license-status')
    if (!res.ok || !res.data) {
      if (!peek) {
        setStatus(null)
        setError(res.error || 'Lisans durumu okunamadı.')
      }
      setLoading(false)
      return
    }
    setStatus(res.data)
    setBossCache(LICENSE_CACHE_KEY, res.data, BOSS_TTL.definitions, { persist: true })
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
    return onNativeSession(() => {
      void load()
    })
  }, [load])

  const licenseOk = status?.ok || status?.superAdminBypass

  if (!mounted) return <BossMSkeletonPage />

  // Cihazda geçerli kayıt varsa beklemeden aç; doğrulama arkada sürer.
  if (cached?.data && (cached.data.ok || cached.data.superAdminBypass) && !error && (!status || licenseOk)) {
    return <>{children}</>
  }

  if (!hasSession || loading) {
    return <BossMSkeletonPage />
  }

  if (error) {
    return (
      <GateMessage
        title={ios ? 'Hesap doğrulanamadı' : 'Lisans kontrolü başarısız'}
        body={ios ? 'Bağlantınızı kontrol edip tekrar deneyin.' : error}
        onRetry={() => void load()}
      />
    )
  }

  if (status && !licenseOk) {
    return (
      <GateMessage
        title={ios ? 'Hesap etkin değil' : 'Lisans gerekli'}
        body={
          ios
            ? 'Bu işletme hesabında Restroid Boss kullanıma açık değil. İşletme yöneticinize başvurun.'
            : status.message ||
              'Bu restoran için geçerli bir satış paneli lisansı bulunamadı. Restroid Boss kullanılamaz.'
        }
        onRetry={() => void load()}
      />
    )
  }

  return <>{children}</>
}

/** Kilit ekranı. Sekmeler burada işe yaramaz (gizlenir); hesaptan çıkış her zaman mümkündür. */
function GateMessage({ title, body, onRetry }: { title: string; body: string; onRetry: () => void }) {
  const native = hasNativeBossBridge()
  const session = readNativeSession()

  useLayoutEffect(() => {
    document.documentElement.dataset.gate = 'locked'
    return () => {
      delete document.documentElement.dataset.gate
    }
  }, [])

  return (
    <div className="relative z-10 mx-auto flex min-h-0 max-w-md flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-warning/12 text-warning">
        <Lock className="h-7 w-7" strokeWidth={1.9} aria-hidden />
      </span>
      <h1 className="text-xl font-bold tracking-tight text-foreground">{title}</h1>
      <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
      {session?.restaurantName ? (
        <p className="text-sm font-semibold text-foreground">{session.restaurantName}</p>
      ) : null}
      <button
        type="button"
        className="mt-2 h-12 w-full max-w-[17rem] rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground active:opacity-80"
        onClick={onRetry}
      >
        Tekrar dene
      </button>
      {native && session?.canSwitchRestaurant ? (
        <button
          type="button"
          className="h-12 w-full max-w-[17rem] rounded-full bg-surface-2 px-6 text-sm font-semibold text-foreground active:bg-surface-3"
          onClick={() => postToNative({ type: 'switchRestaurant' })}
        >
          İşletme değiştir
        </button>
      ) : null}
      {native ? (
        <button
          type="button"
          className="h-12 w-full max-w-[17rem] rounded-full bg-surface-2 px-6 text-sm font-semibold text-foreground active:bg-surface-3"
          onClick={() => postToNative({ type: 'logout' })}
        >
          Çıkış yap, başka hesapla gir
        </button>
      ) : null}
    </div>
  )
}
