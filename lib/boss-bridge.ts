/**
 * Flutter WebView ↔ RestroidBOSS JS köprüsü.
 *
 * Flutter inject: window.__RESTROID_BOSS__ = { token, branchCode, restaurantName, apiBase, restaurantId }
 * Flutter kanal:  RestroidBoss.postMessage(JSON.stringify({ type, ... }))
 */

export type BossNativeSession = {
  token: string
  branchCode: string
  restaurantName: string
  restaurantId?: string
  apiBase?: string
  fullName?: string
  /** UI dili: tr | en (Flutter cihaz / panel dili) */
  locale?: string
  apiEnv?: string
  /** ios | android — Flutter kabuğu */
  platform?: string
  /** Cihazda saklanan görünüm (yazı boyutu + tema) */
  appearance?: { fontScale?: string; themeAccent?: string; themeMode?: string }
  /** Telefonun görünümü (kabuk bildirir; Android WebView'de prefers-color-scheme güvenilir değil). */
  systemTheme?: 'light' | 'dark'
  fontScale?: string
  themeAccent?: string
  /** Hesap birden fazla işletmeye bağlıysa true (yeni uygulama kabuğu gönderir). */
  canSwitchRestaurant?: boolean
  /** Uygulama sürümü etiketi (Daha ekranında gösterilir). */
  appVersion?: string
  /** Kabuk sürümü: 2 ve üzeri → çubukları SPA çizer. */
  shell?: number
  /** Kabuk `openLink` iletisini destekler (arama / WhatsApp bağlantısı cihazda açılır). */
  externalLinks?: boolean
  /**
   * Kabuğun desteklediği ek iletiler: 'shareFile' | 'setBranch' | 'appLock' | 'themeMode'.
   * Eski uygulama sürümleri göndermez → `nativeCan()` false döner, web kendi yoluna düşer.
   */
  capabilities?: string[]
  /** Etkin şubenin adı (kabuk biliyorsa gönderir). */
  branchName?: string
}

export type BossNativeCapability = 'shareFile' | 'setBranch' | 'appLock' | 'themeMode' | 'widgetData'

/** Uygulama kilidi durumu (parmak izi / yüz). `available` false → cihazda biyometri yok. */
export type BossAppLockState = { available: boolean; enabled: boolean }

export type BossSpeechNativeStatus = 'loading' | 'playing' | 'paused' | 'ended' | 'error'

export type BossToNativeMessage =
  | { type: 'openMic' }
  | { type: 'stopMic' }
  | { type: 'speak'; text: string; voice?: 'device' | 'cloud' }
  | { type: 'speakPause' }
  | { type: 'speakResume' }
  | { type: 'speakStop' }
  | { type: 'switchRestaurant' }
  | { type: 'openDrawer' }
  | { type: 'openMenu' }
  | { type: 'logout' }
  | { type: 'openExternal'; url: string }
  /** Misafiri arama (`tel:`) veya WhatsApp (`https://wa.me/…`) bağlantısı. */
  | { type: 'openLink'; url: string }
  | { type: 'queryIap'; productIds: string[] }
  | { type: 'purchaseIap'; productId: string }
  | { type: 'navigate'; path: string }
  /** SPA soft path sync → Flutter sekme / geri durumu */
  | { type: 'path'; path: string }
  | { type: 'ready' }
  | { type: 'splash_dismiss' }
  | { type: 'haptic'; style?: 'light' | 'medium' | 'heavy' | 'selection' }
  | { type: 'appearance'; fontScale: string; themeAccent: string; themeMode?: 'light' | 'dark' | 'system' }
  /** Dosya paylaş (rapor CSV/PDF). `base64` dosya içeriği; kabuk geçici dosyaya yazıp paylaşım penceresini açar. */
  | { type: 'shareFile'; name: string; mime: string; base64: string; text?: string }
  /** Etkin şubeyi değiştir; kabuk saklar ve oturumu yeni şube koduyla yeniden gönderir. */
  | { type: 'setBranch'; branchCode: string; branchName?: string }
  | { type: 'setAppLock'; enabled: boolean }
  | { type: 'getAppLock' }
  /** Ana ekran widget'ı (Android): gösterime hazır metinler; kabuk biçimlendirmez. */
  | { type: 'widgetData'; netSales: string; dayLabel: string; updatedAt: string }
  | { type: 'cacheClear' }
  /** Soft keyboard — Flutter alt nav gizle/göster */
  | { type: 'keyboard'; open: boolean }
  /** SPA sayfa başlığı → Flutter app bar (title null = restoran adına dön) */
  | { type: 'chrome'; title?: string | null; showBack?: boolean | null }
  | { type: 'setNotificationsEnabled'; enabled: boolean }
  | { type: 'getNotificationsEnabled' }

