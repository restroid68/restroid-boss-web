'use client'

import { useCallback, useMemo, useState } from 'react'
import { Scale, UserRound, Wallet } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import {
  BossMPeriodChips,
  bossPeriodFor,
  bossPeriodText,
  type BossPeriod,
  type BossPeriodOption,
} from '@/components/boss/rapor/BossMPeriodChips'
import { OptionSheet, ToolChip } from '@/components/boss/rapor/BossMReportParts'
import { BossMShareButton } from '@/components/boss/rapor/BossMShareButton'
import { Bone, Card, ListGroup, ListRow, SectionTitle, TONE_TEXT, type BossTone } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import {
  CASH_SHIFT_NO_PERSONNEL,
  loadCashShiftsPage,
  type BossCashShiftRow,
  type BossCashShiftSummary,
  type CashShiftsPageData,
} from '@/lib/boss-page-data'
import { liraTR } from '@/lib/boss-money'
import { shareBossText, type BossShareOutcome } from '@/lib/boss-share'
import { cn } from '@/lib/utils'

function fmtDt(raw: string | null, withYear = false): string {
  if (!raw) return '—'
  const d = new Date(raw.includes('T') ? raw : raw.replace(' ', 'T'))
  if (Number.isNaN(d.getTime())) return raw
  return d.toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    ...(withYear ? { year: 'numeric' as const } : {}),
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Istanbul',
  })
}

function money(n: number): string {
  return liraTR(n, 2)
}

/** Açık kırmızı, fazla turuncu, fark yoksa nötr. */
function varianceTone(n: number): BossTone {
  if (Math.abs(n) < 0.009) return 'neutral'
  return n < 0 ? 'bad' : 'warn'
}

function varianceWord(n: number): string {
  if (Math.abs(n) < 0.009) return 'Fark yok'
  return n < 0 ? 'Açık' : 'Fazla'
}

const modeLabel = (mode: BossCashShiftRow['mode']) => (mode === 'wallet' ? 'Garson cüzdanı' : 'Havuz kasa')

/** Yüklenen satırlardan dönem özeti (yalnız kapanmış vardiyalar; sunucu özetiyle aynı kural). */
function summarize(rows: BossCashShiftRow[]): BossCashShiftSummary {
  const out: BossCashShiftSummary = { closedCount: 0, shortageAmount: 0, surplusAmount: 0, netVariance: 0 }
  for (const r of rows) {
    if (!r.closedAt) continue
    out.closedCount += 1
    out.netVariance += r.varianceAmount
    if (r.varianceAmount < -0.004) out.shortageAmount += Math.abs(r.varianceAmount)
    else if (r.varianceAmount > 0.004) out.surplusAmount += r.varianceAmount
  }
  return out
}

function Stat({ label, value, tone = 'neutral' }: { label: string; value: string; tone?: BossTone }) {
  return (
    <Card>
      <p className="truncate text-[0.8rem] font-medium text-muted-foreground">{label}</p>
      <p className={cn('mt-1 truncate text-right text-[1.3rem] font-bold tracking-tight tabular-nums', TONE_TEXT[tone])}>
        {value}
      </p>
    </Card>
  )
}

