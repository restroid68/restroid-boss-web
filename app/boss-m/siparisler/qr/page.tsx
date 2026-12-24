'use client'

import { BossMOrdersScreen } from '@/components/boss/BossMOrdersList'

export default function BossMQrOrdersPage() {
  return <BossMOrdersScreen kind="qr" title="QR siparişler" emptyTitle="QR sipariş yok" />
}
