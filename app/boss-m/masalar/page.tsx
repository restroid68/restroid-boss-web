'use client'

import { useEffect, useMemo, useState } from 'react'
import { ShoppingBag, UtensilsCrossed } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, Card, ChipRow, ListGroup, ListRow, Pill, UpdatedAt } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import {
  EMPTY_MASALAR,
  formatOpenDuration,
  loadMasaDetail,
  loadMasalarPage,
  type OpenTableDetail,
  type OpenTableRow,
} from '@/lib/boss-masalar-data'
import { liraTR } from '@/lib/boss-money'
import { cn } from '@/lib/utils'

const ALL = ''

function money(n: number): string {
  return liraTR(n, n % 1 === 0 ? 0 : 2)
}

function qtyText(n: number): string {
  return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 }).format(n)
}

function MasaSheet({ row, duration, onClose }: { row: OpenTableRow; duration: string; onClose: () => void }) {
  const [detail, setDetail] = useState<OpenTableDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  // Adisyon içeriği pencere açılınca bir kez çekilir.
  useEffect(() => {
    let cancelled = false
    setDetail(null)
    setError(null)
    loadMasaDetail(row.id)
      .then((d) => {
        if (!cancelled) setDetail(d)
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error && e.message ? e.message : 'Adisyon içeriği alınamadı.')
      })
    return () => {
      cancelled = true
    }
  }, [row.id, attempt])

  const total = detail ? detail.total : row.amount

  return (
    <BossMBottomSheet
      open
      title={row.title}
      subtitle={[row.salonName, row.channelLabel].filter(Boolean).join(' · ') || undefined}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3 pb-2">
        <div>
          <p className="text-[0.8rem] text-muted-foreground">Adisyon tutarı</p>
          <p className="mt-0.5 text-[1.9rem] font-bold leading-none tracking-tight tabular-nums text-foreground">
            {money(total)}
          </p>
        </div>

        <ListGroup>
          <ListRow title="Açılış" value={detail?.openedLabel || row.openedLabel} />
          {duration ? <ListRow title="Açık kalma süresi" value={duration} /> : null}
          {row.waiter ? <ListRow title="Garson" value={row.waiter} /> : null}
          {row.guestCount > 0 ? <ListRow title="Kişi sayısı" value={String(row.guestCount)} /> : null}
          {detail && detail.billDiscount > 0 ? (
            <ListRow
              title={row.discountPercent > 0 ? `Adisyon indirimi (%${qtyText(row.discountPercent)})` : 'Adisyon indirimi'}
              value={`-${money(detail.billDiscount)}`}
              valueTone="warn"
            />
          ) : null}
        </ListGroup>

        <div>
          <p className="mb-1.5 px-1 text-[0.78rem] font-medium text-muted-foreground">Ürünler</p>
          {error ? (
            <div role="alert" className="rounded-xl bg-danger/10 px-3.5 py-2.5 text-[0.82rem] font-medium text-danger">
              <p>{error}</p>
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-1.5 font-semibold underline">
                Tekrar dene
              </button>
            </div>
          ) : !detail ? (
            <div className="flex flex-col gap-2">
              {[...Array(3)].map((_, i) => (
                <Bone key={i} className="h-[3.4rem] rounded-2xl" />
              ))}
            </div>
          ) : detail.lines.length === 0 ? (
            <p className="rounded-2xl bg-card px-4 py-3 text-[0.84rem] text-muted-foreground">Bu adisyonda ürün yok.</p>
          ) : (
            <ListGroup>
              {detail.lines.map((line, i) => {
                const cancelled = line.kind === 'cancelled'
                const treat = line.kind === 'treat'
                return (
                  <ListRow
                    key={i}
                    className={cn(cancelled && 'opacity-60')}
                    leading={
                      <span className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-[0.6rem] bg-surface-2 px-1.5 text-[0.82rem] font-semibold tabular-nums text-foreground">
                        {qtyText(line.qty)}×
                      </span>
                    }
                    title={<span className={cn(cancelled && 'line-through')}>{line.name}</span>}
                    subtitle={line.note || undefined}
                    value={cancelled || treat ? undefined : money(line.total)}
                    valueSub={
                      cancelled ? (
                        <Pill tone="bad">İptal</Pill>
                      ) : treat ? (
                        <Pill tone="info">İkram</Pill>
                      ) : line.discount > 0 ? (
                        <Pill tone="warn">İndirim -{money(line.discount)}</Pill>
                      ) : undefined
                    }
                  />
                )
              })}
            </ListGroup>
          )}
        </div>
      </div>
    </BossMBottomSheet>
  )
}

