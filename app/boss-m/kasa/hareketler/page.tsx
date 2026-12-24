'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowLeftRight,
  ArrowUpCircle,
  CalendarDays,
  Copy,
  Inbox,
  MinusCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Share2,
  SlidersHorizontal,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMMoneyInput } from '@/components/boss/BossMMoneyInput'
import { BossMSkeletonCard, BossMSkeletonList } from '@/components/boss/BossMSkeleton'
import { BossMSwitch } from '@/components/boss/BossMSwitch'
import { ChipRow, ListGroup, Segmented, TONE_SOFT, type BossTone } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { onNativeSession, readNativeSession } from '@/lib/boss-bridge'
import { bossHaptic } from '@/lib/boss-haptic'
import { liraTR, parseDisplayMoneyTR, parseMoneyTR, withCurrencyTR } from '@/lib/boss-money'
import {
  flattenExpenseCategoryOptions,
  loadAccountsPage,
  loadExpenseCategories,
} from '@/lib/boss-page-data'
import {
  DEFAULT_HAREKET_FILTERS,
  HAREKET_RANGES,
  deleteHareket,
  fetchHareketler,
  formatDayHeaderTR,
  formatYmdTR,
  hareketTitle,
  isoToLocalInput,
  rangeFor,
  rangeKeyOf,
  updateHareket,
  postCariMovement,
  cariIncreasesDebt,
  type CariParty,
  type HareketFilters,
  type HareketItem,
  type HareketPage,
  type HareketRangeKey,
  type HareketSortBy,
  type HareketTypeFilter,
} from '@/lib/boss-hareketler'
import type { Account } from '@/lib/boss-mock'
import { cn } from '@/lib/utils'

const PAGE_SIZE = 50

const KIND_OPTIONS: Array<{ id: HareketTypeFilter; label: string }> = [
  { id: '', label: 'Tümü' },
  { id: 'inflow', label: 'Girişler' },
  { id: 'outflow', label: 'Çıkışlar' },
  { id: 'EXPENSE', label: 'Giderler' },
  { id: 'POS_SALE', label: 'POS satış' },
  { id: 'transfer', label: 'Transfer' },
  { id: 'CASH_IN', label: 'Para girişi' },
  { id: 'CASH_OUT', label: 'Para çıkışı' },
  { id: 'CUSTOMER_COLLECTION', label: 'Tahsilat' },
  { id: 'SUPPLIER_PAYMENT', label: 'Tedarikçi ödeme' },
  { id: 'payroll', label: 'Maaş / avans' },
]

const CUSTOMER_KIND_OPTIONS: Array<{ id: HareketTypeFilter; label: string }> = [
  { id: '', label: 'Tümü' },
  { id: 'CUSTOMER_PAYMENT', label: 'Açık hesap / borç' },
  { id: 'CUSTOMER_COLLECTION', label: 'Tahsilatlar' },
]

const SUPPLIER_KIND_OPTIONS: Array<{ id: HareketTypeFilter; label: string }> = [
  { id: '', label: 'Tümü' },
  { id: 'SUPPLIER_INVOICE', label: 'Faturalar' },
  { id: 'SUPPLIER_PAYMENT', label: 'Ödemeler' },
  { id: 'SUPPLIER_RETURN', label: 'İadeler' },
  { id: 'SUPPLIER_COLLECTION', label: 'Tahsilatlar' },
  { id: 'EXPENSE', label: 'Giderler' },
]

function kindOptionsFor(party: CariParty | null) {
  return party === 'customer' ? CUSTOMER_KIND_OPTIONS : party === 'supplier' ? SUPPLIER_KIND_OPTIONS : KIND_OPTIONS
}

const SORT_OPTIONS: Array<{ id: HareketSortBy; label: string }> = [
  { id: 'occurredAt', label: 'Tarih' },
  { id: 'amount', label: 'Tutar' },
  { id: 'type', label: 'Tür' },
  { id: 'description', label: 'Açıklama' },
]

const KIND_IDS = new Set([...KIND_OPTIONS, ...CUSTOMER_KIND_OPTIONS, ...SUPPLIER_KIND_OPTIONS].map((k) => k.id))
const SORT_IDS = new Set(SORT_OPTIONS.map((k) => k.id))

/* ── URL ↔ filtre ─────────────────────────────────────────────────────────── */

function readFiltersFromUrl(): HareketFilters {
  if (typeof window === 'undefined') return DEFAULT_HAREKET_FILTERS
  const p = new URLSearchParams(window.location.search)
  // Ana ekran ayrıntısı `?type=gider|giris|cikis` ile gelir; defterin kendi süzgeci `tur`dur.
  const typeAlias: Record<string, HareketTypeFilter> = { gider: 'EXPENSE', giris: 'CASH_IN', cikis: 'CASH_OUT', transfer: 'transfer' }
  const kind = (p.get('tur') || typeAlias[p.get('type') ?? ''] || '') as HareketTypeFilter
  const sortBy = (p.get('sirala') ?? 'occurredAt') as HareketSortBy
  const ymd = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '')
  return {
    accountId: p.get('accountId')?.trim() ?? '',
    customerId: p.get('customerId')?.trim() ?? '',
    supplierId: p.get('customerId') ? '' : (p.get('supplierId')?.trim() ?? ''),
    q: p.get('q') ?? '',
    kind: KIND_IDS.has(kind) ? kind : '',
    from: ymd(p.get('from')),
    to: ymd(p.get('to')),
    amountMin: p.get('min') ?? '',
    amountMax: p.get('max') ?? '',
    expenseCategoryId: p.get('kategori') ?? '',
    sortBy: SORT_IDS.has(sortBy) ? sortBy : 'occurredAt',
    sortDir: p.get('yon') === 'asc' ? 'asc' : 'desc',
    collapsePos: p.get('pos') !== 'tek',
  }
}

function writeFiltersToUrl(f: HareketFilters) {
  if (typeof window === 'undefined') return
  const prev = new URLSearchParams(window.location.search)
  const p = new URLSearchParams()
  if (f.customerId) p.set('customerId', f.customerId)
  if (f.supplierId) p.set('supplierId', f.supplierId)
  if (prev.get('ad') && (f.customerId || f.supplierId)) p.set('ad', prev.get('ad')!)
  if (f.accountId) p.set('accountId', f.accountId)
  if (f.q.trim()) p.set('q', f.q.trim())
  if (f.kind) p.set('tur', f.kind)
  if (f.from) p.set('from', f.from)
  if (f.to) p.set('to', f.to)
  if (f.amountMin) p.set('min', f.amountMin)
  if (f.amountMax) p.set('max', f.amountMax)
  if (f.expenseCategoryId) p.set('kategori', f.expenseCategoryId)
  if (f.sortBy !== 'occurredAt') p.set('sirala', f.sortBy)
  if (f.sortDir === 'asc') p.set('yon', 'asc')
  if (!f.collapsePos) p.set('pos', 'tek')
  const qs = p.toString()
  const next = `${window.location.pathname}${qs ? `?${qs}` : ''}`
  if (next !== `${window.location.pathname}${window.location.search}`) {
    window.history.replaceState(window.history.state, '', next)
  }
}

