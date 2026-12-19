'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeftRight,
  Ban,
  BarChart3,
  Boxes,
  CalendarDays,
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
  type LucideIcon,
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
import { Bone, Card, ChipRow, ListGroup, ListRow, SectionTitle, type BossTone } from '@/components/boss/ui'

const EMPTY: BossReportCatalog = { reports: [], unavailable: [] }

const ICONS: Record<string, LucideIcon> = {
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

const AREA_ICON: Record<BossReportArea, LucideIcon> = {
  orders: BarChart3,
  accounting: Wallet,
  stock: Boxes,
}

const AREA_TONE: Record<BossReportArea | 'business', BossTone> = {
  orders: 'primary',
  accounting: 'good',
  stock: 'warn',
  business: 'info',
}

type Item = {
  id: string
  href: string
  title: string
  hint: string
  area: BossReportArea | 'business'
  group: string
  Icon: LucideIcon
}

/** Sabit rapor kataloğu dışındaki işletme ekranları. */
const BUSINESS_ITEMS: Item[] = [
  {
    id: 'business:sahip',
    href: '/boss-m/raporlar/sahip',
    title: 'Aylık rapor',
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
        group:
          r.area === 'orders' || r.group === BOSS_REPORT_AREA_LABEL[r.area]
            ? r.group
            : `${BOSS_REPORT_AREA_LABEL[r.area]} · ${r.group}`,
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
    <main className="flex flex-col gap-4 pb-8">
      <BossMPageHeader title="Raporlar" />

      <SearchField value={query} onChange={setQuery} placeholder="Rapor ara: ürün, personel, iptal…" className="mx-4" />

      {range && !folded ? (
        <div className="flex flex-col">
          <SectionTitle>Raporlar bu dönemle açılır</SectionTitle>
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
        <section className="flex flex-col">
          <SectionTitle
            action={
              favorites.length ? <Star size={13} className="mr-1 text-warning" fill="currentColor" /> : undefined
            }
          >
            {pinnedTitle}
          </SectionTitle>
          <div className="grid grid-cols-2 gap-2.5 px-4">
            {pinned.map((i) => (
              <Card key={i.id} href={i.href} className="flex items-center gap-3 !p-3.5">
                <PinnedIcon item={i} />
                <span className="min-w-0 flex-1 text-[0.86rem] font-semibold leading-snug text-foreground">
                  {i.title}
                </span>
              </Card>
            ))}
          </div>
        </section>
      ) : null}

      {tabs.length > 2 ? <ChipRow options={tabs} value={tab} onChange={setTab} /> : null}

      {error && data.reports.length === 0 ? (
        <Card className="mx-4 flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[0.7rem] bg-danger/10 text-danger">
            <AlertTriangle size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[0.92rem] font-semibold text-foreground">Rapor listesi alınamadı</p>
            <p className="mt-0.5 text-[0.76rem] text-muted-foreground">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => void reload()}
            className="h-10 !min-h-10 shrink-0 rounded-full bg-primary/10 px-4 text-[0.82rem] font-semibold text-primary active:bg-primary/20"
          >
            Tekrar dene
          </button>
        </Card>
      ) : null}

      {loading && data.reports.length === 0 ? (
        <div className="flex flex-col gap-2.5 px-4">
          {[...Array(5)].map((_, i) => (
            <Bone key={i} className="h-[3.6rem] !rounded-2xl" />
          ))}
        </div>
      ) : null}

      {grouped.map(([group, list]) => (
        <section key={group} className="flex flex-col">
          <SectionTitle>{group}</SectionTitle>
          <ListGroup className="mx-4">
            {list.map((i) => (
              <ListRow
                key={i.id}
                href={i.href}
                icon={i.Icon}
                iconTone={AREA_TONE[i.area]}
                title={
                  <span className="flex items-center gap-1.5">
                    <span className="truncate">{i.title}</span>
                    {favorites.includes(i.id) ? (
                      <Star size={12} className="shrink-0 text-warning" fill="currentColor" />
                    ) : null}
                  </span>
                }
                subtitle={i.hint || undefined}
              />
            ))}
          </ListGroup>
        </section>
      ))}

      {!loading && visible.length === 0 ? (
        <BossMEmptyState icon={FileSearch} title="Rapor bulunamadı" description="Farklı bir kelimeyle arayın." />
      ) : null}

      {!folded && data.unavailable.length > 0 && data.reports.length > 0 ? (
        <p className="px-5 text-[0.76rem] leading-relaxed text-muted-foreground">
          {data.unavailable.map((a) => BOSS_REPORT_AREA_LABEL[a]).join(' ve ')} raporları bu işletmede açık değil.
          Açmak için Restroid destek ekibine yazabilirsiniz.
        </p>
      ) : null}
    </main>
  )
}

const PINNED_TINT: Record<BossTone, string> = {
  neutral: 'bg-surface-2 text-ink-soft',
  primary: 'bg-primary/10 text-primary',
  good: 'bg-success/10 text-success',
  warn: 'bg-warning/12 text-warning',
  bad: 'bg-danger/10 text-danger',
  info: 'bg-info/10 text-info',
}

function PinnedIcon({ item }: { item: Item }) {
  const Icon = item.Icon
  return (
    <span
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[0.7rem] ${PINNED_TINT[AREA_TONE[item.area]]}`}
    >
      <Icon size={18} strokeWidth={2} />
    </span>
  )
}
