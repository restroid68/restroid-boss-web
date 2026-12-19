import { ChevronRight } from 'lucide-react'
import { Card, TONE_TEXT, type BossTone } from '@/components/boss/ui'
import { cn } from '@/lib/utils'
import type { QuickTile } from '@/lib/boss-mock'

const VARIANT_TONE: Record<QuickTile['variant'], BossTone> = {
  neutral: 'neutral',
  success: 'good',
  warning: 'warn',
  danger: 'bad',
}

interface BossMQuickTilesProps {
  tiles: QuickTile[]
}

/** İkili ızgarada özet kutuları; `href` olan kutu dokunulabilir ve ok taşır. */
export function BossMQuickTiles({ tiles }: BossMQuickTilesProps) {
  return (
    <div className="grid grid-cols-2 gap-3 px-4">
      {tiles.map((t) => (
        <Card key={t.label} href={t.href} className="flex min-h-[5.6rem] flex-col">
          <span className="flex items-center justify-between gap-2">
            <span className="truncate text-[0.8rem] text-muted-foreground">{t.label}</span>
            {t.href ? <ChevronRight size={16} className="-mr-1 shrink-0 text-muted-foreground/60" /> : null}
          </span>
          <span
            className={cn('mt-1 text-right text-[1.35rem] font-bold leading-tight tabular-nums', TONE_TEXT[VARIANT_TONE[t.variant]])}
          >
            {t.value}
          </span>
          {t.sub ? <span className="mt-0.5 truncate text-right text-[0.74rem] text-muted-foreground">{t.sub}</span> : null}
        </Card>
      ))}
    </div>
  )
}
