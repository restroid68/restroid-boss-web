'use client'

import { useCallback, useEffect, useState } from 'react'
import { BadgeCheck, Bell, BellOff, Fingerprint, Moon, Palette } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMSwitch } from '@/components/boss/BossMSwitch'
import { ChipRow, ListGroup, ListRow, SectionTitle } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { useNativeIos } from '@/hooks/use-native-ios'
import { bossFetch } from '@/lib/boss-api'
import {
  nativeCan,
  onNativeAppLock,
  onNativeNotifications,
  onNativeSession,
  postToNative,
  requestBossNotificationsEnabled,
  setBossNotificationsEnabled,
  type BossAppLockState,
} from '@/lib/boss-bridge'
import { fetchReservationModuleStatus, RESERVATION_STATUS_CACHE_KEY } from '@/lib/boss-rezervasyon'

type Row = readonly [key: string, label: string, hint: string]

/** Bulutta tanımlı bütün bildirim türleri; her biri ayrı açılıp kapanır. */
const GROUPS: ReadonlyArray<{ title: string; rows: readonly Row[] }> = [
  {
    title: 'Özet ve uyarılar',
    rows: [
      ['daily_brief', 'Sabah özeti', 'Her sabah bir önceki günün satış özeti'],
      ['anomaly', 'Olağan dışı durum', 'Sabah özetiyle birlikte gelen uyarılar'],
    ],
  },
  {
    title: 'Satış denetimi',
    rows: [
      ['cancel', 'İptal', 'Adisyondan ürün iptal edildiğinde'],
      ['complimentary', 'İkram', 'Ürün ikram edildiğinde'],
      ['discount', 'İndirim', 'Adisyona indirim yapıldığında'],
      ['waste', 'Zayi', 'Ürün zayi olarak işlendiğinde'],
      ['payment_cancel', 'Ödeme iptali', 'Alınmış bir ödeme geri alındığında'],
      ['payment', 'Ödeme', 'Adisyon ödemesi alındığında'],
    ],
  },
  {
    title: 'Masa işlemleri',
    rows: [
      ['table_move', 'Masa taşıma', 'Adisyon başka masaya taşındığında'],
      ['table_merge', 'Masa birleştirme', 'İki masa birleştirildiğinde'],
      ['table_split', 'Masa ayırma', 'Adisyon bölündüğünde'],
    ],
  },
  {
    title: 'Kasa ve hesaplar',
    rows: [
      ['z_report', 'Gün sonu raporu', 'Gün sonu raporu alındığında'],
      ['expense', 'Gider', 'Yeni gider kaydı girildiğinde'],
      ['cash_book', 'Kasa defteri', 'Kasaya para girişi ve çıkışı'],
      ['customer', 'Müşteri', 'Müşteri hesabı hareketleri'],
      ['supplier', 'Tedarikçi', 'Tedarikçi ödemeleri ve alımlar'],
      ['personnel', 'Personel', 'Avans, maaş ve personel işlemleri'],
    ],
  },
  {
    title: 'Rezervasyon ve masadan sipariş',
    rows: [
      ['reservation', 'Rezervasyon talebi', 'Onayınızı bekleyen yeni rezervasyon geldiğinde'],
      ['qr_device_block', 'Engellenen cihaz', 'Masadan sipariş veren bir cihaz engellendiğinde'],
      ['qr_table_mute', 'Susturulan masa', 'Bir masanın çağrıları susturulduğunda'],
    ],
  },
]

