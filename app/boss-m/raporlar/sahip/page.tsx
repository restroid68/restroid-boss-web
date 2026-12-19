'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  ChevronLeft, ChevronRight, TrendingUp, TrendingDown,
  ShoppingBag, Package, Users, BarChart2, Scale, Clock,
} from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { BossMEmptyState } from '@/components/boss/BossMEmptyState'
import { useBossLoad } from '@/hooks/use-boss-load'
import { loadSahipPage } from '@/lib/boss-page-data'
import { cn } from '@/lib/utils'

// ── KPI card ──────────────────────────────────────────────────────────────────
function KpiCard({
  label, value, sub, accent, delta,
}: {
  label: string
  value: string
  sub?: string
  accent: string
  delta?: string
}) {
  const isPos = delta?.startsWith('+')
  const isNeg = delta?.startsWith('-')
  return (
    <div className="bg-card border border-border rounded-2xl p-4">
      <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">{label}</p>
      <p className={cn('text-2xl font-bold tabular-nums', accent)}>{value}</p>
      {delta && (
        <div className={cn(
          'flex items-center gap-1 mt-1 text-xs font-semibold',
          isPos ? 'text-success' : isNeg ? 'text-danger' : 'text-muted-foreground'
        )}>
          {isPos ? <TrendingUp size={12} strokeWidth={2.5} /> : isNeg ? <TrendingDown size={12} strokeWidth={2.5} /> : null}
          {delta} geçen aya göre
        </div>
      )}
      {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
    </div>
  )
}

// ── Mini bar chart (SVG, pure decoration) ────────────────────────────────────
function MiniBarChart({ values, color }: { values: number[]; color: string }) {
  const max = Math.max(...values)
  const W = 280; const H = 44; const BAR_W = 32; const GAP = 8
  const totalW = values.length * BAR_W + (values.length - 1) * GAP
  const offsetX = (W - totalW) / 2
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="overflow-visible">
      {values.map((v, i) => {
        const barH = max > 0 ? Math.round((v / max) * (H - 4)) : 2
        const x = offsetX + i * (BAR_W + GAP)
        const y = H - barH
        return (
          <rect
            key={i}
            x={x} y={y} width={BAR_W} height={barH}
            rx={5}
            fill={color}
            opacity={i === values.length - 1 ? 1 : 0.35}
          />
        )
      })}
    </svg>
  )
}

