'use client'

import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Check, ListChecks, Plus, X } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { SearchField } from '@/components/boss/rapor/BossMReportParts'
import { ListGroup, ListRow } from '@/components/boss/ui'
import { bossHaptic } from '@/lib/boss-haptic'
import { moveId, toggleId, type BossPreferenceGroupOption } from '@/lib/boss-product-editor'
import { foldSearch } from '@/lib/boss-reports'
import { cn } from '@/lib/utils'

/** Grubun kuralı, satışta ne olacağını anlatan kısa cümleyle. */
function ruleOf(g: BossPreferenceGroupOption): string {
  const { min, max } = g
  const base =
    g.type === 'removable'
      ? max ? `En çok ${max} malzeme çıkarılır` : 'İstenmeyen malzeme çıkarılır'
      : g.type === 'single'
        ? 'Bir tane seçilir'
        : min && max
          ? min === max ? `${min} tane seçilir` : `${min}–${max} tane seçilir`
          : max
            ? `En çok ${max} tane seçilir`
            : min
              ? `En az ${min} tane seçilir`
              : 'Birden çok seçilebilir'
  return g.required ? `${base} · zorunlu` : base
}

function GroupText({ group }: { group: BossPreferenceGroupOption }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[0.92rem] font-medium leading-snug text-foreground">{group.name}</span>
      <span className="mt-0.5 block truncate text-[0.78rem] leading-snug text-ink-soft">
        {group.options.length ? group.options.join(', ') : 'Seçenek eklenmemiş'}
      </span>
      <span className="mt-0.5 block truncate text-[0.72rem] leading-snug text-muted-foreground">{ruleOf(group)}</span>
    </span>
  )
}

const ICON_BTN =
  'flex h-10 !min-h-10 w-10 !min-w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground active:bg-surface-2 disabled:opacity-30'

/**
 * Ürünün tercih grupları: sayfada yalnızca bu üründe olanlar durur,
 * ekleme ve çıkarma aramalı pencerede yapılır.
 */
export function BossMPreferencePicker({
  groups,
  selectedIds,
  onChange,
}: {
  groups: BossPreferenceGroupOption[]
  selectedIds: string[]
  onChange: (ids: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const [sorting, setSorting] = useState(false)
  const [query, setQuery] = useState('')
  /** Pencere açıkken satırlar yer değiştirmesin: üstte duracaklar açılışta sabitlenir. */
  const [pinned, setPinned] = useState<string[]>([])

  const selected = useMemo(
    () => selectedIds.flatMap((id) => groups.find((g) => g.id === id) ?? []),
    [groups, selectedIds],
  )
  const rows = useMemo(() => {
    const top = pinned.flatMap((id) => groups.find((g) => g.id === id) ?? [])
    const all = [...top, ...groups.filter((g) => !pinned.includes(g.id))]
    const q = foldSearch(query)
    return q ? all.filter((g) => foldSearch(`${g.name} ${g.options.join(' ')}`).includes(q)) : all
  }, [groups, pinned, query])

  /** Kapatılmış gruplar ekranda görünmez ama üründen silinmez; sona yazılır. */
  const move = (id: string, dir: -1 | 1) => {
    const visible = selected.map((g) => g.id)
    onChange([...moveId(visible, id, dir), ...selectedIds.filter((x) => !visible.includes(x))])
  }

  if (groups.length === 0) {
    return (
      <p className="rounded-2xl bg-card px-4 py-4 text-[0.84rem] text-muted-foreground">
        Tanımlı tercih grubu yok. Gruplar bilgisayardaki panelden, Ürünler bölümünden eklenir.
      </p>
    )
  }

  const reorder = sorting && selected.length > 1

  return (
    <>
      <div className="mb-2 flex items-center justify-between gap-3 px-1">
        <p className="text-[0.78rem] text-muted-foreground">Sipariş alınırken bu ürün için sorulur</p>
        {selected.length > 1 ? (
          <button
            type="button"
            onClick={() => setSorting((v) => !v)}
            className="!min-h-0 shrink-0 text-[0.8rem] font-semibold text-primary"
          >
            {reorder ? 'Bitti' : 'Sırala'}
          </button>
        ) : null}
      </div>

      <ListGroup>
        {selected.map((g, i) => (
          <div key={g.id} className="flex items-center gap-1 py-2.5 pl-4 pr-2">
            <GroupText group={g} />
            {reorder ? (
              <>
                <button type="button" aria-label={`${g.name} yukarı`} disabled={i === 0} onClick={() => move(g.id, -1)} className={ICON_BTN}>
                  <ArrowUp size={18} />
                </button>
                <button
                  type="button"
                  aria-label={`${g.name} aşağı`}
                  disabled={i === selected.length - 1}
                  onClick={() => move(g.id, 1)}
                  className={ICON_BTN}
                >
                  <ArrowDown size={18} />
                </button>
              </>
            ) : (
              <button
                type="button"
                aria-label={`${g.name} grubunu üründen çıkar`}
                onClick={() => {
                  bossHaptic('light')
                  onChange(selectedIds.filter((x) => x !== g.id))
                }}
                className={ICON_BTN}
              >
                <X size={18} />
              </button>
            )}
          </div>
        ))}
        <ListRow
          icon={selected.length ? Plus : ListChecks}
          title={<span className="font-semibold text-primary">Tercih ekle</span>}
          subtitle={selected.length ? undefined : 'Porsiyon, pişirme, ekstra malzeme gibi'}
          onClick={() => {
            setPinned(selected.map((g) => g.id))
            setQuery('')
            setOpen(true)
          }}
        />
      </ListGroup>

      <BossMBottomSheet
        open={open}
        title="Tercihler"
        subtitle="Bu üründe sorulacakları işaretleyin"
        onClose={() => setOpen(false)}
        footer={
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="h-12 w-full rounded-full bg-primary text-[0.95rem] font-semibold text-primary-foreground active:opacity-85"
          >
            {selected.length ? `Tamam · ${selected.length} seçili` : 'Tamam'}
          </button>
        }
      >
        {groups.length > 6 ? (
          <SearchField value={query} onChange={setQuery} placeholder="Grup veya seçenek ara" className="mb-2.5" />
        ) : null}
        {rows.length === 0 ? (
          <p className="py-6 text-center text-[0.84rem] text-muted-foreground">Sonuç yok.</p>
        ) : (
          <ListGroup>
            {rows.map((g) => {
              const on = selectedIds.includes(g.id)
              return (
                <button
                  key={g.id}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => {
                    bossHaptic('selection')
                    onChange(toggleId(selectedIds, g.id))
                  }}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left active:bg-surface-2"
                >
                  <GroupText group={g} />
                  <span
                    aria-hidden
                    className={cn(
                      'flex h-6 w-6 shrink-0 items-center justify-center rounded-full',
                      on ? 'bg-primary text-primary-foreground' : 'ring-[1.5px] ring-inset ring-border',
                    )}
                  >
                    {on ? <Check size={15} strokeWidth={3} /> : null}
                  </span>
                </button>
              )
            })}
          </ListGroup>
        )}
      </BossMBottomSheet>
    </>
  )
}
