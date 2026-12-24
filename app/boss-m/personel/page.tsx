'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { CalendarClock, FileBarChart2, TriangleAlert, Users } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMRangeBar } from '@/components/boss/rapor/BossMRangeBar'
import { SearchField, SummaryCards } from '@/components/boss/rapor/BossMReportParts'
import { Bone, Card, ListGroup, ListRow, Pill, Segmented, UpdatedAt } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadPersonelKadro, type BossPersonel, type PersonelKadroData } from '@/lib/boss-personel-data'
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
import { liraTR } from '@/lib/boss-money'
import { cn } from '@/lib/utils'
import { PersonelCard } from './PersonelCard'
import { OnShiftCard } from '@/components/boss/personel/OnShiftCard'

function Avatar({ name, rank }: { name: string; rank?: number }) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toLocaleUpperCase('tr')
  return (
    <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[0.8rem] font-bold text-primary">
      {initials || '?'}
      {rank != null ? (
        <span
          className={cn(
            'absolute -left-1 -top-1 flex h-[1.15rem] min-w-[1.15rem] items-center justify-center rounded-full px-1 text-[0.62rem] font-bold ring-2 ring-card',
            rank <= 3 ? 'bg-primary text-primary-foreground' : 'bg-surface-3 text-ink-soft',
          )}
        >
          {rank}
        </span>
      ) : null}
    </span>
  )
}

const EMPTY_KADRO: PersonelKadroData = { list: [], source: 'mock' }

function ErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="mx-4 flex items-center gap-3 rounded-2xl bg-danger/10 px-4 py-3">
      <TriangleAlert size={18} className="shrink-0 text-danger" />
      <p className="min-w-0 flex-1 text-[0.8rem] leading-snug text-foreground">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="h-10 !min-h-0 shrink-0 rounded-full bg-card px-3.5 text-[0.8rem] font-semibold text-foreground active:bg-surface-2"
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
  const [cardId, setCardId] = useState<string | null>(null)

  useEffect(() => {
    setRange(readStoredBossRange())
  }, [])

  const kadro = useBossLoad(loadPersonelKadro, EMPTY_KADRO, { cacheKey: 'page:personel-kadro:v2' })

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

  // Satış raporu personeli kimlikle değil adla verir; aynı adı taşıyan iki kişi varsa eşleştirme yapılmaz.
  const roleByName = useMemo(() => {
    const map = new Map<string, BossPersonel | null>()
    for (const p of kadro.data.list) {
      const key = foldSearch(p.name)
      map.set(key, map.has(key) ? null : p)
    }
    return map
  }, [kadro.data.list])
  const cardPerson = cardId ? kadro.data.list.find((p) => p.id === cardId) ?? null : null

  const folded = foldSearch(query)
  const perfRows = useMemo(() => {
    const rows = (perf.data?.rows ?? []).map((r) => ({
      name: r.personnel || '—',
      qty: r.qty || '0',
      total: r.total || liraTR(0),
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

  const openRow = open ? perfRows.find((r) => r.name === open) ?? null : null
  const openPerson = openRow ? roleByName.get(foldSearch(openRow.name)) ?? undefined : undefined

  return (
    <main className="flex flex-col gap-3 pb-4">
      <BossMPageHeader title="Personel" showBack />

      <OnShiftCard />

      <Segmented<'performans' | 'kadro'>
        className="mx-4"
        value={tab}
        onChange={setTab}
        options={[
          { id: 'performans', label: 'Satış performansı' },
          { id: 'kadro', label: `Kadro${activeCount ? ` (${activeCount})` : ''}` },
        ]}
      />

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
              <div className="flex items-center justify-between gap-3 px-5">
                <p className="text-[0.76rem] text-muted-foreground">{formatBossRange(range)}</p>
                <UpdatedAt at={perf.updatedAt} refreshing={perf.refreshing} />
              </div>
            </div>
          ) : null}

          {perf.error ? <ErrorBanner message={perf.error} onRetry={() => void perf.reload()} /> : null}

          {perf.loading && !perf.data ? (
            <div className="mx-4 flex flex-col gap-2.5">
              {[...Array(5)].map((_, i) => (
                <Bone key={i} className="h-[4.4rem] rounded-2xl" />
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
                <ListGroup className="mx-4">
                  {perfRows.map((r, i) => {
                    const person = roleByName.get(foldSearch(r.name))
                    const flags = [
                      nonZero(r.comp) ? `İkram ${r.comp}` : '',
                      nonZero(r.discount) ? `İndirim ${r.discount}` : '',
                      nonZero(r.loss) ? `Zayi ${r.loss}` : '',
                    ].filter(Boolean)
                    return (
                      <div key={r.name}>
                        <ListRow
                          onClick={() => setOpen(r.name)}
                          leading={<Avatar name={r.name} rank={i + 1} />}
                          title={r.name}
                          subtitle={
                            <>
                              {person?.role ? `${person.role} · ` : ''}
                              {r.qty} ürün
                              {flags.length ? <span className="text-warning"> · {flags.join(' · ')}</span> : null}
                            </>
                          }
                          value={r.total}
                          valueSub={r.ratio || undefined}
                          className="pb-1.5"
                        />
                        <div className="px-4 pb-3 pl-[4.25rem]">
                          <div className="h-[0.3rem] overflow-hidden rounded-full bg-surface-2">
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{ width: `${maxTotal > 0 ? Math.max(2, (r.totalN / maxTotal) * 100) : 0}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </ListGroup>
              )}

              <ListGroup className="mx-4">
                <ListRow
                  icon={FileBarChart2}
                  title="Personel raporunun tamamı"
                  subtitle="Dönem kıyası ve sıralama ile"
                  href={bossReportHref('orders', 'personnel')}
                />
              </ListGroup>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <ListGroup className="mx-4">
            <ListRow
              icon={CalendarClock}
              iconTone="info"
              title="Puantaj"
              subtitle="İşe giriş çıkış saatleri, çalışma süresi"
              href="/boss-m/personel/puantaj"
            />
          </ListGroup>

          {kadro.error ? <ErrorBanner message={kadro.error} onRetry={() => void kadro.reload()} /> : null}

          {kadro.loading && kadro.data.list.length === 0 ? (
            <div className="mx-4 flex flex-col gap-2.5">
              {[...Array(5)].map((_, i) => (
                <Bone key={i} className="h-[3.8rem] rounded-2xl" />
              ))}
            </div>
          ) : kadroRows.length === 0 ? (
            kadro.error ? null : (
              <BossMEmptyState
                icon={Users}
                title={folded ? 'Eşleşen personel yok' : 'Personel kaydı yok'}
                description={folded ? 'Aramayı değiştirin.' : 'Henüz kadro görünmüyor.'}
              />
            )
          ) : (
            <ListGroup className="mx-4">
              {kadroRows.map((p) => (
                <ListRow
                  key={p.id}
                  onClick={() => setCardId(p.id)}
                  chevron={false}
                  leading={<Avatar name={p.name} />}
                  title={<span className={p.active ? undefined : 'text-muted-foreground'}>{p.name}</span>}
                  subtitle={
                    [
                      p.role,
                      p.phone,
                      p.hireDate ? `${p.hireDate} girişli` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || undefined
                  }
                  value={<Pill tone={p.active ? 'good' : 'neutral'}>{p.active ? 'Çalışıyor' : 'Ayrıldı'}</Pill>}
                />
              ))}
            </ListGroup>
          )}
        </>
      )}

      <BossMBottomSheet
        open={Boolean(openRow)}
        title={openRow?.name ?? ''}
        subtitle={[openPerson?.role, range ? formatBossRange(range) : ''].filter(Boolean).join(' · ') || undefined}
        onClose={() => setOpen(null)}
        footer={
          <div className="flex flex-col gap-2">
            {openPerson ? (
              <button
                type="button"
                onClick={() => {
                  setOpen(null)
                  setCardId(openPerson.id)
                }}
                className="flex h-12 items-center justify-center gap-2 rounded-full bg-primary text-[0.9rem] font-semibold text-primary-foreground"
              >
                <Users size={17} />
                Personel kartını aç
              </button>
            ) : null}
            <Link
              href={bossReportHref('orders', 'product')}
              className="flex h-12 items-center justify-center gap-2 rounded-full bg-card text-[0.9rem] font-semibold text-foreground active:bg-surface-2"
            >
              <FileBarChart2 size={17} />
              Ürün raporunu aç
            </Link>
            <p className="px-2 text-center text-[0.74rem] leading-snug text-muted-foreground">
              Raporda «Personel» süzgecinden {openRow?.name ?? 'personeli'} seçerek sattığı ürünleri görebilirsiniz.
            </p>
          </div>
        }
      >
        {openRow ? (
          <div className="flex flex-col gap-3 pb-1">
            <Card>
              <p className="text-[0.8rem] text-muted-foreground">Satış</p>
              <p className="mt-0.5 text-right text-[1.9rem] font-bold leading-none tracking-tight tabular-nums text-foreground">
                {openRow.total}
              </p>
              <p className="mt-2 text-right text-[0.78rem] text-muted-foreground">
                {openRow.qty} ürün{openRow.ratio ? ` · cironun ${openRow.ratio} kadarı` : ''}
              </p>
            </Card>
            <ListGroup>
              <ListRow title="İkram" value={openRow.comp || liraTR(0)} valueTone={nonZero(openRow.comp) ? 'warn' : 'neutral'} />
              <ListRow
                title="İndirim"
                value={openRow.discount || liraTR(0)}
                valueTone={nonZero(openRow.discount) ? 'warn' : 'neutral'}
              />
              <ListRow title="Zayi" value={openRow.loss || liraTR(0)} valueTone={nonZero(openRow.loss) ? 'bad' : 'neutral'} />
            </ListGroup>
          </div>
        ) : (
          <span />
        )}
      </BossMBottomSheet>

      <PersonelCard person={cardPerson} onClose={() => setCardId(null)} />
    </main>
  )
}
