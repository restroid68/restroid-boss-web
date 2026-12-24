'use client'

import { useEffect, useMemo, useState } from 'react'
import { ClipboardCheck, ClipboardList } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import {
  Bone,
  Card,
  ChipRow,
  ListGroup,
  ListRow,
  Pill,
  Segmented,
  TONE_BAR,
  TONE_SOFT,
  type BossTone,
} from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { liraTR } from '@/lib/boss-money'
import {
  EMPTY_SAYIMLAR,
  STOK_CACHE,
  formatStokQty,
  loadSayimDetail,
  loadSayimlarPage,
  type SayimDetail,
  type SayimLine,
  type SayimRow,
} from '@/lib/boss-stok-data'
import { cn } from '@/lib/utils'

type Tab = 'open' | 'closed'
type LineFilter = 'diff' | 'all' | 'uncounted'

function progressPercent(counted: number, total: number) {
  if (total === 0) return 100
  return Math.round((counted / total) * 100)
}

function signedMoney(n: number): string {
  const body = liraTR(Math.abs(n), Math.abs(n) % 1 === 0 ? 0 : 2)
  return n > 0 ? `+${body}` : n < 0 ? `-${body}` : body
}

function signedQty(n: number, unit: string): string {
  return `${n > 0 ? '+' : ''}${formatStokQty(n)} ${unit}`
}

function SayimCard({ sayim, onOpen }: { sayim: SayimRow; onOpen: () => void }) {
  const tone: BossTone = sayim.open ? 'warn' : 'good'
  const Icon = sayim.open ? ClipboardList : ClipboardCheck
  const pct = progressPercent(sayim.counted, sayim.total)

  return (
    <Card onClick={onOpen} aria-label={`${sayim.warehouseName} sayımı, ayrıntıyı aç`}>
      <div className="flex items-center gap-3.5">
        <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-[0.8rem]', TONE_SOFT[tone])}>
          <Icon size={21} strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.98rem] font-semibold leading-snug text-foreground">{sayim.warehouseName}</p>
          <p className="mt-0.5 truncate text-[0.78rem] text-muted-foreground">
            {[sayim.date, sayim.createdBy, sayim.kindLabel].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Pill tone={tone}>{sayim.open ? 'Sürüyor' : 'Tamamlandı'}</Pill>
      </div>

      <div className="mt-3.5 flex items-baseline justify-between gap-3">
        <span className="text-[0.8rem] text-ink-soft tabular-nums">
          {sayim.counted} / {sayim.total} kalem sayıldı
        </span>
        {!sayim.open && sayim.diffAmount != null ? (
          <span
            className={cn(
              'text-[0.86rem] font-semibold tabular-nums',
              sayim.diffAmount < 0 ? 'text-danger' : sayim.diffAmount > 0 ? 'text-success' : 'text-foreground',
            )}
          >
            Fark {signedMoney(sayim.diffAmount)}
          </span>
        ) : (
          <span className="text-[0.86rem] font-semibold tabular-nums text-foreground">%{pct}</span>
        )}
      </div>
      <div className="mt-1.5 h-[0.38rem] overflow-hidden rounded-full bg-surface-2">
        <div className={cn('h-full rounded-full', TONE_BAR[tone])} style={{ width: `${Math.max(2, pct)}%` }} />
      </div>
    </Card>
  )
}

function lineSubtitle(line: SayimLine): string {
  const counted = line.counted != null ? `Sayılan ${formatStokQty(line.counted)} ${line.unit}` : 'Sayılmadı'
  const expected = line.expected != null ? `Beklenen ${formatStokQty(line.expected)} ${line.unit}` : ''
  return [counted, expected].filter(Boolean).join(' · ')
}

const LINE_PAGE = 80