function advancedCount(f: HareketFilters): number {
  let c = 0
  if (f.amountMin || f.amountMax) c++
  if (f.expenseCategoryId) c++
  if (f.sortBy !== 'occurredAt' || f.sortDir !== 'desc') c++
  if (!f.collapsePos) c++
  return c
}

function money(n: number): string {
  return liraTR(n, Math.abs(n) % 1 === 0 ? 0 : 2)
}

/** Özet kutuları dar: 1.000 ₺ üstünde kuruş gösterme. */
function statMoney(n: number): string {
  return liraTR(n, Math.abs(n) >= 1000 || Math.abs(n) % 1 === 0 ? 0 : 2)
}

function signedMoney(h: HareketItem, party?: CariParty | null): string {
  if (party) {
    const n = h.cariSigned
    return `${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n) || h.amount)}`
  }
  if (h.direction === 'none') return money(h.amount)
  return `${h.direction === 'in' ? '+' : '−'}${money(h.amount)}`
}

/** Kasa görünümünde giriş/çıkış; cari ekstrede borç artıran kırmızı, kapatan yeşil. */
function directionMeta(h: HareketItem, party?: CariParty | null): { icon: LucideIcon; tone: BossTone; text: string } {
  if (party) {
    if (Math.abs(h.cariSigned) < 0.009) return { icon: MinusCircle, tone: 'neutral', text: 'text-muted-foreground' }
    return cariIncreasesDebt(party, h.cariSigned)
      ? { icon: ArrowUpCircle, tone: 'bad', text: 'text-danger' }
      : { icon: ArrowDownCircle, tone: 'good', text: 'text-success' }
  }
  if (h.type === 'TRANSFER_IN' || h.type === 'TRANSFER_OUT') {
    return { icon: ArrowLeftRight, tone: 'info', text: h.direction === 'in' ? 'text-success' : 'text-danger' }
  }
  if (h.direction === 'in') return { icon: ArrowDownCircle, tone: 'good', text: 'text-success' }
  if (h.direction === 'out') return { icon: ArrowUpCircle, tone: 'bad', text: 'text-danger' }
  return { icon: MinusCircle, tone: 'neutral', text: 'text-muted-foreground' }
}

function hareketSubtitle(h: HareketItem, showAccount: boolean): string {
  const party = h.customerName || h.supplierName || h.personnelName
  const parts = [
    h.time,
    h.posCount > 1 ? 'POS satış' : h.description ? h.typeLabel : '',
    showAccount ? h.accountName : '',
    h.counterpartName ? (h.direction === 'in' ? `← ${h.counterpartName}` : `→ ${h.counterpartName}`) : '',
    h.description && party ? party : '',
    h.expensePending ? 'Ödenecek' : '',
  ]
  return parts.filter(Boolean).join(' · ')
}

function shareText(h: HareketItem, party?: CariParty | null): string {
  return [
    `${h.typeLabel}: ${signedMoney(h, party)}`,
    hareketTitle(h),
    h.accountName ? `Hesap: ${h.accountName}` : '',
    `Tarih: ${formatYmdTR(h.day)} ${h.time}`,
  ]
    .filter(Boolean)
    .join('\n')
}

async function shareOrCopy(text: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ text })
      return 'shared'
    }
  } catch {
    /* kullanıcı vazgeçti → kopyalamayı dene */
  }
  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}

/* ── Sayfa ────────────────────────────────────────────────────────────────── */

