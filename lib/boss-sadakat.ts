/**
 * Sadakat programı — bulut panelinin `/api/integrations/loyalty/*` uçları (panel ile aynı kurallar,
 * izin ve lisans denetimi sunucuda). Ayar kaydı tam nesneyi yazdığı için ayarlar her zaman
 * sunucudan okunan son halin üzerine değiştirilip geri gönderilir; Boss'un göstermediği alanlar korunur.
 */
import { bossFetch, type BossApiResult } from '@/lib/boss-api'
import type { TanimResult } from '@/lib/boss-tanimlar'

type Rec = Record<string, unknown>
const asRec = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {})
const num = (v: unknown, fb = 0): number => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : fb
}
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))
const strOrNull = (v: unknown): string | null => {
  const s = str(v).trim()
  return s ? s : null
}

const BASE = '/api/integrations/loyalty'

/** Lisans / yetki reddini kullanıcıya teknik ayrıntısız anlat (iOS'ta lisans sözü geçmez). */
function errorText(res: BossApiResult<unknown>, fallback: string): string {
  const body = asRec(res.errorData)
  if (res.status === 403 && (body.reason || body.productKey)) {
    return 'Sadakat programı bu işletmede kullanıma açık değil.'
  }
  if (res.status === 403) return 'Bu işlem için yetkiniz yok.'
  return res.error || fallback
}

/* ── Ayarlar ─────────────────────────────────────────────────────────────── */

/** Sunucudaki ayar nesnesi; Boss yalnız bilinen alanları değiştirir, kalanını aynen geri yollar. */
export type LoyaltySettings = Rec & {
  enabled: boolean
  programType: 'points' | 'stamps'
  pointsName: string
  earn: Rec & { pointsPer100Try: number; minOrderTotal: number; excludeOpenAccount: boolean }
  redeem: Rec & { enabled: boolean; pointValueTry: number; minRedeemPoints: number; maxRedeemPercent: number }
  stamps: Rec & { stampsPerVisit: number; minOrderTotal: number; rewardStampCount: number; rewardDescription: string }
  expiry: Rec & { enabled: boolean; months: number; warnDaysBefore: number }
  tiers: Rec & { enabled: boolean; levels: Array<{ code: string; name: string }> }
  welcome: { enabled: boolean; points: number }
  birthday: { enabled: boolean; points: number }
  enrollment: Rec & { autoEnrollOnSale: boolean }
}

export type LoyaltySettingsState = {
  settings: LoyaltySettings
  /** Merkez yönetiyor: şubeden değiştirilemez. */
  locked: string | null
}

function normalizeSettings(raw: unknown): LoyaltySettings {
  const r = asRec(raw)
  const earn = asRec(r.earn)
  const redeem = asRec(r.redeem)
  const stamps = asRec(r.stamps)
  const expiry = asRec(r.expiry)
  const tiers = asRec(r.tiers)
  const welcome = asRec(r.welcome)
  const birthday = asRec(r.birthday)
  const enrollment = asRec(r.enrollment)
  return {
    ...r,
    enabled: r.enabled === true,
    programType: r.programType === 'stamps' ? 'stamps' : 'points',
    pointsName: str(r.pointsName).trim() || 'Puan',
    earn: {
      ...earn,
      pointsPer100Try: num(earn.pointsPer100Try, 5),
      minOrderTotal: num(earn.minOrderTotal),
      excludeOpenAccount: earn.excludeOpenAccount !== false,
    },
    redeem: {
      ...redeem,
      enabled: redeem.enabled !== false,
      pointValueTry: num(redeem.pointValueTry, 1),
      minRedeemPoints: num(redeem.minRedeemPoints),
      maxRedeemPercent: num(redeem.maxRedeemPercent, 50),
    },
    stamps: {
      ...stamps,
      stampsPerVisit: num(stamps.stampsPerVisit, 1),
      minOrderTotal: num(stamps.minOrderTotal),
      rewardStampCount: num(stamps.rewardStampCount, 10),
      rewardDescription: str(stamps.rewardDescription),
    },
    expiry: {
      ...expiry,
      enabled: expiry.enabled === true,
      months: num(expiry.months, 12),
      warnDaysBefore: num(expiry.warnDaysBefore, 14),
    },
    tiers: {
      ...tiers,
      enabled: tiers.enabled === true,
      levels: (Array.isArray(tiers.levels) ? tiers.levels : []).map((l) => ({
        ...asRec(l),
        code: str(asRec(l).code),
        name: str(asRec(l).name),
      })),
    },
    welcome: { enabled: welcome.enabled !== false, points: num(welcome.points) },
    birthday: { enabled: birthday.enabled !== false, points: num(birthday.points) },
    enrollment: { ...enrollment, autoEnrollOnSale: enrollment.autoEnrollOnSale !== false },
  }
}

