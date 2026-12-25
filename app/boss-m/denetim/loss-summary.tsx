'use client'

import { useMemo, useState } from 'react'
import { BarChart3, Ban, Gift, Percent, Trash2, UserCheck, type LucideIcon } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMSkeletonKpiRow, BossMSkeletonList } from '@/components/boss/BossMSkeleton'
import { SegmentBar } from '@/components/boss/charts'
import { Card, CardHead, ChipRow, ListGroup, ListRow, SectionTitle, UpdatedAt } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { liraTR } from '@/lib/boss-money'
import {
  emptyLossByPerson,
  loadLossByPerson,
  LOSS_PERSON_KINDS,
  type LossByPersonData,
  type LossPersonKind,
  type LossPersonRow,
} from '@/lib/boss-ozet-data'
import { bossReportHref } from '@/lib/boss-reports'
import { bossTodayYmd, parseBossYmd } from '@/lib/boss-wall-clock'

const KIND_ICON: Record<LossPersonKind, LucideIcon> = {
  cancel: Ban,
  complimentary: Gift,
  discount: Percent,
  waste: Trash2,
}

const MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']

function shortDay(ymd: string): string {
  const p = parseBossYmd(ymd)
  return p ? `${p.day} ${MONTHS_SHORT[p.month - 1] ?? ''}`.trim() : ymd
}

function money(n: number): string {
  return liraTR(n, n % 1 === 0 ? 0 : 2)
}

type KindFilter = 'all' | LossPersonKind

function personAmount(p: LossPersonRow, kind: KindFilter): number {
  return kind === 'all' ? p.amount : p.kinds[kind].amount
}

function personCount(p: LossPersonRow, kind: KindFilter): number {
  return kind === 'all' ? p.count : p.kinds[kind].count
}

