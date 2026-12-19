'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Search, UtensilsCrossed, X } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, ChipRow, IconButton, ListGroup, ListRow, Segmented } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadCatalogPage } from '@/lib/boss-page-data'
import { formatMoneyTR } from '@/lib/boss-money'
import { foldSearch } from '@/lib/boss-reports'

type StatusFilter = 'all' | 'active' | 'passive' | 'depleted'

export default function BossMMenuPage() {
  const router = useRouter()
  const { data, loading } = useBossLoad(loadCatalogPage, {
    items: [],
    categories: ['Tümü'],
    products: [],
    productCategories: ['Tümü'],
    source: 'mock',
  })
  const items = data.items
  const categories = data.categories
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('Tümü')
  const [status, setStatus] = useState<StatusFilter>('all')

  const filtered = useMemo(() => {
    const needle = foldSearch(query.trim())
    return items.filter((item) => {
      const matchCat = category === 'Tümü' || item.category === category
      const matchQ = !needle || foldSearch(item.name).includes(needle)
      let matchStatus = true
      if (status === 'active') matchStatus = item.active && !item.tukendi
      else if (status === 'passive') matchStatus = !item.active
      else if (status === 'depleted') matchStatus = item.tukendi
      return matchCat && matchQ && matchStatus
    })
  }, [query, category, status, items])

  const inactiveCount = items.filter((i) => !i.active).length
  const tukendiCount = items.filter((i) => i.tukendi).length
  const filtersActive = status !== 'all' || category !== 'Tümü' || query !== ''

  function resetFilters() {
    setStatus('all')
    setCategory('Tümü')
    setQuery('')
  }

  const summary = items.length
    ? [
        `${items.length} ürün`,
        tukendiCount > 0 ? `${tukendiCount} tükendi` : null,
        inactiveCount > 0 ? `${inactiveCount} kapalı` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : undefined

  return (
    <main className="flex flex-col gap-3 pb-4">
      <BossMPageHeader
        title="Menü"
        subtitle={summary}
        showBack
        trailing={<IconButton icon={Plus} label="Ürün ekle" href="/boss-m/menu/new" />}
      />

      <label className="mx-4 flex h-11 items-center gap-2.5 rounded-[0.85rem] bg-surface-2 px-3.5">
        <Search size={17} className="shrink-0 text-muted-foreground" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ürün ara"
          enterKeyHint="search"
          className="min-w-0 flex-1 bg-transparent text-[0.92rem] text-foreground outline-none placeholder:text-muted-foreground"
        />
        {query ? (
          <button
            type="button"
            aria-label="Aramayı temizle"
            onClick={() => setQuery('')}
            className="flex h-7 !min-h-0 w-7 !min-w-0 items-center justify-center rounded-full bg-surface-3 text-ink-soft"
          >
            <X size={14} />
          </button>
        ) : null}
      </label>

      <Segmented<StatusFilter>
        className="mx-4"
        value={status}
        onChange={setStatus}
        options={[
          { id: 'all', label: 'Tümü' },
          { id: 'active', label: 'Satışta' },
          { id: 'depleted', label: 'Tükendi' },
          { id: 'passive', label: 'Kapalı' },
        ]}
      />

      {categories.length > 1 ? (
        <ChipRow value={category} onChange={setCategory} options={categories.map((c) => ({ id: c, label: c }))} />
      ) : null}

      {loading ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(6)].map((_, i) => (
            <Bone key={i} className="h-[3.6rem] rounded-2xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <BossMEmptyState
          icon={items.length === 0 ? UtensilsCrossed : Search}
          title={items.length === 0 ? 'Menüde ürün yok' : 'Ürün bulunamadı'}
          description={items.length === 0 ? 'İlk ürününüzü ekleyerek başlayın.' : 'Aramayı veya filtreyi değiştirin.'}
          action={
            items.length === 0 ? (
              <button
                type="button"
                onClick={() => router.push('/boss-m/menu/new')}
                className="boss-press inline-flex h-12 items-center gap-2 rounded-full bg-primary px-5 text-[0.92rem] font-semibold text-primary-foreground"
              >
                <Plus size={18} />
                Ürün ekle
              </button>
            ) : filtersActive ? (
              <button
                type="button"
                onClick={resetFilters}
                className="boss-press inline-flex h-11 items-center rounded-full bg-surface-2 px-5 text-[0.86rem] font-semibold text-foreground"
              >
                Filtreleri temizle
              </button>
            ) : undefined
          }
        />
      ) : (
        <ListGroup className="mx-4">
          {filtered.map((item) => (
            <ListRow
              key={item.id}
              href={`/boss-m/menu/${item.id}`}
              title={<span className={item.active ? undefined : 'text-muted-foreground'}>{item.name}</span>}
              subtitle={
                <>
                  {item.tukendi ? <span className="font-semibold text-danger">Tükendi · </span> : null}
                  {!item.active && !item.tukendi ? <span className="font-semibold">Satışa kapalı · </span> : null}
                  {item.category}
                </>
              }
              value={`₺${formatMoneyTR(item.price, item.price % 1 === 0 ? 0 : 2)}`}
            />
          ))}
        </ListGroup>
      )}
    </main>
  )
}
