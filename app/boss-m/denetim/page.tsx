'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Ban,
  Banknote,
  CalendarCheck,
  CheckCheck,
  CreditCard,
  FileText,
  Gift,
  Percent,
  Receipt,
  SearchX,
  Sunrise,
  Trash2,
  TriangleAlert,
  Truck,
  User,
  Users,
  UtensilsCrossed,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMSkeletonList } from '@/components/boss/BossMSkeleton'
import { DayStepper } from '@/components/boss/ana/ozet'
import { Card, ChipRow, IconButton, ListGroup, ListRow, Pill, UpdatedAt, type BossTone } from '@/components/boss/ui'
import type { AlertFilter, AuditAlert } from '@/lib/boss-mock'
import { loadDenetimDashboard } from '@/lib/boss-p0-data'
import {
  DENETIM_FILTERS,
  mapNotificationToAuditAlert,
  type BossNotificationApiRow,
} from '@/lib/boss-notifications'
import { bossFetch } from '@/lib/boss-api'
import { invalidateBossCache } from '@/lib/boss-page-cache'
import { useBossLoad } from '@/hooks/use-boss-load'
import { useBossSelectedDay } from '@/hooks/use-boss-selected-day'

const CATEGORY_ICON: Partial<Record<AlertFilter, LucideIcon>> = {
  İptal: Ban,
  Zayi: Trash2,
  İkram: Gift,
  Masa: UtensilsCrossed,
  Ödeme: CreditCard,
  'Z Rapor': FileText,
  İndirim: Percent,
  Gider: Receipt,
  Kasa: Wallet,
  Müşteri: User,
  Tedarikçi: Truck,
  Personel: Users,
  Rezervasyon: CalendarCheck,
  'Sabah özeti': Sunrise,
  Uyarı: TriangleAlert,
  Silme: Trash2,
}

function toneOfAlert(a: AuditAlert): BossTone {
  if (a.category === 'Sabah özeti') return 'primary'
  return a.severity === 'kritik' ? 'bad' : 'warn'
}

/** Boş / tire değerleri satırda göstermeyelim. */
function clean(v: string | undefined | null): string {
  const s = (v ?? '').trim()
  return s === '-' || s === '—' ? '' : s
}

