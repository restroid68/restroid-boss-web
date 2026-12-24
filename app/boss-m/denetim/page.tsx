'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Archive,
  Ban,
  Banknote,
  CalendarCheck,
  CheckCheck,
  CreditCard,
  FileText,
  Gift,
  Percent,
  Receipt,
  Search,
  SearchX,
  Sunrise,
  Trash2,
  TriangleAlert,
  Truck,
  User,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMSkeletonList } from '@/components/boss/BossMSkeleton'
import { TanimButton } from '@/components/boss/BossMTanimParts'
import { DayStepper } from '@/components/boss/ana/ozet'
import { Card, ChipRow, IconButton, ListGroup, ListRow, Pill, Segmented, UpdatedAt, type BossTone } from '@/components/boss/ui'
import type { AlertFilter, AuditAlert } from '@/lib/boss-mock'
import { loadDenetimDashboard } from '@/lib/boss-p0-data'
import {
  DENETIM_FILTERS,
  mapNotificationToAuditAlert,
  type BossNotificationApiRow,
} from '@/lib/boss-notifications'
import { bossFetch } from '@/lib/boss-api'
import { invalidateBossCache } from '@/lib/boss-page-cache'
import { foldSearch } from '@/lib/boss-reports'
import { useBossLoad } from '@/hooks/use-boss-load'
import { useBossSelectedDay } from '@/hooks/use-boss-selected-day'
import { DenetimLossSummary } from './loss-summary'

type DenetimMode = 'gun' | 'hafta'

