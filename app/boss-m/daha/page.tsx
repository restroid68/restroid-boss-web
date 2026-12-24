'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeftRight,
  BadgeCheck,
  Ban,
  BarChart3,
  Banknote,
  BookUser,
  Boxes,
  CalendarCheck,
  CalendarClock,
  ChefHat,
  ClipboardList,
  CreditCard,
  FileBarChart2,
  Flame,
  FolderTree,
  Gift,
  GitCompareArrows,
  LayoutGrid,
  LogOut,
  Palette,
  PackageSearch,
  PieChart,
  QrCode,
  Receipt,
  Repeat,
  Search,
  ShoppingBag,
  Sunrise,
  SlidersHorizontal,
  Store,
  TrendingUp,
  TriangleAlert,
  Users,
  UtensilsCrossed,
  Wallet,
  Waypoints,
  X,
  type LucideIcon,
} from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossBranchSwitchSheet } from '@/components/boss/sube/BossBranchSwitchSheet'
import { ListGroup, ListRow, SectionTitle, type BossTone } from '@/components/boss/ui'
import { useNativeIos } from '@/hooks/use-native-ios'
import { onNativeSession, postToNative, readNativeSession, type BossNativeSession } from '@/lib/boss-bridge'
import { useBossLoad } from '@/hooks/use-boss-load'
import {
  BOSS_BRANCHES_CACHE_KEY,
  BOSS_BRANCHES_FALLBACK,
  loadBossBranches,
  markCurrentBranch,
} from '@/lib/boss-branches'
import { useBossPermissions } from '@/lib/boss-permissions'
import {
  BOSS_REPORT_AREA_LABEL,
  bossReportHint,
  bossReportHref,
  bossReportId,
  foldSearch,
  loadBossReportCatalog,
  type BossReportCatalog,
} from '@/lib/boss-reports'
import {
  fetchReservationModuleStatus,
  RESERVATION_STATUS_CACHE_KEY,
  type ReservationModuleStatus,
} from '@/lib/boss-rezervasyon'

type Item = { href: string; label: string; hint: string; icon: LucideIcon; tone: BossTone; hideOnIos?: boolean; keywords?: string }
type Group = { title: string; items: Item[] }

const EMPTY_CATALOG: BossReportCatalog = { reports: [], unavailable: [] }
const RESERVATION_OFF: ReservationModuleStatus = { active: false, pendingCount: 0 }

/** Rezervasyon yalnız modül bu işletmede açıksa menüde görünür; bekleyen talep varsa satırda yazar. */
function reservationItem(status: ReservationModuleStatus): Item {
  return {
    href: '/boss-m/rezervasyon',
    label: 'Rezervasyonlar',
    hint:
      status.pendingCount > 0
        ? `${status.pendingCount} talep onayınızı bekliyor`
        : 'Günün rezervasyonları, onay ve masa işlemleri',
    icon: CalendarCheck,
    tone: status.pendingCount > 0 ? 'warn' : 'primary',
    keywords: 'rezervasyon masa ayırma misafir onay kapora randevu',
  }
}

/** Şube karşılaştırması yalnız birden çok şubesi olan kullanıcıda, menünün en üstünde. */
const BRANCHES_GROUP: Group = {
  title: 'Şubeler',
  items: [
    {
      href: '/boss-m/subeler',
      label: 'Şubeler',
      hint: 'Şubelerin satışını yan yana karşılaştırın',
      icon: GitCompareArrows,
      tone: 'primary',
      keywords: 'şube karşılaştırma toplam ciro sıralama',
    },
  ],
}

/** Menüde doğrudan duran raporlar; kalanı "Tüm raporlar"da ve aramada. */
const MENU_REPORTS: Array<{ id: string; icon: LucideIcon; tone: BossTone }> = [
  { id: 'orders:summary', icon: PieChart, tone: 'primary' },
  { id: 'orders:product', icon: UtensilsCrossed, tone: 'info' },
  { id: 'orders:personnel', icon: Users, tone: 'good' },
  { id: 'orders:payment_type', icon: CreditCard, tone: 'warn' },
  { id: 'orders:order_cancel', icon: Ban, tone: 'bad' },
]

const REPORT_SCREENS: Item[] = [
  { href: '/boss-m/raporlar/sahip', label: 'Aylık rapor', hint: 'Dönem kârı ve maliyet özeti', icon: FileBarChart2, tone: 'good' },
  { href: '/boss-m/raporlar/z', label: 'Z raporları', hint: 'Gün sonu kasa kapanışları', icon: Receipt, tone: 'primary' },
  { href: '/boss-m/raporlar/vardiya', label: 'Nakit vardiyalar', hint: 'Çekmece teslimi, kasa açığı ve fazlası', icon: CalendarClock, tone: 'bad' },
]

