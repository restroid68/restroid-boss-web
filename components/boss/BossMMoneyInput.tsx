'use client'

import { useEffect, useRef, useState } from 'react'
import {
  formatMoneyTypingDisplay,
  moneyTypingFromGroupedInput,
  parseMoneyTR,
} from '@/lib/boss-money'
import { cn } from '@/lib/utils'

type Props = {
  value: string
  onChange: (raw: string) => void
  /** Blur’da formatlanmış gösterim */
  onBlurAmount?: (n: number) => void
  currency?: string
  placeholder?: string
  disabled?: boolean
  className?: string
  inputClassName?: string
  accentClassName?: string
  autoFocus?: boolean
  id?: string
}

/**
 * Büyük tutar alanı: sağa hizalı rakam, hemen sağında soluk para birimi.
 * Yazarken ham string; blur’da parse.
 */
export function BossMMoneyInput({
  value,
  onChange,
  onBlurAmount,
  currency = '₺',
  placeholder = '0',
  disabled,
  className,
  inputClassName,
  accentClassName,
  autoFocus,
  id,
}: Props) {
  const ref = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  const display = formatMoneyTypingDisplay(value)

  useEffect(() => {
    if (autoFocus) ref.current?.focus()
  }, [autoFocus])

  return (
    <div
      className={cn(
        'flex h-16 items-center gap-2 rounded-2xl bg-card px-4 transition-shadow',
        focused ? 'ring-2 ring-primary/45' : 'ring-1 ring-border',
        disabled && 'opacity-60',
        className,
      )}
      onClick={() => ref.current?.focus()}
    >
      <input
        ref={ref}
        id={id}
        type="text"
        inputMode="decimal"
        disabled={disabled}
        placeholder={placeholder}
        value={display}
        onChange={(e) => onChange(moneyTypingFromGroupedInput(e.target.value, display))}
        onFocus={(e) => {
          setFocused(true)
          // currentTarget olay bitince boşalır; öğeyi şimdi al, yoksa bir sonraki karede hata verir.
          const el = e.currentTarget
          requestAnimationFrame(() => {
            if (!el.isConnected) return
            el.scrollIntoView({ block: 'center', behavior: 'smooth' })
            el.select()
          })
        }}
        onBlur={() => {
          setFocused(false)
          onBlurAmount?.(parseMoneyTR(value))
        }}
        className={cn(
          'min-w-0 flex-1 bg-transparent text-right text-[1.75rem] font-bold tabular-nums text-foreground outline-none placeholder:text-muted-foreground/40',
          accentClassName,
          inputClassName,
        )}
      />
      <span aria-hidden className="shrink-0 text-[1.3rem] font-semibold text-muted-foreground">
        {currency}
      </span>
    </div>
  )
}
