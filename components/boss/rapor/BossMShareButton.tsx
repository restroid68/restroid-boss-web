'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Share2 } from 'lucide-react'
import { bossHaptic } from '@/lib/boss-haptic'
import { bossShareNotice, type BossShareOutcome } from '@/lib/boss-share'
import { cn } from '@/lib/utils'

type Notice = { text: string; error: boolean }

/** Paylaşım / kopyalama sonucunu birkaç saniye gösteren kısa bilgi. */
export function useBossShareNotice() {
  const [notice, setNotice] = useState<Notice | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const show = useCallback((outcome: BossShareOutcome) => {
    const next = bossShareNotice(outcome)
    if (!next) return
    if (timer.current) clearTimeout(timer.current)
    setNotice(next)
    timer.current = setTimeout(() => setNotice(null), next.error ? 4000 : 2400)
  }, [])

  return { notice, show }
}

export function BossMShareNotice({ notice }: { notice: Notice | null }) {
  if (!notice || typeof document === 'undefined') return null
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+6rem)] z-[70] flex justify-center px-6">
      <p
        role={notice.error ? 'alert' : 'status'}
        className={cn(
          'boss-fade-enter rounded-full px-4 py-2.5 text-center text-[0.84rem] font-semibold shadow-[var(--boss-shadow-float)]',
          notice.error ? 'bg-danger text-danger-foreground' : 'bg-foreground text-background',
        )}
      >
        {notice.text}
      </p>
    </div>,
    document.body,
  )
}

/** Başlıktaki «Paylaş» düğmesi; sonucu ekranda kısa bilgiyle bildirir. */
export function BossMShareButton({
  onShare,
  disabled,
  label = 'Paylaş',
  className,
}: {
  onShare: () => Promise<BossShareOutcome>
  disabled?: boolean
  label?: string
  className?: string
}) {
  const [busy, setBusy] = useState(false)
  const { notice, show } = useBossShareNotice()

  return (
    <>
      <button
        type="button"
        aria-label={label}
        disabled={disabled || busy}
        onClick={() => {
          bossHaptic('light')
          setBusy(true)
          void onShare()
            .then(show)
            .catch(() => show('failed'))
            .finally(() => setBusy(false))
        }}
        className={cn(
          'flex h-11 w-11 items-center justify-center rounded-full text-ink-soft active:bg-surface-2 disabled:opacity-35',
          className,
        )}
      >
        <Share2 size={19} />
      </button>
      <BossMShareNotice notice={notice} />
    </>
  )
}
