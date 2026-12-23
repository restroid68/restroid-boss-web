/**
 * Rezervasyon — bulut panelinin `/api/boss/reservations*` uçları. Kurallar, masa çakışması ve misafire giden
 * mesajlar panel rezervasyon masasıyla aynıdır (sunucuda); burada yalnız okuma eşlemesi ve işlem çağrıları durur.
 */
import { bossFetch, type BossApiResult } from '@/lib/boss-api'
import type { BossTone } from '@/components/boss/ui'
import type { TanimResult } from '@/lib/boss-tanimlar'
import { BOSS_WALL_TZ, isBossYmd, istanbulYmd } from '@/lib/boss-wall-clock'

type Rec = Record<string, unknown>
const asRec = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {})
const asArr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const num = (v: unknown, fb = 0): number => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : fb
}
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))

const BASE = '/api/boss/reservations'

/** Modül kapalıysa veya yetki yoksa teknik ayrıntı gösterilmez (iOS'ta lisans sözü geçmez). */
function errorText(res: BossApiResult<unknown>, fallback: string): string {
  const body = asRec(res.errorData)
  if (res.status === 403 && (body.reason || body.productKey)) {
    return 'Rezervasyon bu işletmede kullanıma açık değil.'
  }
  if (res.status === 403) return 'Bu işlem için yetkiniz yok.'
  return res.error || fallback
}

/* ── Türler ──────────────────────────────────────────────────────────────── */

export type ReservationStatus = 'pending' | 'confirmed' | 'seated' | 'noshow' | 'cancelled'
export type DepositStatus = 'none' | 'pending' | 'paid' | 'refund_due' | 'refunded' | 'forfeited' | 'expired'

export type Reservation = {
  id: string
  status: ReservationStatus
  source: string
  guestName: string
  guestPhone: string
  guestEmail: string
  confirmationCode: string
  partySize: number
  /** İşletme saatiyle gün ve saat. */
  date: string
  time: string
  durationMinutes: number
  tableId: string | null
  tableName: string
  salonName: string
  occasion: string
  notes: string
  createdAt: string
  priorVisits: number
  noShows: number
  arrivedAt: string
  seatedAt: string
  leftAt: string
  cancelReason: string
  createdByName: string
  decidedAt: string
  decidedByName: string
  depositAmount: number
  depositStatus: DepositStatus
  depositDueAt: string
  depositPaidAt: string
  depositManual: boolean
  depositConfirmOnPay: boolean
  /** İşletmenin onayını bekliyor. */
  needsApproval: boolean
}

export type ReservationTable = { id: string; label: string; capacity: number; salonName: string }

export type ReservationDay = {
  date: string
  today: string
  rows: Reservation[]
  /** Bugünden itibaren bütün bekleyen talepler (seçili günden bağımsız). */
  pending: Reservation[]
  summary: { total: number; guests: number; confirmed: number; seated: number; pending: number; noshow: number; cancelled: number }
  tables: ReservationTable[]
  settings: { autoConfirm: boolean; guestChannelsOpen: boolean; maxPartySize: number }
}

const STATUSES: ReservationStatus[] = ['pending', 'confirmed', 'seated', 'noshow', 'cancelled']
const DEPOSITS: DepositStatus[] = ['none', 'pending', 'paid', 'refund_due', 'refunded', 'forfeited', 'expired']

