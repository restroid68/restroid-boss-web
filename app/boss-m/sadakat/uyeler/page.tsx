'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Search, User, UserPlus, X } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import {
  TANIM_INPUT,
  TanimButton,
  TanimConfirmSheet,
  TanimError,
  TanimFab,
  TanimSheetError,
  useTanimToast,
} from '@/components/boss/BossMTanimParts'
import { Bone, Card, ListGroup, ListRow, Pill, Segmented, type BossTone } from '@/components/boss/ui'
import { onNativeSession, readNativeSession } from '@/lib/boss-bridge'
import { liraTR } from '@/lib/boss-money'
import { formatBossDateTime } from '@/lib/boss-wall-clock'
import {
  adjustLoyaltyMember,
  enrollLoyaltyMember,
  fetchLoyaltyMember,
  fetchLoyaltyMembers,
  fetchLoyaltySettings,
  formatPoints,
  LOYALTY_STATUS_LABEL,
  loyaltyEntryLabel,
  searchLoyaltyCandidates,
  setLoyaltyMemberStatus,
  type LoyaltyAdjustKind,
  type LoyaltyCandidate,
  type LoyaltyLedgerEntry,
  type LoyaltyMember,
  type LoyaltyMemberSort,
  type LoyaltyMemberStatus,
  type LoyaltySettings,
} from '@/lib/boss-sadakat'
import { useTanimLoad } from '@/lib/boss-tanimlar'
import { cn } from '@/lib/utils'

const STATUS_TONE: Record<LoyaltyMemberStatus, BossTone> = { active: 'good', frozen: 'warn', closed: 'neutral' }

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

/* ── Üye detayı ──────────────────────────────────────────────────────────── */

