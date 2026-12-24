'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { ArrowUpDown, Boxes, PackageX } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, ChipRow, ListGroup, ListRow, Segmented, TONE_TEXT, UpdatedAt } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { liraTR } from '@/lib/boss-money'
import { foldSearch } from '@/lib/boss-reports'
import {
  STOK_CACHE,
  STOK_STATUS_LABEL,
  formatStokQty,
  loadStokBase,
  stokInWarehouse,
  stokQtyIn,
  stokStatusIn,
  type StokBase,
  type StokStatus,
} from '@/lib/boss-stok-data'
import {
  ALL_WAREHOUSES,
  STOK_STATUS_TONE,
  StokItemSheet,
  StokSearch,
  warehouseChipOptions,
} from '../stok-parts'

type StatusFilter = 'all' | StokStatus
type SortKey = 'name' | 'critical' | 'qtyAsc' | 'valueDesc'

const SORT_OPTIONS: Array<{ id: SortKey; label: string }> = [
  { id: 'name', label: 'Ada göre' },
  { id: 'critical', label: 'Önce biten ve azalanlar' },
  { id: 'qtyAsc', label: 'Miktarı en az olan önce' },
  { id: 'valueDesc', label: 'Stok değeri en yüksek önce' },
]

const STATUS_ORDER: Record<StokStatus, number> = { tukendi: 0, kritik: 1, normal: 2 }
const PAGE = 60

const EMPTY: StokBase = { warehouses: [], items: [], source: 'mock' }

