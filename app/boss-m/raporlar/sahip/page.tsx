'use client'

import { useState } from 'react'
import { BarChart2, ChevronLeft, ChevronRight, Clock, Package, Scale, ShoppingBag, Users } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import {
  Bone,
  Card,
  CardHead,
  ListGroup,
  ListRow,
  MiniBars,
  Pill,
  SectionTitle,
  TONE_TEXT,
  type BossTone,
} from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadSahipPage } from '@/lib/boss-page-data'
import { cn } from '@/lib/utils'

function Stat({
  label,
  value,
  sub,
  tone = 'neutral',
}: {
  label: string
  value: string
  sub?: string
  tone?: BossTone
}) {
  return (
    <Card>
      <p className="truncate text-[0.8rem] font-medium text-muted-foreground">{label}</p>
      <p className={cn('mt-1 truncate text-right text-[1.3rem] font-bold tracking-tight tabular-nums', TONE_TEXT[tone])}>
        {value}
      </p>
      {sub ? <p className="mt-0.5 truncate text-right text-[0.74rem] text-muted-foreground">{sub}</p> : null}
    </Card>
  )
}

const amountOf = (label: string) => parseInt(label.replace(/\D/g, ''), 10) || 0
/** «Aralık 2026» → «Ara» */
const shortMonth = (label: string) => label.trim().slice(0, 3)

