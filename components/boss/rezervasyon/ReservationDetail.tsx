'use client'

import { useCallback, useEffect, useState } from 'react'
import { CalendarClock, Copy, MessageCircle, Phone, StickyNote, Users } from 'lucide-react'
import { TANIM_INPUT, TanimButton, TanimError, TanimSheetError } from '@/components/boss/BossMTanimParts'
import { Bone, Card, ListGroup, ListRow, Pill } from '@/components/boss/ui'
import { CancelReasonSheet, ReservationFormSheet, TablePickerSheet } from '@/components/boss/rezervasyon/ReservationSheets'
import { hasNativeBossBridge, onNativeSession, postToNative, readNativeSession } from '@/lib/boss-bridge'
import { liraTR } from '@/lib/boss-money'
import { formatBossDateTime } from '@/lib/boss-wall-clock'
import {
  applyReservationDeposit,
  cancelReservation,
  confirmReservation,
  DEPOSIT_STATUS_LABEL,
  DEPOSIT_STATUS_TONE,
  depositOpAllowed,
  fetchReservation,
  markReservationNoShow,
  phoneDigits,
  reservationDayLong,
  reservationSourceLabel,
  reservationStatusView,
  seatReservation,
  setReservationArrival,
  updateReservation,
  type DepositOp,
  type Reservation,
  type ReservationTable,
} from '@/lib/boss-rezervasyon'
import type { TanimResult } from '@/lib/boss-tanimlar'

/** Arama / WhatsApp: tarayıcıda bağlantı, yeni uygulama kabuğunda cihazda açılır; eski kabukta yalnız kopyalanır. */
function useContactMode(): 'link' | 'bridge' | 'copy' {
  const [mode, setMode] = useState<'link' | 'bridge' | 'copy'>('copy')
  useEffect(() => {
    const sync = () =>
      setMode(!hasNativeBossBridge() ? 'link' : readNativeSession()?.externalLinks ? 'bridge' : 'copy')
    sync()
    return onNativeSession(sync)
  }, [])
  return mode
}

function ContactRow({ phone, onToast }: { phone: string; onToast: (msg: string) => void }) {
  const mode = useContactMode()
  const digits = phoneDigits(phone)
  if (!digits) return null
  const tel = `tel:+${digits}`
  const wa = `https://wa.me/${digits}`
  const btn =
    'boss-press flex min-h-[2.75rem] flex-1 items-center justify-center gap-2 rounded-xl bg-surface-2 text-[0.88rem] font-semibold text-foreground'
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(phone)
      onToast('Numara kopyalandı')
    } catch {
      onToast(phone)
    }
  }
  if (mode === 'copy') {
    return (
      <button type="button" className={btn} onClick={() => void copy()}>
        <Copy size={17} /> Numarayı kopyala
      </button>
    )
  }
  if (mode === 'bridge') {
    return (
      <div className="flex gap-2.5">
        <button type="button" className={btn} onClick={() => postToNative({ type: 'openLink', url: tel })}>
          <Phone size={17} /> Ara
        </button>
        <button type="button" className={btn} onClick={() => postToNative({ type: 'openLink', url: wa })}>
          <MessageCircle size={17} /> WhatsApp
        </button>
      </div>
    )
  }
  return (
    <div className="flex gap-2.5">
      <a className={btn} href={tel}>
        <Phone size={17} /> Ara
      </a>
      <a className={btn} href={wa} target="_blank" rel="noreferrer">
        <MessageCircle size={17} /> WhatsApp
      </a>
    </div>
  )
}

function guestHistory(r: Reservation): { text: string; warn: boolean } {
  const parts: string[] = []
  parts.push(r.priorVisits > 0 ? `${r.priorVisits} önceki ziyaret` : 'İlk rezervasyonu')
  if (r.noShows > 0) parts.push(`${r.noShows} kez gelmedi`)
  return { text: parts.join(' · '), warn: r.noShows > 0 }
}

/* ── Kapora ──────────────────────────────────────────────────────────────── */