function lockReason(body: Rec): string | null {
  if (body.central === true) return 'Sadakat programını merkez yönetiyor; ayarlar şubeden değiştirilemez.'
  if (body.multiBranch === true && body.scope === 'branch' && body.ownProgram !== true) {
    return 'Sadakat şube bazlı çalışıyor. Programı ilgili şubeye geçerek düzenleyin.'
  }
  return null
}

export async function fetchLoyaltySettings(): Promise<TanimResult<LoyaltySettingsState>> {
  const res = await bossFetch<unknown>(`${BASE}/settings`)
  if (!res.ok) return { ok: false, error: errorText(res, 'Sadakat ayarları yüklenemedi.') }
  const body = asRec(res.data)
  return { ok: true, data: { settings: normalizeSettings(body.settings), locked: lockReason(body) } }
}

export async function saveLoyaltySettings(settings: LoyaltySettings): Promise<TanimResult<LoyaltySettings>> {
  const res = await bossFetch<unknown>(`${BASE}/settings`, {
    method: 'PUT',
    body: JSON.stringify({ settings }),
  })
  if (!res.ok) return { ok: false, error: errorText(res, 'Ayarlar kaydedilemedi.') }
  return { ok: true, data: normalizeSettings(asRec(res.data).settings) }
}

/* ── Özet ────────────────────────────────────────────────────────────────── */

export type LoyaltyActivity = {
  id: string
  entryType: string
  points: number
  stamps: number
  customerName: string
  description: string | null
  occurredAt: string
}

export type LoyaltyOverview = {
  totalMembers: number
  activeMembers30d: number
  newMembers30d: number
  pointsIssued30d: number
  pointsRedeemed30d: number
  outstandingPoints: number
  stampsIssued30d: number
  topMembers: Array<{ accountId: string; customerName: string; pointsBalance: number; visitCount: number }>
  recentActivity: LoyaltyActivity[]
}

export async function fetchLoyaltyOverview(): Promise<TanimResult<LoyaltyOverview>> {
  const res = await bossFetch<unknown>(`${BASE}/overview`)
  if (!res.ok) return { ok: false, error: errorText(res, 'Sadakat özeti yüklenemedi.') }
  const s = asRec(asRec(res.data).stats)
  return {
    ok: true,
    data: {
      totalMembers: num(s.totalMembers),
      activeMembers30d: num(s.activeMembers30d),
      newMembers30d: num(s.newMembers30d),
      pointsIssued30d: num(s.pointsIssued30d),
      pointsRedeemed30d: num(s.pointsRedeemed30d),
      outstandingPoints: num(s.outstandingPoints),
      stampsIssued30d: num(s.stampsIssued30d),
      topMembers: (Array.isArray(s.topMembers) ? s.topMembers : []).map((m) => {
        const r = asRec(m)
        return {
          accountId: str(r.accountId),
          customerName: str(r.customerName).trim() || '—',
          pointsBalance: num(r.pointsBalance),
          visitCount: num(r.visitCount),
        }
      }),
      recentActivity: (Array.isArray(s.recentActivity) ? s.recentActivity : []).map((a) => {
        const r = asRec(a)
        return {
          id: str(r.id),
          entryType: str(r.entryType),
          points: num(r.points),
          stamps: num(r.stamps),
          customerName: str(r.customerName).trim() || '—',
          description: strOrNull(r.description),
          occurredAt: str(r.occurredAt),
        }
      }),
    },
  }
}

