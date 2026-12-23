'use client'

import { useEffect, useMemo, useState } from 'react'
import { Armchair, Layers, Plus, Search, Trash2 } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import {
  TANIM_INPUT,
  TanimButton,
  TanimChip,
  TanimConfirmSheet,
  TanimError,
  TanimField,
  TanimSheetError,
  useTanimToast,
} from '@/components/boss/BossMTanimParts'
import { Bone, ListGroup, ListRow } from '@/components/boss/ui'
import { bossHaptic } from '@/lib/boss-haptic'
import {
  createTable,
  createTablesBulk,
  deleteTable,
  fetchSalons,
  updateTable,
  useTanimLoad,
  type SalonItem,
  type TableItem,
} from '@/lib/boss-tanimlar'
import { cn } from '@/lib/utils'

const toInt = (v: string): number | null => {
  const t = v.trim()
  if (!t) return null
  const x = Number(t)
  return Number.isInteger(x) ? x : NaN
}

export default function BossMMasalarPage() {
  const { data, error, loading, reload } = useTanimLoad(fetchSalons)
  const [salonId, setSalonId] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<TableItem | 'new' | null>(null)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [deleting, setDeleting] = useState<TableItem | null>(null)
  const toast = useTanimToast()

  useEffect(() => {
    setSalonId(new URLSearchParams(window.location.search).get('id'))
  }, [])

  const salons = useMemo(() => data ?? [], [data])
  const salon: SalonItem | null = salons.find((s) => s.id === salonId) ?? (salonId ? null : salons[0] ?? null)
  const tables = useMemo(() => salon?.tables ?? [], [salon])
  const shown = useMemo(() => {
    const t = q.trim().toLocaleLowerCase('tr')
    if (!t) return tables
    return tables.filter((x) => x.name.toLocaleLowerCase('tr').includes(t) || String(x.number ?? '') === t)
  }, [tables, q])
  const capacity = tables.reduce((a, t) => a + t.capacity, 0)
  // Masa numarası şube genelinde tekil: sıradaki numara tüm salonlara bakar.
  const nextNumber = salons.reduce((m, s) => s.tables.reduce((mm, t) => Math.max(mm, t.number ?? 0), m), 0) + 1

  function selectSalon(id: string) {
    setSalonId(id)
    setQ('')
    const u = new URL(window.location.href)
    u.searchParams.set('id', id)
    window.history.replaceState(window.history.state, '', u.toString())
  }

  return (
    <main className="flex flex-col gap-3.5 pb-28">
      <BossMPageHeader
        title={salon?.name ?? 'Masalar'}
        subtitle={salon ? `${tables.length} masa${capacity ? ` · ${capacity} kişilik` : ''}` : undefined}
        showBack
      />

      {salons.length > 1 ? (
        <div className="no-scrollbar flex gap-2 overflow-x-auto px-4">
          {salons.map((s) => (
            <TanimChip key={s.id} on={s.id === salon?.id} label={s.name} onClick={() => selectSalon(s.id)} />
          ))}
        </div>
      ) : null}

      {error ? <TanimError className="mx-4" message={error} onRetry={() => void reload()} /> : null}

      {loading && !data ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(6)].map((_, i) => (
            <Bone key={i} className="h-[3.4rem] rounded-2xl" />
          ))}
        </div>
      ) : data && !salon ? (
        <BossMEmptyState icon={Armchair} title="Salon bulunamadı" description="Salon silinmiş olabilir. Geri dönüp listeden seçin." />
      ) : salon ? (
        <>
          {tables.length > 8 ? (
            <div className="relative mx-4">
              <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Masa adı veya numarası"
                className={cn(TANIM_INPUT, 'pl-9')}
                enterKeyHint="search"
              />
            </div>
          ) : null}

          <div className="mx-4 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setEditing('new')}
              className="boss-press flex min-h-[3rem] items-center justify-center gap-2 rounded-xl bg-primary text-[0.9rem] font-semibold text-primary-foreground"
            >
              <Plus size={18} /> Masa ekle
            </button>
            <button
              type="button"
              onClick={() => setBulkOpen(true)}
              className="boss-press flex min-h-[3rem] items-center justify-center gap-2 rounded-xl bg-card text-[0.9rem] font-semibold text-foreground"
            >
              <Layers size={18} /> Toplu ekle
            </button>
          </div>

          {tables.length === 0 ? (
            <BossMEmptyState
              icon={Armchair}
              title="Bu salonda masa yok"
              description="Tek tek ekleyin ya da «Toplu ekle» ile 1–20 gibi bir aralığı tek seferde oluşturun."
            />
          ) : shown.length === 0 ? (
            <BossMEmptyState icon={Search} title="Sonuç yok" description="Aramanızla eşleşen masa bulunamadı." />
          ) : (
            <ListGroup className="mx-4">
              {shown.map((t) => (
                <ListRow
                  key={t.id}
                  leading={
                    <span className="flex h-9 min-w-9 shrink-0 items-center justify-center rounded-[0.7rem] bg-warning/12 px-1.5 text-[0.84rem] font-bold tabular-nums text-warning">
                      {t.number ?? '–'}
                    </span>
                  }
                  title={t.name}
                  subtitle={t.capacity ? `${t.capacity} kişilik` : 'Kapasite girilmedi'}
                  onClick={() => setEditing(t)}
                />
              ))}
            </ListGroup>
          )}
        </>
      ) : null}

      {salon ? (
        <TableSheet
          target={editing}
          salons={salons}
          salonId={salon.id}
          nextNumber={nextNumber}
          onClose={() => setEditing(null)}
          onDelete={(t) => {
            setEditing(null)
            setDeleting(t)
          }}
          onSave={async (input, moveTo) => {
            if (editing === 'new') {
              const res = await createTable(salon.id, input)
              if (!res.ok) return res.error ?? 'Kaydedilemedi.'
              toast.show('Masa eklendi')
            } else if (editing) {
              const res = await updateTable(editing.id, {
                ...input,
                ...(moveTo && moveTo !== salon.id ? { salonId: moveTo } : {}),
              })
              if (!res.ok) return res.error ?? 'Kaydedilemedi.'
              toast.show(moveTo && moveTo !== salon.id ? 'Masa taşındı' : 'Masa kaydedildi')
            }
            bossHaptic('medium')
            setEditing(null)
            await reload(true)
            return null
          }}
        />
      ) : null}

      {salon ? (
        <BulkSheet
          open={bulkOpen}
          nextNumber={nextNumber}
          onClose={() => setBulkOpen(false)}
          onSave={async (input) => {
            const res = await createTablesBulk(salon.id, input)
            if (!res.ok) return res.error ?? 'Kaydedilemedi.'
            bossHaptic('medium')
            toast.show(`${input.rangeTo - input.rangeFrom + 1} masa eklendi`)
            setBulkOpen(false)
            await reload(true)
            return null
          }}
        />
      ) : null}

      <TanimConfirmSheet
        open={deleting != null}
        title="Masa silinsin mi?"
        confirmLabel="Masayı sil"
        message={
          deleting ? (
            <>
              <b>{deleting.name}</b> silinecek. Bu masada açık adisyon varsa önce kapatın. Bu işlem geri alınamaz.
            </>
          ) : null
        }
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return null
          const res = await deleteTable(deleting.id)
          if (!res.ok) return res.error ?? 'Silinemedi.'
          bossHaptic('medium')
          toast.show('Masa silindi')
          setDeleting(null)
          await reload(true)
          return null
        }}
      />
      {toast.node}
    </main>
  )
}