/** Hareketler › Son 7 gün: kişi bazında iptal / ikram / indirim / zayi adet ve tutar sıralaması. */
export function DenetimLossSummary() {
  const today = bossTodayYmd()
  const fallback: LossByPersonData = emptyLossByPerson(today)
  const { data, loading, updatedAt, refreshing } = useBossLoad(loadLossByPerson, fallback, {
    cacheKey: `page:kayip-kisi:${today}`,
    ttlMs: 5 * 60_000,
  })
  const [kind, setKind] = useState<KindFilter>('all')
  const [openKey, setOpenKey] = useState<string | null>(null)

  const kinds = useMemo(
    () => LOSS_PERSON_KINDS.filter((k) => k.kind !== 'discount' || data.discountLoaded),
    [data.discountLoaded],
  )
  const activeKind: KindFilter = kind !== 'all' && !kinds.some((k) => k.kind === kind) ? 'all' : kind

  const ranked = useMemo(
    () =>
      data.people
        .filter((p) => personCount(p, activeKind) > 0)
        .sort(
          (a, b) => personAmount(b, activeKind) - personAmount(a, activeKind) || personCount(b, activeKind) - personCount(a, activeKind),
        ),
    [data.people, activeKind],
  )
  const open = openKey ? (data.people.find((p) => p.key === openKey) ?? null) : null

  const attributed = data.people.reduce((sum, p) => sum + p.amount, 0)
  const grandTotal = kinds.reduce((sum, k) => sum + data.totals[k.kind].amount, 0)
  const hasUnattributed = grandTotal > attributed + 0.5

  if (loading) {
    return (
      <>
        <BossMSkeletonKpiRow />
        <BossMSkeletonList rows={5} />
      </>
    )
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3 px-5">
        <p className="text-[0.8rem] font-medium text-muted-foreground">
          {shortDay(data.fromDay)} – {shortDay(data.toDay)}
        </p>
        <UpdatedAt at={updatedAt} refreshing={refreshing} />
      </div>

      {grandTotal > 0 ? (
        <Card className="mx-4">
          <CardHead title="Kayıp türleri" hint="Türlerin toplam kayıptaki payı" right={money(grandTotal)} />
          <SegmentBar
            tall
            parts={kinds.map((k) => ({
              key: k.kind,
              label: k.label,
              value: data.totals[k.kind].amount,
              valueLabel: money(data.totals[k.kind].amount),
            }))}
          />
        </Card>
      ) : null}

      <div className="grid grid-cols-2 gap-3 px-4">
        {kinds.map((k) => {
          const t = data.totals[k.kind]
          return (
            <Card key={k.kind} className="!p-3.5">
              <p className="text-[0.76rem] text-muted-foreground">{k.label}</p>
              <p className="mt-0.5 text-right text-[1.2rem] font-bold leading-tight tabular-nums text-foreground">
                {money(t.amount)}
              </p>
              <p className="text-right text-[0.7rem] text-muted-foreground">{t.count > 0 ? `${t.count} işlem` : 'yok'}</p>
            </Card>
          )
        })}
      </div>

      {!data.discountLoaded ? (
        <p className="px-5 text-[0.76rem] text-muted-foreground">İndirim bilgisi şu an alınamadı; sıralamada yer almıyor.</p>
      ) : null}

      {data.people.length === 0 ? (
        <BossMEmptyState
          icon={UserCheck}
          title="Son 7 günde kayıp kaydı yok"
          description="İptal, ikram, indirim ya da zayi yapıldığında kişi bazında burada sıralanır."
        />
      ) : (
        <>
          <ChipRow
            options={[{ id: 'all' as KindFilter, label: 'Tümü' }, ...kinds.map((k) => ({ id: k.kind as KindFilter, label: k.label }))]}
            value={activeKind}
            onChange={setKind}
          />

          <section>
            <SectionTitle>Kişi bazında</SectionTitle>
            {ranked.length === 0 ? (
              <p className="px-5 text-[0.84rem] text-muted-foreground">Bu türde kayıt yok.</p>
            ) : (
              <ListGroup className="mx-4">
                {ranked.map((p, i) => {
                  const count = personCount(p, activeKind)
                  const parts = kinds
                    .filter((k) => p.kinds[k.kind].count > 0)
                    .map((k) => `${k.label} ${p.kinds[k.kind].count}`)
                  return (
                    <ListRow
                      key={p.key}
                      leading={
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[0.8rem] font-bold text-primary">
                          {i + 1}
                        </span>
                      }
                      title={p.name}
                      subtitle={parts.join(' · ')}
                      value={money(personAmount(p, activeKind))}
                      valueSub={`${count} işlem`}
                      onClick={() => setOpenKey(p.key)}
                    />
                  )
                })}
              </ListGroup>
            )}
          </section>
        </>
      )}

      {data.truncated ? (
        <p className="px-5 text-[0.76rem] leading-relaxed text-muted-foreground">
          Bu dönemde kayıt sayısı çok fazla: kişi sıralaması kayıtların bir bölümüyle hesaplandı. Üstteki toplamlar tamdır.
        </p>
      ) : hasUnattributed ? (
        <p className="px-5 text-[0.76rem] leading-relaxed text-muted-foreground">
          Kişiye bağlanamayan kayıtlar (ör. muhasebeden girilen zayi) sıralamada yer almaz; üstteki toplamlara dahildir.
        </p>
      ) : null}

      <ListGroup className="mx-4">
        <ListRow
          icon={BarChart3}
          title="Personel raporu"
          subtitle="Personel bazında satış, ikram ve indirim"
          href={bossReportHref('orders', 'personnel')}
        />
      </ListGroup>

      <BossMBottomSheet
        open={open != null}
        title={open?.name ?? ''}
        subtitle={`${shortDay(data.fromDay)} – ${shortDay(data.toDay)}`}
        onClose={() => setOpenKey(null)}
        compact
      >
        {open ? (
          <div className="flex flex-col gap-3 pb-2">
            <Card>
              <p className="text-[0.8rem] text-muted-foreground">Toplam</p>
              <p className="mt-0.5 text-right text-[1.9rem] font-bold leading-tight tabular-nums text-foreground">
                {money(open.amount)}
              </p>
              <p className="text-right text-[0.76rem] text-muted-foreground">{open.count} işlem</p>
            </Card>
            <ListGroup>
              {kinds.map((k) => {
                const t = open.kinds[k.kind]
                return (
                  <ListRow
                    key={k.kind}
                    icon={KIND_ICON[k.kind]}
                    iconTone={t.count > 0 ? 'warn' : 'neutral'}
                    title={k.label}
                    subtitle={t.count > 0 ? `${t.count} işlem` : 'yok'}
                    value={money(t.amount)}
                  />
                )
              })}
            </ListGroup>
          </div>
        ) : null}
      </BossMBottomSheet>
    </>
  )
}
