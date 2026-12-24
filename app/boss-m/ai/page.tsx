'use client'

import { useEffect, useRef, useState, useCallback, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import {
  Banknote,
  CalendarRange,
  Check,
  CircleSlash,
  Sparkles,
  Trash2,
  Trophy,
  UserRound,
  Volume2,
  VolumeX,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { Card, SectionTitle } from '@/components/boss/ui'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMaiDailySummaryCard } from '@/components/boss/ai/BossMaiDailySummaryCard'
import { BossMaiChatBubble } from '@/components/boss/ai/BossMaiChatBubble'
import type { ChatMessage } from '@/components/boss/ai/BossMaiChatBubble'
import { BossMaiComposer } from '@/components/boss/ai/BossMaiComposer'
import { BossMaiCommandSheet } from '@/components/boss/ai/BossMaiCommandSheet'
import {
  AiKpiStrip,
  AiAlertBanner,
} from '@/components/boss/ai/BossMaiInlineCards'
import { AiChartsBlock } from '@/components/boss/ai/BossMaiAiCharts'
import { BossAiTokenChip } from '@/components/boss/ai/BossAiTokenChip'
import { useBossAiFavorites } from '@/hooks/use-boss-ai-favorites'
import { useBossKeyboard } from '@/hooks/use-boss-keyboard'
import type { BossAiCommand } from '@/lib/boss-ai-commands'
import { bossFetch, formatMoneyTR } from '@/lib/boss-api'
import { liraTR, withCurrencyTR } from '@/lib/boss-money'
import { stripBossAiMarkup } from '@/lib/boss-ai-plain-text'
import { cn } from '@/lib/utils'
import type {
  BossAiAskApiAnalysis,
  BossAiAskApiBulkDraft,
  BossAiAskApiChart,
  BossAiAskApiProductDraft,
  BossAiAskApiResult,
} from '@/lib/boss-p0-data'
import { useNativeIos } from '@/hooks/use-native-ios'
import { onNativeCacheClear, onNativeSession } from '@/lib/boss-bridge'
import {
  bossAiHistoryScope,
  clearBossAiHistory,
  readBossAiHistory,
  writeBossAiHistory,
  type BossAiStoredMessage,
} from '@/lib/boss-ai-history'

const TTS_PREF_KEY = 'restroid_boss_ai_tts'

/** Hoparlör durumu — her oturum kapalı başlar; açarken ses türü seçilir. */
type BossTtsMode = 'off' | 'free' | 'premium'

function makeTime(at = Date.now()) {
  const now = new Date(at)
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

/** Geçmişten gelen iletide gün de yazar: bugün «14:05», önceki gün «23.12 14:05». */
function storedTime(at: number): string {
  if (!at) return ''
  const d = new Date(at)
  const now = new Date()
  const sameDay =
    d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  if (sameDay) return makeTime(at)
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')} ${makeTime(at)}`
}

let _idCounter = 100

/** Geçmişten yüklenen iletilerle çakışmayan kimlik. */
function nextId() {
  return `${Date.now().toString(36)}-${++_idCounter}`
}

/** Ekrandaki ileti + cihazda saklanan alanlar (kart yeniden kurulabilsin diye ham veri). */
type PageMessage = ChatMessage & Pick<BossAiStoredMessage, 'draft' | 'analysis' | 'charts'> & { at?: number }

type MessageMeta = Pick<BossAiStoredMessage, 'draft' | 'analysis' | 'charts'>

/** Yeniden yüklemede taslak onaylanamaz: düğme yerine bilgi kartı gösterilir. */
function expiredDraftCard() {
  return (
    <AiAlertBanner
      message="Taslağın süresi doldu"
      detail="Bu taslak artık onaylanamaz. İşlemi yapmak için isteği yeniden yazın."
    />
  )
}

function restoreMessage(m: BossAiStoredMessage): PageMessage {
  const charts = m.charts?.length ? m.charts : undefined
  const card = m.draft ? (
    expiredDraftCard()
  ) : m.analysis ? (
    <div className="space-y-2">
      {analysisCard(m.analysis)}
      {charts ? chartsCard(charts) : null}
    </div>
  ) : charts ? (
    chartsCard(charts)
  ) : undefined
  return {
    id: m.id,
    role: m.role,
    text: m.text,
    time: storedTime(m.at),
    at: m.at,
    card,
    draft: m.draft,
    analysis: m.analysis,
    charts,
  }
}

function toStored(m: PageMessage): BossAiStoredMessage {
  return {
    id: m.id,
    role: m.role,
    text: m.text,
    at: m.at ?? Date.now(),
    ...(m.draft ? { draft: true } : {}),
    ...(m.analysis ? { analysis: m.analysis } : {}),
    ...(m.charts?.length ? { charts: m.charts } : {}),
  }
}

function pctLabel(v: number | null | undefined): string | undefined {
  if (v == null || !Number.isFinite(v)) return undefined
  const sign = v > 0 ? 'up' : v < 0 ? 'down' : 'flat'
  const prefix = v > 0 ? '+' : ''
  return `${prefix}%${Math.abs(v).toFixed(1)}`
}

function signFromPct(v: number | null | undefined): 'up' | 'down' | 'flat' {
  if (v == null || !Number.isFinite(v) || v === 0) return 'flat'
  return v > 0 ? 'up' : 'down'
}

function analysisCard(analysis: BossAiAskApiAnalysis) {
  const cur = analysis.current
  const prev = analysis.previous
  const d = analysis.deltas
  const prevLabel = prev?.label
  const showPrev = prevLabel && prevLabel !== '—' && Number(prev?.netSales ?? 0) > 0
  return (
    <AiKpiStrip
      hero
      rows={[
        {
          label: cur?.label ?? 'Bu dönem',
          value: liraTR(Number(cur?.netSales ?? 0)),
          delta: pctLabel(d?.netSalesPct),
          sign: signFromPct(d?.netSalesPct),
        },
        ...(showPrev
          ? [
              {
                label: prevLabel,
                value: liraTR(Number(prev?.netSales ?? 0)),
                sign: 'flat' as const,
              },
            ]
          : []),
        ...(analysis.productName
          ? [
              {
                label: analysis.productName,
                value:
                  cur?.productRevenue != null
                    ? liraTR(Number(cur.productRevenue))
                    : '—',
                delta:
                  cur?.productQty != null ? `${cur.productQty} adet` : pctLabel(d?.productRevenuePct),
                sign: signFromPct(d?.productRevenuePct),
              },
            ]
          : []),
      ]}
    />
  )
}

function chartsCard(charts: BossAiAskApiChart[]) {
  return <AiChartsBlock charts={charts} />
}

function productDraftCard(
  draft: BossAiAskApiProductDraft,
  onConfirm: () => void,
  confirming: boolean,
) {
  const lines = [
    draft.name ? `Ürün: ${draft.name}` : null,
    draft.priceDisplay || draft.price != null
      ? `Fiyat: ${withCurrencyTR(draft.priceDisplay ?? formatMoneyTR(Number(draft.price)))}`
      : null,
    draft.category ? `Kategori: ${draft.category}` : null,
    draft.taxLabel ? `KDV: ${draft.taxLabel}` : null,
    draft.productionAreaNames?.length
      ? `Üretim: ${draft.productionAreaNames.join(', ')}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ')

  if (draft.pendingClarification || draft.clarificationPrompt) {
    return (
      <AiAlertBanner
        message="Eksik bilgi"
        detail={String(draft.clarificationPrompt || 'Devam etmek için yanıtla.')}
      />
    )
  }

  return (
    <div className="space-y-2">
      <AiAlertBanner
        message={draft.mode === 'update' ? 'Ürün güncelleme taslağı' : 'Ürün ekleme taslağı'}
        detail={lines || 'Taslak hazır.'}
      />
      {draft.canConfirm ? (
        <button
          type="button"
          disabled={confirming}
          onClick={onConfirm}
          className="boss-press h-12 w-full rounded-[0.9rem] bg-primary text-[0.92rem] font-semibold text-primary-foreground disabled:opacity-50"
        >
          {confirming ? 'Kaydediliyor…' : 'Onayla ve kaydet'}
        </button>
      ) : null}
    </div>
  )
}

function bulkDraftCard(
  draft: BossAiAskApiBulkDraft,
  onConfirm: () => void,
  onUndo: () => void,
  confirming: boolean,
  showUndo: boolean,
  onPickOption?: (label: string) => void,
) {
  if (draft.queryOnly) return null
  const lines = (draft.summaryLines ?? []).join(' · ')
  const opts = draft.optionItems ?? []
  const detailText =
    lines ||
    (draft.sampleNames?.length
      ? `Örnek: ${draft.sampleNames.join(', ')}`
      : draft.scopeLabel || '')
  return (
    <div className="space-y-2">
      <AiAlertBanner
        message={
          draft.canConfirm
            ? `${draft.targetCount ?? 0} ürün — onay bekliyor`
            : draft.clarificationPrompt || 'Toplu güncelleme'
        }
        detail={detailText || '—'}
      />
      {opts.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {opts.slice(0, 12).map((o) => (
            <button
              key={o.id}
              type="button"
              disabled={confirming}
              onClick={() => onPickOption?.(o.label)}
              className="rounded-full bg-surface-2 px-3.5 text-[0.82rem] font-medium text-foreground active:bg-primary/15"
            >
              {o.label}
            </button>
          ))}
        </div>
      ) : null}
      {draft.canConfirm ? (
        <button
          type="button"
          disabled={confirming}
          onClick={onConfirm}
          className="boss-press h-12 w-full rounded-[0.9rem] bg-primary text-[0.92rem] font-semibold text-primary-foreground disabled:opacity-50"
        >
          {confirming ? 'Uygulanıyor…' : 'Onayla ve uygula'}
        </button>
      ) : null}
      {showUndo ? (
        <button
          type="button"
          disabled={confirming}
          onClick={onUndo}
          className="boss-press h-12 w-full rounded-[0.9rem] bg-warning/12 text-[0.92rem] font-semibold text-warning disabled:opacity-50"
        >
          Son işlemi geri al
        </button>
      ) : null}
    </div>
  )
}

function buildAssistantCard(
  api: BossAiAskApiResult,
  onConfirmProduct: () => void,
  onConfirmBulk: () => void,
  onUndoBulk: () => void,
  confirming: boolean,
  showUndo: boolean,
  onPickOption?: (label: string) => void,
): ReactNode | undefined {
  if (api.bulkDraft) {
    return bulkDraftCard(
      api.bulkDraft,
      onConfirmBulk,
      onUndoBulk,
      confirming,
      showUndo,
      onPickOption,
    )
  }
  if (api.productDraft) {
    return productDraftCard(api.productDraft, onConfirmProduct, confirming)
  }
  if (api.analysis) {
    return (
      <div className="space-y-2">
        {analysisCard(api.analysis)}
        {api.charts?.length ? chartsCard(api.charts) : null}
      </div>
    )
  }
  if (api.charts?.length) {
    return chartsCard(api.charts)
  }
  return undefined
}

/** İlk açılışta tek dokunuşla sorulabilen örnekler. */
const STARTERS: Array<{ text: string; icon: LucideIcon }> = [
  { text: 'Bugün ne kadar ciro yaptık?', icon: Banknote },
  { text: 'Bu hafta en çok satan 10 ürün', icon: Trophy },
  { text: 'Bugün yapılan iptal ve ikramlar', icon: CircleSlash },
  { text: 'Bu ay geçen aya göre nasıl gidiyor?', icon: CalendarRange },
  { text: 'Hangi garson en çok satış yaptı?', icon: UserRound },
  { text: 'Kasada ve bankada ne kadar para var?', icon: Wallet },
]

const WELCOME: PageMessage = {
  id: '1',
  role: 'assistant',
  time: makeTime(),
  text: 'Merhaba. Satış, gider, stok, kurye ve cari hesaplar hakkında yazarak ya da mikrofona basıp konuşarak soru sorabilirsin.',
}

export default function BossMaiPage() {
  const [messages, setMessages] = useState<PageMessage[]>([WELCOME])
  /** Geçmişin ait olduğu işletme + şube; yüklenmeden önce null (boş listeyle üzerine yazılmasın). */
  const historyScopeRef = useRef<string | null>(null)
  const [historyReady, setHistoryReady] = useState(false)
  const [clearOpen, setClearOpen] = useState(false)
  const [thinking, setThinking] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [pendingDraft, setPendingDraft] = useState<BossAiAskApiProductDraft | null>(null)
  const [pendingBulk, setPendingBulk] = useState<BossAiAskApiBulkDraft | null>(null)
  const [canUndoBulk, setCanUndoBulk] = useState(false)
  const [commandsOpen, setCommandsOpen] = useState(false)
  /** Son yanıttan gelen takip soruları — chip olarak gösterilir */
  const [suggestions, setSuggestions] = useState<string[]>([])
  /** Sesli okuma — her zaman kapalı başlar; açarken ücretsiz / gelişmiş ses seçilir */
  const [ttsMode, setTtsMode] = useState<BossTtsMode>('off')
  const ttsModeRef = useRef<BossTtsMode>('off')
  const [voiceSheetOpen, setVoiceSheetOpen] = useState(false)
  const [voiceSheetBusy, setVoiceSheetBusy] = useState(false)
  /** Doğal ses seçilemediğinde pencere içinde gösterilen kısa not (satın almaya yönlendirme yok). */
  const [voiceSheetNote, setVoiceSheetNote] = useState<string | null>(null)
  const iosNative = useNativeIos()
  /** Son seçilen ses türü — sheet'te vurgulanır */
  const [preferredVoice, setPreferredVoice] = useState<'free' | 'premium'>('free')
  const router = useRouter()
  const bottomRef = useRef<HTMLDivElement>(null)
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  ttsModeRef.current = ttsMode

  const { favorites, isFavorite, toggleFavorite, removeFavorite } = useBossAiFavorites()
  const { keyboardOpen, keyboardInset } = useBossKeyboard()

  useEffect(() => {
    // Hoparlör her oturumda kapalı başlar; yalnızca son ses tercihi hatırlanır.
    try {
      const stored = window.localStorage.getItem(TTS_PREF_KEY)
      if (stored === 'premium' || stored === '1') setPreferredVoice('premium')
      else setPreferredVoice('free')
    } catch {
      /* ignore */
    }
  }, [])

  const toggleTts = useCallback(async () => {
    if (ttsModeRef.current !== 'off') {
      setTtsMode('off')
      const { stopBossSpeech } = await import('@/lib/boss-speak')
      stopBossSpeech()
      return
    }
    setVoiceSheetNote(null)
    setVoiceSheetOpen(true)
  }, [])

  const speakLastAssistant = useCallback((voice: 'device' | 'cloud') => {
    const last = [...messagesRef.current].reverse().find((m) => m.role === 'assistant')
    if (!last?.text?.trim()) return
    void import('@/lib/boss-speak').then(({ speakBossAnswer }) => {
      speakBossAnswer(last.text, voice, { messageId: last.id })
    })
  }, [])

  const chooseVoice = useCallback(
    async (mode: 'free' | 'premium') => {
      if (mode === 'premium') {
        // Doğal ses token bakiyesinden kullanır. Bakiye yoksa pencere içinde not gösterilir;
        // uygulamada token satılmaz ve satın almaya yönlendirilmez (App Store 3.1.1 / 3.1.3).
        setVoiceSheetBusy(true)
        try {
          const res = await bossFetch<{ balanceTokens?: number }>('/api/ai-tokens/summary')
          if (res.ok && typeof res.data?.balanceTokens === 'number' && res.data.balanceTokens <= 0) {
            setVoiceSheetNote(
              iosNative
                ? 'Doğal ses şu an kullanılamıyor. Cihaz sesini kullanabilirsiniz.'
                : 'Doğal ses için token bakiyesi yok. Token yükleme işletme panelinden yapılır.',
            )
            return
          }
        } finally {
          setVoiceSheetBusy(false)
        }
      }
      setTtsMode(mode)
      setPreferredVoice(mode)
      try {
        window.localStorage.setItem(TTS_PREF_KEY, mode)
      } catch {
        /* ignore */
      }
      setVoiceSheetOpen(false)
      if (mode === 'free') {
        const { unlockBossDeviceSpeech } = await import('@/lib/boss-speak')
        unlockBossDeviceSpeech()
        speakLastAssistant('device')
      } else {
        speakLastAssistant('cloud')
      }
    },
    [iosNative, speakLastAssistant],
  )

  useEffect(() => {
    // İlk açılışta (yalnız karşılama mesajı) üstteki günlük özet görünür kalsın.
    if (messages.length <= 1 && !thinking) return
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, thinking, suggestions])

  const appendAssistant = useCallback((text: string, card?: ReactNode, meta?: MessageMeta) => {
    const id = nextId()
    setMessages((prev) => [
      ...prev,
      {
        id,
        role: 'assistant',
        time: makeTime(),
        at: Date.now(),
        text,
        card,
        ...meta,
      },
    ])
    return id
  }, [])

  /** Ekranı ve bekleyen taslakları sıfırlar (geçmiş silme / işletme değişimi). */
  const resetChat = useCallback((restored: PageMessage[] = []) => {
    void import('@/lib/boss-speak').then(({ stopBossSpeech }) => stopBossSpeech())
    setMessages([WELCOME, ...restored])
    setSuggestions([])
    setPendingDraft(null)
    setPendingBulk(null)
    setCanUndoBulk(false)
  }, [])

  // Geçmiş cihazdan yüklenir. Bekleyen taslaklar geri gelmez: kartları «süresi doldu» olur.
  useEffect(() => {
    const load = () => {
      const scope = bossAiHistoryScope()
      if (historyScopeRef.current === scope) return
      const switching = historyScopeRef.current != null
      historyScopeRef.current = scope
      const stored = readBossAiHistory(scope).map(restoreMessage)
      if (switching || stored.length) resetChat(stored)
      setHistoryReady(true)
    }
    load()
    // Oturum sonradan gelirse ya da işletme / şube değişirse o kapsamın geçmişi gösterilir.
    const offSession = onNativeSession(load)
    // Çıkış / işletme değişimi: kabuk önbelleği temizletir, ekrandaki sohbet de kapanır.
    const offClear = onNativeCacheClear(() => {
      clearBossAiHistory(true)
      resetChat()
    })
    return () => {
      offSession()
      offClear()
    }
  }, [resetChat])

  useEffect(() => {
    const scope = historyScopeRef.current
    // Yükleme bitmeden yazılmaz: boş başlangıç listesi kayıtlı geçmişin üzerine geçmesin.
    if (!historyReady || scope == null) return
    writeBossAiHistory(
      messages.filter((m) => m.id !== WELCOME.id).map(toStored),
      scope,
    )
  }, [messages, historyReady])

  const handleConfirmProduct = useCallback(
    async (draft: BossAiAskApiProductDraft) => {
      if (confirming) return
      setConfirming(true)
      try {
        const { confirmBossAiProductApi } = await import('@/lib/boss-p0-data')
        const res = await confirmBossAiProductApi(draft)
        appendAssistant(res.message || (res.ok ? 'Ürün kaydedildi.' : 'Kayıt başarısız.'))
        if (res.ok) setPendingDraft(null)
      } finally {
        setConfirming(false)
      }
    },
    [confirming, appendAssistant],
  )

  const handleUndoBulk = useCallback(async () => {
    if (confirming) return
    setConfirming(true)
    try {
      const { undoBossAiBulkApi } = await import('@/lib/boss-p0-data')
      const res = await undoBossAiBulkApi()
      appendAssistant(res.message)
      if (res.ok) setCanUndoBulk(false)
    } finally {
      setConfirming(false)
    }
  }, [confirming, appendAssistant])

  const handleConfirmBulk = useCallback(
    async (draft: BossAiAskApiBulkDraft) => {
      if (confirming) return
      setConfirming(true)
      try {
        const { confirmBossAiBulkApi } = await import('@/lib/boss-p0-data')
        const res = await confirmBossAiBulkApi(draft)
        appendAssistant(
          res.message,
          res.ok && res.canUndo
            ? bulkDraftCard(
                { ...draft, canConfirm: false, summaryLines: [] },
                () => {},
                () => void handleUndoBulk(),
                false,
                true,
              )
            : undefined,
        )
        if (res.ok) {
          setPendingBulk(null)
          setCanUndoBulk(Boolean(res.canUndo))
        }
      } finally {
        setConfirming(false)
      }
    },
    [confirming, appendAssistant, handleUndoBulk],
  )

  const handleSend = useCallback(
    async (text: string) => {
      if (thinking) return

      const userMsg: PageMessage = {
        id: nextId(),
        role: 'user',
        time: makeTime(),
        at: Date.now(),
        text,
      }
      setMessages((prev) => [...prev, userMsg])
      setSuggestions([])
      setThinking(true)

      try {
        const { askBossAiApi } = await import('@/lib/boss-p0-data')
        const history = [...messagesRef.current, userMsg]
          .filter((m) => m.role === 'user' || m.role === 'assistant')
          .slice(-8)
          .map((m) => ({ role: m.role, content: m.text }))

        const api = await askBossAiApi(text, history, {
          pendingProductDraft: pendingDraft,
          pendingBulkDraft: pendingBulk,
        })

        if (api.ok && api.answer) {
          const answer = stripBossAiMarkup(api.answer)
          const draft = api.productDraft ?? null
          const bulk = api.bulkDraft ?? null
          if (draft) setPendingDraft(draft)
          else {
            // Yeni niyet (chat/bulk/analiz) veya boş taslak → ürün clarification tuzağını bırak
            setPendingDraft(null)
          }
          if (bulk) setPendingBulk(bulk)
          else if (api.intent && api.intent !== 'product_bulk') setPendingBulk(null)
          if (api.intent === 'product_bulk_undo') setCanUndoBulk(false)

          const card = buildAssistantCard(
            api,
            () => {
              if (draft) void handleConfirmProduct(draft)
            },
            () => {
              if (bulk) void handleConfirmBulk(bulk)
            },
            () => void handleUndoBulk(),
            confirming,
            canUndoBulk && api.intent === 'product_bulk_undo' ? false : canUndoBulk,
            (label) => void handleSend(label),
          )
          const id = appendAssistant(answer, card, {
            // Onay / yanıt bekleyen taslak: yeniden yüklemede «süresi doldu» olarak gösterilir.
            draft: Boolean((bulk && !bulk.queryOnly) || draft),
            analysis: !bulk && !draft ? (api.analysis ?? null) : null,
            charts: !bulk && !draft && api.charts?.length ? api.charts : undefined,
          })
          // Taslak onayı beklenirken öneri chip'i gösterme (onay/seçenek butonlarıyla çakışır)
          if (!draft && !bulk && api.suggestions?.length) {
            setSuggestions(api.suggestions.slice(0, 3))
          }
          if (ttsModeRef.current !== 'off') {
            const { speakBossAnswer } = await import('@/lib/boss-speak')
            speakBossAnswer(
              answer,
              ttsModeRef.current === 'free' ? 'device' : 'cloud',
              { messageId: id },
            )
          }
          return
        }

        appendAssistant(
          api.error?.trim()
            ? api.error
            : 'Yanıt alınamadı. Bağlantıyı kontrol edip tekrar dene.',
        )
      } catch {
        appendAssistant('AI isteği başarısız oldu. Biraz sonra tekrar dene.')
      } finally {
        setThinking(false)
      }
    },
    [
      thinking,
      pendingDraft,
      pendingBulk,
      confirming,
      canUndoBulk,
      appendAssistant,
      handleConfirmProduct,
      handleConfirmBulk,
      handleUndoBulk,
    ],
  )

  useEffect(() => {
    return () => {
      void import('@/lib/boss-speak').then(({ stopBossSpeech }) => stopBossSpeech())
    }
  }, [])

  useEffect(() => {
    let offTranscript: (() => void) | undefined
    let offSession: (() => void) | undefined
    void import('@/lib/boss-bridge').then(({ onNativeTranscript, onNativeSession }) => {
      offTranscript = onNativeTranscript((t) => {
        if (t.trim()) void handleSend(t.trim())
      })
      offSession = onNativeSession(() => {})
    })
    return () => {
      offTranscript?.()
      offSession?.()
    }
  }, [handleSend])

  const ttsVoice: 'device' | 'cloud' =
    ttsMode === 'premium' || (ttsMode === 'off' && preferredVoice === 'premium')
      ? 'cloud'
      : 'device'

  const empty = messages.length === 1 && !thinking
  // Karşılama balonu boş ekranda büyük karşılama olarak gösterilir.
  const shown = messages.filter((m) => m.id !== WELCOME.id)

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <BossMPageHeader
        title="Asistan"
        trailing={
          <>
            <BossAiTokenChip />
            {shown.length > 0 ? (
              <button
                type="button"
                onClick={() => setClearOpen(true)}
                disabled={thinking || confirming}
                aria-label="Sohbeti temizle"
                className="flex h-11 w-11 items-center justify-center rounded-full bg-card text-ink-soft shadow-[var(--boss-shadow-card)] active:bg-surface-2 disabled:opacity-40"
              >
                <Trash2 size={18} strokeWidth={2} />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void toggleTts()}
              aria-label={ttsMode !== 'off' ? 'Sesli okumayı kapat' : 'Sesli okumayı aç'}
              aria-pressed={ttsMode !== 'off'}
              title={
                ttsMode === 'off'
                  ? 'Ses kapalı'
                  : ttsMode === 'free'
                    ? 'Cihaz sesi açık'
                    : 'Doğal ses açık'
              }
              className={cn(
                'flex h-11 w-11 items-center justify-center rounded-full shadow-[var(--boss-shadow-card)] transition-colors',
                ttsMode !== 'off' ? 'bg-primary text-primary-foreground' : 'bg-card text-ink-soft active:bg-surface-2',
              )}
            >
              {ttsMode !== 'off' ? <Volume2 size={19} strokeWidth={2} /> : <VolumeX size={19} strokeWidth={2} />}
            </button>
          </>
        }
      />

      <div className="flex flex-1 flex-col gap-4 pb-3 pt-1">
        {empty ? (
          <>
            <div className="flex items-start gap-3 px-5 pt-1">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Sparkles size={21} strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <p className="text-[1.05rem] font-semibold leading-snug text-foreground">Ne öğrenmek istersiniz?</p>
                <p className="mt-0.5 text-[0.84rem] leading-relaxed text-muted-foreground">
                  Satış, gider, stok, kurye ve cari hesaplar hakkında yazarak ya da mikrofona basıp konuşarak
                  sorabilirsiniz.
                </p>
              </div>
            </div>

            <BossMaiDailySummaryCard />

            <div>
              <SectionTitle>Hemen sorun</SectionTitle>
              <div className="grid grid-cols-2 gap-2.5 px-4">
                {STARTERS.map(({ text, icon: Icon }) => (
                  <Card key={text} onClick={() => void handleSend(text)} className="flex min-h-[6.2rem] flex-col gap-2.5 p-3.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-[0.7rem] bg-primary/10 text-primary">
                      <Icon size={18} strokeWidth={2} />
                    </span>
                    <span className="text-[0.88rem] font-medium leading-snug text-foreground">{text}</span>
                  </Card>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-4 px-4 pt-1">
            {shown.map((msg) => (
              <BossMaiChatBubble key={msg.id} message={msg} ttsVoice={ttsVoice} />
            ))}

            {!thinking && suggestions.length > 0 && (
              <div className="flex flex-col items-start gap-2">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void handleSend(s)}
                    className="boss-press rounded-full bg-primary/10 px-4 py-2 text-left text-[0.84rem] font-medium text-primary active:bg-primary/20"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            {thinking && (
              <div className="flex w-fit items-center gap-2.5 rounded-[1.25rem] rounded-bl-md bg-card px-4 py-3" role="status">
                <span className="flex items-center gap-1" aria-hidden>
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary/70 [animation-delay:0ms]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary/70 [animation-delay:150ms]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary/70 [animation-delay:300ms]" />
                </span>
                <span className="text-[0.84rem] font-medium text-muted-foreground">Hesaplanıyor…</span>
              </div>
            )}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      <BossMaiComposer
        onSend={(t) => void handleSend(t)}
        disabled={thinking}
        favorites={favorites}
        onOpenCommands={() => setCommandsOpen(true)}
        onRemoveFavorite={removeFavorite}
        bottomOffset={keyboardOpen && keyboardInset > 0 ? keyboardInset : 0}
      />

      <BossMaiCommandSheet
        open={commandsOpen}
        onClose={() => setCommandsOpen(false)}
        isFavorite={isFavorite}
        onToggleFavorite={toggleFavorite}
        onSelect={(cmd: BossAiCommand) => {
          setCommandsOpen(false)
          void handleSend(cmd.prompt)
        }}
      />

      <BossMBottomSheet
        open={clearOpen}
        title="Sohbeti temizle"
        subtitle="Bu cihazdaki sohbet geçmişi silinir. Geri alınamaz."
        onClose={() => setClearOpen(false)}
        compact
        footer={
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => setClearOpen(false)}
              className="boss-press h-12 flex-1 rounded-[0.9rem] bg-surface-2 text-[0.92rem] font-semibold text-foreground"
            >
              Vazgeç
            </button>
            <button
              type="button"
              onClick={() => {
                clearBossAiHistory(false, historyScopeRef.current ?? bossAiHistoryScope())
                resetChat()
                setClearOpen(false)
              }}
              className="boss-press h-12 flex-1 rounded-[0.9rem] bg-danger text-[0.92rem] font-semibold text-danger-foreground"
            >
              Temizle
            </button>
          </div>
        }
      >
        <p className="pb-2 text-[0.86rem] leading-relaxed text-muted-foreground">
          Sohbet yalnız bu telefonda saklanır; işletme değiştirince ya da çıkış yapınca kendiliğinden silinir.
        </p>
      </BossMBottomSheet>

      <BossMBottomSheet
        open={voiceSheetOpen}
        title="Sesli okuma"
        subtitle="Yanıtlar hangi sesle okunsun?"
        onClose={() => setVoiceSheetOpen(false)}
        compact
      >
        <div className="flex flex-col gap-2.5 pb-2">
          <VoiceOption
            icon={Volume2}
            title="Cihaz sesi"
            detail="Telefonun kendi sesiyle okur."
            selected={preferredVoice === 'free'}
            onClick={() => void chooseVoice('free')}
          />
          <VoiceOption
            icon={Sparkles}
            title="Doğal ses"
            detail={
              iosNative ? 'Daha doğal bir sesle okur.' : 'Daha doğal bir sesle okur; token bakiyesinden kullanır.'
            }
            selected={preferredVoice === 'premium'}
            disabled={voiceSheetBusy}
            onClick={() => void chooseVoice('premium')}
          />
          {voiceSheetNote ? (
            <p className="rounded-xl bg-warning/10 px-3.5 py-2.5 text-[0.8rem] text-warning" role="status">
              {voiceSheetNote}
            </p>
          ) : null}
        </div>
      </BossMBottomSheet>
    </div>
  )
}

function VoiceOption({
  icon: Icon,
  title,
  detail,
  selected,
  disabled,
  onClick,
}: {
  icon: LucideIcon
  title: string
  detail: string
  selected: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        'boss-press flex w-full items-center gap-3 rounded-2xl border-2 bg-card px-3.5 py-3 text-left',
        selected ? 'border-primary' : 'border-transparent',
        disabled && 'opacity-60',
      )}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[0.8rem] bg-primary/10 text-primary">
        <Icon size={19} strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[0.95rem] font-semibold text-foreground">{title}</span>
        <span className="mt-0.5 block text-[0.78rem] leading-snug text-muted-foreground">{detail}</span>
      </span>
      {selected ? <Check size={19} className="shrink-0 text-primary" strokeWidth={2.4} /> : null}
    </button>
  )
}