export default function BossMHesapHareketleriPage() {
  const router = useRouter()
  const [filters, setFilters] = useState<HareketFilters>(DEFAULT_HAREKET_FILTERS)
  const [ready, setReady] = useState(false)
  const [searchText, setSearchText] = useState('')
  const [pageData, setPageData] = useState<HareketPage | null>(null)
  const [items, setItems] = useState<HareketItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [waitingSession, setWaitingSession] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)
  const [rangeOpen, setRangeOpen] = useState(false)
  const [selected, setSelected] = useState<HareketItem | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [cariPayOpen, setCariPayOpen] = useState(false)
  const [partyName, setPartyName] = useState('')
  const seq = useRef(0)

  const { data: accData } = useBossLoad(loadAccountsPage, { accounts: [], source: 'mock' })
  const accounts = accData.accounts
  const account = accounts.find((a) => a.id === filters.accountId) ?? null

  // URL'den ilk filtreler
  useEffect(() => {
    const f = readFiltersFromUrl()
    const sp = new URLSearchParams(window.location.search)
    setPartyName(sp.get('ad') ?? '')
    if (sp.get('islem') === '1' && (f.customerId || f.supplierId)) setCariPayOpen(true)
    setFilters(f)
    setSearchText(f.q)
    setReady(true)
  }, [])

  // Arama: yazmayı bitirince uygula
  useEffect(() => {
    if (!ready) return
    const t = setTimeout(() => {
      setFilters((f) => (f.q === searchText ? f : { ...f, q: searchText }))
    }, 380)
    return () => clearTimeout(t)
  }, [searchText, ready])

  const load = useCallback(
    async (f: HareketFilters, page: number) => {
      const my = ++seq.current
      if (!readNativeSession()?.token) {
        setWaitingSession(true)
        setLoading(true)
        return
      }
      setWaitingSession(false)
      if (page === 1) setLoading(true)
      else setLoadingMore(true)
      setError(null)
      const res = await fetchHareketler(f, page, PAGE_SIZE)
      if (my !== seq.current) return
      setLoading(false)
      setLoadingMore(false)
      if (!res.ok) {
        setError(res.error)
        if (page === 1) {
          setItems([])
          setPageData(null)
        }
        return
      }
      setPageData(res.data)
      setItems((prev) => (page === 1 ? res.data.items : [...prev, ...res.data.items]))
    },
    [],
  )

  useEffect(() => {
    if (!ready) return
    writeFiltersToUrl(filters)
    void load(filters, 1)
  }, [filters, ready, load])

  // Oturum uygulamadan sonradan gelirse yeniden yükle
  const filtersRef = useRef(filters)
  filtersRef.current = filters
  useEffect(
    () =>
      onNativeSession(() => {
        void load(filtersRef.current, 1)
      }),
    [load],
  )

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2400)
    return () => clearTimeout(t)
  }, [toast])

  const patch = (p: Partial<HareketFilters>) => setFilters((f) => ({ ...f, ...p }))

  const rangeKey = rangeKeyOf(filters.from, filters.to)
  const rangeLabel =
    rangeKey === 'custom'
      ? filters.from && filters.to && filters.from === filters.to
        ? formatYmdTR(filters.from)
        : `${filters.from ? formatYmdTR(filters.from) : '…'} – ${filters.to ? formatYmdTR(filters.to) : '…'}`
      : HAREKET_RANGES.find((r) => r.id === rangeKey)?.label ?? 'Tüm zamanlar'

  const adv = advancedCount(filters)
  const anyFilter =
    Boolean(filters.q || filters.kind || filters.from || filters.to) || adv > 0

  const party: CariParty | null = filters.customerId ? 'customer' : filters.supplierId ? 'supplier' : null
  const partyId = filters.customerId || filters.supplierId

  /** Cari ekstrede yürüyen bakiye: dönem sonundan geriye (yalnız yeni → eski tarih sırasında). */
  const viewItems = useMemo(() => {
    if (!party) return items
    const close = pageData?.closingBalance
    if (close == null || filters.sortBy !== 'occurredAt' || filters.sortDir !== 'desc') {
      return items.map((h) => ({ ...h, runningBalance: null }))
    }
    let run = close
    return items.map((h) => {
      const row = { ...h, runningBalance: run }
      run -= h.cariSigned
      return row
    })
  }, [items, party, pageData?.closingBalance, filters.sortBy, filters.sortDir])

  const groups = useMemo(() => {
    const val = (h: HareketItem) => (party ? h.cariSigned : h.signed)
    const out: Array<{ day: string; items: HareketItem[]; net: number }> = []
    if (filters.sortBy !== 'occurredAt') {
      return [{ day: '', items: viewItems, net: viewItems.reduce((a, h) => a + val(h), 0) }]
    }
    for (const h of viewItems) {
      const last = out[out.length - 1]
      if (last && last.day === h.day) {
        last.items.push(h)
        last.net += val(h)
      } else {
        out.push({ day: h.day, items: [h], net: val(h) })
      }
    }
    return out
  }, [viewItems, filters.sortBy, party])

  const total = pageData?.total ?? 0
  const hasMore = items.length < total && items.length > 0
  const addHref = `/boss-m/kasa/hareket${filters.accountId ? `?accountId=${encodeURIComponent(filters.accountId)}` : ''}`

  async function shareList() {
    const head = [
      party ? `${partyName || 'Cari'} hesap ekstresi` : account ? `${account.name} hareketleri` : 'Hesap hareketleri',
      rangeLabel,
      party && pageData?.closingBalance != null ? `Bakiye ${money(Math.abs(pageData.closingBalance))} (${pageData.closingBalance >= 0 ? 'size borçlu' : 'siz borçlusunuz'})` : '',
      !party && pageData ? `Giriş ${money(pageData.periodIn)} · Çıkış ${money(pageData.periodOut)} · Net ${money(pageData.periodIn - pageData.periodOut)}` : '',
    ]
      .filter(Boolean)
      .join('\n')
    const lines = items
      .slice(0, 200)
      .map((h) => `${formatYmdTR(h.day)} ${h.time} · ${hareketTitle(h)} · ${signedMoney(h, party)}`)
    const r = await shareOrCopy(`${head}\n\n${lines.join('\n')}`)
    if (r === 'copied') setToast('Liste panoya kopyalandı')
    else if (r === 'failed') setToast('Paylaşılamadı')
  }

  return (
    <main className="flex flex-col gap-3 pb-28">
      <BossMPageHeader
        title={party ? partyName || 'Cari ekstre' : account ? account.name : 'Hesap hareketleri'}
        subtitle={party ? (party === 'customer' ? 'Müşteri hesap ekstresi' : 'Tedarikçi hesap ekstresi') : account ? 'Hesap hareketleri' : 'Tüm hesaplar'}
        showBack
        trailing={
          <>
            <button
              type="button"
              aria-label="Listeyi paylaş"
              onClick={shareList}
              disabled={items.length === 0}
              className="flex h-10 w-10 items-center justify-center rounded-full text-primary active:bg-surface-2 disabled:opacity-40"
            >
              <Share2 size={20} />
            </button>
            <button
              type="button"
              aria-label="Yenile"
              onClick={() => void load(filters, 1)}
              className="flex h-10 w-10 items-center justify-center rounded-full text-primary active:bg-surface-2"
            >
              <RefreshCw size={19} className={cn(loading && !waitingSession && 'animate-spin')} />
            </button>
          </>
        }
      />

      {/* Hesap seçimi */}
      {!party && accounts.length > 0 ? (
        <ChipRow
          options={[{ id: '', label: 'Tüm hesaplar' }, ...accounts.map((a) => ({ id: a.id, label: a.name }))]}
          value={filters.accountId}
          onChange={(id) => patch({ accountId: id })}
        />
      ) : null}

      {/* Özet */}
      <SummaryCard
        data={pageData}
        loading={loading}
        hasAccount={Boolean(filters.accountId)}
        balance={account ? parseDisplayMoneyTR(account.balance) : null}
        rangeLabel={rangeLabel}
        party={party}
      />

      {/* Arama */}
      <div className="mx-4 flex h-12 items-center gap-2.5 rounded-xl bg-surface-2 px-3.5">
        <Search size={18} className="shrink-0 text-muted-foreground" />
        <input
          type="search"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="Açıklama, cari, tutar ara"
          enterKeyHint="search"
          className="min-w-0 flex-1 bg-transparent text-[0.92rem] text-foreground outline-none placeholder:text-muted-foreground"
        />
        {searchText ? (
          <button
            type="button"
            onClick={() => setSearchText('')}
            aria-label="Aramayı temizle"
            className="flex !h-8 !min-h-0 !w-8 !min-w-0 items-center justify-center rounded-full text-muted-foreground active:bg-surface-3"
          >
            <X size={16} />
          </button>
        ) : null}
      </div>

      {/* Tarih + filtre */}
      <div className="flex gap-2 px-4">
        <button
          type="button"
          onClick={() => {
            bossHaptic('light')
            setRangeOpen(true)
          }}
          className="flex min-h-[2.6rem] min-w-0 flex-1 items-center gap-2 rounded-xl bg-card px-3 text-left shadow-[var(--boss-shadow-card)] active:bg-surface-2"
        >
          <CalendarDays size={17} className="shrink-0 text-primary" />
          <span className="truncate text-[0.84rem] font-semibold text-foreground">{rangeLabel}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            bossHaptic('light')
            setFilterOpen(true)
          }}
          className="relative flex min-h-[2.6rem] items-center gap-1.5 rounded-xl bg-card px-3 text-[0.84rem] font-semibold text-foreground shadow-[var(--boss-shadow-card)] active:bg-surface-2"
        >
          <SlidersHorizontal size={17} className="text-primary" />
          Filtre
          {adv > 0 ? (
            <span className="ml-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[0.68rem] font-bold text-primary-foreground">
              {adv}
            </span>
          ) : null}
        </button>
      </div>

      <ChipRow options={kindOptionsFor(party)} value={filters.kind} onChange={(id) => patch({ kind: id })} />

      {anyFilter ? (
        <div className="flex items-center justify-between px-5 text-[0.78rem]">
          <span className="text-muted-foreground">
            {loading ? 'Aranıyor…' : `${total.toLocaleString('tr-TR')} hareket bulundu`}
          </span>
          <button
            type="button"
            onClick={() => {
              setSearchText('')
              setFilters({
                ...DEFAULT_HAREKET_FILTERS,
                accountId: filters.accountId,
                customerId: filters.customerId,
                supplierId: filters.supplierId,
              })
            }}
            className="!min-h-0 font-semibold text-primary"
          >
            Filtreleri temizle
          </button>
        </div>
      ) : null}

      {error ? (
        <div className="mx-4 flex items-start gap-2.5 rounded-xl bg-danger/10 px-3.5 py-3 text-[0.84rem] text-danger" role="alert">
          <AlertTriangle size={17} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Hareketler yüklenemedi</p>
            <p className="mt-0.5 break-words opacity-90">{error}</p>
          </div>
          <button type="button" onClick={() => void load(filters, 1)} className="!min-h-0 shrink-0 font-semibold underline">
            Tekrar dene
          </button>
        </div>
      ) : null}

      {loading ? (
        <BossMSkeletonList rows={6} />
      ) : !error && items.length === 0 ? (
        <BossMEmptyState
          icon={Inbox}
          title={anyFilter ? 'Bu filtrelerle hareket yok' : 'Henüz hareket yok'}
          description={anyFilter ? 'Tarih aralığını genişletin veya filtreleri temizleyin.' : 'Para girişi, çıkışı veya gider eklediğinizde burada görünür.'}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {groups.map((g, gi) => (
            <div key={`${g.day}-${gi}`}>
              {g.day ? (
                <div className="flex items-baseline justify-between px-5 pb-1.5">
                  <p className="text-[0.78rem] font-semibold uppercase tracking-wide text-muted-foreground">
                    {formatDayHeaderTR(g.day)}
                  </p>
                  <p
                    className={cn(
                      'text-[0.78rem] font-semibold tabular-nums',
                      Math.abs(g.net) < 0.009
                        ? 'text-muted-foreground'
                        : party
                          ? cariIncreasesDebt(party, g.net)
                            ? 'text-danger'
                            : 'text-success'
                          : g.net > 0
                            ? 'text-success'
                            : 'text-danger',
                    )}
                  >
                    {g.net > 0 ? '+' : g.net < 0 ? '−' : ''}
                    {money(Math.abs(g.net))}
                  </p>
                </div>
              ) : null}
              <ListGroup className="mx-4">
                {g.items.map((h) => (
                  <HareketRow
                    key={h.id}
                    h={h}
                    showAccount={!filters.accountId}
                    party={party}
                    showDate={!g.day}
                    onClick={() => setSelected(h)}
                  />
                ))}
              </ListGroup>
            </div>
          ))}

          {hasMore ? (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void load(filters, (pageData?.page ?? 1) + 1)}
              className="mx-4 min-h-[2.9rem] rounded-xl bg-card text-[0.88rem] font-semibold text-primary shadow-[var(--boss-shadow-card)] active:bg-surface-2 disabled:opacity-60"
            >
              {loadingMore ? 'Yükleniyor…' : `Daha fazla göster (${(total - items.length).toLocaleString('tr-TR')} kaldı)`}
            </button>
          ) : items.length > 0 ? (
            <p className="text-center text-[0.76rem] text-muted-foreground">{items.length.toLocaleString('tr-TR')} hareketin tamamı gösteriliyor</p>
          ) : null}
        </div>
      )}

      {/* Ekle */}
      {party ? (
        <button
          type="button"
          onClick={() => {
            bossHaptic('medium')
            setCariPayOpen(true)
          }}
          className="boss-press fixed bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] right-4 z-30 flex h-14 items-center gap-2 rounded-full bg-primary px-5 text-[0.95rem] font-semibold text-primary-foreground shadow-[var(--boss-shadow-float)]"
        >
          <Plus size={20} strokeWidth={2.4} />
          {party === 'customer' ? 'Tahsilat al' : 'Ödeme yap'}
        </button>
      ) : (
        <Link
          href={addHref}
          prefetch
          onClick={() => bossHaptic('medium')}
          className="boss-press fixed bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] right-4 z-30 flex h-14 items-center gap-2 rounded-full bg-primary px-5 text-[0.95rem] font-semibold text-primary-foreground shadow-[var(--boss-shadow-float)]"
        >
          <Plus size={20} strokeWidth={2.4} />
          Hareket ekle
        </Link>
      )}

      {party && partyId ? (
        <CariPaySheet
          open={cariPayOpen}
          party={party}
          partyId={partyId}
          partyName={partyName}
          accounts={accounts}
          onClose={() => setCariPayOpen(false)}
          onDone={(msg) => {
            setCariPayOpen(false)
            setToast(msg)
            void load(filters, 1)
          }}
        />
      ) : null}

      {toast ? (
        <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+9.5rem)] z-40 flex justify-center px-6">
          <p className="rounded-full bg-foreground px-4 py-2 text-[0.84rem] font-medium text-background shadow-[var(--boss-shadow-float)]">{toast}</p>
        </div>
      ) : null}

      <RangeSheet
        open={rangeOpen}
        from={filters.from}
        to={filters.to}
        onClose={() => setRangeOpen(false)}
        onApply={(from, to) => {
          patch({ from, to })
          setRangeOpen(false)
        }}
      />

      <FilterSheet
        open={filterOpen}
        value={filters}
        onClose={() => setFilterOpen(false)}
        onApply={(f) => {
          setFilters(f)
          setFilterOpen(false)
        }}
      />

      <DetailSheet
        item={selected}
        party={party}
        onClose={() => setSelected(null)}
        onChanged={(msg) => {
          setSelected(null)
          setToast(msg)
          void load(filters, 1)
        }}
        onDuplicate={(h) => {
          if (party) {
            setSelected(null)
            setCariPayOpen(true)
            return
          }
          const type = h.type === 'CASH_OUT' ? 'cikis' : h.type === 'EXPENSE' ? 'gider' : h.type.startsWith('TRANSFER') ? 'transfer' : 'giris'
          router.push(`/boss-m/kasa/hareket?type=${type}${h.accountId ? `&accountId=${encodeURIComponent(h.accountId)}` : ''}`)
        }}
        onShare={async (h) => {
          const r = await shareOrCopy(shareText(h, party))
          if (r === 'copied') setToast('Panoya kopyalandı')
          else if (r === 'failed') setToast('Paylaşılamadı')
        }}
      />
    </main>
  )
}