type TranscriptHandler = (text: string) => void
type SessionHandler = (session: BossNativeSession) => void
type CacheClearHandler = () => void
type NotificationsHandler = (enabled: boolean) => void
type AppLockHandler = (state: BossAppLockState) => void
type SpeechHandler = (status: BossSpeechNativeStatus) => void

/** Mikrofon durumu — dinleniyor / ara metin / bitti / hata (mesaj kullanıcıya gösterilir). */
export type BossMicNativeEvent = {
  state: 'listening' | 'partial' | 'done' | 'error'
  text?: string
  message?: string
}
type MicHandler = (event: BossMicNativeEvent) => void

export type BossIapNativeEvent =
  | { type: 'products'; products: Array<{ productId: string; price: string }> }
  | { type: 'pending'; productId?: string }
  | { type: 'result'; ok: boolean; cancelled?: boolean; productId?: string; error?: string; balanceTokens?: number }

type IapHandler = (event: BossIapNativeEvent) => void

const transcriptHandlers = new Set<TranscriptHandler>()
const sessionHandlers = new Set<SessionHandler>()
const cacheClearHandlers = new Set<CacheClearHandler>()
const notificationsHandlers = new Set<NotificationsHandler>()
const appLockHandlers = new Set<AppLockHandler>()
const speechHandlers = new Set<SpeechHandler>()
const micHandlers = new Set<MicHandler>()
const iapHandlers = new Set<IapHandler>()

declare global {
  interface Window {
    __RESTROID_BOSS__?: BossNativeSession
    RestroidBoss?: { postMessage: (msg: string) => void }
    /** Flutter kabuğu — soft SPA navigasyon (router.push); tam reload yok */
    __RESTROID_BOSS_NAVIGATE__?: (path: string) => boolean
    /** @deprecated internal fan-out — use onNativeTranscript */
    __RESTROID_BOSS_ON_TRANSCRIPT__?: TranscriptHandler
    /** @deprecated internal fan-out — use onNativeSession */
    __RESTROID_BOSS_ON_SESSION__?: SessionHandler
    __RESTROID_BOSS_ON_CACHE_CLEAR__?: CacheClearHandler
    __RESTROID_BOSS_ON_NOTIFICATIONS__?: NotificationsHandler
    __RESTROID_BOSS_ON_APP_LOCK__?: AppLockHandler
    __RESTROID_BOSS_ON_SPEECH__?: SpeechHandler
    __RESTROID_BOSS_ON_MIC__?: MicHandler
    __RESTROID_BOSS_ON_IAP__?: IapHandler
  }
}

function installGlobalFanout() {
  if (typeof window === 'undefined') return
  window.__RESTROID_BOSS_ON_TRANSCRIPT__ = (text: string) => {
    for (const h of transcriptHandlers) {
      try {
        h(text)
      } catch {
        /* ignore */
      }
    }
  }
  window.__RESTROID_BOSS_ON_SESSION__ = (session: BossNativeSession) => {
    window.__RESTROID_BOSS__ = session
    for (const h of sessionHandlers) {
      try {
        h(session)
      } catch {
        /* ignore */
      }
    }
  }
  window.__RESTROID_BOSS_ON_CACHE_CLEAR__ = () => {
    for (const h of cacheClearHandlers) {
      try {
        h()
      } catch {
        /* ignore */
      }
    }
  }
  window.__RESTROID_BOSS_ON_NOTIFICATIONS__ = (enabled: boolean) => {
    for (const h of notificationsHandlers) {
      try {
        h(enabled)
      } catch {
        /* ignore */
      }
    }
  }
  window.__RESTROID_BOSS_ON_APP_LOCK__ = (state: BossAppLockState) => {
    for (const h of appLockHandlers) {
      try {
        h(state)
      } catch {
        /* ignore */
      }
    }
  }
  window.__RESTROID_BOSS_ON_SPEECH__ = (status: BossSpeechNativeStatus) => {
    for (const h of speechHandlers) {
      try {
        h(status)
      } catch {
        /* ignore */
      }
    }
  }
  window.__RESTROID_BOSS_ON_MIC__ = (event: BossMicNativeEvent) => {
    for (const h of micHandlers) {
      try {
        h(event)
      } catch {
        /* ignore */
      }
    }
  }
  window.__RESTROID_BOSS_ON_IAP__ = (event: BossIapNativeEvent) => {
    for (const h of iapHandlers) {
      try {
        h(event)
      } catch {
        /* ignore */
      }
    }
  }
}

