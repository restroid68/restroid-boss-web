'use client'

import { useMemo, useState } from 'react'
import { CreditCard, Search } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMSwitch } from '@/components/boss/BossMSwitch'
import { TANIM_INPUT, TanimError, useTanimToast } from '@/components/boss/BossMTanimParts'
import { Bone, ListGroup, ListRow } from '@/components/boss/ui'
import { fetchPaymentTypes, setPaymentTypeActive, useTanimLoad, type PaymentTypeItem } from '@/lib/boss-tanimlar'
import { cn } from '@/lib/utils'

export default function BossMOdemeTurleriPage() {
  const { data, setData, error, loading, reload } = useTanimLoad(fetchPaymentTypes)
  const [q, setQ] = useState('')
  const [pending, setPending] = useState<Record<string, boolean>>({})
  const [actionErr, setActionErr] = useState<string | null>(null)
  const toast = useTanimToast()

  const list = useMemo(() => data ?? [], [data])
  const active = list.filter((p) => p.active).length
  const shown = useMemo(() => {
    const t = q.trim().toLocaleLowerCase('tr')
    return t ? list.filter((p) => p.name.toLocaleLowerCase('tr').includes(t)) : list
  }, [list, q])

  async function toggle(p: PaymentTypeItem, next: boolean) {
    if (!next && active <= 1 && p.active) {
      setActionErr('En az bir ödeme türü açık kalmalı.')
      return
    }
    setActionErr(null)
    setPending((m) => ({ ...m, [p.id]: true }))
    setData((d) => (d ?? []).map((x) => (x.id === p.id ? { ...x, active: next } : x)))
    const res = await setPaymentTypeActive(p.id, next)
    setPending((m) => {
      const c = { ...m }
      delete c[p.id]
      return c
    })
    if (!res.ok) {
      setData((d) => (d ?? []).map((x) => (x.id === p.id ? { ...x, active: !next } : x)))
      setActionErr(res.error)
      return
    }
    if (res.data.length) setData(res.data)
    toast.show(next ? `${p.name} açıldı` : `${p.name} kapatıldı`)
  }

  return (
    <main className="flex flex-col gap-3.5 pb-24">
      <BossMPageHeader
        title="Ödeme türleri"
        subtitle={list.length ? `${active} açık · ${list.length} kayıt` : undefined}
        showBack
      />

      {list.length > 6 ? (
        <div className="relative mx-4">
          <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Ödeme türü ara"
            className={cn(TANIM_INPUT, 'pl-9')}
            enterKeyHint="search"
          />
        </div>
      ) : null}

      {error ? <TanimError className="mx-4" message={error} onRetry={() => void reload()} /> : null}
      {actionErr ? <TanimError className="mx-4" message={actionErr} /> : null}

      {loading && !data ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(5)].map((_, i) => (
            <Bone key={i} className="h-[3.4rem] rounded-2xl" />
          ))}
        </div>
      ) : data && shown.length === 0 ? (
        <BossMEmptyState
          icon={CreditCard}
          title={q ? 'Sonuç yok' : 'Ödeme türü yok'}
          description={q ? 'Aramanızla eşleşen ödeme türü bulunamadı.' : 'Tanımlı ödeme yöntemi bulunamadı.'}
        />
      ) : shown.length ? (
        <>
          <ListGroup className="mx-4">
            {shown.map((p) => (
              <ListRow
                key={p.id}
                icon={CreditCard}
                iconTone={p.active ? 'info' : 'neutral'}
                title={<span className={p.active ? undefined : 'text-muted-foreground'}>{p.name}</span>}
                subtitle={p.active ? 'Kasada görünür' : 'Kasada gizli'}
                value={
                  <BossMSwitch
                    checked={p.active}
                    onChange={(v) => void toggle(p, v)}
                    aria-label={`${p.name} ${p.active ? 'kapat' : 'aç'}`}
                    className={pending[p.id] ? 'opacity-60' : undefined}
                  />
                }
              />
            ))}
          </ListGroup>
          <p className="mx-5 text-[0.76rem] leading-relaxed text-muted-foreground">
            Kapattığınız ödeme türü kasada ve el terminallerinde ödeme alırken listelenmez. Değişiklik cihazlara
            birkaç saniye içinde ulaşır.
          </p>
        </>
      ) : null}
      {toast.node}
    </main>
  )
}
