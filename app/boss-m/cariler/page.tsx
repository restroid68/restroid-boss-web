'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpenCheck,
  Building2,
  Pencil,
  Plus,
  ReceiptText,
  Search,
  TriangleAlert,
  User,
  X,
} from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMContactButtons } from '@/components/boss/BossMContactButtons'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMSkeletonList } from '@/components/boss/BossMSkeleton'
import { BossMSwitch } from '@/components/boss/BossMSwitch'
import { Card, ChipRow, IconButton, ListGroup, ListRow, Segmented, UpdatedAt, type BossTone } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import {
  cariListCacheKey,
  createCari,
  loadCariListPage,
  loadCariOpenTotal,
  normalizeCariPhone,
  updateCari,
  type CariKind,
  type CariListPage,
  type CariListQuery,
  type CariOpenTotal,
  type CariRow,
  type CariSide,
  type CariSort,
} from '@/lib/boss-cari-data'
import { liraTR } from '@/lib/boss-money'
import { cn } from '@/lib/utils'

function moneyLabel(n: number): string {
  return liraTR(Math.abs(n), 2)
}

/** Panel defteri: artı = bize borçlu (alacağımız), eksi = biz borçluyuz. */
function balanceWords(balance: number): string {
  return balance > 0 ? 'alacağınız var' : 'borcunuz var'
}

function balanceTone(balance: number): BossTone {
  if (Math.abs(balance) < 0.009) return 'neutral'
  return balance > 0 ? 'good' : 'bad'
}

const TONE_CLASS: Record<'neutral' | 'good' | 'bad', string> = {
  neutral: 'text-foreground',
  good: 'text-success',
  bad: 'text-danger',
}

const INPUT_CLASS =
  'h-12 w-full min-w-0 rounded-xl bg-card px-3.5 text-[0.95rem] text-foreground outline-none ring-1 ring-border placeholder:text-muted-foreground/70 focus:ring-2 focus:ring-primary/45 disabled:opacity-60'

const SORT_OPTIONS: Array<{ id: CariSort; label: string }> = [
  { id: 'bakiye', label: 'Bakiye' },
  { id: 'ad', label: 'Ad' },
  { id: 'yeni', label: 'Son eklenen' },
]

function ekstreHref(cari: CariRow): string {
  const key = cari.type === 'musteri' ? 'customerId' : 'supplierId'
  return `/boss-m/cariler/hareketler?${key}=${encodeURIComponent(cari.id)}&ad=${encodeURIComponent(cari.name)}`
}

const EMPTY_PAGE: CariListPage = { rows: [], total: 0, page: 1, hasMore: false, source: 'mock' }
const EMPTY_TOTAL: CariOpenTotal = { amount: 0, count: 0, partial: false, source: 'mock' }

type FormState = { mode: 'create'; type: CariKind } | { mode: 'edit'; row: CariRow }

