'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  BadgeCheck,
  Bell,
  BookUser,
  CalendarCheck,
  Palette,
  Receipt,
  Sunrise,
  TriangleAlert,
  Truck,
  Users,
  Wallet,
} from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMSwitch } from '@/components/boss/BossMSwitch'
import { ListGroup, ListRow, SectionTitle } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { useNativeIos } from '@/hooks/use-native-ios'
import { bossFetch } from '@/lib/boss-api'
import {
  onNativeNotifications,
  requestBossNotificationsEnabled,
  setBossNotificationsEnabled,
} from '@/lib/boss-bridge'
import { fetchReservationModuleStatus, RESERVATION_STATUS_CACHE_KEY } from '@/lib/boss-rezervasyon'

const LEDGER_ROWS = [
  ['daily_brief', 'Sabah özeti', 'Her sabah bir önceki günün satış özeti', Sunrise],
  ['anomaly', 'Olağan dışı durum', 'Alışılmadık iptal ve indirim, çıkış yapmayan personel', TriangleAlert],
  ['expense', 'Gider', 'Yeni gider kaydı girildiğinde', Receipt],
  ['cash_book', 'Kasa defteri', 'Kasaya para girişi ve çıkışı', Wallet],
  ['customer', 'Müşteri', 'Müşteri hesabı hareketleri', BookUser],
  ['supplier', 'Tedarikçi', 'Tedarikçi ödemeleri ve alımlar', Truck],
  ['personnel', 'Personel', 'Avans, maaş ve personel işlemleri', Users],
  ['reservation', 'Rezervasyon talebi', 'Onayınızı bekleyen yeni rezervasyon geldiğinde', CalendarCheck],
] as const

const RESERVATION_OFF = { active: false, pendingCount: 0 }

export default function BossMSistemPage() {
  const ios = useNativeIos()

  type LedgerCats = {
    daily_brief: boolean
    anomaly: boolean
    expense: boolean
    cash_book: boolean
    customer: boolean
    supplier: boolean
    personnel: boolean
    reservation: boolean
  }

  const [notificationsEnabled, setNotificationsEnabled] = useState(false)
  const [notificationsBusy, setNotificationsBusy] = useState(false)
  const [ledgerCats, setLedgerCats] = useState<LedgerCats>({
    daily_brief: true,
    anomaly: true,
    expense: true,
    cash_book: true,
    customer: true,
    supplier: true,
    personnel: true,
    reservation: true,
  })
  // Rezervasyon satırı yalnız modül bu işletmede açıksa görünür.
  const { data: reservation } = useBossLoad(fetchReservationModuleStatus, RESERVATION_OFF, {
    cacheKey: RESERVATION_STATUS_CACHE_KEY,
    ttlMs: 60_000,
  })
  const [prefsMode, setPrefsMode] = useState<'off' | 'silent' | 'open'>('open')
  const [allCategories, setAllCategories] = useState<Record<string, boolean>>({})

  const loadPrefs = useCallback(async () => {
    const res = await bossFetch<{ enabled?: boolean }>('/api/boss/devices/notification-prefs')
    if (res.ok && res.data && typeof res.data === 'object') {
      setNotificationsEnabled(Boolean((res.data as { enabled?: boolean }).enabled))
    }
    const prefs = await bossFetch<{
      mode?: string
      categories?: Record<string, boolean>
    }>('/api/boss/notifications/prefs')
    if (prefs.ok && prefs.data) {
      const mode = prefs.data.mode
      if (mode === 'off' || mode === 'silent' || mode === 'open') setPrefsMode(mode)
      const c = prefs.data.categories ?? {}
      setAllCategories(c)
      setLedgerCats({
        daily_brief: c.daily_brief !== false,
        anomaly: c.anomaly !== false,
        expense: c.expense !== false,
        cash_book: c.cash_book !== false,
        customer: c.customer !== false,
        supplier: c.supplier !== false,
        personnel: c.personnel !== false,
        reservation: c.reservation !== false,
      })
    }
  }, [])

  useEffect(() => {
    void loadPrefs()
    requestBossNotificationsEnabled()
    return onNativeNotifications((enabled) => {
      setNotificationsEnabled(enabled)
    })
  }, [loadPrefs])

  const onToggleNotifications = async (next: boolean) => {
    if (notificationsBusy) return
    setNotificationsBusy(true)
    setNotificationsEnabled(next)
    try {
      const res = await bossFetch<{ enabled?: boolean }>('/api/boss/devices/notification-prefs', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      })
      if (!res.ok) {
        setNotificationsEnabled(!next)
        return
      }
      setBossNotificationsEnabled(next)
    } catch {
      setNotificationsEnabled(!next)
    } finally {
      setNotificationsBusy(false)
    }
  }

  const onToggleLedgerCat = async (key: keyof LedgerCats, next: boolean) => {
    if (notificationsBusy) return
    const prev = ledgerCats
    const nextLedger = { ...prev, [key]: next }
    setLedgerCats(nextLedger)
    setNotificationsBusy(true)
    try {
      const mode = notificationsEnabled ? (prefsMode === 'off' ? 'open' : prefsMode) : 'off'
      const categories = { ...allCategories, ...nextLedger }
      const res = await bossFetch('/api/boss/notifications/prefs', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, categories }),
      })
      if (!res.ok) {
        setLedgerCats(prev)
      } else {
        setAllCategories(categories)
      }
    } catch {
      setLedgerCats(prev)
    } finally {
      setNotificationsBusy(false)
    }
  }

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader title="Uygulama ayarları" showBack />

      <ListGroup className="mx-4">
        <ListRow
          icon={Bell}
          title="Bildirimler"
          subtitle={notificationsEnabled ? 'Bu telefona bildirim gelir' : 'Bu telefona bildirim gelmez'}
          value={
            <BossMSwitch
              checked={notificationsEnabled}
              onChange={(v) => void onToggleNotifications(v)}
              aria-label="Bildirimler"
              className={notificationsBusy ? 'opacity-60' : undefined}
            />
          }
        />
      </ListGroup>

      {notificationsEnabled ? (
        <section>
          <SectionTitle>Hangi durumlarda haber verilsin</SectionTitle>
          <ListGroup className="mx-4">
            {LEDGER_ROWS.filter(([key]) => key !== 'reservation' || reservation.active).map(([key, label, hint, icon]) => (
              <ListRow
                key={key}
                icon={icon}
                iconTone="neutral"
                title={label}
                subtitle={hint}
                value={
                  <BossMSwitch
                    checked={ledgerCats[key]}
                    onChange={(v) => void onToggleLedgerCat(key, v)}
                    aria-label={label}
                    className={notificationsBusy ? 'opacity-60' : undefined}
                  />
                }
              />
            ))}
          </ListGroup>
        </section>
      ) : null}

      <section>
        <SectionTitle>Diğer</SectionTitle>
        <ListGroup className="mx-4">
          <ListRow icon={Palette} title="Görünüm" subtitle="Yazı boyutu ve vurgu rengi" href="/boss-m/sistem/tema" />
          {ios ? null : (
            <ListRow
              icon={BadgeCheck}
              iconTone="good"
              title="Lisanslar"
              subtitle="Modül ve lisans durumu"
              href="/boss-m/lisanslar"
            />
          )}
        </ListGroup>
      </section>
    </main>
  )
}
