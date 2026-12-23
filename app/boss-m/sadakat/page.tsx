'use client'

import { useCallback, useState } from 'react'
import { Gift, History, Settings2, Sparkles, Users } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMSwitch } from '@/components/boss/BossMSwitch'
import { TanimError, useTanimToast } from '@/components/boss/BossMTanimParts'
import { Bone, Card, ListGroup, ListRow, SectionTitle } from '@/components/boss/ui'
import { liraTR } from '@/lib/boss-money'
import { formatBossDateTime } from '@/lib/boss-wall-clock'
import {
  fetchLoyaltyOverview,
  fetchLoyaltySettings,
  formatPoints,
  loyaltyEntryLabel,
  saveLoyaltySettings,
} from '@/lib/boss-sadakat'
import { useTanimLoad } from '@/lib/boss-tanimlar'
import { cn } from '@/lib/utils'

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="!p-3.5">
      <p className="text-[0.76rem] text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-[1.35rem] font-bold leading-tight tabular-nums text-foreground">{value}</p>
      {hint ? <p className="mt-0.5 text-[0.7rem] text-muted-foreground">{hint}</p> : null}
    </Card>
  )
}

export default function BossMSadakatPage() {
  const overview = useTanimLoad(fetchLoyaltyOverview)
  const cfg = useTanimLoad(fetchLoyaltySettings)
  const [busy, setBusy] = useState(false)
  const [actionErr, setActionErr] = useState<string | null>(null)
  const toast = useTanimToast()

  const settings = cfg.data?.settings
  const locked = cfg.data?.locked ?? null
  const stamps = settings?.programType === 'stamps'
  const unit = stamps ? 'Damga' : settings?.pointsName || 'Puan'
  const s = overview.data

  const toggle = useCallback(
    async (next: boolean) => {
      if (!cfg.data || busy) return
      setBusy(true)
      setActionErr(null)
      const res = await saveLoyaltySettings({ ...cfg.data.settings, enabled: next })
      setBusy(false)
      if (!res.ok) {
        setActionErr(res.error)
        return
      }
      cfg.setData({ ...cfg.data, settings: res.data })
      toast.show(next ? 'Sadakat programı açıldı' : 'Sadakat programı kapatıldı')
    },
    [cfg, busy, toast],
  )

  const loadError = cfg.error || overview.error

  return (
    <main className="flex flex-col gap-3.5 pb-24">
      <BossMPageHeader title="Sadakat programı" showBack />

      {loadError ? (
        <TanimError
          className="mx-4"
          message={loadError}
          onRetry={() => {
            void cfg.reload()
            void overview.reload()
          }}
        />
      ) : null}
      {actionErr ? <TanimError className="mx-4" message={actionErr} /> : null}

      {cfg.loading && !cfg.data ? (
        <Bone className="mx-4 h-[5.2rem] rounded-2xl" />
      ) : settings ? (
        <Card className="mx-4">
          <div className="flex items-center gap-3">
            <span
              className={cn(
                'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl',
                settings.enabled ? 'bg-success/12 text-success' : 'bg-surface-2 text-muted-foreground',
              )}
            >
              <Gift size={22} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[0.98rem] font-semibold text-foreground">
                {settings.enabled ? 'Program açık' : 'Program kapalı'}
              </p>
              <p className="text-[0.78rem] text-muted-foreground">
                {settings.enabled
                  ? stamps
                    ? `Ziyaret başına ${settings.stamps.stampsPerVisit} damga · ${settings.stamps.rewardStampCount} damgada ödül`
                    : `${liraTR(100)} harcamaya ${formatPoints(settings.earn.pointsPer100Try)} ${settings.pointsName.toLocaleLowerCase('tr-TR')}`
                  : 'Satışlarda puan kazanılmıyor ve harcanmıyor'}
              </p>
            </div>
            {!locked ? (
              <BossMSwitch
                checked={settings.enabled}
                onChange={(v) => void toggle(v)}
                aria-label={settings.enabled ? 'Programı kapat' : 'Programı aç'}
                className={busy ? 'opacity-60' : undefined}
              />
            ) : null}
          </div>
          {locked ? <p className="mt-3 text-[0.78rem] text-muted-foreground">{locked}</p> : null}
        </Card>
      ) : null}

      <SectionTitle>Son 30 gün</SectionTitle>
      {overview.loading && !s ? (
        <div className="mx-4 grid grid-cols-2 gap-2.5">
          {[...Array(4)].map((_, i) => (
            <Bone key={i} className="h-[5.4rem] rounded-2xl" />
          ))}
        </div>
      ) : s ? (
        <div className="mx-4 grid grid-cols-2 gap-2.5">
          <Stat label="Toplam üye" value={formatPoints(s.totalMembers)} hint={`${formatPoints(s.newMembers30d)} yeni üye`} />
          <Stat label="Aktif üye" value={formatPoints(s.activeMembers30d)} hint="Son 30 günde işlem yapan" />
          {stamps ? (
            <Stat label="Verilen damga" value={formatPoints(s.stampsIssued30d)} />
          ) : (
            <>
              <Stat label={`Kazandırılan ${unit.toLocaleLowerCase('tr-TR')}`} value={formatPoints(s.pointsIssued30d)} />
              <Stat label={`Harcanan ${unit.toLocaleLowerCase('tr-TR')}`} value={formatPoints(s.pointsRedeemed30d)} />
            </>
          )}
          {!stamps ? (
            <Stat
              label="Bekleyen bakiye"
              value={formatPoints(s.outstandingPoints)}
              hint={
                settings && settings.redeem.pointValueTry > 0
                  ? `≈ ${liraTR(s.outstandingPoints * settings.redeem.pointValueTry)} değerinde`
                  : undefined
              }
            />
          ) : null}
        </div>
      ) : null}

      <ListGroup className="mx-4">
        <ListRow
          icon={Users}
          iconTone="primary"
          title="Üyeler"
          subtitle="Üye ara, puan ekle / düş, kullandır, üye ekle"
          href="/boss-m/sadakat/uyeler"
        />
        <ListRow
          icon={Settings2}
          iconTone="info"
          title="Program ayarları"
          subtitle="Kazanım oranı, harcama kuralları, bonuslar"
          href="/boss-m/sadakat/ayarlar"
        />
      </ListGroup>

      {s && s.recentActivity.length > 0 ? (
        <>
          <SectionTitle>Son hareketler</SectionTitle>
          <ListGroup className="mx-4">
            {s.recentActivity.slice(0, 10).map((a) => {
              const qty = stamps || (a.points === 0 && a.stamps !== 0) ? a.stamps : a.points
              return (
                <ListRow
                  key={a.id}
                  icon={a.entryType === 'earn' ? Sparkles : History}
                  iconTone={qty >= 0 ? 'good' : 'warn'}
                  title={a.customerName}
                  subtitle={`${loyaltyEntryLabel(a.entryType)} · ${formatBossDateTime(a.occurredAt)}`}
                  value={`${qty > 0 ? '+' : ''}${formatPoints(qty)}`}
                  valueTone={qty >= 0 ? 'good' : 'bad'}
                />
              )
            })}
          </ListGroup>
        </>
      ) : null}

      <p className="mx-5 text-[0.76rem] leading-relaxed text-muted-foreground">
        Kademeler, kampanyalar, bildirim metinleri ve toplu üye aktarımı yönetim panelindeki Sadakat ekranından
        düzenlenir.
      </p>
      {toast.node}
    </main>
  )
}
