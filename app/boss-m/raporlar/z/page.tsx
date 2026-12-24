'use client'

import { useCallback, useMemo, useState } from 'react'
import { Receipt, Share2 } from 'lucide-react'
import { BossMBottomSheet } from '@/components/boss/BossMBottomSheet'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import {
  BossMPeriodChips,
  bossPeriodFor,
  bossPeriodText,
  type BossPeriod,
  type BossPeriodOption,
} from '@/components/boss/rapor/BossMPeriodChips'
import { BossMShareButton, BossMShareNotice, useBossShareNotice } from '@/components/boss/rapor/BossMShareButton'
import { Bone, Card, ListGroup, ListRow, SectionTitle, type BossTone } from '@/components/boss/ui'
import { useBossLoad } from '@/hooks/use-boss-load'
import { liraTR } from '@/lib/boss-money'
import { BOSS_TTL } from '@/lib/boss-page-cache'
import { loadZReportsPage, type BossZRow, type ZPageData } from '@/lib/boss-page-data'
import { loadZReportDetail, type BossZDetail } from '@/lib/boss-rapor-data'
import { shareBossText, type BossShareOutcome } from '@/lib/boss-share'

const isDiff = (n: number) => Math.abs(n) > 0.009
const zTitle = (zNo: string) => (/^Z/i.test(zNo) ? zNo : `Z ${zNo}`)
const plain = (s: string) => s.replace(/\u00A0/g, ' ')

const PERIODS: BossPeriodOption[] = [
  { id: 'all', label: 'Tümü' },
  { id: 'last7', label: '7 gün' },
  { id: 'last30', label: '30 gün' },
  { id: 'thisMonth', label: 'Bu ay' },
  { id: 'lastMonth', label: 'Geçen ay' },
]

const EMPTY: ZPageData = { reports: [], page: 1, hasMore: false, source: 'mock' }

function zShareText(report: BossZRow, detail: BossZDetail | null): string {
  const lines = [
    `${zTitle(report.zNo)} raporu`,
    `${report.date} · ${report.time}`,
    `Kasa: ${report.terminal}`,
    report.cashier ? `Kasiyer: ${report.cashier}` : '',
    `Toplam ciro: ${liraTR(report.totalValue, 2)}`,
    ...(detail?.payments ?? []).map(
      (p) => `${p.name}: ${liraTR(p.amount, 2)}${p.count > 0 ? ` (${p.count} işlem)` : ''}`,
    ),
    report.discountValue > 0 ? `İndirim: ${liraTR(report.discountValue, 2)}` : '',
    report.compValue > 0 ? `İkram: ${liraTR(report.compValue, 2)}` : '',
    report.lossValue > 0 ? `Zayi: ${liraTR(report.lossValue, 2)}` : '',
    report.cancelValue > 0 ? `İptal: ${liraTR(report.cancelValue, 2)}` : '',
    isDiff(report.cashCountDifference) ? `Kasa sayım farkı: ${liraTR(report.cashCountDifference, 2)}` : '',
    isDiff(report.cashShiftVariance) ? `Nakit vardiya farkı: ${liraTR(report.cashShiftVariance, 2)}` : '',
  ]
  return plain(lines.filter(Boolean).join('\n'))
}

