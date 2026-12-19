import { cn } from '@/lib/utils'

type Props = {
  /** Formatlanmış tutar (para birimi olmadan) */
  amount: string
  currency?: string
  className?: string
  amountClassName?: string
  currencyClassName?: string
}

/** Tutar gösterimi: para birimi rakamın sağında (1.240 ₺), Özet ekranıyla aynı. */
export function BossMMoneyText({
  amount,
  currency = '₺',
  className,
  amountClassName,
  currencyClassName,
}: Props) {
  return (
    <span className={cn('inline-flex items-baseline justify-end tabular-nums', className)}>
      <span className={cn('font-bold', amountClassName)}>{amount}</span>
      <span className={cn('ml-1 font-bold', currencyClassName)}>{currency}</span>
    </span>
  )
}
