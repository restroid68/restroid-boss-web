'use client'

import { useEffect, useState } from 'react'
import {
  ArrowDownCircle,
  ArrowLeftRight,
  ArrowUpCircle,
  Building2,
  CreditCard,
  Check,
  Inbox,
  List as ListIcon,
  Pencil,
  Trash2,
  MinusCircle,
  Plus,
  Receipt,
  Scale,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMSkeletonCard, BossMSkeletonList } from '@/components/boss/BossMSkeleton'
import { ListGroup, ListRow, SectionTitle, Segmented, TONE_SOFT, UpdatedAt, type BossTone } from '@/components/boss/ui'
import type { Account } from '@/lib/boss-mock'
import { loadKasaDashboard } from '@/lib/boss-p0-data'
import { DEFAULT_HAREKET_FILTERS, fetchHareketler, hareketTitle, type HareketItem } from '@/lib/boss-hareketler'
import { onNativeSession, readNativeSession } from '@/lib/boss-bridge'
import { formatBossDateTime } from '@/lib/boss-wall-clock'
import { createFinanceAccount, deleteFinanceAccount, renameFinanceAccount } from '@/lib/boss-page-data'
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
  pos: 'Kredi kartı',
}

/** Panelin kabul ettiği hesap türleri (`POST /api/accounting/accounts`). */
type NewAccountType = 'cash' | 'bank' | 'card'

