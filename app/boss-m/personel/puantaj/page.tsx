'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Banknote, ChevronLeft, ChevronRight, Clock, TriangleAlert } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, Card, ChipRow, ListGroup, ListRow, SectionTitle, UpdatedAt } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { peekBossCache } from '@/lib/boss-page-cache'
import {
  currentBossYearMonth,
  formatYearMonthTR,
  loadTimesheetMonth,
  shiftYearMonth,
  summarizeTimesheet,
  type PersonelKadroData,
  type TimesheetMonthData,
} from '@/lib/boss-personel-data'
import { bossHaptic } from '@/lib/boss-haptic'
import { BOSS_WALL_TZ, bossTodayYmd } from '@/lib/boss-wall-clock'

const PAGE_STEP = 60
/** Geriye en çok bu kadar ay gidilir. */
const MAX_MONTHS_BACK = 24

function fmtDt(raw: string | null): string {
  if (!raw) return '—'
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('tr-TR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: BOSS_WALL_TZ,
  })
}

function fmtTime(raw: string | null): string {
  if (!raw) return '—'
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: BOSS_WALL_TZ })
}

function fmtHours(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return n.toLocaleString('tr-TR', { maximumFractionDigits: 1 })
}

export default function BossMPuantajPage() {
  const thisMonth = currentBossYearMonth()
  const [yearMonth, setYearMonth] = useState(thisMonth)
  /** Kişi süzgeci: `BossTimesheetPerson.key` ya da boş (herkes). */
  const [personKey, setPersonKey] = useState('')
  const [limit, setLimit] = useState(PAGE_STEP)

  // Personel kartından `?personel=<kimlik>` ile gelinir.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('personel')?.trim()
    if (id) setPersonKey(id)
  }, [])

  const loader = useCallback(() => loadTimesheetMonth(yearMonth), [yearMonth])
  const fallback = useMemo<TimesheetMonthData>(
    () => ({ yearMonth, entries: [], people: [], source: 'mock' }),
    [yearMonth],
  )
  const { data, loading, error, reload, updatedAt, refreshing } = useBossLoad(loader, fallback, {
    cacheKey: `page:puantaj:${yearMonth}`,
    ttlMs: yearMonth === thisMonth ? 30_000 : 600_000,
  })
  // Ay değişirken önceki ayın verisi yeni ay başlığı altında görünmesin.
  const current = data.yearMonth === yearMonth ? data : fallback

  const chipOptions = useMemo(() => {
    const opts = [{ id: '', label: 'Herkes' }, ...current.people.map((p) => ({ id: p.key, label: p.name }))]
    if (personKey && !opts.some((o) => o.id === personKey)) {
      const kadro = peekBossCache<PersonelKadroData>('page:personel-kadro:v2')?.data
      const name = kadro?.list.find((p) => p.id === personKey)?.name
      opts.push({ id: personKey, label: name || 'Seçili personel' })
    }
    return opts
  }, [current.people, personKey])

  const entries = useMemo(
    () =>
      personKey
        ? current.entries.filter((e) => (e.personnelId || `ad:${e.personnelName}`) === personKey)
        : current.entries,
    [current.entries, personKey],
  )
  const people = useMemo(() => (personKey ? summarizeTimesheet(entries) : current.people), [personKey, entries, current.people])

  const totalHours = people.reduce((s, p) => s + p.hours, 0)
  const totalOpen = people.reduce((s, p) => s + p.open, 0)
  const selectedDays = personKey ? (people[0]?.days ?? 0) : null
  const today = bossTodayYmd()

  const minMonth = shiftYearMonth(thisMonth, -MAX_MONTHS_BACK)
  const canPrev = yearMonth > minMonth
  const canNext = yearMonth < thisMonth
  const go = (delta: number) => {
    bossHaptic('selection')
    setLimit(PAGE_STEP)
    setYearMonth((ym) => shiftYearMonth(ym, delta))
  }

  const navBtn =
    'flex h-10 !min-h-0 w-10 !min-w-0 items-center justify-center rounded-full bg-card text-foreground active:bg-surface-2 disabled:opacity-35'

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader title="Puantaj" showBack />

      <div className="mx-4 flex items-center justify-between gap-3">
        <button type="button" aria-label="Önceki ay" disabled={!canPrev} onClick={() => go(-1)} className={navBtn}>
          <ChevronLeft size={20} />
        </button>
        <div className="flex min-w-0 flex-col items-center">
          <p className="text-[1rem] font-bold capitalize text-foreground" aria-live="polite">
            {formatYearMonthTR(yearMonth)}
          </p>
          <UpdatedAt at={updatedAt} refreshing={refreshing} />
        </div>
        <button type="button" aria-label="Sonraki ay" disabled={!canNext} onClick={() => go(1)} className={navBtn}>
          <ChevronRight size={20} />
        </button>
      </div>

      {chipOptions.length > 1 ? (
        <ChipRow
          options={chipOptions}
          value={personKey}
          onChange={(id) => {
            setLimit(PAGE_STEP)
            setPersonKey(id)
          }}
        />
      ) : null}

      {error ? (
        <div className="mx-4 flex items-center gap-3 rounded-2xl bg-danger/10 px-4 py-3" role="alert">
          <TriangleAlert size={18} className="shrink-0 text-danger" />
          <p className="min-w-0 flex-1 text-[0.8rem] leading-snug text-foreground">{error}</p>
          <button
            type="button"
            onClick={() => void reload()}
            className="h-10 !min-h-0 shrink-0 rounded-full bg-card px-3.5 text-[0.8rem] font-semibold text-foreground active:bg-surface-2"
          >
            Tekrar dene
          </button>
        </div>
      ) : null}

      {loading && current.source !== 'api' ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(4)].map((_, i) => (
            <Bone key={i} className="h-[3.6rem] rounded-2xl" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        error ? null : (
          <BossMEmptyState
            icon={Clock}
            title="Puantaj kaydı yok"
            description={
              personKey
                ? 'Bu personelin seçili ayda giriş çıkış kaydı yok.'
                : 'Bu ayda giriş çıkış görünmüyor. Personel kasada şifresiyle işe başladığında saat tutulur.'
            }
          />
        )
      ) : (
        <>
          <Card className="mx-4">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <p className="text-[1.35rem] font-bold tabular-nums text-foreground">
                  {selectedDays != null ? selectedDays : people.length}
                </p>
                <p className="text-[0.74rem] text-muted-foreground">{selectedDays != null ? 'gün' : 'personel'}</p>
              </div>
              <div>
                <p className="text-[1.35rem] font-bold tabular-nums text-foreground">{fmtHours(totalHours)}</p>
                <p className="text-[0.74rem] text-muted-foreground">toplam saat</p>
              </div>
              <div>
                <p className={`text-[1.35rem] font-bold tabular-nums ${totalOpen > 0 ? 'text-warning' : 'text-foreground'}`}>
                  {totalOpen}
                </p>
                <p className="text-[0.74rem] text-muted-foreground">çıkışsız kayıt</p>
              </div>
            </div>
          </Card>

          {!personKey ? (
            <section>
              <SectionTitle>Kişi bazında özet</SectionTitle>
              <ListGroup className="mx-4">
                {people.map((p) => (
                  <ListRow
                    key={p.key}
                    title={p.name}
                    subtitle={`${p.days} gün${p.open > 0 ? ` · ${p.open} kayıtta çıkış yok` : ''}`}
                    value={`${fmtHours(p.hours)} saat`}
                    onClick={() => {
                      setLimit(PAGE_STEP)
                      setPersonKey(p.key)
                    }}
                  />
                ))}
              </ListGroup>
            </section>
          ) : null}

          <section>
            <SectionTitle>Giriş ve çıkışlar</SectionTitle>
            <ListGroup className="mx-4">
              {entries.slice(0, limit).map((row) => {
                const forgotten = !row.endedAt && row.day !== '' && row.day < today
                const sameDay = row.endedAt
                  ? new Date(row.endedAt).toLocaleDateString('en-CA', { timeZone: BOSS_WALL_TZ }) === row.day
                  : true
                return (
                  <ListRow
                    key={row.id}
                    title={personKey ? fmtDt(row.startedAt) : row.personnelName}
                    subtitle={
                      personKey
                        ? row.endedAt
                          ? `Çıkış ${sameDay ? fmtTime(row.endedAt) : fmtDt(row.endedAt)} · ${row.sourceLabel}`
                          : forgotten
                            ? 'Çıkış kaydı yok'
                            : 'Devam ediyor'
                        : `${fmtDt(row.startedAt)} → ${
                            row.endedAt ? (sameDay ? fmtTime(row.endedAt) : fmtDt(row.endedAt)) : forgotten ? 'çıkış kaydı yok' : 'devam ediyor'
                          }`
                    }
                    value={row.endedAt ? `${fmtHours(row.hours)} saat` : forgotten ? 'Çıkış yok' : 'Çalışıyor'}
                    valueTone={row.endedAt ? 'neutral' : forgotten ? 'warn' : 'good'}
                    valueSub={!personKey && row.endedAt ? row.sourceLabel : undefined}
                  />
                )
              })}
            </ListGroup>
            {entries.length > limit ? (
              <button
                type="button"
                onClick={() => setLimit((n) => n + PAGE_STEP)}
                className="mx-4 mt-2.5 min-h-[2.9rem] w-[calc(100%-2rem)] rounded-xl bg-card text-[0.88rem] font-semibold text-primary active:bg-surface-2"
              >
                Daha fazla göster ({entries.length - limit} kayıt daha)
              </button>
            ) : null}
          </section>
        </>
      )}

      <p className="px-5 text-[0.76rem] leading-relaxed text-muted-foreground">
        Burada yalnızca işe giriş ve çıkış saatleri görünür. Kasada «Mesaiyi bitir» çıkışı kaydeder; çıkışı
        yapılmamış kayıtlar toplam saate katılmaz. Saat düzeltme bu uygulamadan yapılamaz.
      </p>

      <ListGroup className="mx-4">
        <ListRow
          icon={Banknote}
          iconTone="bad"
          title="Nakit vardiyalar"
          subtitle="Çekmece teslimi, kasa açığı ve fazlası"
          href="/boss-m/raporlar/vardiya"
        />
      </ListGroup>
    </main>
  )
}