const ANOMALY_ROWS: readonly Row[] = [
  ['cancel', 'Alışılmadık iptal', 'İptaller olağan düzeyin belirgin üstündeyse'],
  ['discount', 'Alışılmadık indirim', 'İndirimler olağan düzeyin belirgin üstündeyse'],
  ['cash_variance', 'Kasa açığı ve fazlası', 'Vardiya kapanışında sayım tutmadıysa'],
  ['sales_drop', 'Satış düşüşü', 'Gün, son haftaların belirgin altında kaldıysa'],
  ['missing_clock_out', 'Çıkış yapmayan personel', 'Gün kapanırken çıkışı girilmeyenler'],
  ['z_missing', 'Gün sonu alınmadı', 'Satış olan gün için rapor alınmadıysa'],
  ['stock_critical', 'Kritik stok', 'En az düzeyin altına inen ve biten malzemeler'],
]

const MIN_AMOUNT_OPTIONS = [
  { id: '0', label: 'Hepsi' },
  { id: '100', label: '100 ve üzeri' },
  { id: '250', label: '250 ve üzeri' },
  { id: '500', label: '500 ve üzeri' },
  { id: '1000', label: '1.000 ve üzeri' },
]

const QUIET_OPTIONS = [
  { id: 'off', label: 'Kapalı', from: null, to: null },
  { id: '23-8', label: '23:00 – 08:00', from: 23 * 60, to: 8 * 60 },
  { id: '0-9', label: '00:00 – 09:00', from: 0, to: 9 * 60 },
  { id: '22-7', label: '22:00 – 07:00', from: 22 * 60, to: 7 * 60 },
] as const

type Rules = {
  minAmount: number
  quietFromMin: number | null
  quietToMin: number | null
  anomalyKinds: Record<string, boolean>
}

type Prefs = {
  mode: 'off' | 'silent' | 'open'
  categories: Record<string, boolean>
  rules: Rules
}

const DEFAULT_PREFS: Prefs = {
  mode: 'open',
  categories: {},
  rules: { minAmount: 0, quietFromMin: null, quietToMin: null, anomalyKinds: {} },
}

const RESERVATION_OFF = { active: false, pendingCount: 0 }

function readPrefs(raw: unknown): Prefs {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const r = (o.rules && typeof o.rules === 'object' ? o.rules : {}) as Record<string, unknown>
  const mode = o.mode === 'off' || o.mode === 'silent' || o.mode === 'open' ? o.mode : 'open'
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  return {
    mode,
    categories: (o.categories && typeof o.categories === 'object' ? o.categories : {}) as Record<string, boolean>,
    rules: {
      minAmount: num(r.minAmount) ?? 0,
      quietFromMin: num(r.quietFromMin),
      quietToMin: num(r.quietToMin),
      anomalyKinds: (r.anomalyKinds && typeof r.anomalyKinds === 'object' ? r.anomalyKinds : {}) as Record<
        string,
        boolean
      >,
    },
  }
}