/** Vardiya ayrıntısı — sayılan, beklenen, fark, teslim edilen ve kasada bırakılan. */
function ShiftDetailSheet({ row, onClose }: { row: BossCashShiftRow; onClose: () => void }) {
  const closed = Boolean(row.closedAt)
  const tone = varianceTone(row.varianceAmount)
  // Fark = sayılan − beklenen (kasa kaydı); beklenen buradan geri hesaplanır.
  const expected = row.countedAmount - row.varianceAmount
  const rows: Array<{ label: string; value: string; tone?: BossTone }> = [
    { label: 'Tür', value: modeLabel(row.mode) },
    ...(row.seq > 0 ? [{ label: 'Vardiya sırası', value: String(row.seq) }] : []),
    { label: 'Başlangıç', value: fmtDt(row.startedAt, true) },
    { label: 'Kapanış', value: closed ? fmtDt(row.closedAt, true) : 'Vardiya açık' },
    ...(closed
      ? [
          { label: 'Beklenen tutar', value: money(expected) },
          { label: 'Sayılan tutar', value: money(row.countedAmount) },
          { label: varianceWord(row.varianceAmount) === 'Fark yok' ? 'Fark' : varianceWord(row.varianceAmount), value: money(row.varianceAmount), tone },
          { label: 'Kasadan çekilen (teslim)', value: money(row.dropAmount) },
          { label: 'Kasada bırakılan', value: money(row.floatLeft) },
        ]
      : []),
  ]
  return (
    <BossMBottomSheet
      open
      title={row.personnelName}
      subtitle={`${modeLabel(row.mode)} · ${fmtDt(row.startedAt, true)}`}
      onClose={onClose}
    >
      {closed ? (
        <div className="rounded-2xl bg-surface-2/70 p-4">
          <p className="text-[0.8rem] font-medium text-muted-foreground">Kasa farkı</p>
          <p
            className={cn(
              'mt-1 text-right text-[2rem] font-bold leading-tight tracking-tight tabular-nums',
              TONE_TEXT[tone],
            )}
          >
            {money(row.varianceAmount)}
          </p>
          <p className="mt-1 text-right text-[0.8rem] text-muted-foreground">{varianceWord(row.varianceAmount)}</p>
        </div>
      ) : (
        <p className="rounded-2xl bg-surface-2/70 p-4 text-[0.86rem] leading-relaxed text-muted-foreground">
          Bu vardiya henüz kapanmadı. Sayım ve teslim tutarları kapanışta oluşur.
        </p>
      )}
      <div className="mt-3 overflow-hidden rounded-2xl bg-surface-2/70 [&>*+*]:border-t [&>*+*]:border-border/70">
        {rows.map((r) => (
          <ListRow key={r.label} title={r.label} value={r.value} valueTone={r.tone ?? 'neutral'} />
        ))}
      </div>
    </BossMBottomSheet>
  )
}

const PERIODS: BossPeriodOption[] = [
  { id: 'last7', label: '7 gün' },
  { id: 'last30', label: '30 gün' },
  { id: 'last90', label: '90 gün' },
]

const EMPTY: CashShiftsPageData = {
  items: [],
  summary: { closedCount: 0, shortageAmount: 0, surplusAmount: 0, netVariance: 0 },
  from: '',
  to: '',
  page: 1,
  total: 0,
  hasMore: false,
  source: 'mock',
}

