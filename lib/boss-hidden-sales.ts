/**
 * Gizli (şifreli kapanış) satışların özete dahil edilmesi.
 *
 * Kasadaki gibi: mavi «Net satış» kartına basılı tutulur, şifreli işlem şifresi girilir.
 * Sunucu şifreyi doğrular ve 30 dakikalık imzalı oturum değeri verir. Değer YALNIZ bellekte
 * tutulur: sayfa yenilenince, şube değişince ya da süre dolunca gider. Bu kip açıkken çekilen
 * veri cihaza yazılmaz (bkz. `boss-page-cache`), ana ekran bileşenine de gönderilmez.
 */
import { readNativeSession } from '@/lib/boss-bridge'

export const HIDDEN_SALES_HEADER = 'x-restroid-hidden-sales'

type HiddenSalesState = { token: string; expiresAt: number; scope: string }

let state: HiddenSalesState | null = null
let generation = 0
let expiryTimer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function currentScope(): string {
  const s = readNativeSession()
  return `${s?.restaurantId ?? '_'}|${s?.branchCode ?? '_'}`
}

function emit(): void {
  generation += 1
  for (const cb of [...listeners]) {
    try {
      cb()
    } catch {
      /* dinleyici hatası kipi bozmasın */
    }
  }
}

/** Geçerli oturum değeri; kip kapalıysa, süre dolduysa ya da şube değiştiyse `null`. */
export function hiddenSalesToken(): string | null {
  if (!state) return null
  if (Date.now() >= state.expiresAt || state.scope !== currentScope()) {
    // Çağıranın işi bitsin diye kapatma bir sonraki adıma bırakılır.
    queueMicrotask(lockHiddenSales)
    return null
  }
  return state.token
}

export function hiddenSalesActive(): boolean {
  return hiddenSalesToken() != null
}

/**
 * Kip kapatılana kadar `true` (süre dolmuş olsa bile): bu sırada gelen veri gizli satış
 * içerebilir, cihaza yazılmaz.
 */
export function hiddenSalesPersistBlocked(): boolean {
  return state != null
}

/** Kip her açılıp kapandığında artar; arada başlamış isteklerin sonucu önbelleğe yazılmaz. */
export function hiddenSalesGeneration(): number {
  return generation
}

export function unlockHiddenSales(token: string, expiresAtIso: string): void {
  const parsed = Date.parse(expiresAtIso)
  // Sunucu süresinden biraz önce kapat: son saniyede giden istek reddedilmesin.
  const expiresAt = (Number.isFinite(parsed) ? parsed : Date.now() + 30 * 60_000) - 15_000
  if (!token || expiresAt <= Date.now()) return
  state = { token, expiresAt, scope: currentScope() }
  if (expiryTimer) clearTimeout(expiryTimer)
  expiryTimer = setTimeout(lockHiddenSales, expiresAt - Date.now())
  emit()
}

export function lockHiddenSales(): void {
  if (expiryTimer) {
    clearTimeout(expiryTimer)
    expiryTimer = undefined
  }
  if (!state) return
  state = null
  emit()
}

/** Uygulama iki dakikadan uzun arka planda kaldıysa kip kapanır (telefon başkasına verilmiş olabilir). */
const BACKGROUND_LOCK_MS = 2 * 60_000
let hiddenSince: number | null = null
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenSince = Date.now()
      return
    }
    const away = hiddenSince == null ? 0 : Date.now() - hiddenSince
    hiddenSince = null
    if (state && away >= BACKGROUND_LOCK_MS) lockHiddenSales()
  })
}

export function onHiddenSalesChange(cb: () => void): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}
