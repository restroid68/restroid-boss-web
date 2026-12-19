'use client'

import { Scale, Wallet } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, Card, ListGroup, ListRow, SectionTitle, TONE_TEXT, type BossTone } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadCashShiftsPage } from '@/lib/boss-page-data'
import { formatMoneyTR } from '@/lib/boss-money'
import { cn } from '@/lib/utils'

function fmtDt(raw: string | null): string {
  if (!raw) return '—'
  const d = new Date(raw.includes('T') ? raw : raw.replace(' ', 'T'))
  if (Number.isNaN(d.getTime())) return raw
  return d.toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Istanbul',
  })
}

function money(n: number): string {
  return `${n < 0 ? '-' : ''}₺${formatMoneyTR(Math.abs(n), 2)}`
}

/** Açık kırmızı, fazla turuncu, fark yoksa nötr. */
function varianceTone(n: number): BossTone {
  if (Math.abs(n) < 0.009) return 'neutral'
  return n < 0 ? 'bad' : 'warn'
}

function varianceWord(n: number): string {
  if (Math.abs(n) < 0.009) return 'Fark yok'
  return n < 0 ? 'Açık' : 'Fazla'
}

function Stat({ label, value, tone = 'neutral' }: { label: string; value: string; tone?: BossTone }) {
  return (
    <Card>
      <p className="truncate text-[0.8rem] font-medium text-muted-foreground">{label}</p>
      <p className={cn('mt-1 truncate text-[1.3rem] font-bold tracking-tight tabular-nums', TONE_TEXT[tone])}>
        {value}
      </p>
    </Card>
  )
}

export default function BossMNakitVardiyaPage() {
  const { data, loading } = useBossLoad(loadCashShiftsPage, {
    items: [],
    summary: { closedCount: 0, shortageAmount: 0, surplusAmount: 0, netVariance: 0 },
    from: '',
    to: '',
    source: 'mock',
  })
  const s = data.summary

  return (
    <main className="flex flex-col gap-3 pb-8">
      <BossMPageHeader title="Nakit vardiyalar" subtitle="Çekmece ve garson cüzdanı teslimleri" showBack />

      <div className="px-4">
        <Card>
          <p className="text-[0.8rem] font-medium text-muted-foreground">Net fark</p>
          <p
            className={cn(
              'mt-1 text-[2rem] font-bold leading-tight tracking-tight tabular-nums',
              TONE_TEXT[varianceTone(s.netVariance)],
            )}
          >
            {money(s.netVariance)}
          </p>
          <p className="mt-1 text-[0.8rem] text-muted-foreground">{s.closedCount} kapanmış vardiya</p>
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-2.5 px-4">
        <Stat label="Kasa açığı" value={money(s.shortageAmount)} tone={s.shortageAmount > 0.009 ? 'bad' : 'neutral'} />
        <Stat label="Kasa fazlası" value={money(s.surplusAmount)} tone={s.surplusAmount > 0.009 ? 'warn' : 'neutral'} />
      </div>

      {loading && data.items.length === 0 ? (
        <div className="flex flex-col gap-2.5 px-4">
          {[...Array(4)].map((_, i) => (
            <Bone key={i} className="h-[3.8rem] !rounded-2xl" />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        <BossMEmptyState
          icon={Scale}
          title="Vardiya kaydı yok"
          description="Bu dönemde kapanmış nakit teslimi görünmüyor."
        />
      ) : (
        <section className="flex flex-col">
          <SectionTitle>Vardiyalar</SectionTitle>
          <ListGroup className="mx-4">
            {data.items.map((row) => {
              const tone = varianceTone(row.varianceAmount)
              return (
                <ListRow
                  key={row.id}
                  icon={Wallet}
                  iconTone={tone === 'neutral' ? 'primary' : tone}
                  title={row.personnelName}
                  subtitle={`${row.mode === 'wallet' ? 'Garson cüzdanı' : 'Ortak kasa'} · ${fmtDt(row.startedAt)}${
                    row.closedAt ? ` – ${fmtDt(row.closedAt)}` : ' · açık'
                  }`}
                  value={money(row.varianceAmount)}
                  valueTone={tone}
                  valueSub={varianceWord(row.varianceAmount)}
                />
              )
            })}
          </ListGroup>
        </section>
      )}

      <section className="flex flex-col pt-1">
        <SectionTitle>İlgili</SectionTitle>
        <ListGroup className="mx-4">
          <ListRow title="Z raporları" subtitle="Gün sonu kasa kapanış fişleri" href="/boss-m/raporlar/z" />
          <ListRow title="Puantaj" subtitle="Personelin giriş çıkış saatleri" href="/boss-m/personel/puantaj" />
        </ListGroup>
      </section>
    </main>
  )
}
