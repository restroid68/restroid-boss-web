'use client'

import { Banknote, Clock } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { Bone, ListGroup, ListRow, SectionTitle } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadTimesheetPage } from '@/lib/boss-page-data'

function fmtDt(raw: string | null): string {
  if (!raw) return '—'
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return raw
  return d.toLocaleString('tr-TR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Istanbul',
  })
}

function fmtHours(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return n.toLocaleString('tr-TR', { maximumFractionDigits: 2 })
}

export default function BossMPuantajPage() {
  const { data, loading } = useBossLoad(loadTimesheetPage, {
    yearMonth: '',
    rows: [],
    hoursByPersonnel: [],
    source: 'mock',
  })

  const monthLabel = (() => {
    const [y, m] = data.yearMonth.split('-').map(Number)
    if (!y || !m) return data.yearMonth
    return new Date(y, m - 1, 1).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })
  })()

  return (
    <main className="flex flex-col gap-3.5 pb-4">
      <BossMPageHeader title="Puantaj" subtitle={monthLabel || undefined} showBack />

      {loading ? (
        <div className="mx-4 flex flex-col gap-2.5">
          {[...Array(4)].map((_, i) => (
            <Bone key={i} className="h-[3.6rem] rounded-2xl" />
          ))}
        </div>
      ) : data.rows.length === 0 && data.hoursByPersonnel.length === 0 ? (
        <BossMEmptyState
          icon={Clock}
          title="Puantaj kaydı yok"
          description="Bu ay giriş çıkış görünmüyor. Personel kasada şifresiyle işe başladığında saat tutulur."
        />
      ) : (
        <>
          {data.hoursByPersonnel.length > 0 ? (
            <section>
              <SectionTitle>Bu ay çalışılan süre</SectionTitle>
              <ListGroup className="mx-4">
                {data.hoursByPersonnel.map((h) => (
                  <ListRow key={h.personnelId} title={h.fullName} value={`${fmtHours(h.workedHours)} saat`} />
                ))}
              </ListGroup>
            </section>
          ) : null}

          {data.rows.length > 0 ? (
            <section>
              <SectionTitle>Giriş ve çıkışlar</SectionTitle>
              <ListGroup className="mx-4">
                {data.rows.map((row) => (
                  <ListRow
                    key={row.id}
                    title={row.personnelName}
                    subtitle={`${fmtDt(row.startedAt)} → ${row.endedAt ? fmtDt(row.endedAt) : 'devam ediyor'}`}
                    value={row.endedAt ? `${fmtHours(row.hours)} saat` : 'Çalışıyor'}
                    valueTone={row.endedAt ? 'neutral' : 'good'}
                    valueSub={row.source || undefined}
                  />
                ))}
              </ListGroup>
            </section>
          ) : null}
        </>
      )}

      <p className="px-5 text-[0.76rem] leading-relaxed text-muted-foreground">
        Burada yalnızca işe giriş ve çıkış saatleri görünür. Kasada «Mesaiyi bitir» çıkışı kaydeder.
      </p>

      <ListGroup className="mx-4">
        <ListRow
          icon={Banknote}
          iconTone="bad"
          title="Nakit vardiyalar"
          subtitle="Çekmece teslimi, kasa açığı ve fazlası"
          href="/boss-m/raporlar/vardiya"
        />
      </ListGroup>
    </main>
  )
}
