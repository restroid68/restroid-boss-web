'use client'

import { useEffect, useState } from 'react'
import {
  ArrowDownCircle,
  ArrowLeftRight,
  ArrowUpCircle,
  Building2,
  CreditCard,
  Inbox,
  List as ListIcon,
  MinusCircle,
  Plus,
  Receipt,
  Scale,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMSkeletonCard, BossMSkeletonList } from '@/components/boss/BossMSkeleton'
import { BossMSearchCreate } from '@/components/boss/BossMSearchCreate'
import { ListGroup, ListRow, SectionTitle, TONE_SOFT, UpdatedAt, type BossTone } from '@/components/boss/ui'
import type { Account } from '@/lib/boss-mock'
import { loadKasaDashboard } from '@/lib/boss-p0-data'
import { DEFAULT_HAREKET_FILTERS, fetchHareketler, hareketTitle, type HareketItem } from '@/lib/boss-hareketler'
import { onNativeSession, readNativeSession } from '@/lib/boss-bridge'
import { formatBossDateTime } from '@/lib/boss-wall-clock'
import { createFinanceAccount } from '@/lib/boss-page-data'
import { formatMoneyTR, liraTR, parseDisplayMoneyTR, withCurrencyTR } from '@/lib/boss-money'
import { bossHaptic } from '@/lib/boss-haptic'
import { useBossLoad } from '@/hooks/use-boss-load'
import { cn } from '@/lib/utils'

const accountIcons: Record<Account['type'], LucideIcon> = {
  cash: Wallet,
  bank: Building2,
  pos: CreditCard,
}

const ACCOUNT_KIND: Record<Account['type'], string> = {
  cash: 'Nakit kasa',
  bank: 'Banka hesabı',
  pos: 'Kart cihazı',
}

const ACTIONS: Array<{ key: string; label: string; icon: LucideIcon; tone: BossTone }> = [
  { key: 'giris', label: 'Para girişi', icon: ArrowDownCircle, tone: 'good' },
  { key: 'cikis', label: 'Para çıkışı', icon: ArrowUpCircle, tone: 'bad' },
  { key: 'gider', label: 'Gider', icon: Receipt, tone: 'warn' },
  { key: 'transfer', label: 'Transfer', icon: ArrowLeftRight, tone: 'info' },
]

function KasaAccountMovements({ accountId }: { accountId: string }) {
  const [state, setState] = useState<{ loading: boolean; error: string | null; items: HareketItem[]; total: number }>({
    loading: true,
    error: null,
    items: [],
    total: 0,
  })

  useEffect(() => {
    let alive = true
    const run = async () => {
      if (!readNativeSession()?.token) return
      setState((s) => ({ ...s, loading: true, error: null }))
      const res = await fetchHareketler({ ...DEFAULT_HAREKET_FILTERS, accountId }, 1, 8)
      if (!alive) return
      if (!res.ok) setState({ loading: false, error: res.error, items: [], total: 0 })
      else setState({ loading: false, error: null, items: res.data.items, total: res.data.total })
    }
    void run()
    const off = onNativeSession(() => void run())
    return () => {
      alive = false
      off()
    }
  }, [accountId])

  const allHref = `/boss-m/kasa/hareketler${accountId ? `?accountId=${encodeURIComponent(accountId)}` : ''}`

  if (state.loading) {
    return <BossMSkeletonList rows={4} />
  }
  if (state.error) {
    return (
      <div className="mx-4 rounded-2xl bg-danger/10 px-4 py-4 text-[0.86rem] text-danger" role="alert">
        Hareketler yüklenemedi: {state.error}{' '}
        <Link href={allHref} className="font-semibold underline">
          Hareketler sayfasını aç
        </Link>
      </div>
    )
  }
  if (state.items.length === 0) {
    return (
      <div className="mx-4 rounded-2xl bg-card px-4 py-6 text-center text-[0.86rem] text-muted-foreground">
        Bu hesapta henüz hareket yok.
      </div>
    )
  }

  return (
    <ListGroup className="mx-4">
      {state.items.map((h) => (
        <ListRow
          key={h.id}
          icon={h.direction === 'in' ? ArrowDownCircle : h.direction === 'out' ? ArrowUpCircle : MinusCircle}
          iconTone={h.direction === 'in' ? 'good' : h.direction === 'out' ? 'bad' : 'neutral'}
          title={hareketTitle(h)}
          subtitle={[formatBossDateTime(h.occurredAt), h.description || h.posCount > 1 ? h.typeLabel : '', accountId ? '' : h.accountName].filter(Boolean).join(' · ')}
          value={`${h.direction === 'in' ? '+' : h.direction === 'out' ? '−' : ''}${liraTR(h.amount, h.amount % 1 === 0 ? 0 : 2)}`}
          valueTone={h.direction === 'in' ? 'good' : h.direction === 'out' ? 'bad' : 'neutral'}
          href={allHref}
          chevron={false}
        />
      ))}
      <ListRow
        icon={ListIcon}
        iconTone="primary"
        title="Tüm hareketleri gör"
        subtitle={state.total > state.items.length ? `${state.total.toLocaleString('tr-TR')} hareket · ara, filtrele, düzenle` : 'Ara, filtrele, düzenle'}
        href={allHref}
      />
    </ListGroup>
  )
}

