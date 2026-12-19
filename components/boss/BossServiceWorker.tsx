'use client'

import { useEffect } from 'react'

/** Kabuk dosyalarını cihazda tutan servis çalışanını kaydeder (desteklemeyen cihazda sessizce geçer). */
export default function BossServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return
    if (!('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('/boss-sw.js', { scope: '/' }).catch(() => {})
  }, [])
  return null
}
