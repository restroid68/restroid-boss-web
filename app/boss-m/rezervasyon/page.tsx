'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, CalendarX2, ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { TanimError, TanimFab, useTanimToast } from '@/components/boss/BossMTanimParts'
import { ReservationDetail } from '@/components/boss/rezervasyon/ReservationDetail'
import { ReservationFormSheet } from '@/components/boss/rezervasyon/ReservationSheets'
import { Bone, Card, ChipRow, ListGroup, ListRow, Pill, SectionTitle } from '@/components/boss/ui'
import { onNativeSession, readNativeSession } from '@/lib/boss-bridge'
import { bossHaptic } from '@/lib/boss-haptic'
import { invalidateBossCache } from '@/lib/boss-page-cache'
import { foldSearch } from '@/lib/boss-reports'
import {
  fetchReservationDay,
  RESERVATION_STATUS_CACHE_KEY,
  reservationDayChip,
  reservationDayLong,
  reservationSourceLabel,
  reservationStatusView,
  type Reservation,
  type ReservationDay,
} from '@/lib/boss-rezervasyon'
import { addDaysYmd, isBossYmd, istanbulYmd } from '@/lib/boss-wall-clock'
import { cn } from '@/lib/utils'

type Filter = 'all' | 'pending' | 'confirmed' | 'seated' | 'noshow' | 'cancelled'

const STRIP_DAYS = 14

function rowSubtitle(r: Reservation, withDay: boolean): string {
  return [
    withDay ? reservationDayLong(r.date) : null,
    `${r.partySize} kişi`,
    r.tableName || null,
    reservationSourceLabel(r.source),
  ]
    .filter(Boolean)
    .join(' · ')
}

function TimeBadge({ time, dim }: { time: string; dim?: boolean }) {
  return (
    <span
      className={cn(
        'flex h-10 w-[3.4rem] shrink-0 items-center justify-center rounded-[0.7rem] text-[0.92rem] font-bold tabular-nums',
        dim ? 'bg-surface-2 text-muted-foreground' : 'bg-primary/10 text-primary',
      )}
    >
      {time}
    </span>
  )
}

function ReservationRow({ r, withDay, onOpen }: { r: Reservation; withDay?: boolean; onOpen: (r: Reservation) => void }) {
  const view = reservationStatusView(r)
  const off = r.status === 'cancelled' || r.status === 'noshow'
  return (
    <ListRow
      leading={<TimeBadge time={r.time} dim={off} />}
      title={
        <span className="flex items-center gap-1.5">
          <span className={cn('truncate', off && 'text-muted-foreground')}>{r.guestName}</span>
          <Pill tone={view.tone}>{view.label}</Pill>
        </span>
      }
      subtitle={[rowSubtitle(r, Boolean(withDay)), r.notes || r.occasion || null].filter(Boolean).join(' · ')}
      onClick={() => onOpen(r)}
    />
  )
}