function StokListeInner() {
  const params = useSearchParams()
  const initialStatus = params.get('durum')
  const { data, loading, updatedAt, refreshing } = useBossLoad(loadStokBase, EMPTY, {
    cacheKey: STOK_CACHE.liste,
    ttlMs: 45_000,
  })

  const [query, setQuery] = useState('')
  const [warehouse, setWarehouse] = useState(ALL_WAREHOUSES)
  const [status, setStatus] = useState<StatusFilter>(
    initialStatus === 'kritik' || initialStatus === 'tukendi' || initialStatus === 'normal' ? initialStatus : 'all',
  )
  const [sort, setSort] = useState<SortKey>('name')
  const [sortOpen, setSortOpen] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const chips = useMemo(() => warehouseChipOptions(data.warehouses), [data.warehouses])
  // Seçili depo listeden kalktıysa (şube değişti) süzgeç sıfırlanır.
  const scope = chips.some((c) => c.id === warehouse) ? warehouse : ALL_WAREHOUSES

  const rows = useMemo(() => {
    const q = foldSearch(query.trim())
    const wid = scope || null
    return data.items
      .filter((i) => !wid || stokInWarehouse(i, wid))
      .filter((i) => !q || foldSearch(i.name).includes(q))
      .map((item) => ({ item, qty: stokQtyIn(item, wid), status: stokStatusIn(item, wid) }))
  }, [data.items, query, scope])

  const counts = useMemo(() => {
    const c: Record<StokStatus, number> = { normal: 0, kritik: 0, tukendi: 0 }
    for (const r of rows) c[r.status] += 1
    return c
  }, [rows])

  const visible = useMemo(() => {
    const list = status === 'all' ? rows : rows.filter((r) => r.status === status)
    const byName = (a: (typeof list)[number], b: (typeof list)[number]) =>
      a.item.name.localeCompare(b.item.name, 'tr')
    const sorted = [...list]
    if (sort === 'critical') sorted.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || byName(a, b))
    else if (sort === 'qtyAsc') sorted.sort((a, b) => a.qty - b.qty || byName(a, b))
    else if (sort === 'valueDesc') sorted.sort((a, b) => b.qty * b.item.unitCost - a.qty * a.item.unitCost || byName(a, b))
    else sorted.sort(byName)
    return sorted
  }, [rows, status, sort])

  useEffect(() => {
    setLimit(PAGE)
  }, [query, scope, status, sort])

  const selected = selectedId ? (data.items.find((i) => i.id === selectedId) ?? null) : null
  const totalValue = visible.reduce((a, r) => a + Math.max(0, r.qty) * r.item.unitCost, 0)

  return (
    <main className="flex flex-col gap-3 pb-4">
      <BossMPageHeader
        title="Stok listesi"
        subtitle={loading ? undefined : `${rows.length} malzeme`}
        showBack
        trailing={
          <button
            type="button"
            aria-label="Sırala"
            onClick={() => setSortOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-full text-primary active:bg-surface-2"
          >
            <ArrowUpDown size={20} />
          </button>
        }
      />

      {loading ? (
        <div className="mx-4 flex flex-col gap-2.5">
          <Bone className="h-11 rounded-[0.85rem]" />
          {[...Array(7)].map((_, i) => (
            <Bone key={i} className="h-[3.6rem] rounded-2xl" />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        <BossMEmptyState
          icon={Boxes}
          title="Stok kartı yok"
          description="Malzemeler yönetim panelinden tanımlanır; tanımlananlar burada listelenir."
        />
      ) : (
        <>
          <StokSearch value={query} onChange={setQuery} />

          {chips.length > 0 ? <ChipRow options={chips} value={scope} onChange={setWarehouse} /> : null}

          <Segmented<StatusFilter>
            className="mx-4"
            value={status}
            onChange={setStatus}
            options={[
              { id: 'all', label: 'Tümü' },
              { id: 'normal', label: 'Yeterli' },
              { id: 'kritik', label: counts.kritik > 0 ? `Azalan ${counts.kritik}` : 'Azalan' },
              { id: 'tukendi', label: counts.tukendi > 0 ? `Biten ${counts.tukendi}` : 'Biten' },
            ]}
          />

          <div className="flex items-center justify-between px-5">
            <UpdatedAt at={updatedAt} refreshing={refreshing} />
            <span className="text-[0.74rem] text-muted-foreground">Stok değeri {liraTR(totalValue)}</span>
          </div>

          {visible.length === 0 ? (
            <BossMEmptyState icon={PackageX} title="Malzeme bulunamadı" description="Aramayı ya da süzgeci değiştirin." />
          ) : (
            <ListGroup className="mx-4">
              {visible.slice(0, limit).map(({ item, qty, status: st }) => {
                const tone = STOK_STATUS_TONE[st]
                const depoCount = Object.keys(item.byWarehouse).length
                const sub = [
                  item.minStock > 0 ? `en az ${formatStokQty(item.minStock)} ${item.unit}` : '',
                  !scope && depoCount > 1 ? `${depoCount} depoda` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')
                return (
                  <ListRow
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    title={item.name}
                    subtitle={sub || undefined}
                    value={`${formatStokQty(qty)} ${item.unit}`}
                    valueTone={st === 'normal' ? 'neutral' : tone}
                    valueSub={<span className={TONE_TEXT[tone]}>{STOK_STATUS_LABEL[st]}</span>}
                  />
                )
              })}
              {visible.length > limit ? (
                <ListRow
                  onClick={() => setLimit((n) => n + PAGE)}
                  chevron={false}
                  title={
                    <span className="font-semibold text-primary">
                      Daha fazla göster ({visible.length - limit} malzeme daha)
                    </span>
                  }
                />
              ) : null}
            </ListGroup>
          )}
        </>
      )}

      <BossMBottomSheet open={sortOpen} title="Sırala" compact onClose={() => setSortOpen(false)}>
        <ListGroup>
          {SORT_OPTIONS.map((o) => (
            <ListRow
              key={o.id}
              chevron={false}
              title={o.label}
              value={o.id === sort ? <span className="inline-block h-2.5 w-2.5 rounded-full bg-primary" /> : undefined}
              onClick={() => {
                setSort(o.id)
                setSortOpen(false)
              }}
            />
          ))}
        </ListGroup>
      </BossMBottomSheet>

      <StokItemSheet
        item={selected}
        warehouses={data.warehouses}
        warehouseId={scope}
        onClose={() => setSelectedId(null)}
      />
    </main>
  )
}

export default function BossMStokListePage() {
  return (
    <Suspense fallback={null}>
      <StokListeInner />
    </Suspense>
  )
}
