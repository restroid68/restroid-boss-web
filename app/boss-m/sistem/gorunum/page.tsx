'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/** Yazı boyutu «Görünüm» ekranında — eski rota oraya yönlendirilir. */
export default function BossMGorunumPage() {
  const router = useRouter()
  useEffect(() => {
    router.replace('/boss-m/sistem/tema')
  }, [router])
  return null
}
