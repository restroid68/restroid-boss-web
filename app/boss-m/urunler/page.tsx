'use client'

import { useState, useMemo, useEffect } from 'react'
import { Search, X, PackageX } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMSwitch } from '@/components/boss/BossMSwitch'
import { Bone, ChipRow, ListGroup, ListRow } from '@/components/boss/ui'
import type { Product, StockStatus } from '@/lib/boss-mock'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadCatalogPage, patchProductStockStatus } from '@/lib/boss-page-data'
import { foldSearch } from '@/lib/boss-reports'

// Gerçek stok miktarı API'de yok — sayı yerine yalnızca tükendi/satışta durumu.

export default function BossMUrunlerPage() {
  const { data, loading } = useBossLoad(loadCatalogPage, {
    items: [],
    categories: ['Tümü'],
    products: [],
    productCategories: ['Tümü'],
    source: 'mock',
  })
  const products = data.products
  const productCategories = data.productCategories

  // Yerel geçersiz kılmalar — sunucu patch'i sonrası anlık görünüm
  const [statusOverrides, setStatusOverrides] = useState<Record<string, StockStatus>>({})
  useEffect(() => {
    setStatusOverrides({})
  }, [products])

  const [saveError, setSaveError] = useState<string | null>(null)
  const [onlyDepleted, setOnlyDepleted] = useState(false)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('Tümü')

  const statusOf = (p: Product): StockStatus => statusOverrides[p.id] ?? p.status

  function toggleDepleted(product: Product, depleted: boolean) {
    setStatusOverrides((prev) => ({
      ...prev,
      [product.id]: depleted ? 'tukendi' : 'normal',
    }))
    setSaveError(null)
    void patchProductStockStatus(product.id, product.sku, !depleted).then((res) => {
      if (res.ok) return
      // Kaydedilemedi: düğme eski hâline döner, neden yazılır.
      setStatusOverrides((prev) => {
        const next = { ...prev }
        delete next[product.id]
        return next
      })
      setSaveError(`${product.name}: ${res.error || 'Kaydedilemedi. Tekrar deneyin.'}`)
    })
  }

  const filtered = useMemo(() => {
    const needle = foldSearch(query.trim())
    return products.filter((p) => {
      const matchCat = category === 'Tümü' || p.category === category
      const matchQ = !needle || foldSearch(p.name).includes(needle)
      const matchStatus = !onlyDepleted || (statusOverrides[p.id] ?? p.status) === 'tukendi'
      return matchCat && matchQ && matchStatus
    })
  }, [products, category, query, onlyDepleted, statusOverrides])

  const emptyCount = products.filter((p) => statusOf(p) === 'tukendi').length

  return (
    <main className="flex flex-col gap-3 pb-4">
      <BossMPageHeader
        title="Ürün satış durumu"
        subtitle={
          products.length
            ? emptyCount > 0
              ? `${emptyCount} ürün satışa kapalı`
              : 'Bütün ürünler satışta'
            : undefined
        }
        showBack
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

      {productCategories.length > 1 ? (
        <ChipRow
          value={category}
          onChange={setCategory}
          options={productCategories.map((c) => ({ id: c, label: c }))}
        />
      ) : null}

      {emptyCount > 0 || onlyDepleted ? (
        <button
          type="button"
          onClick={() => setOnlyDepleted((v) => !v)}
          aria-pressed={onlyDepleted}
          className={`mx-4 self-start rounded-full px-3.5 py-1.5 text-[0.8rem] font-semibold ${
            onlyDepleted ? 'bg-danger text-danger-foreground' : 'bg-danger/10 text-danger'
          }`}
        >
          {onlyDepleted ? 'Bütün ürünleri göster' : `Yalnız tükenenler (${emptyCount})`}
        </button>
      ) : null}

      {saveError ? (
        <p role="alert" className="mx-4 rounded-xl bg-danger/10 px-3.5 py-2.5 text-[0.82rem] font-medium text-danger">
          {saveError}
        </p>
      ) : null}

      {loading ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(6)].map((_, i) => (
            <Bone key={i} className="h-[3.6rem] rounded-2xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <BossMEmptyState
          icon={PackageX}
          title="Ürün bulunamadı"
          description={
            products.length === 0
              ? 'Ürün listesi alınamadı veya kayıt yok.'
              : 'Aramayı veya kategoriyi değiştirin.'
          }
        />
      ) : (
        <>
          <ListGroup className="mx-4">
            {filtered.map((product) => {
              const status = statusOf(product)
              const depleted = status === 'tukendi'
              return (
                <ListRow
                  key={product.id}
                  title={<span className={depleted ? 'text-muted-foreground' : undefined}>{product.name}</span>}
                  subtitle={
                    <>
                      {depleted ? <span className="font-semibold text-danger">Tükendi · </span> : null}
                      {status === 'dusuk' ? <span className="font-semibold text-warning">Azaldı · </span> : null}
                      {[product.category, product.price].filter(Boolean).join(' · ')}
                    </>
                  }
                  value={
                    <BossMSwitch
                      checked={!depleted}
                      onChange={(v) => toggleDepleted(product, !v)}
                      aria-label={depleted ? 'Satışa aç' : 'Tükendi işaretle'}
                    />
                  }
                />
              )
            })}
          </ListGroup>
          <p className="px-5 text-[0.76rem] leading-relaxed text-muted-foreground">
            Düğmeyi kapattığınız ürün kasada ve garson ekranında satılamaz.
          </p>
        </>
      )}
    </main>
  )
}