export default function BossMMasalarPage() {
  const { data, loading, updatedAt, refreshing } = useBossLoad(loadMasalarPage, EMPTY_MASALAR, {
    cacheKey: 'page:masalar:v1',
    ttlMs: 20_000,
    // Açık adisyon anlık bilgidir; cihazda saklanan eski liste «şu an açık» diye gösterilmez.
    persist: false,
  })
  const [group, setGroup] = useState(ALL)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Süreler verinin alındığı ana göre hesaplanır; zamanlayıcı yok (yenileyince güncellenir).
  const now = updatedAt ?? 0

  const scope = data.groups.some((g) => g.id === group) ? group : ALL
  const rows = useMemo(
    () => (scope ? data.rows.filter((r) => r.groupId === scope) : data.rows),
    [data.rows, scope],
  )
  const total = rows.reduce((a, r) => a + r.amount, 0)
  const selected = selectedId ? (data.rows.find((r) => r.id === selectedId) ?? null) : null
  const chips =
    data.groups.length > 1
      ? [{ id: ALL, label: 'Tümü', count: data.rows.length }, ...data.groups.map((g) => ({ id: g.id, label: g.name, count: g.count }))]
      : []

  return (
    <main className="flex flex-col gap-3 pb-4">
      <BossMPageHeader title="Açık masalar" subtitle="Şu an açık adisyonlar" showBack />

      {loading ? (
        <div className="mx-4 flex flex-col gap-2.5">
          <Bone className="h-[5.6rem] rounded-2xl" />
          {[...Array(5)].map((_, i) => (
            <Bone key={i} className="h-[3.8rem] rounded-2xl" />
          ))}
        </div>
      ) : (
        <>
          <Card className="mx-4">
            <p className="text-[0.8rem] text-muted-foreground">
              {scope ? `${data.groups.find((g) => g.id === scope)?.name ?? ''} · açık tutar` : 'Toplam açık tutar'}
            </p>
            <p className="mt-1 text-right text-[1.9rem] font-bold leading-none tracking-tight tabular-nums text-foreground">
              {money(total)}
            </p>
            <p className="mt-2 text-right text-[0.78rem] text-muted-foreground">
              {rows.length > 0 ? `${rows.length} açık adisyon` : 'Açık adisyon yok'}
            </p>
          </Card>

          {chips.length > 0 ? <ChipRow options={chips} value={scope} onChange={setGroup} /> : null}

          <UpdatedAt at={updatedAt} refreshing={refreshing} className="px-5" />

          {rows.length === 0 ? (
            <BossMEmptyState
              icon={UtensilsCrossed}
              title="Açık masa yok"
              description="Şu an açık adisyon bulunmuyor. Yenilemek için ekranı aşağı çekin."
            />
          ) : (
            <ListGroup className="mx-4">
              {rows.map((row) => {
                const duration = now ? formatOpenDuration(row.openedAtMs, now) : ''
                return (
                  <ListRow
                    key={row.id}
                    icon={row.isPackage ? ShoppingBag : UtensilsCrossed}
                    iconTone={row.isPackage ? 'info' : 'primary'}
                    chevron={false}
                    onClick={() => setSelectedId(row.id)}
                    title={row.title}
                    subtitle={[
                      scope ? '' : row.salonName,
                      row.waiter,
                      row.channelLabel,
                      row.itemCount > 0 ? `${row.itemCount} ürün` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    value={money(row.amount)}
                    valueSub={[row.openedLabel !== '—' ? row.openedLabel : '', duration].filter(Boolean).join(' · ')}
                  />
                )
              })}
            </ListGroup>
          )}
        </>
      )}

      {selected ? (
        <MasaSheet
          row={selected}
          duration={now ? formatOpenDuration(selected.openedAtMs, now) : ''}
          onClose={() => setSelectedId(null)}
        />
      ) : null}
    </main>
  )
}
