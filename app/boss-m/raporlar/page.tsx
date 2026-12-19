'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowLeftRight,
  Ban,
  BarChart3,
  Boxes,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Clock,
  CreditCard,
  FileBarChart2,
  FileSearch,
  Gift,
  Grid3x3,
  HandCoins,
  Layers,
  LayoutGrid,
  Percent,
  PieChart,
  Receipt,
  Scale,
  ShoppingBasket,
  Star,
  Store,
  Tags,
  Trash2,
  TrendingUp,
  Users,
  UtensilsCrossed,
  Wallet,
  Warehouse,
} from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMRangeBar } from '@/components/boss/rapor/BossMRangeBar'
import { SearchField } from '@/components/boss/rapor/BossMReportParts'
import { useBossLoad } from '@/hooks/use-boss-load'
import {
  BOSS_REPORT_AREA_LABEL,
  bossReportHint,
  bossReportHref,
  bossReportId,
  foldSearch,
  loadBossReportCatalog,
  readRecentReports,
  readReportFavorites,
  readStoredBossRange,
  storeBossRange,
  type BossRange,
  type BossReportArea,
  type BossReportCatalog,
} from '@/lib/boss-reports'
import { cn } from '@/lib/utils'

const EMPTY: BossReportCatalog = { reports: [], unavailable: [] }

const ICONS: Record<string, React.ElementType> = {
  'orders:summary': PieChart,
  'orders:daily': CalendarDays,
  'orders:product': UtensilsCrossed,
  'orders:product_cost': Percent,
  'orders:category': Tags,
  'orders:hourly': Grid3x3,
  'orders:personnel': Users,
  'orders:table': LayoutGrid,
  'orders:section': Store,
  'orders:channel': Layers,
  'orders:service_type': ShoppingBasket,
  'orders:payment_type': CreditCard,
  'orders:order_cancel': Ban,
  'orders:product_cancel': Ban,
  'orders:complimentary': Gift,
  'orders:loss': Trash2,
  'orders:discount': Percent,
  'orders:odenmez': AlertTriangle,
  'orders:open_account': HandCoins,
  'orders:okc_document': Receipt,
  'accounting:income_expense': TrendingUp,
  'accounting:debit_credit': Scale,
  'accounting:transfers': ArrowLeftRight,
  'accounting:payroll': Users,
  'accounting:personnel_cost': Users,
  'stock:inventory': Boxes,
  'stock:warehouse_stock': Warehouse,
  'stock:waste': Trash2,
  'stock:count_variance': ClipboardList,
}

const AREA_ICON: Record<BossReportArea, React.ElementType> = {
  orders: BarChart3,
  accounting: Wallet,
  stock: Boxes,
}

const AREA_TINT: Record<BossReportArea, string> = {
  orders: 'bg-primary/12 text-primary',
  accounting: 'bg-success/12 text-success',
  stock: 'bg-warning/12 text-warning',
}

type Item = {
  id: string
  href: string
  title: string
  hint: string
  area: BossReportArea | 'business'
  group: string
  Icon: React.ElementType
}

/** Sabit rapor kataloğu dışındaki işletme ekranları. */
const BUSINESS_ITEMS: Item[] = [
  {
    id: 'business:sahip',
    href: '/boss-m/raporlar/sahip',
    title: 'Sahip raporu',
    hint: 'Aylık ciro, maliyet, tahmini kâr ve kasa farkı',
    area: 'business',
    group: 'İşletme',
    Icon: FileBarChart2,
  },
  {
    id: 'business:z',
    href: '/boss-m/raporlar/z',
    title: 'Z raporları',
    hint: 'Gün sonu kasa kapanış fişleri',
    area: 'business',
    group: 'İşletme',
    Icon: Receipt,
  },
  {
    id: 'business:vardiya',
    href: '/boss-m/raporlar/vardiya',
    title: 'Nakit vardiya',
    hint: 'Kasa açığı, fazlası ve teslimler',
    area: 'business',
    group: 'İşletme',
    Icon: Scale,
  },
  {
    id: 'business:puantaj',
    href: '/boss-m/personel/puantaj',
    title: 'Puantaj',
    hint: 'Personel işe giriş-çıkış saatleri',
    area: 'business',
    group: 'İşletme',
    Icon: Clock,
  },
]

/** İlk açılışta en üstte duran, patronun en çok baktığı raporlar. */
const STARTER_IDS = ['orders:summary', 'orders:product', 'orders:personnel', 'orders:payment_type']

type Tab = 'all' | BossReportArea | 'business'