const MODE_OPTIONS: Array<{ id: DenetimMode; label: string }> = [
  { id: 'gun', label: 'Günlük' },
  { id: 'hafta', label: 'Son 7 gün' },
]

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
  const [mode, setMode] = useState<DenetimMode>('gun')
  const [query, setQuery] = useState('')
  const [person, setPerson] = useState('')
  const [archiveMode, setArchiveMode] = useState(false)
  const [archivingId, setArchivingId] = useState<string | null>(null)
  const [archiveError, setArchiveError] = useState<string | null>(null)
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
    setQuery('')
    setPerson('')
    setArchiveMode(false)
    setArchiveError(null)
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

  /** Kaydı kullanıcının listesinden kaldırır (sunucuda arşivlenir, okunmuş sayılır). */
  async function archiveOne(id: string) {
    if (archivingId) return
    const before = data
    setArchiveError(null)
    setArchivingId(id)
    if (openId === id) setOpenId(null)
    setData({ ...data, alerts: alerts.filter((a) => a.id !== id) })
    const res = await bossFetch(`/api/boss/notifications/${encodeURIComponent(id)}/archive`, { method: 'POST' })
    setArchivingId(null)
    if (!res.ok) {
      // Arşivlenemedi: satır geri gelir ve neden yazılır.
      setData(before)
      setArchiveError(
        res.status === 0
          ? 'Bağlantı kurulamadı; kayıt arşivlenemedi. Tekrar deneyin.'
          : res.error || 'Kayıt arşivlenemedi. Tekrar deneyin.',
      )
      return
    }
    invalidateBossCache('api:boss-notifications:')
    invalidateBossCache('page:denetim')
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
  const personOptions = useMemo(() => {
    const counts = new Map<string, number>()
    for (const alert of alerts) {
      const who = clean(alert.who)
      if (who) counts.set(who, (counts.get(who) ?? 0) + 1)
    }
    const names = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'tr'))
    return [{ id: '', label: 'Herkes' }, ...names.map(([name, count]) => ({ id: name, label: name, count }))]
  }, [alerts])
  // Seçili kişi listeden düştüyse (arşiv, yenileme) süzgeç boşa düşer.
  const activePerson = person && personOptions.some((o) => o.id === person) ? person : ''
  const needle = foldSearch(query)
  const filtered = alerts.filter((a) => {
    if (activeFilter !== 'Tümü' && a.category !== activeFilter) return false
    if (activePerson && clean(a.who) !== activePerson) return false
    if (!needle) return true
    return foldSearch([a.title, a.who, a.target, a.summary ?? ''].join(' ')).includes(needle)
  })
  const narrowed = activeFilter !== 'Tümü' || Boolean(activePerson) || Boolean(needle)
  const open = openId ? (alerts.find((a) => a.id === openId) ?? null) : null

  const header = (
    <>
      <BossMPageHeader
        title="Hareketler"
        trailing={
          mode === 'gun' && alerts.length > 0 ? (
            <>
              <IconButton
                icon={archiveMode ? X : Archive}
                label={archiveMode ? 'Arşivlemeyi bitir' : 'Kayıt arşivle'}
                onClick={() => setArchiveMode((v) => !v)}
              />
              {unreadCount > 0 ? (
                <IconButton icon={CheckCheck} label="Tümünü okundu say" onClick={() => void markAllRead()} badge={unreadCount} />
              ) : null}
            </>
          ) : null
        }
      />
      <Segmented options={MODE_OPTIONS} value={mode} onChange={setMode} className="mx-4" />
      {mode === 'gun' ? (
        <div className="flex items-center justify-between gap-3 px-4">
          <DayStepper />
          <UpdatedAt at={updatedAt} refreshing={refreshing} />
        </div>
      ) : null}
    </>
  )

  if (mode === 'hafta') {
    return (
      <main className="flex flex-col gap-3.5 pb-8">
        {header}
        <DenetimLossSummary />
      </main>
    )
  }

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

      {alerts.length > 0 ? (
        <div className="mx-4 flex h-12 items-center gap-2.5 rounded-xl bg-surface-2 px-3.5">
          <Search size={18} className="shrink-0 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Başlık, kişi ya da yer ara"
            enterKeyHint="search"
            aria-label="Hareketlerde ara"
            className="min-w-0 flex-1 bg-transparent text-[0.92rem] text-foreground outline-none placeholder:text-muted-foreground"
          />
          {query ? (
            <button
              type="button"
              aria-label="Aramayı temizle"
              onClick={() => setQuery('')}
              className="flex h-8 !min-h-8 w-8 !min-w-0 shrink-0 items-center justify-center rounded-full text-muted-foreground active:bg-surface-3"
            >
              <X size={16} />
            </button>
          ) : null}
        </div>
      ) : null}

      {alerts.length > 0 ? <ChipRow options={chipOptions} value={activeFilter} onChange={setActiveFilter} /> : null}

      {personOptions.length > 2 ? <ChipRow options={personOptions} value={activePerson} onChange={setPerson} /> : null}

      {archiveMode && alerts.length > 0 ? (
        <div className="mx-4 flex items-center gap-3 rounded-2xl bg-primary/10 px-3.5 py-3 text-[0.84rem] text-primary" role="status">
          <Archive size={17} className="shrink-0" />
          <p className="min-w-0 flex-1 leading-snug">Arşivlemek istediğiniz satıra dokunun. Arşivlenen kayıt listeden kalkar.</p>
          <button type="button" onClick={() => setArchiveMode(false)} className="shrink-0 font-semibold">
            Bitti
          </button>
        </div>
      ) : null}

      {archiveError ? (
        <p className="mx-4 rounded-xl bg-danger/10 px-3.5 py-2.5 text-[0.84rem] text-danger" role="alert">
          {archiveError}
        </p>
      ) : null}

      {filtered.length === 0 ? (
        <BossMEmptyState
          icon={SearchX}
          title={
            alerts.length === 0
              ? isToday
                ? 'Bugün dikkat isteyen hareket yok'
                : `${chipLabel} için kayıt yok`
              : needle || activePerson
                ? 'Aramaya uyan kayıt yok'
                : 'Bu türde kayıt yok'
          }
          description={
            alerts.length === 0
              ? isToday
                ? 'İptal, zayi, ikram, gider, kasa ve cari işlemleri olduğu anda burada görünür.'
                : 'Bu günde iptal, zayi, gider veya kasa hareketi yok.'
              : needle || activePerson
                ? data.nextCursor
                  ? 'Yalnız yüklenen kayıtlarda arandı. Süzgeci temizleyip daha fazla kayıt yükleyebilirsiniz.'
                  : 'Aramayı ya da kişi süzgecini değiştirin.'
                : 'Başka bir tür seçin.'
          }
          action={
            alerts.length > 0 && narrowed ? (
              <TanimButton
                tone="ghost"
                className="px-5"
                onClick={() => {
                  setActiveFilter('Tümü')
                  setQuery('')
                  setPerson('')
                }}
              >
                Süzgeçleri temizle
              </TanimButton>
            ) : undefined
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
                  value={archiveMode ? 'Arşivle' : amount || undefined}
                  valueTone={archiveMode ? 'primary' : toneOfAlert(alert)}
                  chevron={archiveMode ? false : undefined}
                  onClick={() => {
                    if (archiveMode) {
                      void archiveOne(alert.id)
                      return
                    }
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
        footer={
          open ? (
            <TanimButton tone="ghost" busy={archivingId != null} onClick={() => void archiveOne(open.id)}>
              <span className="inline-flex items-center gap-2">
                <Archive size={17} /> Arşivle
              </span>
            </TanimButton>
          ) : undefined
        }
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
