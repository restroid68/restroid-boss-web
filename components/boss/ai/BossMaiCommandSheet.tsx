'use client'

import { useMemo, useState } from 'react'
import { Search, Star, X } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { ChipRow, IconButton } from '@/components/boss/ui'
import {
  BOSS_AI_COMMAND_CATEGORIES,
  type BossAiCommand,
  type BossAiCommandCategoryId,
} from '@/lib/boss-ai-commands'
import { cn } from '@/lib/utils'

type Props = {
  open: boolean
  onClose: () => void
  onSelect: (command: BossAiCommand) => void
  isFavorite: (id: string) => boolean
  onToggleFavorite: (id: string) => void
}

export function BossMaiCommandSheet({
  open,
  onClose,
  onSelect,
  isFavorite,
  onToggleFavorite,
}: Props) {
  const [query, setQuery] = useState('')
  const [activeCat, setActiveCat] = useState<BossAiCommandCategoryId | 'all'>('all')

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('tr')
    return BOSS_AI_COMMAND_CATEGORIES.map((cat) => {
      const commands = cat.commands.filter((c) => {
        if (activeCat !== 'all' && cat.id !== activeCat) return false
        if (!q) return true
        const hay = `${c.label} ${c.prompt} ${c.hint ?? ''} ${cat.title}`.toLocaleLowerCase('tr')
        return hay.includes(q)
      })
      return { ...cat, commands }
    }).filter((c) => c.commands.length > 0)
  }, [query, activeCat])

  if (!open) return null

  const chips: Array<{ id: BossAiCommandCategoryId | 'all'; label: string }> = [
    { id: 'all', label: 'Tümü' },
    ...BOSS_AI_COMMAND_CATEGORIES.map((c) => ({ id: c.id, label: c.title })),
  ]

  return (
    <div className="boss-over-native-nav boss-fade-enter flex flex-col bg-background">
      <BossMPageHeader
        title="Hazır sorular"
        showBack={false}
        syncNativeChrome={false}
        trailing={<IconButton icon={X} label="Kapat" onClick={onClose} />}
      />

      <div className="flex flex-col gap-3 pb-3 pt-1">
        <label className="mx-4 flex h-12 items-center gap-2.5 rounded-[0.9rem] bg-surface-2 px-3.5">
          <Search size={18} className="shrink-0 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Soru ara…"
            aria-label="Soru ara"
            className="w-full bg-transparent text-[0.95rem] text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>
        <ChipRow options={chips} value={activeCat} onChange={setActiveCat} />
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto overscroll-none px-4 pb-8 pt-1">
        <p className="px-1 text-[0.78rem] leading-relaxed text-muted-foreground">
          Bir soruya dokununca hemen sorulur. Yıldıza basarak sık kullandıklarınızı yazı alanının üstüne sabitleyin.
        </p>

        {filtered.length === 0 ? (
          <p className="py-10 text-center text-[0.9rem] text-muted-foreground">Aradığınız soru bulunamadı.</p>
        ) : (
          filtered.map((cat) => (
            <section key={cat.id}>
              <h2 className="boss-eyebrow px-1 pb-1.5">{cat.title}</h2>
              <ul className="overflow-hidden rounded-2xl bg-card [&>*+*]:border-t [&>*+*]:border-border/70">
                {cat.commands.map((cmd) => {
                  const fav = isFavorite(cmd.id)
                  return (
                    <li key={cmd.id} className="flex items-stretch">
                      <button
                        type="button"
                        onClick={() => onSelect(cmd)}
                        className="min-w-0 flex-1 px-4 py-3 text-left active:bg-surface-2"
                      >
                        <p className="text-[0.92rem] font-medium text-foreground">{cmd.label}</p>
                        <p className="mt-0.5 line-clamp-2 text-[0.76rem] text-muted-foreground">
                          {cmd.hint ? cmd.hint : cmd.prompt}
                        </p>
                      </button>
                      <button
                        type="button"
                        aria-label={fav ? 'Sık kullanılanlardan çıkar' : 'Sık kullanılanlara ekle'}
                        aria-pressed={fav}
                        onClick={() => onToggleFavorite(cmd.id)}
                        className={cn(
                          'flex w-12 shrink-0 items-center justify-center active:bg-surface-2',
                          fav ? 'text-warning' : 'text-muted-foreground/60',
                        )}
                      >
                        <Star size={19} fill={fav ? 'currentColor' : 'none'} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  )
}
