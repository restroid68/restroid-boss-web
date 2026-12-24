/**
 * Ekrandaki sayfa yükleyicilerinin hata durumu — tek yerde tutulur, kabuktaki şerit gösterir.
 * Böylece hata veren bir ekran «kayıt yok» gibi görünmez; her sayfaya ayrı hata kutusu gerekmez.
 */

type Listener = () => void

const errors = new Map<string, string>()
const listeners = new Set<Listener>()
let snapshot: string | null = null

function emit() {
  const next = errors.size ? [...errors.values()][errors.size - 1] : null
  if (next === snapshot) return
  snapshot = next
  for (const l of listeners) l()
}

export function reportBossLoadError(id: string, message: string) {
  errors.set(id, message)
  emit()
}

export function clearBossLoadError(id: string) {
  if (!errors.delete(id)) return
  emit()
}

export function subscribeBossLoadError(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** En son bildirilen hata iletisi; hata yoksa null. */
export function currentBossLoadError(): string | null {
  return snapshot
}

/** «Tekrar dene» — ekrandaki bütün yükleyiciler yeniden çeker. */
export function retryBossLoads() {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('boss-cache-invalidated', { detail: '' }))
}
