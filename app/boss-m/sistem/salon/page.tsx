'use client'

import { useEffect, useMemo, useState } from 'react'
import { LayoutGrid, Pencil, Trash2 } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import {
  TANIM_INPUT,
  TanimButton,
  TanimConfirmSheet,
  TanimError,
  TanimFab,
  TanimField,
  TanimSheetError,
  useTanimToast,
} from '@/components/boss/BossMTanimParts'
import { Bone, ListGroup, ListRow } from '@/components/boss/ui'
import { bossHaptic } from '@/lib/boss-haptic'
import { createSalon, deleteSalon, fetchSalons, renameSalon, useTanimLoad, type SalonItem } from '@/lib/boss-tanimlar'

export default function BossMSalonPage() {
  const { data, error, loading, reload } = useTanimLoad(fetchSalons)
  const [editing, setEditing] = useState<SalonItem | 'new' | null>(null)
  const [deleting, setDeleting] = useState<SalonItem | null>(null)
  const toast = useTanimToast()

  const salons = useMemo(() => data ?? [], [data])
  const totalTables = salons.reduce((a, s) => a + s.tables.length, 0)

  return (
    <main className="flex flex-col gap-3.5 pb-28">
      <BossMPageHeader
        title="Salon ve masalar"
        subtitle={salons.length ? `${salons.length} salon · ${totalTables} masa` : undefined}
        showBack
      />

      {error ? <TanimError className="mx-4" message={error} onRetry={() => void reload()} /> : null}

      {loading && !data ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(3)].map((_, i) => (
            <Bone key={i} className="h-[3.6rem] rounded-2xl" />
          ))}
        </div>
      ) : data && salons.length === 0 ? (
        <BossMEmptyState
          icon={LayoutGrid}
          title="Salon yok"
          description="Önce bir salon ekleyin (Ana salon, Bahçe, Teras…), sonra içine masaları ekleyin."
        />
      ) : salons.length ? (
        <>
          <ListGroup className="mx-4">
            {salons.map((s) => {
              const cap = s.tables.reduce((a, t) => a + t.capacity, 0)
              return (
                <ListRow
                  key={s.id}
                  icon={LayoutGrid}
                  iconTone="warn"
                  title={s.name}
                  subtitle={cap > 0 ? `${cap} kişilik` : 'Masaları yönetmek için dokunun'}
                  value={`${s.tables.length} masa`}
                  href={`/boss-m/sistem/salon/masalar?id=${encodeURIComponent(s.id)}`}
                />
              )
            })}
          </ListGroup>

          <p className="mx-5 mt-1 text-[0.8rem] font-semibold text-muted-foreground">Salonu düzenle</p>
          <ListGroup className="mx-4">
            {salons.map((s) => (
              <div key={s.id} className="flex min-h-[3.2rem] items-center gap-2 px-4">
                <span className="min-w-0 flex-1 truncate text-[0.9rem]">{s.name}</span>
                <button
                  type="button"
                  aria-label={`${s.name} adını değiştir`}
                  onClick={() => setEditing(s)}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-2 text-foreground"
                >
                  <Pencil size={16} />
                </button>
                <button
                  type="button"
                  aria-label={`${s.name} sil`}
                  onClick={() => setDeleting(s)}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-danger/10 text-danger"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </ListGroup>
        </>
      ) : null}

      {data ? <TanimFab label="Salon ekle" onClick={() => setEditing('new')} /> : null}

      <SalonNameSheet
        target={editing}
        onClose={() => setEditing(null)}
        onSave={async (name) => {
          const res =
            editing === 'new'
              ? await createSalon(name, salons.length)
              : editing
                ? await renameSalon(editing.id, name)
                : { ok: false, error: 'Salon bulunamadı.' }
          if (!res.ok) return res.error ?? 'Kaydedilemedi.'
          bossHaptic('medium')
          toast.show(editing === 'new' ? 'Salon eklendi' : 'Salon adı değişti')
          setEditing(null)
          await reload(true)
          return null
        }}
      />

      <TanimConfirmSheet
        open={deleting != null}
        title="Salon silinsin mi?"
        confirmLabel="Salonu sil"
        message={
          deleting ? (
            <>
              <b>{deleting.name}</b>
              {deleting.tables.length
                ? ` ve içindeki ${deleting.tables.length} masa silinecek. Açık adisyonu olan masa varsa önce kapatın.`
                : ' silinecek.'}{' '}
              Bu işlem geri alınamaz.
            </>
          ) : null
        }
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return null
          const res = await deleteSalon(deleting.id)
          if (!res.ok) return res.error ?? 'Silinemedi.'
          bossHaptic('medium')
          toast.show('Salon silindi')
          setDeleting(null)
          await reload(true)
          return null
        }}
      />
      {toast.node}
    </main>
  )
}

function SalonNameSheet({
  target,
  onClose,
  onSave,
}: {
  target: SalonItem | 'new' | null
  onClose: () => void
  onSave: (name: string) => Promise<string | null>
}) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (!target) return
    setErr(null)
    setName(target === 'new' ? '' : target.name)
  }, [target])

  async function save() {
    if (!name.trim()) {
      setErr('Salon adı gerekli.')
      return
    }
    setBusy(true)
    setErr(null)
    const e = await onSave(name.trim())
    setBusy(false)
    if (e) setErr(e)
  }

  return (
    <BossMBottomSheet
      open={target != null}
      title={target === 'new' ? 'Yeni salon' : 'Salon adı'}
      onClose={onClose}
      compact
      footer={
        <TanimButton busy={busy} onClick={save}>
          {busy ? 'Kaydediliyor…' : target === 'new' ? 'Ekle' : 'Kaydet'}
        </TanimButton>
      }
    >
      <div className="flex flex-col gap-4">
        <TanimSheetError message={err} />
        <TanimField label="Ad">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void save()
            }}
            placeholder="Örn. Ana salon, Bahçe"
            className={TANIM_INPUT}
            maxLength={60}
            autoFocus
          />
        </TanimField>
      </div>
    </BossMBottomSheet>
  )
}