export default function BossMSistemPage() {
  const ios = useNativeIos()

  const [notificationsEnabled, setNotificationsEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS)
  const [prefsLoaded, setPrefsLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [appLock, setAppLock] = useState<BossAppLockState | null>(null)
  const [canAppLock, setCanAppLock] = useState(false)

  // Rezervasyon satırı yalnız modül bu işletmede açıksa görünür.
  const { data: reservation } = useBossLoad(fetchReservationModuleStatus, RESERVATION_OFF, {
    cacheKey: RESERVATION_STATUS_CACHE_KEY,
    ttlMs: 60_000,
  })

  const loadPrefs = useCallback(async () => {
    const [device, stored] = await Promise.all([
      bossFetch<{ enabled?: boolean }>('/api/boss/devices/notification-prefs'),
      bossFetch<unknown>('/api/boss/notifications/prefs'),
    ])
    if (device.ok && device.data) setNotificationsEnabled(Boolean(device.data.enabled))
    if (stored.ok && stored.data) {
      setPrefs(readPrefs(stored.data))
      setPrefsLoaded(true)
    } else {
      setError(stored.error || 'Bildirim ayarları alınamadı. Tekrar deneyin.')
    }
  }, [])

  useEffect(() => {
    void loadPrefs()
    requestBossNotificationsEnabled()
    return onNativeNotifications((enabled) => setNotificationsEnabled(enabled))
  }, [loadPrefs])

  // Uygulama kilidi: yalnız kabuk destekliyorsa (yeni uygulama sürümü) ve cihazda biyometri varsa görünür.
  useEffect(() => {
    const sync = () => {
      const can = nativeCan('appLock')
      setCanAppLock(can)
      if (can) postToNative({ type: 'getAppLock' })
    }
    sync()
    const offLock = onNativeAppLock((state) => setAppLock(state))
    const offSession = onNativeSession(sync)
    return () => {
      offLock()
      offSession()
    }
  }, [])

  const onToggleNotifications = async (next: boolean) => {
    if (busy) return
    setBusy(true)
    setError(null)
    setNotificationsEnabled(next)
    const res = await bossFetch<{ enabled?: boolean }>('/api/boss/devices/notification-prefs', {
      method: 'PUT',
      body: JSON.stringify({ enabled: next }),
    })
    if (!res.ok) {
      setNotificationsEnabled(!next)
      setError(res.error || 'Bildirim ayarı kaydedilemedi. Tekrar deneyin.')
    } else {
      setBossNotificationsEnabled(next)
      // Cihaz düğmesi sunucuda kipi de değiştirir; sessiz kip korunur.
      setPrefs((p) => ({ ...p, mode: next ? (p.mode === 'silent' ? 'silent' : 'open') : 'off' }))
    }
    setBusy(false)
  }

  /** Tercihleri kaydeder; başarısız olursa ekran eski hâline döner ve neden yazılır. */
  const save = async (next: Prefs) => {
    if (busy || !prefsLoaded) return
    const prev = prefs
    setPrefs(next)
    setBusy(true)
    setError(null)
    const mode = notificationsEnabled ? (next.mode === 'off' ? 'open' : next.mode) : 'off'
    const res = await bossFetch<unknown>('/api/boss/notifications/prefs', {
      method: 'PUT',
      body: JSON.stringify({ mode, categories: next.categories, rules: next.rules }),
    })
    if (!res.ok) {
      setPrefs(prev)
      setError(res.error || 'Ayar kaydedilemedi. Tekrar deneyin.')
    } else if (res.data) {
      setPrefs(readPrefs(res.data))
    }
    setBusy(false)
  }

  const setCategory = (key: string, on: boolean) =>
    void save({ ...prefs, categories: { ...prefs.categories, [key]: on } })
  const setAnomalyKind = (key: string, on: boolean) =>
    void save({ ...prefs, rules: { ...prefs.rules, anomalyKinds: { ...prefs.rules.anomalyKinds, [key]: on } } })

  const quietId =
    QUIET_OPTIONS.find((q) => q.from === prefs.rules.quietFromMin && q.to === prefs.rules.quietToMin)?.id ?? 'off'
  const minAmountId = MIN_AMOUNT_OPTIONS.some((o) => Number(o.id) === prefs.rules.minAmount)
    ? String(prefs.rules.minAmount)
    : '0'
  const silent = prefs.mode === 'silent'
  const dim = busy ? 'opacity-60' : undefined

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader title="Uygulama ayarları" showBack />

      {error ? (
        <p role="alert" className="mx-4 rounded-xl bg-danger/10 px-3.5 py-2.5 text-[0.82rem] font-medium text-danger">
          {error}
        </p>
      ) : null}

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
              className={dim}
            />
          }
        />
        {notificationsEnabled && prefsLoaded ? (
          <ListRow
            icon={BellOff}
            iconTone="neutral"
            title="Yalnız Hareketler'de göster"
            subtitle="Telefona bildirim düşmez; kayıtlar Hareketler ekranında birikir"
            value={
              <BossMSwitch
                checked={silent}
                onChange={(v) => void save({ ...prefs, mode: v ? 'silent' : 'open' })}
                aria-label="Yalnız Hareketler'de göster"
                className={dim}
              />
            }
          />
        ) : null}
      </ListGroup>

      {notificationsEnabled && prefsLoaded ? (
        <>
          <section>
            <SectionTitle>Küçük tutarlar</SectionTitle>
            <ChipRow
              value={minAmountId}
              onChange={(id) => void save({ ...prefs, rules: { ...prefs.rules, minAmount: Number(id) || 0 } })}
              options={MIN_AMOUNT_OPTIONS}
            />
            <p className="px-5 pt-1.5 text-[0.76rem] leading-relaxed text-muted-foreground">
              İptal, ikram, indirim, zayi, ödeme iptali ve giderde seçtiğiniz tutarın altı telefona gelmez; Hareketler
              ekranında yine görünür.
            </p>
          </section>

          <section>
            <SectionTitle>Sessiz saatler</SectionTitle>
            <ChipRow
              value={quietId}
              onChange={(id) => {
                const q = QUIET_OPTIONS.find((o) => o.id === id) ?? QUIET_OPTIONS[0]
                void save({ ...prefs, rules: { ...prefs.rules, quietFromMin: q.from, quietToMin: q.to } })
              }}
              options={QUIET_OPTIONS.map((q) => ({ id: q.id, label: q.label }))}
            />
            <p className="flex items-start gap-1.5 px-5 pt-1.5 text-[0.76rem] leading-relaxed text-muted-foreground">
              <Moon size={13} className="mt-0.5 shrink-0" aria-hidden />
              Bu saatlerde telefona bildirim gelmez. Olan biteni sabah Hareketler ekranında görürsünüz.
            </p>
          </section>

          {GROUPS.map((group) => {
            const rows = group.rows.filter(([key]) => key !== 'reservation' || reservation.active)
            if (rows.length === 0) return null
            return (
              <section key={group.title}>
                <SectionTitle>{group.title}</SectionTitle>
                <ListGroup className="mx-4">
                  {rows.map(([key, label, hint]) => (
                    <ListRow
                      key={key}
                      title={label}
                      subtitle={hint}
                      value={
                        <BossMSwitch
                          checked={prefs.categories[key] !== false}
                          onChange={(v) => setCategory(key, v)}
                          aria-label={label}
                          className={dim}
                        />
                      }
                    />
                  ))}
                </ListGroup>
                {group.rows.some(([key]) => key === 'anomaly') && prefs.categories.anomaly !== false ? (
                  <>
                    <p className="px-5 pb-1 pt-3 text-[0.78rem] font-semibold text-ink-soft">
                      Hangi olağan dışı durumlar bildirilsin
                    </p>
                    <ListGroup className="mx-4">
                      {ANOMALY_ROWS.map(([key, label, hint]) => (
                        <ListRow
                          key={key}
                          title={label}
                          subtitle={hint}
                          value={
                            <BossMSwitch
                              checked={prefs.rules.anomalyKinds[key] !== false}
                              onChange={(v) => setAnomalyKind(key, v)}
                              aria-label={label}
                              className={dim}
                            />
                          }
                        />
                      ))}
                    </ListGroup>
                  </>
                ) : null}
              </section>
            )
          })}
        </>
      ) : null}

      <section>
        <SectionTitle>Diğer</SectionTitle>
        <ListGroup className="mx-4">
          {canAppLock && appLock?.available ? (
            <ListRow
              icon={Fingerprint}
              title="Uygulama kilidi"
              subtitle="Uygulama açılırken parmak izi ya da yüz doğrulaması istenir"
              value={
                <BossMSwitch
                  checked={appLock.enabled}
                  onChange={(v) => postToNative({ type: 'setAppLock', enabled: v })}
                  aria-label="Uygulama kilidi"
                />
              }
            />
          ) : null}
          <ListRow icon={Palette} title="Görünüm" subtitle="Açık / koyu görünüm, yazı boyutu ve vurgu rengi" href="/boss-m/sistem/tema" />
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
