'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronDown,
  FileSearch,
  GitCompareArrows,
  Layers,
  RefreshCw,
  SlidersHorizontal,
  Star,
} from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMRangeBar } from '@/components/boss/rapor/BossMRangeBar'
import {
  DeltaBadge,
  DensityHeatmap,
  OptionSheet,
  SearchField,
  SectionCard,
  SortSheet,
  SummaryCards,
  ToolChip,
  TrendBars,
  deltaPct,
  type ReportSort,
} from '@/components/boss/rapor/BossMReportParts'
import { useBossLoad } from '@/hooks/use-boss-load'
import { bossHaptic } from '@/lib/boss-haptic'
import {
  bossReportId,
  bossReportRunCacheKey,
  foldSearch,
  formatBossRange,
  groupableColumns,
  isBossReportArea,
  loadBossReportCatalog,
  metricColumn,
  parseReportDateTime,
  parseReportNumber,
  previousBossRange,
  isMergedUnitColumn,
  primaryColumn,
  reportCellText,
  reportRowTitle,
  reportSecondaryText,
  pushRecentReport,
  readReportFavorites,
  readStoredBossRange,
  runBossReport,
  sortReportRows,
  storeBossRange,
  sumReportRows,
  toggleReportFavorite,
  type BossRange,
  type BossReportArea,
  type BossReportCatalog,
  type BossReportColumn,
  type BossReportResult,
  type BossReportRow,
} from '@/lib/boss-reports'
import { cn } from '@/lib/utils'

const EMPTY_CATALOG: BossReportCatalog = { reports: [], unavailable: [] }
const PAGE_STEP = 120

/** Açılışta kendiliğinden gruplanan raporlar (sütun anahtarı). */
const DEFAULT_GROUP: Record<string, string> = {
  'orders:product': 'category',
  'stock:product_recipes': 'product',
}

/** Artışı kötü sayılan sütunlar — kıyas rozetinde renk ters çevrilir. */
const INVERSE_COLUMNS = new Set(['discount', 'comp', 'loss', 'cancel', 'waste'])

export default function BossMRaporGoruntulePage() {
  return (
    <Suspense fallback={<ViewerSkeleton />}>
      <ReportViewer />
    </Suspense>
  )
}

function ViewerSkeleton() {
  return (
    <main className="flex flex-col gap-3 px-4 pb-8 pt-4">
      <div className="boss-skeleton h-10 rounded-full" />
      <div className="grid grid-cols-2 gap-2.5">
        <div className="boss-skeleton col-span-2 h-24 rounded-2xl" />
        <div className="boss-skeleton h-20 rounded-2xl" />
        <div className="boss-skeleton h-20 rounded-2xl" />
      </div>
      {[...Array(6)].map((_, i) => (
        <div key={i} className="boss-skeleton h-14 rounded-2xl" />
      ))}
    </main>
  )
}

