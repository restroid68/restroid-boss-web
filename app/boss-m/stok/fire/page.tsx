'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarDays, Flame } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, Card, ChipRow, ListGroup, ListRow, SectionTitle, Segmented, UpdatedAt } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { liraTR } from '@/lib/boss-money'
import {
  EMPTY_FIRE_PAGE,
  STOK_CACHE,
  fireRangeForDays,
  formatStokQty,
  formatYmdShort,
  loadFirePage,
  type FireLine,
} from '@/lib/boss-stok-data'
import { BOSS_DAY_LOOKBACK_DAYS, addDaysYmd, bossTodayYmd, isBossYmd } from '@/lib/boss-wall-clock'
import { ALL_WAREHOUSES, warehouseChipOptions } from '../stok-parts'

type Period = 'today' | '7' | '30' | 'custom'

const PERIODS: Array<{ id: Period; label: string }> = [
  { id: 'today', label: 'Bugün' },
  { id: '7', label: '7 gün' },
  { id: '30', label: '30 gün' },
  { id: 'custom', label: 'Tarih seç' },
]

const PAGE = 60

function money(n: number): string {
  return liraTR(n, n % 1 === 0 ? 0 : 2)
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
  const today = bossTodayYmd()
  const min = addDaysYmd(today, -BOSS_DAY_LOOKBACK_DAYS)
  const [f, setF] = useState(from)
  const [t, setT] = useState(to)
  useEffect(() => {
    if (!open) return
    setF(from)
    setT(to)
  }, [open, from, to])
  const valid = isBossYmd(f) && isBossYmd(t)

  return (
    <BossMBottomSheet
      open={open}
      title="Tarih aralığı"
      compact
      onClose={onClose}
      footer={
        <button
          type="button"
          disabled={!valid}
          onClick={() => {
            const a = f > t ? t : f
            const b = f > t ? f : t
            const clamp = (d: string) => (d > today ? today : d < min ? min : d)
            onApply(clamp(a), clamp(b))
          }}
          className="min-h-[3rem] w-full rounded-xl bg-primary text-[0.95rem] font-semibold text-primary-foreground disabled:opacity-50"
        >
          Uygula
        </button>
      }
    >
      <div className="grid grid-cols-2 gap-3 pb-2">
        <label className="flex flex-col gap-1.5">
          <span className="text-[0.78rem] font-medium text-muted-foreground">Başlangıç</span>
          <input
            type="date"
            value={f}
            min={min}
            max={today}
            onChange={(e) => setF(e.target.value)}
            className="h-12 rounded-xl bg-surface-2 px-3 text-[0.92rem] text-foreground outline-none"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-[0.78rem] font-medium text-muted-foreground">Bitiş</span>
          <input
            type="date"
            value={t}
            min={min}
            max={today}
            onChange={(e) => setT(e.target.value)}
            className="h-12 rounded-xl bg-surface-2 px-3 text-[0.92rem] text-foreground outline-none"
          />
        </label>
      </div>
    </BossMBottomSheet>
  )
}