export default function BossMRaporlarPage() {
  const { data, loading, error, reload } = useBossLoad(loadBossReportCatalog, EMPTY, {
    cacheKey: 'page:rapor-katalog-hub',
    ttlMs: 600_000,
  })
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<Tab>('all')
  const [range, setRange] = useState<BossRange | null>(null)
  const [favorites, setFavorites] = useState<string[]>([])
  const [recents, setRecents] = useState<string[]>([])

  useEffect(() => {
    setRange(readStoredBossRange())
    setFavorites(readReportFavorites())
    setRecents(readRecentReports())
  }, [])

  const items = useMemo<Item[]>(() => {
    const fromCatalog = data.reports.map((r) => {
      const id = bossReportId(r.area, r.key)
      return {
        id,
        href: bossReportHref(r.area, r.key),
        title: r.name,
        hint: bossReportHint(r.area, r.key),
        area: r.area,
        group: r.area === 'orders' ? r.group : `${BOSS_REPORT_AREA_LABEL[r.area]} · ${r.group}`,
        Icon: ICONS[id] ?? AREA_ICON[r.area],
      }
    })
    return [...fromCatalog, ...BUSINESS_ITEMS]
  }, [data.reports])
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])

  const folded = foldSearch(query)
  const visible = useMemo(
    () =>
      items.filter(
        (i) =>
          (tab === 'all' || i.area === tab) &&
          (!folded || foldSearch(`${i.title} ${i.hint} ${i.group}`).includes(folded)),
      ),
    [items, tab, folded],
  )
  const grouped = useMemo(() => {
    const map = new Map<string, Item[]>()
    for (const i of visible) {
      const list = map.get(i.group)
      if (list) list.push(i)
      else map.set(i.group, [i])
    }
    return [...map.entries()]
  }, [visible])

  const pinnedIds = favorites.length ? favorites : recents.length ? recents : STARTER_IDS
  const pinned = pinnedIds.map((id) => byId.get(id)).filter((i): i is Item => Boolean(i)).slice(0, 6)
  const pinnedTitle = favorites.length ? 'Sık kullanılanlar' : recents.length ? 'Son açılanlar' : 'Hızlı erişim'

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'all', label: 'Tümü' },
    { id: 'orders', label: 'Satış' },
    ...(data.reports.some((r) => r.area === 'accounting') ? [{ id: 'accounting' as Tab, label: 'Muhasebe' }] : []),
    ...(data.reports.some((r) => r.area === 'stock') ? [{ id: 'stock' as Tab, label: 'Stok' }] : []),
    { id: 'business', label: 'İşletme' },
  ]

  return (
    <main className="flex flex-col gap-4 pb-10">
      <BossMPageHeader title="Raporlar" showBack />

      <SearchField value={query} onChange={setQuery} placeholder="Rapor ara: ürün, personel, iptal…" className="mx-4" />

      {range ? (
        <div className="flex flex-col gap-1.5">
          <p className="px-4 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
            Rapor dönemi
          </p>
          <BossMRangeBar
            value={range}
            onChange={(next) => {
              setRange(next)
              storeBossRange(next)
            }}
          />
        </div>
      ) : null}

      {!folded && pinned.length > 0 ? (
        <section className="flex flex-col gap-2">
          <p className="flex items-center gap-1.5 px-4 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
            {favorites.length ? <Star size={11} className="text-warning" fill="currentColor" /> : null}
            {pinnedTitle}
          </p>
          <div className="grid grid-cols-2 gap-2 px-4">
            {pinned.map((i) => (
              <Link
                key={i.id}
                href={i.href}
                className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-3.5 active:scale-[0.98] transition-transform"
              >
                <span
                  className={cn(
                    'flex h-10 w-10 items-center justify-center rounded-xl',
                    i.area === 'business' ? 'bg-info/12 text-info' : AREA_TINT[i.area],
                  )}
                >
                  <i.Icon size={19} strokeWidth={1.7} />
                </span>
                <span className="text-[13px] font-semibold leading-snug text-foreground">{i.title}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <div className="flex gap-2 overflow-x-auto px-4">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'h-9 !min-h-9 shrink-0 rounded-full border px-4 text-xs font-semibold',
              tab === t.id
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-muted-foreground',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && data.reports.length === 0 ? (
        <div className="mx-4 flex items-start gap-3 rounded-2xl border border-danger/35 bg-danger/10 px-4 py-3.5">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-danger" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground">Rapor listesi alınamadı</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => void reload()}
            className="h-10 !min-h-10 shrink-0 rounded-xl border border-border bg-card px-3 text-xs font-semibold text-foreground"
          >
            Tekrar dene
          </button>
        </div>
      ) : null}

      {loading && data.reports.length === 0 ? (
        <div className="flex animate-pulse flex-col gap-2 px-4">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-16 rounded-2xl bg-surface-2" />
          ))}
        </div>
      ) : null}

      {grouped.map(([group, list]) => (
        <section key={group} className="flex flex-col gap-2">
          <p className="px-4 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
            {group} <span className="text-muted-foreground/60">· {list.length}</span>
          </p>
          <div className="mx-4 divide-y divide-border/60 overflow-hidden rounded-2xl border border-border bg-card">
            {list.map((i) => (
              <Link key={i.id} href={i.href} className="flex items-center gap-3 px-3.5 py-3 active:bg-surface-2">
                <span
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                    i.area === 'business' ? 'bg-info/12 text-info' : AREA_TINT[i.area],
                  )}
                >
                  <i.Icon size={18} strokeWidth={1.7} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    <span className="truncate">{i.title}</span>
                    {favorites.includes(i.id) ? (
                      <Star size={11} className="shrink-0 text-warning" fill="currentColor" />
                    ) : null}
                  </span>
                  {i.hint ? (
                    <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{i.hint}</span>
                  ) : null}
                </span>
                <ChevronRight size={16} className="shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </div>
        </section>
      ))}

      {!loading && visible.length === 0 ? (
        <BossMEmptyState icon={FileSearch} title="Rapor bulunamadı" description="Farklı bir kelimeyle arayın." />
      ) : null}

      {!folded && data.unavailable.length > 0 && data.reports.length > 0 ? (
        <p className="px-5 text-[11px] leading-relaxed text-muted-foreground">
          {data.unavailable.map((a) => BOSS_REPORT_AREA_LABEL[a]).join(' ve ')} raporları bu işletmede açık değil
          (modül lisansı veya yetki).
        </p>
      ) : null}
    </main>
  )
}
