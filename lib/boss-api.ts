import { getBossApiPrefix } from '@/lib/boss-config'
import { readNativeSession } from '@/lib/boss-bridge'
import {
  BOSS_TTL,
  CACHE_KEY_SALES_TODAY,
  withBossCache,
} from '@/lib/boss-page-cache'
import { HIDDEN_SALES_HEADER, hiddenSalesToken, lockHiddenSales } from '@/lib/boss-hidden-sales'
import { addDaysYmd, bossTodayYmd, isBossYmd, setBossBusinessDayEndHour } from '@/lib/boss-wall-clock'

export type BossApiResult<T = unknown> = {
  ok: boolean
  status: number
  data: T | null
  error?: string
  /** Hata cevabının gövdesi (ör. lisans reddi: `{ reason, message }`); başarılıda yok. */
  errorData?: unknown
}

function authHeaders(): HeadersInit {
  const session = readNativeSession()
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'x-restroid-native-client': '1',
    'x-restroid-boss': '1',
  }
  if (session?.token) {
    headers.Authorization = `Bearer ${session.token}`
  }
  if (session?.branchCode) {
    // Bulut yüzde kodlu bekler; Ş/İ gibi harfli şube kodu ham hâliyle başlığa yazılamaz.
    headers['x-restroid-branch-code'] = encodeURIComponent(session.branchCode)
  }
  return headers
}

export type BossFetchInit = RequestInit & {
  query?: Record<string, string | undefined>
  /** Varsayılan 12s; AI / uzun işler için yükselt (ör. 90000). */
  timeoutMs?: number
}

function defaultTimeoutMs(path: string, override?: number): number {
  if (typeof override === 'number' && override > 0) return override
  // LLM + tool/SQL — cloud maxDuration 60s; istemci biraz pay bırakır
  if (path.includes('/boss/ai/')) return 90_000
  return 12_000
}

function errorFromCatch(e: unknown): string {
  if (e instanceof DOMException && e.name === 'AbortError') {
    return 'İstek zaman aşımına uğradı. Tekrar dene.'
  }
  if (e instanceof Error) {
    const m = e.message || ''
    if (/abort/i.test(m) || /aborted/i.test(m)) {
      return 'İstek zaman aşımına uğradı. Tekrar dene.'
    }
    return m
  }
  return 'Network error'
}

/** Kullanıcıya teknik durum kodu gösterilmez. */
function friendlyHttpError(status: number): string {
  if (status === 401) return 'Oturum süresi dolmuş olabilir. Çıkış yapıp tekrar giriş yapın.'
  if (status === 403) return 'Bu bölümü görme yetkiniz yok.'
  if (status === 404) return 'Bu bilgi şu an alınamıyor.'
  if (status >= 500) return 'Sunucuya şu an ulaşılamıyor. Biraz sonra tekrar deneyin.'
  return 'İşlem tamamlanamadı. Tekrar deneyin.'
}

export async function bossFetch<T = unknown>(
  path: string,
  init?: BossFetchInit,
): Promise<BossApiResult<T>> {
  const prefix = getBossApiPrefix()
  const normalized = path.startsWith('/') ? path : `/${path}`
  const url = new URL(
    `${prefix}${normalized.startsWith('/api') ? normalized : `/api${normalized}`}`,
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost',
  )
  if (init?.query) {
    for (const [k, v] of Object.entries(init.query)) {
      if (v != null && v !== '') url.searchParams.set(k, v)
    }
  }

  const { query: _q, timeoutMs: timeoutOverride, ...fetchInit } = init ?? {}
  void _q
  const timeoutMs = defaultTimeoutMs(normalized, timeoutOverride)

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    if (fetchInit.signal) {
      fetchInit.signal.addEventListener('abort', () => controller.abort(), { once: true })
    }
    let res: Response
    try {
      res = await fetch(url.toString(), {
        ...fetchInit,
        headers: { ...authHeaders(), ...(fetchInit.headers ?? {}) },
        cache: 'no-store',
        signal: controller.signal,
      })
    } finally {
      clearTimeout(timer)
    }
    const text = await res.text()
    let data: unknown = null
    if (text) {
      try {
        data = JSON.parse(text)
      } catch {
        data = text
      }
    }
    if (!res.ok) {
      const rawErr =
        typeof data === 'object' && data && 'error' in data
          ? String((data as { error: unknown }).error)
          : friendlyHttpError(res.status)
      // Boss uygulamasında token satılmaz: sunucunun «token yükleyin» çağrısı gösterilmez (App Store 3.1.3).
      const errMsg = rawErr.replace(/\s*Devam etmek için token yükleyin\.?/i, '').trim() || rawErr
      return { ok: false, status: res.status, data: null, error: errMsg, errorData: data }
    }
    return { ok: true, status: res.status, data: data as T }
  } catch (e) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: errorFromCatch(e),
    }
  }
}

/**
 * Sayfa yükleyicileri başarısız isteği «boş veri» diye döndürmez; bunu fırlatır.
 * `useBossLoad` yakalar: son iyi veri ekranda kalır, kullanıcı hata şeridini görür.
 */
