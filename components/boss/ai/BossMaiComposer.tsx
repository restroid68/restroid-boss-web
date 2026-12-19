'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUp, LayoutList, Mic, Square, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  hasNativeBossBridge,
  onNativeMic,
  onNativeTranscript,
  postToNative,
} from '@/lib/boss-bridge'
import { bossHaptic } from '@/lib/boss-haptic'
import type { BossAiCommand } from '@/lib/boss-ai-commands'

interface BossMaiComposerProps {
  onSend: (text: string) => void
  disabled?: boolean
  favorites?: BossAiCommand[]
  onOpenCommands?: () => void
  onRemoveFavorite?: (id: string) => void
  /** Klavye açıkken çubuğun alttan yükseltileceği piksel. */
  bottomOffset?: number
}

/** Tarayıcı önizlemesi için Web Speech API (WebView'de native köprü kullanılır). */
type WebRecognition = {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onerror: ((e: { error?: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

function createWebRecognition(): WebRecognition | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: new () => WebRecognition
    webkitSpeechRecognition?: new () => WebRecognition
  }
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
  return Ctor ? new Ctor() : null
}

/** Eski uygulama sürümü mikrofon durumu göndermez — gösterge bu süre sonunda kendiliğinden kapanır. */
const LEGACY_LISTEN_TIMEOUT_MS = 12_000

export function BossMaiComposer({
  onSend,
  disabled,
  favorites = [],
  onOpenCommands,
  onRemoveFavorite,
  bottomOffset,
}: BossMaiComposerProps) {
  const [value, setValue] = useState('')
  const [listening, setListening] = useState(false)
  const [partial, setPartial] = useState('')
  const [micError, setMicError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const [barHeight, setBarHeight] = useState(132)
  const webRecRef = useRef<WebRecognition | null>(null)
  const legacyTimerRef = useRef<number | null>(null)
  const errorTimerRef = useRef<number | null>(null)
  const onSendRef = useRef(onSend)
  onSendRef.current = onSend

  const clearLegacyTimer = useCallback(() => {
    if (legacyTimerRef.current != null) {
      window.clearTimeout(legacyTimerRef.current)
      legacyTimerRef.current = null
    }
  }, [])

  const stopListeningUi = useCallback(() => {
    clearLegacyTimer()
    setListening(false)
    setPartial('')
  }, [clearLegacyTimer])

  const showMicError = useCallback((message: string) => {
    setMicError(message)
    if (errorTimerRef.current != null) window.clearTimeout(errorTimerRef.current)
    errorTimerRef.current = window.setTimeout(() => setMicError(null), 6000)
  }, [])

  useEffect(() => {
    const offMic = onNativeMic((ev) => {
      clearLegacyTimer()
      if (ev.state === 'listening') {
        setMicError(null)
        setListening(true)
      } else if (ev.state === 'partial') {
        setListening(true)
        setPartial(ev.text ?? '')
      } else if (ev.state === 'error') {
        stopListeningUi()
        showMicError(ev.message || 'Mikrofon kullanılamadı.')
      } else {
        stopListeningUi()
      }
    })
    // Metin geldi → sayfa gönderir; burada yalnızca göstergeyi kapat.
    const offTranscript = onNativeTranscript(() => stopListeningUi())
    return () => {
      offMic()
      offTranscript()
      clearLegacyTimer()
      if (errorTimerRef.current != null) window.clearTimeout(errorTimerRef.current)
      try {
        webRecRef.current?.stop()
      } catch {
        /* zaten durmuş */
      }
    }
  }, [clearLegacyTimer, showMicError, stopListeningUi])

  function startWebRecognition() {
    const rec = createWebRecognition()
    if (!rec) {
      showMicError('Bu tarayıcıda sesli giriş desteklenmiyor.')
      return
    }
    webRecRef.current = rec
    rec.lang = 'tr-TR'
    rec.interimResults = true
    rec.continuous = false
    let finalText = ''
    rec.onresult = (e) => {
      let interim = ''
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) finalText += r[0].transcript
        else interim += r[0].transcript
      }
      setPartial((finalText + interim).trim())
    }
    rec.onerror = (e) => {
      stopListeningUi()
      showMicError(
        e.error === 'not-allowed' || e.error === 'service-not-allowed'
          ? 'Mikrofon izni verilmedi.'
          : e.error === 'no-speech'
            ? 'Ses algılanmadı. Tekrar deneyin.'
            : 'Sesli giriş başlatılamadı.',
      )
    }
    rec.onend = () => {
      webRecRef.current = null
      stopListeningUi()
      const text = finalText.trim()
      if (text) onSendRef.current(text)
    }
    try {
      rec.start()
      setListening(true)
    } catch {
      showMicError('Sesli giriş başlatılamadı.')
    }
  }

  function toggleMic() {
    if (disabled) return
    bossHaptic('medium')
    setMicError(null)
    if (listening) {
      if (hasNativeBossBridge()) postToNative({ type: 'stopMic' })
      else {
        try {
          webRecRef.current?.stop()
        } catch {
          /* zaten durmuş */
        }
      }
      // Native son metni «transcript» ile yollar; gösterge o an kapanır. Yollamazsa kısa sürede kapat.
      clearLegacyTimer()
      legacyTimerRef.current = window.setTimeout(stopListeningUi, 1500)
      return
    }
    textareaRef.current?.blur()
    if (hasNativeBossBridge()) {
      setListening(true)
      setPartial('')
      postToNative({ type: 'openMic' })
      clearLegacyTimer()
      legacyTimerRef.current = window.setTimeout(stopListeningUi, LEGACY_LISTEN_TIMEOUT_MS)
      return
    }
    startWebRecognition()
  }

  function handleSend() {
    const trimmed = value.trim()
    if (!trimmed || disabled) return
    onSend(trimmed)
    setValue('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      handleSend()
    }
  }

  function handleChip(cmd: BossAiCommand) {
    if (disabled) return
    onSend(cmd.prompt)
  }

  function handleInput(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setValue(e.target.value)
    const el = e.target
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 120) + 'px'
  }

  const canSend = value.trim().length > 0 && !disabled
  const hasText = value.trim().length > 0

  // Çubuk ekrana sabit; içerik altında kalmasın diye aynı yükseklikte boşluk bırakılır.
  useEffect(() => {
    const el = barRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setBarHeight(el.offsetHeight))
    ro.observe(el)
    setBarHeight(el.offsetHeight)
    return () => ro.disconnect()
  }, [])

  return (
    <>
      <div aria-hidden className="shrink-0" style={{ height: barHeight }} />
      <div
        ref={barRef}
        className="boss-fixed-action-bar border-t border-border/70 bg-background/95 pb-2 backdrop-blur-xl"
        style={bottomOffset && bottomOffset > 0 ? { bottom: bottomOffset } : undefined}
      >
        {/* Hazır sorular + sık kullanılanlar */}
        <div className="flex items-center gap-2 overflow-x-auto px-4 pb-2 pt-2.5">
          <button
            type="button"
            onClick={onOpenCommands}
            disabled={disabled || !onOpenCommands}
            className={cn(
              'inline-flex h-9 !min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-primary/10 px-3.5 text-[0.8rem] font-semibold text-primary transition-colors active:bg-primary/20',
              (disabled || !onOpenCommands) && 'opacity-40',
            )}
          >
            <LayoutList size={15} />
            Hazır sorular
          </button>

          {favorites.map((cmd) => (
            <div
              key={cmd.id}
              className={cn(
                'inline-flex h-9 shrink-0 items-center overflow-hidden rounded-full bg-card shadow-[var(--boss-shadow-card)]',
                disabled && 'opacity-40',
              )}
            >
              <button
                type="button"
                onClick={() => handleChip(cmd)}
                disabled={disabled}
                className="h-full !min-h-0 !min-w-0 whitespace-nowrap pl-3.5 pr-2 text-[0.8rem] font-medium text-ink-soft active:bg-surface-2"
              >
                {cmd.label}
              </button>
              {onRemoveFavorite ? (
                <button
                  type="button"
                  aria-label={`${cmd.label} sık kullanılanlardan çıkar`}
                  disabled={disabled}
                  onClick={() => onRemoveFavorite(cmd.id)}
                  className="h-full !min-h-0 !min-w-0 pl-1 pr-2.5 text-muted-foreground active:bg-surface-2"
                >
                  <X size={13} />
                </button>
              ) : null}
            </div>
          ))}
        </div>

        <div className="flex items-end gap-2.5 px-4 pb-1">
          <div
            className={cn(
              'flex min-h-[3.4rem] flex-1 items-center rounded-[1.7rem] border bg-card px-4 py-1.5 shadow-[var(--boss-shadow-card)] transition-colors',
              listening ? 'border-danger/50 bg-danger/5' : 'border-border focus-within:border-primary',
            )}
          >
            {listening ? (
              <div className="flex min-h-10 flex-1 items-center gap-2.5 py-1" role="status" aria-live="polite">
                <span className="flex h-4 items-center gap-[3px]" aria-hidden>
                  {[0, 1, 2, 3].map((i) => (
                    <span
                      key={i}
                      className="w-[3px] animate-pulse rounded-full bg-danger"
                      style={{ height: `${[10, 16, 12, 7][i]}px`, animationDelay: `${i * 140}ms` }}
                    />
                  ))}
                </span>
                <span
                  className={cn(
                    'min-w-0 flex-1 text-[0.95rem] leading-snug',
                    partial ? 'text-foreground' : 'text-muted-foreground',
                  )}
                >
                  {partial || 'Dinliyorum… sorunuzu söyleyin'}
                </span>
              </div>
            ) : (
              <textarea
                ref={textareaRef}
                value={value}
                onChange={handleInput}
                onKeyDown={handleKeyDown}
                placeholder="Bir şey sorun…"
                aria-label="Asistana soru yazın"
                rows={1}
                disabled={disabled}
                enterKeyHint="send"
                className={cn(
                  'min-h-10 w-full flex-1 resize-none bg-transparent py-2 text-[0.95rem] leading-snug text-foreground outline-none',
                  'placeholder:text-muted-foreground select-text [-webkit-user-select:text]',
                  disabled && 'opacity-50',
                )}
              />
            )}
          </div>

          {/* Tek büyük düğme: yazı varsa gönder, yoksa mikrofon; dinlerken durdur. */}
          {hasText && !listening ? (
            <button
              type="button"
              onClick={handleSend}
              disabled={!canSend}
              aria-label="Gönder"
              className="flex h-[3.4rem] w-[3.4rem] shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[var(--boss-shadow-float)] transition-opacity active:opacity-80 disabled:opacity-40"
            >
              <ArrowUp size={24} strokeWidth={2.4} />
            </button>
          ) : (
            <button
              type="button"
              aria-label={listening ? 'Dinlemeyi durdur' : 'Sesli sor'}
              aria-pressed={listening}
              disabled={disabled}
              onClick={toggleMic}
              className={cn(
                'relative flex h-[3.4rem] w-[3.4rem] shrink-0 items-center justify-center rounded-full shadow-[var(--boss-shadow-float)] transition-colors disabled:opacity-40',
                listening ? 'bg-danger text-danger-foreground' : 'bg-primary text-primary-foreground active:opacity-80',
              )}
            >
              {listening ? (
                <>
                  <span className="absolute inset-0 animate-ping rounded-full bg-danger/40" aria-hidden />
                  <Square size={17} fill="currentColor" className="relative" />
                </>
              ) : (
                <Mic size={24} strokeWidth={2.1} />
              )}
            </button>
          )}
        </div>

        {micError ? (
          <p className="px-5 pt-1.5 text-xs font-medium text-danger" role="alert">
            {micError}
          </p>
        ) : null}
      </div>
    </>
  )
}