export default function BossMCashPage() {
  // Boş başlangıç — yüklenene kadar skeleton gösterilir, mock hesap/hareket yok
  const { data, loading, setData, reload, updatedAt, refreshing } = useBossLoad(
    loadKasaDashboard,
    { accounts: [], source: 'mock' },
    { cacheKey: 'page:kasa', ttlMs: 20_000 },
  )
  const accounts = data.accounts
  const [selectedId, setSelectedId] = useState<string>('')
  const [showNewAccount, setShowNewAccount] = useState(false)
  const [addingAccount, setAddingAccount] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)

  const activeId =
    (selectedId && accounts.some((a) => a.id === selectedId) ? selectedId : accounts[0]?.id) || ''

  useEffect(() => {
    setSelectedId((prev) => {
      if (prev && accounts.some((a) => a.id === prev)) return prev
      return accounts[0]?.id || ''
    })
  }, [accounts])

  async function handleAddAccount(name: string) {
    setAddingAccount(true)
    setAddError(null)
    const res = await createFinanceAccount({ name, type: 'cash' })
    setAddingAccount(false)
    if (!res.ok || !res.account) {
      setAddError(res.error || 'Hesap eklenemedi')
      return null
    }
    setData({
      accounts: [...accounts, res.account],
      source: 'api',
    })
    setSelectedId(res.account.id)
    setShowNewAccount(false)
    void reload()
    return { id: res.account.id, label: res.account.name }
  }

  const newAccountForm = (
    <div className="flex flex-col gap-2 px-4">
      <BossMSearchCreate
        items={accounts.map((a) => ({ id: a.id, label: a.name }))}
        valueId=""
        placeholder={addingAccount ? 'Ekleniyor…' : 'Yeni hesap adı'}
        onSelect={(item) => {
          setSelectedId(item.id)
          setShowNewAccount(false)
        }}
        onCreate={handleAddAccount}
        createLabel="Hesap ekle"
        emptyHint="Adını yazıp «Yeni ekle»ye basın"
      />
      {addError ? (
        <p className="rounded-xl bg-danger/10 px-3 py-2 text-[0.84rem] text-danger" role="alert">
          {addError}
        </p>
      ) : null}
    </div>
  )

  if (loading) {
    return (
      <main className="flex flex-col gap-3.5 pb-8">
        <BossMPageHeader title="Kasa ve banka" showBack />
        <BossMSkeletonCard />
        <BossMSkeletonList rows={4} />
      </main>
    )
  }

  const account = accounts.find((a) => a.id === activeId) ?? accounts[0]
  if (!account) {
    return (
      <main className="flex flex-col gap-3.5 pb-8">
        <BossMPageHeader title="Kasa ve banka" showBack />
        <BossMEmptyState
          icon={Inbox}
          title="Henüz hesap yok"
          description="İlk kasa veya banka hesabınızı aşağıdan ekleyin."
        />
        {newAccountForm}
      </main>
    )
  }

  // Tek para birimi varsa toplamı göster; karışıksa toplam yanıltıcı olur.
  const currencies = new Set(accounts.map((a) => a.currency || '₺'))
  const singleCurrency = currencies.size === 1
  const total = accounts.reduce((sum, a) => sum + parseDisplayMoneyTR(a.balance), 0)
  const currency = account.currency || '₺'
  const hareketHref = (type?: string) =>
    `/boss-m/kasa/hareket?${type ? `type=${type}&` : ''}accountId=${encodeURIComponent(activeId)}`

  return (
    <main className="flex flex-col gap-3.5 pb-8">
      <BossMPageHeader title="Kasa ve banka" showBack />

      <div className="mx-4 rounded-2xl bg-card p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[0.84rem] text-muted-foreground">
            {singleCurrency && accounts.length > 1 ? 'Toplam bakiye' : account.name}
          </p>
          <UpdatedAt at={updatedAt} refreshing={refreshing} />
        </div>
        <p className="mt-1 text-right text-[2.3rem] font-bold leading-tight tracking-tight tabular-nums text-foreground">
          {withCurrencyTR(singleCurrency && accounts.length > 1 ? formatMoneyTR(total, 2) : account.balance, currency)}
        </p>
        {singleCurrency && accounts.length > 1 ? (
          <p className="mt-0.5 text-right text-[0.8rem] text-muted-foreground">{accounts.length} hesabın toplamı</p>
        ) : null}

        <Link
          href={hareketHref()}
          prefetch
          onClick={() => bossHaptic('light')}
          className="boss-press mt-4 flex min-h-[3.1rem] items-center justify-center gap-2 rounded-xl bg-primary text-[0.95rem] font-semibold text-primary-foreground"
        >
          <Plus size={19} strokeWidth={2.4} />
          Gelir / gider ekle
        </Link>

        <div className="mt-3 grid grid-cols-4 gap-2">
          {ACTIONS.map((a) => (
            <Link
              key={a.key}
              href={hareketHref(a.key)}
              prefetch
              onClick={() => bossHaptic('light')}
              className="boss-press flex flex-col items-center gap-1.5 rounded-xl py-1.5"
            >
              <span className={cn('flex h-11 w-11 items-center justify-center rounded-full', TONE_SOFT[a.tone])}>
                <a.icon size={20} strokeWidth={2} />
              </span>
              <span className="text-center text-[0.72rem] font-medium leading-tight text-ink-soft">{a.label}</span>
            </Link>
          ))}
        </div>
      </div>

      <div>
        <SectionTitle
          action={
            <button
              type="button"
              onClick={() => setShowNewAccount((v) => !v)}
              className="!min-h-0 text-[0.8rem] font-semibold text-primary"
            >
              {showNewAccount ? 'Vazgeç' : 'Hesap ekle'}
            </button>
          }
        >
          Hesaplar
        </SectionTitle>
        <ListGroup className="mx-4">
          {accounts.map((acc) => {
            return (
              <ListRow
                key={acc.id}
                icon={accountIcons[acc.type] ?? Wallet}
                iconTone="primary"
                title={acc.name}
                subtitle={ACCOUNT_KIND[acc.type]}
                value={withCurrencyTR(acc.balance, acc.currency)}
                valueSub="Hareketler"
                href={`/boss-m/kasa/hareketler?accountId=${encodeURIComponent(acc.id)}`}
              />
            )
          })}
        </ListGroup>
        {showNewAccount ? <div className="mt-3">{newAccountForm}</div> : null}
      </div>

      <div>
        <SectionTitle
          action={
            <Link
              href="/boss-m/kasa/hareketler"
              prefetch
              className="!min-h-0 text-[0.8rem] font-semibold text-primary"
            >
              Tümünü gör
            </Link>
          }
        >
          Son hareketler
        </SectionTitle>
        <KasaAccountMovements accountId="" />
      </div>

      <ListGroup className="mx-4">
        <ListRow
          icon={Scale}
          iconTone="warn"
          title="Nakit vardiyalar"
          subtitle="Çekmece teslimi, kasa açığı ve fazlası"
          href="/boss-m/raporlar/vardiya"
        />
      </ListGroup>
    </main>
  )
}