function SayimDetailSheet({ sayim, onClose }: { sayim: SayimRow; onClose: () => void }) {
  const [detail, setDetail] = useState<SayimDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<LineFilter>('diff')
  const [limit, setLimit] = useState(LINE_PAGE)
  const [attempt, setAttempt] = useState(0)

  // Kalemler pencere açılınca bir kez çekilir.
  useEffect(() => {
    let cancelled = false
    setDetail(null)
    setError(null)
    loadSayimDetail(sayim.id)
      .then((d) => {
        if (!cancelled) setDetail(d)
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error && e.message ? e.message : 'Sayım ayrıntısı alınamadı.')
      })
    return () => {
      cancelled = true
    }
  }, [sayim.id, attempt])

  const head = detail?.sayim ?? sayim
  const lines = detail?.lines ?? []
  const diffLines = useMemo(
    () =>
      lines
        .filter((l) => l.diff != null && Math.abs(l.diff) > 1e-9)
        .sort((a, b) => Math.abs(b.diffAmount ?? 0) - Math.abs(a.diffAmount ?? 0) || Math.abs(b.diff ?? 0) - Math.abs(a.diff ?? 0)),
    [lines],
  )
  const uncounted = useMemo(() => lines.filter((l) => l.counted == null), [lines])
  const shown = filter === 'diff' ? diffLines : filter === 'uncounted' ? uncounted : lines
  const estimatedDiff = diffLines.reduce((a, l) => a + (l.diffAmount ?? 0), 0)
  const canSeeDiff = detail?.canViewExpected !== false

  useEffect(() => {
    setLimit(LINE_PAGE)
  }, [filter])

  return (
    <BossMBottomSheet
      open
      title={`${head.warehouseName} sayımı`}
      subtitle={[head.date, head.createdBy].filter(Boolean).join(' · ') || undefined}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3 pb-2">
        <ListGroup>
          <ListRow title="Durum" value={head.open ? 'Sürüyor' : 'Tamamlandı'} valueTone={head.open ? 'warn' : 'good'} />
          <ListRow title="Sayılan kalem" value={`${head.counted} / ${head.total}`} />
          {head.kindLabel ? <ListRow title="Sayım türü" value={head.kindLabel} /> : null}
          {head.closedAt ? <ListRow title="Tamamlanma" value={head.closedAt} /> : null}
          {!head.open && head.diffAmount != null ? (
            <ListRow
              title="Toplam fark tutarı"
              value={signedMoney(head.diffAmount)}
              valueTone={head.diffAmount < 0 ? 'bad' : head.diffAmount > 0 ? 'good' : 'neutral'}
            />
          ) : null}
          {head.open && detail && canSeeDiff && diffLines.length > 0 ? (
            <ListRow
              title="Şu ana kadarki fark"
              subtitle="Güncel malzeme maliyetiyle, yaklaşık"
              value={signedMoney(estimatedDiff)}
              valueTone={estimatedDiff < 0 ? 'bad' : estimatedDiff > 0 ? 'good' : 'neutral'}
            />
          ) : null}
        </ListGroup>

        {head.description ? (
          <p className="rounded-[0.7rem] bg-surface-2 px-3 py-2 text-[0.82rem] leading-snug text-ink-soft">
            {head.description}
          </p>
        ) : null}
        {head.open && head.closingLabel ? (
          <p className="px-1 text-[0.76rem] leading-snug text-muted-foreground">
            Sayım tamamlanınca: {head.closingLabel.toLocaleLowerCase('tr-TR')}. Sayım yönetim panelinden tamamlanır.
          </p>
        ) : null}

        {error ? (
          <div role="alert" className="rounded-xl bg-danger/10 px-3.5 py-2.5 text-[0.82rem] font-medium text-danger">
            <p>{error}</p>
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-1.5 font-semibold underline">
              Tekrar dene
            </button>
          </div>
        ) : !detail ? (
          <div className="flex flex-col gap-2">
            {[...Array(4)].map((_, i) => (
              <Bone key={i} className="h-[3.4rem] rounded-2xl" />
            ))}
          </div>
        ) : (
          <>
            {!canSeeDiff ? (
              <p className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-[0.8rem] leading-snug text-ink-soft">
                Beklenen miktarları ve farkları görme yetkiniz yok; yalnız sayılan miktarlar gösteriliyor.
              </p>
            ) : null}
            <ChipRow<LineFilter>
              className="-mx-4"
              value={filter}
              onChange={setFilter}
              options={[
                { id: 'diff', label: 'Fark olanlar', count: diffLines.length },
                { id: 'all', label: 'Tüm kalemler', count: lines.length },
                { id: 'uncounted', label: 'Sayılmayanlar', count: uncounted.length },
              ]}
            />
            {shown.length === 0 ? (
              <p className="rounded-2xl bg-card px-4 py-3 text-[0.84rem] text-muted-foreground">
                {filter === 'diff'
                  ? canSeeDiff
                    ? 'Sayılan kalemlerde fark yok.'
                    : 'Farklar gösterilemiyor.'
                  : filter === 'uncounted'
                    ? 'Sayılmayan kalem yok.'
                    : 'Bu sayımda kalem yok.'}
              </p>
            ) : (
              <ListGroup>
                {shown.slice(0, limit).map((line) => (
                  <ListRow
                    key={line.id}
                    title={line.name}
                    subtitle={lineSubtitle(line)}
                    value={
                      line.diff == null
                        ? line.counted != null
                          ? `${formatStokQty(line.counted)} ${line.unit}`
                          : '—'
                        : Math.abs(line.diff) < 1e-9
                          ? 'Fark yok'
                          : signedQty(line.diff, line.unit)
                    }
                    valueTone={
                      line.diff == null || Math.abs(line.diff) < 1e-9 ? 'neutral' : line.diff < 0 ? 'bad' : 'good'
                    }
                    valueSub={
                      line.diffAmount != null && Math.abs(line.diffAmount) >= 0.005
                        ? signedMoney(line.diffAmount)
                        : undefined
                    }
                  />
                ))}
                {shown.length > limit ? (
                  <ListRow
                    chevron={false}
                    onClick={() => setLimit((n) => n + LINE_PAGE)}
                    title={
                      <span className="font-semibold text-primary">
                        Daha fazla göster ({shown.length - limit} kalem daha)
                      </span>
                    }
                  />
                ) : null}
              </ListGroup>
            )}
            {canSeeDiff && diffLines.some((l) => l.diffAmount != null) ? (
              <p className="px-1 text-[0.74rem] leading-snug text-muted-foreground">
                Kalem fark tutarları güncel malzeme maliyetiyle hesaplanır; yaklaşık değerdir.
              </p>
            ) : null}
          </>
        )}
      </div>
    </BossMBottomSheet>
  )
}

