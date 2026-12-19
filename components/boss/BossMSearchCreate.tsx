'use client'

import { useMemo, useRef, useState } from 'react'
import { Check, Plus, Search } from 'lucide-react'
import { cn } from '@/lib/utils'

export type BossSearchItem = { id: string; label: string }

type Props = {
  label?: string
  items: BossSearchItem[]
  valueId: string
  valueLabel?: string
  placeholder: string
  disabled?: boolean
  onSelect: (item: BossSearchItem) => void
  /** Listede yoksa «Yeni ekle» — id dönmezse geçici `new:` id kullanılır */
  onCreate?: (name: string) => BossSearchItem | null | Promise<BossSearchItem | null>
  createLabel?: string
  emptyHint?: string
  className?: string
}

function norm(s: string) {
  return s.trim().toLocaleLowerCase('tr-TR')
}

/** Panel LocalSearchCreateCombobox mobil karşılığı — input + liste + Yeni Ekle. */
export function BossMSearchCreate({
  label,
  items,
  valueId,
  valueLabel,
  placeholder,
  disabled,
  onSelect,
  onCreate,
  createLabel = 'Yeni ekle',
  emptyHint = 'Kayıt bulunamadı',
  className,
}: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  const selectedLabel =
    valueLabel || items.find((i) => i.id === valueId)?.label || ''

  const filtered = useMemo(() => {
    const q = norm(query)
    if (!q) return items
    return items.filter((i) => norm(i.label).includes(q))
  }, [items, query])

  const exact = useMemo(
    () => items.find((i) => norm(i.label) === norm(query)),
    [items, query],
  )
  const canCreate = Boolean(onCreate && query.trim() && !exact)

  async function handleCreate() {
    if (!onCreate || !query.trim() || creating) return
    setCreating(true)
    try {
      const created = await onCreate(query.trim())
      if (created) {
        onSelect(created)
        setQuery('')
        setOpen(false)
      }
    } finally {
      setCreating(false)
    }
  }

  return (
    <div ref={wrapRef} className={cn('relative', className)}>
      {label ? (
        <label className="boss-eyebrow mb-1.5 block px-1">
          {label}
        </label>
      ) : null}
      <div
        className={cn(
          'flex h-12 items-center gap-2.5 rounded-[0.85rem] bg-surface-2 px-3.5 transition-shadow',
          open && 'ring-2 ring-primary/35',
          disabled && 'opacity-50',
        )}
      >
        <Search size={17} className="shrink-0 text-muted-foreground" />
        <input
          type="text"
          disabled={disabled}
          value={open ? query : selectedLabel}
          placeholder={placeholder}
          onFocus={() => {
            setOpen(true)
            setQuery('')
          }}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
          }}
          onBlur={() => {
            // Liste tıklaması için kısa gecikme
            window.setTimeout(() => setOpen(false), 160)
          }}
          className="min-w-0 flex-1 bg-transparent text-[0.92rem] text-foreground outline-none placeholder:text-muted-foreground"
        />
        {selectedLabel && !open ? (
          <Check size={17} className="shrink-0 text-primary" />
        ) : null}
      </div>

      {open && !disabled ? (
        <div className="absolute left-0 right-0 z-40 mt-1.5 max-h-56 overflow-y-auto rounded-2xl bg-popover shadow-[var(--boss-shadow-float)] [&>*+*]:border-t [&>*+*]:border-border/70">
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onSelect(item)
                setQuery('')
                setOpen(false)
              }}
              className={cn(
                'flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-[0.92rem] transition-colors',
                item.id === valueId
                  ? 'bg-primary/10 font-semibold text-primary'
                  : 'text-foreground active:bg-surface-2',
              )}
            >
              <span className="truncate">{item.label}</span>
              {item.id === valueId ? <Check size={17} className="shrink-0" /> : null}
            </button>
          ))}

          {canCreate ? (
            <button
              type="button"
              disabled={creating}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void handleCreate()}
              className="flex w-full items-center gap-2 px-4 py-3 text-left text-[0.92rem] font-semibold text-primary active:bg-primary/10"
            >
              <Plus size={18} />
              {creating ? 'Ekleniyor…' : `${createLabel}: ${query.trim()}`}
            </button>
          ) : null}

          {!filtered.length && !canCreate ? (
            <p className="px-4 py-3 text-[0.86rem] text-muted-foreground">{emptyHint}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
