'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Receipt,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Wallet,
  Building2,
  CreditCard,
  Plus,
  HandCoins,
  type LucideIcon,
} from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMMoneyInput } from '@/components/boss/BossMMoneyInput'
import { BossMSearchCreate } from '@/components/boss/BossMSearchCreate'
import { ListGroup, ListRow, SectionTitle, TONE_SOFT, type BossTone } from '@/components/boss/ui'
import { HAREKET_TYPES } from '@/lib/boss-mock'
import type { HareketType } from '@/lib/boss-mock'
import { useBossLoad } from '@/hooks/use-boss-load'
import { useBossKeyboard } from '@/hooks/use-boss-keyboard'
import {
  loadAccountsPage,
  loadExpenseCategories,
  flattenExpenseCategoryOptions,
  insertExpenseCategoryChild,
  postCashMovement,
  createExpenseCategoryLookup,
  createFinanceAccount,
  type ExpenseCategoryOption,
} from '@/lib/boss-page-data'
import { parseMoneyTR, withCurrencyTR } from '@/lib/boss-money'
import { isoToLocalInput } from '@/lib/boss-hareketler'
import { bossHaptic } from '@/lib/boss-haptic'
import { cn } from '@/lib/utils'

const TYPE_META: Record<HareketType, { icon: LucideIcon; tone: BossTone; accent: string; title: string; hint: string }> = {
  giris: { icon: ArrowDownCircle, tone: 'good', accent: 'text-success', title: 'Para girişi', hint: 'Kasaya veya hesaba giren para' },
  cikis: { icon: ArrowUpCircle, tone: 'bad', accent: 'text-danger', title: 'Para çıkışı', hint: 'Kasadan veya hesaptan çıkan para' },
  gider: { icon: Receipt, tone: 'warn', accent: 'text-warning', title: 'Gider', hint: 'İşletme gideri; kategoriyle kaydedilir' },
  transfer: { icon: ArrowLeftRight, tone: 'info', accent: 'text-info', title: 'Transfer', hint: 'Bir hesaptan diğerine aktarım' },
}

const ACC_ICON = {
  cash: Wallet,
  bank: Building2,
  pos: CreditCard,
} as const

function readTypeFromUrl(): HareketType {
  if (typeof window === 'undefined') return 'giris'
  const t = new URLSearchParams(window.location.search).get('type') as HareketType | null
  return HAREKET_TYPES.some((x) => x.key === t) ? (t as HareketType) : 'giris'
}

function readAccountFromUrl(): string {
  if (typeof window === 'undefined') return ''
  return new URLSearchParams(window.location.search).get('accountId')?.trim() || ''
}

/** Personel kartından `?avans=<personel kimliği>&ad=<ad>` ile gelinir. */
function readAdvanceFromUrl(): { id: string; name: string } | null {
  if (typeof window === 'undefined') return null
  const p = new URLSearchParams(window.location.search)
  const id = p.get('avans')?.trim() || ''
  return id ? { id, name: p.get('ad')?.trim() || 'Personel' } : null
}

function nowLocalInput(): string {
  return isoToLocalInput(new Date().toISOString())
}

const FIELD_CLASS =
  'h-12 w-full min-w-0 rounded-xl bg-card px-3.5 text-[0.92rem] text-foreground outline-none ring-1 ring-border placeholder:text-muted-foreground/70 focus:ring-2 focus:ring-primary/45'

