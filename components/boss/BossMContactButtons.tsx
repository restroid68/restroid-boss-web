'use client'

import { useEffect, useState } from 'react'
import { Copy, MessageCircle, Phone } from 'lucide-react'
import { hasNativeBossBridge, onNativeSession, postToNative, readNativeSession } from '@/lib/boss-bridge'

/** Tarayıcıda bağlantı, yeni uygulama kabuğunda cihazda açılır; eski kabukta yalnız kopyalanır. */
function useContactMode(): 'link' | 'bridge' | 'copy' {
  const [mode, setMode] = useState<'link' | 'bridge' | 'copy'>('copy')
  useEffect(() => {
    const sync = () =>
      setMode(!hasNativeBossBridge() ? 'link' : readNativeSession()?.externalLinks ? 'bridge' : 'copy')
    sync()
    return onNativeSession(sync)
  }, [])
  return mode
}

/**
 * Ara + WhatsApp düğmeleri (rezervasyon ayrıntısındaki kalıp).
 * `dialDigits`: uluslararası rakamlar, artı işaretsiz (ör. 905321112233).
 */
export function BossMContactButtons({ dialDigits, display }: { dialDigits: string; display: string }) {
  const mode = useContactMode()
  const [copied, setCopied] = useState(false)
  if (!dialDigits) return null
  const tel = `tel:+${dialDigits}`
  const wa = `https://wa.me/${dialDigits}`
  const btn =
    'boss-press flex min-h-[2.75rem] flex-1 items-center justify-center gap-2 rounded-xl bg-surface-2 text-[0.88rem] font-semibold text-foreground'
  if (mode === 'copy') {
    return (
      <button
        type="button"
        className={btn}
        onClick={() => {
          void navigator.clipboard
            ?.writeText(display || `+${dialDigits}`)
            .then(() => setCopied(true))
            .catch(() => setCopied(false))
        }}
      >
        <Copy size={17} /> {copied ? 'Numara kopyalandı' : `Numarayı kopyala · ${display || `+${dialDigits}`}`}
      </button>
    )
  }
  if (mode === 'bridge') {
    return (
      <div className="flex gap-2.5">
        <button type="button" className={btn} onClick={() => postToNative({ type: 'openLink', url: tel })}>
          <Phone size={17} /> Ara
        </button>
        <button type="button" className={btn} onClick={() => postToNative({ type: 'openLink', url: wa })}>
          <MessageCircle size={17} /> WhatsApp
        </button>
      </div>
    )
  }
  return (
    <div className="flex gap-2.5">
      <a className={btn} href={tel}>
        <Phone size={17} /> Ara
      </a>
      <a className={btn} href={wa} target="_blank" rel="noreferrer">
        <MessageCircle size={17} /> WhatsApp
      </a>
    </div>
  )
}