function CariForm({
  state,
  onClose,
  onSaved,
}: {
  state: FormState | null
  onClose: () => void
  onSaved: (row: CariRow) => void
}) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [hasAccount, setHasAccount] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const editRow = state?.mode === 'edit' ? state.row : null
  const type: CariKind = state ? (state.mode === 'edit' ? state.row.type : state.type) : 'musteri'

  useEffect(() => {
    if (!state) return
    setName(state.mode === 'edit' ? state.row.name : '')
    setPhone(state.mode === 'edit' ? state.row.phone : '')
    setHasAccount(true)
    setBusy(false)
    setError(null)
  }, [state])

  async function save() {
    if (!state || busy) return
    const cleanName = name.trim()
    if (!cleanName) {
      setError('Ad boş olamaz.')
      return
    }
    const phoneChanged = !editRow || phone.trim() !== editRow.phone
    const phone10 = phoneChanged ? normalizeCariPhone(phone) : ''
    if (phone10 === null) {
      setError('Telefonu 10 haneli yazın (ör. 0532 111 22 33) ya da boş bırakın.')
      return
    }
    setBusy(true)
    setError(null)
    const res = editRow
      ? await updateCari(editRow, {
          name: cleanName !== editRow.name ? cleanName : undefined,
          phone: phoneChanged ? phone10 : undefined,
        })
      : await createCari({ type, name: cleanName, phone: phone10, hasCurrentAccount: hasAccount })
    setBusy(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    onSaved(res.row)
  }

  const noun = type === 'musteri' ? 'müşteri' : 'tedarikçi'

  return (
    <BossMBottomSheet
      open={state != null}
      title={editRow ? 'Bilgileri düzenle' : type === 'musteri' ? 'Yeni müşteri' : 'Yeni tedarikçi'}
      subtitle={editRow ? (type === 'musteri' ? 'Müşteri' : 'Tedarikçi') : undefined}
      onClose={() => (busy ? undefined : onClose())}
      footer={
        <button
          type="button"
          disabled={busy || !name.trim()}
          onClick={() => void save()}
          className="min-h-[3rem] w-full rounded-xl bg-primary text-[0.95rem] font-semibold text-primary-foreground disabled:opacity-50"
        >
          {busy ? 'Kaydediliyor…' : editRow ? 'Kaydet' : `${type === 'musteri' ? 'Müşteriyi' : 'Tedarikçiyi'} ekle`}
        </button>
      }
    >
      <div className="flex flex-col gap-3 pb-1">
        <div>
          <label htmlFor="cari-ad" className="boss-eyebrow mb-1.5 block px-1">
            {editRow?.appLocked ? 'Sizde görünen ad' : 'Ad'}
          </label>
          <input
            id="cari-ad"
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, 120))}
            placeholder={type === 'musteri' ? 'Ad soyad ya da firma' : 'Firma adı'}
            autoComplete="off"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label htmlFor="cari-telefon" className="boss-eyebrow mb-1.5 block px-1">
            Telefon
          </label>
          <input
            id="cari-telefon"
            type="tel"
            inputMode="tel"
            value={phone}
            disabled={Boolean(editRow?.appLocked)}
            onChange={(e) => setPhone(e.target.value.slice(0, 20))}
            placeholder="05xx xxx xx xx (isteğe bağlı)"
            autoComplete="off"
            className={INPUT_CLASS}
          />
          {editRow?.appLocked ? (
            <p className="mt-1 px-1 text-[0.76rem] text-muted-foreground">
              Bu müşteri uygulamadan kendi hesabıyla kayıtlı; telefonu yalnız kendisi değiştirebilir.
            </p>
          ) : null}
        </div>
        {!editRow && type === 'musteri' ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-card px-4 py-3">
            <div className="min-w-0">
              <p className="text-[0.92rem] font-medium text-foreground">Cari hesap aç</p>
              <p className="text-[0.76rem] text-muted-foreground">Açık hesap satışı ve tahsilat takibi için</p>
            </div>
            <BossMSwitch checked={hasAccount} onChange={setHasAccount} aria-label="Cari hesap aç" />
          </div>
        ) : null}
        <p className="px-1 text-[0.76rem] leading-snug text-muted-foreground">
          Adres, vergi bilgisi ve açılış bakiyesi gibi öbür alanlar panelden girilir; burada yeni {noun} kartı
          yalnız ad ve telefonla açılır.
        </p>
        {error ? (
          <p className="rounded-xl bg-danger/10 px-3 py-2 text-[0.84rem] text-danger" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </BossMBottomSheet>
  )
}

