'use client'

import { useMemo, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Building2, ReceiptText, Search, User, X } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMSkeletonList } from '@/components/boss/BossMSkeleton'
import { Card, ListGroup, ListRow, Segmented, UpdatedAt, type BossTone } from '@/components/boss/ui'
import type { Cari } from '@/lib/boss-mock'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadCarilerPage } from '@/lib/boss-page-data'
import { liraTR } from '@/lib/boss-money'
import { cn } from '@/lib/utils'

function moneyLabel(n: number): string {
  return liraTR(Math.abs(n), 2)
}

/** Panel defteri: artı = bize borçlu (alacağımız), eksi = biz borçluyuz. */
function balanceWords(balance: number): string {
  return balance > 0 ? 'alacağınız var' : 'borcunuz var'
}

function balanceTone(balance: number): BossTone {
  if (Math.abs(balance) < 0.009) return 'neutral'
  return balance > 0 ? 'good' : 'bad'
}

const TONE_CLASS: Record<'neutral' | 'good' | 'bad', string> = {
  neutral: 'text-foreground',
  good: 'text-success',
  bad: 'text-danger',
}

function ekstreHref(cari: Cari): string {
  const key = cari.type === 'musteri' ? 'customerId' : 'supplierId'
  return `/boss-m/cariler/hareketler?${key}=${encodeURIComponent(cari.id)}&ad=${encodeURIComponent(cari.name)}`
}

function CariDetail({ cari }: { cari: Cari }) {
  const hasBook = cari.hasCurrentAccount !== false
  const zero = Math.abs(cari.balance) < 0.009
  const tone = balanceTone(cari.balance) as 'neutral' | 'good' | 'bad'
  return (
    <div className="flex flex-col gap-3 pb-2">
      <Card>
        <p className="text-[0.8rem] text-muted-foreground">Güncel bakiye</p>
        {hasBook ? (
          <>
            <p className={cn('mt-0.5 text-[2rem] font-bold leading-tight tabular-nums', TONE_CLASS[tone])}>
              {moneyLabel(cari.balance)}
            </p>
            <p className="mt-0.5 text-[0.84rem] text-muted-foreground">
              {zero ? 'Açık bakiye yok' : balanceWords(cari.balance)}
            </p>
          </>
        ) : (
          <p className="mt-1 text-[1rem] font-semibold text-muted-foreground">Cari hesap açılmamış</p>
        )}
      </Card>

      {hasBook ? (
        <ListGroup>
          <ListRow
            icon={ReceiptText}
            iconTone="primary"
            title="Hesap ekstresi"
            subtitle="Tüm hareketler, tarih ve tür filtresi, düzenle / sil"
            href={ekstreHref(cari)}
          />
          <ListRow
            icon={cari.type === 'musteri' ? ArrowDownLeft : ArrowUpRight}
            iconTone={cari.type === 'musteri' ? 'good' : 'warn'}
            title={cari.type === 'musteri' ? 'Tahsilat al' : 'Ödeme yap'}
            subtitle={cari.type === 'musteri' ? 'Kasaya / bankaya giren tahsilatı kaydet' : 'Kasadan / bankadan yapılan ödemeyi kaydet'}
            href={`${ekstreHref(cari)}&islem=1`}
          />
        </ListGroup>
      ) : (
        <p className="px-1 py-3 text-center text-[0.86rem] text-muted-foreground">
          Bu müşteri için cari hesap açılmamış; açık hesap satışı yapıldığında hareketler burada görünür.
        </p>
      )}
    </div>
  )
}

