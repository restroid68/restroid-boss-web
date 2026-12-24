'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, Plus, RotateCw } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { cn } from '@/lib/utils'

/** Tanım sayfalarının ortak parçaları: alan, düğme, hata şeridi, onay, bildirim, ekle düğmesi. */

export function TanimField({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[0.78rem] font-medium text-muted-foreground">{label}</span>
      {children}
      {hint ? <span className="text-[0.72rem] text-muted-foreground">{hint}</span> : null}
    </label>
  )
}

export const TANIM_INPUT =
  'h-12 w-full rounded-xl bg-surface-2 px-3 text-[0.95rem] text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/30'

export function TanimButton({
  children,
  onClick,
  busy,
  tone = 'primary',
  className,
}: {
  children: ReactNode
  onClick: () => void
  busy?: boolean
  tone?: 'primary' | 'danger' | 'ghost'
  className?: string
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className={cn(
        'min-h-[3rem] w-full rounded-xl text-[0.95rem] font-semibold disabled:opacity-60',
        tone === 'primary' && 'bg-primary text-primary-foreground',
        tone === 'danger' && 'bg-danger text-danger-foreground',
        tone === 'ghost' && 'bg-surface-2 text-foreground',
        className,
      )}
    >
      {children}
    </button>
  )
}

export function TanimError({ message, onRetry, className }: { message: string; onRetry?: () => void; className?: string }) {
  return (
    <div
      role="alert"
      className={cn('flex items-start gap-2.5 rounded-2xl bg-danger/10 px-3.5 py-3 text-[0.84rem] text-danger', className)}
    >
      <AlertTriangle size={17} className="mt-0.5 shrink-0" />
      <p className="min-w-0 flex-1">{message}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="flex shrink-0 items-center gap-1 font-semibold">
          <RotateCw size={14} /> Tekrar dene
        </button>
      ) : null}
    </div>
  )
}

export function TanimSheetError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p className="rounded-xl bg-danger/10 px-3 py-2 text-[0.84rem] text-danger" role="alert">
      {message}
    </p>
  )
}

/** Silme gibi geri alınamayan işlemler için onay. */
export function TanimConfirmSheet({
  open,
  title,
  message,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  message: ReactNode
  confirmLabel: string
  onConfirm: () => Promise<string | null>
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (open) setErr(null)
  }, [open])
  return (
    <BossMBottomSheet open={open} title={title} onClose={onClose} compact>
      <div className="flex flex-col gap-4 pb-2">
        <div className="text-[0.92rem] leading-relaxed text-foreground">{message}</div>
        <TanimSheetError message={err} />
        <div className="flex gap-2.5">
          <TanimButton tone="ghost" onClick={onClose}>
            Vazgeç
          </TanimButton>
          <TanimButton
            tone="danger"
            busy={busy}
            onClick={async () => {
              setBusy(true)
              const e = await onConfirm()
              setBusy(false)
              if (e) setErr(e)
            }}
          >
            {busy ? 'Bekleyin…' : confirmLabel}
          </TanimButton>
        </div>
      </div>
    </BossMBottomSheet>
  )
}

export function useTanimToast() {
  const [toast, setToast] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const show = useCallback((msg: string) => {
    setToast(msg)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setToast(null), 2400)
  }, [])
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])
  const node = toast ? (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+9.5rem)] z-40 flex justify-center px-6">
      <p className="rounded-full bg-foreground px-4 py-2 text-[0.84rem] font-medium text-background shadow-[var(--boss-shadow-float)]">
        {toast}
      </p>
    </div>
  ) : null
  return { show, node }
}

export function TanimFab({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="boss-press fixed bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] right-4 z-30 flex h-14 items-center gap-2 rounded-full bg-primary px-5 text-[0.95rem] font-semibold text-primary-foreground shadow-[var(--boss-shadow-float)]"
    >
      <Plus size={20} strokeWidth={2.4} />
      {label}
    </button>
  )
}

/** Seçim çipi (yazıcı, salon…). */
export function TanimChip({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'min-h-[2.4rem] rounded-full px-3.5 text-[0.84rem] font-medium transition-colors',
        on ? 'bg-primary text-primary-foreground' : 'bg-surface-2 text-foreground',
      )}
    >
      {label}
    </button>
  )
}
