import { cn } from '@/lib/utils'

type Props = {
  /** Formatlanmış tutar (₺ öneki olmadan) */
  amount: string
  currency?: string
  className?: string
  amountClassName?: string
  currencyClassName?: string
}

/** Tutar gösterimi: para birimi rakama bitişik (₺1.240), Özet ekranıyla aynı. */
export function BossMMoneyText({
  amount,
  currency = '₺',
  className,
  amountClassName,
  currencyClassName,
}: Props) {
  return (
    <span className={cn('inline-flex items-baseline justify-end tabular-nums', className)}>
      <span className={cn('font-bold', currencyClassName)}>{currency}</span>
      <span className={cn('font-bold', amountClassName)}>{amount}</span>
    </span>
  )
}