export default function BossMNakitVardiyaPage() {
  const [period, setPeriod] = useState<BossPeriod>(() => bossPeriodFor('last30'))
  const [person, setPerson] = useState('')
  const [personSheet, setPersonSheet] = useState(false)
  const [selected, setSelected] = useState<BossCashShiftRow | null>(null)

  const baseKey = `page:vardiya-liste:${period.from}:${period.to}:`
  const baseLoader = useCallback(
    () => loadCashShiftsPage({ from: period.from, to: period.to }),
    [period.from, period.to],
  )
  const base = useBossLoad(baseLoader, EMPTY, { cacheKey: baseKey })

  // Personel seçilince sunucudan o kişinin vardiyaları ayrıca istenir (özet de ona göre gelir).
  const viewLoader = useCallback(
    () =>
      person
        ? loadCashShiftsPage({ from: period.from, to: period.to, personnelName: person })
        : Promise.resolve<CashShiftsPageData | null>(null),
    [period.from, period.to, person],
  )
  const view = useBossLoad<CashShiftsPageData | null>(viewLoader, null, {
    cacheKey: person ? `${baseKey}${person}` : 'page:vardiya-liste:suzgec-yok',
  })

  const data = person ? (view.data ?? EMPTY) : base.data
  const loading = person ? view.loading : base.loading

  /** «Daha fazla yükle» ile gelen sayfalar — yalnız ekrandaki ilk sayfa için geçerli. */
  const [more, setMore] = useState<{
    of: CashShiftsPageData
    rows: BossCashShiftRow[]
    page: number
    hasMore: boolean
  } | null>(null)
  const [moreLoading, setMoreLoading] = useState(false)
  const [moreError, setMoreError] = useState<string | null>(null)
  const extra = more && more.of === data ? more : null
  const hasMore = extra ? extra.hasMore : data.hasMore
  const lastPage = extra ? extra.page : data.page

  const loaded = useMemo(() => {
    if (!extra) return data.items
    const seen = new Set(data.items.map((r) => r.id))
    return [...data.items, ...extra.rows.filter((r) => !seen.has(r.id))]
  }, [data.items, extra])
  // Sunucu adın içinde arar («Ali» → «Ali Veli» de gelir); ekranda tam ad eşleşmesi uygulanır.
  const items = useMemo(
    () => (person ? loaded.filter((r) => r.personnelName === person) : loaded),
    [loaded, person],
  )

  const names = useMemo(() => {
    const set = new Set<string>()
    for (const r of base.data.items) set.add(r.personnelName)
    if (!person) for (const r of loaded) set.add(r.personnelName)
    if (person) set.add(person)
    // Adı olmayan vardiyalar sunucuda ayrı süzülemez; süzgeç listesine alınmaz.
    set.delete(CASH_SHIFT_NO_PERSONNEL)
    return [...set].sort((a, b) => a.localeCompare(b, 'tr'))
  }, [base.data.items, loaded, person])

  // Kişi süzgecinde tüm satırlar yüklendiyse özet tam ad eşleşmesiyle cihazda hesaplanır.
  const s = person && !hasMore ? summarize(items) : data.summary

  async function loadMore() {
    if (moreLoading) return
    setMoreLoading(true)
    setMoreError(null)
    try {
      const next = await loadCashShiftsPage({
        from: period.from,
        to: period.to,
        personnelName: person || undefined,
        page: lastPage + 1,
      })
      setMore((prev) => ({
        of: data,
        rows: [...(prev && prev.of === data ? prev.rows : []), ...next.items],
        page: next.page,
        hasMore: next.hasMore,
      }))
    } catch (e) {
      setMoreError(e instanceof Error && e.message ? e.message : 'Vardiya raporu alınamadı.')
    } finally {
      setMoreLoading(false)
    }
  }

  async function shareList(): Promise<BossShareOutcome> {
    if (items.length === 0) return 'failed'
    const lines = [
      'Nakit vardiyalar',
      `${bossPeriodText(period)}${person ? ` · ${person}` : ''}`,
      `Net fark: ${money(s.netVariance)} · Kasa açığı: ${money(s.shortageAmount)} · Kasa fazlası: ${money(s.surplusAmount)}`,
      `${s.closedCount} kapanmış vardiya`,
      ...items.map(
        (r) =>
          `${fmtDt(r.startedAt)} · ${r.personnelName} · ${modeLabel(r.mode)} · ${
            r.closedAt ? `${varianceWord(r.varianceAmount)} ${money(r.varianceAmount)}` : 'açık'
          }`,
      ),
      hasMore ? 'Liste devam ediyor; yalnız yüklenen vardiyalar paylaşıldı.' : '',
    ]
    return shareBossText('Nakit vardiyalar', lines.filter(Boolean).join('\n').replace(/\u00A0/g, ' '))
  }

  return (
    <main className="flex flex-col gap-3 pb-8">
      {selected ? <ShiftDetailSheet row={selected} onClose={() => setSelected(null)} /> : null}

      <BossMPageHeader
        title="Nakit vardiyalar"
        subtitle="Çekmece ve garson cüzdanı teslimleri"
        showBack
        trailing={<BossMShareButton onShare={shareList} disabled={items.length === 0} />}
      />

      <div className="flex flex-col gap-1.5">
        <BossMPeriodChips options={PERIODS} value={period} onChange={setPeriod} />
        <div className="flex items-center gap-3 px-4">
          {names.length > 1 || person ? (
            <ToolChip
              icon={UserRound}
              label={person || 'Personel'}
              active={Boolean(person)}
              onClick={() => setPersonSheet(true)}
              onClear={() => setPerson('')}
            />
          ) : null}
          <p className="min-w-0 flex-1 truncate text-[0.76rem] text-muted-foreground">{bossPeriodText(period)}</p>
        </div>
      </div>

      <div className="px-4">
        <Card>
          <p className="text-[0.8rem] font-medium text-muted-foreground">Net fark</p>
          <p
            className={cn(
              'mt-1 text-right text-[2rem] font-bold leading-tight tracking-tight tabular-nums',
              TONE_TEXT[varianceTone(s.netVariance)],
            )}
          >
            {money(s.netVariance)}
          </p>
          <p className="mt-1 text-right text-[0.8rem] text-muted-foreground">{s.closedCount} kapanmış vardiya</p>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-2.5 px-4">
        <Stat label="Kasa açığı" value={money(s.shortageAmount)} tone={s.shortageAmount > 0.009 ? 'bad' : 'neutral'} />
        <Stat label="Kasa fazlası" value={money(s.surplusAmount)} tone={s.surplusAmount > 0.009 ? 'warn' : 'neutral'} />
      </div>

      {loading && items.length === 0 ? (
        <div className="flex flex-col gap-2.5 px-4">
          {[...Array(4)].map((_, i) => (
            <Bone key={i} className="h-[3.8rem] !rounded-2xl" />
          ))}
        </div>
      ) : items.length === 0 && !hasMore ? (
        <BossMEmptyState
          icon={Scale}
          title="Vardiya kaydı yok"
          description={
            person
              ? 'Bu dönemde seçilen personelin nakit teslimi görünmüyor.'
              : 'Bu dönemde nakit teslimi görünmüyor. Farklı bir dönem seçmeyi deneyin.'
          }
        />
      ) : (
        <section className="flex flex-col">
          <SectionTitle>
            {person || data.total <= items.length
              ? `${items.length} vardiya`
              : `${data.total} vardiyanın ilk ${items.length} tanesi`}
          </SectionTitle>
          <ListGroup className="mx-4">
            {items.map((row) => {
              const tone = varianceTone(row.varianceAmount)
              return (
                <ListRow
                  key={row.id}
                  icon={Wallet}
                  iconTone={tone === 'neutral' ? 'primary' : tone}
                  title={row.personnelName}
                  subtitle={`${modeLabel(row.mode)} · ${fmtDt(row.startedAt)}${
                    row.closedAt ? ` – ${fmtDt(row.closedAt)}` : ' · açık'
                  }`}
                  value={row.closedAt ? money(row.varianceAmount) : undefined}
                  valueTone={tone}
                  valueSub={row.closedAt ? varianceWord(row.varianceAmount) : 'Açık vardiya'}
                  onClick={() => setSelected(row)}
                />
              )
            })}
          </ListGroup>
        </section>
      )}

      {hasMore ? (
        <button
          type="button"
          disabled={moreLoading}
          onClick={() => void loadMore()}
          className="mx-4 flex h-12 items-center justify-center rounded-2xl bg-card text-[0.9rem] font-semibold text-primary active:bg-surface-2 disabled:opacity-50"
        >
          {moreLoading ? 'Yükleniyor…' : 'Daha fazla yükle'}
        </button>
      ) : null}
      {moreError ? (
        <p role="alert" className="mx-5 text-[0.8rem] font-medium text-danger">
          {moreError}
        </p>
      ) : null}

      <section className="flex flex-col pt-1">
        <SectionTitle>İlgili</SectionTitle>
        <ListGroup className="mx-4">
          <ListRow title="Z raporları" subtitle="Gün sonu kasa kapanış fişleri" href="/boss-m/raporlar/z" />
          <ListRow title="Puantaj" subtitle="Personelin giriş çıkış saatleri" href="/boss-m/personel/puantaj" />
        </ListGroup>
      </section>

      {personSheet ? (
        <OptionSheet
          title="Personel"
          options={names.map((n) => ({ value: n, label: n }))}
          value={person}
          onClose={() => setPersonSheet(false)}
          onPick={(v) => {
            setPerson(v)
            setPersonSheet(false)
          }}
        />
      ) : null}
    </main>
  )
}
