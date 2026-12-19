'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw, Wallet } from 'lucide-react'
import { BossMPageHeader } from '@/components/boss/BossMPageHeader'
import { Bone, Card, IconButton, ListGroup, ListRow, SectionTitle } from '@/components/boss/ui'
import { bossFetch } from '@/lib/boss-api'
import { useNativeIos } from '@/hooks/use-native-ios'
import { cn } from '@/lib/utils'

/**
 * AI token bakiyesi — yalnız görüntüleme.
 * Boss uygulamasında token SATILMAZ (App Store 3.1.1): paket, fiyat, satın alma düğmesi yok.
 * Yükleme işletme panelinden (cloud) yapılır; iOS uygulamasında buna yönlendiren metin de gösterilmez
 * (3.1.3: uygulama dışı satın almaya çağrı yasak).
 */
type SummaryData = {
  balanceTokens: number
  recentOrders: Array<{
    id: string
    status: string
    tokenAmount: number | null
    paidAt: string | null
    createdAt: string
  }>
}

function formatTokens(n: number): string {
  return new Intl.NumberFormat('tr-TR').format(Math.trunc(n))
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const pad = (x: number) => String(x).padStart(2, '0')
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function BossMaiTokenlarPage() {
  const [data, setData] = useState<SummaryData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const lastFetchAt = useRef(0)
  const ios = useNativeIos()

  const load = useCallback(async (force = false) => {
    const now = Date.now()
    if (!force && now - lastFetchAt.current < 10_000) return
    lastFetchAt.current = now
    const res = await bossFetch<SummaryData>('/api/ai-tokens/summary')
    if (res.ok && res.data) {
      setData(res.data)
      setError(null)
    } else if (!res.ok && res.error) {
      setError(res.error)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void load(true)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [load])

  const depleted = (data?.balanceTokens ?? 1) <= 0
  // Yalnız tamamlanan yüklemeler: yarım kalmış ödeme denemeleri ve tutarlar burada gösterilmez.
  const loads = (data?.recentOrders ?? []).filter((o) => o.status === 'fulfilled' || o.status === 'paid')

  return (
    <main className="flex flex-col">
      <BossMPageHeader
        title="Token bakiyesi"
        showBack
        trailing={<IconButton icon={RefreshCw} label="Yenile" onClick={() => void load(true)} />}
      />

      <div className="flex flex-col gap-4 px-4 pt-2">
        {loading ? (
          <>
            <Bone className="h-36 rounded-2xl" />
            <Bone className="h-28 rounded-2xl" />
          </>
        ) : (
          <>
            {error ? (
              <p className="rounded-xl bg-danger/10 px-3.5 py-2.5 text-[0.82rem] text-danger" role="alert">
                {error}
              </p>
            ) : null}

            <Card>
              <div className="flex items-center gap-2 text-[0.8rem] text-muted-foreground">
                <span
                  className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-[0.65rem]',
                    depleted ? 'bg-danger/10 text-danger' : 'bg-primary/10 text-primary',
                  )}
                >
                  <Wallet size={17} strokeWidth={2} />
                </span>
                Kalan token
              </div>
              <p
                className={cn(
                  'mt-3 text-[2.1rem] font-bold leading-none tracking-tight tabular-nums',
                  depleted ? 'text-danger' : 'text-foreground',
                )}
              >
                {data ? formatTokens(data.balanceTokens) : '—'}
              </p>
              <p className="mt-3 border-t border-border/70 pt-3 text-[0.8rem] leading-relaxed text-muted-foreground">
                {depleted ? 'Token bakiyeniz tükendi. ' : ''}
                Cihaz sesi token harcamaz.
                {ios ? '' : ' Token yükleme işletme panelinden yapılır.'}
              </p>
            </Card>

            <div>
              <SectionTitle className="px-1">Yükleme geçmişi</SectionTitle>
              {loads.length === 0 ? (
                <Card>
                  <p className="text-[0.86rem] text-muted-foreground">Henüz token yüklemesi yok.</p>
                </Card>
              ) : (
                <ListGroup>
                  {loads.map((o) => (
                    <ListRow
                      key={o.id}
                      title={o.tokenAmount != null ? `${formatTokens(o.tokenAmount)} token` : '—'}
                      subtitle={formatDate(o.paidAt ?? o.createdAt)}
                    />
                  ))}
                </ListGroup>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  )
}