// ── Section stub card ─────────────────────────────────────────────────────────
function SectionCard({
  icon: Icon, title, detail, comingSoon, href,
}: {
  icon: React.ElementType
  title: string
  detail: string
  comingSoon?: boolean
  href?: string
}) {
  const inner = (
    <>
      <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
        <Icon size={18} className="text-primary" strokeWidth={1.6} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground mt-0.5">{detail}</p>
      </div>
      {comingSoon && (
        <span className="text-[10px] font-semibold px-2 py-1 rounded-full bg-surface-2 border border-border text-muted-foreground shrink-0">
          Yakında
        </span>
      )}
    </>
  )
  const className = 'bg-card border border-border rounded-2xl px-4 py-4 flex items-center gap-4'
  if (href) {
    return (
      <Link href={href} className={`${className} active:scale-[0.98] transition-transform`}>
        {inner}
      </Link>
    )
  }
  return <div className={className}>{inner}</div>
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function BossMSahipRaporPage() {
  // Mock ay fallback'i yok — yalnızca API'den gelen dönemler
  const { data: page, loading } = useBossLoad(loadSahipPage, {
    months: [],
    source: 'mock',
  })
  const months = page.months
  const [monthIdx, setMonthIdx] = useState(0)
  const data = months.length ? months[Math.min(monthIdx, months.length - 1)] : null

  // Trend gerçek dönem verisinden (en yeni sona gelecek şekilde)
  const ciroValues = [...months]
    .reverse()
    .map((r) => parseInt(r.ciro.replace(/\D/g, ''), 10))

  const karValues = [...months]
    .reverse()
    .map((r) => parseInt(r.karProxy.replace(/\D/g, ''), 10))

  return (
    <main className="flex min-h-0 flex-1 flex-col bg-transparent">
      <BossMPageHeader title="Sahip Raporu" showBack />

      <div className="flex-1 overflow-y-auto overscroll-none px-4 boss-nested-scroll">
        {loading ? (
          <div className="flex flex-col gap-3 mt-1 animate-pulse">
            <div className="h-10 bg-surface-2 rounded-xl" />
            <div className="h-24 bg-surface-2 rounded-2xl" />
            <div className="h-24 bg-surface-2 rounded-2xl" />
          </div>
        ) : !data ? (
          <BossMEmptyState
            icon={BarChart2}
            title="Rapor verisi yok"
            description="Bu dönem için sahip raporu alınamadı."
          />
        ) : (
          <>
            {/* Month picker */}
            <div className="flex items-center gap-3 mb-5 mt-1">
              <button
                onClick={() => setMonthIdx((v) => Math.min(v + 1, months.length - 1))}
                disabled={monthIdx >= months.length - 1}
                className="w-11 h-11 flex items-center justify-center rounded-xl bg-card border border-border text-muted-foreground disabled:opacity-30 active:bg-surface-2 transition-colors"
              >
                <ChevronLeft size={18} />
              </button>
              <p className="flex-1 text-center text-base font-bold text-foreground">{data.month}</p>
              <button
                onClick={() => setMonthIdx((v) => Math.max(v - 1, 0))}
                disabled={monthIdx <= 0}
                className="w-11 h-11 flex items-center justify-center rounded-xl bg-card border border-border text-muted-foreground disabled:opacity-30 active:bg-surface-2 transition-colors"
              >
                <ChevronRight size={18} />
              </button>
            </div>

            {/* KPI stack */}
            <section className="flex flex-col gap-3 mb-6">
              <KpiCard
                label="Aylık Ciro"
                value={data.ciro}
                delta={data.ciroDelta}
                accent="text-foreground"
              />
              <div className="grid grid-cols-2 gap-3">
                <KpiCard
                  label="Maliyet"
                  value={data.maliyet}
                  sub={`Oran: ${data.maliyetRatio}`}
                  accent="text-warning"
                />
                <KpiCard
                  label="Kâr (tahmini)"
                  value={data.karProxy}
                  accent="text-success"
                />
              </div>
              <KpiCard
                label="Personel Gideri"
                value={data.personelGider}
                sub="Brüt maaş tahmini"
                accent="text-info"
              />
              <div className="grid grid-cols-2 gap-3">
                <KpiCard
                  label="Kasa açığı"
                  value={data.kasaShortage}
                  sub="Nakit vardiya"
                  accent="text-danger"
                />
                <KpiCard
                  label="Kasa fazlası"
                  value={data.kasaSurplus}
                  sub={`${data.closedShifts} kapalı vardiya`}
                  accent="text-success"
                />
              </div>
            </section>

            {/* Trend charts — yalnızca birden çok gerçek dönem varsa */}
            {months.length > 1 && (
              <section className="mb-6">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-3">
                  Trend ({months.length} ay)
                </p>
                <div className="bg-card border border-border rounded-2xl p-4 flex flex-col gap-5">
                  <div>
                    <p className="text-xs text-muted-foreground mb-2">Ciro</p>
                    <MiniBarChart values={ciroValues} color="hsl(var(--primary))" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground mb-2">Kâr Tahmini</p>
                    <MiniBarChart values={karValues} color="hsl(var(--success))" />
                  </div>
                </div>
              </section>
            )}

            {/* Section list */}
            <section>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground mb-3">
                Detay Bölümler
              </p>
              <div className="flex flex-col gap-2">
                <SectionCard icon={ShoppingBag} title="Satış özeti" detail="Kanal dağılımı, adisyon ortalaması, indirim ve ikram" href="/boss-m/raporlar/goruntule?alan=orders&rapor=summary" />
                <SectionCard icon={BarChart2} title="Gelir / Gider" detail="Gelir ve gider kalemleri, dönem kârı" href="/boss-m/raporlar/goruntule?alan=accounting&rapor=income_expense" />
                <SectionCard icon={Package} title="Ürün raporu" detail="Kategori bazında ürün satışları" href="/boss-m/raporlar/goruntule?alan=orders&rapor=product" />
                <SectionCard icon={Users} title="Personel raporu" detail="Satış, ikram ve indirim karşılaştırması" href="/boss-m/raporlar/goruntule?alan=orders&rapor=personnel" />
                <SectionCard icon={Scale} title="Nakit vardiya" detail="Kasa açığı, fazlası, teslim listesi" href="/boss-m/raporlar/vardiya" />
                <SectionCard icon={Clock} title="Puantaj" detail="İşe giriş-çıkış saati (PIN)" href="/boss-m/personel/puantaj" />
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  )
}