function mapReservation(raw: unknown): Reservation {
  const r = asRec(raw)
  const status = STATUSES.includes(r.status as ReservationStatus) ? (r.status as ReservationStatus) : 'pending'
  const depositStatus = DEPOSITS.includes(r.depositStatus as DepositStatus) ? (r.depositStatus as DepositStatus) : 'none'
  return {
    id: str(r.id),
    status,
    source: str(r.source),
    guestName: str(r.guestName).trim() || 'Misafir',
    guestPhone: str(r.guestPhone).trim(),
    guestEmail: str(r.guestEmail).trim(),
    confirmationCode: str(r.confirmationCode).trim(),
    partySize: Math.max(1, num(r.partySize, 1)),
    date: str(r.date),
    time: str(r.time),
    durationMinutes: num(r.durationMinutes),
    tableId: str(r.tableId) || null,
    tableName: str(r.tableName).trim(),
    salonName: str(r.salonName).trim(),
    occasion: str(r.occasion).trim(),
    notes: str(r.notes).trim(),
    createdAt: str(r.createdAt),
    priorVisits: num(r.priorVisits),
    noShows: num(r.noShows),
    arrivedAt: str(r.arrivedAt),
    seatedAt: str(r.seatedAt),
    leftAt: str(r.leftAt),
    cancelReason: str(r.cancelReason).trim(),
    createdByName: str(r.createdByName).trim(),
    decidedAt: str(r.decidedAt),
    decidedByName: str(r.decidedByName).trim(),
    depositAmount: num(r.depositAmount),
    depositStatus,
    depositDueAt: str(r.depositDueAt),
    depositPaidAt: str(r.depositPaidAt),
    depositManual: r.depositManual === true,
    depositConfirmOnPay: r.depositConfirmOnPay === true,
    needsApproval: r.needsApproval === true,
  }
}

function mapTables(raw: unknown): ReservationTable[] {
  return asArr(raw).map((t) => {
    const r = asRec(t)
    return { id: str(r.id), label: str(r.label).trim() || 'Masa', capacity: num(r.capacity, 2), salonName: str(r.salonName).trim() }
  })
}

/* ── Okuma ───────────────────────────────────────────────────────────────── */

export type ReservationModuleStatus = { active: boolean; pendingCount: number }

/** Menüde gösterilsin mi, kaç talep bekliyor. Hata olursa modül kapalı sayılır (menüde çıkmaz). */
export async function fetchReservationModuleStatus(): Promise<ReservationModuleStatus> {
  const res = await bossFetch<unknown>(`${BASE}/status`)
  if (!res.ok) throw new Error(res.error || 'Rezervasyon durumu alınamadı.')
  const body = asRec(res.data)
  return { active: body.active === true, pendingCount: num(body.pendingCount) }
}

export const RESERVATION_STATUS_CACHE_KEY = 'page:rezervasyon-durum'

export async function fetchReservationDay(date: string, q?: string): Promise<TanimResult<ReservationDay>> {
  const res = await bossFetch<unknown>(BASE, {
    query: { date: isBossYmd(date) ? date : undefined, q: q?.trim() || undefined },
  })
  if (!res.ok) return { ok: false, error: errorText(res, 'Rezervasyonlar yüklenemedi.') }
  const body = asRec(res.data)
  const summary = asRec(body.summary)
  const settings = asRec(body.settings)
  return {
    ok: true,
    data: {
      date: str(body.date),
      today: str(body.today) || istanbulYmd(),
      rows: asArr(body.rows).map(mapReservation),
      pending: asArr(body.pending).map(mapReservation),
      summary: {
        total: num(summary.total),
        guests: num(summary.guests),
        confirmed: num(summary.confirmed),
        seated: num(summary.seated),
        pending: num(summary.pending),
        noshow: num(summary.noshow),
        cancelled: num(summary.cancelled),
      },
      tables: mapTables(body.tables),
      settings: {
        autoConfirm: settings.autoConfirm !== false,
        guestChannelsOpen: settings.guestChannelsOpen !== false,
        maxPartySize: Math.max(1, num(settings.maxPartySize, 20)),
      },
    },
  }
}

export async function fetchReservation(
  id: string,
): Promise<TanimResult<{ reservation: Reservation; tables: ReservationTable[] }>> {
  const res = await bossFetch<unknown>(`${BASE}/${encodeURIComponent(id)}`)
  if (!res.ok) {
    return {
      ok: false,
      error: res.status === 404 ? 'Bu rezervasyon bulunamadı. Silinmiş veya başka bir şubeye ait olabilir.' : errorText(res, 'Rezervasyon yüklenemedi.'),
    }
  }
  const body = asRec(res.data)
  return { ok: true, data: { reservation: mapReservation(body.reservation), tables: mapTables(body.tables) } }
}

