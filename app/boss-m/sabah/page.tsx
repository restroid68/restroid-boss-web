'use client'

import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { MorningBriefView } from '@/components/boss/sabah/MorningBriefView'

/** En son sabah özeti. */
export default function BossMSabahPage() {
  return (
    <main className="flex flex-col gap-3.5 pb-8">
      <BossMPageHeader title="Sabah özeti" showBack />
      <MorningBriefView />
    </main>
  )
}