/* ── Parçalar ─────────────────────────────────────────────────────────────── */

function SummaryCard({
  data,
  loading,
  hasAccount,
  balance,
  rangeLabel,
  party,
}: {
  data: HareketPage | null
  loading: boolean
  hasAccount: boolean
  balance: number | null
  rangeLabel: string
  party: CariParty | null
}) {
  if (loading && !data) return <BossMSkeletonCard />
  if (party) {
    const inn = data?.periodIn ?? 0
    const out = data?.periodOut ?? 0
    // Panel cariPeriodDebitCredit: müşteride giriş = borç, tedarikçide çıkış = borç.
    const debit = party === 'customer' ? inn : out
    const credit = party === 'customer' ? out : inn
    const close = data?.closingBalance ?? null
    return (
      <div className="mx-4 rounded-2xl bg-card p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[0.8rem] text-muted-foreground">Güncel bakiye</p>
          <p className="text-[0.8rem] text-muted-foreground">{rangeLabel}</p>
        </div>
        {close != null ? (
          <>
            <p
              className={cn(
                'mt-1 text-[2rem] font-bold leading-tight tabular-nums',
                Math.abs(close) < 0.009 ? 'text-foreground' : close > 0 ? 'text-success' : 'text-danger',
              )}
            >
              {money(Math.abs(close))}
            </p>
            <p className="text-[0.82rem] text-muted-foreground">
              {Math.abs(close) < 0.009 ? 'Açık bakiye yok' : close > 0 ? 'Size borçlu (alacağınız)' : 'Siz borçlusunuz'}
            </p>
          </>
        ) : null}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Stat label="Borç" value={statMoney(debit)} tone="text-foreground" />
          <Stat label="Alacak" value={statMoney(credit)} tone="text-foreground" />
        </div>
        {data && data.openingBalance != null ? (
          <p className="mt-3 border-t border-border/70 pt-3 text-[0.8rem] text-muted-foreground">
            Dönem başı bakiye <span className="font-semibold text-foreground tabular-nums">{money(data.openingBalance)}</span>
          </p>
        ) : null}
      </div>
    )
  }
  const inn = data?.periodIn ?? 0
  const out = data?.periodOut ?? 0
  const net = inn - out
  return (
    <div className="mx-4 rounded-2xl bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[0.8rem] text-muted-foreground">{rangeLabel}</p>
        {hasAccount && balance != null ? (
          <p className="text-[0.8rem] text-muted-foreground">
            Güncel bakiye <span className="font-semibold text-foreground tabular-nums">{money(balance)}</span>
          </p>
        ) : null}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Stat label="Giriş" value={statMoney(inn)} tone="text-success" />
        <Stat label="Çıkış" value={statMoney(out)} tone="text-danger" />
        <Stat label="Net" value={`${net > 0 ? '+' : net < 0 ? '−' : ''}${statMoney(Math.abs(net))}`} tone={net >= 0 ? 'text-foreground' : 'text-danger'} />
      </div>
      {hasAccount && data && data.openingBalance != null ? (
        <div className="mt-3 flex items-center justify-between border-t border-border/70 pt-3 text-[0.8rem]">
          <span className="text-muted-foreground">
            Dönem başı <span className="font-semibold text-foreground tabular-nums">{money(data.openingBalance)}</span>
          </span>
          {data.closingBalance != null ? (
            <span className="text-muted-foreground">
              Dönem sonu <span className="font-semibold text-foreground tabular-nums">{money(data.closingBalance)}</span>
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-surface-2 px-2.5 py-2">
      <p className="text-[0.7rem] text-muted-foreground">{label}</p>
      <p className={cn('truncate text-[0.88rem] font-bold tabular-nums', tone)}>{value}</p>
    </div>
  )
}

function HareketRow({
  h,
  showAccount,
  showDate,
  onClick,
  party,
}: {
  h: HareketItem
  showAccount: boolean
  showDate: boolean
  onClick: () => void
  party: CariParty | null
}) {
  const m = directionMeta(h, party)
  const sub = hareketSubtitle(h, showAccount)
  return (
    <button
      type="button"
      onClick={() => {
        bossHaptic('light')
        onClick()
      }}
      className="flex min-h-[3.6rem] w-full items-center gap-3 px-4 py-2.5 text-left active:bg-surface-2"
    >
      <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-[0.7rem]', TONE_SOFT[m.tone])}>
        <m.icon size={18} strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.92rem] font-medium leading-snug text-foreground">{hareketTitle(h)}</span>
        <span className="mt-0.5 block truncate text-[0.74rem] leading-snug text-muted-foreground">
          {showDate ? `${formatYmdTR(h.day)} ` : ''}
          {sub}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <span className={cn('text-[0.92rem] font-semibold tabular-nums', m.text)}>{signedMoney(h, party)}</span>
        {h.runningBalance != null ? (
          <span className="text-[0.68rem] text-muted-foreground tabular-nums">Bakiye {money(h.runningBalance)}</span>
        ) : null}
      </span>
    </button>
  )
}

function RangeSheet({
  open,
  from,
  to,
  onClose,
  onApply,
}: {
  open: boolean
  from: string
  to: string
  onClose: () => void
  onApply: (from: string, to: string) => void
}) {
  const [custom, setCustom] = useState(false)
  const [f, setF] = useState(from)
  const [t, setT] = useState(to)
  useEffect(() => {
    if (!open) return
    setF(from)
    setT(to)
    setCustom(rangeKeyOf(from, to) === 'custom')
  }, [open, from, to])
  const current = rangeKeyOf(from, to)

  return (
    <BossMBottomSheet
      open={open}
      title="Tarih aralığı"
      onClose={onClose}
      footer={
        custom ? (
          <button
            type="button"
            onClick={() => {
              const a = f && t && f > t ? t : f
              const b = f && t && f > t ? f : t
              onApply(a, b)
            }}
            className="min-h-[3rem] w-full rounded-xl bg-primary text-[0.95rem] font-semibold text-primary-foreground"
          >
            Uygula
          </button>
        ) : undefined
      }
    >
      <ListGroup>
        {HAREKET_RANGES.map((r) => {
          const on = r.id === 'custom' ? custom : !custom && current === r.id
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                bossHaptic('selection')
                if (r.id === 'custom') {
                  setCustom(true)
                  if (!f && !t) {
                    const x = rangeFor('month')
                    setF(x.from)
                    setT(x.to)
                  }
                  return
                }
                const x = rangeFor(r.id as HareketRangeKey)
                onApply(x.from, x.to)
              }}
              className="flex min-h-[3.1rem] w-full items-center justify-between px-4 text-left text-[0.92rem] font-medium text-foreground active:bg-surface-2"
            >
              {r.label}
              {r.id !== 'custom' && r.id !== 'all' ? (
                <span className="text-[0.76rem] text-muted-foreground">
                  {(() => {
                    const x = rangeFor(r.id as HareketRangeKey)
                    return x.from === x.to ? formatYmdTR(x.from) : `${formatYmdTR(x.from)} – ${formatYmdTR(x.to)}`
                  })()}
                </span>
              ) : null}
              {on ? <span className="ml-2 h-2.5 w-2.5 shrink-0 rounded-full bg-primary" /> : null}
            </button>
          )
        })}
      </ListGroup>
      {custom ? (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-[0.78rem] font-medium text-muted-foreground">Başlangıç</span>
            <input
              type="date"
              value={f}
              onChange={(e) => setF(e.target.value)}
              className="h-12 rounded-xl bg-surface-2 px-3 text-[0.92rem] text-foreground outline-none"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[0.78rem] font-medium text-muted-foreground">Bitiş</span>
            <input
              type="date"
              value={t}
              onChange={(e) => setT(e.target.value)}
              className="h-12 rounded-xl bg-surface-2 px-3 text-[0.92rem] text-foreground outline-none"
            />
          </label>
        </div>
      ) : null}
    </BossMBottomSheet>
  )
}

