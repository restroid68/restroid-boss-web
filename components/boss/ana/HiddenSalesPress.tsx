'use client'

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { LockOpen } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { bossFetch } from '@/lib/boss-api'
import {
  hiddenSalesActive,
  lockHiddenSales,
  onHiddenSalesChange,
  unlockHiddenSales,
} from '@/lib/boss-hidden-sales'

const HOLD_MS = 650
const MOVE_TOLERANCE_PX = 10

export function useHiddenSalesActive(): boolean {
  return useSyncExternalStore(onHiddenSalesChange, hiddenSalesActive, () => false)
}

type PressProps = {
  onPointerDown: (e: PointerEvent) => void
  onPointerMove: (e: PointerEvent) => void
  onPointerUp: () => void
  onPointerLeave: () => void
  onPointerCancel: () => void
  onClickCapture: (e: MouseEvent) => void
  onContextMenu: (e: MouseEvent) => void
  style: CSSProperties
}

/**
 * Kasadaki gibi: «Net satış» kartına basılı tutulunca şifreli işlem şifresi sorulur; doğruysa
 * gizli (şifreli kapanış) satışlar özete dahil edilir. Kip açıkken yeniden basılı tutmak kapatır.
 * Kip kapalıyken ekranda hiçbir ipucu görünmez.
 */
export function useHiddenSalesPress(): { active: boolean; pressProps: PressProps; sheet: ReactNode } {
  const active = useHiddenSalesActive()
  const [open, setOpen] = useState(false)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const origin = useRef<{ x: number; y: number } | null>(null)
  /** Basılı tutma gerçekleşti: parmak kalkınca gelen tıklama karta gitmesin. */
  const fired = useRef(false)

  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = undefined
    origin.current = null
  }, [])

  useEffect(() => cancel, [cancel])

  const onHold = useCallback(() => {
    fired.current = true
    try {
      navigator.vibrate?.(12)
    } catch {
      /* titreşim yoksa sorun değil */
    }
    if (hiddenSalesActive()) {
      lockHiddenSales()
      return
    }
    setPin('')
    setError(null)
    setOpen(true)
  }, [])

  const pressProps: PressProps = {
    onPointerDown: (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      cancel()
      fired.current = false
      origin.current = { x: e.clientX, y: e.clientY }
      timer.current = setTimeout(onHold, HOLD_MS)
    },
    onPointerMove: (e) => {
      const o = origin.current
      if (o && Math.hypot(e.clientX - o.x, e.clientY - o.y) > MOVE_TOLERANCE_PX) cancel()
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onClickCapture: (e) => {
      if (!fired.current) return
      fired.current = false
      e.preventDefault()
      e.stopPropagation()
    },
    // Uzun basışta bağlantı önizlemesi / metin seçimi açılmasın.
    onContextMenu: (e) => e.preventDefault(),
    style: { WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' },
  }

  const submit = async () => {
    const digits = pin.replace(/\D/g, '')
    if (busy || !digits) return
    setBusy(true)
    setError(null)
    const res = await bossFetch<{ token?: string; expiresAt?: string }>('/api/boss/hidden-sales/unlock', {
      method: 'POST',
      body: JSON.stringify({ pin: digits }),
    })
    setBusy(false)
    if (!res.ok || !res.data?.token || !res.data.expiresAt) {
      setError(res.ok ? 'İşlem tamamlanamadı. Tekrar deneyin.' : (res.error ?? 'İşlem tamamlanamadı. Tekrar deneyin.'))
      setPin('')
      return
    }
    setOpen(false)
    setPin('')
    unlockHiddenSales(res.data.token, res.data.expiresAt)
  }

  const sheet = (
    <BossMBottomSheet
      open={open}
      onClose={() => {
        setOpen(false)
        setPin('')
      }}
      title="Şifreli işlem"
      subtitle="Kasada kullandığınız şifreli işlem şifresini girin"
      compact
      footer={
        <button
          type="button"
          disabled={busy || !pin.replace(/\D/g, '')}
          onClick={() => void submit()}
          className="h-12 w-full rounded-2xl bg-primary text-[0.92rem] font-semibold text-primary-foreground disabled:opacity-50"
        >
          {busy ? 'Kontrol ediliyor…' : 'Onayla'}
        </button>
      }
    >
      <form
        className="flex flex-col gap-2.5 pb-3"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <input
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          autoFocus
          maxLength={12}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          aria-label="Şifreli işlem şifresi"
          className="h-14 w-full rounded-2xl bg-surface-2 px-4 text-center text-[1.5rem] font-bold tracking-[0.4em] text-foreground outline-none focus:ring-2 focus:ring-primary"
        />
        {error ? (
          <p role="alert" className="rounded-xl bg-danger/10 px-3.5 py-2.5 text-[0.82rem] font-medium text-danger">
            {error}
          </p>
        ) : null}
      </form>
    </BossMBottomSheet>
  )

  return { active, pressProps, sheet }
}

/** Kip açıkken mavi kartın üstünde görünen küçük işaret. */
export function HiddenSalesBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-white/18 px-2 py-[0.2rem] text-[0.7rem] font-semibold text-white">
      <LockOpen size={12} aria-hidden />
      Gizli satışlar dahil
    </span>
  )
}