const INPUT_CLASS =
  'h-12 w-full min-w-0 rounded-xl bg-card px-3.5 text-[0.95rem] text-foreground outline-none ring-1 ring-border placeholder:text-muted-foreground/70 focus:ring-2 focus:ring-primary/45'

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
  const router = useRouter()
  const [showNewAccount, setShowNewAccount] = useState(false)
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState<NewAccountType>('cash')
  const [addingAccount, setAddingAccount] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  /** Hızlı işlem: birden çok hesap varsa önce hesap seçilir. `''` = tür seçilmeden «Gelir / gider ekle». */
  const [pickFor, setPickFor] = useState<string | null>(null)
  const [manageOpen, setManageOpen] = useState(false)
  const [editing, setEditing] = useState<Account | null>(null)
  const [editName, setEditName] = useState('')
  const [editBusy, setEditBusy] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const activeId =
    (selectedId && accounts.some((a) => a.id === selectedId) ? selectedId : accounts[0]?.id) || ''

  useEffect(() => {
    setSelectedId((prev) => {
      if (prev && accounts.some((a) => a.id === prev)) return prev
      return accounts[0]?.id || ''
    })
  }, [accounts])

  function openNewAccount() {
    setNewName('')
    setNewType('cash')
    setAddError(null)
    setShowNewAccount(true)
  }

  async function handleAddAccount() {
    const name = newName.trim()
    if (!name || addingAccount) return
    if (accounts.some((a) => a.name.trim().toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR'))) {
      setAddError('Bu adla bir hesap zaten var.')
      return
    }
    setAddingAccount(true)
    setAddError(null)
    const res = await createFinanceAccount({ name, type: newType })
    setAddingAccount(false)
    if (!res.ok || !res.account) {
      setAddError(res.error || 'Hesap eklenemedi')
      return
    }
    setData({
      accounts: [...accounts, res.account],
      source: 'api',
    })
    setSelectedId(res.account.id)
    setShowNewAccount(false)
    void reload()
  }

  function openEdit(acc: Account) {
    setManageOpen(false)
    setEditing(acc)
    setEditName(acc.name)
    setEditError(null)
    setConfirmDelete(false)
  }

  async function handleRename() {
    if (!editing || editBusy) return
    const name = editName.trim()
    if (!name) {
      setEditError('Hesap adı boş olamaz.')
      return
    }
    if (name === editing.name) {
      setEditing(null)
      return
    }
    setEditBusy(true)
    setEditError(null)
    const res = await renameFinanceAccount(editing.id, name)
    setEditBusy(false)
    if (!res.ok) {
      setEditError(res.error || 'Hesap adı değiştirilemedi.')
      return
    }
    setData({ accounts: accounts.map((a) => (a.id === editing.id ? { ...a, name } : a)), source: 'api' })
    setEditing(null)
    void reload()
  }

  async function handleDelete() {
    if (!editing || editBusy) return
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    setEditBusy(true)
    setEditError(null)
    const res = await deleteFinanceAccount(editing.id)
    setEditBusy(false)
    if (!res.ok) {
      setConfirmDelete(false)
      setEditError(res.error || 'Hesap silinemedi.')
      return
    }
    setData({ accounts: accounts.filter((a) => a.id !== editing.id), source: 'api' })
    setEditing(null)
    void reload()
  }

  const newAccountSheet = (
    <BossMBottomSheet
      open={showNewAccount}
      title="Yeni hesap"
      compact
      onClose={() => setShowNewAccount(false)}
      footer={
        <button
          type="button"
          disabled={!newName.trim() || addingAccount}
          onClick={() => void handleAddAccount()}
          className="min-h-[3rem] w-full rounded-xl bg-primary text-[0.95rem] font-semibold text-primary-foreground disabled:opacity-50"
        >
          {addingAccount ? 'Ekleniyor…' : 'Hesabı ekle'}
        </button>
      }
    >
      <div className="flex flex-col gap-3 pb-1">
        <div>
          <p className="boss-eyebrow mb-1.5 px-1">Hesap türü</p>
          <Segmented<NewAccountType>
            value={newType}
            onChange={setNewType}
            options={[
              { id: 'cash', label: 'Nakit' },
              { id: 'bank', label: 'Banka' },
              { id: 'card', label: 'Kredi kartı' },
            ]}
          />
        </div>
        <div>
          <label htmlFor="kasa-yeni-hesap" className="boss-eyebrow mb-1.5 block px-1">
            Hesap adı
          </label>
          <input
            id="kasa-yeni-hesap"
            value={newName}
            onChange={(e) => setNewName(e.target.value.slice(0, 60))}
            placeholder={newType === 'cash' ? 'Örn. Yedek kasa' : newType === 'bank' ? 'Örn. İş Bankası vadesiz' : 'Örn. Şirket kartı'}
            autoComplete="off"
            className={INPUT_CLASS}
          />
        </div>
        <p className="px-1 text-[0.76rem] leading-snug text-muted-foreground">
          Hesap sıfır bakiyeyle açılır. Açılış bakiyesi ve banka bilgileri panelden girilir.
        </p>
        {addError ? (
          <p className="rounded-xl bg-danger/10 px-3 py-2 text-[0.84rem] text-danger" role="alert">
            {addError}
          </p>
        ) : null}
      </div>
    </BossMBottomSheet>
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
          description="İlk kasa veya banka hesabınızı ekleyin."
        />
        <button
          type="button"
          onClick={openNewAccount}
          className="boss-press mx-4 flex min-h-[3.1rem] items-center justify-center gap-2 rounded-xl bg-primary text-[0.95rem] font-semibold text-primary-foreground"
        >
          <Plus size={19} strokeWidth={2.4} />
          Hesap ekle
        </button>
        {newAccountSheet}
      </main>
    )
  }

  // Tek para birimi varsa toplamı göster; karışıksa toplam yanıltıcı olur.
  const currencies = new Set(accounts.map((a) => a.currency || '₺'))
  const singleCurrency = currencies.size === 1
  const total = accounts.reduce((sum, a) => sum + parseDisplayMoneyTR(a.balance), 0)
  const currency = account.currency || '₺'
  const hareketHref = (type?: string, accountId: string = activeId) =>
    `/boss-m/kasa/hareket?${type ? `type=${type}&` : ''}accountId=${encodeURIComponent(accountId)}`
  /** Tek hesap varsa doğrudan forma; birden çoksa önce «hangi hesap» sorulur. */
  const startMovement = (type: string) => {
    bossHaptic('light')
    if (accounts.length > 1) setPickFor(type)
    else router.push(hareketHref(type || undefined))
  }
  const pickAction = ACTIONS.find((a) => a.key === pickFor)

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

        <button
          type="button"
          onClick={() => startMovement('')}
          className="boss-press mt-4 flex min-h-[3.1rem] w-full items-center justify-center gap-2 rounded-xl bg-primary text-[0.95rem] font-semibold text-primary-foreground"
        >
          <Plus size={19} strokeWidth={2.4} />
          Gelir / gider ekle
        </button>

        <div className="mt-3 grid grid-cols-4 gap-2">
          {ACTIONS.map((a) => (
            <button
              key={a.key}
              type="button"
              onClick={() => startMovement(a.key)}
              className="boss-press flex flex-col items-center gap-1.5 rounded-xl py-1.5"
            >
              <span className={cn('flex h-11 w-11 items-center justify-center rounded-full', TONE_SOFT[a.tone])}>
                <a.icon size={20} strokeWidth={2} />
              </span>
              <span className="text-center text-[0.72rem] font-medium leading-tight text-ink-soft">{a.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div>
        <SectionTitle
          action={
            <span className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setManageOpen(true)}
                className="!min-h-0 text-[0.8rem] font-semibold text-primary"
              >
                Düzenle
              </button>
              <button type="button" onClick={openNewAccount} className="!min-h-0 text-[0.8rem] font-semibold text-primary">
                Hesap ekle
              </button>
            </span>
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

      {newAccountSheet}

      <BossMBottomSheet
        open={pickFor != null}
        title="Hangi hesap?"
        subtitle={pickAction ? `${pickAction.label} bu hesaba işlenir` : 'Hareket bu hesaba işlenir'}
        onClose={() => setPickFor(null)}
      >
        <ListGroup>
          {accounts.map((acc) => (
            <ListRow
              key={acc.id}
              icon={accountIcons[acc.type] ?? Wallet}
              iconTone="primary"
              title={acc.name}
              subtitle={ACCOUNT_KIND[acc.type]}
              value={withCurrencyTR(acc.balance, acc.currency)}
              onClick={() => {
                const type = pickFor || undefined
                setPickFor(null)
                setSelectedId(acc.id)
                router.push(hareketHref(type, acc.id))
              }}
            />
          ))}
        </ListGroup>
      </BossMBottomSheet>

      <BossMBottomSheet
        open={manageOpen}
        title="Hesapları düzenle"
        subtitle="Adını değiştirmek ya da silmek için hesabı seçin"
        onClose={() => setManageOpen(false)}
      >
        <ListGroup>
          {accounts.map((acc) => (
            <ListRow
              key={acc.id}
              icon={accountIcons[acc.type] ?? Wallet}
              iconTone="primary"
              title={acc.name}
              subtitle={ACCOUNT_KIND[acc.type]}
              value={<Pencil size={17} className="text-muted-foreground" />}
              chevron={false}
              onClick={() => openEdit(acc)}
            />
          ))}
        </ListGroup>
      </BossMBottomSheet>

      <BossMBottomSheet
        open={editing != null}
        title="Hesabı düzenle"
        subtitle={editing ? ACCOUNT_KIND[editing.type] : undefined}
        compact
        onClose={() => (editBusy ? undefined : setEditing(null))}
        footer={
          <div className="flex gap-2.5">
            <button
              type="button"
              disabled={editBusy}
              onClick={() => void handleDelete()}
              className="flex min-h-[3rem] flex-1 items-center justify-center gap-2 rounded-xl bg-danger/10 text-[0.9rem] font-semibold text-danger disabled:opacity-50"
            >
              <Trash2 size={17} />
              {confirmDelete ? 'Silmeyi onayla' : 'Sil'}
            </button>
            <button
              type="button"
              disabled={editBusy || !editName.trim()}
              onClick={() => void handleRename()}
              className="flex min-h-[3rem] flex-[2] items-center justify-center gap-2 rounded-xl bg-primary text-[0.95rem] font-semibold text-primary-foreground disabled:opacity-50"
            >
              <Check size={18} />
              {editBusy ? 'Kaydediliyor…' : 'Kaydet'}
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-3 pb-1">
          <div>
            <label htmlFor="kasa-hesap-adi" className="boss-eyebrow mb-1.5 block px-1">
              Hesap adı
            </label>
            <input
              id="kasa-hesap-adi"
              value={editName}
              onChange={(e) => {
                setEditName(e.target.value.slice(0, 60))
                setConfirmDelete(false)
              }}
              autoComplete="off"
              className={INPUT_CLASS}
            />
          </div>
          <p className="px-1 text-[0.76rem] leading-snug text-muted-foreground">
            {confirmDelete
              ? 'Hesap kalıcı olarak silinecek. Onaylamak için «Silmeyi onayla»ya dokunun.'
              : 'Yalnız hiç hareketi olmayan hesap silinebilir. Hesap türü ve banka bilgileri panelden değiştirilir.'}
          </p>
          {editError ? (
            <p className="rounded-xl bg-danger/10 px-3 py-2 text-[0.84rem] text-danger" role="alert">
              {editError}
            </p>
          ) : null}
        </div>
      </BossMBottomSheet>
    </main>
  )
}
