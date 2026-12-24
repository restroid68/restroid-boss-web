'use client'

import { useState } from 'react'
import { ArrowLeftRight, ArrowRight, CheckCircle2, Clock, Truck, type LucideIcon } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, Card, ListGroup, ListRow, Pill, Segmented, TONE_SOFT, type BossTone } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import {
  EMPTY_TRANSFERS,
  STOK_CACHE,
  formatStokQty,
  loadTransfersPage,
  runTransferAction,
  type TransferAction,
  type TransferRow,
  type TransferTab,
} from '@/lib/boss-stok-data'
import { cn } from '@/lib/utils'

const TAB_OPTIONS: TransferTab[] = ['Bekleyen', 'Yolda', 'Tamamlanan']

const TAB_CONFIG: Record<TransferTab, { icon: LucideIcon; tone: BossTone }> = {
  Bekleyen: { icon: Clock, tone: 'warn' },
  Yolda: { icon: Truck, tone: 'info' },
  Tamamlanan: { icon: CheckCircle2, tone: 'good' },
}

/** Transferde bu şubenin yapabileceği işlemler — bulutta `PATCH /api/stock/transfers`. */
const ACTION_COPY: Record<TransferAction, { button: string; title: string; body: string; confirm: string }> = {
  ship: {
    button: 'Sevk et',
    title: 'Transfer sevk edilsin mi?',
    body: 'Malzemeler çıkış deposunun stoğundan düşülür; e-irsaliye kullanıyorsanız sevk irsaliyesi de düzenlenir. Bu işlem geri alınamaz.',
    confirm: 'Evet, sevk et',
  },
  receive: {
    button: 'Teslim al',
    title: 'Transfer teslim alınsın mı?',
    body: 'Gönderilen miktarların tamamı bu şubenin deposuna girilir. Eksik ya da fazla gelen varsa teslim almayı yönetim panelinden miktar girerek yapın.',
    confirm: 'Evet, tamamını teslim al',
  },
  close_variance: {
    button: 'Farkı onayla',
    title: 'Teslim farkı onaylansın mı?',
    body: 'Teslim alınan miktarlar bu şubenin deposuna girilir ve transfer kapatılır. Gönderilenle teslim alınan arasındaki fark kayıtlarda kalır.',
    confirm: 'Evet, onayla ve kapat',
  },
}

function TransferCard({ transfer, onOpen }: { transfer: TransferRow; onOpen: () => void }) {
  const cfg = TAB_CONFIG[transfer.tab]
  const StatusIcon = cfg.icon

  return (
    <Card onClick={onOpen} aria-label={`${transfer.fromName} → ${transfer.toName} transferi, ayrıntıyı aç`}>
      <div className="flex items-center gap-3.5">
        <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-[0.8rem]', TONE_SOFT[cfg.tone])}>
          <StatusIcon size={21} strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-1.5 text-[0.98rem] font-semibold leading-snug text-foreground">
            <span className="truncate">{transfer.fromName}</span>
            <ArrowRight size={15} className="shrink-0 text-muted-foreground" />
            <span className="truncate">{transfer.toName}</span>
          </p>
          <p className="mt-0.5 truncate text-[0.78rem] text-muted-foreground">
            {[transfer.direction, `${transfer.items.length} kalem`, transfer.shippedAt || transfer.createdAt]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <Pill tone={cfg.tone}>{transfer.statusLabel}</Pill>
      </div>
      {transfer.action ? (
        <p className="mt-3 text-[0.8rem] font-semibold text-primary">{ACTION_COPY[transfer.action].button} →</p>
      ) : null}
    </Card>
  )
}

function TransferSheet({
  transfer,
  onClose,
  onDone,
}: {
  transfer: TransferRow
  onClose: () => void
  onDone: () => void
}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const copy = transfer.action ? ACTION_COPY[transfer.action] : null

  async function run() {
    if (!transfer.action || busy) return
    setBusy(true)
    setError(null)
    const res = await runTransferAction(transfer.id, transfer.action)
    setBusy(false)
    if (res.ok) onDone()
    else {
      setConfirming(false)
      setError(res.error)
    }
  }

  const footer = !copy ? undefined : confirming ? (
    <div className="flex flex-col gap-2">
      <div className="rounded-xl bg-warning/12 px-3.5 py-2.5">
        <p className="text-[0.88rem] font-semibold text-foreground">{copy.title}</p>
        <p className="mt-1 text-[0.8rem] leading-snug text-ink-soft">{copy.body}</p>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirming(false)}
          className="min-h-[3rem] flex-1 rounded-xl bg-surface-2 text-[0.95rem] font-semibold text-foreground disabled:opacity-60"
        >
          Vazgeç
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run()}
          className="min-h-[3rem] flex-[1.4] rounded-xl bg-primary text-[0.95rem] font-semibold text-primary-foreground disabled:opacity-60"
        >
          {busy ? 'İşleniyor…' : copy.confirm}
        </button>
      </div>
    </div>
  ) : (
    <button
      type="button"
      onClick={() => {
        setError(null)
        setConfirming(true)
      }}
      className="min-h-[3rem] w-full rounded-xl bg-primary text-[0.95rem] font-semibold text-primary-foreground"
    >
      {copy.button}
    </button>
  )

  return (
    <BossMBottomSheet
      open
      title={`${transfer.fromName} → ${transfer.toName}`}
      subtitle={[transfer.direction ? `${transfer.direction} transfer` : '', transfer.statusLabel].filter(Boolean).join(' · ')}
      onClose={busy ? () => undefined : onClose}
      footer={footer}
    >
      <div className="flex flex-col gap-3 pb-2">
        {error ? (
          <p role="alert" className="rounded-xl bg-danger/10 px-3.5 py-2.5 text-[0.82rem] font-medium text-danger">
            {error}
          </p>
        ) : null}

        <ListGroup>
          {transfer.no ? <ListRow title="Transfer no" value={transfer.no} /> : null}
          <ListRow title="Oluşturulma" value={transfer.createdAt} />
          {transfer.shippedAt ? <ListRow title="Sevk" value={transfer.shippedAt} /> : null}
          {transfer.receivedAt ? <ListRow title="Teslim" value={transfer.receivedAt} /> : null}
          {transfer.despatchNo ? <ListRow title="İrsaliye no" value={transfer.despatchNo} /> : null}
        </ListGroup>

        {transfer.note ? (
          <p className="rounded-[0.7rem] bg-surface-2 px-3 py-2 text-[0.82rem] leading-snug text-ink-soft">
            {transfer.note}
          </p>
        ) : null}

        <div>
          <p className="mb-1.5 px-1 text-[0.78rem] font-medium text-muted-foreground">
            Malzemeler ({transfer.items.length})
          </p>
          {transfer.items.length === 0 ? (
            <p className="rounded-2xl bg-card px-4 py-3 text-[0.84rem] text-muted-foreground">Bu transferde kalem yok.</p>
          ) : (
            <ListGroup>
              {transfer.items.map((item) => {
                const short = item.receivedQty != null && Math.abs(item.receivedQty - item.qty) > 1e-9
                return (
                  <ListRow
                    key={item.id}
                    title={item.name}
                    subtitle={
                      item.receivedQty != null
                        ? `Teslim alınan ${formatStokQty(item.receivedQty)} ${item.unit}`
                        : undefined
                    }
                    value={`${formatStokQty(item.qty)} ${item.unit}`}
                    valueSub={
                      short ? (
                        <span className="text-danger">
                          Fark {formatStokQty((item.receivedQty ?? 0) - item.qty)} {item.unit}
                        </span>
                      ) : undefined
                    }
                  />
                )
              })}
            </ListGroup>
          )}
        </div>
      </div>
    </BossMBottomSheet>
  )
}