/* ── Üyeler ──────────────────────────────────────────────────────────────── */

export type LoyaltyMemberStatus = 'active' | 'frozen' | 'closed'

export type LoyaltyMember = {
  id: string
  customerName: string
  customerPhone: string | null
  membershipNo: string | null
  status: LoyaltyMemberStatus
  pointsBalance: number
  lifetimePoints: number
  lifetimeSpend: number
  visitCount: number
  stampCount: number
  tierCode: string | null
  joinedAt: string
  lastActivityAt: string | null
}

function mapMember(raw: unknown): LoyaltyMember {
  const r = asRec(raw)
  const status = r.status === 'frozen' || r.status === 'closed' ? r.status : 'active'
  return {
    id: str(r.id),
    customerName: str(r.customerName).trim() || '—',
    customerPhone: strOrNull(r.customerPhone),
    membershipNo: strOrNull(r.membershipNo),
    status,
    pointsBalance: num(r.pointsBalance),
    lifetimePoints: num(r.lifetimePoints),
    lifetimeSpend: num(r.lifetimeSpend),
    visitCount: num(r.visitCount),
    stampCount: num(r.stampCount),
    tierCode: strOrNull(r.tierCode),
    joinedAt: str(r.joinedAt),
    lastActivityAt: strOrNull(r.lastActivityAt),
  }
}

export type LoyaltyMemberSort = 'recent' | 'points' | 'visits'

export const LOYALTY_PAGE_SIZE = 40

export async function fetchLoyaltyMembers(opts: {
  q?: string
  sort: LoyaltyMemberSort
  offset?: number
}): Promise<TanimResult<{ rows: LoyaltyMember[]; total: number }>> {
  const res = await bossFetch<unknown>(`${BASE}/members`, {
    query: {
      q: opts.q?.trim() || undefined,
      sort: opts.sort,
      limit: String(LOYALTY_PAGE_SIZE),
      offset: String(opts.offset ?? 0),
    },
  })
  if (!res.ok) return { ok: false, error: errorText(res, 'Üyeler yüklenemedi.') }
  const body = asRec(res.data)
  const rows = (Array.isArray(body.rows) ? body.rows : []).map(mapMember)
  return { ok: true, data: { rows, total: num(body.total, rows.length) } }
}

export type LoyaltyLedgerEntry = {
  id: string
  entryType: string
  points: number
  stamps: number
  orderTotal: number | null
  description: string | null
  reverted: boolean
  occurredAt: string
}

export async function fetchLoyaltyMember(
  id: string,
): Promise<TanimResult<{ member: LoyaltyMember; ledger: LoyaltyLedgerEntry[] }>> {
  const res = await bossFetch<unknown>(`${BASE}/members/${encodeURIComponent(id)}`)
  if (!res.ok) return { ok: false, error: errorText(res, 'Üye bilgisi yüklenemedi.') }
  const body = asRec(res.data)
  const ledger = (Array.isArray(body.ledger) ? body.ledger : []).map((l) => {
    const r = asRec(l)
    return {
      id: str(r.id),
      entryType: str(r.entryType),
      points: num(r.points),
      stamps: num(r.stamps),
      orderTotal: r.orderTotal == null ? null : num(r.orderTotal),
      description: strOrNull(r.description),
      reverted: r.reverted === true,
      occurredAt: str(r.occurredAt),
    }
  })
  return { ok: true, data: { member: mapMember(body.member), ledger } }
}