if (typeof window !== 'undefined') {
  installGlobalFanout()
}

export function readNativeSession(): BossNativeSession | null {
  if (typeof window === 'undefined') return null
  const s = window.__RESTROID_BOSS__
  if (!s?.token) return null
  return s
}

export function hasNativeBossBridge(): boolean {
  return typeof window !== 'undefined' && typeof window.RestroidBoss?.postMessage === 'function'
}

/** Kabuk bu ek iletiyi destekliyor mu? (eski uygulama sürümlerinde false) */
export function nativeCan(capability: BossNativeCapability): boolean {
  if (!hasNativeBossBridge()) return false
  const caps = readNativeSession()?.capabilities
  return Array.isArray(caps) && caps.includes(capability)
}

export function onNativeAppLock(handler: AppLockHandler): () => void {
  if (typeof window === 'undefined') return () => {}
  installGlobalFanout()
  appLockHandlers.add(handler)
  return () => {
    appLockHandlers.delete(handler)
  }
}

export function postToNative(message: BossToNativeMessage): void {
  if (typeof window === 'undefined') return
  try {
    window.RestroidBoss?.postMessage(JSON.stringify(message))
  } catch {
    /* WebView dışında (tarayıcı önizleme) sessiz */
  }
}

export function notifyNativeReady(): void {
  installGlobalFanout()
  postToNative({ type: 'ready' })
  postToNative({ type: 'splash_dismiss' })
}

/** Flutter STT sonucu — AI composer dinler */
export function onNativeTranscript(handler: TranscriptHandler): () => void {
  if (typeof window === 'undefined') return () => {}
  installGlobalFanout()
  transcriptHandlers.add(handler)
  return () => {
    transcriptHandlers.delete(handler)
  }
}

export function onNativeSession(handler: SessionHandler): () => void {
  if (typeof window === 'undefined') return () => {}
  installGlobalFanout()
  sessionHandlers.add(handler)
  return () => {
    sessionHandlers.delete(handler)
  }
}

export function onNativeCacheClear(handler: CacheClearHandler): () => void {
  if (typeof window === 'undefined') return () => {}
  installGlobalFanout()
  cacheClearHandlers.add(handler)
  return () => {
    cacheClearHandlers.delete(handler)
  }
}

export function onNativeNotifications(handler: NotificationsHandler): () => void {
  if (typeof window === 'undefined') return () => {}
  installGlobalFanout()
  notificationsHandlers.add(handler)
  return () => {
    notificationsHandlers.delete(handler)
  }
}

export function setBossNotificationsEnabled(enabled: boolean): void {
  postToNative({ type: 'setNotificationsEnabled', enabled })
}

export function requestBossNotificationsEnabled(): void {
  postToNative({ type: 'getNotificationsEnabled' })
}

/** Flutter hoparlör durumu — playing / paused / ended */
export function onNativeSpeech(handler: SpeechHandler): () => void {
  if (typeof window === 'undefined') return () => {}
  installGlobalFanout()
  speechHandlers.add(handler)
  return () => {
    speechHandlers.delete(handler)
  }
}

/** Flutter mikrofon durumu — yazma alanı «dinleniyor» göstergesi ve hata mesajı için. */
export function onNativeMic(handler: MicHandler): () => void {
  if (typeof window === 'undefined') return () => {}
  installGlobalFanout()
  micHandlers.add(handler)
  return () => {
    micHandlers.delete(handler)
  }
}

export function onNativeIap(handler: IapHandler): () => void {
  if (typeof window === 'undefined') return () => {}
  installGlobalFanout()
  iapHandlers.add(handler)
  return () => {
    iapHandlers.delete(handler)
  }
}

export function isNativeIosBoss(): boolean {
  const session = readNativeSession()
  return session?.platform === 'ios' && hasNativeBossBridge()
}

export function dispatchNativeSpeech(status: BossSpeechNativeStatus): void {
  installGlobalFanout()
  window.__RESTROID_BOSS_ON_SPEECH__?.(status)
}

export function dispatchNativeCacheClear(): void {
  installGlobalFanout()
  window.__RESTROID_BOSS_ON_CACHE_CLEAR__?.()
}

export function dispatchNativeTranscript(text: string): void {
  installGlobalFanout()
  window.__RESTROID_BOSS_ON_TRANSCRIPT__?.(text)
}

export function dispatchNativeSession(session: BossNativeSession): void {
  installGlobalFanout()
  window.__RESTROID_BOSS__ = session
  window.__RESTROID_BOSS_ON_SESSION__?.(session)
}