function DepositCard({
  r,
  run,
  busy,
}: {
  r: Reservation
  run: (key: string, fn: () => Promise<TanimResult<Reservation | null>>, done: string) => Promise<void>
  busy: string | null
}) {
  const [amount, setAmount] = useState('')
  const [asking, setAsking] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const can = (op: DepositOp) => depositOpAllowed(r.depositStatus, op)
  const closed = r.status === 'cancelled' || r.status === 'noshow'
  const has = r.depositAmount > 0 && r.depositStatus !== 'none'
  if (!has && closed) return null

  const parsed = Number(amount.replace(',', '.'))
  const withAmount = (op: 'request' | 'markPaid', done: string) => {
    if (!has && !(Number.isFinite(parsed) && parsed > 0)) {
      setErr('Kapora tutarını yazın.')
      return
    }
    setErr(null)
    void run(`dep-${op}`, () => applyReservationDeposit(r.id, op, has ? undefined : parsed), done).then(() => {
      setAsking(false)
      setAmount('')
    })
  }

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[0.8rem] text-muted-foreground">Kapora</p>
          <p className="text-[1.15rem] font-bold tabular-nums text-foreground">{has ? liraTR(r.depositAmount, 2) : 'İstenmedi'}</p>
        </div>
        {has ? <Pill tone={DEPOSIT_STATUS_TONE[r.depositStatus]}>{DEPOSIT_STATUS_LABEL[r.depositStatus]}</Pill> : null}
      </div>
      {has && r.depositStatus === 'pending' && r.depositDueAt ? (
        <p className="text-[0.78rem] text-muted-foreground">
          Son ödeme: {formatBossDateTime(r.depositDueAt)}. Ödenmezse rezervasyon kendiliğinden iptal olur.
        </p>
      ) : null}
      {has && r.depositPaidAt ? (
        <p className="text-[0.78rem] text-muted-foreground">
          {formatBossDateTime(r.depositPaidAt)} tarihinde {r.depositManual ? 'elden alındı' : 'çevrimiçi ödendi'}.
        </p>
      ) : null}

      {!has && asking ? (
        <>
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))}
            inputMode="decimal"
            placeholder="Kapora tutarı"
            className={TANIM_INPUT}
            aria-label="Kapora tutarı"
          />
          <TanimSheetError message={err} />
          <div className="flex gap-2.5">
            <TanimButton tone="ghost" busy={busy === 'dep-request'} onClick={() => withAmount('request', 'Ödeme bağlantısı misafire gönderildi')}>
              Bağlantı gönder
            </TanimButton>
            <TanimButton busy={busy === 'dep-markPaid'} onClick={() => withAmount('markPaid', 'Kapora elden alındı olarak işlendi')}>
              Elden alındı
            </TanimButton>
          </div>
        </>
      ) : null}
      {!has && !asking ? (
        <TanimButton tone="ghost" onClick={() => setAsking(true)}>
          Kapora iste
        </TanimButton>
      ) : null}

      {has ? (
        <div className="flex flex-wrap gap-2.5">
          {can('markPaid') ? (
            <TanimButton className="flex-1" busy={busy === 'dep-markPaid'} onClick={() => withAmount('markPaid', 'Kapora elden alındı olarak işlendi')}>
              Elden alındı
            </TanimButton>
          ) : null}
          {can('markRefunded') ? (
            <TanimButton
              tone="ghost"
              className="flex-1"
              busy={busy === 'dep-markRefunded'}
              onClick={() => void run('dep-markRefunded', () => applyReservationDeposit(r.id, 'markRefunded'), 'Kapora iade edildi olarak işlendi')}
            >
              İade edildi
            </TanimButton>
          ) : null}
          {can('markForfeited') ? (
            <TanimButton
              tone="ghost"
              className="flex-1"
              busy={busy === 'dep-markForfeited'}
              onClick={() => void run('dep-markForfeited', () => applyReservationDeposit(r.id, 'markForfeited'), 'Kapora iade edilmeyecek olarak işlendi')}
            >
              İade edilmeyecek
            </TanimButton>
          ) : null}
          {can('clear') ? (
            <TanimButton
              tone="ghost"
              className="flex-1"
              busy={busy === 'dep-clear'}
              onClick={() => void run('dep-clear', () => applyReservationDeposit(r.id, 'clear'), 'Kapora isteği kaldırıldı')}
            >
              İsteği kaldır
            </TanimButton>
          ) : null}
        </div>
      ) : null}
    </Card>
  )
}

