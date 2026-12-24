/**
 * Restroid Boss — çok şube: şube listesi, şube değiştirme ve şube karşılaştırması.
 * Bulut uçları: `GET /api/boss/branches`, `GET /api/boss/branches/summary`.
 */
import { bossFetch, bossLoadError } from '@/lib/boss-api'
import {
  dispatchNativeSession,
  nativeCan,
  onNativeSession,
  postToNative,
  readNativeSession,
} from '@/lib/boss-bridge'
import { addDaysYmd, bossTodayYmd } from '@/lib/boss-wall-clock'

export type BossBranch = { code: string; name: string; isCurrent: boolean }

export type BossBranchList = {
  branches: BossBranch[]
  /** Kullanıcının girebildiği birden çok şube var. */
  multiBranch: boolean
  /** Etkin şube listede (operasyonel). Çok şubelide merkez bağlamındaki kullanıcıda false. */
  currentIsOperational: boolean
  source: 'api' | 'mock'
}

/** Şube bilgisi yokken: tek şubeli gibi davran (seçici ve "Şubeler" görünmez). */
export const BOSS_BRANCHES_FALLBACK: BossBranchList = {
  branches: [],
  multiBranch: false,
  currentIsOperational: true,
  source: 'mock',
}

export const BOSS_BRANCHES_CACHE_KEY = 'boss:branches'

function text(v: unknown): string {
  return typeof v === 'string' ? v.trim() : ''
}