function FilterSheet({
  open,
  value,
  onClose,
  onApply,
}: {
  open: boolean
  value: HareketFilters
  onClose: () => void
  onApply: (f: HareketFilters) => void
}) {
  const [draft, setDraft] = useState(value)
  const [cats, setCats] = useState<Array<{ id: string; label: string }> | null>(null)
  const [catQuery, setCatQuery] = useState('')

  useEffect(() => {
    if (!open) return
    setDraft(value)
    setCatQuery('')
    if (cats == null) {
      void loadExpenseCategories().then((c) => setCats(flattenExpenseCategoryOptions(c)))
    }
  }, [open, value, cats])

  const shownCats = (cats ?? []).filter((c) => !catQuery.trim() || c.label.toLocaleLowerCase('tr').includes(catQuery.trim().toLocaleLowerCase('tr')))
  const set = (p: Partial<HareketFilters>) => setDraft((d) => ({ ...d, ...p }))

  return (
    <BossMBottomSheet
      open={open}
      title="Filtre ve sıralama"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() =>
              setDraft({
                ...draft,
                amountMin: '',
                amountMax: '',
                expenseCategoryId: '',
                sortBy: 'occurredAt',
                sortDir: 'desc',
                collapsePos: true,
              })
            }
            className="min-h-[3rem] flex-1 rounded-xl bg-surface-2 text-[0.92rem] font-semibold text-foreground"
          >
            Sıfırla
          </button>
          <button
            type="button"
            onClick={() => onApply(draft)}
            className="min-h-[3rem] flex-[2] rounded-xl bg-primary text-[0.95rem] font-semibold text-primary-foreground"
          >
            Uygula
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <section>
          <p className="mb-2 text-[0.8rem] font-semibold text-muted-foreground">Sırala</p>
          <Segmented options={SORT_OPTIONS} value={draft.sortBy} onChange={(id) => set({ sortBy: id })} />
          <Segmented
            className="mt-2"
            options={[
              { id: 'desc', label: draft.sortBy === 'occurredAt' ? 'Yeniden eskiye' : draft.sortBy === 'amount' ? 'Büyükten küçüğe' : 'Z → A' },
              { id: 'asc', label: draft.sortBy === 'occurredAt' ? 'Eskiden yeniye' : draft.sortBy === 'amount' ? 'Küçükten büyüğe' : 'A → Z' },
            ]}
            value={draft.sortDir}
            onChange={(id) => set({ sortDir: id as 'asc' | 'desc' })}
          />
        </section>

        <section>
          <p className="mb-2 text-[0.8rem] font-semibold text-muted-foreground">Tutar aralığı</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-surface-2 px-3 py-2">
              <p className="text-[0.7rem] text-muted-foreground">En az</p>
              <BossMMoneyInput value={draft.amountMin} onChange={(v) => set({ amountMin: v })} inputClassName="!text-[1.1rem]" />
            </div>
            <div className="rounded-xl bg-surface-2 px-3 py-2">
              <p className="text-[0.7rem] text-muted-foreground">En çok</p>
              <BossMMoneyInput value={draft.amountMax} onChange={(v) => set({ amountMax: v })} inputClassName="!text-[1.1rem]" />
            </div>
          </div>
        </section>

        <section>
          <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3.5 py-3">
            <div className="min-w-0">
              <p className="text-[0.9rem] font-medium text-foreground">POS satışlarını grupla</p>
              <p className="text-[0.74rem] text-muted-foreground">Aynı gün art arda satışlar tek satırda toplanır</p>
            </div>
            <BossMSwitch checked={draft.collapsePos} onChange={(v: boolean) => set({ collapsePos: v })} />
          </div>
        </section>

        <section>
          <p className="mb-2 text-[0.8rem] font-semibold text-muted-foreground">Gider kategorisi</p>
          {cats == null ? (
            <p className="text-[0.82rem] text-muted-foreground">Yükleniyor…</p>
          ) : cats.length === 0 ? (
            <p className="text-[0.82rem] text-muted-foreground">Tanımlı gider kategorisi yok.</p>
          ) : (
            <>
              {cats.length > 8 ? (
                <input
                  type="search"
                  value={catQuery}
                  onChange={(e) => setCatQuery(e.target.value)}
                  placeholder="Kategori ara"
                  className="mb-2 h-11 w-full rounded-xl bg-surface-2 px-3.5 text-[0.9rem] text-foreground outline-none placeholder:text-muted-foreground"
                />
              ) : null}
              <div className="flex flex-wrap gap-2">
                <CatChip on={!draft.expenseCategoryId} label="Tümü" onClick={() => set({ expenseCategoryId: '' })} />
                {shownCats.map((c) => (
                  <CatChip
                    key={c.id}
                    on={draft.expenseCategoryId === c.id}
                    label={c.label}
                    onClick={() => set({ expenseCategoryId: c.id })}
                  />
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </BossMBottomSheet>
  )
}

function CatChip({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={() => {
        bossHaptic('selection')
        onClick()
      }}
      className={cn(
        'min-h-[2.2rem] max-w-full truncate rounded-full px-3.5 text-[0.8rem] font-semibold',
        on ? 'bg-foreground text-background' : 'bg-surface-2 text-ink-soft',
      )}
    >
      {label}
    </button>
  )
}

function DetailRow({ label, value }: { label: string; value: string }) {
  if (!value) return null
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-2.5">
      <span className="shrink-0 text-[0.84rem] text-muted-foreground">{label}</span>
      <span className="min-w-0 break-words text-right text-[0.88rem] font-medium text-foreground">{value}</span>
    </div>
  )
}

function DetailSheet({
  item,
  party,
  onClose,
  onChanged,
  onDuplicate,
  onShare,
}: {
  item: HareketItem | null
  party: CariParty | null
  onClose: () => void
  onChanged: (msg: string) => void
  onDuplicate: (h: HareketItem) => void
  onShare: (h: HareketItem) => void
}) {
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view')
  const [amount, setAmount] = useState('')
  const [when, setWhen] = useState('')
  const [desc, setDesc] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!item) return
    setMode('view')
    setAmount(String(item.amount).replace('.', ','))
    setWhen(isoToLocalInput(item.occurredAt))
    setDesc(item.description)
    setErr(null)
    setBusy(false)
  }, [item])

  if (!item) return null
  const h = item
  const m = directionMeta(h, party)

  async function save() {
    const n = parseMoneyTR(amount)
    if (!(n > 0)) {
      setErr('Geçerli bir tutar girin.')
      return
    }
    setBusy(true)
    setErr(null)
    const res = await updateHareket(h.id, {
      amount: n,
      occurredAt: when || undefined,
      description: desc.trim() || null,
    })
    setBusy(false)
    if (!res.ok) {
      setErr(res.error ?? 'Kaydedilemedi.')
      return
    }
    bossHaptic('medium')
    onChanged('Hareket güncellendi')
  }

  async function remove() {
    setBusy(true)
    setErr(null)
    const res = await deleteHareket(h.id)
    setBusy(false)
    if (!res.ok) {
      setErr(res.error ?? 'Silinemedi.')
      return
    }
    bossHaptic('medium')
    onChanged('Hareket silindi')
  }

  const footer =
    mode === 'edit' ? (
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => setMode('view')} className="min-h-[3rem] flex-1 rounded-xl bg-surface-2 text-[0.92rem] font-semibold text-foreground">
          Vazgeç
        </button>
        <button type="button" disabled={busy} onClick={save} className="min-h-[3rem] flex-[2] rounded-xl bg-primary text-[0.95rem] font-semibold text-primary-foreground disabled:opacity-60">
          {busy ? 'Kaydediliyor…' : 'Kaydet'}
        </button>
      </div>
    ) : mode === 'delete' ? (
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => setMode('view')} className="min-h-[3rem] flex-1 rounded-xl bg-surface-2 text-[0.92rem] font-semibold text-foreground">
          Vazgeç
        </button>
        <button type="button" disabled={busy} onClick={remove} className="min-h-[3rem] flex-[2] rounded-xl bg-danger text-[0.95rem] font-semibold text-danger-foreground disabled:opacity-60">
          {busy ? 'Siliniyor…' : 'Evet, sil'}
        </button>
      </div>
    ) : (
      <div className="grid grid-cols-4 gap-2">
        <SheetAction icon={Pencil} label="Düzenle" disabled={!h.editable} onClick={() => setMode('edit')} />
        <SheetAction icon={Trash2} label="Sil" tone="bad" disabled={!h.deletable} onClick={() => setMode('delete')} />
        <SheetAction icon={Copy} label={party === 'customer' ? 'Tahsilat al' : party === 'supplier' ? 'Ödeme yap' : 'Benzerini ekle'} onClick={() => onDuplicate(h)} />
        <SheetAction icon={Share2} label="Paylaş" onClick={() => onShare(h)} />
      </div>
    )

  return (
    <BossMBottomSheet open title={h.typeLabel} subtitle={`${formatYmdTR(h.day)} · ${h.time}`} onClose={onClose} footer={footer}>
      <div className="flex flex-col items-center gap-1 pb-4 pt-1">
        <span className={cn('flex h-12 w-12 items-center justify-center rounded-2xl', TONE_SOFT[m.tone])}>
          <m.icon size={24} />
        </span>
        <p className={cn('mt-1 text-[2rem] font-bold tabular-nums leading-tight', m.text)}>{signedMoney(h, party)}</p>
        <p className="max-w-full truncate px-4 text-center text-[0.9rem] text-ink-soft">{hareketTitle(h)}</p>
      </div>

      {err ? (
        <p className="mb-3 rounded-xl bg-danger/10 px-3 py-2 text-[0.84rem] text-danger" role="alert">
          {err}
        </p>
      ) : null}

      {mode === 'edit' ? (
        <div className="flex flex-col gap-3">
          <div className="rounded-xl bg-surface-2 px-3.5 py-2.5">
            <p className="text-[0.74rem] text-muted-foreground">Tutar</p>
            <BossMMoneyInput value={amount} onChange={setAmount} />
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="text-[0.78rem] font-medium text-muted-foreground">Tarih ve saat</span>
            <input
              type="datetime-local"
              value={when}
              onChange={(e) => setWhen(e.target.value)}
              className="h-12 rounded-xl bg-surface-2 px-3 text-[0.92rem] text-foreground outline-none"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[0.78rem] font-medium text-muted-foreground">Açıklama</span>
            <textarea
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              rows={3}
              className="rounded-xl bg-surface-2 px-3 py-2.5 text-[0.92rem] text-foreground outline-none"
            />
          </label>
        </div>
      ) : mode === 'delete' ? (
        <div className="rounded-xl bg-danger/10 px-4 py-3 text-[0.88rem] text-danger">
          Bu hareket silinecek ve hesap bakiyesi buna göre değişecek.
          {h.type.startsWith('TRANSFER') ? ' Transferin karşı hesaptaki kaydı da silinir.' : ''} Bu işlem geri alınamaz.
        </div>
      ) : (
        <>
          <ListGroup>
            <DetailRow label="Tür" value={h.typeLabel} />
            <DetailRow label="Hesap" value={h.accountName} />
            <DetailRow label={h.direction === 'in' ? 'Gönderen hesap' : 'Alan hesap'} value={h.counterpartName} />
            <DetailRow label="Müşteri" value={h.customerName} />
            <DetailRow label="Tedarikçi" value={h.supplierName} />
            <DetailRow label="Personel" value={h.personnelName} />
            <DetailRow label="Ödeme" value={h.paymentMethod} />
            <DetailRow label="Durum" value={h.type === 'EXPENSE' ? (h.expensePending ? 'Ödenecek' : 'Ödendi') : ''} />
            <DetailRow label="Açıklama" value={h.posCount > 1 ? '' : h.description} />
            <DetailRow label="Bakiye (sonrası)" value={h.runningBalance != null ? money(h.runningBalance) : ''} />
            <DetailRow label="Kaydeden" value={h.createdBy} />
          </ListGroup>
          {h.posMembers.length > 1 ? (
            <>
              <p className="mb-1.5 mt-4 px-1 text-[0.78rem] font-semibold uppercase tracking-wide text-muted-foreground">
                {h.posMembers.length} satış
              </p>
              <ListGroup>
                {h.posMembers.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[0.86rem]">
                    <span className="min-w-0 truncate text-muted-foreground">
                      {isoToLocalInput(p.occurredAt).slice(11)} {p.label ? `· ${p.label}` : ''}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-success">+{money(p.amount)}</span>
                  </div>
                ))}
              </ListGroup>
            </>
          ) : null}
          {!h.editable && h.deletable ? (
            <p className="mt-3 px-1 text-[0.76rem] text-muted-foreground">
              Transfer düzenlenemez; yanlışsa silip yeniden ekleyin (karşı hesaptaki kayıt da silinir).
            </p>
          ) : null}
          {!h.editable && !h.deletable ? (
            <p className="mt-3 px-1 text-[0.76rem] text-muted-foreground">
              Bu hareket satış, cari veya fatura kaydından otomatik oluştu; değiştirmek için kaynağındaki kaydı düzenleyin.
            </p>
          ) : null}
        </>
      )}
    </BossMBottomSheet>
  )
}