/* ── Detay ───────────────────────────────────────────────────────────────── */

export function ReservationDetail({
  reservationId,
  initial,
  maxPartySize = 20,
  onChanged,
  onToast,
}: {
  reservationId: string
  /** Listeden açıldıysa satırdaki veri hemen gösterilir, tazesi arkadan gelir. */
  initial?: Reservation | null
  maxPartySize?: number
  onChanged?: () => void
  onToast: (msg: string) => void
}) {
  const [r, setR] = useState<Reservation | null>(initial ?? null)
  const [tables, setTables] = useState<ReservationTable[]>([])
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [tableFor, setTableFor] = useState<'confirm' | 'seat' | 'change' | null>(null)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)

  const load = useCallback(async () => {
    const res = await fetchReservation(reservationId)
    if (!res.ok) {
      setLoadErr(res.error)
      return
    }
    setLoadErr(null)
    setR(res.data.reservation)
    setTables(res.data.tables)
  }, [reservationId])

  useEffect(() => {
    void load()
    return onNativeSession(() => void load())
  }, [load])

  /** İşlemi çalıştırır; başarılıysa kaydı tazeler, hatayı döndürür. */
  const run = useCallback(
    async (key: string, fn: () => Promise<TanimResult<Reservation | null>>, done: string): Promise<void> => {
      if (busy) return
      setBusy(key)
      setErr(null)
      const res = await fn()
      setBusy(null)
      if (!res.ok) {
        setErr(res.error)
        return
      }
      if (res.data) setR(res.data)
      else await load()
      onToast(done)
      onChanged?.()
    },
    [busy, load, onChanged, onToast],
  )

  if (loadErr && !r) return <TanimError message={loadErr} onRetry={() => void load()} />
  if (!r) {
    return (
      <div className="flex flex-col gap-2.5 pb-2">
        <Bone className="h-[7rem] rounded-2xl" />
        <Bone className="h-[5rem] rounded-2xl" />
        <Bone className="h-[9rem] rounded-2xl" />
      </div>
    )
  }

  const view = reservationStatusView(r)
  const history = guestHistory(r)
  const place = [r.tableName, r.salonName].filter(Boolean).join(' · ')
  const depositWait = r.status === 'pending' && !r.needsApproval

  return (
    <div className="flex flex-col gap-3 pb-2">
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[2rem] font-bold leading-tight tabular-nums text-foreground">{r.time}</p>
            <p className="mt-0.5 text-[0.88rem] text-muted-foreground">{reservationDayLong(r.date)}</p>
          </div>
          <Pill tone={view.tone} className="mt-1.5 text-[0.76rem]">
            {view.label}
          </Pill>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-border/70 pt-3 text-center">
          <div>
            <p className="text-[1rem] font-semibold tabular-nums">{r.partySize}</p>
            <p className="text-[0.7rem] text-muted-foreground">kişi</p>
          </div>
          <div className="min-w-0">
            <p className="truncate text-[1rem] font-semibold">{r.tableName || '—'}</p>
            <p className="text-[0.7rem] text-muted-foreground">masa</p>
          </div>
          <div className="min-w-0">
            <p className="truncate text-[1rem] font-semibold">{reservationSourceLabel(r.source)}</p>
            <p className="text-[0.7rem] text-muted-foreground">kanal</p>
          </div>
        </div>
      </Card>

      {r.needsApproval ? (
        <Card className="flex flex-col gap-3 bg-warning/10">
          <p className="text-[0.88rem] leading-relaxed text-foreground">
            Bu talep onayınızı bekliyor. Onaylarsanız misafire onay mesajı, reddederseniz ret mesajı gider.
          </p>
          <div className="flex gap-2.5">
            <TanimButton tone="danger" busy={busy === 'cancel'} onClick={() => setCancelOpen(true)}>
              Reddet
            </TanimButton>
            <TanimButton busy={busy === 'confirm'} onClick={() => void run('confirm', () => confirmReservation(r.id), 'Rezervasyon onaylandı')}>
              {busy === 'confirm' ? 'Bekleyin…' : 'Onayla'}
            </TanimButton>
          </div>
          <button type="button" onClick={() => setTableFor('confirm')} className="text-[0.84rem] font-semibold text-primary">
            Masa seçerek onayla
          </button>
        </Card>
      ) : null}

      {depositWait ? (
        <p className="rounded-xl bg-info/10 px-3.5 py-2.5 text-[0.84rem] leading-relaxed text-foreground">
          Misafirin kapora ödemesi bekleniyor. Ödeme gelince rezervasyon kendiliğinden onaylanır.
        </p>
      ) : null}

      <TanimSheetError message={err} />

      <Card className="flex flex-col gap-3">
        <div>
          <p className="text-[1.05rem] font-semibold text-foreground">{r.guestName}</p>
          {r.guestPhone ? <p className="text-[0.86rem] tabular-nums text-muted-foreground">{r.guestPhone}</p> : null}
          {r.guestEmail ? <p className="truncate text-[0.8rem] text-muted-foreground">{r.guestEmail}</p> : null}
        </div>
        <p className={history.warn ? 'text-[0.82rem] font-medium text-danger' : 'text-[0.82rem] text-muted-foreground'}>{history.text}</p>
        {r.guestPhone ? <ContactRow phone={r.guestPhone} onToast={onToast} /> : null}
      </Card>

      {r.occasion || r.notes ? (
        <ListGroup>
          {r.occasion ? <ListRow icon={CalendarClock} iconTone="info" title={r.occasion} subtitle="Özel gün / etiket" /> : null}
          {r.notes ? (
            <ListRow
              icon={StickyNote}
              iconTone="warn"
              title={<span className="whitespace-normal">{r.notes}</span>}
              subtitle="Misafir notu"
            />
          ) : null}
        </ListGroup>
      ) : null}

      {/* Durum işlemleri */}
      {r.status === 'pending' && !r.needsApproval ? (
        <div className="flex gap-2.5">
          <TanimButton tone="ghost" onClick={() => setCancelOpen(true)}>
            İptal et
          </TanimButton>
          <TanimButton busy={busy === 'confirm'} onClick={() => void run('confirm', () => confirmReservation(r.id), 'Rezervasyon onaylandı')}>
            Beklemeden onayla
          </TanimButton>
        </div>
      ) : null}

      {r.status === 'confirmed' ? (
        <>
          <div className="flex gap-2.5">
            {!r.arrivedAt ? (
              <TanimButton tone="ghost" busy={busy === 'waiting'} onClick={() => void run('waiting', () => setReservationArrival(r.id, 'waiting'), 'Misafir geldi olarak işlendi')}>
                Geldi, bekliyor
              </TanimButton>
            ) : null}
            <TanimButton busy={busy === 'seat'} onClick={() => (r.tableId ? void run('seat', () => seatReservation(r.id), 'Misafir oturtuldu') : setTableFor('seat'))}>
              Oturt
            </TanimButton>
          </div>
          <div className="flex gap-2.5">
            <TanimButton tone="ghost" busy={busy === 'noshow'} onClick={() => void run('noshow', () => markReservationNoShow(r.id), 'Gelmedi olarak işlendi')}>
              Gelmedi
            </TanimButton>
            <TanimButton tone="ghost" className="text-danger" onClick={() => setCancelOpen(true)}>
              İptal et
            </TanimButton>
          </div>
        </>
      ) : null}

      {r.status === 'seated' ? (
        <div className="flex gap-2.5">
          <TanimButton tone="ghost" busy={busy === 'undo'} onClick={() => void run('undo', () => setReservationArrival(r.id, 'undo'), 'Oturtma geri alındı')}>
            Geri al
          </TanimButton>
          {r.leftAt ? (
            <TanimButton tone="ghost" busy={busy === 'unleft'} onClick={() => void run('unleft', () => setReservationArrival(r.id, 'unleft'), 'Uğurlama geri alındı')}>
              Hâlâ masada
            </TanimButton>
          ) : (
            <TanimButton busy={busy === 'left'} onClick={() => void run('left', () => setReservationArrival(r.id, 'left'), 'Misafir uğurlandı')}>
              Uğurlandı
            </TanimButton>
          )}
        </div>
      ) : null}

      {r.status === 'noshow' ? (
        <TanimButton tone="ghost" busy={busy === 'undo'} onClick={() => void run('undo', () => setReservationArrival(r.id, 'undo'), 'Rezervasyon onaylıya geri alındı')}>
          Geri al (misafir geldi)
        </TanimButton>
      ) : null}

      {r.status === 'cancelled' ? (
        <TanimButton tone="ghost" busy={busy === 'confirm'} onClick={() => void run('confirm', () => confirmReservation(r.id), 'Rezervasyon yeniden onaylandı')}>
          Yeniden onayla
        </TanimButton>
      ) : null}

      <DepositCard r={r} run={run} busy={busy} />

      <ListGroup>
        {r.status !== 'cancelled' && r.status !== 'noshow' ? (
          <ListRow
            icon={Users}
            iconTone="primary"
            title={place || 'Masa atanmadı'}
            subtitle="Masayı değiştir"
            onClick={() => setTableFor('change')}
          />
        ) : null}
        <ListRow icon={CalendarClock} iconTone="neutral" title="Düzenle" subtitle="Gün, saat, kişi sayısı, not" onClick={() => setEditOpen(true)} />
      </ListGroup>

      <div className="flex flex-col gap-0.5 px-1 text-[0.74rem] leading-relaxed text-muted-foreground">
        {r.confirmationCode ? <p>Rezervasyon kodu: {r.confirmationCode}</p> : null}
        {r.createdAt ? (
          <p>
            {formatBossDateTime(r.createdAt)} tarihinde oluşturuldu{r.createdByName ? ` (${r.createdByName})` : ''}.
          </p>
        ) : null}
        {r.decidedAt && r.status !== 'pending' ? (
          <p>
            Son karar: {formatBossDateTime(r.decidedAt)}
            {r.decidedByName ? `, ${r.decidedByName}` : ''}.
          </p>
        ) : null}
        {r.status === 'cancelled' && r.cancelReason ? <p>İptal nedeni: {r.cancelReason}</p> : null}
      </div>

      <TablePickerSheet
        open={tableFor != null}
        tables={tables}
        selectedId={r.tableId}
        partySize={r.partySize}
        allowNone={tableFor === 'change'}
        onClose={() => setTableFor(null)}
        onPick={(tableId) => {
          const purpose = tableFor
          setTableFor(null)
          if (purpose === 'confirm') void run('confirm', () => confirmReservation(r.id, tableId), 'Rezervasyon onaylandı')
          else if (purpose === 'seat') void run('seat', () => seatReservation(r.id, tableId), 'Misafir oturtuldu')
          else if (tableId !== r.tableId) {
            // Durum değişmeden yalnız masa: sunucuda masa çakışması denetlenir.
            void run('table', () => changeTableOnly(r, tableId), tableId ? 'Masa değiştirildi' : 'Masa kaldırıldı')
          }
        }}
      />

      <CancelReasonSheet
        open={cancelOpen}
        reject={r.needsApproval}
        guestName={r.guestName}
        onClose={() => setCancelOpen(false)}
        onConfirm={async (reason) => {
          const res = await cancelReservation(r.id, reason)
          if (!res.ok) return res.error
          setCancelOpen(false)
          if (res.data) setR(res.data)
          else await load()
          onToast(r.needsApproval ? 'Talep reddedildi' : 'Rezervasyon iptal edildi')
          onChanged?.()
          return null
        }}
      />

      <ReservationFormSheet
        open={editOpen}
        existing={r}
        tables={tables}
        maxPartySize={maxPartySize}
        onClose={() => setEditOpen(false)}
        onSaved={(message, updated) => {
          setEditOpen(false)
          if (updated) setR(updated)
          else void load()
          onToast(message)
          onChanged?.()
        }}
      />
    </div>
  )
}

/**
 * Yalnız masa değişikliği (durum aynı kalır, misafire mesaj gitmez): düzenleme ucu kullanılır,
 * diğer alanlar kayıttaki değerleriyle gönderilir.
 */
function changeTableOnly(r: Reservation, tableId: string | null) {
  return updateReservation(r.id, {
    guestName: r.guestName,
    guestPhone: r.guestPhone,
    partySize: r.partySize,
    date: r.date,
    time: r.time,
    tableId,
    occasion: r.occasion,
    notes: r.notes,
    notifyGuest: false,
  })
}
