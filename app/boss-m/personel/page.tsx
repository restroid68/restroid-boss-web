'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ChevronRight, Clock, FileBarChart2, Phone, Users } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMRangeBar } from '@/components/boss/rapor/BossMRangeBar'
import { SearchField, SummaryCards } from '@/components/boss/rapor/BossMReportParts'
import type { PersonelRow } from '@/lib/boss-mock'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadPersonelPage, type PersonelPageData } from '@/lib/boss-page-data'
import {
  bossReportHref,
  bossReportRunCacheKey,
  foldSearch,
  formatBossRange,
  parseReportNumber,
  readStoredBossRange,
  runBossReport,
  storeBossRange,
  type BossRange,
  type BossReportResult,
} from '@/lib/boss-reports'
import { cn } from '@/lib/utils'

const ROLE_COLOR: Record<string, string> = {
  Garson: 'bg-primary/10 text-primary',
  Kasiyer: 'bg-info/10 text-info',
  Şef: 'bg-warning/10 text-warning',
  Yardımcı: 'bg-surface-3 text-muted-foreground',
  Müdür: 'bg-success/10 text-success',
}

function RoleBadge({ role }: { role: string }) {
  return (
    <span
      className={cn(
        'shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold',
        ROLE_COLOR[role] ?? 'bg-surface-3 text-muted-foreground',
      )}
    >
      {role}
    </span>
  )
}

function Avatar({ name }: { name: string }) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toLocaleUpperCase('tr')
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
      {initials || '?'}
    </div>
  )
}

const EMPTY_KADRO: PersonelPageData = { list: [], source: 'mock' }

function ErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="mx-4 flex items-start gap-3 rounded-2xl border border-danger/35 bg-danger/10 px-4 py-3.5">
      <AlertTriangle size={16} className="mt-0.5 shrink-0 text-danger" />
      <p className="min-w-0 flex-1 text-xs leading-relaxed text-foreground">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="h-10 !min-h-10 shrink-0 rounded-xl border border-border bg-card px-3 text-xs font-semibold text-foreground"
      >
        Tekrar dene
      </button>
    </div>
  )
}

