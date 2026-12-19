'use client'

import { useState, useMemo, useEffect, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { PackageCheck, PackageX, Search, X } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, ListGroup, ListRow, Pill, Segmented, TONE_TEXT, type BossTone } from '@/components/boss/ui'
import type { StokItem, StokWarehouse } from '@/lib/boss-mock'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadStokHub } from '@/lib/boss-page-data'
import { foldSearch } from '@/lib/boss-reports'
import { cn } from '@/lib/utils'

const STATUS_LABEL: Record<StokItem['status'], string> = {
  normal: 'Yeterli',
  kritik: 'Azaldı',
  tukendi: 'Tükendi',
}

const STATUS_TONE: Record<StokItem['status'], BossTone> = {
  normal: 'good',
  kritik: 'warn',
  tukendi: 'bad',
}

function warehouseName(id: string, warehouses: StokWarehouse[]) {
  const name = warehouses.find((w) => w.id === id)?.name ?? ''
  return name.trim()
}

function formatStockQty(n: number): string {
  if (!Number.isFinite(n)) return '0'
  return new Intl.NumberFormat('tr-TR', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(n)
}

type SortKey = 'En kritik' | 'Ada göre'

function KritikPageInner() {
  const searchParams = useSearchParams()
  const preselectedId = searchParams.get('id')

  const { data, loading } = useBossLoad(
    loadStokHub,
    {
      warehouses: [],
      items: [],
      kpi: { toplamDeger: '—', kritikAdet: 0, bugunFireTutar: '—', acikSayim: 0 },
      source: 'mock',
    },
    { cacheKey: 'page:stok-shell', ttlMs: 45_000 },
  )

  const nonNormalItems = data.items.filter((i) => i.status !== 'normal')

  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('En kritik')
  const [selected, setSelected] = useState<StokItem | null>(null)
  const [preselectDone, setPreselectDone] = useState(false)

  const filtered = useMemo(() => {
    const q = foldSearch(query.trim())
    let items = nonNormalItems.filter((i) => !q || foldSearch(i.name).includes(q))
    if (sort === 'En kritik') {
      const order: Record<StokItem['status'], number> = { tukendi: 0, kritik: 1, normal: 2 }
      items = [...items].sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name, 'tr'))
    } else {
      items = [...items].sort((a, b) => a.name.localeCompare(b.name, 'tr'))
    }
    return items
  }, [query, sort, nonNormalItems])

  const tukendiCount = nonNormalItems.filter((i) => i.status === 'tukendi').length
  const kritikCount = nonNormalItems.filter((i) => i.status === 'kritik').length

  useEffect(() => {
    if (loading || !preselectedId || preselectDone) return
    setPreselectDone(true)
    const match = data.items.find((i) => i.id === preselectedId)
    if (match && match.status !== 'normal') setSelected(match)
  }, [loading, preselectedId, preselectDone, data.items])

  const selectedDepo = selected ? warehouseName(selected.warehouseId, data.warehouses) : ''

  return (
    <main className="flex flex-col gap-3 pb-4">
      <BossMPageHeader
        title="Kritik stok"
        subtitle={loading ? undefined : `${tukendiCount} tükendi · ${kritikCount} azaldı`}
        showBack
      />

      {loading ? (
        <div className="mx-4 flex flex-col gap-2.5">
          <Bone className="h-11 rounded-[0.85rem]" />
          {[...Array(5)].map((_, i) => (
            <Bone key={i} className="h-[3.6rem] rounded-2xl" />
          ))}
        </div>
      ) : nonNormalItems.length === 0 ? (
        <BossMEmptyState
          icon={PackageCheck}
          title="Eksik malzeme yok"
          description="Bütün malzemeler yeterli düzeyde."
        />
      ) : (
        <>
          <label className="mx-4 flex h-11 items-center gap-2.5 rounded-[0.85rem] bg-surface-2 px-3.5">
            <Search size={17} className="shrink-0 text-muted-foreground" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Malzeme ara"
              enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent text-[0.92rem] text-foreground outline-none placeholder:text-muted-foreground"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Aramayı temizle"
                className="flex h-7 !min-h-0 w-7 !min-w-0 items-center justify-center rounded-full bg-surface-3 text-ink-soft"
              >
                <X size={14} />
              </button>
            ) : null}
          </label>

          <Segmented<SortKey>
            className="mx-4"
            value={sort}
            onChange={setSort}
            options={[
              { id: 'En kritik', label: 'Önce bitenler' },
              { id: 'Ada göre', label: 'Ada göre' },
            ]}
          />

          {filtered.length === 0 ? (
            <BossMEmptyState icon={PackageX} title="Malzeme bulunamadı" description="Aramayı değiştirin." />
          ) : (
            <ListGroup className="mx-4">
              {filtered.map((item) => {
                const depo = warehouseName(item.warehouseId, data.warehouses)
                const tone = STATUS_TONE[item.status]
                return (
                  <ListRow
                    key={item.id}
                    onClick={() => setSelected(item)}
                    title={item.name}
                    subtitle={
                      [depo, item.status === 'kritik' ? `en az ${formatStockQty(item.minStock)} ${item.unit} olmalı` : '']
                        .filter(Boolean)
                        .join(' · ') || undefined
                    }
                    value={`${formatStockQty(item.stock)} ${item.unit}`}
                    valueTone={tone}
                    valueSub={<span className={TONE_TEXT[tone]}>{STATUS_LABEL[item.status]}</span>}
                  />
                )
              })}
            </ListGroup>
          )}
        </>
      )}

      <BossMBottomSheet
        open={Boolean(selected)}
        title={selected?.name ?? ''}
        subtitle={selectedDepo || undefined}
        compact
        onClose={() => setSelected(null)}
      >
        {selected ? (
          <div className="flex flex-col gap-3 pb-2">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[0.8rem] text-muted-foreground">Eldeki miktar</p>
                <p
                  className={cn(
                    'mt-0.5 text-[1.9rem] font-bold leading-none tracking-tight tabular-nums',
                    TONE_TEXT[STATUS_TONE[selected.status]],
                  )}
                >
                  {formatStockQty(selected.stock)}{' '}
                  <span className="text-[1rem] font-semibold">{selected.unit}</span>
                </p>
              </div>
              <Pill tone={STATUS_TONE[selected.status]} className="mb-1">
                {STATUS_LABEL[selected.status]}
              </Pill>
            </div>
            <ListGroup>
              <ListRow
                title="Olması gereken en az miktar"
                value={`${formatStockQty(selected.minStock)} ${selected.unit}`}
              />
              <ListRow title="Stok değeri" value={selected.value} />
              {selected.lastMovement && selected.lastMovement !== '—' ? (
                <ListRow title="Son hareket" value={selected.lastMovement} />
              ) : null}
            </ListGroup>
          </div>
        ) : (
          <span />
        )}
      </BossMBottomSheet>
    </main>
  )
}

export default function BossMStokKritikPage() {
  return (
    <Suspense fallback={null}>
      <KritikPageInner />
    </Suspense>
  )
}
