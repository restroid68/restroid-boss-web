'use client'

import { bossHaptic } from '@/lib/boss-haptic'
import { cn } from '@/lib/utils'

/** Aç/kapa düğmesi: açıkken yeşil (ya da `danger` ile kırmızı), kapalıyken gri. */
export function BossMSwitch({
  checked,
  onChange,
  danger,
  className,
  'aria-label': ariaLabel,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  /** Açıkken kırmızı (ör. tükendi) */
  danger?: boolean
  className?: string
  'aria-label'?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => {
        bossHaptic('selection')
        onChange(!checked)
      }}
      className={cn(
        'relative inline-flex h-[1.9rem] !min-h-0 w-[3.2rem] !min-w-0 shrink-0 items-center rounded-full transition-colors',
        checked ? (danger ? 'bg-danger' : 'bg-success') : 'bg-surface-3',
        className,
      )}
    >
      <span
        className={cn(
          'pointer-events-none absolute top-1/2 h-[1.5rem] w-[1.5rem] -translate-y-1/2 rounded-full bg-card shadow-[0_1px_3px_rgba(16,24,40,0.25)] transition-[left]',
          checked ? 'left-[calc(100%-1.7rem)]' : 'left-[0.2rem]',
        )}
      />
    </button>
  )
}