export default function BossMSahipRaporPage() {
  // Örnek ay yok — yalnızca sunucudan gelen dönemler
  const { data: page, loading } = useBossLoad(loadSahipPage, {
    months: [],
    source: 'mock',
  })
  const months = page.months
  const [monthIdx, setMonthIdx] = useState(0)
  const idx = Math.min(monthIdx, Math.max(0, months.length - 1))
  const data = months.length ? months[idx] : null

  // Eğilim: en eski solda, en yeni sağda
  const chrono = [...months].reverse()
  const ciroPoints = chrono.map((r) => ({ label: shortMonth(r.month), value: amountOf(r.ciro) }))
  const karPoints = chrono.map((r) => ({ label: shortMonth(r.month), value: amountOf(r.karProxy) }))

  // "+%2.9" → "+%2,9": ondalık ayırıcı virgül
  const delta = data?.ciroDelta?.replace(/(\d)\.(\d)/, '$1,$2')
  const deltaTone: BossTone = delta?.startsWith('+') ? 'good' : delta?.startsWith('-') ? 'bad' : 'neutral'

  return (
    <main className="flex flex-col gap-3 pb-8">
      <BossMPageHeader title="Aylık rapor" subtitle="Ciro, maliyet ve tahmini kâr" showBack />

      {loading && !data ? (
        <div className="flex flex-col gap-2.5 px-4">
          <Bone className="h-11 !rounded-full" />
          <Bone className="h-32 !rounded-2xl" />
          <div className="grid grid-cols-2 gap-2.5">
            <Bone className="h-24 !rounded-2xl" />
            <Bone className="h-24 !rounded-2xl" />
          </div>
        </div>
      ) : !data ? (
        <BossMEmptyState icon={BarChart2} title="Rapor verisi yok" description="Bu dönem için aylık rapor alınamadı." />
      ) : (
        <>
          {/* Ay seçici */}
          <div className="flex items-center gap-2 px-4">
            <button
              type="button"
              aria-label="Önceki ay"
              onClick={() => setMonthIdx(Math.min(idx + 1, months.length - 1))}
              disabled={idx >= months.length - 1}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-card text-foreground shadow-[var(--boss-shadow-card)] active:bg-surface-2 disabled:opacity-35"
            >
              <ChevronLeft size={20} />
            </button>
            <p className="flex-1 text-center text-[1.05rem] font-semibold text-foreground">{data.month}</p>
            <button
              type="button"
              aria-label="Sonraki ay"
              onClick={() => setMonthIdx(Math.max(idx - 1, 0))}
              disabled={idx <= 0}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-card text-foreground shadow-[var(--boss-shadow-card)] active:bg-surface-2 disabled:opacity-35"
            >
              <ChevronRight size={20} />
            </button>
          </div>

          <div className="px-4">
            <Card href="/boss-m/raporlar/goruntule?alan=orders&rapor=summary">
              <div className="flex items-center justify-between">
                <p className="text-[0.8rem] font-medium text-muted-foreground">Aylık ciro</p>
                <ChevronRight size={17} className="-mr-1 text-muted-foreground/70" />
              </div>
              <p className="mt-1 text-right text-[2.2rem] font-bold leading-tight tracking-tight tabular-nums text-foreground">
                {data.ciro}
              </p>
              {delta ? (
                <p className="mt-1.5 flex items-center justify-end gap-1.5 text-[0.78rem] text-muted-foreground">
                  <Pill tone={deltaTone}>{delta}</Pill>
                  geçen aya göre
                </p>
              ) : null}
            </Card>
          </div>

          <div className="grid grid-cols-2 gap-2.5 px-4">
            <Stat label="Maliyet" value={data.maliyet} sub={/\d/.test(data.maliyetRatio) ? `Cironun %${data.maliyetRatio.replace('%', '').replace('.', ',')} kadarı` : undefined} />
            <Stat label="Tahmini kâr" value={data.karProxy} tone="good" />
            <Stat label="Personel gideri" value={data.personelGider} sub="Brüt maaş tahmini" />
            <Stat label="Kapanan vardiya" value={String(data.closedShifts)} sub="Nakit teslimi" />
            <Stat
              label="Kasa açığı"
              value={data.kasaShortage}
              tone={amountOf(data.kasaShortage) > 0 ? 'bad' : 'neutral'}
            />
            <Stat
              label="Kasa fazlası"
              value={data.kasaSurplus}
              tone={amountOf(data.kasaSurplus) > 0 ? 'warn' : 'neutral'}
            />
          </div>

          {/* Eğilim — yalnızca birden çok gerçek dönem varsa */}
          {months.length > 1 ? (
            <div className="flex flex-col gap-2.5 px-4">
              <Card>
                <CardHead title="Ciro" hint={`Son ${months.length} ay`} />
                <MiniBars points={ciroPoints} highlight={shortMonth(data.month)} />
              </Card>
              <Card>
                <CardHead title="Tahmini kâr" hint={`Son ${months.length} ay`} />
                <MiniBars points={karPoints} highlight={shortMonth(data.month)} />
              </Card>
            </div>
          ) : null}

          <section className="flex flex-col pt-1">
            <SectionTitle>Ayrıntılı raporlar</SectionTitle>
            <ListGroup className="mx-4">
              <ListRow icon={ShoppingBag} title="Satış özeti" subtitle="Kanal dağılımı, adisyon ortalaması, indirim ve ikram" href="/boss-m/raporlar/goruntule?alan=orders&rapor=summary" />
              <ListRow icon={BarChart2} iconTone="good" title="Gelir ve gider" subtitle="Gelir ve gider kalemleri, dönem kârı" href="/boss-m/raporlar/goruntule?alan=accounting&rapor=income_expense" />
              <ListRow icon={Package} title="Ürün raporu" subtitle="Kategoriye göre ürün satışları" href="/boss-m/raporlar/goruntule?alan=orders&rapor=product" />
              <ListRow icon={Users} title="Personel raporu" subtitle="Satış, ikram ve indirim karşılaştırması" href="/boss-m/raporlar/goruntule?alan=orders&rapor=personnel" />
              <ListRow icon={Scale} iconTone="warn" title="Nakit vardiyalar" subtitle="Kasa açığı, fazlası ve teslim listesi" href="/boss-m/raporlar/vardiya" />
              <ListRow icon={Clock} iconTone="info" title="Puantaj" subtitle="Personelin giriş çıkış saatleri" href="/boss-m/personel/puantaj" />
            </ListGroup>
          </section>
        </>
      )}
    </main>
  )
}