export default function BossMPersonelPage() {
  const [tab, setTab] = useState<'performans' | 'kadro'>('performans')
  const [query, setQuery] = useState('')
  const [range, setRange] = useState<BossRange | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    setRange(readStoredBossRange())
  }, [])

  const kadro = useBossLoad(loadPersonelPage, EMPTY_KADRO, { cacheKey: 'page:personel-kadro' })

  const runInput = useMemo(
    () => ({ area: 'orders' as const, key: 'personnel', fromDay: range?.from, toDay: range?.to }),
    [range?.from, range?.to],
  )
  const perfLoader = useCallback(
    () => (range ? runBossReport(runInput) : Promise.resolve(null)),
    [range, runInput],
  )
  const perf = useBossLoad<BossReportResult | null>(perfLoader, null, {
    cacheKey: range ? bossReportRunCacheKey(runInput) : 'page:personel-perf-bekle',
  })

  const roleByName = useMemo(() => {
    const map = new Map<string, PersonelRow>()
    for (const p of kadro.data.list) map.set(foldSearch(p.name), p)
    return map
  }, [kadro.data.list])

  const folded = foldSearch(query)
  const perfRows = useMemo(() => {
    const rows = (perf.data?.rows ?? []).map((r) => ({
      name: r.personnel || '—',
      qty: r.qty || '0',
      total: r.total || '0',
      totalN: parseReportNumber(r.total),
      comp: r.comp || '',
      loss: r.loss || '',
      discount: r.discount || '',
      ratio: r.ratio || '',
    }))
    rows.sort((a, b) => b.totalN - a.totalN)
    return folded ? rows.filter((r) => foldSearch(r.name).includes(folded)) : rows
  }, [perf.data, folded])
  const maxTotal = perfRows.reduce((m, r) => Math.max(m, r.totalN), 0)

  const kadroRows = useMemo(() => {
    const rows = [...kadro.data.list].sort(
      (a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'tr'),
    )
    return folded ? rows.filter((p) => foldSearch(`${p.name} ${p.role}`).includes(folded)) : rows
  }, [kadro.data.list, folded])
  const activeCount = kadro.data.list.filter((p) => p.active).length

  const nonZero = (v: string) => Boolean(v) && parseReportNumber(v) > 0

  return (
    <main className="flex flex-col gap-3 pb-10">
      <BossMPageHeader title="Personel" showBack />

      <div className="mx-4 flex gap-1 rounded-xl border border-border bg-surface-2 p-1">
        {(['performans', 'kadro'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={cn(
              'h-10 !min-h-10 flex-1 rounded-lg text-xs font-semibold transition-colors',
              tab === t ? 'border border-border bg-card text-foreground shadow-sm' : 'text-muted-foreground',
            )}
          >
            {t === 'performans' ? 'Satış performansı' : `Kadro${activeCount ? ` (${activeCount})` : ''}`}
          </button>
        ))}
      </div>

      <SearchField value={query} onChange={setQuery} placeholder="Personel ara…" className="mx-4" />

      {tab === 'performans' ? (
        <>
          {range ? (
            <div className="flex flex-col gap-1.5">
              <BossMRangeBar
                value={range}
                onChange={(next) => {
                  setRange(next)
                  storeBossRange(next)
                }}
              />
              <p className="px-4 text-[11px] text-muted-foreground">{formatBossRange(range)}</p>
            </div>
          ) : null}

          {perf.error ? <ErrorBanner message={perf.error} onRetry={() => void perf.reload()} /> : null}

          {perf.loading && !perf.data ? (
            <div className="flex animate-pulse flex-col gap-2 px-4">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="h-16 rounded-2xl bg-surface-2" />
              ))}
            </div>
          ) : perf.data ? (
            <div className={cn('flex flex-col gap-3', perf.loading && 'opacity-60')}>
              {!folded ? <SummaryCards cards={perf.data.summary.slice(0, 3)} /> : null}

              {perfRows.length === 0 ? (
                <BossMEmptyState
                  icon={Users}
                  title={folded ? 'Eşleşen personel yok' : 'Bu dönemde satış yok'}
                  description={folded ? 'Aramayı değiştirin.' : 'Farklı bir tarih aralığı seçin.'}
                />
              ) : (
                <div className="mx-4 divide-y divide-border/60 overflow-hidden rounded-2xl border border-border bg-card">
                  {perfRows.map((r, i) => {
                    const person = roleByName.get(foldSearch(r.name))
                    const isOpen = open === r.name
                    const flags = [
                      nonZero(r.comp) ? `İkram ${r.comp}` : '',
                      nonZero(r.discount) ? `İndirim ${r.discount}` : '',
                      nonZero(r.loss) ? `Zayi ${r.loss}` : '',
                    ].filter(Boolean)
                    return (
                      <div key={r.name}>
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setOpen(isOpen ? null : r.name)}
                          className="flex w-full flex-col gap-2 px-4 py-3 text-left active:bg-surface-2"
                        >
                          <div className="flex w-full items-center gap-3">
                            <span
                              className={cn(
                                'w-4 shrink-0 text-center text-xs font-bold tabular-nums',
                                i < 3 ? 'text-warning' : 'text-muted-foreground/60',
                              )}
                            >
                              {i + 1}
                            </span>
                            <Avatar name={r.name} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-foreground">{r.name}</p>
                              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                {person ? `${person.role} · ` : ''}
                                {r.qty} ürün
                                {flags.length ? (
                                  <span className="text-warning"> · {flags.join(' · ')}</span>
                                ) : null}
                              </p>
                            </div>
                            <div className="shrink-0 text-right">
                              <p className="text-sm font-bold tabular-nums text-foreground">{r.total}</p>
                              <p className="text-[11px] tabular-nums text-muted-foreground">{r.ratio}</p>
                            </div>
                          </div>
                          <span className="block h-[3px] w-full overflow-hidden rounded-full bg-white/[0.05]">
                            <span
                              className="block h-full rounded-full bg-primary/70"
                              style={{ width: `${maxTotal > 0 ? Math.max(1, (r.totalN / maxTotal) * 100) : 0}%` }}
                            />
                          </span>
                        </button>
                        {isOpen ? (
                          <div className="flex flex-col gap-3 border-t border-border/60 bg-white/[0.03] px-4 py-3">
                            <dl className="grid grid-cols-3 gap-2">
                              {[
                                ['Satış', r.total],
                                ['Ürün adedi', r.qty],
                                ['Ciro payı', r.ratio || '—'],
                                ['İkram', r.comp || '0'],
                                ['İndirim', r.discount || '0'],
                                ['Zayi', r.loss || '0'],
                              ].map(([label, value]) => (
                                <div key={label}>
                                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                    {label}
                                  </dt>
                                  <dd className="text-[13px] font-semibold tabular-nums text-foreground">{value}</dd>
                                </div>
                              ))}
                            </dl>
                            <Link
                              href={bossReportHref('orders', 'product')}
                              className="flex h-10 items-center justify-center gap-2 rounded-xl border border-border bg-card text-xs font-semibold text-foreground active:bg-surface-2"
                            >
                              <FileBarChart2 size={14} />
                              Ürün raporunda personele göre filtrele
                            </Link>
                          </div>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              )}

              <Link
                href={bossReportHref('orders', 'personnel')}
                className="mx-4 flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 active:scale-[0.98] transition-transform"
              >
                <FileBarChart2 size={16} className="shrink-0 text-primary" />
                <span className="flex-1 text-sm font-semibold text-foreground">
                  Personel raporunun tamamı (kıyas, sıralama)
                </span>
                <ChevronRight size={16} className="shrink-0 text-muted-foreground" />
              </Link>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <Link
            href="/boss-m/personel/puantaj"
            className="mx-4 flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 active:scale-[0.98] transition-transform"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-info/10">
              <Clock size={16} className="text-info" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-foreground">Puantaj</p>
              <p className="text-xs text-muted-foreground">İşe giriş-çıkış saatleri</p>
            </div>
            <ChevronRight size={16} className="shrink-0 text-muted-foreground" />
          </Link>

          {kadro.error ? <ErrorBanner message={kadro.error} onRetry={() => void kadro.reload()} /> : null}

          {kadro.loading && kadro.data.list.length === 0 ? (
            <div className="flex animate-pulse flex-col gap-2 px-4">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="h-14 rounded-2xl bg-surface-2" />
              ))}
            </div>
          ) : kadroRows.length === 0 ? (
            kadro.error ? null : (
              <BossMEmptyState
                icon={Users}
                title={folded ? 'Eşleşen personel yok' : 'Personel kaydı yok'}
                description={folded ? 'Aramayı değiştirin.' : 'Bu şubede henüz kadro görünmüyor.'}
              />
            )
          ) : (
            <div className="mx-4 divide-y divide-border/60 overflow-hidden rounded-2xl border border-border bg-card">
              {kadroRows.map((p) => (
                <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                  <Avatar name={p.name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-foreground">{p.name}</p>
                      <RoleBadge role={p.role} />
                    </div>
                    <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-muted-foreground">
                      {p.phone && p.phone !== '—' ? (
                        <>
                          <Phone size={10} />
                          {p.phone}
                        </>
                      ) : null}
                      {p.startDate && p.startDate !== '—' ? <span>· {p.startDate} girişli</span> : null}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold',
                      p.active ? 'bg-success/10 text-success' : 'bg-surface-3 text-muted-foreground',
                    )}
                  >
                    {p.active ? 'Aktif' : 'Pasif'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </main>
  )
}
