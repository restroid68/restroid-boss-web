'use client'

import { use } from 'react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { MorningBriefView } from '@/components/boss/sabah/MorningBriefView'
import { isBossYmd } from '@/lib/boss-wall-clock'

/** Belirli bir günün sabah özeti — «Sabah özeti» bildirimine dokununca açılır. */
export default function BossMSabahGunPage({ params }: { params: Promise<{ day: string }> }) {
  const { day } = use(params)
  const ymd = decodeURIComponent(day)
  return (
    <main className="flex flex-col gap-3.5 pb-8">
      <BossMPageHeader title="Sabah özeti" showBack />
      <MorningBriefView key={ymd} day={isBossYmd(ymd) ? ymd : undefined} />
    </main>
  )
}