function TableSheet({
  target,
  salons,
  salonId,
  nextNumber,
  onClose,
  onDelete,
  onSave,
}: {
  target: TableItem | 'new' | null
  salons: SalonItem[]
  salonId: string
  nextNumber: number
  onClose: () => void
  onDelete: (t: TableItem) => void
  onSave: (input: { name: string; number: number | null; capacity: number }, moveTo: string | null) => Promise<string | null>
}) {
  const isNew = target === 'new'
  const [name, setName] = useState('')
  const [number, setNumber] = useState('')
  const [capacity, setCapacity] = useState('')
  const [moveTo, setMoveTo] = useState<string | null>(null)
  const [nameTouched, setNameTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!target) return
    setErr(null)
    setMoveTo(salonId)
    if (target === 'new') {
      setNumber(String(nextNumber))
      setName(`Masa ${nextNumber}`)
      setCapacity('4')
      setNameTouched(false)
    } else {
      setNumber(target.number == null ? '' : String(target.number))
      setName(target.name)
      setCapacity(target.capacity ? String(target.capacity) : '')
      setNameTouched(true)
    }
  }, [target, salonId, nextNumber])

  async function save() {
    const num = toInt(number)
    const cap = toInt(capacity)
    if (!name.trim()) return setErr('Masa adı gerekli.')
    if (Number.isNaN(num) || (num != null && num < 1)) return setErr('Masa numarası pozitif bir tam sayı olmalı.')
    if (Number.isNaN(cap) || (cap != null && (cap < 0 || cap > 999))) return setErr('Kapasite 0–999 arası bir sayı olmalı.')
    setBusy(true)
    setErr(null)
    const e = await onSave({ name: name.trim(), number: num, capacity: cap ?? 0 }, moveTo)
    setBusy(false)
    if (e) setErr(e)
  }

  return (
    <BossMBottomSheet
      open={target != null}
      title={isNew ? 'Yeni masa' : 'Masayı düzenle'}
      onClose={onClose}
      footer={
        <div className="flex gap-2.5">
          {!isNew && target ? (
            <button
              type="button"
              aria-label="Masayı sil"
              onClick={() => onDelete(target)}
              className="flex min-h-[3rem] w-14 shrink-0 items-center justify-center rounded-xl bg-danger/10 text-danger"
            >
              <Trash2 size={18} />
            </button>
          ) : null}
          <TanimButton busy={busy} onClick={save}>
            {busy ? 'Kaydediliyor…' : isNew ? 'Ekle' : 'Kaydet'}
          </TanimButton>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <TanimSheetError message={err} />
        <div className="grid grid-cols-2 gap-3">
          <TanimField label="Numara">
            <input
              value={number}
              inputMode="numeric"
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, '')
                setNumber(v)
                if (isNew && !nameTouched) setName(v ? `Masa ${v}` : '')
              }}
              className={TANIM_INPUT}
              placeholder="Örn. 12"
            />
          </TanimField>
          <TanimField label="Kişi sayısı">
            <input
              value={capacity}
              inputMode="numeric"
              onChange={(e) => setCapacity(e.target.value.replace(/\D/g, ''))}
              className={TANIM_INPUT}
              placeholder="Örn. 4"
            />
          </TanimField>
        </div>
        <TanimField label="Ad" hint="Kasada ve el terminalinde bu ad görünür.">
          <input
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setNameTouched(true)
            }}
            className={TANIM_INPUT}
            maxLength={40}
            placeholder="Örn. Masa 12, Bahçe 3"
          />
        </TanimField>
        {!isNew && salons.length > 1 ? (
          <section>
            <p className="mb-2 text-[0.8rem] font-semibold text-muted-foreground">Salon</p>
            <div className="flex flex-wrap gap-2">
              {salons.map((s) => (
                <TanimChip key={s.id} on={moveTo === s.id} label={s.name} onClick={() => setMoveTo(s.id)} />
              ))}
            </div>
            {moveTo && moveTo !== salonId ? (
              <p className="mt-2 text-[0.76rem] text-muted-foreground">Kaydedince masa seçtiğiniz salona taşınır.</p>
            ) : null}
          </section>
        ) : null}
      </div>
    </BossMBottomSheet>
  )
}