export default function BossMDenetimPage() {
  const { day, isToday, chipLabel } = useBossSelectedDay()
  const [activeFilter, setActiveFilter] = useState<AlertFilter>('Tümü')
  const [openId, setOpenId] = useState<string | null>(null)
  const router = useRouter()
  const load = useCallback(() => loadDenetimDashboard(day), [day])
  const { data, setData, loading, reloadSoft, updatedAt, refreshing } = useBossLoad(
    load,
    { alerts: [], nextCursor: null, source: 'mock' },
    { cacheKey: `page:denetim:${day}`, ttlMs: 20_000 },
  )
  const alerts = data.alerts
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    setActiveFilter('Tümü')
  }, [day])

  // Sayfa öne gelince bayat veriyi arka planda yenile (poll yok — yalnızca görünürlük olayı)
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void reloadSoft()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [reloadSoft])

  async function loadMore() {
    const cursor = data.nextCursor
    if (!cursor || loadingMore) return
    setLoadingMore(true)
    try {
      const res = await bossFetch<{
        items?: BossNotificationApiRow[]
        nextCursor?: string | null
      }>('/api/boss/notifications', { query: { limit: '50', cursor, day } })
      if (!res.ok) return
      const items = Array.isArray(res.data?.items) ? res.data!.items! : []
      const mapped = items.map((raw, i) => mapNotificationToAuditAlert(raw, alerts.length + i))
      setData({
        ...data,
        alerts: [...alerts, ...mapped],
        nextCursor: typeof res.data?.nextCursor === 'string' ? res.data.nextCursor : null,
      })
    } finally {
      setLoadingMore(false)
    }
  }

  async function markAllRead() {
    const unread = alerts.filter((a) => a.unread)
    if (!unread.length) return
    await bossFetch('/api/boss/notifications/read-all', { method: 'POST' })
    // Ana sayfa (api:boss-notifications:8) ve denetim (…:50) bildirim cache'leri
    invalidateBossCache('api:boss-notifications:')
    invalidateBossCache('page:denetim')
    setData({
      ...data,
      alerts: alerts.map((a) => ({ ...a, unread: false })),
    })
  }

  async function markOneRead(id: string) {
    const row = alerts.find((a) => a.id === id)
    if (!row?.unread) return
    await bossFetch(`/api/boss/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' })
    // Ana sayfa (api:boss-notifications:8) ve denetim (…:50) bildirim cache'leri
    invalidateBossCache('api:boss-notifications:')
    invalidateBossCache('page:denetim')
    setData({
      ...data,
      alerts: alerts.map((a) => (a.id === id ? { ...a, unread: false } : a)),
    })
  }

  const chipOptions = useMemo(() => {
    const counts = new Map<AlertFilter, number>()
    for (const alert of alerts) counts.set(alert.category, (counts.get(alert.category) ?? 0) + 1)
    // Kaydı olmayan türler çubuğu kalabalıklaştırmasın; seçili olan hep kalır.
    return DENETIM_FILTERS.filter((f) => f === 'Tümü' || f === activeFilter || (counts.get(f) ?? 0) > 0).map((f) => ({
      id: f,
      label: f,
      count: f === 'Tümü' ? alerts.length : (counts.get(f) ?? 0),
    }))
  }, [alerts, activeFilter])

  const unreadCount = alerts.filter((a) => a.unread).length
  const kritikCount = alerts.filter((a) => a.severity === 'kritik').length
  // Sabah özeti bilgilendirmedir; uyarı sayısına katılmaz.
  const uyariCount = alerts.filter((a) => a.severity !== 'kritik' && a.category !== 'Sabah özeti').length
  const filtered = activeFilter === 'Tümü' ? alerts : alerts.filter((a) => a.category === activeFilter)
  const open = openId ? (alerts.find((a) => a.id === openId) ?? null) : null

  const header = (
    <>
      <BossMPageHeader
        title="Hareketler"
        trailing={
          unreadCount > 0 ? (
            <IconButton icon={CheckCheck} label="Tümünü okundu say" onClick={() => void markAllRead()} badge={unreadCount} />
          ) : null
        }
      />
      <div className="flex items-center justify-between gap-3 px-4">
        <DayStepper />
        <UpdatedAt at={updatedAt} refreshing={refreshing} />
      </div>
    </>
  )

  if (loading) {
    return (
      <main className="flex flex-col gap-3.5 pb-8">
        {header}
        <BossMSkeletonList rows={6} />
      </main>
    )
  }

  return (
    <main className="flex flex-col gap-3.5 pb-8">
      {header}

      {alerts.length > 0 ? (
        <div className="grid grid-cols-3 gap-3 px-4">
          <Card className="!p-3.5">
            <p className="text-[0.76rem] text-muted-foreground">Toplam</p>
            <p className="mt-0.5 text-[1.45rem] font-bold leading-tight tabular-nums text-foreground">{alerts.length}</p>
          </Card>
          <Card className="!p-3.5">
            <p className="text-[0.76rem] text-muted-foreground">Önemli</p>
            <p
              className={`mt-0.5 text-[1.45rem] font-bold leading-tight tabular-nums ${kritikCount ? 'text-danger' : 'text-foreground'}`}
            >
              {kritikCount}
            </p>
          </Card>
          <Card className="!p-3.5">
            <p className="text-[0.76rem] text-muted-foreground">Uyarı</p>
            <p
              className={`mt-0.5 text-[1.45rem] font-bold leading-tight tabular-nums ${uyariCount ? 'text-warning' : 'text-foreground'}`}
            >
              {uyariCount}
            </p>
          </Card>
        </div>
      ) : null}

      {alerts.length > 0 ? <ChipRow options={chipOptions} value={activeFilter} onChange={setActiveFilter} /> : null}

      {filtered.length === 0 ? (
        <BossMEmptyState
          icon={SearchX}
          title={
            alerts.length === 0
              ? isToday
                ? 'Bugün dikkat isteyen hareket yok'
                : `${chipLabel} için kayıt yok`
              : 'Bu türde kayıt yok'
          }
          description={
            alerts.length === 0
              ? isToday
                ? 'İptal, zayi, ikram, gider, kasa ve cari işlemleri olduğu anda burada görünür.'
                : 'Bu günde iptal, zayi, gider veya kasa hareketi yok.'
              : 'Başka bir tür seçin.'
          }
        />
      ) : (
        <div className="flex flex-col gap-3 px-4">
          <ListGroup>
            {filtered.map((alert) => {
              const who = clean(alert.who)
              const target = clean(alert.target)
              const amount = clean(alert.amount)
              return (
                <ListRow
                  key={alert.id}
                  icon={CATEGORY_ICON[alert.category] ?? Banknote}
                  iconTone={toneOfAlert(alert)}
                  title={
                    <span className="flex items-center gap-1.5">
                      <span className="truncate">{alert.title}</span>
                      {alert.unread ? <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Okunmadı" /> : null}
                    </span>
                  }
                  subtitle={[alert.time, who, target && who && target.startsWith(who) ? null : target]
                    .filter(Boolean)
                    .join(' · ')}
                  value={amount || undefined}
                  valueTone={toneOfAlert(alert)}
                  onClick={() => {
                    if (alert.href) router.push(alert.href)
                    else setOpenId(alert.id)
                    void markOneRead(alert.id)
                  }}
                />
              )
            })}
          </ListGroup>

          {data.nextCursor ? (
            <button
              type="button"
              onClick={() => void loadMore()}
              disabled={loadingMore}
              className="boss-press min-h-[3rem] rounded-2xl bg-card text-[0.9rem] font-semibold text-primary disabled:opacity-60"
            >
              {loadingMore ? 'Yükleniyor…' : 'Daha fazla göster'}
            </button>
          ) : null}
        </div>
      )}

      <BossMBottomSheet
        open={open != null}
        title={open?.title ?? ''}
        subtitle={open ? `${chipLabel} · ${open.time}` : undefined}
        onClose={() => setOpenId(null)}
        compact
      >
        {open ? (
          <div className="flex flex-col gap-3 pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={toneOfAlert(open)}>{open.severity === 'kritik' ? 'Önemli' : 'Uyarı'}</Pill>
              <Pill>{open.category}</Pill>
            </div>
            {clean(open.amount) ? (
              <Card>
                <p className="text-[0.8rem] text-muted-foreground">Tutar</p>
                <p
                  className={`mt-0.5 text-right text-[1.9rem] font-bold leading-tight tabular-nums ${open.severity === 'kritik' ? 'text-danger' : 'text-foreground'}`}
                >
                  {open.amount}
                </p>
              </Card>
            ) : null}
            {clean(open.summary) ? (
              <Card>
                <p className="text-[0.92rem] leading-relaxed text-foreground">{open.summary}</p>
              </Card>
            ) : null}
            <ListGroup>
              {clean(open.who) ? <ListRow icon={User} iconTone="neutral" title="Yapan" value={open.who} /> : null}
              {clean(open.target) ? (
                <ListRow icon={UtensilsCrossed} iconTone="neutral" title="Nerede" value={open.target} />
              ) : null}
              <ListRow icon={FileText} iconTone="neutral" title="Saat" value={open.time} />
            </ListGroup>
          </div>
        ) : null}
      </BossMBottomSheet>
    </main>
  )
}
