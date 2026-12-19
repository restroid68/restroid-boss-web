'use client'

import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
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

export function BossMBottomSheet({ open, title, subtitle, onClose, children, footer, compact }: Props) {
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
      className="boss-over-native-nav boss-fade-enter flex flex-col justify-end bg-[#0F1728]/45"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'boss-sheet-enter flex flex-col rounded-t-[1.6rem] bg-background shadow-[var(--boss-shadow-float)]',
          compact ? 'max-h-[55vh]' : 'min-h-[52vh] max-h-[86vh]',
        )}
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