function num(v: unknown): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function numOrNull(v: unknown): number | null {
  if (v == null) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function branchCodeKey(code: string | null | undefined): string {
  return String(code ?? '').trim().toUpperCase()
}

type BranchListApi = {
  multiBranch?: unknown
  currentIsOperational?: unknown
  branches?: Array<{ code?: unknown; name?: unknown; isCurrent?: unknown }>
}

export async function loadBossBranches(): Promise<BossBranchList> {
  if (!readNativeSession()?.token) return BOSS_BRANCHES_FALLBACK
  const res = await bossFetch<BranchListApi>('/api/boss/branches')
  // Bulutun eski sürümünde uç yok: tek şubeli gibi davran, hata şeridi gösterme (önbelleğe de yazılmaz).
  if (res.status === 404) return BOSS_BRANCHES_FALLBACK
  if (!res.ok || !res.data) throw bossLoadError(res, 'Şube listesi alınamadı.')
  const branches = (Array.isArray(res.data.branches) ? res.data.branches : [])
    .map((b) => ({ code: branchCodeKey(text(b.code)), name: text(b.name), isCurrent: b.isCurrent === true }))
    .filter((b) => b.code)
    .map((b) => ({ ...b, name: b.name || b.code }))
  return {
    branches,
    multiBranch: branches.length > 1,
    currentIsOperational: res.data.currentIsOperational !== false,
    source: 'api',
  }
}

/** Listeyi cihazdaki etkin şube koduna göre işaretler (önbellekteki `isCurrent` eskimiş olabilir). */
export function markCurrentBranch(list: BossBranch[], sessionBranchCode: string | null | undefined): BossBranch[] {
  const current = branchCodeKey(sessionBranchCode)
  return list.map((b) => ({ ...b, isCurrent: b.code === current }))
}

/**
 * Etkin şubeyi değiştirir. Yeni kabuk şubeyi saklar ve oturumu yeni kodla yeniden gönderir;
 * eski kabukta oturum yalnız web tarafında güncellenir (uygulama yeniden açılınca eski şubeye döner).
 * Oturum yeni şubeyi gösterince (ya da kısa bir bekleme sonunda) çözülür; `true` = şube değişti.
 */
export function switchBossBranch(branch: { code: string; name?: string }): Promise<boolean> {
  const code = branchCodeKey(branch.code)
  const session = readNativeSession()
  if (!code || !session) return Promise.resolve(false)
  if (branchCodeKey(session.branchCode) === code) return Promise.resolve(true)
  const branchName = branch.name?.trim() || undefined

  if (!nativeCan('setBranch')) {
    dispatchNativeSession({ ...session, branchCode: code, branchName })
    return Promise.resolve(true)
  }

  return new Promise<boolean>((resolve) => {
    let done = false
    const finish = (ok: boolean) => {
      if (done) return
      done = true
      off()
      clearTimeout(timer)
      resolve(ok)
    }
    const off = onNativeSession((next) => {
      if (branchCodeKey(next.branchCode) === code) finish(true)
    })
    const timer = setTimeout(() => finish(branchCodeKey(readNativeSession()?.branchCode) === code), 2500)
    postToNative({ type: 'setBranch', branchCode: code, branchName })
  })
}

/* ── Şube karşılaştırması ─────────────────────────────────────────────── */

export type BossBranchPeriod = 'gun' | 'hafta' | 'ay'

export const BOSS_BRANCH_PERIODS: Array<{ id: BossBranchPeriod; label: string }> = [
  { id: 'gun', label: 'Bugün' },
  { id: 'hafta', label: '7 gün' },
  { id: 'ay', label: '30 gün' },
]

export function bossBranchPeriodRange(period: BossBranchPeriod, today = bossTodayYmd()): { fromDay: string; toDay: string } {
  const days = period === 'gun' ? 1 : period === 'hafta' ? 7 : 30
  return { fromDay: addDaysYmd(today, -(days - 1)), toDay: today }
}

export type BossBranchSummaryNumbers = {
  netSales: number
  openOrdersTotal: number
  orderCount: number
  guestCount: number
  avgTicket: number | null
  cancelAmount: number
  complimentaryAmount: number
  /** İndirim okunamadıysa null. */
  discountAmount: number | null
  /** İptal + ikram + indirim. */
  lossAmount: number
  /** Kayıp / net satış (0-1). */
  lossRate: number | null
}

export type BossBranchSummaryRow = BossBranchSummaryNumbers & {
  code: string
  name: string
  isCurrent: boolean
  /** Bu şubenin verisi okunamadı. */
  failed: boolean
  /** Toplam net satıştaki pay (0-1). */
  share: number | null
}

export type BossBranchSummary = {
  fromDay: string
  toDay: string
  days: number
  rows: BossBranchSummaryRow[]
  totals: BossBranchSummaryNumbers
  /** En az bir şube okunamadı: toplam eksik. */
  partial: boolean
  source: 'api' | 'mock'
}

const EMPTY_NUMBERS: BossBranchSummaryNumbers = {
  netSales: 0,
  openOrdersTotal: 0,
  orderCount: 0,
  guestCount: 0,
  avgTicket: null,
  cancelAmount: 0,
  complimentaryAmount: 0,
  discountAmount: null,
  lossAmount: 0,
  lossRate: null,
}

export const BOSS_BRANCH_SUMMARY_FALLBACK: BossBranchSummary = {
  fromDay: '',
  toDay: '',
  days: 0,
  rows: [],
  totals: EMPTY_NUMBERS,
  partial: false,
  source: 'mock',
}

function readNumbers(raw: Record<string, unknown> | null | undefined): BossBranchSummaryNumbers {
  const o = raw ?? {}
  return {
    netSales: num(o.netSales),
    openOrdersTotal: num(o.openOrdersTotal),
    orderCount: num(o.orderCount),
    guestCount: num(o.guestCount),
    avgTicket: numOrNull(o.avgTicket),
    cancelAmount: num(o.cancelAmount),
    complimentaryAmount: num(o.complimentaryAmount),
    discountAmount: numOrNull(o.discountAmount),
    lossAmount: num(o.lossAmount),
    lossRate: numOrNull(o.lossRate),
  }
}

type BranchSummaryApi = {
  fromDay?: unknown
  toDay?: unknown
  days?: unknown
  partial?: unknown
  totals?: Record<string, unknown>
  branches?: Array<Record<string, unknown>>
}

export async function loadBossBranchSummary(period: BossBranchPeriod): Promise<BossBranchSummary> {
  if (!readNativeSession()?.token) return BOSS_BRANCH_SUMMARY_FALLBACK
  const range = bossBranchPeriodRange(period)
  const res = await bossFetch<BranchSummaryApi>('/api/boss/branches/summary', {
    query: range,
    // Her şube için ayrı hesap yapılır; 30 günlük dönem uzun sürebilir.
    timeoutMs: 60_000,
  })
  if (!res.ok || !res.data) throw bossLoadError(res, 'Şube karşılaştırması alınamadı.')
  const sessionCode = readNativeSession()?.branchCode
  const rows = (Array.isArray(res.data.branches) ? res.data.branches : [])
    .map((r) => ({
      ...readNumbers(r),
      code: branchCodeKey(text(r.code)),
      name: text(r.name),
      isCurrent: false,
      failed: r.failed === true,
      share: numOrNull(r.share),
    }))
    .filter((r) => r.code)
    .map((r) => ({ ...r, name: r.name || r.code, isCurrent: r.code === branchCodeKey(sessionCode) }))
  return {
    fromDay: text(res.data.fromDay) || range.fromDay,
    toDay: text(res.data.toDay) || range.toDay,
    days: num(res.data.days),
    rows,
    totals: readNumbers(res.data.totals),
    partial: res.data.partial === true,
    source: 'api',
  }
}

/** Oran (0-1) → "%4,2". */
export function formatBossRate(rate: number | null): string {
  if (rate == null || !Number.isFinite(rate)) return '—'
  return `%${(rate * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`
}