function SheetAction({
  icon: Icon,
  label,
  onClick,
  disabled,
  tone = 'primary',
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  disabled?: boolean
  tone?: BossTone
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        bossHaptic('light')
        onClick()
      }}
      className="flex flex-col items-center gap-1.5 rounded-xl py-1.5 disabled:opacity-35"
    >
      <span className={cn('flex h-11 w-11 items-center justify-center rounded-full', TONE_SOFT[tone])}>
        <Icon size={19} />
      </span>
      <span className="text-center text-[0.72rem] font-medium leading-tight text-ink-soft">{label}</span>
    </button>
  )
}

function CariPaySheet({
  open,
  party,
  partyId,
  partyName,
  accounts,
  onClose,
  onDone,
}: {
  open: boolean
  party: CariParty
  partyId: string
  partyName: string
  accounts: Account[]
  onClose: () => void
  onDone: (msg: string) => void
}) {
  const [accountId, setAccountId] = useState('')
  const [amount, setAmount] = useState('')
  const [when, setWhen] = useState('')
  const [desc, setDesc] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setAccountId((prev) => (prev && accounts.some((a) => a.id === prev) ? prev : accounts[0]?.id ?? ''))
    setAmount('')
    setWhen(isoToLocalInput(new Date().toISOString()))
    setDesc('')
    setErr(null)
    setBusy(false)
  }, [open, accounts])

  const title = party === 'customer' ? 'Tahsilat al' : 'Ödeme yap'

  async function save() {
    const n = parseMoneyTR(amount)
    if (!(n > 0)) {
      setErr('Geçerli bir tutar girin.')
      return
    }
    if (!accountId) {
      setErr(party === 'customer' ? 'Paranın girdiği kasa veya bankayı seçin.' : 'Ödemenin çıktığı kasa veya bankayı seçin.')
      return
    }
    setBusy(true)
    setErr(null)
    const res = await postCariMovement({
      party,
      partyId,
      partyName: partyName || undefined,
      accountId,
      amount: n,
      description: desc,
      occurredAt: when || undefined,
    })
    setBusy(false)
    if (!res.ok) {
      setErr(res.error ?? 'Kaydedilemedi.')
      return
    }
    bossHaptic('medium')
    onDone(party === 'customer' ? 'Tahsilat kaydedildi' : 'Ödeme kaydedildi')
  }

  return (
    <BossMBottomSheet
      open={open}
      title={title}
      subtitle={partyName || undefined}
      onClose={onClose}
      footer={
        <button
          type="button"
          disabled={busy}
          onClick={save}
          className="min-h-[3rem] w-full rounded-xl bg-primary text-[0.95rem] font-semibold text-primary-foreground disabled:opacity-60"
        >
          {busy ? 'Kaydediliyor…' : title}
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        {err ? (
          <p className="rounded-xl bg-danger/10 px-3 py-2 text-[0.84rem] text-danger" role="alert">
            {err}
          </p>
        ) : null}
        <div className="rounded-xl bg-surface-2 px-3.5 py-2.5">
          <p className="text-[0.74rem] text-muted-foreground">Tutar</p>
          <BossMMoneyInput value={amount} onChange={setAmount} autoFocus />
        </div>
        <section>
          <p className="mb-2 text-[0.8rem] font-semibold text-muted-foreground">
            {party === 'customer' ? 'Para hangi hesaba girdi?' : 'Ödeme hangi hesaptan çıktı?'}
          </p>
          {accounts.length === 0 ? (
            <p className="text-[0.84rem] text-muted-foreground">Önce Kasa ve banka sayfasından bir hesap ekleyin.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {accounts.map((a) => (
                <CatChip key={a.id} on={a.id === accountId} label={`${a.name} · ${withCurrencyTR(a.balance, a.currency)}`} onClick={() => setAccountId(a.id)} />
              ))}
            </div>
          )}
        </section>
        <label className="flex flex-col gap-1.5">
          <span className="text-[0.78rem] font-medium text-muted-foreground">Tarih ve saat</span>
          <input
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            className="h-12 rounded-xl bg-surface-2 px-3 text-[0.92rem] text-foreground outline-none"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[0.78rem] font-medium text-muted-foreground">Açıklama</span>
          <input
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder={party === 'customer' ? 'Örn. nakit tahsilat' : 'Örn. fatura ödemesi'}
            className="h-12 rounded-xl bg-surface-2 px-3 text-[0.92rem] text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>
      </div>
    </BossMBottomSheet>
  )
}