/* ── İşlemler ────────────────────────────────────────────────────────────── */

async function act(payload: Rec, fallback: string): Promise<TanimResult<Reservation | null>> {
  const res = await bossFetch<unknown>(BASE, { method: 'POST', body: JSON.stringify(payload), timeoutMs: 30_000 })
  if (!res.ok) return { ok: false, error: errorText(res, fallback) }
  const raw = asRec(res.data).reservation
  return { ok: true, data: raw ? mapReservation(raw) : null }
}

/** Onayla: masa verilmezse kayıttaki masa korunur. Misafire onay mesajı gider. */
export function confirmReservation(id: string, tableId?: string | null) {
  return act({ action: 'status', id, status: 'confirmed', ...(tableId !== undefined ? { tableId: tableId ?? '' } : {}) }, 'Rezervasyon onaylanamadı.')
}

/** Reddet / iptal et: misafire ret mesajı gider. */
export function cancelReservation(id: string, reason: string) {
  return act({ action: 'status', id, status: 'cancelled', cancelReason: reason }, 'Rezervasyon iptal edilemedi.')
}

export function seatReservation(id: string, tableId?: string | null) {
  return act({ action: 'status', id, status: 'seated', ...(tableId !== undefined ? { tableId: tableId ?? '' } : {}) }, 'Misafir oturtulamadı.')
}

export function markReservationNoShow(id: string) {
  return act({ action: 'status', id, status: 'noshow' }, 'İşlem uygulanamadı.')
}

/** Geliş akışı: masa bekliyor / uğurlandı / uğurlamayı geri al / onaylıya geri al. */
export function setReservationArrival(id: string, state: 'waiting' | 'left' | 'unleft' | 'undo') {
  return act({ action: 'arrival', id, state }, 'İşlem uygulanamadı.')
}

export type ReservationEdit = {
  guestName: string
  guestPhone: string
  partySize: number
  date: string
  time: string
  tableId: string | null
  occasion: string
  notes: string
  /** Saat değiştiyse misafire haber ver. */
  notifyGuest: boolean
}

export function updateReservation(id: string, edit: ReservationEdit) {
  return act({ action: 'update', id, ...edit, tableId: edit.tableId ?? '' }, 'Değişiklik kaydedilemedi.')
}

export type ReservationCreate = Omit<ReservationEdit, 'notifyGuest'> & { walkIn: boolean; notifyGuest: boolean }

export function createReservation(input: ReservationCreate) {
  const { walkIn, ...rest } = input
  return act({ action: 'create', ...rest, tableId: rest.tableId ?? '', source: walkIn ? 'walkin' : 'phone' }, 'Rezervasyon kaydedilemedi.')
}

export type DepositOp = 'request' | 'markPaid' | 'markRefunded' | 'markForfeited' | 'clear'

export function applyReservationDeposit(id: string, op: DepositOp, amount?: number) {
  return act({ action: 'deposit', id, op, amount }, 'Kapora işlemi uygulanamadı.')
}

/** Panel ile aynı kural: hangi kapora işlemi hangi durumda yapılabilir. */
export function depositOpAllowed(current: DepositStatus, op: DepositOp): boolean {
  switch (op) {
    case 'request':
      return current === 'none' || current === 'expired'
    case 'markPaid':
      return current === 'pending' || current === 'expired' || current === 'none'
    case 'markRefunded':
      return current === 'paid' || current === 'refund_due' || current === 'forfeited'
    case 'markForfeited':
      return current === 'paid' || current === 'refund_due'
    case 'clear':
      return current === 'pending' || current === 'expired'
  }
}

/* ── Etiketler ───────────────────────────────────────────────────────────── */

export const RESERVATION_STATUS_LABEL: Record<ReservationStatus, string> = {
  pending: 'Onay bekliyor',
  confirmed: 'Onaylı',
  seated: 'Oturdu',
  noshow: 'Gelmedi',
  cancelled: 'İptal',
}

