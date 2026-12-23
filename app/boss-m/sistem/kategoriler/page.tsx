'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronRight, FolderTree, Search, Trash2 } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMSwitch } from '@/components/boss/BossMSwitch'
import {
  TANIM_INPUT,
  TanimButton,
  TanimChip,
  TanimConfirmSheet,
  TanimError,
  TanimFab,
  TanimField,
  TanimSheetError,
  useTanimToast,
} from '@/components/boss/BossMTanimParts'
import { Bone, ListGroup, Pill } from '@/components/boss/ui'
import { bossHaptic } from '@/lib/boss-haptic'
import {
  createCategory,
  deleteCategory,
  fetchCategories,
  moveCategory,
  updateCategory,
  useTanimLoad,
  type CategoryItem,
} from '@/lib/boss-tanimlar'
import { cn } from '@/lib/utils'

const bySort = (a: CategoryItem, b: CategoryItem) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'tr')

type Target = { mode: 'new'; parentId: string | null } | { mode: 'edit'; item: CategoryItem }

export default function BossMKategorilerPage() {
  const { data, setData, error, loading, reload } = useTanimLoad(fetchCategories)
  const [q, setQ] = useState('')
  const [target, setTarget] = useState<Target | null>(null)
  const [deleting, setDeleting] = useState<CategoryItem | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionErr, setActionErr] = useState<string | null>(null)
  const toast = useTanimToast()

  const all = useMemo(() => data ?? [], [data])
  const childrenOf = useMemo(() => {
    const m = new Map<string | null, CategoryItem[]>()
    const ids = new Set(all.map((c) => c.id))
    for (const c of all) {
      const key = c.parentId && ids.has(c.parentId) ? c.parentId : null
      if (!m.has(key)) m.set(key, [])
      m.get(key)!.push(c)
    }
    for (const list of m.values()) list.sort(bySort)
    return m
  }, [all])

  /** Ağaç düz liste: [kategori, derinlik] */
  const flat = useMemo(() => {
    const out: Array<{ c: CategoryItem; depth: number; first: boolean; last: boolean }> = []
    const walk = (pid: string | null, depth: number) => {
      const list = childrenOf.get(pid) ?? []
      list.forEach((c, i) => {
        out.push({ c, depth, first: i === 0, last: i === list.length - 1 })
        if (depth < 4) walk(c.id, depth + 1)
      })
    }
    walk(null, 0)
    return out
  }, [childrenOf])

  const term = q.trim().toLocaleLowerCase('tr')
  const shown = term ? flat.filter((x) => x.c.name.toLocaleLowerCase('tr').includes(term)) : flat
  const activeCount = all.filter((c) => c.isActive).length

  async function move(c: CategoryItem, dir: -1 | 1) {
    setBusyId(c.id)
    setActionErr(null)
    const res = await moveCategory(all, c.id, dir)
    setBusyId(null)
    if (!res.ok) return setActionErr(res.error)
    bossHaptic('selection')
    setData(res.data)
  }

  return (
    <main className="flex flex-col gap-3.5 pb-28">
      <BossMPageHeader
        title="Kategoriler"
        subtitle={all.length ? `${activeCount} açık · ${all.length} kategori` : undefined}
        showBack
      />

      {all.length > 8 ? (
        <div className="relative mx-4">
          <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Kategori ara"
            className={cn(TANIM_INPUT, 'pl-9')}
            enterKeyHint="search"
          />
        </div>
      ) : null}

      {error ? <TanimError className="mx-4" message={error} onRetry={() => void reload()} /> : null}
      {actionErr ? <TanimError className="mx-4" message={actionErr} /> : null}

      {loading && !data ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(6)].map((_, i) => (
            <Bone key={i} className="h-[3.4rem] rounded-2xl" />
          ))}
        </div>
      ) : data && all.length === 0 ? (
        <BossMEmptyState
          icon={FolderTree}
          title="Kategori yok"
          description="Ürünleri gruplamak için kategori ekleyin (Pideler, İçecekler, Tatlılar…)."
        />
      ) : data && shown.length === 0 ? (
        <BossMEmptyState icon={Search} title="Sonuç yok" description="Aramanızla eşleşen kategori bulunamadı." />
      ) : shown.length ? (
        <>
          <ListGroup className="mx-4">
            {shown.map(({ c, depth, first, last }) => (
              <div key={c.id} className={cn('flex min-h-[3.4rem] items-center gap-1 pr-2', busyId === c.id && 'opacity-60')}>
                <button
                  type="button"
                  onClick={() => {
                    bossHaptic('light')
                    setTarget({ mode: 'edit', item: c })
                  }}
                  className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-4 text-left active:bg-surface-2"
                  style={{ paddingLeft: `${1 + depth * 1.1}rem` }}
                >
                  {c.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.thumb} alt="" className="h-9 w-9 shrink-0 rounded-[0.7rem] object-cover" />
                  ) : (
                    <span
                      className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-[0.7rem]',
                        c.isActive ? 'bg-primary/10 text-primary' : 'bg-surface-2 text-ink-soft',
                      )}
                    >
                      {depth > 0 ? <ChevronRight size={16} /> : <FolderTree size={17} />}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className={cn('block truncate text-[0.92rem] font-medium', !c.isActive && 'text-muted-foreground')}>
                      {c.name}
                    </span>
                    <span className="mt-0.5 flex flex-wrap gap-1">
                      {!c.isActive ? <Pill tone="neutral">Kapalı</Pill> : null}
                      {c.isHidden ? <Pill tone="warn">QR menüde gizli</Pill> : null}
                      {(childrenOf.get(c.id)?.length ?? 0) > 0 ? (
                        <span className="text-[0.74rem] text-muted-foreground">{childrenOf.get(c.id)!.length} alt kategori</span>
                      ) : null}
                    </span>
                  </span>
                </button>
                {!term ? (
                  <>
                    <button
                      type="button"
                      aria-label={`${c.name} yukarı taşı`}
                      disabled={first || busyId != null}
                      onClick={() => void move(c, -1)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground disabled:opacity-25"
                    >
                      <ArrowUp size={17} />
                    </button>
                    <button
                      type="button"
                      aria-label={`${c.name} aşağı taşı`}
                      disabled={last || busyId != null}
                      onClick={() => void move(c, 1)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground disabled:opacity-25"
                    >
                      <ArrowDown size={17} />
                    </button>
                  </>
                ) : null}
              </div>
            ))}
          </ListGroup>
          <p className="mx-5 text-[0.76rem] leading-relaxed text-muted-foreground">
            Bir kategoriye dokunarak adını değiştirebilir, kapatabilir, QR menüde gizleyebilir veya alt kategori
            ekleyebilirsiniz. Oklar kasadaki sırayı değiştirir. Görsel, renk ve vergi ayarları web panelde kalır.
          </p>
        </>
      ) : null}

      {data ? <TanimFab label="Kategori ekle" onClick={() => setTarget({ mode: 'new', parentId: null })} /> : null}

      <CategorySheet
        target={target}
        all={all}
        onClose={() => setTarget(null)}
        onAddChild={(parentId) => setTarget({ mode: 'new', parentId })}
        onDelete={(c) => {
          setTarget(null)
          setDeleting(c)
        }}
        onSave={async (input) => {
          if (!target) return null
          const res =
            target.mode === 'new'
              ? await createCategory(all, { name: input.name, parentId: input.parentId })
              : await updateCategory(all, target.item.id, input)
          if (!res.ok) return res.error
          setData(res.data)
          bossHaptic('medium')
          toast.show(target.mode === 'new' ? 'Kategori eklendi' : 'Kaydedildi')
          setTarget(null)
          return null
        }}
      />

      <TanimConfirmSheet
        open={deleting != null}
        title="Kategori silinsin mi?"
        confirmLabel="Kategoriyi sil"
        message={
          deleting ? (
            <>
              <b>{deleting.name}</b> silinecek. İçinde ürün varsa silme engellenir; önce ürünleri başka kategoriye
              taşıyın. Bu işlem geri alınamaz.
            </>
          ) : null
        }
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return null
          const res = await deleteCategory(all, deleting.id)
          if (!res.ok) return res.error
          setData(res.data)
          bossHaptic('medium')
          toast.show('Kategori silindi')
          setDeleting(null)
          return null
        }}
      />
      {toast.node}
    </main>
  )
}