/** Z raporu ayrıntısı — alttan açılan pencere. Ödeme kırılımı açılışta bir kez istenir. */
function ZDetailSheet({ report, onClose }: { report: BossZRow; onClose: () => void }) {
  const loader = useCallback(() => loadZReportDetail(report.id), [report.id])
  const {
    data: detail,
    loading,
    error,
    reload,
  } = useBossLoad<BossZDetail | null>(loader, null, {
    cacheKey: `page:z-detay:${report.id}`,
    ttlMs: BOSS_TTL.definitions,
    persist: false,
  })
  const { notice, show } = useBossShareNotice()

  const rows: Array<{ label: string; value: string; tone?: BossTone }> = [
    ...(report.cashier ? [{ label: 'Kasiyer', value: report.cashier }] : []),
    { label: 'Kasa', value: report.terminal },
    { label: 'Kapanış', value: `${report.date} · ${report.time}` },
    ...(report.discountValue > 0 ? [{ label: 'İndirim', value: liraTR(report.discountValue, 2) }] : []),
    ...(report.compValue > 0 ? [{ label: 'İkram', value: liraTR(report.compValue, 2) }] : []),
    ...(report.lossValue > 0 ? [{ label: 'Zayi', value: liraTR(report.lossValue, 2) }] : []),
    {
      label: 'İptal',
      value: liraTR(report.cancelValue, 2),
      tone: report.cancelValue > 0 ? ('bad' as const) : undefined,
    },
    {
      label: 'Kasa sayım farkı',
      value: liraTR(report.cashCountDifference, 2),
      tone: isDiff(report.cashCountDifference) ? ('warn' as const) : undefined,
    },
    {
      label: 'Nakit vardiya farkı',
      value: liraTR(report.cashShiftVariance, 2),
      tone: isDiff(report.cashShiftVariance) ? ('warn' as const) : undefined,
    },
  ]

  return (
    <BossMBottomSheet
      open
      title={`${zTitle(report.zNo)} raporu`}
      subtitle={`${report.date} · ${report.time}`}
      onClose={onClose}
      footer={
        <button
          type="button"
          onClick={() => void shareBossText(`${zTitle(report.zNo)} raporu`, zShareText(report, detail)).then(show)}
          className="flex h-[3.1rem] w-full items-center justify-center gap-2 rounded-2xl bg-primary text-[0.95rem] font-semibold text-primary-foreground active:opacity-85"
        >
          <Share2 size={17} />
          Paylaş
        </button>
      }
    >
      <div className="rounded-2xl bg-surface-2/70 p-4">
        <p className="text-[0.8rem] font-medium text-muted-foreground">Toplam ciro</p>
        <p className="mt-1 text-right text-[2rem] font-bold leading-tight tracking-tight tabular-nums text-foreground">
          {liraTR(report.totalValue, 2)}
        </p>
      </div>

      {/* Ödeme kırılımı: yalnız kasa Z fişinde gönderdiyse gösterilir. */}
      {loading && !detail ? (
        <Bone className="mt-3 h-[6.8rem] !rounded-2xl" />
      ) : detail && detail.payments.length > 0 ? (
        <>
          <p className="boss-eyebrow px-1 pb-1.5 pt-4">Ödeme türleri</p>
          <div className="overflow-hidden rounded-2xl bg-surface-2/70 [&>*+*]:border-t [&>*+*]:border-border/70">
            {detail.payments.map((p, i) => (
              <ListRow
                key={`${p.name}-${i}`}
                title={p.name}
                subtitle={p.count > 0 ? `${p.count} işlem` : undefined}
                value={liraTR(p.amount, 2)}
              />
            ))}
            {detail.taxAmount > 0 ? <ListRow title="KDV" value={liraTR(detail.taxAmount, 2)} /> : null}
          </div>
        </>
      ) : error ? (
        <div role="alert" className="mt-3 flex items-center gap-3 rounded-2xl bg-danger/10 px-4 py-3">
          <p className="min-w-0 flex-1 text-[0.82rem] font-medium text-danger">Ödeme kırılımı alınamadı. {error}</p>
          <button
            type="button"
            onClick={() => void reload()}
            className="h-9 !min-h-9 shrink-0 rounded-full bg-card px-3.5 text-[0.8rem] font-semibold text-foreground active:bg-surface-2"
          >
            Tekrar dene
          </button>
        </div>
      ) : null}

      <p className="boss-eyebrow px-1 pb-1.5 pt-4">Ayrıntı</p>
      <div className="overflow-hidden rounded-2xl bg-surface-2/70 [&>*+*]:border-t [&>*+*]:border-border/70">
        {rows.map((r) => (
          <ListRow key={r.label} title={r.label} value={r.value} valueTone={r.tone ?? 'neutral'} />
        ))}
      </div>
      <p className="px-1 pt-3 text-[0.76rem] leading-relaxed text-muted-foreground">
        Z raporu gün sonu kasa fişidir, değiştirilemez.
      </p>
      <BossMShareNotice notice={notice} />
    </BossMBottomSheet>
  )
}

