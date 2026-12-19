import { ArrowRightLeft, Banknote, CreditCard, Globe, Receipt, XCircle, type LucideIcon } from 'lucide-react'
import { ListGroup, ListRow } from '@/components/boss/ui'
import type { Movement } from '@/lib/boss-mock'

const iconMap: Record<string, LucideIcon> = {
  card: CreditCard,
  cash: Banknote,
  expense: Receipt,
  online: Globe,
  cancel: XCircle,
  transfer: ArrowRightLeft,
}

interface BossMMovementListProps {
  movements: Movement[]
}

/** Son para hareketleri: ikon + başlık + tür/saat, sağda işaretli tutar. */
export function BossMMovementList({ movements }: BossMMovementListProps) {
  if (movements.length === 0) {
    return (
      <div className="mx-4 rounded-2xl bg-card px-4 py-6 text-center text-[0.86rem] text-muted-foreground">
        Bugün henüz para hareketi yok.
      </div>
    )
  }
  return (
    <ListGroup className="mx-4">
      {movements.map((m) => (
        <ListRow
          key={m.id}
          icon={iconMap[m.icon] ?? Receipt}
          iconTone={m.sign === 'positive' ? 'good' : 'bad'}
          title={m.title}
          subtitle={[m.sub, m.time].filter(Boolean).join(' · ')}
          value={m.amount}
          valueTone={m.sign === 'positive' ? 'good' : 'bad'}
        />
      ))}
    </ListGroup>
  )
}