export type LoyaltyAdjustKind = 'add' | 'subtract' | 'redeem' | 'stamp_add' | 'stamp_subtract' | 'stamp_redeem'

export async function adjustLoyaltyMember(
  id: string,
  kind: LoyaltyAdjustKind,
  amount: number,
  note?: string,
): Promise<TanimResult<null>> {
  const n = Math.abs(amount)
  const stamps = Math.trunc(n)
  const payload =
    kind === 'add'
      ? { kind: 'adjust', points: n }
      : kind === 'subtract'
        ? { kind: 'adjust', points: -n }
        : kind === 'redeem'
          ? { kind: 'redeem', points: n }
          : kind === 'stamp_add'
            ? { kind: 'stamp_adjust', stamps }
            : kind === 'stamp_subtract'
              ? { kind: 'stamp_adjust', stamps: -stamps }
              : { kind: 'stamp_redeem', stamps }
  const res = await bossFetch<unknown>(`${BASE}/members/${encodeURIComponent(id)}/adjust`, {
    method: 'POST',
    body: JSON.stringify({ ...payload, description: note?.trim() || undefined }),
  })
  if (!res.ok) return { ok: false, error: errorText(res, 'İşlem uygulanamadı.') }
  return { ok: true, data: null }
}

export async function setLoyaltyMemberStatus(id: string, status: LoyaltyMemberStatus): Promise<TanimResult<null>> {
  const res = await bossFetch<unknown>(`${BASE}/members/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  })
  if (!res.ok) return { ok: false, error: errorText(res, 'Üyelik durumu değiştirilemedi.') }
  return { ok: true, data: null }
}

export type LoyaltyCandidate = { id: string; fullName: string; phone: string | null }

export async function searchLoyaltyCandidates(q: string): Promise<TanimResult<LoyaltyCandidate[]>> {
  if (q.trim().length < 2) return { ok: true, data: [] }
  const res = await bossFetch<unknown>(`${BASE}/members/search-customers`, { query: { q: q.trim() } })
  if (!res.ok) return { ok: false, error: errorText(res, 'Müşteri araması yapılamadı.') }
  const list = asRec(res.data).customers
  return {
    ok: true,
    data: (Array.isArray(list) ? list : []).map((c) => {
      const r = asRec(c)
      return { id: str(r.id), fullName: str(r.fullName).trim() || '—', phone: strOrNull(r.phone) }
    }),
  }
}

export async function enrollLoyaltyMember(customerId: string): Promise<TanimResult<{ welcomePoints: number }>> {
  const res = await bossFetch<unknown>(`${BASE}/members`, {
    method: 'POST',
    body: JSON.stringify({ customerId }),
  })
  if (!res.ok) return { ok: false, error: errorText(res, 'Müşteri üye yapılamadı.') }
  return { ok: true, data: { welcomePoints: num(asRec(res.data).welcomePoints) } }
}

/* ── Etiketler ───────────────────────────────────────────────────────────── */

const ENTRY_LABEL: Record<string, string> = {
  earn: 'Kazanım',
  redeem: 'Kullanım',
  adjust: 'Düzeltme',
  revert: 'İade',
  expire: 'Süresi doldu',
  bonus_welcome: 'Hoş geldin bonusu',
  bonus_birthday: 'Doğum günü bonusu',
  bonus_campaign: 'Kampanya bonusu',
  bonus_winback: 'Geri kazanım bonusu',
}

export function loyaltyEntryLabel(entryType: string): string {
  return ENTRY_LABEL[entryType] ?? 'Hareket'
}

export const LOYALTY_STATUS_LABEL: Record<LoyaltyMemberStatus, string> = {
  active: 'Aktif',
  frozen: 'Dondurulmuş',
  closed: 'Kapalı',
}

export function formatPoints(n: number): string {
  return n.toLocaleString('tr-TR', { maximumFractionDigits: 2 })
}
