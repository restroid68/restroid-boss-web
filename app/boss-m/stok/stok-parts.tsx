'use client'

import { useEffect, useState } from 'react'
import { Search, X } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { Bone, ListGroup, ListRow, Pill, TONE_TEXT, type BossTone } from '@/components/boss/ui'
import { liraTR, parseMoneyTR } from '@/lib/boss-money'
import {
  STOK_STATUS_LABEL,
  formatStokQty,
  loadStokMovements,
  saveStokMinStock,
  stokQtyIn,
  stokStatusIn,
  type StokItem,
  type StokMovement,
  type StokStatus,
  type StokWarehouse,
} from '@/lib/boss-stok-data'
import { cn } from '@/lib/utils'

export const STOK_STATUS_TONE: Record<StokStatus, BossTone> = {
  normal: 'good',
  kritik: 'warn',
  tukendi: 'bad',
}

export const ALL_WAREHOUSES = ''

/** Depo süzgeci çipleri: yalnız etkin depolar; tek depo varsa süzgeç gösterilmez. */
export function warehouseChipOptions(warehouses: StokWarehouse[]): Array<{ id: string; label: string }> {
  const active = warehouses.filter((w) => w.active)
  if (active.length < 2) return []
  return [{ id: ALL_WAREHOUSES, label: 'Tüm depolar' }, ...active.map((w) => ({ id: w.id, label: w.name }))]
}

export function StokSearch({
  value,
  onChange,
  placeholder = 'Malzeme ara',
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
}) {
  return (
    <label className="mx-4 flex h-11 items-center gap-2.5 rounded-[0.85rem] bg-surface-2 px-3.5">
      <Search size={17} className="shrink-0 text-muted-foreground" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        enterKeyHint="search"
        className="min-w-0 flex-1 bg-transparent text-[0.92rem] text-foreground outline-none placeholder:text-muted-foreground"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Aramayı temizle"
          className="flex h-7 !min-h-0 w-7 !min-w-0 items-center justify-center rounded-full bg-surface-3 text-ink-soft"
        >
          <X size={14} />
        </button>
      ) : null}
    </label>
  )
}

/** Paylaşım penceresi varsa onu açar; yoksa metni panoya kopyalar. */
export async function shareOrCopyText(text: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ text })
      return 'shared'
    }
  } catch {
    /* kullanıcı vazgeçti → kopyalamayı dene */
  }
  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}

export function StokToast({ text }: { text: string | null }) {
  if (!text) return null
  return (
    <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+6rem)] z-40 flex justify-center px-6">
      <p className="rounded-full bg-foreground px-4 py-2 text-[0.84rem] font-medium text-background shadow-[var(--boss-shadow-float)]">
        {text}
      </p>
    </div>
  )
}

/** Kısa süre görünen bilgi yazısı. */
export function useStokToast(): [string | null, (text: string) => void] {
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2400)
    return () => clearTimeout(t)
  }, [toast])
  return [toast, setToast]
}

