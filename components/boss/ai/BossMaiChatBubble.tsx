'use client'

import { useEffect, useState } from 'react'
import { Copy, Pause, Play, Share2, Square } from 'lucide-react'
import { BossMShareNotice, useBossShareNotice } from '@/components/boss/rapor/BossMShareButton'
import { copyBossText, shareBossText } from '@/lib/boss-share'
import { cn } from '@/lib/utils'
import {
  pauseBossSpeech,
  resumeBossSpeech,
  speakBossAnswer,
  stopBossSpeech,
  subscribeBossSpeech,
  type BossSpeechState,
} from '@/lib/boss-speak'

export type BubbleRole = 'user' | 'assistant'

export interface ChatMessage {
  id: string
  role: BubbleRole
  text: string
  time: string
  /** Optional structured data card rendered beneath assistant text */
  card?: React.ReactNode
}

interface BossMaiChatBubbleProps {
  message: ChatMessage
  ttsVoice?: 'device' | 'cloud'
}

function SpeechControls({
  messageId,
  text,
  voice,
}: {
  messageId: string
  text: string
  voice: 'device' | 'cloud'
}) {
  const [speech, setSpeech] = useState<BossSpeechState>({ status: 'idle', messageId: null })

  useEffect(() => subscribeBossSpeech(setSpeech), [])

  const mine = speech.messageId === messageId
  const playing = mine && (speech.status === 'playing' || speech.status === 'loading')
  const paused = mine && speech.status === 'paused'
  const playActive = playing || paused

  const btn =
    'flex h-9 w-9 !min-h-9 !min-w-9 items-center justify-center rounded-full transition-colors disabled:opacity-35'
  const idle = 'bg-surface-2 text-ink-soft active:bg-surface-3'
  const on = 'bg-primary/10 text-primary'

  return (
    <div className="mt-1.5 flex items-center gap-1.5">
      <button
        type="button"
        aria-label="Seslendirmeyi başlat"
        onClick={() => {
          if (paused) {
            resumeBossSpeech()
            return
          }
          speakBossAnswer(text, voice, { messageId })
        }}
        className={cn(btn, playActive ? on : idle)}
      >
        <Play size={14} strokeWidth={2} fill="currentColor" />
      </button>
      <button
        type="button"
        aria-label="Seslendirmeyi beklet"
        disabled={!playing}
        onClick={() => pauseBossSpeech()}
        className={cn(btn, paused ? on : idle)}
      >
        <Pause size={14} strokeWidth={2} />
      </button>
      <button
        type="button"
        aria-label="Seslendirmeyi durdur"
        disabled={!playing && !paused}
        onClick={() => stopBossSpeech()}
        className={cn(btn, idle)}
      >
        <Square size={12} strokeWidth={2} fill="currentColor" />
      </button>
    </div>
  )
}

/** Yanıtı panoya kopyala / paylaş. */
function MessageActions({ text }: { text: string }) {
  const { notice, show } = useBossShareNotice()
  const btn =
    'flex h-9 w-9 !min-h-9 !min-w-9 items-center justify-center rounded-full bg-surface-2 text-ink-soft transition-colors active:bg-surface-3'
  return (
    <div className="mt-1.5 flex items-center gap-1.5">
      <button
        type="button"
        aria-label="Yanıtı kopyala"
        onClick={() => void copyBossText(text).then(show)}
        className={btn}
      >
        <Copy size={14} strokeWidth={2} />
      </button>
      <button
        type="button"
        aria-label="Yanıtı paylaş"
        onClick={() => void shareBossText('Restroid Asistan', text).then(show)}
        className={btn}
      >
        <Share2 size={14} strokeWidth={2} />
      </button>
      <BossMShareNotice notice={notice} />
    </div>
  )
}

export function BossMaiChatBubble({ message, ttsVoice = 'device' }: BossMaiChatBubbleProps) {
  const isUser = message.role === 'user'

  return (
    <div className={cn('flex w-full', isUser ? 'justify-end' : 'justify-start')}>
      <div className={cn('flex min-w-0 flex-col', isUser ? 'max-w-[82%] items-end' : 'max-w-[92%] items-start')}>
        <div
          className={cn(
            'whitespace-pre-wrap rounded-[1.25rem] px-4 py-2.5 text-[0.95rem] leading-relaxed select-text [-webkit-user-select:text]',
            isUser
              ? 'rounded-br-md bg-primary text-primary-foreground'
              : 'rounded-bl-md bg-card text-foreground',
          )}
        >
          {message.text}
        </div>

        {!isUser && message.card && <div className="mt-2 w-full">{message.card}</div>}

        <div className={cn('flex flex-wrap items-center gap-x-2.5', isUser && 'flex-row-reverse')}>
          {!isUser && message.text.trim() ? (
            <>
              <SpeechControls messageId={message.id} text={message.text} voice={ttsVoice} />
              <MessageActions text={message.text} />
            </>
          ) : null}
          <span className="mt-1.5 px-1 text-[0.68rem] text-muted-foreground">{message.time}</span>
        </div>
      </div>
    </div>
  )
}
