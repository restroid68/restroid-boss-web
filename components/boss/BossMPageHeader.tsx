'use client'

import { useEffect } from 'react'
import { ChevronLeft } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import { postToNative } from '@/lib/boss-bridge'
import { useBossChromeMode } from '@/lib/boss-chrome'
import { bossHaptic } from '@/lib/boss-haptic'
import { bossParentPath } from '@/lib/boss-navigation'
import { cn } from '@/lib/utils'

interface BossMPageHeaderProps {
  title: string
  /** Başlığın altında küçük açıklama (tarih, kayıt sayısı…). */
  subtitle?: string
  showBack?: boolean
  trailing?: React.ReactNode
  className?: string
  /** false: sheet içi başlık — uygulama çubuğuna yazma */
  syncNativeChrome?: boolean
}

/** Geçmiş varsa geri, yoksa üst sayfaya (bildirimden açılan ekranlar). */
export function useBossBack() {
  const router = useRouter()
  const pathname = usePathname() || ''
  return () => {
    bossHaptic('light')
    if (typeof window !== 'undefined' && window.history.length > 1) router.back()
    else router.replace(bossParentPath(pathname))
  }
}

/**
 * Sayfa başlığı.
 *  - Sekme kökü: büyük başlık.
 *  - Alt sayfa: geri oku + kompakt başlık; kaydırınca üstte sabit kalır.
 * Eski uygulama sürümünde başlık uygulama çubuğunda gösterilir; burada yalnızca sağdaki araçlar kalır.
 */
export function BossMPageHeader({
  title,
  subtitle,
  showBack = false,
  trailing,
  className,
  syncNativeChrome = true,
}: BossMPageHeaderProps) {
  const back = useBossBack()
  const native = useBossChromeMode() === 'native'

  useEffect(() => {
    if (!syncNativeChrome || !native) return
    postToNative({ type: 'chrome', title, showBack })
    return () => {
      postToNative({ type: 'chrome', title: null, showBack: null })
    }
  }, [title, showBack, syncNativeChrome, native])

  if (native && syncNativeChrome) {
    if (!trailing) return <div className={cn('h-3 shrink-0', className)} aria-hidden />
    return (
      <div className={cn('flex items-center justify-end gap-2 px-4 pt-3 pb-2', className)}>{trailing}</div>
    )
  }

  if (!showBack) {
    return (
      <header className={cn('flex shrink-0 items-end gap-3 px-4 pt-4 pb-2', className)}>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[1.7rem] font-bold leading-tight tracking-tight text-foreground">
            {title}
          </h1>
          {subtitle ? <p className="mt-0.5 truncate text-[0.8rem] text-muted-foreground">{subtitle}</p> : null}
        </div>
        {trailing ? <div className="flex shrink-0 items-center gap-1.5 pb-0.5">{trailing}</div> : null}
      </header>
    )
  }

  return (
    <header
      className={cn(
        'sticky top-0 z-30 flex shrink-0 items-center gap-1 bg-background/90 px-2 py-1.5 backdrop-blur-xl',
        className,
      )}
    >
      <button
        type="button"
        onClick={back}
        aria-label="Geri"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-primary active:bg-surface-2"
      >
        <ChevronLeft size={26} strokeWidth={2.2} />
      </button>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[1.06rem] font-semibold leading-tight tracking-tight text-foreground">
          {title}
        </h1>
        {subtitle ? <p className="truncate text-[0.72rem] leading-tight text-muted-foreground">{subtitle}</p> : null}
      </div>
      {trailing ? <div className="flex shrink-0 items-center gap-1.5 pr-2">{trailing}</div> : null}
    </header>
  )
}