/** Arama yokken seçili raporlar, aramada işletmeye açık raporların tamamı. */
function reportGroup(catalog: BossReportCatalog, searching: boolean): Group {
  const all = catalog.reports.map((r) => {
    const id = bossReportId(r.area, r.key)
    const menu = MENU_REPORTS.find((m) => m.id === id)
    const item: Item = {
      href: bossReportHref(r.area, r.key),
      label: r.name,
      hint: bossReportHint(r.area, r.key),
      icon: menu?.icon ?? BarChart3,
      tone: menu?.tone ?? 'primary',
      keywords: `${BOSS_REPORT_AREA_LABEL[r.area]} ${r.group}`,
    }
    return { id, item }
  })
  const listed = searching ? all : MENU_REPORTS.flatMap((m) => all.filter((x) => x.id === m.id))
  return {
    title: 'Raporlar',
    items: [
      { href: '/boss-m/raporlar', label: 'Tüm raporlar', hint: 'Satış, muhasebe ve stok raporlarının listesi', icon: BarChart3, tone: 'primary' },
      ...listed.map((x) => x.item),
      ...REPORT_SCREENS,
    ],
  }
}

const GROUPS: Group[] = [
  {
    title: 'Para',
    items: [
      { href: '/boss-m/kasa', label: 'Kasa ve banka', hint: 'Hesap bakiyeleri, hesap defteri', icon: Wallet, tone: 'primary' },
      { href: '/boss-m/kasa/hareket', label: 'Gelir / gider ekle', hint: 'Kasa hareketi, gider, virman', icon: Banknote, tone: 'good' },
      { href: '/boss-m/finans', label: 'Finans özeti', hint: 'Ödeme dağılımı ve son hareketler', icon: TrendingUp, tone: 'info' },
      { href: '/boss-m/cariler', label: 'Cariler', hint: 'Müşteri alacakları, tedarikçi borçları', icon: BookUser, tone: 'warn' },
    ],
  },
  {
    title: 'Satış',
    items: [
      { href: '/boss-m/sabah', label: 'Sabah özeti', hint: 'Dünün satışı ve dikkat isteyen durumlar', icon: Sunrise, tone: 'primary' },
      { href: '/boss-m/masalar', label: 'Açık masalar', hint: 'Şu an açık adisyonlar ve tutarları', icon: UtensilsCrossed, tone: 'primary', keywords: 'masa adisyon açık hesap salon garson' },
      { href: '/boss-m/siparisler/online', label: 'Online siparişler', hint: 'Yemek platformlarından gelenler', icon: ShoppingBag, tone: 'warn' },
      { href: '/boss-m/siparisler/qr', label: 'QR siparişler', hint: 'Masadan QR ile verilenler', icon: QrCode, tone: 'info' },
      {
        href: '/boss-m/sadakat',
        label: 'Sadakat programı',
        hint: 'Üyeler, puan / damga işlemleri, program ayarları',
        icon: Gift,
        tone: 'good',
        keywords: 'puan damga üye müşteri bonus kampanya loyalty',
      },
    ],
  },
  {
    title: 'Menü ve stok',
    items: [
      { href: '/boss-m/menu', label: 'Menü yönetimi', hint: 'Ürün ekle, fiyat ve içerik değiştir', icon: UtensilsCrossed, tone: 'primary' },
      { href: '/boss-m/sistem/kategoriler', label: 'Kategoriler', hint: 'Kategori ekle, sırala, aç/kapa', icon: FolderTree, tone: 'info' },
      { href: '/boss-m/urunler', label: 'Ürün satış durumu', hint: 'Tükenen ürünü satışa kapat / aç', icon: PackageSearch, tone: 'info' },
      { href: '/boss-m/stok', label: 'Stok', hint: 'Depo durumu ve stok değeri', icon: Boxes, tone: 'good' },
      { href: '/boss-m/stok/liste', label: 'Stok listesi', hint: 'Bütün malzemeler ve eldeki miktarlar', icon: Boxes, tone: 'primary' },
      { href: '/boss-m/stok/kritik', label: 'Kritik stok', hint: 'Azalan ve biten malzemeler', icon: TriangleAlert, tone: 'warn' },
      { href: '/boss-m/stok/sayimlar', label: 'Sayımlar', hint: 'Envanter sayımları ve farklar', icon: ClipboardList, tone: 'info' },
      { href: '/boss-m/stok/transferler', label: 'Transferler', hint: 'Depolar arası mal hareketi', icon: ArrowLeftRight, tone: 'primary' },
      { href: '/boss-m/stok/fire', label: 'Fire', hint: 'Zayi ve stok çıkışları', icon: Flame, tone: 'bad' },
    ],
  },
  {
    title: 'Ekip',
    items: [
      { href: '/boss-m/personel', label: 'Personel', hint: 'Kadro ve performans', icon: Users, tone: 'primary' },
      { href: '/boss-m/personel/puantaj', label: 'Puantaj', hint: 'Giriş çıkış saatleri, çalışma süresi', icon: CalendarClock, tone: 'info' },
    ],
  },
  {
    title: 'İşletme ayarları',
    items: [
      { href: '/boss-m/sistem/uzaktan', label: 'Uzaktan kontrol', hint: 'İşletme sunucusu ve cihaz durumu', icon: SlidersHorizontal, tone: 'primary' },
      { href: '/boss-m/sistem/kanallar', label: 'Servis kanalları', hint: 'Masa, paket, gel al, online', icon: Waypoints, tone: 'good' },
      { href: '/boss-m/sistem/odeme', label: 'Ödeme türleri', hint: 'Ödeme yöntemlerini aç veya kapat', icon: CreditCard, tone: 'info' },
      { href: '/boss-m/sistem/salon', label: 'Salon ve masalar', hint: 'Salon ve masa ekle, düzenle, taşı', icon: LayoutGrid, tone: 'warn' },
      { href: '/boss-m/sistem/uretim', label: 'Üretim yerleri', hint: 'Mutfak, bar ekle; yazıcı eşleştir', icon: ChefHat, tone: 'bad' },
    ],
  },
  {
    title: 'Uygulama',
    items: [
      { href: '/boss-m/sistem/tema', label: 'Görünüm', hint: 'Açık / koyu görünüm, yazı boyutu ve vurgu rengi', icon: Palette, tone: 'primary' },
      { href: '/boss-m/sistem', label: 'Uygulama ayarları', hint: 'Bildirimler ve diğer tercihler', icon: SlidersHorizontal, tone: 'neutral' },
      { href: '/boss-m/lisanslar', label: 'Lisanslar', hint: 'Modül ve lisans durumu', icon: BadgeCheck, tone: 'good', hideOnIos: true },
    ],
  },
]

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return (parts[0]![0]! + (parts.length > 1 ? parts[parts.length - 1]![0]! : '')).toLocaleUpperCase('tr-TR')
}