function MinStockEditor({ item, onSaved }: { item: StokItem; onSaved: (min: number) => void }) {
  const [draft, setDraft] = useState(item.minStock > 0 ? formatStokQty(item.minStock).replace(/\./g, '') : '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    // Miktar: nokta binlik ayracıdır («1.500» = 1500), virgül ondalık. Para ayrıştırıcısı 1.500'ü 1,5 okur.
    const value = draft.trim() === '' ? 0 : Number(draft.trim().replace(/\s/g, '').replace(/\./g, '').replace(',', '.'))
    if (!Number.isFinite(value) || value < 0) {
      setError('Geçerli bir miktar girin.')
      return
    }
    setSaving(true)
    setError(null)
    const res = await saveStokMinStock(item.id, value)
    setSaving(false)
    if (res.ok) onSaved(value)
    else setError(res.error)
  }

  return (
    <div className="rounded-2xl bg-card p-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-[0.78rem] font-medium text-muted-foreground">
          Olması gereken en az miktar ({item.unit})
        </span>
        <input
          type="text"
          inputMode="decimal"
          value={draft}
          onChange={(e) => setDraft(e.target.value.replace(/[^\d.,]/g, ''))}
          placeholder="0"
          disabled={saving}
          className="h-12 rounded-xl bg-surface-2 px-3 text-[1rem] tabular-nums text-foreground outline-none"
        />
      </label>
      <p className="mt-2 text-[0.76rem] leading-snug text-muted-foreground">
        Eldeki miktar bunun altına düşünce malzeme «Azaldı» olarak listelenir. Boş bırakırsanız uyarı verilmez.
      </p>
      {error ? (
        <p role="alert" className="mt-2 rounded-xl bg-danger/10 px-3 py-2 text-[0.8rem] font-medium text-danger">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => void save()}
        disabled={saving}
        className="mt-3 min-h-[3rem] w-full rounded-xl bg-primary text-[0.95rem] font-semibold text-primary-foreground disabled:opacity-60"
      >
        {saving ? 'Kaydediliyor…' : 'Kaydet'}
      </button>
    </div>
  )
}

/**
 * Malzeme ayrıntısı: eldeki miktar, depo dağılımı, en az miktar (malzeme kartında düzenlenebilir)
 * ve son stok hareketleri. Hareketler pencere açılınca bir kez çekilir.
 */
export function StokItemSheet({
  item,
  warehouses,
  warehouseId,
  onClose,
}: {
  item: StokItem | null
  warehouses: StokWarehouse[]
  /** Seçili depo süzgeci; boşsa toplam gösterilir. */
  warehouseId: string
  onClose: () => void
}) {
  const itemId = item?.id ?? null
  const [moves, setMoves] = useState<StokMovement[] | null>(null)
  const [movesError, setMovesError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  /** Kaydedilen değer liste yenilenene kadar burada tutulur. */
  const [savedMin, setSavedMin] = useState<{ id: string; value: number } | null>(null)

  useEffect(() => {
    setEditing(false)
    setMoves(null)
    setMovesError(null)
    if (!itemId) return
    let cancelled = false
    loadStokMovements(itemId)
      .then((rows) => {
        if (!cancelled) setMoves(rows)
      })
      .catch((e) => {
        if (!cancelled) setMovesError(e instanceof Error && e.message ? e.message : 'Hareketler alınamadı.')
      })
    return () => {
      cancelled = true
    }
  }, [itemId])

  if (!item) return null

  const shown: StokItem =
    savedMin && savedMin.id === item.id && savedMin.value !== item.minStock
      ? { ...item, minStock: savedMin.value }
      : item
  const scope = warehouseId || null
  const qty = stokQtyIn(shown, scope)
  const status = stokStatusIn(shown, scope)
  const tone = STOK_STATUS_TONE[status]
  const scopeName = scope ? (warehouses.find((w) => w.id === scope)?.name ?? '') : ''
  const perWarehouse = warehouses
    .filter((w) => w.id in shown.byWarehouse)
    .map((w) => ({ id: w.id, name: w.name, qty: shown.byWarehouse[w.id] ?? 0 }))
  const canEdit = shown.kind === 'material'

  return (
    <BossMBottomSheet
      open
      title={shown.name}
      subtitle={scopeName ? `${scopeName} deposu` : perWarehouse.length > 1 ? 'Tüm depolar' : undefined}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3 pb-2">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[0.8rem] text-muted-foreground">Eldeki miktar</p>
            <p className={cn('mt-0.5 text-[1.9rem] font-bold leading-none tracking-tight tabular-nums', TONE_TEXT[tone])}>
              {formatStokQty(qty)} <span className="text-[1rem] font-semibold">{shown.unit}</span>
            </p>
          </div>
          <Pill tone={tone} className="mb-1">
            {STOK_STATUS_LABEL[status]}
          </Pill>
        </div>

        {editing && canEdit ? (
          <MinStockEditor
            item={shown}
            onSaved={(value) => {
              setSavedMin({ id: shown.id, value })
              setEditing(false)
            }}
          />
        ) : (
          <ListGroup>
            <ListRow
              title="Olması gereken en az miktar"
              subtitle={canEdit ? 'Değiştirmek için dokunun' : undefined}
              value={shown.minStock > 0 ? `${formatStokQty(shown.minStock)} ${shown.unit}` : 'Belirlenmedi'}
              onClick={canEdit ? () => setEditing(true) : undefined}
            />
            <ListRow title="Stok değeri" value={liraTR(shown.value)} />
          </ListGroup>
        )}

        {perWarehouse.length > 1 ? (
          <div>
            <p className="mb-1.5 px-1 text-[0.78rem] font-medium text-muted-foreground">Depolara göre</p>
            <ListGroup>
              {perWarehouse.map((w) => (
                <ListRow
                  key={w.id}
                  title={w.name}
                  value={`${formatStokQty(w.qty)} ${shown.unit}`}
                  valueTone={w.qty <= 0 ? 'bad' : 'neutral'}
                />
              ))}
            </ListGroup>
          </div>
        ) : null}

        <div>
          <p className="mb-1.5 px-1 text-[0.78rem] font-medium text-muted-foreground">Son hareketler</p>
          {movesError ? (
            <p role="alert" className="rounded-xl bg-danger/10 px-3.5 py-2.5 text-[0.82rem] font-medium text-danger">
              {movesError}
            </p>
          ) : moves == null ? (
            <div className="flex flex-col gap-2">
              <Bone className="h-[3.2rem] rounded-2xl" />
              <Bone className="h-[3.2rem] rounded-2xl" />
            </div>
          ) : moves.length === 0 ? (
            <p className="rounded-2xl bg-card px-4 py-3 text-[0.84rem] text-muted-foreground">
              Bu malzeme için stok hareketi yok.
            </p>
          ) : (
            <ListGroup>
              {moves.map((m) => (
                <ListRow
                  key={m.id}
                  title={m.label}
                  subtitle={[m.when, m.warehouse, m.by].filter(Boolean).join(' · ')}
                  value={`${m.delta > 0 ? '+' : ''}${formatStokQty(m.delta)} ${shown.unit}`}
                  valueTone={m.delta > 0 ? 'good' : m.delta < 0 ? 'bad' : 'neutral'}
                />
              ))}
            </ListGroup>
          )}
        </div>
      </div>
    </BossMBottomSheet>
  )
}
