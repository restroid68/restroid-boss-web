'use client'

import { use } from 'react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { useTanimToast } from '@/components/boss/BossMTanimParts'
import { ReservationDetail } from '@/components/boss/rezervasyon/ReservationDetail'
import { invalidateBossCache } from '@/lib/boss-page-cache'
import { RESERVATION_STATUS_CACHE_KEY } from '@/lib/boss-rezervasyon'

/** Tek rezervasyon — «Yeni rezervasyon talebi» bildirimine dokununca açılan inceleme ekranı. */
export default function BossMRezervasyonDetayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const toast = useTanimToast()
  return (
    <main className="flex flex-col gap-3.5 pb-8">
      <BossMPageHeader title="Rezervasyon" showBack />
      <div className="px-4">
        <ReservationDetail
          key={id}
          reservationId={decodeURIComponent(id)}
          onToast={toast.show}
          onChanged={() => invalidateBossCache(RESERVATION_STATUS_CACHE_KEY)}
        />
      </div>
      {toast.node}
    </main>
  )
}
