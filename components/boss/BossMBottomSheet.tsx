'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useBossKeyboard } from '@/hooks/use-boss-keyboard'
import { cn } from '@/lib/utils'

type Props = {
  open: boolean
  title: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  /** Onay gibi kısa içerik — tam yükseklik dayatma yok */
  compact?: boolean
}

/** Klavye kapalıyken görülen en büyük pencere yüksekliği: uygulama pencereyi küçültüyor mu anlamak için. */
let tallestViewport = 0

type KeyboardFit =
  | { mode: 'none' }
  /** Klavye yüksekliği ölçülebiliyor: pencere klavyenin hemen üstüne kaldırılır. */
  | { mode: 'lift'; bottom: number }
  /** Ölçülemiyor (uygulama içi tarayıcı klavyeyi bildirmiyor): pencere ekranın üst yarısına alınır. */
  | { mode: 'top'; maxHeight: number }

function useSheetKeyboardFit(open: boolean): KeyboardFit {
  const { keyboardOpen, keyboardInset } = useBossKeyboard()
  const [fit, setFit] = useState<KeyboardFit>({ mode: 'none' })

  useEffect(() => {
    if (!open) return
    const measure = () => {
      const h = window.innerHeight
      if (!keyboardOpen) {
        tallestViewport = Math.max(tallestViewport, h)
        setFit({ mode: 'none' })
        return
      }
      const vv = window.visualViewport
      const hidden = vv ? Math.max(0, h - vv.height - vv.offsetTop) : 0
      if (hidden > 60) setFit({ mode: 'lift', bottom: Math.round(hidden) })
      else if (tallestViewport > 0 && h < tallestViewport - 100) setFit({ mode: 'none' })
      else setFit({ mode: 'top', maxHeight: Math.round(h * 0.5) })
    }
    measure()
    // Klavye animasyonu bitince bir kez daha ölç (tek seferlik; döngü değil).
    const t = window.setTimeout(measure, 350)
    return () => window.clearTimeout(t)
  }, [open, keyboardOpen, keyboardInset])

  return open ? fit : { mode: 'none' }
}

export function BossMBottomSheet({ open, title, subtitle, onClose, children, footer, compact }: Props) {
  const fit = useSheetKeyboardFit(open)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  if (typeof document === 'undefined') return null

  return createPortal(
    <div
      className={cn(
        'boss-over-native-nav boss-fade-enter boss-scrim flex flex-col',
        fit.mode === 'top' ? 'justify-start px-2 pt-[max(env(safe-area-inset-top),0.5rem)]' : 'justify-end',
      )}
      style={fit.mode === 'lift' ? { bottom: fit.bottom } : undefined}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'boss-sheet-enter flex flex-col bg-background shadow-[var(--boss-shadow-float)]',
          fit.mode === 'top' ? 'rounded-[1.6rem]' : 'rounded-t-[1.6rem]',
          fit.mode === 'none' ? (compact ? 'max-h-[55vh]' : 'min-h-[52vh] max-h-[86vh]') : 'max-h-full',
        )}
        style={fit.mode === 'top' ? { maxHeight: fit.maxHeight } : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 flex-col px-4 pt-2 pb-3">
          <div className="mx-auto mb-2 h-[5px] w-10 rounded-full bg-surface-3" aria-hidden />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 pt-1">
              <p className="text-[1.15rem] font-bold tracking-tight text-foreground">{title}</p>
              {subtitle ? (
                <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Kapat"
              className="flex h-9 min-h-0 w-9 min-w-0 shrink-0 items-center justify-center rounded-full bg-surface-2 text-ink-soft active:bg-surface-3"
            >
              <X size={18} />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3">
          {children}
        </div>
        {footer ? (
          <div className="shrink-0 px-4 pb-4 pt-2">{footer}</div>
        ) : null}
      </div>
    </div>,
    document.body,
  )
}