function ReportViewer() {
  const params = useSearchParams()
  const areaRaw = params.get('alan')
  const area: BossReportArea = isBossReportArea(areaRaw) ? areaRaw : 'orders'
  const key = (params.get('rapor') ?? '').trim()
  const reportId = bossReportId(area, key)

  const { data: catalog } = useBossLoad(loadBossReportCatalog, EMPTY_CATALOG, {
    cacheKey: 'page:rapor-katalog-view',
    ttlMs: 600_000,
  })
  const meta = catalog.reports.find((r) => r.area === area && r.key === key) ?? null
  const usesDateRange = meta ? meta.usesDateRange : true

  const [range, setRange] = useState<BossRange>(() => readStoredBossRange())
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<ReportSort | null>(null)
  const [groupKey, setGroupKey] = useState<string | null | undefined>(undefined)
  const [compare, setCompare] = useState(false)
  const [sheet, setSheet] = useState<null | { kind: 'filter'; key: string } | { kind: 'sort' } | { kind: 'group' }>(null)
  const [favorite, setFavorite] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [toggledGroups, setToggledGroups] = useState<Set<string>>(() => new Set())
  const [limit, setLimit] = useState(PAGE_STEP)

  useEffect(() => {
    if (!key) return
    setFavorite(readReportFavorites().includes(reportId))
    pushRecentReport(reportId)
  }, [reportId, key])

  const changeRange = useCallback((next: BossRange) => {
    setRange(next)
    storeBossRange(next)
    setLimit(PAGE_STEP)
  }, [])

  const runInput = useMemo(
    () => ({
      area,
      key,
      fromDay: usesDateRange ? range.from : undefined,
      toDay: usesDateRange ? range.to : undefined,
      filters,
    }),
    [area, key, usesDateRange, range.from, range.to, filters],
  )
  const loader = useCallback(() => runBossReport(runInput), [runInput])
  const {
    data: result,
    loading,
    error,
    reload,
  } = useBossLoad<BossReportResult | null>(loader, null, {
    cacheKey: key ? bossReportRunCacheKey(runInput) : undefined,
  })

  const prevRange = useMemo(() => previousBossRange(range), [range])
  const canCompare = usesDateRange
  const prevInput = useMemo(
    () => ({ area, key, fromDay: prevRange.from, toDay: prevRange.to, filters }),
    [area, key, prevRange.from, prevRange.to, filters],
  )
  const prevLoader = useCallback(
    () => (compare && canCompare ? runBossReport(prevInput) : Promise.resolve(null)),
    [compare, canCompare, prevInput],
  )
  const { data: previous, loading: prevLoading } = useBossLoad<BossReportResult | null>(
    prevLoader,
    null,
    { cacheKey: compare && canCompare && key ? bossReportRunCacheKey(prevInput) : 'page:rapor:kiyas-kapali' },
  )
  const prevResult = compare && canCompare ? previous : null

  const columns = result?.columns ?? []
  const allRows = result?.rows ?? []
  const primary = useMemo(() => primaryColumn(columns), [columns])
  const metric = useMemo(() => metricColumn(columns), [columns])
  const groupCols = useMemo(() => groupableColumns(columns, allRows), [columns, allRows])

  // undefined = kullanıcı seçmedi → rapora özgü varsayılan (ürün raporu kategoriye göre açılır).
  const effectiveGroupKey =
    groupKey === undefined
      ? groupCols.some((c) => c.key === DEFAULT_GROUP[reportId])
        ? DEFAULT_GROUP[reportId]
        : null
      : groupKey && groupCols.some((c) => c.key === groupKey)
        ? groupKey
        : null
  const groupCol = groupCols.find((c) => c.key === effectiveGroupKey) ?? null

  const textKeys = useMemo(
    () => columns.filter((c) => c.kind === 'text' || c.kind === 'datetime').map((c) => c.key),
    [columns],
  )
  const rows = useMemo(() => {
    const f = foldSearch(query)
    let list = allRows
    if (f) list = list.filter((r) => textKeys.some((k) => foldSearch(r[k] ?? '').includes(f)))
    const sortCol = sort ? columns.find((c) => c.key === sort.key) : null
    if (sort && sortCol) list = sortReportRows(list, sortCol, sort.dir)
    return list
  }, [allRows, query, sort, columns, textKeys])

  const metricMax = useMemo(() => {
    if (!metric) return 0
    let max = 0
    for (const r of rows) max = Math.max(max, Math.abs(parseReportNumber(r[metric.key])))
    return max
  }, [rows, metric])

  const prevByPrimary = useMemo(() => {
    const map = new Map<string, BossReportRow>()
    if (!prevResult || !primary) return map
    for (const r of prevResult.rows) map.set(reportRowTitle(columns, primary, r).text, r)
    return map
  }, [prevResult, primary, columns])

  const searching = query.trim().length > 0
  const totals = useMemo(
    () => (searching || !result?.totalRow ? sumReportRows(columns, rows) : result.totalRow),
    [searching, result, columns, rows],
  )

  const groups = useMemo(() => {
    if (!groupCol) return null
    const map = new Map<string, BossReportRow[]>()
    for (const r of rows) {
      const g = r[groupCol.key] && r[groupCol.key] !== '—' ? r[groupCol.key] : 'Diğer'
      const list = map.get(g)
      if (list) list.push(r)
      else map.set(g, [r])
    }
    const list = [...map.entries()].map(([name, items]) => {
      const sums = sumReportRows(columns, items)
      return { name, items, sums, value: metric ? parseReportNumber(sums[metric.key]) : items.length }
    })
    list.sort((a, b) => b.value - a.value)
    return list
  }, [groupCol, rows, columns, metric])
  const groupTotal = groups?.reduce((a, g) => a + g.value, 0) ?? 0
  const groupsOpenByDefault = searching || rows.length <= 30

  const dayColumn = useMemo(() => {
    if (!primary || !metric || rows.length < 2 || rows.length > 62) return null
    return rows.every((r) => parseReportDateTime(r[primary.key]) > 0) ? primary : null
  }, [primary, metric, rows])

  // Sıra numarası yalnız özet (toplama) raporlarında anlamlı: gün / işlem dökümlerinde gösterilmez.
  const ranked =
    Boolean(metric) &&
    !dayColumn &&
    !columns.some((c) => c.kind === 'datetime') &&
    (sort == null || sort.key === metric?.key)

  const selectFilters = meta?.filters.filter((f) => f.type === 'select') ?? []
  const activeFilterCount = Object.values(filters).filter(Boolean).length
  const hasList = columns.length > 0
  const title = meta?.name ?? result?.name ?? 'Rapor'

  function setFilter(k: string, v: string) {
    bossHaptic('selection')
    setFilters((prev) => {
      const next = { ...prev }
      if (v) next[k] = v
      else delete next[k]
      return next
    })
    setLimit(PAGE_STEP)
  }

  if (!key) {
    return (
      <main className="flex flex-col pb-8">
        <BossMPageHeader title="Rapor" showBack />
        <BossMEmptyState icon={FileSearch} title="Rapor seçilmedi" description="Raporlar listesinden bir rapor açın." />
      </main>
    )
  }

  const rowProps = { columns, primary, metric, metricMax, prevByPrimary, comparing: Boolean(prevResult) }

  return (
    <main className="flex flex-col gap-3 pb-8">
      <BossMPageHeader
        title={title}
        showBack
        trailing={
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Yenile"
              onClick={() => {
                bossHaptic('light')
                void reload()
              }}
              className="flex h-11 w-11 items-center justify-center rounded-full text-ink-soft active:bg-surface-2"
            >
              <RefreshCw size={19} className={loading ? 'animate-spin' : undefined} />
            </button>
            <button
              type="button"
              aria-label={favorite ? 'Sık kullanılanlardan çıkar' : 'Sık kullanılanlara ekle'}
              aria-pressed={favorite}
              onClick={() => {
                bossHaptic('selection')
                setFavorite(toggleReportFavorite(reportId).includes(reportId))
              }}
              className={cn(
                'flex h-11 w-11 items-center justify-center rounded-full active:bg-surface-2',
                favorite ? 'text-warning' : 'text-ink-soft',
              )}
            >
              <Star size={20} fill={favorite ? 'currentColor' : 'none'} />
            </button>
          </div>
        }
      />

      {usesDateRange ? (
        <div className="flex flex-col gap-1.5">
          <BossMRangeBar value={range} onChange={changeRange} />
          <p className="px-5 text-[0.76rem] text-muted-foreground">
            {formatBossRange(range)}
            {prevResult ? ` · önceki dönem: ${formatBossRange(prevRange)}` : ''}
          </p>
        </div>
      ) : (
        <p className="px-5 text-[0.76rem] text-muted-foreground">Şu anki durumu gösterir, tarih seçimi yoktur.</p>
      )}

      {hasList || activeFilterCount > 0 ? (
        <div className="sticky top-0 z-20 flex flex-col gap-2 bg-background/90 py-2 backdrop-blur-xl">
          <SearchField
            value={query}
            onChange={(v) => {
              setQuery(v)
              setLimit(PAGE_STEP)
            }}
            placeholder={primary && primary.key !== 'type' ? `${primary.label} ara…` : 'Raporda ara…'}
            className="mx-4"
          />
          <div className="flex items-center gap-2 overflow-x-auto px-4 pb-1">
            {selectFilters.map((f) => {
              const value = filters[f.key] ?? ''
              const options = result?.filterOptions[f.key] ?? []
              if (!value && options.length === 0) return null
              const label = value ? (options.find((o) => o.value === value)?.label ?? value) : f.label
              return (
                <ToolChip
                  key={f.key}
                  icon={SlidersHorizontal}
                  label={label}
                  active={Boolean(value)}
                  onClick={() => setSheet({ kind: 'filter', key: f.key })}
                  onClear={() => setFilter(f.key, '')}
                />
              )
            })}
            {groupCols.length > 0 ? (
              <ToolChip
                icon={Layers}
                label={groupCol ? `${groupCol.label} bazında` : 'Grupla'}
                active={Boolean(groupCol)}
                onClick={() => {
                  if (groupCols.length === 1 && !groupCol) {
                    bossHaptic('selection')
                    setGroupKey(groupCols[0].key)
                    setToggledGroups(new Set())
                  } else setSheet({ kind: 'group' })
                }}
                onClear={() => setGroupKey(null)}
              />
            ) : null}
            <ToolChip
              icon={ArrowUpDown}
              label={sort ? (columns.find((c) => c.key === sort.key)?.label ?? 'Sırala') : 'Sırala'}
              active={Boolean(sort)}
              onClick={() => setSheet({ kind: 'sort' })}
              onClear={() => setSort(null)}
            />
            {canCompare ? (
              <button
                type="button"
                aria-pressed={compare}
                onClick={() => {
                  bossHaptic('selection')
                  setCompare((v) => !v)
                }}
                className={cn(
                  'flex h-10 !min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[0.82rem] font-semibold',
                  compare
                    ? 'bg-primary/10 text-primary'
                    : 'bg-card text-ink-soft shadow-[var(--boss-shadow-card)]',
                )}
              >
                <GitCompareArrows size={15} className={prevLoading && compare ? 'animate-pulse' : undefined} />
                Önceki dönemle kıyasla
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="mx-4 flex items-center gap-3 rounded-2xl bg-card p-4">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[0.7rem] bg-danger/10 text-danger">
            <AlertTriangle size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[0.92rem] font-semibold text-foreground">Rapor yüklenemedi</p>
            <p className="mt-0.5 text-[0.76rem] leading-relaxed text-muted-foreground">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => void reload()}
            className="h-10 !min-h-10 shrink-0 rounded-full bg-primary/10 px-4 text-[0.82rem] font-semibold text-primary active:bg-primary/20"
          >
            Tekrar dene
          </button>
        </div>
      ) : null}

      {loading && !result ? (
        <div className="flex flex-col gap-2.5 px-4">
          <div className="boss-skeleton h-24 rounded-2xl" />
          {[...Array(6)].map((_, i) => (
            <div key={i} className="boss-skeleton h-14 rounded-2xl" />
          ))}
        </div>
      ) : result ? (
        <div className={cn('flex flex-col gap-3 transition-opacity', loading && 'opacity-60')}>
          <SummaryCards cards={result.summary} previous={prevResult?.summary} />

          {result.density ? <DensityHeatmap density={result.density} /> : null}

          {dayColumn && metric ? <TrendBars rows={rows} dayColumn={dayColumn} metric={metric} /> : null}

          {result.sections?.map((s) => <SectionCard key={s.key} section={s} />)}

          {hasList ? (
            rows.length === 0 ? (
              <BossMEmptyState
                icon={FileSearch}
                title={searching || activeFilterCount ? 'Eşleşen kayıt yok' : 'Bu dönemde kayıt yok'}
                description={
                  searching || activeFilterCount
                    ? 'Aramayı veya filtreleri değiştirin.'
                    : 'Farklı bir tarih aralığı seçmeyi deneyin.'
                }
              />
            ) : (
              <>
                <div className="flex items-baseline justify-between gap-3 px-5 pt-1">
                  <p className="boss-eyebrow">
                    {groups ? `${groups.length} grup · ` : ''}
                    {rows.length} kayıt
                    {result.totalRowCount > allRows.length ? ` (ilk ${allRows.length})` : ''}
                  </p>
                  {metric && totals[metric.key] ? (
                    <p className="text-[0.76rem] text-muted-foreground">
                      {searching ? 'Bulunan toplam' : 'Toplam'}{' '}
                      <span className="text-[0.95rem] font-bold tabular-nums text-foreground">
                        {reportCellText(totals, metric)}
                      </span>
                    </p>
                  ) : null}
                </div>

                {groups ? (
                  <div className="flex flex-col gap-2.5 px-4">
                    {groups.map((g) => {
                      const open = groupsOpenByDefault !== toggledGroups.has(g.name)
                      const share = groupTotal > 0 ? (g.value / groupTotal) * 100 : 0
                      return (
                        <div key={g.name} className="overflow-hidden rounded-2xl bg-card">
                          <button
                            type="button"
                            aria-expanded={open}
                            onClick={() => {
                              bossHaptic('selection')
                              setToggledGroups((prev) => {
                                const next = new Set(prev)
                                if (next.has(g.name)) next.delete(g.name)
                                else next.add(g.name)
                                return next
                              })
                            }}
                            className="flex w-full flex-col gap-2.5 px-4 py-3.5 text-left active:bg-surface-2"
                          >
                            <div className="flex w-full items-center gap-2">
                              <ChevronDown
                                size={16}
                                className={cn(
                                  'shrink-0 text-muted-foreground transition-transform',
                                  !open && '-rotate-90',
                                )}
                              />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-[0.95rem] font-semibold text-foreground">{g.name}</p>
                                <p className="text-[0.76rem] text-muted-foreground">
                                  {g.items.length} kayıt
                                  {columns
                                    .filter((c) => c.kind === 'number' && c.key !== metric?.key && g.sums[c.key])
                                    .slice(0, 1)
                                    .map((c) => ` · ${c.label} ${reportCellText(g.sums, c)}`)
                                    .join('')}
                                </p>
                              </div>
                              <div className="shrink-0 text-right">
                                {metric ? (
                                  <p className="text-[0.95rem] font-bold tabular-nums text-foreground">
                                    {reportCellText(g.sums, metric)}
                                  </p>
                                ) : null}
                                <p className="text-[0.74rem] font-semibold tabular-nums text-muted-foreground">
                                  %{new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 }).format(share)}
                                </p>
                              </div>
                            </div>
                            <span className="block h-[0.38rem] w-full overflow-hidden rounded-full bg-surface-2">
                              <span
                                className="block h-full rounded-full bg-primary"
                                style={{ width: `${Math.max(1.5, share)}%` }}
                              />
                            </span>
                          </button>
                          {open ? (
                            <div className="divide-y divide-border/70 border-t border-border/70">
                              {g.items.slice(0, limit).map((r, i) => {
                                const id = `${g.name}|${i}|${r[primary?.key ?? ''] ?? ''}`
                                return (
                                  <ReportRow
                                    key={id}
                                    row={r}
                                    {...rowProps}
                                    hideKey={groupCol?.key}
                                    expanded={expanded === id}
                                    onToggle={() => setExpanded(expanded === id ? null : id)}
                                  />
                                )
                              })}
                            </div>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="mx-4 divide-y divide-border/70 overflow-hidden rounded-2xl bg-card">
                    {rows.slice(0, limit).map((r, i) => {
                      const id = `${i}|${r[primary?.key ?? ''] ?? ''}`
                      return (
                        <ReportRow
                          key={id}
                          row={r}
                          rank={ranked ? i + 1 : undefined}
                          {...rowProps}
                          expanded={expanded === id}
                          onToggle={() => setExpanded(expanded === id ? null : id)}
                        />
                      )
                    })}
                  </div>
                )}

                {!groups && rows.length > limit ? (
                  <button
                    type="button"
                    onClick={() => setLimit((v) => v + PAGE_STEP)}
                    className="mx-4 flex h-12 items-center justify-center rounded-2xl bg-card text-[0.9rem] font-semibold text-primary active:bg-surface-2"
                  >
                    {Math.min(PAGE_STEP, rows.length - limit)} kayıt daha göster
                  </button>
                ) : null}

                <TotalsCard columns={columns} totals={totals} searching={searching} />
              </>
            )
          ) : null}

          {!hasList && !result.sections?.length && !result.density && result.summary.length === 0 ? (
            <BossMEmptyState icon={FileSearch} title="Bu dönemde kayıt yok" description="Farklı bir tarih aralığı seçmeyi deneyin." />
          ) : null}
        </div>
      ) : null}

      {sheet?.kind === 'filter'
        ? (() => {
            const spec = selectFilters.find((f) => f.key === sheet.key)
            if (!spec) return null
            return (
              <OptionSheet
                title={spec.label}
                options={result?.filterOptions[spec.key] ?? []}
                value={filters[spec.key] ?? ''}
                hideAll={spec.hideAllOption}
                onClose={() => setSheet(null)}
                onPick={(v) => {
                  setFilter(spec.key, v)
                  setSheet(null)
                }}
              />
            )
          })()
        : null}
      {sheet?.kind === 'sort' ? (
        <SortSheet
          columns={columns}
          value={sort}
          onClose={() => setSheet(null)}
          onPick={(next) => {
            bossHaptic('selection')
            setSort(next)
            setSheet(null)
          }}
        />
      ) : null}
      {sheet?.kind === 'group' ? (
        <OptionSheet
          title="Grupla"
          allLabel="Gruplama yok"
          options={groupCols.map((c) => ({ value: c.key, label: `${c.label} bazında` }))}
          value={effectiveGroupKey ?? ''}
          onClose={() => setSheet(null)}
          onPick={(v) => {
            bossHaptic('selection')
            setGroupKey(v || null)
            setToggledGroups(new Set())
            setSheet(null)
          }}
        />
      ) : null}
    </main>
  )
}

function ReportRow({
  row,
  rank,
  columns,
  primary,
  metric,
  metricMax,
  prevByPrimary,
  comparing,
  hideKey,
  expanded,
  onToggle,
}: {
  row: BossReportRow
  rank?: number
  columns: BossReportColumn[]
  primary: BossReportColumn | null
  metric: BossReportColumn | null
  metricMax: number
  prevByPrimary: Map<string, BossReportRow>
  comparing: boolean
  hideKey?: string
  expanded: boolean
  onToggle: () => void
}) {
  const { key: titleKey, text: title } = reportRowTitle(columns, primary, row)
  const metricValue = metric ? parseReportNumber(row[metric.key]) : 0
  const share = metric && metricMax > 0 ? (Math.abs(metricValue) / metricMax) * 100 : 0
  const ratio = columns.find((c) => c.kind === 'percent')
  const prev = comparing && primary ? prevByPrimary.get(title) : undefined
  const isEmptyValue = (v: string | undefined) => !v || v === '—' || v === '0' || v === '0,00'
  const hasUnit = (c: BossReportColumn) => reportCellText(row, c) !== (row[c.key] ?? '')
  const secondary = columns.filter(
    (c) =>
      c.key !== titleKey &&
      c.key !== metric?.key &&
      c.key !== ratio?.key &&
      c.key !== hideKey &&
      !isMergedUnitColumn(c, columns) &&
      !isEmptyValue(row[c.key]),
  )
  // Birimli miktar ("6,5 kg") satırın en çok aranan bilgisi; dar ekranda kesilmesin diye başa alınır.
  secondary.sort((a, b) => Number(hasUnit(b)) - Number(hasUnit(a)))

  return (
    <div>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className="flex w-full flex-col gap-2 px-4 py-3 text-left active:bg-surface-2"
      >
        <div className="flex w-full items-center gap-2.5">
          {rank != null ? (
            <span
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[0.74rem] font-bold tabular-nums',
                rank <= 3 ? 'bg-primary/10 text-primary' : 'bg-surface-2 text-muted-foreground',
              )}
            >
              {rank}
            </span>
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="text-[0.92rem] font-medium leading-snug text-foreground">{title}</p>
            {secondary.length ? (
              <p className="mt-0.5 truncate text-[0.76rem] text-muted-foreground">
                {secondary
                  .slice(0, 3)
                  .map((c) => reportSecondaryText(row, c))
                  .join(' · ')}
              </p>
            ) : null}
          </div>
          <div className="shrink-0 text-right">
            {metric ? (
              <p className="text-[0.95rem] font-semibold tabular-nums text-foreground">{reportCellText(row, metric) || '—'}</p>
            ) : null}
            <p className="flex items-center justify-end gap-1.5">
              {comparing && metric ? (
                prev ? (
                  <DeltaBadge
                    pct={deltaPct(metricValue, parseReportNumber(prev[metric.key]))}
                    inverse={INVERSE_COLUMNS.has(metric.key)}
                  />
                ) : (
                  <span className="rounded-full bg-info/10 px-1.5 py-[0.14rem] text-[0.68rem] font-semibold text-info">yeni</span>
                )
              ) : null}
              {ratio && row[ratio.key] && row[ratio.key] !== '—' ? (
                <span className="text-[0.74rem] font-medium tabular-nums text-muted-foreground">
                  {row[ratio.key]}
                </span>
              ) : null}
            </p>
          </div>
        </div>
        {metric && metricMax > 0 ? (
          <span className="block h-[0.3rem] w-full overflow-hidden rounded-full bg-surface-2">
            <span
              className="block h-full rounded-full bg-primary"
              style={{ width: `${Math.max(1, share)}%` }}
            />
          </span>
        ) : null}
      </button>
      {expanded ? (
        <dl className="flex flex-col gap-2.5 bg-surface-2/60 px-4 py-3.5">
          {columns
            .filter((c) => c.key !== titleKey && !isMergedUnitColumn(c, columns))
            .map((c) => {
              const prevValue = prev?.[c.key]
              const numeric = c.kind === 'money' || c.kind === 'number'
              return (
                <div key={c.key} className="flex items-baseline justify-between gap-4">
                  <dt className="shrink-0 text-[0.8rem] text-muted-foreground">{c.label}</dt>
                  <dd className="min-w-0 text-right">
                    <p
                      className={cn(
                        'text-[0.9rem] font-semibold text-foreground',
                        c.kind === 'text' ? 'break-words' : 'tabular-nums',
                      )}
                    >
                      {reportCellText(row, c) || '—'}
                    </p>
                    {prev && numeric && prevValue ? (
                      <p className="text-[0.7rem] tabular-nums text-muted-foreground">önceki {prevValue}</p>
                    ) : null}
                  </dd>
                </div>
              )
            })}
        </dl>
      ) : null}
    </div>
  )
}

function TotalsCard({
  columns,
  totals,
  searching,
}: {
  columns: BossReportColumn[]
  totals: BossReportRow
  searching: boolean
}) {
  const cols = columns.filter(
    (c) => (c.kind === 'money' || c.kind === 'number') && totals[c.key] && totals[c.key] !== '—',
  )
  if (!cols.length) return null
  return (
    <div className="mx-4 rounded-2xl bg-card p-4">
      <p className="boss-card-title">
        {searching ? 'Bulunan kayıtların toplamı' : 'Genel toplam'}
      </p>
      <dl className="mt-3 flex flex-col gap-2.5">
        {cols.map((c) => (
          <div key={c.key} className="flex items-baseline justify-between gap-4">
            <dt className="shrink-0 text-[0.84rem] text-muted-foreground">
              {c.label}
            </dt>
            <dd className="min-w-0 text-right text-[1rem] font-bold tabular-nums text-foreground">{reportCellText(totals, c)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