export default function BossDahaPage() {
  const ios = useNativeIos()
  const [session, setSession] = useState<BossNativeSession | null>(null)
  const [q, setQ] = useState('')
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [branchSheet, setBranchSheet] = useState(false)
  // Yetkisi ya da modül lisansı olmayan satırlar gizlenir; bilgi alınamazsa menü olduğu gibi kalır.
  const { canOpen, permissions, modules } = useBossPermissions()
  const { data: branchList } = useBossLoad(loadBossBranches, BOSS_BRANCHES_FALLBACK, {
    cacheKey: BOSS_BRANCHES_CACHE_KEY,
    ttlMs: 300_000,
  })
  // Raporlar sekmesiyle aynı önbellek: liste ikinci kez indirilmez.
  const { data: catalog } = useBossLoad(loadBossReportCatalog, EMPTY_CATALOG, {
    cacheKey: 'page:rapor-katalog-hub',
    ttlMs: 600_000,
  })

  const { data: reservation } = useBossLoad(fetchReservationModuleStatus, RESERVATION_OFF, {
    cacheKey: RESERVATION_STATUS_CACHE_KEY,
    ttlMs: 60_000,
  })

  useEffect(() => {
    setSession(readNativeSession())
    return onNativeSession(setSession)
  }, [])

  const groups = useMemo(() => {
    const needle = foldSearch(q.trim())
    const menu = GROUPS.map((g) =>
      g.title === 'Satış' && reservation.active ? { ...g, items: [reservationItem(reservation), ...g.items] } : g,
    )
    const top = branchList.multiBranch ? [BRANCHES_GROUP] : []
    return [...top, reportGroup(catalog, Boolean(needle)), ...menu].map((g) => ({
      ...g,
      items: g.items.filter(
        (i) =>
          !(ios && i.hideOnIos) &&
          canOpen(i.href) &&
          (!needle || foldSearch(`${i.label} ${i.hint} ${g.title} ${i.keywords ?? ''}`).includes(needle)),
      ),
    })).filter((g) => g.items.length > 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- canOpen her çizimde yeniden oluşur; girdileri permissions + modules
  }, [q, ios, catalog, reservation, branchList.multiBranch, permissions, modules])

  const branches = useMemo(
    () => markCurrentBranch(branchList.branches, session?.branchCode),
    [branchList.branches, session?.branchCode],
  )
  const currentBranch = branches.find((b) => b.isCurrent) ?? null

  const fullName = session?.fullName?.trim() || ''
  const restaurant = session?.restaurantName?.trim() || 'Restroid Boss'

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader title="Daha" />

      <label className="mx-4 flex h-11 items-center gap-2.5 rounded-[0.85rem] bg-surface-2 px-3.5">
        <Search size={17} className="shrink-0 text-muted-foreground" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ne arıyorsunuz? Kasa, stok, personel…"
          enterKeyHint="search"
          className="min-w-0 flex-1 bg-transparent text-[0.92rem] text-foreground outline-none placeholder:text-muted-foreground"
        />
        {q ? (
          <button
            type="button"
            aria-label="Aramayı temizle"
            onClick={() => setQ('')}
            className="flex h-7 !min-h-0 w-7 !min-w-0 items-center justify-center rounded-full bg-surface-3 text-ink-soft"
          >
            <X size={14} />
          </button>
        ) : null}
      </label>

      {!q ? (
        <ListGroup className="mx-4">
          <ListRow
            leading={
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-[0.95rem] font-bold text-primary-foreground">
                {fullName ? initials(fullName) : <Store size={20} />}
              </span>
            }
            title={<span className="text-[1rem] font-semibold">{restaurant}</span>}
            subtitle={fullName || undefined}
          />
          {session?.canSwitchRestaurant ? (
            <ListRow
              icon={Repeat}
              iconTone="neutral"
              title="İşletme değiştir"
              subtitle="Hesabınıza bağlı diğer işletmeye geçin"
              onClick={() => postToNative({ type: 'switchRestaurant' })}
            />
          ) : null}
          {branchList.multiBranch ? (
            <ListRow
              icon={Store}
              iconTone={currentBranch ? 'neutral' : 'warn'}
              title={currentBranch ? 'Şube değiştir' : 'Şube seçin'}
              subtitle={
                currentBranch
                  ? `Şu an: ${currentBranch.name}`
                  : 'Satış ve stok ekranları için bir şube seçmelisiniz'
              }
              onClick={() => setBranchSheet(true)}
            />
          ) : null}
        </ListGroup>
      ) : null}

      {groups.length === 0 ? (
        <BossMEmptyState icon={Search} title="Sonuç yok" description="Başka bir kelimeyle arayın." />
      ) : (
        groups.map((g) => (
          <section key={g.title}>
            <SectionTitle>{g.title}</SectionTitle>
            <ListGroup className="mx-4">
              {g.items.map((i) => (
                <ListRow key={i.href} icon={i.icon} iconTone={i.tone} title={i.label} subtitle={i.hint || undefined} href={i.href} />
              ))}
            </ListGroup>
          </section>
        ))
      )}

      {!q && session?.token ? (
        <>
          <ListGroup className="mx-4 mt-1">
            <ListRow icon={LogOut} iconTone="bad" title={<span className="text-danger">Çıkış yap</span>} onClick={() => setConfirmLogout(true)} chevron={false} />
          </ListGroup>
          {session.appVersion ? (
            <p className="text-center text-[0.7rem] text-muted-foreground">Restroid Boss {session.appVersion}</p>
          ) : null}
        </>
      ) : null}

      <BossBranchSwitchSheet open={branchSheet} branches={branches} onClose={() => setBranchSheet(false)} />

      <BossMBottomSheet
        open={confirmLogout}
        title="Çıkış yapılsın mı?"
        subtitle="Tekrar girmek için e-posta ve şifreniz gerekir."
        compact
        onClose={() => setConfirmLogout(false)}
        footer={
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => setConfirmLogout(false)}
              className="h-12 flex-1 rounded-full bg-surface-2 text-[0.92rem] font-semibold text-foreground active:bg-surface-3"
            >
              Vazgeç
            </button>
            <button
              type="button"
              onClick={() => postToNative({ type: 'logout' })}
              className="h-12 flex-1 rounded-full bg-danger text-[0.92rem] font-semibold text-danger-foreground active:opacity-85"
            >
              Çıkış yap
            </button>
          </div>
        }
      >
        <span />
      </BossMBottomSheet>
    </main>
  )
}