export default function BossMCarilerPage() {
  const { data, loading, updatedAt, refreshing } = useBossLoad(
    loadCarilerPage,
    {
      // Hata / yükleme sırasında örnek cari gösterilmez.
      list: [],
      source: 'mock',
    },
    { cacheKey: 'page:cariler:v2', ttlMs: 30_000 },
  )
  const [segment, setSegment] = useState<'musteri' | 'tedarikci'>('musteri')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Cari | null>(null)

  const rows = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('tr-TR')
    return data.list
      .filter((c) => c.type === segment)
      .filter((c) => {
        if (!q) return true
        const hay = `${c.name} ${c.subtitle ?? ''}`.toLocaleLowerCase('tr-TR')
        return hay.includes(q)
      })
      .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance) || a.name.localeCompare(b.name, 'tr'))
  }, [data.list, segment, query])

  const booked = rows.filter((c) => c.hasCurrentAccount !== false)
  const totalOpen =
    segment === 'musteri'
      ? booked.reduce((s, c) => s + Math.max(0, c.balance), 0)
      : booked.reduce((s, c) => s + Math.abs(Math.min(0, c.balance)), 0)

  const zeroTotal = totalOpen < 0.009

  return (
    <main className="flex flex-col gap-3.5 pb-8">
      <BossMPageHeader title="Cariler" showBack />

      <Segmented
        className="mx-4"
        options={[
          { id: 'musteri', label: 'Müşteriler' },
          { id: 'tedarikci', label: 'Tedarikçiler' },
        ]}
        value={segment}
        onChange={setSegment}
      />

      <Card className="mx-4 !p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[0.84rem] text-muted-foreground">
            {segment === 'musteri' ? 'Toplam alacağınız' : 'Toplam borcunuz'}
          </p>
          <UpdatedAt at={updatedAt} refreshing={refreshing} />
        </div>
        <p
          className={cn(
            'mt-1 text-right text-[2.1rem] font-bold leading-tight tracking-tight tabular-nums',
            zeroTotal ? 'text-foreground' : segment === 'musteri' ? 'text-success' : 'text-danger',
          )}
        >
          {moneyLabel(totalOpen)}
        </p>
        <p className="mt-0.5 text-right text-[0.8rem] text-muted-foreground">
          {segment === 'musteri' ? 'Müşterilerin açık hesapları' : 'Tedarikçilere ödenecek tutar'}
        </p>
      </Card>

      <div className="mx-4 flex h-12 items-center gap-2.5 rounded-xl bg-surface-2 px-3.5">
        <Search size={18} className="shrink-0 text-muted-foreground" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={segment === 'musteri' ? 'Müşteri ara' : 'Tedarikçi ara'}
          className="min-w-0 flex-1 bg-transparent text-[0.92rem] text-foreground outline-none placeholder:text-muted-foreground"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Aramayı temizle"
            className="flex !h-8 !min-h-0 !w-8 !min-w-0 items-center justify-center rounded-full text-muted-foreground active:bg-surface-3"
          >
            <X size={16} />
          </button>
        ) : null}
      </div>

      {loading ? (
        <BossMSkeletonList rows={6} />
      ) : rows.length === 0 ? (
        <BossMEmptyState
          icon={segment === 'musteri' ? User : Building2}
          title={query ? 'Sonuç bulunamadı' : segment === 'musteri' ? 'Müşteri kaydı yok' : 'Tedarikçi kaydı yok'}
          description={query ? 'Başka bir ad deneyin.' : undefined}
        />
      ) : (
        <ListGroup className="mx-4">
          {rows.map((c) => {
            const hasBook = c.hasCurrentAccount !== false
            const zero = Math.abs(c.balance) < 0.009
            const subtitle = (c.subtitle ?? '').trim()
            return (
              <ListRow
                key={c.id}
                icon={c.type === 'musteri' ? User : Building2}
                iconTone={c.type === 'musteri' ? 'primary' : 'warn'}
                title={c.name}
                subtitle={subtitle || undefined}
                value={hasBook ? moneyLabel(c.balance) : '—'}
                valueTone={hasBook ? balanceTone(c.balance) : 'neutral'}
                valueSub={!hasBook ? 'cari yok' : zero ? undefined : c.balance > 0 ? 'alacak' : 'borç'}
                onClick={() => setSelected(c)}
              />
            )
          })}
        </ListGroup>
      )}

      <BossMBottomSheet
        open={selected != null}
        title={selected?.name ?? ''}
        subtitle={selected ? (selected.type === 'musteri' ? 'Müşteri' : 'Tedarikçi') : undefined}
        onClose={() => setSelected(null)}
      >
        {selected ? <CariDetail cari={selected} /> : null}
      </BossMBottomSheet>
    </main>
  )
}