export class BossLoadError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'BossLoadError'
    this.status = status
  }
}

export function bossLoadError(
  res: Pick<BossApiResult, 'status' | 'error'>,
  fallback = 'Veriler alınamadı. Tekrar deneyin.',
): BossLoadError {
  if (res.status === 0) {
    const timedOut = /zaman aşımı/i.test(res.error ?? '')
    return new BossLoadError(
      timedOut
        ? 'İstek zaman aşımına uğradı. Tekrar deneyin.'
        : 'Bağlantı kurulamadı. İnternetinizi kontrol edip tekrar deneyin.',
      0,
    )
  }
  return new BossLoadError(res.error?.trim() || fallback, res.status)
}

/** Yakalanan bilinmeyen hatayı kullanıcıya gösterilebilir yükleme hatasına çevirir. */
export function asBossLoadError(e: unknown): BossLoadError {
  if (e instanceof BossLoadError) return e
  return new BossLoadError('Veriler alınamadı. Tekrar deneyin.', 0)
}

export function todayYmd(): string {
  return bossTodayYmd()
}

/**
 * Gizli satış kipini destekleyen uçlara istek. Kip açıksa şifreli kapanışlar da istenir; sunucu
 * oturumu kabul etmezse (süre doldu, yetki alındı) kip kapatılır ve istek gizlisiz yinelenir.
 * Net satış gösteren her uç bundan geçmeli; yoksa şifre girilince o değer eski hâliyle kalır.
 */
export async function bossFetchWithHiddenSales<T>(
  path: string,
  init?: NonNullable<Parameters<typeof bossFetch>[1]>,
): Promise<BossApiResult<T>> {
  const token = hiddenSalesToken()
  if (token) {
    const res = await bossFetch<T>(path, {
      ...init,
      query: { ...(init?.query ?? {}), includeHidden: '1' },
      headers: { ...((init?.headers as Record<string, string> | undefined) ?? {}), [HIDDEN_SALES_HEADER]: token },
    })
    const locked =
      res.status === 403 &&
      typeof res.errorData === 'object' &&
      res.errorData != null &&
      (res.errorData as { reason?: unknown }).reason === 'hidden_sales_locked'
    if (!locked) return res
    lockHiddenSales()
  }
  return bossFetch<T>(path, init)
}

/** Satış analizi isteği (gizli satış kipi açıksa şifreli kapanışlar dahil). */
export async function fetchSalesAnalysisRaw(
  query: Record<string, string>,
): Promise<BossApiResult<Record<string, unknown>>> {
  return bossFetchWithHiddenSales<Record<string, unknown>>('/api/branches/sales-analysis', { query })
}

export async function fetchSalesAnalysisForDay(
  day: string,
): Promise<BossApiResult<Record<string, unknown>>> {
  const ymd = isBossYmd(day) ? day : todayYmd()
  const res = await withBossCache(
    // Anahtar günü içerir: gün sonu saati öğrenilip «bugün» değişirse eski günün verisi dönmesin.
    ymd === todayYmd() ? `${CACHE_KEY_SALES_TODAY}:${ymd}` : `api:sales-analysis:full:${ymd}`,
    BOSS_TTL.kpi,
    () =>
      fetchSalesAnalysisRaw({ fromDay: ymd, toDay: ymd, part: 'full' }),
    { isCacheable: (r) => Boolean(r.ok && r.data) },
  )
  // Panel ile aynı aktif gün: şubenin gün sonu saatini cevaptan öğren.
  if (res.ok && res.data) setBossBusinessDayEndHour(res.data.businessDayEndHour)
  return res
}

/** Ana / Finans / Z fallback — paylaşılan L1 cache. */
export async function fetchSalesAnalysisTodayFull(): Promise<
  BossApiResult<Record<string, unknown>>
> {
  return fetchSalesAnalysisForDay(todayYmd())
}

export async function fetchSalesAnalysisEndingAt(
  toDay: string,
  days = 7,
): Promise<BossApiResult<Record<string, unknown>>> {
  const to = isBossYmd(toDay) ? toDay : todayYmd()
  const n = Math.max(1, Math.min(31, Math.floor(days)))
  const from = addDaysYmd(to, -(n - 1))
  return withBossCache(
    `api:sales-analysis:full:${from}:${to}`,
    BOSS_TTL.kpi,
    () =>
      fetchSalesAnalysisRaw({ fromDay: from, toDay: to, part: 'full' }),
    { isCacheable: (r) => Boolean(r.ok && r.data) },
  )
}

/** Son N gün satış analizi — raporlar sayfası ile aynı cache anahtarı. */
export async function fetchSalesAnalysisDays(
  days: number,
): Promise<BossApiResult<Record<string, unknown>>> {
  const n = Math.max(1, Math.min(31, Math.floor(days)))
  return withBossCache(
    `api:sales-analysis:full:${n}g`,
    BOSS_TTL.kpi,
    () =>
      fetchSalesAnalysisRaw({ days: String(n), part: 'full' }),
    { isCacheable: (r) => Boolean(r.ok && r.data) },
  )
}

export { formatMoneyTR, parseMoneyTR } from '@/lib/boss-money'