export default function BossMZRaporlarPage() {
  const [period, setPeriod] = useState<BossPeriod>(() => bossPeriodFor('all'))
  const loader = useCallback(
    () => loadZReportsPage({ from: period.from, to: period.to }),
    [period.from, period.to],
  )
  const { data, loading } = useBossLoad(loader, EMPTY, {
    cacheKey: `page:z-liste:${period.from}:${period.to}`,
  })
  /** «Daha fazla yükle» ile gelen sayfalar — yalnız ekrandaki ilk sayfa için geçerli. */
  const [more, setMore] = useState<{ of: ZPageData; rows: BossZRow[]; page: number; hasMore: boolean } | null>(null)
  const [moreLoading, setMoreLoading] = useState(false)
  const [moreError, setMoreError] = useState<string | null>(null)
  const [selected, setSelected] = useState<BossZRow | null>(null)

  const extra = more && more.of === data ? more : null
  const list = useMemo(() => {
    if (!extra) return data.reports
    const seen = new Set(data.reports.map((r) => r.id))
    return [...data.reports, ...extra.rows.filter((r) => !seen.has(r.id))]
  }, [data.reports, extra])
  const hasMore = extra ? extra.hasMore : data.hasMore
  const lastPage = extra ? extra.page : data.page

  async function loadMore() {
    if (moreLoading) return
    setMoreLoading(true)
    setMoreError(null)
    try {
      const next = await loadZReportsPage({ from: period.from, to: period.to, page: lastPage + 1 })
      setMore((prev) => ({
        of: data,
        rows: [...(prev && prev.of === data ? prev.rows : []), ...next.reports],
        page: next.page,
        hasMore: next.hasMore,
      }))
    } catch (e) {
      setMoreError(e instanceof Error && e.message ? e.message : 'Z raporları alınamadı.')
    } finally {
      setMoreLoading(false)
    }
  }

  // Güne göre grupla
  const grouped = useMemo(() => {
    const map = new Map<string, BossZRow[]>()
    for (const r of list) {
      const hit = map.get(r.date)
      if (hit) hit.push(r)
      else map.set(r.date, [r])
    }
    return [...map.entries()]
  }, [list])

  const totalValue = list.reduce((a, r) => a + r.totalValue, 0)
  const ranged = period.id !== 'all'

  async function shareList(): Promise<BossShareOutcome> {
    if (list.length === 0) return 'failed'
    const lines = [
      'Z raporları',
      ranged ? bossPeriodText(period) : '',
      ...list.map(
        (r) =>
          `${r.date} ${r.time} · ${zTitle(r.zNo)} · ${r.terminal}${r.cashier ? ` · ${r.cashier}` : ''} · ${liraTR(r.totalValue, 2)}`,
      ),
      `Toplam (${list.length} rapor): ${liraTR(totalValue, 2)}`,
      hasMore ? 'Liste devam ediyor; yalnız yüklenen raporlar paylaşıldı.' : '',
    ]
    return shareBossText('Z raporları', plain(lines.filter(Boolean).join('\n')))
  }

  return (
    <main className="flex flex-col gap-3 pb-8">
      {selected ? <ZDetailSheet report={selected} onClose={() => setSelected(null)} /> : null}

      <BossMPageHeader
        title="Z raporları"
        subtitle="Gün sonu kasa kapanışları"
        showBack
        trailing={<BossMShareButton onShare={shareList} disabled={list.length === 0} />}
      />

      <div className="flex flex-col gap-1.5">
        <BossMPeriodChips options={PERIODS} value={period} onChange={setPeriod} />
        <p className="px-5 text-[0.76rem] text-muted-foreground">{bossPeriodText(period)}</p>
      </div>

      {ranged && list.length > 0 ? (
        <div className="px-4">
          <Card>
            <p className="text-[0.8rem] font-medium text-muted-foreground">Dönem cirosu</p>
            <p className="mt-1 text-right text-[2rem] font-bold leading-tight tracking-tight tabular-nums text-foreground">
              {liraTR(totalValue, 2)}
            </p>
            <p className="mt-1 text-right text-[0.8rem] text-muted-foreground">
              {hasMore ? `Yüklenen ${list.length} raporun toplamı` : `${list.length} Z raporu`}
            </p>
          </Card>
        </div>
      ) : null}

      {loading && list.length === 0 ? (
        <div className="flex flex-col gap-2.5 px-4">
          {[...Array(4)].map((_, i) => (
            <Bone key={i} className="h-[3.8rem] !rounded-2xl" />
          ))}
        </div>
      ) : null}

      {!loading && list.length === 0 && !hasMore ? (
        <BossMEmptyState
          icon={Receipt}
          title={ranged ? 'Bu dönemde Z raporu yok' : 'Henüz Z raporu yok'}
          description={
            ranged ? 'Farklı bir tarih aralığı seçmeyi deneyin.' : 'Kasada gün sonu alındığında burada görünür.'
          }
        />
      ) : null}

      {grouped.map(([date, reports]) => (
        <section key={date} className="flex flex-col">
          <SectionTitle>{date}</SectionTitle>
          <ListGroup className="mx-4">
            {reports.map((r) => {
              const cancel = r.cancelValue > 0
              const variance = isDiff(r.cashShiftVariance)
              const notes = [r.time, r.cashier || null, r.terminal].filter(Boolean)
              return (
                <ListRow
                  key={r.id}
                  icon={Receipt}
                  iconTone={variance || cancel ? 'warn' : 'primary'}
                  title={zTitle(r.zNo)}
                  subtitle={notes.join(' · ')}
                  value={r.total}
                  valueSub={
                    variance ? (
                      <span className="font-medium text-warning">
                        Kasa {r.cashShiftVariance < 0 ? 'açığı' : 'fazlası'}
                      </span>
                    ) : cancel ? (
                      <span className="font-medium text-danger">{liraTR(r.cancelValue)} iptal</span>
                    ) : undefined
                  }
                  onClick={() => setSelected(r)}
                />
              )
            })}
          </ListGroup>
        </section>
      ))}

      {hasMore ? (
        <button
          type="button"
          disabled={moreLoading}
          onClick={() => void loadMore()}
          className="mx-4 flex h-12 items-center justify-center rounded-2xl bg-card text-[0.9rem] font-semibold text-primary active:bg-surface-2 disabled:opacity-50"
        >
          {moreLoading ? 'Yükleniyor…' : 'Daha fazla yükle'}
        </button>
      ) : null}
      {moreError ? (
        <p role="alert" className="mx-5 text-[0.8rem] font-medium text-danger">
          {moreError}
        </p>
      ) : null}

      <section className="flex flex-col pt-1">
        <SectionTitle>İlgili</SectionTitle>
        <ListGroup className="mx-4">
          <ListRow title="Nakit vardiyalar" subtitle="Çekmece teslimi, kasa açığı ve fazlası" href="/boss-m/raporlar/vardiya" />
          <ListRow title="Puantaj" subtitle="Personelin giriş çıkış saatleri" href="/boss-m/personel/puantaj" />
        </ListGroup>
      </section>
    </main>
  )
}
