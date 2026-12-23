'use client'

import { useEffect, useMemo, useState } from 'react'
import { ChefHat, Printer } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMSwitch } from '@/components/boss/BossMSwitch'
import {
  TANIM_INPUT,
  TanimButton,
  TanimChip,
  TanimError,
  TanimFab,
  TanimField,
  TanimSheetError,
  useTanimToast,
} from '@/components/boss/BossMTanimParts'
import { Bone, ListGroup, ListRow, Pill } from '@/components/boss/ui'
import { bossHaptic } from '@/lib/boss-haptic'
import {
  createProductionArea,
  fetchUretim,
  updateProductionArea,
  useTanimLoad,
  type PrinterItem,
  type ProductionAreaItem,
} from '@/lib/boss-tanimlar'

export default function BossMUretimPage() {
  const { data, setData, error, loading, reload } = useTanimLoad(fetchUretim)
  const [editing, setEditing] = useState<ProductionAreaItem | 'new' | null>(null)
  const toast = useTanimToast()

  const areas = useMemo(() => data?.areas ?? [], [data])
  const printers = useMemo(() => data?.printers ?? [], [data])
  const printerName = (id: string | null) => (id ? printers.find((p) => p.id === id)?.name ?? null : null)
  const activeCount = areas.filter((a) => a.isActive).length

  return (
    <main className="flex flex-col gap-3.5 pb-28">
      <BossMPageHeader
        title="Üretim yerleri"
        subtitle={areas.length ? `${activeCount} açık · ${areas.length} kayıt` : undefined}
        showBack
      />

      {error ? <TanimError className="mx-4" message={error} onRetry={() => void reload()} /> : null}

      {loading && !data ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(3)].map((_, i) => (
            <Bone key={i} className="h-[3.4rem] rounded-2xl" />
          ))}
        </div>
      ) : data && areas.length === 0 ? (
        <BossMEmptyState
          icon={ChefHat}
          title="Üretim yeri yok"
          description="Mutfak, bar gibi siparişin hazırlandığı yerleri ekleyin; fişler bu yerlerin yazıcısına gider."
        />
      ) : areas.length ? (
        <>
          <ListGroup className="mx-4">
            {areas.map((a) => {
              const pn = printerName(a.printerId)
              const alt = printerName(a.alternatePrinterId)
              return (
                <ListRow
                  key={a.id}
                  icon={ChefHat}
                  iconTone={a.isActive ? 'primary' : 'neutral'}
                  title={<span className={a.isActive ? undefined : 'text-muted-foreground'}>{a.name}</span>}
                  subtitle={
                    pn ? `Yazıcı: ${pn}${alt ? ` · Yedek: ${alt}` : ''}` : 'Yazıcı seçilmedi'
                  }
                  value={<Pill tone={a.isActive ? 'good' : 'neutral'}>{a.isActive ? 'Açık' : 'Kapalı'}</Pill>}
                  onClick={() => setEditing(a)}
                />
              )
            })}
          </ListGroup>
          <p className="mx-5 text-[0.76rem] leading-relaxed text-muted-foreground">
            Bir üretim yerine dokunarak adını, yazıcısını ve yedek yazıcısını değiştirebilirsiniz. Yedek yazıcı, ana
            yazıcıya ulaşılamadığında kullanılır.
          </p>
        </>
      ) : null}

      {data ? <TanimFab label="Üretim yeri ekle" onClick={() => setEditing('new')} /> : null}

      <AreaSheet
        target={editing}
        printers={printers}
        onClose={() => setEditing(null)}
        onSave={async (input) => {
          if (editing === 'new') {
            const res = await createProductionArea(input)
            if (!res.ok) return res.error ?? 'Kaydedilemedi.'
            await reload(true)
            toast.show('Üretim yeri eklendi')
          } else if (editing) {
            const res = await updateProductionArea(areas, editing.id, input)
            if (!res.ok) return res.error
            setData((d) => (d ? { ...d, areas: res.data } : d))
            toast.show('Kaydedildi')
          }
          bossHaptic('medium')
          setEditing(null)
          return null
        }}
      />
      {toast.node}
    </main>
  )
}

function AreaSheet({
  target,
  printers,
  onClose,
  onSave,
}: {
  target: ProductionAreaItem | 'new' | null
  printers: PrinterItem[]
  onClose: () => void
  onSave: (input: {
    name: string
    printerId: string | null
    alternatePrinterId: string | null
    isActive: boolean
  }) => Promise<string | null>
}) {
  const isNew = target === 'new'
  const [name, setName] = useState('')
  const [printerId, setPrinterId] = useState<string | null>(null)
  const [altId, setAltId] = useState<string | null>(null)
  const [active, setActive] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!target) return
    setErr(null)
    if (target === 'new') {
      setName('')
      setPrinterId(null)
      setAltId(null)
      setActive(true)
    } else {
      setName(target.name)
      setPrinterId(target.printerId)
      setAltId(target.alternatePrinterId)
      setActive(target.isActive)
    }
  }, [target])

  async function save() {
    if (!name.trim()) {
      setErr('Üretim yeri adı gerekli.')
      return
    }
    setBusy(true)
    setErr(null)
    const e = await onSave({
      name: name.trim(),
      printerId,
      alternatePrinterId: altId && altId !== printerId ? altId : null,
      isActive: active,
    })
    setBusy(false)
    if (e) setErr(e)
  }

  return (
    <BossMBottomSheet
      open={target != null}
      title={isNew ? 'Yeni üretim yeri' : 'Üretim yerini düzenle'}
      onClose={onClose}
      footer={
        <TanimButton busy={busy} onClick={save}>
          {busy ? 'Kaydediliyor…' : isNew ? 'Ekle' : 'Kaydet'}
        </TanimButton>
      }
    >
      <div className="flex flex-col gap-4">
        <TanimSheetError message={err} />
        <TanimField label="Ad">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Örn. Mutfak, Bar, Pizza"
            className={TANIM_INPUT}
            maxLength={80}
            autoFocus={isNew}
          />
        </TanimField>

        <section>
          <p className="mb-2 flex items-center gap-1.5 text-[0.8rem] font-semibold text-muted-foreground">
            <Printer size={14} /> Yazıcı
          </p>
          {printers.length === 0 ? (
            <p className="text-[0.84rem] text-muted-foreground">
              Tanımlı yazıcı yok. Yazıcılar web panelden eklenir.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <TanimChip on={printerId == null} label="Yazıcı yok" onClick={() => setPrinterId(null)} />
              {printers.map((p) => (
                <TanimChip key={p.id} on={printerId === p.id} label={p.name} onClick={() => setPrinterId(p.id)} />
              ))}
            </div>
          )}
        </section>

        {printers.length > 1 && printerId ? (
          <section>
            <p className="mb-2 text-[0.8rem] font-semibold text-muted-foreground">Yedek yazıcı</p>
            <div className="flex flex-wrap gap-2">
              <TanimChip on={altId == null} label="Yok" onClick={() => setAltId(null)} />
              {printers
                .filter((p) => p.id !== printerId)
                .map((p) => (
                  <TanimChip key={p.id} on={altId === p.id} label={p.name} onClick={() => setAltId(p.id)} />
                ))}
            </div>
          </section>
        ) : null}

        <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3.5 py-3">
          <div>
            <p className="text-[0.92rem] font-medium">Açık</p>
            <p className="text-[0.74rem] text-muted-foreground">Kullanmadığınız üretim yerini kapatabilirsiniz.</p>
          </div>
          <BossMSwitch checked={active} onChange={setActive} aria-label="Açık" />
        </div>
      </div>
    </BossMBottomSheet>
  )
}