export default function BossMStokTransferlerPage() {
  const { data, loading } = useBossLoad(loadTransfersPage, EMPTY_TRANSFERS, {
    cacheKey: STOK_CACHE.transferler,
    ttlMs: 45_000,
  })
  const [activeTab, setActiveTab] = useState<TransferTab>('Bekleyen')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const counts: Record<TransferTab, number> = {
    Bekleyen: data.transfers.filter((t) => t.tab === 'Bekleyen').length,
    Yolda: data.transfers.filter((t) => t.tab === 'Yolda').length,
    Tamamlanan: data.transfers.filter((t) => t.tab === 'Tamamlanan').length,
  }
  const filtered = data.transfers.filter((t) => t.tab === activeTab)
  const selected = selectedId ? (data.transfers.find((t) => t.id === selectedId) ?? null) : null
  const singleBranch = !loading && data.source === 'api' && !data.multiBranch

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader title="Transferler" subtitle="Şubeler arası mal hareketi" showBack />

      {singleBranch ? (
        <BossMEmptyState
          icon={ArrowLeftRight}
          title="Bu işletmede transfer kullanılmıyor"
          description="Şubeler arası transfer yalnız çok şubeli işletmelerde kullanılır."
        />
      ) : (
        <>
          <Segmented<TransferTab>
            className="mx-4"
            value={activeTab}
            onChange={setActiveTab}
            options={TAB_OPTIONS.map((t) => ({ id: t, label: counts[t] > 0 ? `${t} (${counts[t]})` : t }))}
          />

          {loading ? (
            <div className="mx-4 flex flex-col gap-2.5">
              {[...Array(3)].map((_, i) => (
                <Bone key={i} className="h-[4.6rem] rounded-2xl" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <BossMEmptyState icon={ArrowLeftRight} title="Transfer yok" description="Bu durumda kayıt bulunmuyor." />
          ) : (
            <div className="mx-4 flex flex-col gap-2.5">
              {filtered.map((transfer) => (
                <TransferCard key={transfer.id} transfer={transfer} onOpen={() => setSelectedId(transfer.id)} />
              ))}
            </div>
          )}
        </>
      )}

      {selected ? (
        <TransferSheet
          key={selected.id}
          transfer={selected}
          onClose={() => setSelectedId(null)}
          onDone={() => setSelectedId(null)}
        />
      ) : null}
    </main>
  )
}