function MemberDetail({
  memberId,
  settings,
  onChanged,
  onToast,
}: {
  memberId: string
  settings: LoyaltySettings | null
  onChanged: () => void
  onToast: (msg: string) => void
}) {
  const stamps = settings?.programType === 'stamps'
  const unit = stamps ? 'damga' : (settings?.pointsName || 'Puan').toLocaleLowerCase('tr-TR')
  const [member, setMember] = useState<LoyaltyMember | null>(null)
  const [ledger, setLedger] = useState<LoyaltyLedgerEntry[]>([])
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [kind, setKind] = useState<'add' | 'subtract' | 'redeem'>('add')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [confirmClose, setConfirmClose] = useState(false)

  const load = useCallback(async () => {
    const res = await fetchLoyaltyMember(memberId)
    if (!res.ok) {
      setLoadErr(res.error)
      return
    }
    setLoadErr(null)
    setMember(res.data.member)
    setLedger(res.data.ledger)
  }, [memberId])

  useEffect(() => {
    void load()
  }, [load])

  const redeemOff = !stamps && settings?.redeem.enabled === false
  const tierName = member?.tierCode
    ? settings?.tiers.levels.find((l) => l.code === member.tierCode)?.name ?? null
    : null

  async function apply() {
    const n = Number(amount.replace(',', '.'))
    if (!Number.isFinite(n) || n <= 0) {
      setErr(`Geçerli bir ${unit} miktarı girin.`)
      return
    }
    if (stamps && !Number.isInteger(n)) {
      setErr('Damga tam sayı olmalı.')
      return
    }
    const k: LoyaltyAdjustKind = stamps
      ? kind === 'add'
        ? 'stamp_add'
        : kind === 'subtract'
          ? 'stamp_subtract'
          : 'stamp_redeem'
      : kind
    setBusy(true)
    setErr(null)
    const res = await adjustLoyaltyMember(memberId, k, n, note)
    setBusy(false)
    if (!res.ok) {
      setErr(res.error)
      return
    }
    setAmount('')
    setNote('')
    onToast(kind === 'add' ? `${formatPoints(n)} ${unit} eklendi` : kind === 'subtract' ? `${formatPoints(n)} ${unit} düşüldü` : `${formatPoints(n)} ${unit} kullandırıldı`)
    await load()
    onChanged()
  }

  async function changeStatus(status: LoyaltyMemberStatus): Promise<string | null> {
    const res = await setLoyaltyMemberStatus(memberId, status)
    if (!res.ok) return res.error
    onToast(status === 'active' ? 'Üyelik aktifleştirildi' : status === 'frozen' ? 'Üyelik donduruldu' : 'Üyelik kapatıldı')
    await load()
    onChanged()
    return null
  }

  if (loadErr) return <TanimError message={loadErr} onRetry={() => void load()} />
  if (!member) {
    return (
      <div className="flex flex-col gap-2.5 pb-2">
        <Bone className="h-[6rem] rounded-2xl" />
        <Bone className="h-[10rem] rounded-2xl" />
      </div>
    )
  }

  const balance = stamps ? member.stampCount : member.pointsBalance
  const active = member.status === 'active'
  const redeemValue = !stamps && settings && settings.redeem.pointValueTry > 0 ? member.pointsBalance * settings.redeem.pointValueTry : 0

  return (
    <div className="flex flex-col gap-3 pb-2">
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[0.8rem] text-muted-foreground">{stamps ? 'Damga' : `${settings?.pointsName || 'Puan'} bakiyesi`}</p>
            <p className="mt-0.5 text-[2rem] font-bold leading-tight tabular-nums text-foreground">{formatPoints(balance)}</p>
            {stamps && settings ? (
              <p className="text-[0.78rem] text-muted-foreground">{settings.stamps.rewardStampCount} damgada ödül</p>
            ) : redeemValue > 0 ? (
              <p className="text-[0.78rem] text-muted-foreground">≈ {liraTR(redeemValue, 2)} değerinde</p>
            ) : null}
          </div>
          <div className="flex flex-col items-end gap-1">
            <Pill tone={STATUS_TONE[member.status]}>{LOYALTY_STATUS_LABEL[member.status]}</Pill>
            {tierName ? <Pill tone="info">{tierName}</Pill> : null}
          </div>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-border/70 pt-3 text-center">
          <div>
            <p className="text-[1rem] font-semibold tabular-nums">{formatPoints(member.visitCount)}</p>
            <p className="text-[0.7rem] text-muted-foreground">ziyaret</p>
          </div>
          <div>
            <p className="text-[1rem] font-semibold tabular-nums">{liraTR(member.lifetimeSpend)}</p>
            <p className="text-[0.7rem] text-muted-foreground">toplam harcama</p>
          </div>
          <div>
            <p className="text-[1rem] font-semibold tabular-nums">{member.lastActivityAt ? formatBossDateTime(member.lastActivityAt) : '—'}</p>
            <p className="text-[0.7rem] text-muted-foreground">son işlem</p>
          </div>
        </div>
      </Card>

      {active ? (
        <Card className="flex flex-col gap-3">
          <p className="text-[0.9rem] font-semibold text-foreground">{stamps ? 'Damga işlemi' : `${settings?.pointsName || 'Puan'} işlemi`}</p>
          <Segmented
            options={[
              { id: 'add', label: 'Ekle' },
              { id: 'subtract', label: 'Düş' },
              ...(redeemOff ? [] : [{ id: 'redeem' as const, label: 'Kullandır' }]),
            ]}
            value={kind}
            onChange={setKind}
          />
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))}
            inputMode={stamps ? 'numeric' : 'decimal'}
            placeholder={`Kaç ${unit}?`}
            className={TANIM_INPUT}
            aria-label="Miktar"
          />
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Açıklama (isteğe bağlı)"
            className={TANIM_INPUT}
            maxLength={200}
            aria-label="Açıklama"
          />
          <p className="text-[0.74rem] leading-relaxed text-muted-foreground">
            {kind === 'redeem'
              ? stamps
                ? 'Ödül verildiğinde damgaları kullandırın.'
                : `Müşteri ${unit} harcadığında kullanın${settings && settings.redeem.minRedeemPoints > 0 ? `; en az ${formatPoints(settings.redeem.minRedeemPoints)} ${unit}` : ''}.`
              : kind === 'add'
                ? 'Elle eklenen miktar hareketlerde «Düzeltme» olarak görünür.'
                : 'Yanlış yüklenen miktarı geri almak için kullanın.'}
          </p>
          <TanimSheetError message={err} />
          <TanimButton busy={busy} onClick={() => void apply()}>
            {busy ? 'Bekleyin…' : 'Uygula'}
          </TanimButton>
        </Card>
      ) : (
        <p className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-[0.82rem] text-muted-foreground">
          {member.status === 'frozen'
            ? 'Üyelik dondurulmuş: puan kazanılmaz ve harcanmaz.'
            : 'Üyelik kapalı: puan kazanılmaz ve harcanmaz.'}
        </p>
      )}

      <div className="flex gap-2.5">
        {member.status !== 'active' ? (
          <TanimButton tone="ghost" onClick={() => void changeStatus('active').then((e) => e && setErr(e))}>
            Aktifleştir
          </TanimButton>
        ) : (
          <TanimButton tone="ghost" onClick={() => void changeStatus('frozen').then((e) => e && setErr(e))}>
            Dondur
          </TanimButton>
        )}
        {member.status !== 'closed' ? (
          <TanimButton tone="ghost" className="text-danger" onClick={() => setConfirmClose(true)}>
            Üyeliği kapat
          </TanimButton>
        ) : null}
      </div>
      {!active ? <TanimSheetError message={err} /> : null}

      {ledger.length > 0 ? (
        <>
          <p className="boss-eyebrow mt-1 px-1">Hareketler</p>
          <ListGroup>
            {ledger.slice(0, 50).map((l) => {
              const qty = stamps || (l.points === 0 && l.stamps !== 0) ? l.stamps : l.points
              return (
                <ListRow
                  key={l.id}
                  title={
                    <span className={l.reverted ? 'text-muted-foreground line-through' : undefined}>
                      {loyaltyEntryLabel(l.entryType)}
                    </span>
                  }
                  subtitle={[formatBossDateTime(l.occurredAt), l.orderTotal ? liraTR(l.orderTotal, 2) : null, l.description]
                    .filter(Boolean)
                    .join(' · ')}
                  value={`${qty > 0 ? '+' : ''}${formatPoints(qty)}`}
                  valueTone={qty >= 0 ? 'good' : 'bad'}
                />
              )
            })}
          </ListGroup>
        </>
      ) : null}

      <TanimConfirmSheet
        open={confirmClose}
        title="Üyelik kapatılsın mı?"
        message={`${member.customerName} artık puan kazanamaz ve harcayamaz. Gerekirse sonradan yeniden aktifleştirebilirsiniz.`}
        confirmLabel="Üyeliği kapat"
        onClose={() => setConfirmClose(false)}
        onConfirm={async () => {
          const e = await changeStatus('closed')
          if (!e) setConfirmClose(false)
          return e
        }}
      />
    </div>
  )
}

