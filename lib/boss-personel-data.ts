/**
 * Personel ekranları: kadro, puantaj (ay / kişi), personel kartı ayrıntısı.
 * Uçlar panelin `api/restaurant/personnel/**` ve `api/accounting/transactions` rotalarıdır (yalnız okuma).
 */
import { bossFetch, bossLoadError } from '@/lib/boss-api'
import { readNativeSession } from '@/lib/boss-bridge'
import { mapHareket, type HareketItem } from '@/lib/boss-hareketler'
import { BOSS_WALL_TZ, bossTodayYmd } from '@/lib/boss-wall-clock'

type Raw = Record<string, unknown>

function asMap(v: unknown): Raw | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : null
}

function asList(v: unknown): unknown[] {
  return Array.isArray(v) ? v : []
}

function str(v: unknown): string {
  return v == null ? '' : String(v).trim()
}

function num(v: unknown): number {
  const x = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.'))
  return Number.isFinite(x) ? x : 0
}

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: BOSS_WALL_TZ })

function istanbulDayOf(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : dayFmt.format(d)
}

/** `2026-12-24` veya ISO → `24 Ara 2026` (İstanbul). */
export function formatPersonelDate(raw: unknown): string {
  const s = str(raw)
  if (!s) return ''
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T12:00:00+03:00`) : new Date(s)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: BOSS_WALL_TZ })
}

// ── Telefon ──────────────────────────────────────────────────────────────────

/** Arama / WhatsApp için uluslararası rakamlar (artı işaretsiz). Geçersizse boş. */
export function bossDialDigits(phone: unknown, countryCode: unknown = '+90'): string {
  let d = str(phone).replace(/\D/g, '')
  if (!d) return ''
  const cc = str(countryCode).replace(/\D/g, '') || '90'
  if (d.startsWith('00')) return d.slice(2)
  if (cc === '90') {
    if (d.length === 12 && d.startsWith('90')) return d
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
    return d.length === 10 ? `90${d}` : ''
  }
  if (d.startsWith(cc) && d.length > cc.length + 6) return d
  return d.length >= 6 ? `${cc}${d.replace(/^0+/, '')}` : ''
}

/** Gösterim: Türkiye numarası `0532 111 22 33`, diğerleri `+49 …`. */
export function formatDialDigits(digits: string): string {
  if (!digits) return ''
  if (digits.length === 12 && digits.startsWith('90')) {
    const d = digits.slice(2)
    return `0${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}`
  }
  return `+${digits}`
}

// ── Kadro ────────────────────────────────────────────────────────────────────

export type BossPersonel = {
  id: string
  name: string
  /** Panelde tanımlı görev / kasa rolü adı; tanımlı değilse boş (uydurulmaz). */
  role: string
  active: boolean
  /** Arama için uluslararası rakamlar; yoksa boş. */
  dialDigits: string
  phone: string
  email: string
  hireDate: string
  endDate: string
  /** Aylık maaş; tanımlı değilse null. */
  salary: number | null
  /** Personel cari bakiyesi: artı = işletmenin personele borcu, eksi = personelin borcu (avans). */
  balance: number
}

export type PersonelKadroData = {
  list: BossPersonel[]
  source: 'api' | 'mock'
}

function mapPersonel(raw: unknown): BossPersonel | null {
  const row = asMap(raw) ?? {}
  const id = str(row.id)
  if (!id) return null
  const name = str(row.fullName) || `${str(row.firstName)} ${str(row.lastName)}`.trim()
  const dialDigits = bossDialDigits(row.phone, row.phoneCountryCode)
  const salaryRaw = str(row.salary)
  return {
    id,
    name: name || 'Adsız personel',
    role: str(row.roleName) || str(row.posRoleName),
    active: row.isActive !== false,
    dialDigits,
    phone: dialDigits ? formatDialDigits(dialDigits) : str(row.phone),
    email: str(row.email),
    hireDate: formatPersonelDate(row.hireDate),
    endDate: formatPersonelDate(row.endDate),
    salary: salaryRaw === '' ? null : num(salaryRaw),
    balance: num(row.accountingBalance),
  }
}

export async function loadPersonelKadro(): Promise<PersonelKadroData> {
  if (!readNativeSession()?.token) return { list: [], source: 'mock' }
  const res = await bossFetch<unknown>('/api/restaurant/personnel')
  if (!res.ok || res.data == null) {
    throw bossLoadError(
      res.status === 403 ? { status: 403, error: 'Personel listesini görme yetkiniz yok.' } : res,
      'Personel listesi alınamadı.',
    )
  }
  const wrapped = asMap(res.data)
  const raw = Array.isArray(res.data) ? (res.data as unknown[]) : asList(wrapped?.items ?? wrapped?.rows)
  return {
    list: raw.map(mapPersonel).filter((x): x is BossPersonel => x != null),
    source: 'api',
  }
}

// ── Puantaj ──────────────────────────────────────────────────────────────────

export type BossTimesheetEntry = {
  id: string
  personnelId: string
  personnelName: string
  startedAt: string
  endedAt: string | null
  hours: number | null
  /** İstanbul takvim günü (giriş). */
  day: string
  sourceLabel: string
}

export type BossTimesheetPerson = {
  /** Personel kimliği; kayıt personele bağlı değilse `ad:<isim>`. */
  key: string
  personnelId: string
  name: string
  /** Giriş yapılan farklı gün sayısı. */
  days: number
  /** Çıkışı yapılmış kayıtların toplam saati. */
  hours: number
  /** Çıkışı olmayan kayıt sayısı. */
  open: number
}

export type TimesheetMonthData = {
  yearMonth: string
  entries: BossTimesheetEntry[]
  people: BossTimesheetPerson[]
  source: 'api' | 'mock'
}

export function currentBossYearMonth(): string {
  return bossTodayYmd().slice(0, 7)
}

export function shiftYearMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number)
  if (!y || !m) return currentBossYearMonth()
  const total = y * 12 + (m - 1) + delta
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

export function formatYearMonthTR(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  if (!y || !m) return ''
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

function attendanceSourceLabel(raw: string): string {
  if (raw === 'shift_close') return 'Vardiya kapanışı'
  if (raw === 'z') return 'Gün sonu'
  if (raw === 'manual') return 'Elle'
  return 'Kasada şifreyle'
}

export function summarizeTimesheet(entries: BossTimesheetEntry[]): BossTimesheetPerson[] {
  const map = new Map<string, BossTimesheetPerson & { daySet: Set<string> }>()
  for (const e of entries) {
    const key = e.personnelId || `ad:${e.personnelName}`
    let p = map.get(key)
    if (!p) {
      p = { key, personnelId: e.personnelId, name: e.personnelName, days: 0, hours: 0, open: 0, daySet: new Set() }
      map.set(key, p)
    }
    if (e.day) p.daySet.add(e.day)
    if (e.endedAt) p.hours += e.hours ?? 0
    else p.open += 1
  }
  return [...map.values()]
    .map(({ daySet, ...p }) => ({ ...p, days: daySet.size, hours: Math.round(p.hours * 100) / 100 }))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'))
}

export async function loadTimesheetMonth(yearMonth: string, personnelId?: string): Promise<TimesheetMonthData> {
  const ym = /^\d{4}-\d{2}$/.test(yearMonth) ? yearMonth : currentBossYearMonth()
  if (!readNativeSession()?.token) return { yearMonth: ym, entries: [], people: [], source: 'mock' }
  const res = await bossFetch<Raw>('/api/restaurant/personnel/attendance', {
    query: { yearMonth: ym, personnelId: personnelId || undefined },
    timeoutMs: 20_000,
  })
  if (!res.ok || !res.data) throw bossLoadError(res, 'Puantaj alınamadı.')
  const entries: BossTimesheetEntry[] = asList(res.data.rows).map((raw, i) => {
    const row = asMap(raw) ?? {}
    const startedAt = str(row.startedAt)
    const hoursRaw = row.hours
    return {
      id: str(row.id) || String(i),
      personnelId: str(row.personnelId),
      personnelName: str(row.personnelName) || 'Kadroda olmayan kullanıcı',
      startedAt,
      endedAt: str(row.endedAt) || null,
      hours: hoursRaw == null || hoursRaw === '' ? null : num(hoursRaw),
      day: istanbulDayOf(startedAt),
      sourceLabel: attendanceSourceLabel(str(row.source)),
    }
  })
  return { yearMonth: ym, entries, people: summarizeTimesheet(entries), source: 'api' }
}

// ── Personel kartı ───────────────────────────────────────────────────────────

export type BossPersonelLeave = {
  id: string
  typeName: string
  startDate: string
  endDate: string
  days: number
  status: 'pending' | 'approved' | 'rejected'
  note: string
}

export type BossPersonelEvent = {
  id: string
  label: string
  date: string
  note: string
}

/** Bölüm bazında sonuç: biri alınamazsa öbürleri yine gösterilir, neden yazılır. */
export type Section<T> = { ok: true; data: T } | { ok: false; error: string }

export type PersonelDetailData = {
  timesheet: Section<{ yearMonth: string; days: number; hours: number; open: number }>
  leaves: Section<{ rows: BossPersonelLeave[]; total: number }>
  payments: Section<{ rows: HareketItem[]; total: number }>
  events: Section<BossPersonelEvent[]>
  source: 'api' | 'mock'
}

const EVENT_LABEL: Record<string, string> = {
  hire: 'İşe giriş',
  terminate: 'İşten ayrılış',
  rehire: 'Yeniden işe giriş',
  salary_change: 'Maaş değişikliği',
}

function sectionError(res: { status: number; error?: string }, fallback: string): { ok: false; error: string } {
  return { ok: false, error: bossLoadError(res, fallback).message }
}

export async function loadPersonelDetail(personnelId: string): Promise<PersonelDetailData> {
  const ym = currentBossYearMonth()
  if (!readNativeSession()?.token) {
    return {
      timesheet: { ok: true, data: { yearMonth: ym, days: 0, hours: 0, open: 0 } },
      leaves: { ok: true, data: { rows: [], total: 0 } },
      payments: { ok: true, data: { rows: [], total: 0 } },
      events: { ok: true, data: [] },
      source: 'mock',
    }
  }
  const [att, leaves, tx, timeline] = await Promise.all([
    bossFetch<Raw>('/api/restaurant/personnel/attendance', { query: { yearMonth: ym, personnelId } }),
    bossFetch<Raw>('/api/restaurant/personnel/leaves', {
      query: { personnelId, page: '1', pageSize: '10', sortBy: 'startDate', sortDir: 'desc' },
    }),
    bossFetch<Raw>('/api/accounting/transactions', {
      query: { personnelId, page: '1', take: '15', sortBy: 'occurredAt', sortDir: 'desc' },
      timeoutMs: 20_000,
    }),
    bossFetch<Raw>(`/api/restaurant/personnel/${encodeURIComponent(personnelId)}/timeline`),
  ])

  // Dördü birden alınamadıysa (bağlantı yok vb.) tek hata olarak bildir.
  if (!att.ok && !leaves.ok && !tx.ok && !timeline.ok) throw bossLoadError(att, 'Personel bilgileri alınamadı.')

  let timesheet: PersonelDetailData['timesheet']
  if (att.ok && att.data) {
    let hours = 0
    let open = 0
    const days = new Set<string>()
    for (const raw of asList(att.data.rows)) {
      const row = asMap(raw) ?? {}
      const day = istanbulDayOf(str(row.startedAt))
      if (day) days.add(day)
      if (str(row.endedAt)) hours += num(row.hours)
      else open += 1
    }
    timesheet = { ok: true, data: { yearMonth: ym, days: days.size, hours: Math.round(hours * 100) / 100, open } }
  } else timesheet = sectionError(att, 'Puantaj alınamadı.')

  let leavesOut: PersonelDetailData['leaves']
  if (leaves.ok && leaves.data) {
    const rows: BossPersonelLeave[] = asList(leaves.data.rows).map((raw, i) => {
      const row = asMap(raw) ?? {}
      const status = str(row.status)
      return {
        id: str(row.id) || String(i),
        typeName: str(row.leaveTypeName) || 'İzin',
        startDate: str(row.startDate).slice(0, 10),
        endDate: str(row.endDate).slice(0, 10),
        days: num(row.totalDays),
        status: status === 'pending' || status === 'rejected' ? status : 'approved',
        note: str(row.note),
      }
    })
    leavesOut = { ok: true, data: { rows, total: num(leaves.data.total) || rows.length } }
  } else leavesOut = sectionError(leaves, 'İzinler alınamadı.')

  let payments: PersonelDetailData['payments']
  if (tx.ok && tx.data) {
    const rows = asList(tx.data.items).map(mapHareket)
    payments = { ok: true, data: { rows, total: num(tx.data.total) || rows.length } }
  } else {
    payments = sectionError(
      tx.status === 403 ? { status: 403, error: 'Muhasebe hareketlerini görme yetkiniz yok.' } : tx,
      'Maaş ve avans hareketleri alınamadı.',
    )
  }

  let events: PersonelDetailData['events']
  if (timeline.ok && timeline.data) {
    const list: BossPersonelEvent[] = asList(timeline.data.items)
      .map((raw, i) => {
        const row = asMap(raw) ?? {}
        const label = EVENT_LABEL[str(row.eventType)]
        if (!label) return null
        return {
          id: str(row.id) || String(i),
          label,
          date: formatPersonelDate(row.occurredAt),
          note: str(asMap(row.metadata)?.note),
          at: new Date(str(row.occurredAt)).getTime() || 0,
        }
      })
      .filter((x): x is BossPersonelEvent & { at: number } => x != null)
      .sort((a, b) => b.at - a.at)
      .map(({ at: _at, ...rest }) => {
        void _at
        return rest
      })
    events = { ok: true, data: list }
  } else events = sectionError(timeline, 'Geçmiş alınamadı.')

  return { timesheet, leaves: leavesOut, payments, events, source: 'api' }
}
