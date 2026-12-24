/**
 * Asistan sohbet geçmişi — cihazda, işletme + şube kapsamında saklanır (son 50 ileti).
 *
 * Kişisel veri: anahtar bilerek sayfa önbelleğinin kalıcı ön ekiyle başlar; böylece çıkışta ve
 * işletme değişiminde çalışan `clearBossPageCache(true)` (kabuğun önbellek temizleme iletisi ve
 * `useBossLoad` kapsam değişimi) geçmişi de siler. Ek güvence olarak bu modül de kabuğun
 * temizleme iletisini dinler.
 */

import { onNativeCacheClear } from '@/lib/boss-bridge'
import { bossCacheScope } from '@/lib/boss-page-cache'
import type { BossAiAskApiAnalysis, BossAiAskApiChart } from '@/lib/boss-p0-data'

/**
 * Sayfa ön belleğinin ön ekinden AYRI tutulur: o ön ek şube değişince ve depolama dolunca topluca
 * silinir; sohbet geçmişi işletme + şube başına kalmalıdır.
 */
const HISTORY_PREFIX = 'restroid_boss_ai_history:'
export const BOSS_AI_HISTORY_MAX = 50
const MAX_CHARS = 300_000

export type BossAiStoredMessage = {
  id: string
  role: 'user' | 'assistant'
  text: string
  /** Gönderildiği an (ms). */
  at: number
  /** İleti onay bekleyen bir taslak taşıyordu; yeniden yüklemede artık onaylanamaz. */
  draft?: boolean
  analysis?: BossAiAskApiAnalysis | null
  charts?: BossAiAskApiChart[]
}

function keyFor(scope: string): string {
  return `${HISTORY_PREFIX}${scope}`
}

export function bossAiHistoryScope(): string {
  return bossCacheScope()
}

export function readBossAiHistory(scope: string = bossAiHistoryScope()): BossAiStoredMessage[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(keyFor(scope))
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const out: BossAiStoredMessage[] = []
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue
      const m = item as Partial<BossAiStoredMessage>
      if ((m.role !== 'user' && m.role !== 'assistant') || typeof m.text !== 'string' || !m.text.trim()) continue
      out.push({
        id: typeof m.id === 'string' && m.id ? m.id : `h${out.length}`,
        role: m.role,
        text: m.text,
        at: typeof m.at === 'number' && Number.isFinite(m.at) ? m.at : 0,
        draft: m.draft === true,
        analysis: m.analysis && typeof m.analysis === 'object' ? m.analysis : null,
        charts: Array.isArray(m.charts) ? m.charts : undefined,
      })
    }
    return out.slice(-BOSS_AI_HISTORY_MAX)
  } catch {
    return []
  }
}

/** Son 50 iletiyi yazar; yer dolmuşsa önce grafik verisi, sonra en eski iletiler bırakılır. */
export function writeBossAiHistory(messages: BossAiStoredMessage[], scope: string = bossAiHistoryScope()): void {
  if (typeof localStorage === 'undefined') return
  let list = messages.slice(-BOSS_AI_HISTORY_MAX)
  if (list.length === 0) {
    try {
      localStorage.removeItem(keyFor(scope))
    } catch {
      /* ignore */
    }
    return
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const raw = JSON.stringify(list)
      if (raw.length <= MAX_CHARS) {
        localStorage.setItem(keyFor(scope), raw)
        return
      }
    } catch {
      /* kota doldu → küçült */
    }
    list =
      attempt === 0
        ? list.map((m) => (m.charts || m.analysis ? { ...m, charts: undefined, analysis: null } : m))
        : list.slice(Math.ceil(list.length / 2))
    if (list.length === 0) return
  }
}

/** Geçmişi siler. `all`: bütün işletme / şubelerin geçmişi (çıkış, işletme değişimi). */
export function clearBossAiHistory(all = false, scope: string = bossAiHistoryScope()): void {
  if (typeof localStorage === 'undefined') return
  try {
    if (!all) {
      localStorage.removeItem(keyFor(scope))
      return
    }
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k?.startsWith(HISTORY_PREFIX)) keys.push(k)
    }
    for (const k of keys) localStorage.removeItem(k)
  } catch {
    /* ignore */
  }
}

// Kabuk çıkışta / işletme değişiminde önbellek temizleme iletisi gönderir.
if (typeof window !== 'undefined') {
  onNativeCacheClear(() => clearBossAiHistory(true))
}