/* ── Üye ekle ────────────────────────────────────────────────────────────── */

function EnrollSheet({ open, onClose, onEnrolled }: { open: boolean; onClose: () => void; onEnrolled: (name: string, welcome: number) => void }) {
  const [q, setQ] = useState('')
  const dq = useDebounced(q, 300)
  const [list, setList] = useState<LoyaltyCandidate[]>([])
  const [searching, setSearching] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      setQ('')
      setList([])
      setErr(null)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    if (dq.trim().length < 2) {
      setList([])
      return
    }
    setSearching(true)
    void searchLoyaltyCandidates(dq).then((res) => {
      if (cancelled) return
      setSearching(false)
      if (!res.ok) {
        setErr(res.error)
        return
      }
      setErr(null)
      setList(res.data)
    })
    return () => {
      cancelled = true
    }
  }, [dq, open])

  async function enroll(c: LoyaltyCandidate) {
    if (busyId) return
    setBusyId(c.id)
    setErr(null)
    const res = await enrollLoyaltyMember(c.id)
    setBusyId(null)
    if (!res.ok) {
      setErr(res.error)
      return
    }
    onEnrolled(c.fullName, res.data.welcomePoints)
  }

  return (
    <BossMBottomSheet open={open} title="Üye ekle" subtitle="Kayıtlı müşteriyi programa ekleyin" onClose={onClose}>
      <div className="flex flex-col gap-3 pb-2">
        <div className="relative">
          <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Müşteri adı veya telefon"
            className={cn(TANIM_INPUT, 'pl-9')}
            enterKeyHint="search"
            autoFocus
          />
        </div>
        <TanimSheetError message={err} />
        {q.trim().length < 2 ? (
          <p className="px-1 text-[0.8rem] text-muted-foreground">En az 2 harf yazın. Yalnız henüz üye olmayan müşteriler listelenir.</p>
        ) : searching && list.length === 0 ? (
          <Bone className="h-[3.4rem] rounded-2xl" />
        ) : list.length === 0 ? (
          <p className="px-1 text-[0.8rem] text-muted-foreground">
            Eşleşen müşteri yok. Yeni müşteri kartını kasadan veya panelden açabilirsiniz.
          </p>
        ) : (
          <ListGroup>
            {list.map((c) => (
              <ListRow
                key={c.id}
                icon={User}
                iconTone="primary"
                title={c.fullName}
                subtitle={c.phone ?? undefined}
                value={busyId === c.id ? 'Ekleniyor…' : <UserPlus size={19} className="text-primary" />}
                chevron={false}
                onClick={() => void enroll(c)}
              />
            ))}
          </ListGroup>
        )}
      </div>
    </BossMBottomSheet>
  )
}