function BulkSheet({
  open,
  nextNumber,
  onClose,
  onSave,
}: {
  open: boolean
  nextNumber: number
  onClose: () => void
  onSave: (input: {
    rangeFrom: number
    rangeTo: number
    prefix: string
    suffix: string
    numberStart: number
    capacity: number
  }) => Promise<string | null>
}) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [prefix, setPrefix] = useState('Masa ')
  const [capacity, setCapacity] = useState('4')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setErr(null)
    setFrom(String(nextNumber))
    setTo(String(nextNumber + 9))
    setPrefix('Masa ')
    setCapacity('4')
  }, [open, nextNumber])

  const f = toInt(from)
  const t = toInt(to)
  const count = f != null && t != null && !Number.isNaN(f) && !Number.isNaN(t) && t >= f ? t - f + 1 : 0
  const preview =
    count > 0 ? `${prefix}${f}${count > 1 ? ` … ${prefix}${t}` : ''}` : null

  async function save() {
    const cap = toInt(capacity)
    if (f == null || t == null || Number.isNaN(f) || Number.isNaN(t) || f < 1 || t < f) {
      return setErr('Geçerli bir aralık girin (örn. 1 – 20).')
    }
    if (count > 500) return setErr('Tek seferde en fazla 500 masa eklenebilir.')
    if (Number.isNaN(cap)) return setErr('Kişi sayısı bir sayı olmalı.')
    setBusy(true)
    setErr(null)
    const e = await onSave({ rangeFrom: f, rangeTo: t, prefix, suffix: '', numberStart: f, capacity: cap ?? 0 })
    setBusy(false)
    if (e) setErr(e)
  }

  return (
    <BossMBottomSheet
      open={open}
      title="Toplu masa ekle"
      onClose={onClose}
      footer={
        <TanimButton busy={busy} onClick={save}>
          {busy ? 'Ekleniyor…' : count > 0 ? `${count} masa ekle` : 'Ekle'}
        </TanimButton>
      }
    >
      <div className="flex flex-col gap-4">
        <TanimSheetError message={err} />
        <div className="grid grid-cols-2 gap-3">
          <TanimField label="İlk numara">
            <input value={from} inputMode="numeric" onChange={(e) => setFrom(e.target.value.replace(/\D/g, ''))} className={TANIM_INPUT} />
          </TanimField>
          <TanimField label="Son numara">
            <input value={to} inputMode="numeric" onChange={(e) => setTo(e.target.value.replace(/\D/g, ''))} className={TANIM_INPUT} />
          </TanimField>
        </div>
        <TanimField label="Ad öneki" hint="Masa adı = önek + numara. Örn. «Bahçe » → Bahçe 1, Bahçe 2…">
          <input value={prefix} onChange={(e) => setPrefix(e.target.value)} className={TANIM_INPUT} maxLength={30} />
        </TanimField>
        <TanimField label="Kişi sayısı (her masa)">
          <input value={capacity} inputMode="numeric" onChange={(e) => setCapacity(e.target.value.replace(/\D/g, ''))} className={TANIM_INPUT} />
        </TanimField>
        {preview ? (
          <p className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-[0.84rem]">
            <span className="text-muted-foreground">Oluşacak: </span>
            <b>{preview}</b> <span className="text-muted-foreground">({count} masa)</span>
          </p>
        ) : null}
      </div>
    </BossMBottomSheet>
  )
}