export default function BossMHareketPage() {
  const router = useRouter()
  const { keyboardOpen, keyboardInset } = useBossKeyboard()
  // Klavye yalnız tutar yazılırken öbür bölümleri gizler; kategori aramasında ve notta gizlemek
  // odaklanan alanı ekrandan kaldırıyordu (yazılamıyordu).
  const [amountFocused, setAmountFocused] = useState(false)
  const amountKeyboard = keyboardOpen && amountFocused

  const { data, loading, setData, reload } = useBossLoad(loadAccountsPage, {
    accounts: [],
    source: 'mock',
  })
  const accounts = data.accounts

  const [type, setType] = useState<HareketType>('giris')
  const [accountId, setAccountId] = useState('')
  const [rawAmount, setRawAmount] = useState('')
  const [note, setNote] = useState('')
  const [docNo, setDocNo] = useState('')
  /** İstanbul duvar saati; kullanıcı dokunmadıysa kayıt anı sunucuda «şimdi» olur. */
  const [when, setWhen] = useState('')
  const [whenTouched, setWhenTouched] = useState(false)
  const [advance, setAdvance] = useState<{ id: string; name: string } | null>(null)
  const [targetId, setTargetId] = useState('')
  const [categories, setCategories] = useState<ExpenseCategoryOption[]>([])
  const [catId, setCatId] = useState('')
  const [catLabel, setCatLabel] = useState('')
  const [childDraft, setChildDraft] = useState('')
  const [childBusy, setChildBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [addingAccount, setAddingAccount] = useState(false)
  const [showNewAccount, setShowNewAccount] = useState(false)

  const isAdvance = advance != null
  const meta = isAdvance
    ? { icon: HandCoins, tone: 'bad' as BossTone, accent: 'text-danger', title: 'Avans', hint: '' }
    : TYPE_META[type]
  const TypeIcon = meta.icon
  const isTransfer = !isAdvance && type === 'transfer'
  const isExpense = !isAdvance && type === 'gider'
  const whenInFuture = Boolean(whenTouched && when && when > nowLocalInput())

  const catItems = useMemo(() => flattenExpenseCategoryOptions(categories), [categories])

  const canSave =
    parseMoneyTR(rawAmount) > 0 &&
    !!accountId &&
    !saving &&
    !whenInFuture &&
    (!isExpense || !!catId) &&
    (!isTransfer || (!!targetId && targetId !== accountId))

  // Kaydet pasifken nedenini butonun üstünde söyle (yalnız tutar girildikten sonra; boş formda gürültü olmasın).
  const saveBlocker = !rawAmount.trim()
    ? null
    : parseMoneyTR(rawAmount) <= 0
      ? 'Geçerli bir tutar girin'
      : !accountId
        ? 'Hesap seçin'
        : isExpense && !catId
          ? 'Gider kategorisi seçin'
          : isTransfer && (!targetId || targetId === accountId)
            ? 'Hedef hesabı seçin'
            : whenInFuture
              ? 'İleri tarihli kayıt girilemez'
              : null

  useEffect(() => {
    const adv = readAdvanceFromUrl()
    setAdvance(adv)
    setType(adv ? 'cikis' : readTypeFromUrl())
    setWhen(nowLocalInput())
  }, [])

  useEffect(() => {
    if (!accounts.length) return
    const fromUrl = readAccountFromUrl()
    const currentOk = Boolean(accountId && accounts.some((a) => a.id === accountId))
    if (!currentOk) {
      const next =
        fromUrl && accounts.some((a) => a.id === fromUrl) ? fromUrl : accounts[0]!.id
      setAccountId(next)
      return
    }
    const alt = accounts.find((a) => a.id !== accountId)
    if (alt && (!targetId || targetId === accountId || !accounts.some((a) => a.id === targetId))) {
      setTargetId(alt.id)
    }
  }, [accounts, accountId, targetId])

  useEffect(() => {
    if (!isExpense) return
    let cancelled = false
    void loadExpenseCategories().then((cats) => {
      if (!cancelled) setCategories(cats)
    })
    return () => {
      cancelled = true
    }
  }, [isExpense])

  async function handleSave() {
    if (!canSave) return
    setSaving(true)
    setSaveError(null)
    const amount = parseMoneyTR(rawAmount)
    const fullNote = [note.trim(), docNo.trim() ? `Belge no: ${docNo.trim()}` : ''].filter(Boolean).join(' · ')
    const result = await postCashMovement({
      type: isAdvance ? 'avans' : type,
      accountId,
      amount,
      note: fullNote || undefined,
      occurredAt: whenTouched && when ? when : undefined,
      personnelId: advance?.id,
      targetAccountId: isTransfer ? targetId : undefined,
      expenseCategoryId: isExpense ? catId : undefined,
      expenseCategoryName: isExpense ? catLabel || undefined : undefined,
    })
    setSaving(false)
    if (!result.ok) {
      setSaveError(result.error || 'Kayıt başarısız')
      return
    }
    setSaved(true)
    setTimeout(() => router.back(), 1000)
  }

  async function handleAddAccount(name: string) {
    setAddingAccount(true)
    const res = await createFinanceAccount({ name, type: 'cash' })
    setAddingAccount(false)
    if (!res.ok || !res.account) {
      setSaveError(res.error || 'Hesap eklenemedi')
      return null
    }
    setData({
      accounts: [...accounts, res.account],
      source: 'api',
    })
    setAccountId(res.account.id)
    void reload()
    return { id: res.account.id, label: res.account.name }
  }

  const accountRows = (selected: string, onPick: (id: string) => void, exclude?: string) =>
    accounts
      .filter((a) => a.id !== exclude)
      .map((acc) => {
        const active = selected === acc.id
        return (
          <ListRow
            key={acc.id}
            icon={ACC_ICON[acc.type] ?? Wallet}
            iconTone={active ? 'primary' : 'neutral'}
            title={acc.name}
            subtitle={`Bakiye ${withCurrencyTR(acc.balance, acc.currency)}`}
            value={active ? <Check size={20} strokeWidth={2.6} className="text-primary" /> : undefined}
            chevron={false}
            onClick={() => onPick(acc.id)}
          />
        )
      })

  return (
    <main
      className="flex min-h-0 flex-1 flex-col"
      style={{ paddingBottom: keyboardOpen ? Math.max(keyboardInset - 24, 8) : 0 }}
    >
      <BossMPageHeader title={isAdvance ? 'Avans ver' : 'Gelir / gider ekle'} showBack />

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-none pb-4 pt-1">
        {/* İşlem türü — klavye açıkken gizli */}
        {isAdvance && !amountKeyboard ? (
          <section className="px-4">
            <div className="flex items-center gap-3 rounded-2xl bg-card px-4 py-3.5">
              <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', TONE_SOFT.bad)}>
                <HandCoins size={20} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[0.95rem] font-semibold text-foreground">{advance?.name}</p>
                <p className="text-[0.78rem] text-muted-foreground">
                  Avans seçtiğiniz hesaptan çıkar ve personelin cari hesabına işlenir.
                </p>
              </div>
            </div>
          </section>
        ) : null}

        {!amountKeyboard && !isAdvance && (
          <section className="px-4">
            <div className="grid grid-cols-4 gap-2 rounded-2xl bg-card p-2">
              {HAREKET_TYPES.map((t) => {
                const m = TYPE_META[t.key]
                const Ico = m.icon
                const active = type === t.key
                return (
                  <button
                    key={t.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      bossHaptic('selection')
                      setType(t.key)
                    }}
                    className={cn(
                      'flex flex-col items-center gap-1.5 rounded-xl py-2.5 transition-colors',
                      active ? TONE_SOFT[m.tone] : 'text-muted-foreground',
                    )}
                  >
                    <Ico size={24} strokeWidth={2} />
                    <span className="text-[0.76rem] font-semibold leading-none">{t.label}</span>
                  </button>
                )
              })}
            </div>
            <p className="mt-2 px-1 text-[0.8rem] text-muted-foreground">{meta.hint}</p>
          </section>
        )}

        <section
          className={cn('px-4', amountKeyboard && 'sticky top-0 z-10 bg-background/95 py-2 backdrop-blur-sm')}
          onFocus={() => setAmountFocused(true)}
          onBlur={() => setAmountFocused(false)}
        >
          <label htmlFor="hareket-tutar" className="boss-eyebrow mb-1.5 block px-1">
            Tutar
          </label>
          <BossMMoneyInput
            id="hareket-tutar"
            value={rawAmount}
            onChange={setRawAmount}
            accentClassName={rawAmount ? meta.accent : undefined}
          />
        </section>

        {/* Gider kategorisi tutarın hemen altında: hesap listesinin altında ekran dışında kalıp
            seçilmediği fark edilmiyordu, Kaydet de sebepsiz pasif görünüyordu. */}
        {isExpense && !amountKeyboard && (
          <section className="flex flex-col gap-3 px-4">
            <BossMSearchCreate
              label="Gider kategorisi"
              items={catItems}
              valueId={catId}
              valueLabel={catLabel}
              placeholder="Kategori ara veya yenisini ekle"
              onSelect={(item) => {
                setCatId(item.id)
                setCatLabel(item.label)
              }}
              onCreate={async (name) => {
                const created = await createExpenseCategoryLookup(name)
                if (!created) {
                  setSaveError('Kategori eklenemedi')
                  return null
                }
                setCategories((prev) => [
                  ...prev,
                  { id: created.id, name: created.label, children: [], subcategories: [] },
                ])
                return created
              }}
            />
            {catId ? (
              <div className="flex gap-2">
                <input
                  value={childDraft}
                  onChange={(e) => setChildDraft(e.target.value)}
                  placeholder="Alt kategori adı (isteğe bağlı)"
                  className="h-12 min-w-0 flex-1 rounded-xl bg-card px-3.5 text-[0.92rem] text-foreground outline-none ring-1 ring-border placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/45"
                />
                <button
                  type="button"
                  disabled={!childDraft.trim() || childBusy}
                  onClick={() => {
                    void (async () => {
                      const name = childDraft.trim()
                      if (!name || !catId) return
                      setChildBusy(true)
                      const created = await createExpenseCategoryLookup(name, catId)
                      setChildBusy(false)
                      if (!created) {
                        setSaveError('Alt kategori eklenemedi')
                        return
                      }
                      const child: ExpenseCategoryOption = {
                        id: created.id,
                        name,
                        children: [],
                        subcategories: [],
                      }
                      setCategories((prev) => insertExpenseCategoryChild(prev, catId, child))
                      setCatId(created.id)
                      setCatLabel(catLabel ? `${catLabel} → ${name}` : name)
                      setChildDraft('')
                    })()
                  }}
                  className="inline-flex h-12 shrink-0 items-center gap-1.5 rounded-xl bg-primary/10 px-3.5 text-[0.88rem] font-semibold text-primary disabled:opacity-40"
                >
                  <Plus size={17} />
                  Ekle
                </button>
              </div>
            ) : null}
          </section>
        )}

        {/* Hesap — klavye açıkken gizli */}
        {!amountKeyboard && (
          <section>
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
              {isTransfer ? 'Hangi hesaptan' : 'Hesap'}
            </SectionTitle>
            {loading ? (
              <div className="mx-4 h-28 rounded-2xl boss-skeleton" />
            ) : accounts.length === 0 ? (
              <div className="mx-4 rounded-2xl bg-card px-4 py-5 text-center text-[0.86rem] text-muted-foreground">
                Henüz hesap yok. Sağ üstten «Hesap ekle»ye basın.
              </div>
            ) : (
              <ListGroup className="mx-4">{accountRows(accountId, setAccountId)}</ListGroup>
            )}
            {showNewAccount ? (
              <div className="mt-3 px-4">
                <BossMSearchCreate
                  items={accounts.map((a) => ({ id: a.id, label: a.name }))}
                  valueId=""
                  placeholder={addingAccount ? 'Ekleniyor…' : 'Yeni hesap adı'}
                  onSelect={(item) => {
                    setAccountId(item.id)
                    setShowNewAccount(false)
                  }}
                  onCreate={async (name) => {
                    const created = await handleAddAccount(name)
                    if (created) setShowNewAccount(false)
                    return created
                  }}
                  createLabel="Hesap ekle"
                  emptyHint="Adını yazıp «Yeni ekle»ye basın"
                />
              </div>
            ) : null}
          </section>
        )}

        {isTransfer && !amountKeyboard && !loading && (
          <section>
            <SectionTitle>Hangi hesaba</SectionTitle>
            {accounts.length < 2 ? (
              <div className="mx-4 rounded-2xl bg-card px-4 py-5 text-center text-[0.86rem] text-muted-foreground">
                Transfer için en az iki hesap gerekir.
              </div>
            ) : (
              <ListGroup className="mx-4">{accountRows(targetId, setTargetId, accountId)}</ListGroup>
            )}
          </section>
        )}

        {!amountKeyboard && (
          <section className="flex flex-col gap-3 px-4">
            <div>
              <label htmlFor="hareket-tarih" className="boss-eyebrow mb-1.5 block px-1">
                Tarih ve saat
              </label>
              <input
                id="hareket-tarih"
                type="datetime-local"
                value={when}
                max={nowLocalInput()}
                onChange={(e) => {
                  setWhen(e.target.value)
                  setWhenTouched(Boolean(e.target.value))
                }}
                className={FIELD_CLASS}
              />
              <p className="mt-1 px-1 text-[0.76rem] text-muted-foreground">
                {whenTouched
                  ? 'Hareket seçtiğiniz tarihle kaydedilir.'
                  : 'Değiştirmezseniz kaydettiğiniz an yazılır. Geçmiş tarihli kayıt için değiştirin.'}
              </p>
            </div>
            <div>
              <label htmlFor="hareket-belge" className="boss-eyebrow mb-1.5 block px-1">
                Belge no
              </label>
              <input
                id="hareket-belge"
                value={docNo}
                onChange={(e) => setDocNo(e.target.value.slice(0, 40))}
                placeholder="Fiş / fatura numarası (isteğe bağlı)"
                autoComplete="off"
                className={FIELD_CLASS}
              />
              <p className="mt-1 px-1 text-[0.76rem] text-muted-foreground">Açıklamanın sonuna eklenir.</p>
            </div>
          </section>
        )}

        {!amountKeyboard && (
          <section className="px-4">
            <label htmlFor="hareket-not" className="boss-eyebrow mb-1.5 block px-1">
              Not
            </label>
            <textarea
              id="hareket-not"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Açıklama (isteğe bağlı)"
              rows={2}
              className="w-full resize-none rounded-2xl bg-card px-4 py-3 text-[0.92rem] text-foreground outline-none ring-1 ring-border placeholder:text-muted-foreground/70 focus:ring-2 focus:ring-primary/45"
            />
          </section>
        )}

        {saveError && (
          <p className="mx-4 rounded-xl bg-danger/10 px-3.5 py-2.5 text-[0.86rem] text-danger" role="alert">
            {saveError}
          </p>
        )}
      </div>

      <div className={cn('bg-background/90 px-4 pt-2.5 backdrop-blur-xl', keyboardOpen ? 'pb-3' : 'pb-5')}>
        {saveBlocker && !saved && !saving ? (
          <p className="mb-2 px-1 text-center text-[0.8rem] text-muted-foreground" role="status">
            {saveBlocker}
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={!canSave}
          className={cn(
            'flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl text-[1rem] font-semibold transition-colors',
            saved
              ? 'bg-success text-success-foreground'
              : canSave
                ? 'boss-press bg-primary text-primary-foreground'
                : 'cursor-not-allowed bg-surface-2 text-muted-foreground',
          )}
        >
          {saved ? (
            <>
              <CheckCircle2 size={21} />
              Kaydedildi
            </>
          ) : saving ? (
            'Kaydediliyor…'
          ) : (
            <>
              <TypeIcon size={21} strokeWidth={2} />
              {meta.title} kaydet
            </>
          )}
        </button>
      </div>
    </main>
  )
}