/* ── Sayfa ───────────────────────────────────────────────────────────────── */

export default function BossMSadakatUyelerPage() {
  const cfg = useTanimLoad(fetchLoyaltySettings)
  const settings = cfg.data?.settings ?? null
  const stamps = settings?.programType === 'stamps'
  const unit = stamps ? 'damga' : (settings?.pointsName || 'Puan').toLocaleLowerCase('tr-TR')

  const [q, setQ] = useState('')
  const dq = useDebounced(q, 350)
  const [sort, setSort] = useState<LoyaltyMemberSort>('recent')
  const [rows, setRows] = useState<LoyaltyMember[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [more, setMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<LoyaltyMember | null>(null)
  const [enrollOpen, setEnrollOpen] = useState(false)
  const toast = useTanimToast()
  const seq = useRef(0)

  const load = useCallback(
    async (quiet = false) => {
      if (!readNativeSession()) return
      const my = ++seq.current
      if (!quiet) setLoading(true)
      const res = await fetchLoyaltyMembers({ q: dq, sort })
      if (my !== seq.current) return
      setLoading(false)
      if (!res.ok) {
        setError(res.error)
        return
      }
      setError(null)
      setRows(res.data.rows)
      setTotal(res.data.total)
    },
    [dq, sort],
  )

  useEffect(() => {
    void load()
    return onNativeSession(() => void load(true))
  }, [load])

  async function loadMore() {
    if (more) return
    setMore(true)
    const res = await fetchLoyaltyMembers({ q: dq, sort, offset: rows.length })
    setMore(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    setRows((prev) => {
      const seen = new Set(prev.map((r) => r.id))
      return [...prev, ...res.data.rows.filter((r) => !seen.has(r.id))]
    })
    setTotal(res.data.total)
  }

  return (
    <main className="flex flex-col gap-3.5 pb-28">
      <BossMPageHeader title="Sadakat üyeleri" subtitle={total ? `${formatPoints(total)} üye` : undefined} showBack />

      <div className="mx-4 flex h-12 items-center gap-2.5 rounded-xl bg-surface-2 px-3.5">
        <Search size={18} className="shrink-0 text-muted-foreground" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ad, telefon veya üye no"
          className="min-w-0 flex-1 bg-transparent text-[0.92rem] text-foreground outline-none placeholder:text-muted-foreground"
          enterKeyHint="search"
        />
        {q ? (
          <button
            type="button"
            onClick={() => setQ('')}
            aria-label="Aramayı temizle"
            className="flex !h-8 !min-h-0 !w-8 !min-w-0 items-center justify-center rounded-full text-muted-foreground active:bg-surface-3"
          >
            <X size={16} />
          </button>
        ) : null}
      </div>

      <Segmented
        className="mx-4"
        options={[
          { id: 'recent', label: 'Son işlem' },
          { id: 'points', label: stamps ? 'Bakiye' : 'Puan' },
          { id: 'visits', label: 'Ziyaret' },
        ]}
        value={sort}
        onChange={setSort}
      />

      {error ? <TanimError className="mx-4" message={error} onRetry={() => void load()} /> : null}

      {loading && rows.length === 0 ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(6)].map((_, i) => (
            <Bone key={i} className="h-[3.4rem] rounded-2xl" />
          ))}
        </div>
      ) : rows.length === 0 && !error ? (
        <BossMEmptyState
          icon={User}
          title={dq ? 'Sonuç bulunamadı' : 'Henüz üye yok'}
          description={dq ? 'Başka bir ad veya telefon deneyin.' : 'Sağ alttaki «Üye ekle» ile müşterilerinizi programa ekleyin.'}
        />
      ) : (
        <>
          <ListGroup className={cn('mx-4', loading && 'opacity-60')}>
            {rows.map((m) => {
              const bal = stamps ? m.stampCount : m.pointsBalance
              const sub = [m.customerPhone, `${formatPoints(m.visitCount)} ziyaret`].filter(Boolean).join(' · ')
              return (
                <ListRow
                  key={m.id}
                  icon={User}
                  iconTone={m.status === 'active' ? 'primary' : 'neutral'}
                  title={
                    <span className="flex items-center gap-1.5">
                      <span className="truncate">{m.customerName}</span>
                      {m.status !== 'active' ? <Pill tone={STATUS_TONE[m.status]}>{LOYALTY_STATUS_LABEL[m.status]}</Pill> : null}
                    </span>
                  }
                  subtitle={sub}
                  value={formatPoints(bal)}
                  valueSub={unit}
                  onClick={() => setSelected(m)}
                />
              )
            })}
          </ListGroup>
          {rows.length < total ? (
            <div className="mx-4">
              <TanimButton tone="ghost" busy={more} onClick={() => void loadMore()}>
                {more ? 'Yükleniyor…' : `Daha fazla göster (${formatPoints(total - rows.length)})`}
              </TanimButton>
            </div>
          ) : null}
        </>
      )}

      <TanimFab label="Üye ekle" onClick={() => setEnrollOpen(true)} />

      <BossMBottomSheet
        open={selected != null}
        title={selected?.customerName ?? ''}
        subtitle={selected ? [selected.membershipNo ? `Üye no ${selected.membershipNo}` : null, selected.customerPhone].filter(Boolean).join(' · ') || undefined : undefined}
        onClose={() => setSelected(null)}
      >
        {selected ? (
          <MemberDetail
            key={selected.id}
            memberId={selected.id}
            settings={settings}
            onChanged={() => void load(true)}
            onToast={toast.show}
          />
        ) : null}
      </BossMBottomSheet>

      <EnrollSheet
        open={enrollOpen}
        onClose={() => setEnrollOpen(false)}
        onEnrolled={(name, welcome) => {
          setEnrollOpen(false)
          toast.show(welcome > 0 ? `${name} üye oldu · ${formatPoints(welcome)} hoş geldin ${unit}` : `${name} üye oldu`)
          void load(true)
        }}
      />
      {toast.node}
    </main>
  )
}
