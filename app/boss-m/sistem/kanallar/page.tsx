'use client'

import { useEffect, useState } from 'react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMSwitch } from '@/components/boss/BossMSwitch'
import { Bone, ListGroup, ListRow } from '@/components/boss/ui'
import { Waypoints } from 'lucide-react'
import type { ServiceChannel } from '@/lib/boss-mock'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadKanallarPage, patchServiceChannelEnabled } from '@/lib/boss-page-data'

function channelDisplayLabel(channel: ServiceChannel): string {
  if (channel.id === 'dinein' || channel.id === 'dine_in' || /^dine[\s_-]*in$/i.test(channel.label)) {
    return 'Masa'
  }
  return channel.label
}

export default function BossMKanallarPage() {
  const { data, loading } = useBossLoad(
    loadKanallarPage,
    { channels: [], source: 'mock' },
    { cacheKey: 'page:kanallar:v3', persist: true },
  )
  const [channels, setChannels] = useState<ServiceChannel[]>([])
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    setChannels(data.channels)
  }, [data.channels])

  function handleToggle(id: string, value: boolean) {
    setChannels((prev) => prev.map((c) => (c.id === id ? { ...c, enabled: value } : c)))
    setSaveError(null)
    void patchServiceChannelEnabled(id, value).then((ok) => {
      if (ok) return
      // Kaydedilemedi: düğme eski hâline döner.
      setChannels((prev) => prev.map((c) => (c.id === id ? { ...c, enabled: !value } : c)))
      setSaveError('Kanal durumu kaydedilemedi. Tekrar deneyin.')
    })
  }

  const activeCount = channels.filter((c) => c.enabled).length

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader
        title="Servis kanalları"
        subtitle={channels.length ? `${activeCount} açık · ${channels.length - activeCount} kapalı` : undefined}
        showBack
      />

      {saveError ? (
        <p role="alert" className="mx-4 rounded-xl bg-danger/10 px-3.5 py-2.5 text-[0.82rem] font-medium text-danger">
          {saveError}
        </p>
      ) : null}

      {loading && channels.length === 0 ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(4)].map((_, i) => (
            <Bone key={i} className="h-[3.6rem] rounded-2xl" />
          ))}
        </div>
      ) : channels.length === 0 ? (
        <BossMEmptyState icon={Waypoints} title="Kanal yok" description="Tanımlı servis kanalı bulunamadı." />
      ) : (
        <>
          <ListGroup className="mx-4">
            {channels.map((ch) => {
              const label = channelDisplayLabel(ch)
              return (
                <ListRow
                  key={ch.id}
                  title={<span className={ch.enabled ? undefined : 'text-muted-foreground'}>{label}</span>}
                  subtitle={ch.description || undefined}
                  value={
                    <BossMSwitch checked={ch.enabled} onChange={(v) => handleToggle(ch.id, v)} aria-label={label} />
                  }
                />
              )
            })}
          </ListGroup>
          <p className="px-5 text-[0.76rem] leading-relaxed text-muted-foreground">
            Değişiklik hemen geçerli olur ve bütün cihazlara iletilir. Açık siparişler etkilenmez.
          </p>
        </>
      )}
    </main>
  )
}
