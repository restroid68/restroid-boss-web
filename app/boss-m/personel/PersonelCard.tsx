'use client'

import { useCallback } from 'react'
import Link from 'next/link'
import { CalendarClock, HandCoins } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMContactButtons } from '@/components/boss/BossMContactButtons'
import { Bone, ListGroup, ListRow, Pill, SectionTitle } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { hareketTitle } from '@/lib/boss-hareketler'
import { liraTR } from '@/lib/boss-money'
import {
  currentBossYearMonth,
  formatPersonelDate,
  formatYearMonthTR,
  loadPersonelDetail,
  type BossPersonel,
  type PersonelDetailData,
} from '@/lib/boss-personel-data'
import { formatBossDateTime } from '@/lib/boss-wall-clock'

const EMPTY: PersonelDetailData = {
  timesheet: { ok: true, data: { yearMonth: '', days: 0, hours: 0, open: 0 } },
  leaves: { ok: true, data: { rows: [], total: 0 } },
  payments: { ok: true, data: { rows: [], total: 0 } },
  events: { ok: true, data: [] },
  source: 'mock',
}

const LEAVE_STATUS = {
  pending: { label: 'Onay bekliyor', tone: 'warn' },
  approved: { label: 'Onaylı', tone: 'good' },
  rejected: { label: 'Reddedildi', tone: 'bad' },
} as const

function fmtHours(n: number): string {
  return n.toLocaleString('tr-TR', { maximumFractionDigits: 1 })
}

function SectionNote({ children, alert }: { children: React.ReactNode; alert?: boolean }) {
  return (
    <p
      role={alert ? 'alert' : undefined}
      className={
        alert
          ? 'rounded-2xl bg-danger/10 px-4 py-3 text-[0.82rem] text-danger'
          : 'rounded-2xl bg-card px-4 py-3 text-[0.82rem] text-muted-foreground'
      }
    >
      {children}
    </p>
  )
}

export function avansHref(p: { id: string; name: string }): string {
  return `/boss-m/kasa/hareket?avans=${encodeURIComponent(p.id)}&ad=${encodeURIComponent(p.name)}`
}

export function PersonelCard({ person, onClose }: { person: BossPersonel | null; onClose: () => void }) {
  return (
    <BossMBottomSheet
      open={person != null}
      title={person?.name ?? ''}
      subtitle={
        person ? [person.role, person.active ? 'Çalışıyor' : 'Ayrıldı'].filter(Boolean).join(' · ') : undefined
      }
      onClose={onClose}
      footer={
        person?.active ? (
          <Link
            href={avansHref(person)}
            className="boss-press flex h-12 items-center justify-center gap-2 rounded-full bg-primary text-[0.92rem] font-semibold text-primary-foreground"
          >
            <HandCoins size={18} />
            Avans ver
          </Link>
        ) : undefined
      }
    >
      {person ? <PersonelCardBody key={person.id} person={person} /> : <span />}
    </BossMBottomSheet>
  )
}

