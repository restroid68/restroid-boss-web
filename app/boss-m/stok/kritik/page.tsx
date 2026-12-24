'use client'

import { useState, useMemo, useEffect, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { PackageCheck, PackageX, Share2 } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, ChipRow, ListGroup, ListRow, Segmented, TONE_TEXT } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { readNativeSession } from '@/lib/boss-bridge'
import { foldSearch } from '@/lib/boss-reports'
import {
  STOK_CACHE,
  STOK_STATUS_LABEL,
  formatStokQty,
  formatYmdShort,
  loadStokBase,
  stokInWarehouse,
  stokQtyIn,
  stokStatusIn,
  type StokBase,
  type StokItem,
  type StokStatus,
} from '@/lib/boss-stok-data'
import { bossTodayYmd } from '@/lib/boss-wall-clock'
import {
  ALL_WAREHOUSES,
  STOK_STATUS_TONE,
  StokItemSheet,
  StokSearch,
  StokToast,
  shareOrCopyText,
  useStokToast,
  warehouseChipOptions,
} from '../stok-parts'

type SortKey = 'En kritik' | 'Ada göre'
type Row = { item: StokItem; qty: number; status: StokStatus }

const EMPTY: StokBase = { warehouses: [], items: [], source: 'mock' }

/** Tedarikçiye gönderilebilecek düz metin: önce bitenler, sonra azalanlar. */
function buildShareText(rows: Row[], depoName: string): string {
  const restaurant = readNativeSession()?.restaurantName?.trim()
  const head = [restaurant, 'Eksik malzeme listesi', formatYmdShort(bossTodayYmd())].filter(Boolean).join(' · ')
  const line = (r: Row) => {
    const min = r.item.minStock > 0 ? ` (en az ${formatStokQty(r.item.minStock)} ${r.item.unit} olmalı)` : ''
    return r.status === 'tukendi'
      ? `- ${r.item.name}: bitti${min}`
      : `- ${r.item.name}: ${formatStokQty(r.qty)} ${r.item.unit} kaldı${min}`
  }
  const biten = rows.filter((r) => r.status === 'tukendi')
  const azalan = rows.filter((r) => r.status === 'kritik')
  const parts = [head]
  if (depoName) parts.push(`Depo: ${depoName}`)
  if (biten.length) parts.push('', 'Bitenler', ...biten.map(line))
  if (azalan.length) parts.push('', 'Azalanlar', ...azalan.map(line))
  return parts.join('\n')
}

function KritikPageInner() {
  const searchParams = useSearchParams()
  const preselectedId = searchParams.get('id')

  const { data, loading } = useBossLoad(loadStokBase, EMPTY, { cacheKey: STOK_CACHE.liste, ttlMs: 45_000 })

  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('En kritik')
  const [warehouse, setWarehouse] = useState(ALL_WAREHOUSES)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [preselectDone, setPreselectDone] = useState(false)
  const [toast, setToast] = useStokToast()

  const chips = useMemo(() => warehouseChipOptions(data.warehouses), [data.warehouses])
  const scope = chips.some((c) => c.id === warehouse) ? warehouse : ALL_WAREHOUSES

  /** Seçili depoya (ya da toplama) göre azalan ve biten malzemeler. */
  const critical = useMemo<Row[]>(() => {
    const wid = scope || null
    return data.items
      .filter((i) => !wid || stokInWarehouse(i, wid))
      .map((item) => ({ item, qty: stokQtyIn(item, wid), status: stokStatusIn(item, wid) }))
      .filter((r) => r.status !== 'normal')
  }, [data.items, scope])

  const filtered = useMemo(() => {
    const q = foldSearch(query.trim())
    const items = critical.filter((r) => !q || foldSearch(r.item.name).includes(q))
    const byName = (a: Row, b: Row) => a.item.name.localeCompare(b.item.name, 'tr')
    if (sort === 'En kritik') {
      const order: Record<StokStatus, number> = { tukendi: 0, kritik: 1, normal: 2 }
      return [...items].sort((a, b) => order[a.status] - order[b.status] || byName(a, b))
    }
    return [...items].sort(byName)
  }, [query, sort, critical])

  const tukendiCount = critical.filter((r) => r.status === 'tukendi').length
  const kritikCount = critical.filter((r) => r.status === 'kritik').length

  useEffect(() => {
    if (loading || !preselectedId || preselectDone) return
    setPreselectDone(true)
    if (data.items.some((i) => i.id === preselectedId)) setSelectedId(preselectedId)
  }, [loading, preselectedId, preselectDone, data.items])

  const selected = selectedId ? (data.items.find((i) => i.id === selectedId) ?? null) : null
  const scopeName = scope ? (data.warehouses.find((w) => w.id === scope)?.name ?? '') : ''

  async function shareList() {
    const r = await shareOrCopyText(buildShareText(filtered, scopeName))
    if (r === 'copied') setToast('Liste panoya kopyalandı')
    else if (r === 'failed') setToast('Paylaşılamadı')
  }

  return (
    <main className="flex flex-col gap-3 pb-4">
      <BossMPageHeader
        title="Kritik stok"
        subtitle={loading ? undefined : `${tukendiCount} tükendi · ${kritikCount} azaldı`}
        showBack
        trailing={
          <button
            type="button"
            aria-label="Listeyi paylaş"
            onClick={() => void shareList()}
            disabled={filtered.length === 0}
            className="flex h-10 w-10 items-center justify-center rounded-full text-primary active:bg-surface-2 disabled:opacity-40"
          >
            <Share2 size={20} />
          </button>
        }
      />

      {loading ? (
        <div className="mx-4 flex flex-col gap-2.5">
          <Bone className="h-11 rounded-[0.85rem]" />
          {[...Array(5)].map((_, i) => (
            <Bone key={i} className="h-[3.6rem] rounded-2xl" />
          ))}
        </div>
      ) : (
        <>
          {chips.length > 0 ? <ChipRow options={chips} value={scope} onChange={setWarehouse} /> : null}

          {critical.length === 0 ? (
            <BossMEmptyState
              icon={PackageCheck}
              title="Eksik malzeme yok"
              description={scope ? 'Bu depoda azalan ya da biten malzeme yok.' : 'Bütün malzemeler yeterli düzeyde.'}
            />
          ) : (
            <>
              <StokSearch value={query} onChange={setQuery} />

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
                  {filtered.map(({ item, qty, status }) => {
                    const tone = STOK_STATUS_TONE[status]
                    return (
                      <ListRow
                        key={item.id}
                        onClick={() => setSelectedId(item.id)}
                        title={item.name}
                        subtitle={
                          item.minStock > 0
                            ? `en az ${formatStokQty(item.minStock)} ${item.unit} olmalı`
                            : undefined
                        }
                        value={`${formatStokQty(qty)} ${item.unit}`}
                        valueTone={tone}
                        valueSub={<span className={TONE_TEXT[tone]}>{STOK_STATUS_LABEL[status]}</span>}
                      />
                    )
                  })}
                </ListGroup>
              )}
            </>
          )}
        </>
      )}

      <StokItemSheet
        item={selected}
        warehouses={data.warehouses}
        warehouseId={scope}
        onClose={() => setSelectedId(null)}
      />
      <StokToast text={toast} />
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
