'use client'

import { useEffect, useMemo, useState } from 'react'
import { Check, Minus, Plus } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMSwitch } from '@/components/boss/BossMSwitch'
import { TANIM_INPUT, TanimButton, TanimChip, TanimField, TanimSheetError } from '@/components/boss/BossMTanimParts'
import { ListGroup, ListRow, Segmented } from '@/components/boss/ui'
import {
  CANCEL_REASONS,
  createReservation,
  nextQuarterTime,
  reservationDayLong,
  updateReservation,
  type Reservation,
  type ReservationTable,
} from '@/lib/boss-rezervasyon'
import { BOSS_WALL_TZ, istanbulYmd } from '@/lib/boss-wall-clock'
import { cn } from '@/lib/utils'

/* ── Masa seçimi ─────────────────────────────────────────────────────────── */

export function TablePickerSheet({
  open,
  tables,
  selectedId,
  partySize,
  allowNone,
  onPick,
  onClose,
}: {
  open: boolean
  tables: ReservationTable[]
  selectedId: string | null
  partySize: number
  /** «Masa atanmasın» seçeneği gösterilsin. */
  allowNone?: boolean
  onPick: (tableId: string | null) => void
  onClose: () => void
}) {
  const groups = useMemo(() => {
    const map = new Map<string, ReservationTable[]>()
    for (const t of tables) {
      const key = t.salonName || 'Masalar'
      map.set(key, [...(map.get(key) ?? []), t])
    }
    return [...map.entries()]
  }, [tables])

  return (
    <BossMBottomSheet open={open} title="Masa seç" subtitle={`${partySize} kişilik rezervasyon`} onClose={onClose}>
      <div className="flex flex-col gap-3 pb-2">
        {allowNone ? (
          <ListGroup>
            <ListRow
              title="Masa atanmasın"
              subtitle="Masa misafir geldiğinde belirlenir"
              value={selectedId == null ? <Check size={18} className="text-primary" /> : undefined}
              chevron={false}
              onClick={() => onPick(null)}
            />
          </ListGroup>
        ) : null}
        {tables.length === 0 ? (
          <p className="px-1 text-[0.84rem] text-muted-foreground">
            Tanımlı masa yok. Masaları «Salon ve masalar» ekranından ekleyebilirsiniz.
          </p>
        ) : (
          groups.map(([salon, list]) => (
            <div key={salon}>
              <p className="boss-eyebrow px-1 pb-1.5">{salon}</p>
              <ListGroup>
                {list.map((t) => (
                  <ListRow
                    key={t.id}
                    title={t.label}
                    subtitle={`${t.capacity} kişilik${t.capacity < partySize ? ' · bu grup için küçük' : ''}`}
                    value={t.id === selectedId ? <Check size={18} className="text-primary" /> : undefined}
                    chevron={false}
                    onClick={() => onPick(t.id)}
                  />
                ))}
              </ListGroup>
            </div>
          ))
        )}
      </div>
    </BossMBottomSheet>
  )
}

/* ── Ret / iptal nedeni ──────────────────────────────────────────────────── */

export function CancelReasonSheet({
  open,
  reject,
  guestName,
  onConfirm,
  onClose,
}: {
  open: boolean
  /** Bekleyen talebi reddetme (aksi halde onaylı kaydı iptal). */
  reject: boolean
  guestName: string
  onConfirm: (reason: string) => Promise<string | null>
  onClose: () => void
}) {
  const [reason, setReason] = useState<string>(reject ? 'Restoran dolu' : 'Misafir talebi')
  const [other, setOther] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setReason(reject ? 'Restoran dolu' : 'Misafir talebi')
    setOther('')
    setErr(null)
  }, [open, reject])

  async function submit() {
    const text = reason === 'Diğer' ? other.trim() || 'Diğer' : reason
    setBusy(true)
    setErr(null)
    const e = await onConfirm(text)
    setBusy(false)
    if (e) setErr(e)
  }

  return (
    <BossMBottomSheet
      open={open}
      title={reject ? 'Talep reddedilsin mi?' : 'Rezervasyon iptal edilsin mi?'}
      subtitle={`${guestName} bilgilendirilir`}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3 pb-2">
        <p className="text-[0.8rem] font-medium text-muted-foreground">Neden</p>
        <div className="flex flex-wrap gap-2">
          {CANCEL_REASONS.map((r) => (
            <TanimChip key={r} on={reason === r} label={r} onClick={() => setReason(r)} />
          ))}
        </div>
        {reason === 'Diğer' ? (
          <input
            value={other}
            onChange={(e) => setOther(e.target.value)}
            placeholder="Nedeni yazın"
            maxLength={200}
            className={TANIM_INPUT}
            aria-label="İptal nedeni"
          />
        ) : null}
        <TanimSheetError message={err} />
        <div className="flex gap-2.5">
          <TanimButton tone="ghost" onClick={onClose}>
            Vazgeç
          </TanimButton>
          <TanimButton tone="danger" busy={busy} onClick={() => void submit()}>
            {busy ? 'Bekleyin…' : reject ? 'Reddet' : 'İptal et'}
          </TanimButton>
        </div>
      </div>
    </BossMBottomSheet>
  )
}