function PersonelCardBody({ person }: { person: BossPersonel }) {
  const loader = useCallback(() => loadPersonelDetail(person.id), [person.id])
  const { data, loading, error, reload } = useBossLoad(loader, EMPTY, {
    cacheKey: `page:personel-kart:${person.id}`,
    ttlMs: 30_000,
    persist: false,
  })
  const ready = data.source === 'api'
  const ym = currentBossYearMonth()
  const balance = person.balance

  return (
    <div className="flex flex-col gap-3.5 pb-2">
      {person.dialDigits ? <BossMContactButtons dialDigits={person.dialDigits} display={person.phone} /> : null}

      <ListGroup>
        <ListRow title="Telefon" value={person.phone || 'Kayıtlı değil'} />
        {person.email ? <ListRow title="E-posta" value={person.email} /> : null}
        <ListRow title="İşe giriş" value={person.hireDate || 'Kayıtlı değil'} />
        {person.endDate ? <ListRow title="Ayrılış" value={person.endDate} /> : null}
        {person.salary != null ? <ListRow title="Aylık maaş" value={liraTR(person.salary, 2)} /> : null}
        <ListRow
          title="Cari bakiye"
          subtitle={
            Math.abs(balance) < 0.009
              ? 'Açık bakiye yok'
              : balance > 0
                ? 'Personele ödenecek tutar'
                : 'Personelin işletmeye borcu (avans)'
          }
          value={liraTR(Math.abs(balance), 2)}
          valueTone={Math.abs(balance) < 0.009 ? 'neutral' : balance > 0 ? 'warn' : 'info'}
        />
      </ListGroup>

      {error && !ready ? (
        <div className="flex items-center gap-3 rounded-2xl bg-danger/10 px-4 py-3" role="alert">
          <p className="min-w-0 flex-1 text-[0.82rem] text-foreground">{error}</p>
          <button
            type="button"
            onClick={() => void reload()}
            className="h-10 !min-h-0 shrink-0 rounded-full bg-card px-3.5 text-[0.8rem] font-semibold text-foreground active:bg-surface-2"
          >
            Tekrar dene
          </button>
        </div>
      ) : null}

      {loading && !ready ? (
        <div className="flex flex-col gap-2.5">
          {[...Array(3)].map((_, i) => (
            <Bone key={i} className="h-[3.6rem] rounded-2xl" />
          ))}
        </div>
      ) : ready ? (
        <>
          <section>
            <SectionTitle className="!px-1">{formatYearMonthTR(ym)} puantajı</SectionTitle>
            {data.timesheet.ok ? (
              <ListGroup>
                <ListRow
                  icon={CalendarClock}
                  iconTone="info"
                  title={
                    data.timesheet.data.days > 0
                      ? `${data.timesheet.data.days} gün · ${fmtHours(data.timesheet.data.hours)} saat`
                      : 'Bu ay giriş kaydı yok'
                  }
                  subtitle={
                    data.timesheet.data.open > 0
                      ? `${data.timesheet.data.open} kayıtta çıkış yapılmamış`
                      : 'Giriş çıkış saatlerini gör'
                  }
                  href={`/boss-m/personel/puantaj?personel=${encodeURIComponent(person.id)}`}
                />
              </ListGroup>
            ) : (
              <SectionNote alert>{data.timesheet.error}</SectionNote>
            )}
          </section>

          <section>
            <SectionTitle className="!px-1">İzinler</SectionTitle>
            {!data.leaves.ok ? (
              <SectionNote alert>{data.leaves.error}</SectionNote>
            ) : data.leaves.data.rows.length === 0 ? (
              <SectionNote>İzin kaydı yok.</SectionNote>
            ) : (
              <>
                <ListGroup>
                  {data.leaves.data.rows.map((l) => {
                    const st = LEAVE_STATUS[l.status]
                    const range =
                      l.startDate === l.endDate
                        ? formatPersonelDate(l.startDate)
                        : `${formatPersonelDate(l.startDate)} – ${formatPersonelDate(l.endDate)}`
                    return (
                      <ListRow
                        key={l.id}
                        title={l.typeName}
                        subtitle={[range, l.note].filter(Boolean).join(' · ')}
                        value={`${l.days.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} gün`}
                        valueSub={<Pill tone={st.tone}>{st.label}</Pill>}
                      />
                    )
                  })}
                </ListGroup>
                {data.leaves.data.total > data.leaves.data.rows.length ? (
                  <p className="mt-1.5 px-1 text-[0.76rem] text-muted-foreground">
                    Son {data.leaves.data.rows.length} izin gösteriliyor (toplam {data.leaves.data.total}).
                  </p>
                ) : null}
              </>
            )}
          </section>

          <section>
            <SectionTitle className="!px-1">Maaş ve avans hareketleri</SectionTitle>
            {!data.payments.ok ? (
              <SectionNote alert>{data.payments.error}</SectionNote>
            ) : data.payments.data.rows.length === 0 ? (
              <SectionNote>Bu personele ait ödeme ya da tahakkuk kaydı yok.</SectionNote>
            ) : (
              <>
                <ListGroup>
                  {data.payments.data.rows.map((h) => (
                    <ListRow
                      key={h.id}
                      title={h.typeLabel || hareketTitle(h)}
                      subtitle={[formatBossDateTime(h.occurredAt), h.accountName, h.description]
                        .filter(Boolean)
                        .join(' · ')}
                      value={liraTR(h.amount, 2)}
                      valueTone={h.direction === 'out' ? 'bad' : h.direction === 'in' ? 'good' : 'neutral'}
                    />
                  ))}
                </ListGroup>
                {data.payments.data.total > data.payments.data.rows.length ? (
                  <p className="mt-1.5 px-1 text-[0.76rem] text-muted-foreground">
                    Son {data.payments.data.rows.length} hareket gösteriliyor (toplam {data.payments.data.total}).
                  </p>
                ) : null}
              </>
            )}
          </section>

          {data.events.ok && data.events.data.length > 0 ? (
            <section>
              <SectionTitle className="!px-1">Geçmiş</SectionTitle>
              <ListGroup>
                {data.events.data.map((e) => (
                  <ListRow key={e.id} title={e.label} subtitle={e.note || undefined} value={e.date} />
                ))}
              </ListGroup>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  )
}