export default function BossMRezervasyonPage() {
  const [today, setToday] = useState(() => istanbulYmd())
  const [date, setDate] = useState(() => istanbulYmd())
  const [day, setDay] = useState<ReservationDay | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [selected, setSelected] = useState<Reservation | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const toast = useTanimToast()
  const seq = useRef(0)

  const load = useCallback(
    async (quiet = false) => {
      if (!readNativeSession()) return
      const my = ++seq.current
      if (!quiet) setLoading(true)
      const res = await fetchReservationDay(date)
      if (my !== seq.current) return
      setLoading(false)
      if (!res.ok) {
        setError(res.error)
        return
      }
      setError(null)
      setDay(res.data)
      if (isBossYmd(res.data.today)) setToday(res.data.today)
    },
    [date],
  )

  useEffect(() => {
    void load()
    return onNativeSession(() => void load(true))
  }, [load])

  // Ekrana dönünce ve aşağı çekip yenileyince bir kez tazele (sürekli sorgu yok).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load(true)
    }
    const onRefresh = (ev: Event) => {
      if (String((ev as CustomEvent<string>).detail ?? '') === '') void load(true)
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('boss-cache-invalidated', onRefresh)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('boss-cache-invalidated', onRefresh)
    }
  }, [load])

  const changed = useCallback(() => {
    invalidateBossCache(RESERVATION_STATUS_CACHE_KEY)
    void load(true)
  }, [load])

  const pickDate = (ymd: string) => {
    if (!isBossYmd(ymd) || ymd === date) return
    bossHaptic('selection')
    setDay((d) => (d ? { ...d, rows: [] } : d))
    setFilter('all')
    setDate(ymd)
  }

  const strip = useMemo(() => {
    const days = Array.from({ length: STRIP_DAYS }, (_, i) => addDaysYmd(today, i))
    return days.includes(date) ? days : [date, ...days]
  }, [today, date])

  const rows = day?.date === date ? day.rows : []
  const summary = day?.date === date ? day.summary : null
  const pending = day?.pending ?? []
  const needle = foldSearch(q.trim())

  const visible = useMemo(() => {
    return rows.filter((r) => {
      // Panel masasındaki gibi: iptaller yalnız «İptal» süzgecinde görünür.
      if (filter === 'all' ? r.status === 'cancelled' : r.status !== filter) return false
      if (!needle) return true
      return foldSearch(`${r.guestName} ${r.guestPhone} ${r.confirmationCode} ${r.tableName} ${r.notes}`).includes(needle)
    })
  }, [rows, filter, needle])

  const filters: Array<{ id: Filter; label: string; count?: number }> = [
    { id: 'all', label: 'Tümü', count: summary?.total },
    { id: 'pending', label: 'Bekleyen', count: summary?.pending },
    { id: 'confirmed', label: 'Onaylı', count: summary?.confirmed },
    { id: 'seated', label: 'Oturan', count: summary?.seated },
    { id: 'noshow', label: 'Gelmedi', count: summary?.noshow },
    { id: 'cancelled', label: 'İptal', count: summary?.cancelled },
  ]

  const firstLoad = loading && !day

  return (
    <main className="flex flex-col gap-3.5 pb-28">
      <BossMPageHeader title="Rezervasyonlar" subtitle={reservationDayLong(date)} showBack />

      {error ? <TanimError className="mx-4" message={error} onRetry={() => void load()} /> : null}

      {pending.length > 0 ? (
        <section>
          <SectionTitle>Onay bekleyenler ({pending.length})</SectionTitle>
          <ListGroup className="mx-4">
            {pending.map((r) => (
              <ReservationRow key={r.id} r={r} withDay onOpen={setSelected} />
            ))}
          </ListGroup>
        </section>
      ) : null}

      {/* Gün seçimi */}
      <div className="flex items-center gap-1.5 px-4">
        <button
          type="button"
          aria-label="Önceki gün"
          onClick={() => pickDate(addDaysYmd(date, -1))}
          className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl bg-card text-foreground active:bg-surface-2"
        >
          <ChevronLeft size={19} />
        </button>
        <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
          {strip.map((ymd) => {
            const chip = reservationDayChip(ymd, today)
            const on = ymd === date
            return (
              <button
                key={ymd}
                type="button"
                aria-pressed={on}
                aria-label={reservationDayLong(ymd)}
                onClick={() => pickDate(ymd)}
                className={cn(
                  'flex h-[3.4rem] w-[3.1rem] shrink-0 flex-col items-center justify-center rounded-xl transition-colors',
                  on ? 'bg-primary text-primary-foreground' : 'bg-card text-foreground',
                )}
              >
                <span className={cn('text-[0.66rem] font-medium', on ? 'text-primary-foreground/85' : 'text-muted-foreground')}>{chip.top}</span>
                <span className="text-[1.02rem] font-bold tabular-nums leading-tight">{chip.bottom}</span>
              </button>
            )
          })}
        </div>
        <button
          type="button"
          aria-label="Sonraki gün"
          onClick={() => pickDate(addDaysYmd(date, 1))}
          className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl bg-card text-foreground active:bg-surface-2"
        >
          <ChevronRight size={19} />
        </button>
        <label className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-card text-primary active:bg-surface-2">
          <CalendarDays size={19} />
          <span className="sr-only">Takvimden gün seç</span>
          <input
            type="date"
            value={date}
            onChange={(e) => pickDate(e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
      </div>

      {/* Gün özeti */}
      {firstLoad ? (
        <Bone className="mx-4 h-[4.6rem] rounded-2xl" />
      ) : summary ? (
        <Card className="mx-4 grid grid-cols-4 gap-2 text-center">
          {[
            [summary.total, 'rezervasyon'],
            [summary.guests, 'kişi'],
            [summary.confirmed + summary.seated, 'onaylı'],
            [summary.pending, 'bekleyen'],
          ].map(([value, label]) => (
            <div key={label}>
              <p className="text-[1.25rem] font-bold tabular-nums text-foreground">{value}</p>
              <p className="text-[0.7rem] text-muted-foreground">{label}</p>
            </div>
          ))}
        </Card>
      ) : null}

      <ChipRow options={filters} value={filter} onChange={setFilter} />

      {rows.length > 6 || q ? (
        <div className="mx-4 flex h-11 items-center gap-2.5 rounded-xl bg-surface-2 px-3.5">
          <Search size={17} className="shrink-0 text-muted-foreground" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Ad, telefon, masa veya kod"
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent text-[0.92rem] text-foreground outline-none placeholder:text-muted-foreground"
          />
          {q ? (
            <button
              type="button"
              onClick={() => setQ('')}
              aria-label="Aramayı temizle"
              className="flex !h-8 !min-h-0 !w-8 !min-w-0 items-center justify-center rounded-full text-muted-foreground active:bg-surface-3"
            >
              <X size={16} />
            </button>
          ) : null}
        </div>
      ) : null}

      {firstLoad || (loading && rows.length === 0 && !error) ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(5)].map((_, i) => (
            <Bone key={i} className="h-[3.6rem] rounded-2xl" />
          ))}
        </div>
      ) : visible.length === 0 && !error ? (
        <BossMEmptyState
          icon={CalendarX2}
          title={needle ? 'Sonuç bulunamadı' : filter === 'all' ? 'Bu gün için rezervasyon yok' : 'Bu durumda kayıt yok'}
          description={
            needle
              ? 'Başka bir ad, telefon veya kod deneyin.'
              : filter === 'all'
                ? 'Sağ alttaki «Rezervasyon» ile telefonla gelen talebi veya kapıdan gelen misafiri kaydedin.'
                : undefined
          }
        />
      ) : (
        <ListGroup className={cn('mx-4', loading && 'opacity-60')}>
          {visible.map((r) => (
            <ReservationRow key={r.id} r={r} onOpen={setSelected} />
          ))}
        </ListGroup>
      )}

      {day && !day.settings.guestChannelsOpen ? (
        <p className="mx-4 rounded-xl bg-surface-2 px-3.5 py-2.5 text-[0.8rem] leading-relaxed text-muted-foreground">
          Misafirlerin siteden ve WhatsApp'tan rezervasyon yapması şu an kapalı. Panelde rezervasyon ayarlarından açabilirsiniz.
        </p>
      ) : null}

      <TanimFab label="Rezervasyon" onClick={() => setCreateOpen(true)} />

      <BossMBottomSheet
        open={selected != null}
        title={selected?.guestName ?? ''}
        subtitle={selected ? `${reservationDayLong(selected.date)} · ${selected.time}` : undefined}
        onClose={() => setSelected(null)}
      >
        {selected ? (
          <ReservationDetail
            key={selected.id}
            reservationId={selected.id}
            initial={selected}
            maxPartySize={day?.settings.maxPartySize}
            onChanged={changed}
            onToast={toast.show}
          />
        ) : null}
      </BossMBottomSheet>

      <ReservationFormSheet
        open={createOpen}
        defaultDate={date < today ? today : date}
        tables={day?.tables ?? []}
        maxPartySize={day?.settings.maxPartySize ?? 20}
        onClose={() => setCreateOpen(false)}
        onSaved={(message) => {
          setCreateOpen(false)
          toast.show(message)
          changed()
        }}
      />
      {toast.node}
    </main>
  )
}
