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
}: BossMaiComposerProps) {
  const [value, setValue] = useState('')
  const [listening, setListening] = useState(false)
  const [partial, setPartial] = useState('')
  const [micError, setMicError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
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

  return (
    <div className="shrink-0 border-t border-white/10 bg-[#0B0D15]/95 pb-2 backdrop-blur-md">
      {/* Sık kullanılanlar + komut listesi */}
      <div className="flex items-center gap-2 overflow-x-auto px-4 pt-2.5 pb-2">
        <button
          type="button"
          onClick={onOpenCommands}
          disabled={disabled || !onOpenCommands}
          className={cn(
            'inline-flex h-9 !min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-semibold transition-colors',
            'border-primary/40 bg-primary/15 text-primary active:bg-primary/25',
            (disabled || !onOpenCommands) && 'opacity-40',
          )}
        >
          <LayoutList size={14} />
          Hazır sorular
        </button>

        {favorites.map((cmd) => (
          <div
            key={cmd.id}
            className={cn(
              'inline-flex h-9 shrink-0 items-center overflow-hidden rounded-full border border-border bg-surface-2',
              disabled && 'opacity-40',
            )}
          >
            <button
              type="button"
              onClick={() => handleChip(cmd)}
              disabled={disabled}
              className="h-full !min-h-0 !min-w-0 whitespace-nowrap px-3 text-xs font-medium text-foreground/85 active:bg-surface-3"
            >
              {cmd.label}
            </button>
            {onRemoveFavorite ? (
              <button
                type="button"
                aria-label={`${cmd.label} sık kullanılanlardan çıkar`}
                disabled={disabled}
                onClick={() => onRemoveFavorite(cmd.id)}
                className="h-full !min-h-0 !min-w-0 border-l border-border px-2 text-muted-foreground active:bg-surface-3"
              >
                <X size={12} />
              </button>
            ) : null}
          </div>
        ))}
      </div>

      <div className="flex items-end gap-2 px-4 pb-1">
        <div
          className={cn(
            'flex min-h-[52px] flex-1 items-end gap-1 rounded-[26px] border pl-4 pr-1.5 py-1.5 transition-colors',
            listening
              ? 'border-danger/70 bg-danger/10'
              : 'border-white/20 bg-white/[0.08] focus-within:border-primary focus-within:bg-white/[0.11]',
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
                  'min-w-0 flex-1 text-[15px] leading-snug',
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
              placeholder="Restroid AI’a sorun…"
              aria-label="Restroid AI’a soru yazın"
              rows={1}
              disabled={disabled}
              enterKeyHint="send"
              className={cn(
                'min-h-10 w-full flex-1 resize-none bg-transparent py-2 text-[15px] leading-snug text-foreground outline-none',
                'placeholder:text-muted-foreground select-text [-webkit-user-select:text]',
                disabled && 'opacity-50',
              )}
            />
          )}

          <button
            type="button"
            aria-label={listening ? 'Dinlemeyi durdur' : 'Sesli sor'}
            aria-pressed={listening}
            disabled={disabled}
            onClick={toggleMic}
            className={cn(
              'relative flex h-10 w-10 !min-h-10 !min-w-10 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-40',
              listening ? 'bg-danger text-white' : 'bg-white/10 text-foreground active:bg-white/20',
            )}
          >
            {listening ? (
              <>
                <span className="absolute inset-0 animate-ping rounded-full bg-danger/50" aria-hidden />
                <Square size={14} fill="currentColor" className="relative" />
              </>
            ) : (
              <Mic size={19} />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={handleSend}
          disabled={!canSend}
          aria-label="Gönder"
          className={cn(
            'flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full transition-colors',
            canSend
              ? 'bg-primary text-primary-foreground active:opacity-80'
              : 'border border-white/10 bg-white/[0.05] text-muted-foreground/50',
          )}
        >
          <ArrowUp size={22} strokeWidth={2.4} />
        </button>
      </div>

      {micError ? (
        <p className="px-5 pt-1.5 text-xs font-medium text-danger" role="alert">
          {micError}
        </p>
      ) : null}
    </div>
  )
}