/* ── Yeni kayıt / düzenleme formu ────────────────────────────────────────── */

function nowTime(): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: BOSS_WALL_TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date())
}

export function ReservationFormSheet({
  open,
  existing,
  defaultDate,
  tables,
  maxPartySize,
  onSaved,
  onClose,
}: {
  open: boolean
  /** Verilirse düzenleme, yoksa yeni kayıt. */
  existing?: Reservation | null
  defaultDate?: string
  tables: ReservationTable[]
  maxPartySize: number
  onSaved: (message: string, updated: Reservation | null) => void
  onClose: () => void
}) {
  const editing = Boolean(existing)
  const [walkIn, setWalkIn] = useState(false)
  const [guestName, setGuestName] = useState('')
  const [guestPhone, setGuestPhone] = useState('')
  const [partySize, setPartySize] = useState(2)
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [tableId, setTableId] = useState<string | null>(null)
  const [occasion, setOccasion] = useState('')
  const [notes, setNotes] = useState('')
  const [notifyGuest, setNotifyGuest] = useState(true)
  const [pickTable, setPickTable] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setErr(null)
    setPickTable(false)
    setWalkIn(false)
    if (existing) {
      setGuestName(existing.guestName)
      setGuestPhone(existing.guestPhone)
      setPartySize(existing.partySize)
      setDate(existing.date)
      setTime(existing.time)
      setTableId(existing.tableId)
      setOccasion(existing.occasion)
      setNotes(existing.notes)
      setNotifyGuest(false)
    } else {
      setGuestName('')
      setGuestPhone('')
      setPartySize(2)
      setDate(defaultDate || istanbulYmd())
      setTime(nextQuarterTime())
      setTableId(null)
      setOccasion('')
      setNotes('')
      setNotifyGuest(true)
    }
  }, [open, existing, defaultDate])

  const table = tables.find((t) => t.id === tableId) ?? null
  const clockMoved = existing ? existing.date !== date || existing.time !== time : false

  async function save() {
    if (!guestName.trim()) {
      setErr('Misafir adını yazın.')
      return
    }
    const when = walkIn ? { date: istanbulYmd(), time: nowTime() } : { date, time }
    if (!when.date || !when.time) {
      setErr('Tarih ve saat seçin.')
      return
    }
    setBusy(true)
    setErr(null)
    const base = {
      guestName: guestName.trim(),
      guestPhone: guestPhone.trim(),
      partySize,
      date: when.date,
      time: when.time,
      tableId,
      occasion: occasion.trim(),
      notes: notes.trim(),
    }
    const res = existing
      ? await updateReservation(existing.id, { ...base, notifyGuest: clockMoved && notifyGuest })
      : await createReservation({ ...base, walkIn, notifyGuest: !walkIn && notifyGuest })
    setBusy(false)
    if (!res.ok) {
      setErr(res.error)
      return
    }
    onSaved(existing ? 'Değişiklik kaydedildi' : walkIn ? 'Misafir oturtuldu' : 'Rezervasyon kaydedildi', res.data)
  }

  return (
    <>
      <BossMBottomSheet
        open={open && !pickTable}
        title={editing ? 'Rezervasyonu düzenle' : 'Yeni rezervasyon'}
        subtitle={!walkIn && date ? reservationDayLong(date) : undefined}
        onClose={onClose}
        footer={
          <TanimButton busy={busy} onClick={() => void save()}>
            {busy ? 'Bekleyin…' : editing ? 'Kaydet' : walkIn ? 'Oturt' : 'Rezervasyonu kaydet'}
          </TanimButton>
        }
      >
        <div className="flex flex-col gap-3.5 pb-2">
          {!editing ? (
            <Segmented
              options={[
                { id: 'res', label: 'Rezervasyon' },
                { id: 'walk', label: 'Kapıdan misafir' },
              ]}
              value={walkIn ? 'walk' : 'res'}
              onChange={(v) => setWalkIn(v === 'walk')}
            />
          ) : null}

          <TanimField label="Misafir adı">
            <input
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder="Ad soyad"
              maxLength={120}
              autoCapitalize="words"
              className={TANIM_INPUT}
            />
          </TanimField>

          <TanimField label="Telefon" hint={walkIn ? undefined : 'Onay ve hatırlatma mesajı bu numaraya gider.'}>
            <input
              value={guestPhone}
              onChange={(e) => setGuestPhone(e.target.value.replace(/[^\d+\s]/g, ''))}
              placeholder="05xx xxx xx xx"
              inputMode="tel"
              maxLength={20}
              className={TANIM_INPUT}
            />
          </TanimField>

          <div>
            <p className="pb-1.5 text-[0.78rem] font-medium text-muted-foreground">Kişi sayısı</p>
            <div className="flex h-12 items-center justify-between rounded-xl bg-surface-2 px-1.5">
              <button
                type="button"
                aria-label="Azalt"
                onClick={() => setPartySize((n) => Math.max(1, n - 1))}
                className="flex h-9 w-11 items-center justify-center rounded-lg bg-card text-foreground active:bg-surface-3"
              >
                <Minus size={18} />
              </button>
              <span className="text-[1.05rem] font-semibold tabular-nums text-foreground">{partySize} kişi</span>
              <button
                type="button"
                aria-label="Artır"
                onClick={() => setPartySize((n) => Math.min(Math.max(maxPartySize, n), n + 1))}
                className="flex h-9 w-11 items-center justify-center rounded-lg bg-card text-foreground active:bg-surface-3"
              >
                <Plus size={18} />
              </button>
            </div>
          </div>

          {!walkIn ? (
            <div className="grid grid-cols-2 gap-2.5">
              <TanimField label="Tarih">
                <input
                  type="date"
                  value={date}
                  min={editing ? undefined : istanbulYmd()}
                  onChange={(e) => setDate(e.target.value)}
                  className={TANIM_INPUT}
                />
              </TanimField>
              <TanimField label="Saat">
                <input type="time" value={time} step={900} onChange={(e) => setTime(e.target.value)} className={TANIM_INPUT} />
              </TanimField>
            </div>
          ) : null}

          <TanimField label="Masa">
            <button
              type="button"
              onClick={() => setPickTable(true)}
              className={cn(TANIM_INPUT, 'flex items-center justify-between text-left')}
            >
              <span className={table ? 'text-foreground' : 'text-muted-foreground'}>
                {table ? [table.label, table.salonName].filter(Boolean).join(' · ') : editing ? 'Masa atanmadı' : 'Uygun masa kendiliğinden seçilsin'}
              </span>
              <span className="text-[0.8rem] font-semibold text-primary">Seç</span>
            </button>
          </TanimField>

          <TanimField label="Özel gün / etiket">
            <input
              value={occasion}
              onChange={(e) => setOccasion(e.target.value)}
              placeholder="Doğum günü, yıl dönümü…"
              maxLength={240}
              className={TANIM_INPUT}
            />
          </TanimField>

          <TanimField label="Not">
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Cam kenarı, mama sandalyesi, alerji…"
              maxLength={1000}
              rows={3}
              className={cn(TANIM_INPUT, 'h-auto py-2.5 leading-relaxed')}
            />
          </TanimField>

          {!walkIn && (!editing || clockMoved) ? (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-[0.9rem] font-medium text-foreground">Misafire mesaj gönder</p>
                <p className="text-[0.74rem] text-muted-foreground">
                  {editing ? 'Yeni gün ve saat misafire bildirilir.' : 'Rezervasyon onayı misafire iletilir.'}
                </p>
              </div>
              <BossMSwitch checked={notifyGuest} onChange={setNotifyGuest} aria-label="Misafire mesaj gönder" />
            </div>
          ) : null}

          <TanimSheetError message={err} />
        </div>
      </BossMBottomSheet>

      <TablePickerSheet
        open={open && pickTable}
        tables={tables}
        selectedId={tableId}
        partySize={partySize}
        allowNone
        onPick={(id) => {
          setTableId(id)
          setPickTable(false)
        }}
        onClose={() => setPickTable(false)}
      />
    </>
  )
}