function CategorySheet({
  target,
  all,
  onClose,
  onAddChild,
  onDelete,
  onSave,
}: {
  target: Target | null
  all: CategoryItem[]
  onClose: () => void
  onAddChild: (parentId: string) => void
  onDelete: (c: CategoryItem) => void
  onSave: (input: { name: string; isActive: boolean; isHidden: boolean; parentId: string | null }) => Promise<string | null>
}) {
  const isNew = target?.mode === 'new'
  const item = target?.mode === 'edit' ? target.item : null
  const [name, setName] = useState('')
  const [active, setActive] = useState(true)
  const [hidden, setHidden] = useState(false)
  const [parentId, setParentId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!target) return
    setErr(null)
    if (target.mode === 'new') {
      setName('')
      setActive(true)
      setHidden(false)
      setParentId(target.parentId)
    } else {
      setName(target.item.name)
      setActive(target.item.isActive)
      setHidden(target.item.isHidden)
      setParentId(target.item.parentId)
    }
  }, [target])

  /** Üst kategori adayları: kendisi ve altındakiler hariç (döngü olmasın), yalnız kök düzey. */
  const parentOptions = useMemo(() => {
    if (!item) return all.filter((c) => !c.parentId).sort(bySort)
    const banned = new Set<string>([item.id])
    let grew = true
    while (grew) {
      grew = false
      for (const c of all) {
        if (c.parentId && banned.has(c.parentId) && !banned.has(c.id)) {
          banned.add(c.id)
          grew = true
        }
      }
    }
    return all.filter((c) => !c.parentId && !banned.has(c.id)).sort(bySort)
  }, [all, item])
  const parentName = parentId ? all.find((c) => c.id === parentId)?.name : null

  async function save() {
    if (!name.trim()) return setErr('Kategori adı gerekli.')
    setBusy(true)
    setErr(null)
    const e = await onSave({ name: name.trim(), isActive: active, isHidden: hidden, parentId })
    setBusy(false)
    if (e) setErr(e)
  }

  return (
    <BossMBottomSheet
      open={target != null}
      title={isNew ? (parentName ? `${parentName} › alt kategori` : 'Yeni kategori') : 'Kategoriyi düzenle'}
      onClose={onClose}
      footer={
        <div className="flex gap-2.5">
          {item ? (
            <button
              type="button"
              aria-label="Kategoriyi sil"
              onClick={() => onDelete(item)}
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
        <TanimField label="Ad">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Örn. Pideler, Soğuk içecekler"
            className={TANIM_INPUT}
            maxLength={80}
            autoFocus={isNew}
          />
        </TanimField>

        {!isNew && parentOptions.length > 0 ? (
          <section>
            <p className="mb-2 text-[0.8rem] font-semibold text-muted-foreground">Üst kategori</p>
            <div className="flex flex-wrap gap-2">
              <TanimChip on={parentId == null} label="Yok (ana kategori)" onClick={() => setParentId(null)} />
              {parentOptions.map((c) => (
                <TanimChip key={c.id} on={parentId === c.id} label={c.name} onClick={() => setParentId(c.id)} />
              ))}
            </div>
          </section>
        ) : null}

        <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3.5 py-3">
          <div>
            <p className="text-[0.92rem] font-medium">Açık</p>
            <p className="text-[0.74rem] text-muted-foreground">Kapalı kategori yeni ürün eklerken önerilmez.</p>
          </div>
          <BossMSwitch checked={active} onChange={setActive} aria-label="Açık" />
        </div>
        <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3.5 py-3">
          <div>
            <p className="text-[0.92rem] font-medium">QR menüde gizle</p>
            <p className="text-[0.74rem] text-muted-foreground">Müşteri QR menüsünde görünmez; kasada satılmaya devam eder.</p>
          </div>
          <BossMSwitch checked={hidden} onChange={setHidden} aria-label="QR menüde gizle" />
        </div>

        {item && !item.parentId ? (
          <TanimButton tone="ghost" onClick={() => onAddChild(item.id)}>
            + Alt kategori ekle
          </TanimButton>
        ) : null}
      </div>
    </BossMBottomSheet>
  )
}