export default function BossMStokSayimlarPage() {
  const { data, loading } = useBossLoad(loadSayimlarPage, EMPTY_SAYIMLAR, {
    cacheKey: STOK_CACHE.sayimlar,
    ttlMs: 45_000,
  })
  const [activeTab, setActiveTab] = useState<Tab>('open')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const acik = data.sayimlar.filter((s) => s.open)
  const kapali = data.sayimlar.filter((s) => !s.open)
  const filtered = activeTab === 'open' ? acik : kapali
  const selected = selectedId ? (data.sayimlar.find((s) => s.id === selectedId) ?? null) : null
  const missing = data.total - data.sayimlar.length

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader title="Sayımlar" showBack />

      <Segmented<Tab>
        className="mx-4"
        value={activeTab}
        onChange={setActiveTab}
        options={[
          { id: 'open', label: `Süren (${acik.length})` },
          { id: 'closed', label: `Tamamlanan (${kapali.length})` },
        ]}
      />

      {loading ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(3)].map((_, i) => (
            <Bone key={i} className="h-[7.2rem] rounded-2xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <BossMEmptyState
          icon={ClipboardList}
          title={activeTab === 'open' ? 'Süren sayım yok' : 'Tamamlanan sayım yok'}
          description="Sayımlar yönetim panelinden başlatılır ve tamamlanır; durumu ve farkları buradan izlenir."
        />
      ) : (
        <div className="mx-4 flex flex-col gap-2.5">
          {filtered.map((sayim) => (
            <SayimCard key={sayim.id} sayim={sayim} onOpen={() => setSelectedId(sayim.id)} />
          ))}
        </div>
      )}

      {!loading && missing > 0 ? (
        <p className="mx-5 text-[0.76rem] leading-snug text-muted-foreground">
          En yeni {data.sayimlar.length} sayım gösteriliyor; {missing} eski sayım için yönetim paneline bakın.
        </p>
      ) : null}

      {selected ? <SayimDetailSheet sayim={selected} onClose={() => setSelectedId(null)} /> : null}
    </main>
  )
}