export const RESERVATION_STATUS_TONE: Record<ReservationStatus, BossTone> = {
  pending: 'warn',
  confirmed: 'good',
  seated: 'primary',
  noshow: 'bad',
  cancelled: 'neutral',
}

/** Liste ve detayda görünen durum: bekleyen kayıt kaporayı bekliyorsa, geldiyse, uğurlandıysa ayrı yazılır. */
export function reservationStatusView(r: Reservation): { label: string; tone: BossTone } {
  if (r.status === 'pending' && !r.needsApproval) return { label: 'Kapora bekleniyor', tone: 'info' }
  if (r.status === 'seated' && r.leftAt) return { label: 'Uğurlandı', tone: 'neutral' }
  if (r.status === 'confirmed' && r.arrivedAt) return { label: 'Geldi, masa bekliyor', tone: 'info' }
  return { label: RESERVATION_STATUS_LABEL[r.status], tone: RESERVATION_STATUS_TONE[r.status] }
}

const SOURCE_LABEL: Record<string, string> = {
  online: 'Web sitesi',
  whatsapp: 'WhatsApp',
  google: 'Google',
  phone: 'Telefon',
  walkin: 'Kapıdan',
}

export function reservationSourceLabel(source: string): string {
  return SOURCE_LABEL[source] ?? 'Diğer'
}

export const DEPOSIT_STATUS_LABEL: Record<DepositStatus, string> = {
  none: 'Kapora yok',
  pending: 'Ödeme bekleniyor',
  paid: 'Ödendi',
  refund_due: 'İade edilecek',
  refunded: 'İade edildi',
  forfeited: 'Yandı',
  expired: 'Süresi doldu',
}

export const DEPOSIT_STATUS_TONE: Record<DepositStatus, BossTone> = {
  none: 'neutral',
  pending: 'warn',
  paid: 'good',
  refund_due: 'warn',
  refunded: 'neutral',
  forfeited: 'bad',
  expired: 'neutral',
}

/** Panel rezervasyon masasındaki iptal nedenleri. */
export const CANCEL_REASONS = [
  'Misafir talebi',
  'Misafire ulaşılamadı',
  'Çift kayıt',
  'Kişi sayısına uygun masa yok',
  'Restoran dolu',
  'Restoran kapalı',
  'Özel etkinlik',
  'Ön ödeme yapılmadı',
  'Diğer',
] as const

/** `2026-12-24` → `24 Aralık Perşembe`. */
export function reservationDayLong(ymd: string): string {
  if (!isBossYmd(ymd)) return ''
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1, d!, 12)).toLocaleDateString('tr-TR', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    weekday: 'long',
  })
}

/** Gün şeridi etiketi: Bugün / Yarın / `Cu 26`. */
export function reservationDayChip(ymd: string, today: string): { top: string; bottom: string } {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(Date.UTC(y!, m! - 1, d!, 12))
  const weekday = dt.toLocaleDateString('tr-TR', { timeZone: 'UTC', weekday: 'short' })
  return { top: ymd === today ? 'Bugün' : weekday, bottom: String(d) }
}

/** Şu anki saat, bir sonraki çeyreğe yuvarlanmış (yeni kayıt varsayılanı). */
export function nextQuarterTime(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: BOSS_WALL_TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(now)
  const [h, min] = parts.split(':').map(Number)
  const total = Math.min(23 * 60 + 45, Math.ceil(((h ?? 0) * 60 + (min ?? 0) + 1) / 15) * 15)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

/** Telefonu arama / WhatsApp bağlantısı için sadeleştirir (yalnız rakam, ülke koduyla). */
export function phoneDigits(phone: string): string {
  const d = phone.replace(/\D/g, '')
  if (!d) return ''
  if (d.startsWith('90') && d.length === 12) return d
  if (d.startsWith('0') && d.length === 11) return `9${d}`
  if (d.length === 10) return `90${d}`
  return d
}