function CariDetail({
  cari,
  onEdit,
  onChanged,
}: {
  cari: CariRow
  onEdit: () => void
  onChanged: (row: CariRow) => void
}) {
  const hasBook = cari.hasCurrentAccount
  const zero = Math.abs(cari.balance) < 0.009
  const tone = balanceTone(cari.balance) as 'neutral' | 'good' | 'bad'
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function openAccount() {
    if (opening) return
    setOpening(true)
    setError(null)
    const res = await updateCari(cari, { hasCurrentAccount: true })
    setOpening(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    onChanged(res.row)
  }

  return (
    <div className="flex flex-col gap-3 pb-2">
      <Card>
        <p className="text-[0.8rem] text-muted-foreground">Güncel bakiye</p>
        {hasBook ? (
          <>
            <p className={cn('mt-0.5 text-[2rem] font-bold leading-tight tabular-nums', TONE_CLASS[tone])}>
              {moneyLabel(cari.balance)}
            </p>
            <p className="mt-0.5 text-[0.84rem] text-muted-foreground">
              {zero ? 'Açık bakiye yok' : balanceWords(cari.balance)}
            </p>
          </>
        ) : (
          <p className="mt-1 text-[1rem] font-semibold text-muted-foreground">Cari hesap açılmamış</p>
        )}
      </Card>

      {cari.dialDigits ? <BossMContactButtons dialDigits={cari.dialDigits} display={cari.phone} /> : null}

      {hasBook ? (
        <ListGroup>
          <ListRow
            icon={ReceiptText}
            iconTone="primary"
            title="Hesap ekstresi"
            subtitle="Tüm hareketler, tarih ve tür filtresi, düzenle / sil"
            href={ekstreHref(cari)}
          />
          <ListRow
            icon={cari.type === 'musteri' ? ArrowDownLeft : ArrowUpRight}
            iconTone={cari.type === 'musteri' ? 'good' : 'warn'}
            title={cari.type === 'musteri' ? 'Tahsilat al' : 'Ödeme yap'}
            subtitle={
              cari.type === 'musteri'
                ? 'Kasaya / bankaya giren tahsilatı kaydet'
                : 'Kasadan / bankadan yapılan ödemeyi kaydet'
            }
            href={`${ekstreHref(cari)}&islem=1`}
          />
        </ListGroup>
      ) : (
        <ListGroup>
          <ListRow
            icon={BookOpenCheck}
            iconTone="good"
            title={opening ? 'Cari hesap açılıyor…' : 'Cari hesap aç'}
            subtitle="Açık hesap satışı ve tahsilat bu müşteri adına izlenir"
            onClick={() => void openAccount()}
          />
        </ListGroup>
      )}

      <ListGroup>
        <ListRow
          icon={Pencil}
          iconTone="neutral"
          title="Bilgileri düzenle"
          subtitle={cari.phone ? `Ad · ${cari.phone}` : 'Ad ve telefon'}
          onClick={onEdit}
        />
      </ListGroup>

      {error ? (
        <p className="rounded-xl bg-danger/10 px-3 py-2 text-[0.84rem] text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export default function BossMCarilerPage() {
  const [segment, setSegment] = useState<CariKind>('musteri')
  const [queryText, setQueryText] = useState('')
  const [q, setQ] = useState('')
  const [side, setSide] = useState<CariSide>('')
  const [sort, setSort] = useState<CariSort>('bakiye')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  /** Listeden düşse bile (süzgeç / yenileme) açık kartın son hâli. */
  const [selectedCopy, setSelectedCopy] = useState<CariRow | null>(null)
  /** Az önce kaydedilen kart: liste sunucudan yenilenene kadar eski satırın yerine gösterilir. */
  const [saved, setSaved] = useState<CariRow | null>(null)
  const [form, setForm] = useState<FormState | null>(null)

  // Arama sunucuda yapılır: yazma bitince (kısa bekleme) tek istek.
  useEffect(() => {
    const next = queryText.trim().length >= 2 ? queryText.trim() : ''
    if (next === q) return
    const t = setTimeout(() => setQ(next), 400)
    return () => clearTimeout(t)
  }, [queryText, q])

  const filter = useMemo<CariListQuery>(() => ({ type: segment, q, side, sort }), [segment, q, side, sort])
  const listKey = cariListCacheKey(filter)
  const loader = useCallback(() => loadCariListPage(filter, 1), [filter])
  const first = useBossLoad(loader, EMPTY_PAGE, { cacheKey: listKey, ttlMs: 30_000, persist: !q })

  const totalLoader = useCallback(() => loadCariOpenTotal(segment), [segment])
  const openTotal = useBossLoad(totalLoader, EMPTY_TOTAL, {
    cacheKey: `page:cariler:toplam:${segment}`,
    ttlMs: 60_000,
  })

  // Sonraki sayfalar yalnız «Daha fazla yükle» ile çekilir; ilk sayfa yenilenince sıfırlanır.
  const [more, setMore] = useState<{ rows: CariRow[]; page: number; hasMore: boolean } | null>(null)
  const [moreBusy, setMoreBusy] = useState(false)
  const [moreError, setMoreError] = useState<string | null>(null)
  useEffect(() => {
    setMore(null)
    setMoreError(null)
    setSaved(null)
  }, [first.data])

  async function loadMore() {
    if (moreBusy) return
    const nextPage = (more?.page ?? 1) + 1
    setMoreBusy(true)
    setMoreError(null)
    try {
      const res = await loadCariListPage(filter, nextPage)
      setMore((prev) => ({ rows: [...(prev?.rows ?? []), ...res.rows], page: nextPage, hasMore: res.hasMore }))
    } catch (e) {
      setMoreError(e instanceof Error && e.message ? e.message : 'Devamı yüklenemedi.')
    } finally {
      setMoreBusy(false)
    }
  }

  const hasMore = more ? more.hasMore : first.data.hasMore
  const rows = useMemo(() => {
    const seen = new Set<string>()
    const all: CariRow[] = []
    for (const r of [...first.data.rows, ...(more?.rows ?? [])]) {
      if (r.type !== segment || seen.has(r.id)) continue
      seen.add(r.id)
      all.push(saved && saved.id === r.id ? saved : r)
    }
    if (sort === 'bakiye') {
      all.sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance) || a.name.localeCompare(b.name, 'tr'))
    }
    return all
  }, [first.data.rows, more, segment, sort, saved])

  const selected = selectedId ? rows.find((r) => r.id === selectedId) ?? selectedCopy : null
  const totalAmount = openTotal.data.amount
  const zeroTotal = totalAmount < 0.009
  const filtered = Boolean(q || side)
  const loadingList = first.loading && first.data.source !== 'api'

  const sideOptions: Array<{ id: CariSide; label: string }> = [
    { id: '', label: 'Tümü' },
    { id: 'debtor', label: segment === 'musteri' ? 'Borçlu müşteriler' : 'Bize borçlular' },
    { id: 'creditor', label: segment === 'musteri' ? 'Alacaklı müşteriler' : 'Borçlu olduklarımız' },
  ]

  return (
    <main className="flex flex-col gap-3.5 pb-8">
      <BossMPageHeader
        title="Cariler"
        showBack
        trailing={
          <IconButton
            icon={Plus}
            label={segment === 'musteri' ? 'Müşteri ekle' : 'Tedarikçi ekle'}
            onClick={() => setForm({ mode: 'create', type: segment })}
          />
        }
      />

      <Segmented
        className="mx-4"
        options={[
          { id: 'musteri', label: 'Müşteriler' },
          { id: 'tedarikci', label: 'Tedarikçiler' },
        ]}
        value={segment}
        onChange={(next) => {
          setSegment(next)
          setSide('')
        }}
      />

      <Card className="mx-4 !p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[0.84rem] text-muted-foreground">
            {segment === 'musteri' ? 'Toplam alacağınız' : 'Toplam borcunuz'}
          </p>
          <UpdatedAt at={openTotal.updatedAt} refreshing={openTotal.refreshing} />
        </div>
        {openTotal.loading && openTotal.data.source !== 'api' ? (
          <div className="boss-skeleton ml-auto mt-2 h-10 w-40 rounded-lg" />
        ) : openTotal.error && openTotal.data.source !== 'api' ? (
          <p className="mt-2 text-right text-[0.86rem] text-danger" role="alert">
            Toplam hesaplanamadı.
          </p>
        ) : (
          <>
            <p
              className={cn(
                'mt-1 text-right text-[2.1rem] font-bold leading-tight tracking-tight tabular-nums',
                zeroTotal ? 'text-foreground' : segment === 'musteri' ? 'text-success' : 'text-danger',
              )}
            >
              {moneyLabel(totalAmount)}
            </p>
            <p className="mt-0.5 text-right text-[0.8rem] text-muted-foreground">
              {zeroTotal
                ? segment === 'musteri'
                  ? 'Açık hesabı olan müşteri yok'
                  : 'Ödenecek tedarikçi borcu yok'
                : `${openTotal.data.count.toLocaleString('tr-TR')} ${
                    segment === 'musteri' ? 'müşterinin açık hesabı' : 'tedarikçiye ödenecek tutar'
                  }${openTotal.data.partial ? ' · kayıt çok olduğu için toplam eksik olabilir' : ''}`}
            </p>
          </>
        )}
      </Card>

      <div className="mx-4 flex h-12 items-center gap-2.5 rounded-xl bg-surface-2 px-3.5">
        <Search size={18} className="shrink-0 text-muted-foreground" />
        <input
          type="search"
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          placeholder={segment === 'musteri' ? 'Ad ya da telefonla müşteri ara' : 'Ad ya da telefonla tedarikçi ara'}
          className="min-w-0 flex-1 bg-transparent text-[0.92rem] text-foreground outline-none placeholder:text-muted-foreground"
        />
        {queryText ? (
          <button
            type="button"
            onClick={() => {
              setQueryText('')
              setQ('')
            }}
            aria-label="Aramayı temizle"
            className="flex !h-8 !min-h-0 !w-8 !min-w-0 items-center justify-center rounded-full text-muted-foreground active:bg-surface-3"
          >
            <X size={16} />
          </button>
        ) : null}
      </div>

      <ChipRow options={sideOptions} value={side} onChange={setSide} />

      <div className="flex items-center gap-2 px-5">
        <span className="shrink-0 text-[0.76rem] text-muted-foreground">Sırala</span>
        <ChipRow className="min-w-0 flex-1 !px-0 !pb-0" options={SORT_OPTIONS} value={sort} onChange={setSort} />
      </div>

      {first.error ? (
        <div className="mx-4 flex items-center gap-3 rounded-2xl bg-danger/10 px-4 py-3" role="alert">
          <TriangleAlert size={18} className="shrink-0 text-danger" />
          <p className="min-w-0 flex-1 text-[0.8rem] leading-snug text-foreground">{first.error}</p>
          <button
            type="button"
            onClick={() => void first.reload()}
            className="h-10 !min-h-0 shrink-0 rounded-full bg-card px-3.5 text-[0.8rem] font-semibold text-foreground active:bg-surface-2"
          >
            Tekrar dene
          </button>
        </div>
      ) : null}

      {loadingList ? (
        <BossMSkeletonList rows={6} />
      ) : rows.length === 0 ? (
        first.error ? null : (
          <BossMEmptyState
            icon={segment === 'musteri' ? User : Building2}
            title={
              filtered ? 'Sonuç bulunamadı' : segment === 'musteri' ? 'Müşteri kaydı yok' : 'Tedarikçi kaydı yok'
            }
            description={
              q
                ? 'Başka bir ad ya da telefon deneyin.'
                : side
                  ? 'Bu süzgece uyan kayıt yok.'
                  : 'Sağ üstteki artıdan ekleyebilirsiniz.'
            }
          />
        )
      ) : (
        <>
          <p className="px-5 text-[0.76rem] text-muted-foreground">
            {first.data.total.toLocaleString('tr-TR')} kayıttan {rows.length.toLocaleString('tr-TR')} tanesi
            gösteriliyor
            {hasMore && sort === 'bakiye' ? ' · bakiye sırası yalnız yüklenen kayıtlar içindir' : ''}
          </p>
          <ListGroup className={cn('mx-4', first.refreshing && first.loading && 'opacity-60')}>
            {rows.map((c) => {
              const hasBook = c.hasCurrentAccount
              const zero = Math.abs(c.balance) < 0.009
              return (
                <ListRow
                  key={c.id}
                  icon={c.type === 'musteri' ? User : Building2}
                  iconTone={c.type === 'musteri' ? 'primary' : 'warn'}
                  title={c.name}
                  subtitle={c.subtitle || undefined}
                  value={hasBook ? moneyLabel(c.balance) : '—'}
                  valueTone={hasBook ? balanceTone(c.balance) : 'neutral'}
                  valueSub={!hasBook ? 'cari yok' : zero ? undefined : c.balance > 0 ? 'alacak' : 'borç'}
                  onClick={() => {
                    setSelectedCopy(c)
                    setSelectedId(c.id)
                  }}
                />
              )
            })}
          </ListGroup>
          {moreError ? (
            <p className="mx-4 rounded-xl bg-danger/10 px-3 py-2 text-[0.84rem] text-danger" role="alert">
              {moreError}
            </p>
          ) : null}
          {hasMore ? (
            <button
              type="button"
              disabled={moreBusy}
              onClick={() => void loadMore()}
              className="mx-4 min-h-[2.9rem] rounded-xl bg-card text-[0.88rem] font-semibold text-primary active:bg-surface-2 disabled:opacity-60"
            >
              {moreBusy ? 'Yükleniyor…' : 'Daha fazla yükle'}
            </button>
          ) : null}
        </>
      )}

      <BossMBottomSheet
        open={selected != null && form == null}
        title={selected?.name ?? ''}
        subtitle={selected ? (selected.type === 'musteri' ? 'Müşteri' : 'Tedarikçi') : undefined}
        onClose={() => setSelectedId(null)}
      >
        {selected ? (
          <CariDetail
            key={selected.id}
            cari={selected}
            onEdit={() => setForm({ mode: 'edit', row: selected })}
            onChanged={(row) => {
              setSaved(row)
              setSelectedCopy(row)
            }}
          />
        ) : null}
      </BossMBottomSheet>

      <CariForm
        state={form}
        onClose={() => setForm(null)}
        onSaved={(row) => {
          const wasCreate = form?.mode === 'create'
          setForm(null)
          setSaved(row)
          setSelectedCopy(row)
          setSelectedId(row.id)
          if (wasCreate && row.type !== segment) setSegment(row.type)
        }}
      />
    </main>
  )
}
