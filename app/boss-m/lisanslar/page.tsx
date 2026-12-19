'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { BadgeCheck, CircleSlash, TriangleAlert, type LucideIcon } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, Card, Pill, SectionTitle, TONE_SOFT, TONE_TEXT, type BossTone } from '@/components/boss/ui'
import type { LisansStatus, Lisans } from '@/lib/boss-mock'
import { useBossLoad } from '@/hooks/use-boss-load'
import { useNativeIos } from '@/hooks/use-native-ios'
import { loadLisanslarPage } from '@/lib/boss-page-data'
import { cn } from '@/lib/utils'

const STATUS: Record<LisansStatus, { label: string; icon: LucideIcon; tone: BossTone }> = {
  aktif: { label: 'Açık', icon: BadgeCheck, tone: 'good' },
  yaklasıyor: { label: 'Süresi doluyor', icon: TriangleAlert, tone: 'warn' },
  yok: { label: 'Kapalı', icon: CircleSlash, tone: 'neutral' },
}

function LisansCard({ lisans }: { lisans: Lisans }) {
  const cfg = STATUS[lisans.status]
  const Icon = cfg.icon
  const note =
    lisans.status === 'yaklasıyor'
      ? 'Lisans yakında sona eriyor. Yenilemek için Restroid destek ekibini arayın.'
      : lisans.status === 'yok'
        ? 'Bu modül açık değil. Açtırmak için Restroid ile iletişime geçin.'
        : null

  return (
    <Card>
      <div className="flex items-start gap-3.5">
        <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-[0.8rem]', TONE_SOFT[cfg.tone])}>
          <Icon size={21} strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 text-[0.98rem] font-semibold leading-snug text-foreground">{lisans.name}</p>
            <Pill tone={cfg.tone} className="mt-0.5 shrink-0">
              {cfg.label}
            </Pill>
          </div>
          {lisans.description ? (
            <p className="mt-0.5 text-[0.8rem] leading-snug text-muted-foreground">{lisans.description}</p>
          ) : null}
          {lisans.status !== 'yok' ? (
            <p className="mt-2 text-[0.8rem] text-ink-soft">
              {lisans.expiresAt ? (
                <>
                  Bitiş: <span className="font-semibold text-foreground">{lisans.expiresAt}</span>
                </>
              ) : (
                'Bitiş tarihi yok'
              )}
              {lisans.daysLeft !== null ? (
                <span className={cn('font-semibold', TONE_TEXT[cfg.tone])}> · {lisans.daysLeft} gün kaldı</span>
              ) : null}
            </p>
          ) : null}
        </div>
      </div>
      {note ? (
        <p
          className={cn(
            'mt-3 rounded-[0.7rem] px-3 py-2 text-[0.78rem] leading-snug',
            lisans.status === 'yaklasıyor' ? TONE_SOFT.warn : 'bg-surface-2 text-ink-soft',
          )}
        >
          {note}
        </p>
      ) : null}
    </Card>
  )
}

export default function BossMListanslarPage() {
  const { data, loading } = useBossLoad(loadLisanslarPage, {
    list: [],
    source: 'mock',
  })
  // App Store (3.1.1 / 3.1.3): iOS uygulamasında lisans durumu / yenileme bilgisi gösterilmez.
  const ios = useNativeIos()
  const router = useRouter()
  useEffect(() => {
    if (ios) router.replace('/boss-m/ana')
  }, [ios, router])
  if (ios) return null

  const expiring = data.list.filter((l) => l.status === 'yaklasıyor')
  const active = data.list.filter((l) => l.status === 'aktif')
  const missing = data.list.filter((l) => l.status === 'yok')
  const groups = [
    { title: 'Süresi dolmak üzere', list: expiring },
    { title: 'Açık modüller', list: active },
    { title: 'Kapalı modüller', list: missing },
  ].filter((g) => g.list.length > 0)

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader
        title="Lisanslar"
        subtitle={data.list.length ? `${active.length + expiring.length} açık · ${missing.length} kapalı` : undefined}
        showBack
      />

      {loading ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(4)].map((_, i) => (
            <Bone key={i} className="h-[6rem] rounded-2xl" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <BossMEmptyState icon={CircleSlash} title="Lisans bilgisi alınamadı" description="Kayıt bulunamadı." />
      ) : (
        groups.map((g) => (
          <section key={g.title}>
            <SectionTitle>{g.title}</SectionTitle>
            <div className="mx-4 flex flex-col gap-2.5">
              {g.list.map((l) => (
                <LisansCard key={l.id} lisans={l} />
              ))}
            </div>
          </section>
        ))
      )}
    </main>
  )
}