export default function BossMStokFirePage() {
  const [period, setPeriod] = useState<Period>('today')
  const [custom, setCustom] = useState<{ from: string; to: string } | null>(null)
  const [rangeOpen, setRangeOpen] = useState(false)
  const [warehouse, setWarehouse] = useState(ALL_WAREHOUSES)
  const [limit, setLimit] = useState(PAGE)
  const [selected, setSelected] = useState<FireLine | null>(null)

  // Dönem iş gününe göre hesaplanır (gece yarısından sonraki satışlar önceki güne aittir).
  const range =
    period === 'custom' && custom
      ? custom
      : fireRangeForDays(period === '7' ? 7 : period === '30' ? 30 : 1)
  const loader = useCallback(() => loadFirePage(range.from, range.to), [range.from, range.to])
  const { data, loading, updatedAt, refreshing } = useBossLoad(loader, EMPTY_FIRE_PAGE, {
    cacheKey: STOK_CACHE.fire(range.from, range.to),
    ttlMs: 45_000,
  })

  const chips = useMemo(() => warehouseChipOptions(data.warehouses), [data.warehouses])
  const scope = chips.some((c) => c.id === warehouse) ? warehouse : ALL_WAREHOUSES
  const warehouseName = (id: string) => data.warehouses.find((w) => w.id === id)?.name ?? ''

  const lines = useMemo(
    () => (scope ? data.lines.filter((l) => l.warehouseId === scope) : data.lines),
    [data.lines, scope],
  )
  /** Toplam fiş toplamlarından alınır: kalem tutarı hesaplanamayan fişler de sayılır. */
  const { total, slipCount } = useMemo(() => {
    const seen = new Map<string, number>()
    for (const l of lines) seen.set(l.slipId, l.slipTotal)
    let sum = 0
    for (const v of seen.values()) sum += v
    return { total: sum, slipCount: seen.size }
  }, [lines])

  useEffect(() => {
    setLimit(PAGE)
  }, [range.from, range.to, scope])

  function pickPeriod(next: Period) {
    if (next === 'custom') {
      setRangeOpen(true)
      return
    }
    setPeriod(next)
  }

  const rangeLabel =
    range.from === range.to
      ? formatYmdShort(range.from)
      : `${formatYmdShort(range.from)} – ${formatYmdShort(range.to)}`
  const title =
    period === 'today' ? 'Bugünkü fire tutarı' : period === 'custom' ? 'Seçilen dönemde fire tutarı' : `Son ${period} günde fire tutarı`

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader title="Fire" subtitle="Zayi olarak çıkılan mallar" showBack />

      <Segmented<Period> className="mx-4" value={period} onChange={pickPeriod} options={PERIODS} />

      {period === 'custom' && custom ? (
        <button
          type="button"
          onClick={() => setRangeOpen(true)}
          className="mx-4 flex min-h-[2.75rem] items-center gap-2.5 rounded-xl bg-card px-3.5 text-left text-[0.88rem] font-medium text-foreground active:bg-surface-2"
        >
          <CalendarDays size={17} className="shrink-0 text-primary" />
          <span className="min-w-0 flex-1 truncate">{rangeLabel}</span>
          <span className="text-[0.8rem] font-semibold text-primary">Değiştir</span>
        </button>
      ) : null}

      {chips.length > 0 ? <ChipRow options={chips} value={scope} onChange={setWarehouse} /> : null}

      {loading ? (
        <div className="mx-4 flex flex-col gap-2.5">
          <Bone className="h-[5.6rem] rounded-2xl" />
          {[...Array(4)].map((_, i) => (
            <Bone key={i} className="h-[3.8rem] rounded-2xl" />
          ))}
        </div>
      ) : (
        <>
          <Card className="mx-4">
            <p className="text-[0.8rem] text-muted-foreground">{title}</p>
            <p
              className={
                'mt-1 text-right text-[1.9rem] font-bold leading-none tracking-tight tabular-nums ' +
                (lines.length > 0 ? 'text-danger' : 'text-foreground')
              }
            >
              {money(total)}
            </p>
            <p className="mt-2 text-right text-[0.78rem] text-muted-foreground">
              {lines.length > 0 ? `${slipCount} fiş · ${lines.length} kalem` : 'Bu dönemde fire girilmedi'}
            </p>
          </Card>

          {data.truncated ? (
            <p role="alert" className="mx-4 rounded-xl bg-warning/12 px-3.5 py-2.5 text-[0.82rem] font-medium text-warning">
              Bu dönemde çok fazla stok çıkışı var; kayıtların tamamı getirilemedi ve toplam eksik olabilir. Daha
              kısa bir tarih aralığı seçin.
            </p>
          ) : null}

          <UpdatedAt at={updatedAt} refreshing={refreshing} className="-mt-1.5 px-5" />

          {lines.length === 0 ? (
            <BossMEmptyState
              icon={Flame}
              title="Fire kaydı yok"
              description="Yönetim panelinde «Zayiat» türüyle girilen stok çıkışları burada görünür."
            />
          ) : (
            <section>
              <SectionTitle>Fire verilen malzemeler</SectionTitle>
              <ListGroup className="mx-4">
                {lines.slice(0, limit).map((line) => (
                  <ListRow
                    key={line.id}
                    icon={Flame}
                    iconTone="bad"
                    chevron={false}
                    onClick={() => setSelected(line)}
                    title={line.name}
                    subtitle={[
                      `${formatStokQty(line.qty)} ${line.unit}`,
                      scope ? '' : warehouseName(line.warehouseId),
                      line.reason,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    value={line.amount != null ? money(line.amount) : '—'}
                    valueTone={line.amount != null ? 'bad' : 'neutral'}
                    valueSub={line.date}
                  />
                ))}
                {lines.length > limit ? (
                  <ListRow
                    chevron={false}
                    onClick={() => setLimit((n) => n + PAGE)}
                    title={
                      <span className="font-semibold text-primary">
                        Daha fazla göster ({lines.length - limit} kalem daha)
                      </span>
                    }
                  />
                ) : null}
              </ListGroup>
            </section>
          )}
        </>
      )}

      <BossMBottomSheet
        open={Boolean(selected)}
        title={selected?.name ?? ''}
        subtitle={selected?.date}
        compact
        onClose={() => setSelected(null)}
      >
        {selected ? (
          <div className="flex flex-col gap-3 pb-2">
            <ListGroup>
              <ListRow title="Miktar" value={`${formatStokQty(selected.qty)} ${selected.unit}`} />
              <ListRow
                title="Tutar"
                value={selected.amount != null ? money(selected.amount) : '—'}
                valueTone={selected.amount != null ? 'bad' : 'neutral'}
              />
              {selected.slipLineCount > 1 ? (
                <ListRow title={`Fiş toplamı (${selected.slipLineCount} kalem)`} value={money(selected.slipTotal)} />
              ) : null}
              <ListRow title="Çıkış türü" value={selected.reason} />
              {warehouseName(selected.warehouseId) ? (
                <ListRow title="Depo" value={warehouseName(selected.warehouseId)} />
              ) : null}
              {selected.by ? <ListRow title="Kaydeden" value={selected.by} /> : null}
            </ListGroup>
            {selected.slipLineCount > 1 ? (
              <p className="px-1 text-[0.76rem] leading-snug text-muted-foreground">
                {selected.amount != null
                  ? 'Fişte yalnız toplam tutar saklanır; kalem tutarı bu toplamın güncel malzeme maliyetine göre paylaştırılmış halidir.'
                  : 'Fişte yalnız toplam tutar saklanır; bu kalemin payı hesaplanamadı.'}
              </p>
            ) : null}
            {selected.note ? (
              <p className="rounded-[0.7rem] bg-surface-2 px-3 py-2 text-[0.82rem] leading-snug text-ink-soft">
                {selected.note}
              </p>
            ) : null}
          </div>
        ) : (
          <span />
        )}
      </BossMBottomSheet>

      <RangeSheet
        open={rangeOpen}
        from={custom?.from ?? range.from}
        to={custom?.to ?? range.to}
        onClose={() => setRangeOpen(false)}
        onApply={(from, to) => {
          setCustom({ from, to })
          setPeriod('custom')
          setRangeOpen(false)
        }}
      />
    </main>
  )
}
